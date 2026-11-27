import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createHmac, timingSafeEqual } from "node:crypto";
import { Pool } from "pg";
import { CreateParams, IPriceSource, PaymentMode, PaymentRequest, Role } from "./payment-request";
import { InMemoryNonceStore, QRTokenService } from "./qr-token";
import { AsymmetricQRTokenService, RedisNonceStore } from "./asymmetric-token-service";
import { PostgresPaymentRepository } from "./postgres-payment.repository";
import { getDashboardHtml } from "./dashboard-html";
import { getOpenApiSpec } from "./openapi-spec";

const port = Number(process.env.PORT ?? 3003);
const signingMode = process.env.SIGNING_MODE ?? "ASYMMETRIC_ECDSA";
const JWT_SECRET = process.env.JWT_SECRET ?? "dev-only-secret-do-not-use-in-prod";

if (process.env.NODE_ENV === "production") {
  if (!process.env.JWT_SECRET || !process.env.HMAC_SECRET) {
    throw new Error("Production configuration error: JWT_SECRET and HMAC_SECRET must be set in production");
  }
}

function verifyBearerToken(authHeader?: string): { sub?: string } | null {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [h, p, sig] = parts;
  const expected = createHmac("sha256", JWT_SECRET).update(`${h}.${p}`).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(p, "base64url").toString("utf8")) as { sub?: string; exp?: number };
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

// Cryptographic infrastructure
const ecKeys = AsymmetricQRTokenService.generateECKeyPair();
const redisNonceStore = new RedisNonceStore();
export const asymmetricQR = new AsymmetricQRTokenService(ecKeys, redisNonceStore);

const devHmacSecret = process.env.HMAC_SECRET ?? "dev-hmac-secret-only";
export const hmacQR = new QRTokenService(devHmacSecret, new InMemoryNonceStore());

export const paymentStore = new Map<string, PaymentRequest>();
export const paymentRepo = new PostgresPaymentRepository();

async function loadPayment(paymentId: string): Promise<PaymentRequest | undefined> {
  const cached = paymentStore.get(paymentId);
  if (cached) return cached;
  try {
    const fromDb = await paymentRepo.findEntityById(paymentId);
    if (fromDb) paymentStore.set(paymentId, fromDb);
    return fromDb;
  } catch {
    return undefined;
  }
}

async function persistPayment(pr: PaymentRequest): Promise<void> {
  paymentStore.set(pr.paymentId, pr);
  try {
    await paymentRepo.save(pr);
  } catch (err) {
    console.warn("[payment-service] Postgres persist warning:", (err as Error).message);
  }
}

export interface IWalletPaymentClient {
  getPayerBalance(userId: string): Promise<number>;
  paymentPush(payerWalletRef: string, merchantSettlementAccountId: string, amount: number, paymentRef: string): Promise<{ ok: boolean; railRef?: string; reason?: string }>;
  debitPayerWallet(userId: string, paymentId: string, amount: number): Promise<{ newBalance: number }>;
  creditPayerWallet?(userId: string, paymentId: string, amount: number): Promise<{ newBalance: number }>;
}

const LEDGER_URL = process.env.LEDGER_SERVICE_URL ?? "http://localhost:3005";
const BANK_GW_URL = process.env.BANK_GATEWAY_URL ?? "http://localhost:3002";

