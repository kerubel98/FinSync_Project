import http from "node:http";
import { createHmac } from "node:crypto";
import { EthSwitchGateway } from "./ethswitch-gateway";
import { NPGCardTokenizer } from "./npg-card-tokenizer";

const port = Number(process.env.PORT ?? 3002);
const mode = (process.env.ETHSWITCH_MODE as "SIMULATED_SANDBOX" | "HTTP_ENDPOINT") ?? "SIMULATED_SANDBOX";
const splitStrategy = (process.env.SPLIT_STRATEGY as "NATIVE" | "CLEARING_POOL_FALLBACK") ?? "NATIVE";
const WEBHOOK_SECRET = process.env.ETHSWITCH_WEBHOOK_SECRET ?? "dev-ethswitch-webhook-secret";
const LEDGER_URL = process.env.LEDGER_SERVICE_URL ?? "http://localhost:3005";
const ETHSWITCH_AUTH_SECRET = process.env.ETHSWITCH_AUTHORITY_SECRET ?? "dev-ethswitch-authority-secret";

if (process.env.NODE_ENV === "production") {
  if (!process.env.ETHSWITCH_WEBHOOK_SECRET || !process.env.ETHSWITCH_AUTHORITY_SECRET) {
    throw new Error("Production configuration error: ETHSWITCH_WEBHOOK_SECRET and ETHSWITCH_AUTHORITY_SECRET must be set in production");
  }
}

export interface ILedgerForwarder {
  creditPayer(userId: string, pullRef: string, amount: number, route: "IPS"): Promise<void>;
  notifySettlement(merchantId: string, amount: number, railRef: string, settlementDate: string): Promise<void>;
}

function createAuthorityJWT(sub: string, pullRef: string, amount: number, route: string): string {
  const h = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const p = Buffer.from(
    JSON.stringify({ sub, pullRef, amount, route, iss: "ethswitch", exp: Math.floor(Date.now() / 1000) + 300 })
  ).toString("base64url");
  const s = createHmac("sha256", ETHSWITCH_AUTH_SECRET).update(`${h}.${p}`).digest("base64url");
  return `${h}.${p}.${s}`;
}

export const defaultLedgerForwarder: ILedgerForwarder = {
  async creditPayer(userId: string, pullRef: string, amount: number, route: "IPS"): Promise<void> {
    const token = createAuthorityJWT(userId, pullRef, amount, route);
    const resp = await fetch(`${LEDGER_URL}/api/v1/ledger/payer-credit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, pullRef, amount, route, ethswitchAuthorityJWT: token }),
    });
    if (!resp.ok) {
      const err = await resp.text();
      throw new Error(`Failed to forward credit to ledger: ${err}`);
    }
  },
  async notifySettlement(merchantId: string, amount: number, railRef: string, settlementDate: string): Promise<void> {
    const token = createAuthorityJWT(merchantId, railRef, amount, "SETTLEMENT");
    const resp = await fetch(`${LEDGER_URL}/api/v1/ledger/settlement-notify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ merchantId, amount, railRef, settlementDate, ethswitchAuthorityJWT: token }),
    });
    if (!resp.ok) {
      const err = await resp.text();
      throw new Error(`Failed to forward settlement to ledger: ${err}`);
    }
  },
};

let activeLedgerForwarder: ILedgerForwarder = defaultLedgerForwarder;
export function setLedgerForwarder(forwarder: ILedgerForwarder): void {
  activeLedgerForwarder = forwarder;
}

export const gateway = new EthSwitchGateway({
  mode,
  splitStrategy,
  endpointUrl: process.env.ETHSWITCH_ENDPOINT_URL,
  apiKey: process.env.ETHSWITCH_API_KEY,
});

export const tokenizer = new NPGCardTokenizer({
  mode,
  endpointUrl: process.env.ETHSWITCH_ENDPOINT_URL,
  apiKey: process.env.ETHSWITCH_API_KEY,
});

// Idempotency store for inbound IPS & settlement webhooks (TTL-backed in Redis in production)
const processedWebhooks = new Set<string>();

function sendJson(res: http.ServerResponse, statusCode: number, data: unknown): void {
  res.writeHead(statusCode, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

async function readRawBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk: Buffer | string) => { body += chunk.toString(); });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

async function parseBody<T = Record<string, unknown>>(req: http.IncomingMessage): Promise<T> {
  const raw = await readRawBody(req);
  return (raw ? JSON.parse(raw) : {}) as T;
}

