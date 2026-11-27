import http from "node:http";
import { InMemoryTaxAuthority, SaleReport, TaxNotice, TinResult } from "./itax-authority";
import { createHmac, randomBytes, timingSafeEqual } from "crypto";

const port = Number(process.env.PORT ?? 3007);
const MOR_WEBHOOK_SECRET = process.env.MOR_WEBHOOK_SECRET ?? (process.env.NODE_ENV === "production" ? "" : "dev-mor-webhook-secret");
const INTERNAL_SERVICE_SECRET = process.env.INTERNAL_SERVICE_SECRET ?? (process.env.NODE_ENV === "production" ? "" : "dev-internal-service-secret");

if (process.env.NODE_ENV === "production" && (!MOR_WEBHOOK_SECRET || !INTERNAL_SERVICE_SECRET)) {
  throw new Error("FATAL: MOR_WEBHOOK_SECRET and INTERNAL_SERVICE_SECRET must be set in production");
}

function verifyHmacSignature(payload: string, signature: string | undefined, secret: string): boolean {
  if (!signature || !secret) return false;
  const expected = createHmac("sha256", secret).update(payload).digest("hex");
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  return sigBuf.length === expBuf.length && timingSafeEqual(sigBuf, expBuf);
}

const knownTins = new Map<string, string>([
  ["TIN-ETH-CBE", "Commercial Bank of Ethiopia Commercial Division"],
  ["TIN-10023456", "Addis Supermarket PLC"],
  ["TIN-COMMERCE-2026", "Ethiopian Coffee & Grain Exporters Ltd"],
]);

export const taxAuthority = new InMemoryTaxAuthority(knownTins);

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
    return sendJson(res, 200, { status: "UP", service: "tax-gateway-service", port });
  }

  // 1. Verify TIN with Ministry of Revenues (MOR) Registry
  if (method === "POST" && url.pathname === "/api/v1/tax/tin/verify") {
    try {
      const b = await parseBody(req);
      if (!b.tin) return sendJson(res, 400, { error: "Missing TIN" });

      const result: TinResult = await taxAuthority.verifyTin(b.tin);
      // Auto-register mock TINs starting with TIN- only in non-production sandbox mode
      if (!result.valid && process.env.NODE_ENV !== "production" && process.env.SANDBOX_MODE !== "false" && typeof b.tin === "string" && b.tin.startsWith("TIN-")) {
        return sendJson(res, 200, {
          valid: true,
          tin: b.tin,
          legalName: `Verified Ethiopian Enterprise (${b.tin})`,
          registeredAt: new Date().toISOString(),
        });
      }

      return sendJson(res, 200, result);
    } catch (e: any) {
      return sendJson(res, 500, { error: e.message });
    }
  }

  // 1b. Ministry of Revenues (MOR) Signed TIN Verification Webhook (AUD-PLAT-007)
  if (method === "POST" && url.pathname === "/api/v1/tax/tin/webhook") {
    try {
      const b = await parseBody(req);
      const { merchantId, tin, legalName, decision } = b;
      const sigHeader = req.headers["x-mor-signature"] as string | undefined;
      if (!merchantId || !tin || !decision) {
        return sendJson(res, 400, { error: "Missing required fields: merchantId, tin, decision" });
      }
      const signingPayload = `${merchantId}:${tin}:${decision}`;
      if (!verifyHmacSignature(signingPayload, sigHeader, MOR_WEBHOOK_SECRET)) {
        return sendJson(res, 401, { error: "Invalid or missing X-MOR-Signature" });
      }
      if (decision === "APPROVED") {
        knownTins.set(tin, legalName ?? `MOR Verified Enterprise (${tin})`);
      } else {
        knownTins.delete(tin);
      }
      return sendJson(res, 200, {
        acknowledged: true,
        merchantId,
        tin,
        decision,
        verifiedAt: new Date().toISOString(),
      });
    } catch (e: any) {
      return sendJson(res, 500, { error: e.message });
    }
  }

  // 2. Report Electronic Sales Invoice (Fiscal Receipt Signing)
  if (method === "POST" && url.pathname === "/api/v1/tax/sales") {
    try {
      const svcToken = req.headers["x-service-token"] as string | undefined;
      if ((process.env.ENFORCE_INTERNAL_AUTH === "true" || svcToken !== undefined) &&
          !verifyHmacSignature("tax:sales:report", svcToken, INTERNAL_SERVICE_SECRET)) {
        return sendJson(res, 401, { error: "Invalid or missing X-Service-Token" });
      }
      const b = await parseBody(req);
      const { merchantTin, paymentId, amount, itemCount } = b;
      if (!merchantTin || !paymentId || typeof amount !== "number") {
        return sendJson(res, 400, { error: "Missing required sale fields: merchantTin, paymentId, amount" });
      }

      const sale: SaleReport = {
        merchantTin,
        paymentId,
        amount,
        at: new Date(),
        itemCount: itemCount ?? 1,
      };

      await taxAuthority.reportSale(sale);

      const fiscalReceiptNumber = `MOR-${Date.now()}-${randomBytes(4).toString("hex").toUpperCase()}`;
      return sendJson(res, 201, {
        fiscalReceiptNumber,
        status: "RECORDED",
        merchantTin,
        paymentId,
        amount,
        vatAmount: Math.round(amount * 0.15 * 100) / 100, // 15% Standard VAT
        timestamp: new Date().toISOString(),
      });
    } catch (e: any) {
      return sendJson(res, 500, { error: e.message });
    }
  }

  // 3. Fetch Active Tax Notices
  const noticeMatch = url.pathname.match(/^\/api\/v1\/tax\/notices\/([a-zA-Z0-9-_]+)$/);
  if (method === "GET" && noticeMatch) {
    const tin = noticeMatch[1];
    const notices = await taxAuthority.fetchNotices(tin);
    return sendJson(res, 200, {
      tin,
      notices,
    });
  }

  sendJson(res, 404, { error: "Not Found" });
});

if (require.main === module) {
  server.listen(port, () => {
    console.log(`tax-gateway-service listening on port ${port}`);
  });
}
