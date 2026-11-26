import http from "node:http";
import { createHmac } from "node:crypto";
import { PostgresMerchantRepository } from "./postgres-merchant.repository";
import { Merchant, MerchantAccount, MerchantKind } from "./merchant";
import { Cashier, CashierEligibility } from "./cashier";
import { GovernancePolicy } from "./governance-policy";
import { InventoryItem } from "./inventory";
import { TillSession } from "./till-session";

const port = Number(process.env.PORT ?? 3004);
const JWT_SECRET = process.env.JWT_SECRET ?? "dev-only-secret-do-not-use-in-prod";

if (process.env.NODE_ENV === "production") {
  if (!process.env.JWT_SECRET) {
    throw new Error("Production configuration error: JWT_SECRET must be set in production");
  }
}

export const repo = new PostgresMerchantRepository();
export const eligibility = new CashierEligibility(repo);

export function verifyCallerToken(authHeader?: string): { sub: string; roles?: string[] } | null {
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
    return sendJson(res, 200, { status: "UP", service: "merchant-service", port });
  }

  // 1. Register Merchant
  if (method === "POST" && url.pathname === "/api/v1/merchants") {
    try {
      const b = await parseBody(req);
      if (!b.ownerUserId || !b.tin || !b.kind) {
        return sendJson(res, 400, { error: "Missing required fields: ownerUserId, tin, kind" });
      }

      // Check reverse anti-collusion: cannot register business if active cashier
      const activeCashierships = await repo.countActiveCashierships(b.ownerUserId);
      const regCheck = eligibility.mayRegisterBusiness(activeCashierships);
      if (!regCheck.allowed) {
        return sendJson(res, 403, { error: regCheck.reason });
      }

      const merchant = new Merchant(b.ownerUserId, b.tin, b.kind as MerchantKind);
      if (Array.isArray(b.accounts)) {
        for (const a of b.accounts) {
          merchant.addAccount(new MerchantAccount(a.accountId, a.bankCode, a.maskedNumber));
        }
      }

      // Auto-authorize physical merchants with valid TIN for Phase 0
      merchant.authorize(true, b.kind === "VIRTUAL");
      await repo.saveMerchant(merchant);

      // Default to strict governance policy
      await repo.saveGovernancePolicy(merchant.merchantId, GovernancePolicy.strict(), "system");

      return sendJson(res, 201, {
        merchantId: merchant.merchantId,
        tin: merchant.tin,
        authStatus: merchant.authStatus,
        accounts: merchant.getAccounts(),
      });
    } catch (e: any) {
      return sendJson(res, 500, { error: e.message });
    }
  }

  // 2. Get Merchant Profile
  const merchantMatch = url.pathname.match(/^\/api\/v1\/merchants\/([a-zA-Z0-9-]+)$/);
  if (method === "GET" && merchantMatch) {
    const merchantId = merchantMatch[1];
    const m = await repo.findMerchantById(merchantId);
    if (!m) return sendJson(res, 404, { error: "Merchant not found" });
    return sendJson(res, 200, {
      merchantId: m.merchantId,
      ownerUserId: m.ownerUserId,
      tin: m.tin,
      kind: m.kind,
      authStatus: m.authStatus,
      accounts: m.getAccounts(),
      canSell: m.canSell(),
    });
  }

  // 3. Onboard Cashier with Anti-Collusion Check
  const cashierMatch = url.pathname.match(/^\/api\/v1\/merchants\/([a-zA-Z0-9-]+)\/cashiers$/);
  if (method === "POST" && cashierMatch) {
    const merchantId = cashierMatch[1];
    try {
      const b = await parseBody(req);
      if (!b.userId) return sendJson(res, 400, { error: "Missing userId" });

      // AUD-PLAT-001: Caller auth verification if provided or in production
      const auth = verifyCallerToken(req.headers.authorization);
      if (process.env.NODE_ENV === "production" && (!auth || auth.sub !== merchantId)) {
        return sendJson(res, 401, { error: "Valid Bearer token matching merchantId is required" });
      }

      const m = await repo.findMerchantById(merchantId);
      if (!m) return sendJson(res, 404, { error: "Merchant not found" });

      // Anti-collusion separation of interest
      const check = await eligibility.check(b.userId, m);
      if (!check.eligible) {
        return sendJson(res, 403, { error: check.reason });
      }

      const cashier = new Cashier(b.userId, merchantId);
      await repo.saveCashier(cashier);

      return sendJson(res, 201, {
        cashierId: cashier.cashierId,
        userId: cashier.userId,
        merchantId: cashier.merchantId,
        active: cashier.active,
      });
    } catch (e: any) {
      return sendJson(res, 500, { error: e.message });
    }
  }

  // 4. Inventory Item Upsert
  const invMatch = url.pathname.match(/^\/api\/v1\/merchants\/([a-zA-Z0-9-]+)\/inventory$/);
  if (method === "POST" && invMatch) {
    const merchantId = invMatch[1];
    try {
      const b = await parseBody(req);
      if (!b.itemId || !b.name || typeof b.price !== "number") {
        return sendJson(res, 400, { error: "Missing required fields: itemId, name, price" });
      }

      const item = new InventoryItem(b.itemId, merchantId, b.name, b.price, b.stock ?? 100);
      await repo.saveInventoryItem(item);

      return sendJson(res, 201, {
        itemId: item.itemId,
        merchantId: item.merchantId,
        name: item.name,
        price: item.currentPrice,
      });
    } catch (e: any) {
      return sendJson(res, 500, { error: e.message });
    }
  }

  // 5. Inventory Price Lookup (IPriceSource)
  const itemMatch = url.pathname.match(/^\/api\/v1\/merchants\/([a-zA-Z0-9-]+)\/inventory\/([a-zA-Z0-9-_]+)$/);
  if (method === "GET" && itemMatch) {
    const merchantId = itemMatch[1];
    const itemId = itemMatch[2];
    const item = await repo.lookupInventory(merchantId, itemId);
    if (!item) return sendJson(res, 404, { error: "Item not found" });
    return sendJson(res, 200, item);
  }

  // 6. Update Governance Policy
  const govMatch = url.pathname.match(/^\/api\/v1\/merchants\/([a-zA-Z0-9-]+)\/governance$/);
  if (method === "PUT" && govMatch) {
    const merchantId = govMatch[1];
    try {
      const b = await parseBody(req);
      const policy = b.preset === "loose" ? GovernancePolicy.loose() : GovernancePolicy.strict();
      await repo.saveGovernancePolicy(merchantId, policy, b.changedBy ?? "merchant-admin");
      return sendJson(res, 200, {
        merchantId,
        preset: b.preset ?? "strict",
        qrTtlSeconds: policy.qrTtlSeconds(),
      });
    } catch (e: any) {
      return sendJson(res, 500, { error: e.message });
    }
  }

  // 7. Open Till Session
  const tillOpenMatch = url.pathname.match(/^\/api\/v1\/merchants\/([a-zA-Z0-9-]+)\/tills\/open$/);
  if (method === "POST" && tillOpenMatch) {
    const merchantId = tillOpenMatch[1];
    try {
      const b = await parseBody(req);
      if (!b.cashierId || !b.registerId) {
        return sendJson(res, 400, { error: "Missing required fields: cashierId, registerId" });
      }

      // AUD-PLAT-001: Caller auth verification if provided or in production
      const auth = verifyCallerToken(req.headers.authorization);
      if (process.env.NODE_ENV === "production" && (!auth || auth.sub !== b.cashierId)) {
        return sendJson(res, 401, { error: "Valid Bearer token matching cashierId is required" });
      }

      const merchant = await repo.findMerchantById(merchantId);
      if (!merchant) return sendJson(res, 404, { error: "Merchant not found" });

      const cashier = await repo.findCashierById(b.cashierId);
      if (!cashier || !cashier.active) {
        return sendJson(res, 403, { error: "Cashier not found or inactive" });
      }
      if (cashier.merchantId !== merchantId) {
        return sendJson(res, 403, { error: "Cashier belongs to a different merchant" });
      }

      // Check active register session
      const existingRegisterSession = await repo.findActiveTillSession(merchantId, b.registerId);
      if (existingRegisterSession) {
        return sendJson(res, 409, {
          error: `Register ${b.registerId} already has an active till session (${existingRegisterSession.sessionId})`,
        });
      }

      // Check active cashier session
      const existingCashierSession = await repo.findActiveCashierSession(b.cashierId);
      if (existingCashierSession) {
        return sendJson(res, 409, {
          error: `Cashier ${b.cashierId} already has an active till session (${existingCashierSession.sessionId})`,
        });
      }

      const session = new TillSession(merchantId, b.cashierId, b.registerId, Number(b.openingFloat ?? 0));
      await repo.saveTillSession(session);

      return sendJson(res, 201, session.toJSON());
    } catch (e: any) {
      return sendJson(res, 500, { error: e.message });
    }
  }

  // 8. Record Till Transaction (Cash sale, QR sale, Cash drop)
  const tillTxMatch = url.pathname.match(/^\/api\/v1\/merchants\/([a-zA-Z0-9-]+)\/tills\/([a-zA-Z0-9-]+)\/transactions$/);
  if (method === "POST" && tillTxMatch) {
    const merchantId = tillTxMatch[1];
    const sessionId = tillTxMatch[2];
    try {
      const b = await parseBody(req);
      const session = await repo.findTillSessionById(sessionId);
      if (!session || session.merchantId !== merchantId) {
        return sendJson(res, 404, { error: "Till session not found" });
      }

      let tx;
      if (b.type === "CASH_SALE") {
        tx = session.recordCashSale(Number(b.amount), b.reference);
      } else if (b.type === "QR_SALE") {
        tx = session.recordQRSale(Number(b.amount), b.reference ?? b.paymentId);
      } else if (b.type === "CASH_DROP") {
        tx = session.recordCashDrop(Number(b.amount), b.reason ?? b.reference ?? "Safe drop");
      } else {
        return sendJson(res, 400, { error: "Invalid transaction type" });
      }

      await repo.saveTillSession(session);
      return sendJson(res, 201, { tx, session: session.toJSON() });
    } catch (e: any) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  // 9. Close Till Session & Reconcile
  const tillCloseMatch = url.pathname.match(/^\/api\/v1\/merchants\/([a-zA-Z0-9-]+)\/tills\/close$/);
  if (method === "POST" && tillCloseMatch) {
    const merchantId = tillCloseMatch[1];
    try {
      const b = await parseBody(req);
      if (typeof b.countedCash !== "number") {
        return sendJson(res, 400, { error: "Missing required field: countedCash" });
      }

      let session: TillSession | null = null;
      if (b.sessionId) {
        session = await repo.findTillSessionById(b.sessionId);
      } else if (b.registerId) {
        session = await repo.findActiveTillSession(merchantId, b.registerId);
      } else if (b.cashierId) {
        session = await repo.findActiveCashierSession(b.cashierId);
      }

      if (!session || session.merchantId !== merchantId) {
        return sendJson(res, 404, { error: "Active till session not found" });
      }

      const report = session.close(b.countedCash, b.notes);
      await repo.saveTillSession(session);

      return sendJson(res, 200, report);
    } catch (e: any) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  // 10. Get Till Session Details
  const tillGetMatch = url.pathname.match(/^\/api\/v1\/merchants\/([a-zA-Z0-9-]+)\/tills\/([a-zA-Z0-9-]+)$/);
  if (method === "GET" && tillGetMatch) {
    const merchantId = tillGetMatch[1];
    const sessionId = tillGetMatch[2];
    const session = await repo.findTillSessionById(sessionId);
    if (!session || session.merchantId !== merchantId) {
      return sendJson(res, 404, { error: "Till session not found" });
    }
    return sendJson(res, 200, session.toJSON());
  }

  // 11. Get Active Till Session for Register
  const tillActiveMatch = url.pathname.match(/^\/api\/v1\/merchants\/([a-zA-Z0-9-]+)\/tills\/active\/([a-zA-Z0-9-_]+)$/);
  if (method === "GET" && tillActiveMatch) {
    const merchantId = tillActiveMatch[1];
    const registerId = tillActiveMatch[2];
    const session = await repo.findActiveTillSession(merchantId, registerId);
    if (!session) {
      return sendJson(res, 404, { error: `No active till session on register ${registerId}` });
    }
    return sendJson(res, 200, session.toJSON());
  }

  sendJson(res, 404, { error: "Not Found" });
});

if (require.main === module) {
  server.listen(port, () => {
    console.log(`merchant-service listening on port ${port}`);
  });
}