export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
  const method = req.method;

  if (method === "GET" && url.pathname === "/health") {
    return sendJson(res, 200, { status: "UP", service: "bank-gateway-service", mode, splitStrategy });
  }

  if (method === "POST" && url.pathname === "/api/v1/bank/verify-account") {
    try {
      const { userId, bankCode, bankReference } = await parseBody<{ userId?: string; bankCode?: string; bankReference?: string }>(req);
      if (!userId || !bankCode || !bankReference) {
        return sendJson(res, 400, { error: "userId, bankCode, and bankReference are required" });
      }
      const status = await gateway.requestAccountApproval(userId, bankCode, bankReference);
      return sendJson(res, 200, { status });
    } catch (e: unknown) {
      return sendJson(res, 500, { error: (e as Error).message });
    }
  }

  if (method === "POST" && url.pathname === "/api/v1/bank/pay") {
    try {
      const { from, to, amount, reference } = await parseBody<{ from?: string; to?: string; amount?: number; reference?: string }>(req);
      if (!from || !to || typeof amount !== "number" || !reference) {
        return sendJson(res, 400, { error: "from, to, amount, and reference are required" });
      }
      const result = await gateway.pay(from, to, amount, reference);
      return sendJson(res, result.ok ? 200 : 400, result);
    } catch (e: unknown) {
      return sendJson(res, 500, { error: (e as Error).message });
    }
  }

  if (method === "POST" && url.pathname === "/api/v1/bank/lock") {
    try {
      const { from, amount, expiresAt, reference } = await parseBody<{ from?: string; amount?: number; expiresAt?: string; reference?: string }>(req);
      if (!from || typeof amount !== "number" || !reference) {
        return sendJson(res, 400, { error: "from, amount, and reference are required" });
      }
      const exp = expiresAt ? new Date(expiresAt) : new Date(Date.now() + 900000);
      const result = await gateway.lockFunds(from, amount, exp, reference);
      return sendJson(res, result.status === "LOCKED" ? 200 : 400, result);
    } catch (e: unknown) {
      return sendJson(res, 500, { error: (e as Error).message });
    }
  }

  if (method === "POST" && url.pathname === "/api/v1/bank/unlock") {
    try {
      const { lockId } = await parseBody<{ lockId?: string }>(req);
      if (!lockId) return sendJson(res, 400, { error: "lockId is required" });
      await gateway.releaseLock(lockId);
      return sendJson(res, 200, { ok: true });
    } catch (e: unknown) {
      return sendJson(res, 500, { error: (e as Error).message });
    }
  }

  if (method === "POST" && url.pathname === "/api/v1/bank/settle-split") {
    try {
      const { lockId, splits } = await parseBody<{ lockId?: string; splits?: { recipientAccountId: string; amount: number; purpose: string }[] }>(req);
      if (!lockId || !Array.isArray(splits)) {
        return sendJson(res, 400, { error: "lockId and splits array are required" });
      }
      const result = await gateway.settleLock(lockId, splits);
      return sendJson(res, result.ok ? 200 : 400, result);
    } catch (e: unknown) {
      return sendJson(res, 500, { error: (e as Error).message });
    }
  }

  // --- Route A: NPG Card Tokenize & Pull ---
  if (method === "POST" && url.pathname === "/api/v1/npg/tokenize") {
    try {
      const { pan, cvv, expiry } = await parseBody<{ pan?: string; cvv?: string; expiry?: string }>(req);
      if (!pan || !cvv || !expiry) {
        return sendJson(res, 400, { error: "pan, cvv, and expiry are required" });
      }
      const npgCardToken = await tokenizer.tokenize(pan, cvv, expiry);
      return sendJson(res, 200, { npgCardToken });
    } catch (e: unknown) {
      return sendJson(res, 400, { error: (e as Error).message });
    }
  }

  if (method === "POST" && url.pathname === "/api/v1/npg/pull") {
    try {
      const { npgCardToken, amount, idempotencyKey } = await parseBody<{ npgCardToken?: string; amount?: number; idempotencyKey?: string }>(req);
      if (!npgCardToken || typeof amount !== "number" || !idempotencyKey) {
        return sendJson(res, 400, { error: "npgCardToken, amount, and idempotencyKey are required" });
      }
      const result = await gateway.pullFundsNPG(npgCardToken, amount, idempotencyKey);
      return sendJson(res, result.status === "OK" ? 200 : 400, result);
    } catch (e: unknown) {
      return sendJson(res, 500, { error: (e as Error).message });
    }
  }

  // --- Route B: IPS Account Connect & Pull ---
  if (method === "POST" && url.pathname === "/api/v1/ips/connect") {
    try {
      const { userId, bankCode, kycPackJWT } = await parseBody<{ userId?: string; bankCode?: string; kycPackJWT?: string }>(req);
      if (!userId || !bankCode || !kycPackJWT) {
        return sendJson(res, 400, { error: "userId, bankCode, and kycPackJWT are required" });
      }
      const result = await gateway.initiateIPSConnect(userId, bankCode, kycPackJWT);
      return sendJson(res, 200, result);
    } catch (e: unknown) {
      return sendJson(res, 400, { error: (e as Error).message });
    }
  }

  if (method === "POST" && url.pathname === "/api/v1/ips/pull") {
    try {
      const { connectionToken, amount, idempotencyKey } = await parseBody<{ connectionToken?: string; amount?: number; idempotencyKey?: string }>(req);
      if (!connectionToken || typeof amount !== "number" || !idempotencyKey) {
        return sendJson(res, 400, { error: "connectionToken, amount, and idempotencyKey are required" });
      }
      const result = await gateway.pullFundsIPS(connectionToken, amount, idempotencyKey);
      return sendJson(res, result.status === "PENDING" ? 202 : 400, result);
    } catch (e: unknown) {
      return sendJson(res, 500, { error: (e as Error).message });
    }
  }

  // --- Inbound IPS Pull Confirmation Webhook ---
  if (method === "POST" && url.pathname === "/api/v1/ips/webhook") {
    try {
      const raw = await readRawBody(req);
      const sig = String(req.headers["x-ethswitch-signature"] ?? "");
      if (!EthSwitchGateway.verifyWebhookSignature(raw, sig, WEBHOOK_SECRET)) {
        return sendJson(res, 403, { error: "Invalid EthSwitch webhook signature" });
      }
      const body = JSON.parse(raw) as { pullRef?: string; status?: string; amount?: number; userId?: string };
      if (!body.pullRef || !body.status || typeof body.amount !== "number" || !body.userId) {
        return sendJson(res, 400, { error: "Invalid webhook payload" });
      }
      if (processedWebhooks.has(`ips:${body.pullRef}`)) {
        return sendJson(res, 200, { ok: true, idempotent: true, pullRef: body.pullRef });
      }
      processedWebhooks.add(`ips:${body.pullRef}`);

      // AUD-PULL-001: Forward confirmed pull to ledger-service
      if (body.status === "SUCCESS" || body.status === "CREDITED") {
        await activeLedgerForwarder.creditPayer(body.userId, body.pullRef, Math.round(body.amount * 100) / 100, "IPS");
      }

      return sendJson(res, 200, {
        ok: true,
        pullRef: body.pullRef,
        status: body.status,
        userId: body.userId,
        amount: Math.round(body.amount * 100) / 100,
        ledgerForwarded: true,
      });
    } catch (e: unknown) {
      return sendJson(res, 400, { error: (e as Error).message });
    }
  }

  // --- Shared: Payment Push to EthSwitch Settlement ---
  if (method === "POST" && url.pathname === "/api/v1/bank/payment-push") {
    try {
      const { payerWalletRef, merchantSettlementAccountId, amount, paymentRef } = await parseBody<{
        payerWalletRef?: string;
        merchantSettlementAccountId?: string;
        amount?: number;
        paymentRef?: string;
      }>(req);
      if (!payerWalletRef || !merchantSettlementAccountId || typeof amount !== "number" || !paymentRef) {
        return sendJson(res, 400, { error: "payerWalletRef, merchantSettlementAccountId, amount, and paymentRef are required" });
      }
      const result = await gateway.paymentPush(payerWalletRef, merchantSettlementAccountId, amount, paymentRef);
      return sendJson(res, result.ok ? 200 : 400, result);
    } catch (e: unknown) {
      return sendJson(res, 500, { error: (e as Error).message });
    }
  }

  // --- T+1 Settlement Webhook ---
  if (method === "POST" && url.pathname === "/api/v1/settlement/webhook") {
    try {
      const raw = await readRawBody(req);
      const sig = String(req.headers["x-ethswitch-signature"] ?? "");
      if (!EthSwitchGateway.verifyWebhookSignature(raw, sig, WEBHOOK_SECRET)) {
        return sendJson(res, 403, { error: "Invalid EthSwitch webhook signature" });
      }
      const body = JSON.parse(raw) as { merchantId?: string; amount?: number; railRef?: string; settlementDate?: string };
      if (!body.merchantId || typeof body.amount !== "number" || !body.railRef || !body.settlementDate) {
        return sendJson(res, 400, { error: "Invalid settlement webhook payload" });
      }
      if (processedWebhooks.has(`settle:${body.railRef}`)) {
        return sendJson(res, 200, { ok: true, idempotent: true, railRef: body.railRef });
      }
      processedWebhooks.add(`settle:${body.railRef}`);

      // AUD-PULL-001: Forward T+1 settlement to ledger-service
      await activeLedgerForwarder.notifySettlement(body.merchantId, Math.round(body.amount * 100) / 100, body.railRef, body.settlementDate);
      await gateway.notifySettlement(body.merchantId, body.amount, body.railRef, body.settlementDate);
      return sendJson(res, 200, { ok: true, railRef: body.railRef, settled: true, ledgerForwarded: true });
    } catch (e: unknown) {
      return sendJson(res, 400, { error: (e as Error).message });
    }
  }

  return sendJson(res, 404, { error: "Not Found" });
});

if (require.main === module) {
  server.listen(port, () => {
    console.log(`bank-gateway-service listening on port ${port} [Mode: ${mode}, Split: ${splitStrategy}]`);
  });
}