let walletClient: IWalletPaymentClient = {
  async getPayerBalance(userId: string): Promise<number> {
    const resp = await fetch(`${LEDGER_URL}/api/v1/ledger/payer/${encodeURIComponent(userId)}/balance`);
    if (!resp.ok) throw new Error("Failed to query payer balance");
    const data = (await resp.json()) as { balance?: number };
    return data.balance ?? 0;
  },
  async paymentPush(payerWalletRef: string, merchantSettlementAccountId: string, amount: number, paymentRef: string) {
    const resp = await fetch(`${BANK_GW_URL}/api/v1/bank/payment-push`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payerWalletRef, merchantSettlementAccountId, amount, paymentRef }),
    });
    return (await resp.json()) as { ok: boolean; railRef?: string; reason?: string };
  },
  async debitPayerWallet(userId: string, paymentId: string, amount: number): Promise<{ newBalance: number }> {
    const resp = await fetch(`${LEDGER_URL}/api/v1/ledger/payer-debit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, paymentId, amount }),
    });
    const data = (await resp.json()) as { newBalance?: number; error?: string };
    if (!resp.ok) throw new Error(data.error ?? "Failed to debit payer wallet");
    return { newBalance: data.newBalance ?? 0 };
  },
};

export function setWalletClient(client: IWalletPaymentClient): void {
  walletClient = client;
}

// Database pool for live merchant account and inventory queries (INV-2, INV-3)
export const dbPool = new Pool({
  host: process.env.PGHOST ?? "localhost",
  port: Number(process.env.PGPORT ?? 5433),
  database: process.env.PGDATABASE ?? "finsync",
  user: process.env.PGUSER ?? "finsync",
  password: process.env.PGPASSWORD ?? "finsync_dev_only",
  max: 5,
});

// Cache for inventory items and registered merchant accounts
const inventoryCache = new Map<string, { name: string; price: number }>();
const merchantAccountsCache = new Map<string, Set<string>>();

export interface MerchantAccountInfo {
  exists: boolean;
  authorized: boolean;
  authStatus?: string;
  accounts: Set<string>;
}

export async function fetchMerchantAccountInfo(merchantId: string): Promise<MerchantAccountInfo> {
  try {
    const res = await dbPool.query(
      `SELECT m.auth_status, a.account_id 
       FROM merchants m 
       LEFT JOIN merchant_accounts a ON a.merchant_id = m.merchant_id 
       WHERE m.merchant_id::text = $1`,
      [merchantId]
    );
    if (res.rows.length === 0) {
      return { exists: false, authorized: false, accounts: new Set() };
    }
    const authStatus = res.rows[0].auth_status;
    const isAuthorized = authStatus === "AUTHORIZED";
    const accounts = new Set<string>();
    for (const r of res.rows) {
      if (r.account_id) {
        accounts.add(r.account_id);
      }
    }
    merchantAccountsCache.set(merchantId, accounts);
    return {
      exists: true,
      authorized: isAuthorized,
      authStatus,
      accounts,
    };
  } catch {
    // Fail closed if database unreachable
    return { exists: false, authorized: false, accounts: new Set() };
  }
}

export async function fetchMerchantAccounts(merchantId: string): Promise<Set<string>> {
  const info = await fetchMerchantAccountInfo(merchantId);
  return info.accounts;
}

export async function syncMerchantInventory(merchantId: string, itemIds: string[]): Promise<void> {
  try {
    const res = await dbPool.query(
      `SELECT item_id, name, price FROM inventory_items WHERE merchant_id::text = $1 AND item_id = ANY($2)`,
      [merchantId, itemIds]
    );
    for (const row of res.rows) {
      inventoryCache.set(`${merchantId}:${row.item_id}`, {
        name: row.name,
        price: Number(row.price),
      });
    }
  } catch {
    // Fail closed
  }
}

export const dynamicPriceSource: IPriceSource = {
  lookup(merchantId: string, itemId: string) {
    const key = `${merchantId}:${itemId}`;
    return inventoryCache.get(key);
  },
};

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

  if (method === "GET" && (url.pathname === "/" || url.pathname === "/dashboard")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(getDashboardHtml());
  }

  // OpenAPI 3.1 JSON Specification
  if (method === "GET" && url.pathname === "/openapi.json") {
    return sendJson(res, 200, getOpenApiSpec());
  }

  // Interactive Swagger UI Documentation
  if (method === "GET" && (url.pathname === "/docs" || url.pathname === "/docs/")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>FinSync on EthSwitch — Interactive API Documentation</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.11.0/swagger-ui.css" />
  <link rel="icon" type="image/png" href="https://unpkg.com/swagger-ui-dist@5.11.0/favicon-32x32.png" sizes="32x32" />
  <style>
    body { margin: 0; background: #0A0E1F; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; }
    .topbar { display: none !important; }
    .swagger-ui { background: #0F142A; border-radius: 8px; margin: 24px auto; max-width: 1280px; padding: 24px; box-shadow: 0 8px 32px rgba(0,0,0,0.5); }
    .swagger-ui .info .title { color: #F27421 !important; }
    .swagger-ui .scheme-container { background: #171E3D !important; border-radius: 6px; box-shadow: none !important; }
    .swagger-ui .info, .swagger-ui .info p, .swagger-ui .info li, .swagger-ui .opblock-tag, .swagger-ui .opblock .opblock-summary-description { color: #E2E8F0 !important; }
  </style>
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5.11.0/swagger-ui-bundle.js"></script>
  <script>
    window.onload = function() {
      window.ui = SwaggerUIBundle({
        url: "/openapi.json",
        dom_id: "#swagger-ui",
        deepLinking: true,
        presets: [
          SwaggerUIBundle.presets.apis,
          SwaggerUIBundle.SwaggerUIStandalonePreset
        ],
        layout: "BaseLayout"
      });
    };
  </script>
</body>
</html>`);
  }

  // Serve mobile screen designs
  if (method === "GET" && url.pathname.startsWith("/designs/")) {
    const fileName = path.basename(url.pathname);
    // Search possible locations for designs/
    const possiblePaths = [
      path.resolve(process.cwd(), "../../../designs", fileName),
      path.resolve(__dirname, "../../../../../designs", fileName),
      path.resolve(process.cwd(), "designs", fileName),
      path.resolve(__dirname, "../../../../designs", fileName),
    ];
    for (const p of possiblePaths) {
      if (fs.existsSync(p)) {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        return res.end(fs.readFileSync(p, "utf-8"));
      }
    }
    return sendJson(res, 404, { error: `Design file ${fileName} not found` });
  }

  if (method === "GET" && url.pathname === "/health") {
    return sendJson(res, 200, { status: "UP", service: "payment-service", signingMode });
  }

  // Public key distribution for mobile clients (JWKS-style)
  if (method === "GET" && url.pathname === "/api/v1/payments/public-key") {
    return sendJson(res, 200, {
      algorithm: "ES256",
      curve: "P-256",
      publicKeyPem: ecKeys.publicKey,
    });
  }

  // Create payment request
  if (method === "POST" && url.pathname === "/api/v1/payments") {
    try {
      const body = await parseBody(req);
      if (!body.merchantId || !body.destinationAccountId || !body.items || !body.createdBy) {
        return sendJson(res, 400, { error: "Missing required fields: merchantId, destinationAccountId, items, createdBy" });
      }

      // INV-2 & AUD-PLAT-024: Validate merchant exists and has AUTHORIZED status
      const merchantInfo = await fetchMerchantAccountInfo(body.merchantId);
      if (!merchantInfo.exists) {
        return sendJson(res, 404, {
          error: `Merchant not found: ${body.merchantId}`,
        });
      }
      if (!merchantInfo.authorized) {
        return sendJson(res, 403, {
          error: `Merchant authorization check failed: merchant ${body.merchantId} has status '${merchantInfo.authStatus}', must be 'AUTHORIZED'`,
        });
      }

      // INV-2: Destination account must be in merchant's registered accounts
      if (!merchantInfo.accounts.has(body.destinationAccountId)) {
        return sendJson(res, 403, {
          error: `Beneficiary lockdown: destination account ${body.destinationAccountId} is not a registered account for merchant ${body.merchantId}`,
        });
      }

      // INV-3: Sync inventory prices from merchant catalog before cart calculation
      const itemIds = body.items.map((i: any) => i.itemId);
      await syncMerchantInventory(body.merchantId, itemIds);

      // AUD-PLAT-004: All items must be listed in inventory (fail closed)
      for (const it of body.items) {
        if (!dynamicPriceSource.lookup(body.merchantId, it.itemId)) {
          return sendJson(res, 400, {
            error: `Item not listed in merchant catalog: ${it.itemId}`,
          });
        }
      }

      const params: CreateParams = {
        merchantId: body.merchantId,
        destinationAccountId: body.destinationAccountId,
        registeredAccountIds: merchantInfo.accounts,
        createdBy: body.createdBy,
        mode: body.mode as PaymentMode,
        items: body.items,
        prices: dynamicPriceSource,
      };
      const pr = PaymentRequest.create(params);
      await persistPayment(pr);
      return sendJson(res, 201, {
        paymentId: pr.paymentId,
        status: pr.status,
        total: pr.total,
        lines: pr.lines,
      });
    } catch (e: any) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  // Retrieve payment details
  const matchGet = url.pathname.match(/^\/api\/v1\/payments\/([a-zA-Z0-9-]+)$/);
  if (method === "GET" && matchGet) {
    const pr = await loadPayment(matchGet[1]);
    if (!pr) return sendJson(res, 404, { error: "Payment not found" });
    return sendJson(res, 200, {
      paymentId: pr.paymentId,
      status: pr.status,
      total: pr.total,
      lines: pr.lines,
      qr: pr.qr,
      assignedTo: pr.assignedTo,
    });
  }

  // Submit for approval
  const matchSubmit = url.pathname.match(/^\/api\/v1\/payments\/([a-zA-Z0-9-]+)\/submit-approval$/);
  if (method === "POST" && matchSubmit) {
    const pr = await loadPayment(matchSubmit[1]);
    if (!pr) return sendJson(res, 404, { error: "Payment not found" });
    try {
      pr.submitForApproval();
      await persistPayment(pr);
      return sendJson(res, 200, { paymentId: pr.paymentId, status: pr.status });
    } catch (e: any) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  // Merchant Approve & Issue QR
  const matchApprove = url.pathname.match(/^\/api\/v1\/payments\/([a-zA-Z0-9-]+)\/approve$/);
  if (method === "POST" && matchApprove) {
    const pr = await loadPayment(matchApprove[1]);
    if (!pr) return sendJson(res, 404, { error: "Payment not found" });
    try {
      const { role } = await parseBody(req);
      const tokenData = asymmetricQR.issuePaymentToken(pr.paymentId, pr.merchantId, 180);
      pr.approve(role as Role, tokenData);
      await persistPayment(pr);
      return sendJson(res, 200, { paymentId: pr.paymentId, status: pr.status, qr: pr.qr });
    } catch (e: any) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  // Mark Paid with QR Token Validation (INV-4)
  const matchPay = url.pathname.match(/^\/api\/v1\/payments\/([a-zA-Z0-9-]+)\/pay$/);
  if (method === "POST" && matchPay) {
    const pr = await loadPayment(matchPay[1]);
    if (!pr) return sendJson(res, 404, { error: "Payment not found" });
    try {
      const { payerId, bankAccountId, token, source, paymentRef } = await parseBody(req) as {
        payerId?: string;
        bankAccountId?: string;
        token?: string;
        source?: "WALLET" | "DIRECT";
        paymentRef?: string;
      };
      if (!payerId || !bankAccountId) {
        return sendJson(res, 400, { error: "Missing required fields: payerId, bankAccountId" });
      }

      if (source === "WALLET") {
        // AUD-PULL-003: Require Bearer auth matching payerId before consuming single-use resources
        const auth = verifyBearerToken(req.headers.authorization);
        if (!auth || auth.sub !== payerId) {
          return sendJson(res, 401, { error: "Valid Bearer token matching payerId is required for WALLET payments" });
        }
      }

      // INV-4: Must provide valid signed asymmetric QR token
      if (!token) {
        return sendJson(res, 400, { error: "Asymmetric QR token is required to execute payment" });
      }

      const validation = asymmetricQR.validate(token, new Date(), true);
      if (!validation.valid) {
        return sendJson(res, 400, { error: `Invalid QR token: ${validation.reason}` });
      }

      if (validation.payload?.ref !== pr.paymentId) {
        return sendJson(res, 400, { error: "QR token payment reference does not match this payment request" });
      }

      // AUD-PLAT-023: Token must match merchant ID and retail checkout kind
      if (validation.payload?.mid !== pr.merchantId) {
        return sendJson(res, 400, {
          error: `QR token merchant (${validation.payload?.mid}) does not match payment merchant (${pr.merchantId})`,
        });
      }
      if (validation.payload?.k && validation.payload.k !== "PAYMENT") {
        return sendJson(res, 400, {
          error: `Invalid QR token kind for payment: ${validation.payload?.k}`,
        });
      }

      if (source === "WALLET") {
        const ref = paymentRef ?? pr.paymentId;

        // Guard 1: Pre-check PAYER_BALANCE >= pr.total before dispatching to EthSwitch
        const available = await walletClient.getPayerBalance(payerId);
        if (available < pr.total) {
          return sendJson(res, 400, {
            error: `Insufficient PAYER_BALANCE: available ${available}, required ${pr.total}`,
          });
        }

        // Guard 2: Single-use paymentRef nonce gate using redisNonceStore
        if (!redisNonceStore.consume(`wallet-pay:${ref}`, 900)) {
          return sendJson(res, 409, { error: `Duplicate paymentRef nonce: ${ref}` });
        }

        const debitRes = await walletClient.debitPayerWallet(payerId, pr.paymentId, pr.total);
        const pushRes = await walletClient.paymentPush(bankAccountId, pr.destinationAccountId, pr.total, ref);
        if (!pushRes.ok) {
          if (walletClient.creditPayerWallet) {
            try {
              await walletClient.creditPayerWallet(payerId, `comp-${ref}`, pr.total);
            } catch (compErr) {
              console.error("Failed to compensate payer debit:", compErr);
            }
          }
          return sendJson(res, 400, { error: pushRes.reason ?? "EthSwitch payment push rejected" });
        }

        pr.markPaid(payerId, bankAccountId);
        await persistPayment(pr);
        return sendJson(res, 200, {
          paymentId: pr.paymentId,
          status: pr.status,
          paidBy: pr.paidBy,
          railRef: pushRes.railRef,
          newBalance: debitRes.newBalance,
        });
      }

      pr.markPaid(payerId, bankAccountId);
      await persistPayment(pr);
      return sendJson(res, 200, { paymentId: pr.paymentId, status: pr.status, paidBy: pr.paidBy });
    } catch (e: any) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  // Validate QR Token (Read-only inspect, non-destructive preview)
  if (method === "POST" && url.pathname === "/api/v1/payments/validate-token") {
    try {
      const { token } = await parseBody(req);
      if (!token) return sendJson(res, 400, { error: "token is required" });
      const validation = asymmetricQR.inspect(token);
      return sendJson(res, validation.valid ? 200 : 400, validation);
    } catch (e: any) {
      return sendJson(res, 500, { error: e.message });
    }
  }

  return sendJson(res, 404, { error: "Not Found" });
});

if (require.main === module) {
  server.listen(port, () => {
    console.log(`payment-service listening on port ${port} [Signing: ${signingMode}]`);
  });
}
