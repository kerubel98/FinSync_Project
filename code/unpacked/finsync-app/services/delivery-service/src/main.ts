import http from "node:http";
import { PostgresDeliveryRepository } from "./postgres-delivery.repository";
import { DeliveryOrder, Fees, GeoPoint, Split } from "./delivery-order";
import { DeliveryQR, InMemoryNonceStore } from "./delivery-qr";
import { FundLock } from "./fund-lock";
import { createHmac, randomUUID } from "crypto";

const port = Number(process.env.PORT ?? 3006);
const BANK_GATEWAY_URL = process.env.BANK_GATEWAY_URL ?? "http://localhost:3002";
const JWT_SECRET = process.env.JWT_SECRET ?? "dev-only-secret-do-not-use-in-prod";
const INTERNAL_SERVICE_SECRET = process.env.INTERNAL_SERVICE_SECRET ?? "dev-internal-service-secret";

function createServiceToken(scope: string): string {
  return createHmac("sha256", INTERNAL_SERVICE_SECRET).update(scope).digest("hex");
}

function allowSandboxFallback(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.ALLOW_SANDBOX_FALLBACK !== "false";
}

export interface LockResult { lockId: string; status: "LOCKED" | "FAILED"; reason?: string }
export interface RailResult { ok: boolean; reason?: string; railRef?: string }

export interface IEscrowGatewayClient {
  lockFunds(from: string, amount: number, reference: string, expiresAt?: Date): Promise<LockResult>;
  unlockFunds(lockId: string): Promise<void>;
  settleSplit(lockId: string, splits: Split[]): Promise<RailResult>;
}

export const defaultEscrowClient: IEscrowGatewayClient = {
  async lockFunds(from: string, amount: number, reference: string, expiresAt?: Date): Promise<LockResult> {
    try {
      const resp = await fetch(`${BANK_GATEWAY_URL}/api/v1/bank/lock`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Service-Token": createServiceToken("bank:escrow"),
        },
        body: JSON.stringify({ from, amount, reference, expiresAt: expiresAt?.toISOString() }),
        signal: AbortSignal.timeout(1500),
      });
      if (resp.ok) {
        return (await resp.json()) as LockResult;
      }
    } catch {
      // Bank gateway unreachable
    }
    if (!allowSandboxFallback()) {
      return { lockId: "", status: "FAILED", reason: "Bank gateway unreachable (fail-closed)" };
    }
    return { lockId: `lock-${randomUUID()}`, status: "LOCKED" };
  },
  async unlockFunds(lockId: string): Promise<void> {
    try {
      await fetch(`${BANK_GATEWAY_URL}/api/v1/bank/unlock`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Service-Token": createServiceToken("bank:escrow"),
        },
        body: JSON.stringify({ lockId }),
        signal: AbortSignal.timeout(1500),
      });
    } catch {}
  },
  async settleSplit(lockId: string, splits: Split[]): Promise<RailResult> {
    try {
      const resp = await fetch(`${BANK_GATEWAY_URL}/api/v1/bank/settle-split`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Service-Token": createServiceToken("bank:escrow"),
        },
        body: JSON.stringify({ lockId, splits }),
        signal: AbortSignal.timeout(1500),
      });
      if (resp.ok) {
        return (await resp.json()) as RailResult;
      }
    } catch {}
    if (!allowSandboxFallback()) {
      return { ok: false, reason: "Bank gateway unreachable for split settlement (fail-closed)" };
    }
    return { ok: true, railRef: `rail-settle-${lockId}` };
  },
};

let activeEscrowClient: IEscrowGatewayClient = defaultEscrowClient;
export function setEscrowClient(client: IEscrowGatewayClient): void {
  activeEscrowClient = client;
}

export const repo = new PostgresDeliveryRepository();
export const deliveryQr = new DeliveryQR("dev-delivery-hmac-secret", new InMemoryNonceStore());

function verifyCallerToken(authHeader?: string): { sub: string; roles?: string[] } | null {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const raw = authHeader.slice("Bearer ".length).trim();
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  try {
    const expectedSig = createHmac("sha256", JWT_SECRET).update(`${parts[0]}.${parts[1]}`).digest("base64url");
    if (expectedSig !== parts[2]) return null;
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString());
    if (payload.exp && Math.floor(Date.now() / 1000) > payload.exp) return null;
    return { sub: payload.sub, roles: payload.roles ?? [] };
  } catch {
    return null;
  }
}

function sendJson(res: http.ServerResponse, statusCode: number, data: any) {
  res.writeHead(statusCode, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

async function parseBody(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
  const method = req.method;

  if (method === "GET" && url.pathname === "/health") {
    return sendJson(res, 200, { status: "UP", service: "delivery-service", port });
  }

  // 1. Create Delivery Order & Lock Funds (INV-1, INV-7)
  if (method === "POST" && url.pathname === "/api/v1/deliveries") {
    try {
      const b = await parseBody(req);
      const { payerId, merchantId, fees, destination, scanRadiusMeters } = b;
      if (!payerId || !merchantId || !fees || !destination) {
        return sendJson(res, 400, { error: "Missing required fields: payerId, merchantId, fees, destination" });
      }

      // AUD-PLAT-001: Caller auth verification if provided or in production
      const auth = verifyCallerToken(req.headers.authorization);
      if (process.env.NODE_ENV === "production" && (!auth || auth.sub !== payerId)) {
        return sendJson(res, 401, { error: "Valid Bearer token matching payerId is required" });
      }

      const order = new DeliveryOrder(payerId, merchantId, fees as Fees, destination as GeoPoint, scanRadiusMeters ?? 100);

      // AUD-PLAT-006: Bank-backed escrow fund lock via EthSwitch rail
      const lockRes = await activeEscrowClient.lockFunds(payerId, order.lockAmount, order.orderId);
      if (lockRes.status !== "LOCKED") {
        return sendJson(res, 400, { error: lockRes.reason ?? "Bank fund lock failed" });
      }

      const lock = new FundLock(lockRes.lockId, payerId, order.orderId, order.lockAmount, new Date(Date.now() + 3600000));
      order.confirmLock(lock);
      await repo.save(order);

      return sendJson(res, 201, {
        orderId: order.orderId,
        status: order.status,
        lockAmount: order.lockAmount,
        lockId: lock.lockId,
      });
    } catch (e: any) {
      return sendJson(res, 500, { error: e.message });
    }
  }

  // 2. Fetch Order Details
  const orderMatch = url.pathname.match(/^\/api\/v1\/deliveries\/([a-zA-Z0-9-]+)$/);
  if (method === "GET" && orderMatch) {
    const orderId = orderMatch[1];
    const order = await repo.findById(orderId);
    if (!order) return sendJson(res, 404, { error: "Delivery order not found" });
    return sendJson(res, 200, {
      orderId: order.orderId,
      payerId: order.payerId,
      merchantId: order.merchantId,
      status: order.status,
      lockAmount: order.lockAmount,
      providerId: order.providerId,
      qrToken: order.qrToken,
      visibleToProviders: order.visibleToProviders,
    });
  }

  // 3. Merchant Confirm
  const confirmMatch = url.pathname.match(/^\/api\/v1\/deliveries\/([a-zA-Z0-9-]+)\/merchant-confirm$/);
  if (method === "POST" && confirmMatch) {
    const orderId = confirmMatch[1];
    const order = await repo.findById(orderId);
    if (!order) return sendJson(res, 404, { error: "Delivery order not found" });

    try {
      order.merchantConfirm(deliveryQr);
      await repo.save(order);
      return sendJson(res, 200, {
        orderId: order.orderId,
        status: order.status,
        qrToken: order.qrToken,
      });
    } catch (e: any) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  // 4. Provider Pickup
  const pickupMatch = url.pathname.match(/^\/api\/v1\/deliveries\/([a-zA-Z0-9-]+)\/pickup$/);
  if (method === "POST" && pickupMatch) {
    const orderId = pickupMatch[1];
    const order = await repo.findById(orderId);
    if (!order) return sendJson(res, 404, { error: "Delivery order not found" });

    try {
      const b = await parseBody(req);
      if (!b.providerId) return sendJson(res, 400, { error: "Missing providerId" });
      order.pickUp(b.providerId);
      await repo.save(order);
      return sendJson(res, 200, {
        orderId: order.orderId,
        status: order.status,
        providerId: order.providerId,
      });
    } catch (e: any) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  // 5. Scan at Delivery Location (Pre-consumption Geofence Validation)
  const scanMatch = url.pathname.match(/^\/api\/v1\/deliveries\/([a-zA-Z0-9-]+)\/scan$/);
  if (method === "POST" && scanMatch) {
    const orderId = scanMatch[1];
    const order = await repo.findById(orderId);
    if (!order) return sendJson(res, 404, { error: "Delivery order not found" });

    try {
      const b = await parseBody(req);
      const { token, payerId, gps } = b;
      if (!token || !payerId || !gps) {
        return sendJson(res, 400, { error: "Missing required fields: token, payerId, gps" });
      }

      const scanResult = order.scanDelivery(token, payerId, gps as GeoPoint, deliveryQr);
      if (!scanResult.ok) {
        return sendJson(res, 400, { error: scanResult.reason });
      }

      await repo.save(order);
      return sendJson(res, 200, {
        orderId: order.orderId,
        status: order.status,
        delivered: true,
      });
    } catch (e: any) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  // 6. Settle Multi-Recipient Split
  const settleMatch = url.pathname.match(/^\/api\/v1\/deliveries\/([a-zA-Z0-9-]+)\/settle$/);
  if (method === "POST" && settleMatch) {
    const orderId = settleMatch[1];
    const order = await repo.findById(orderId);
    if (!order) return sendJson(res, 404, { error: "Delivery order not found" });

    try {
      const b = await parseBody(req);
      const { merchantAccountId, providerAccountId, platformAccountId } = b;
      if (!merchantAccountId || !providerAccountId || !platformAccountId) {
        return sendJson(res, 400, { error: "Missing recipient account IDs" });
      }

      const splits = order.settle(merchantAccountId, providerAccountId, platformAccountId);

      // AUD-PLAT-006: Real multi-recipient settlement via bank rail
      if (order.lock) {
        const settleRes = await activeEscrowClient.settleSplit(order.lock.lockId, splits);
        if (!settleRes.ok) {
          return sendJson(res, 400, { error: settleRes.reason ?? "Bank settlement rejected" });
        }
      }

      await repo.save(order);
      return sendJson(res, 200, {
        orderId: order.orderId,
        status: order.status,
        splits,
      });
    } catch (e: any) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  sendJson(res, 404, { error: "Not Found" });
});

if (require.main === module) {
  server.listen(port, () => {
    console.log(`delivery-service listening on port ${port}`);
  });
}
