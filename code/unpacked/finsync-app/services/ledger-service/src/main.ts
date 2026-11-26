import http from "node:http";
import { createHmac, createVerify, timingSafeEqual } from "node:crypto";
import { PostgresJournalRepository } from "./postgres-journal.repository";
import { Journal, PostingLine } from "./journal";
import { ReconciliationService, SettlementLine } from "./reconciliation.service";
import { EndOfDayClose, DayItem } from "./end-of-day-close";

const port = Number(process.env.PORT ?? 3005);
export const repo = new PostgresJournalRepository();
const reconciliation = new ReconciliationService();

const ETHSWITCH_AUTH_SECRET = process.env.ETHSWITCH_AUTHORITY_SECRET ?? "dev-ethswitch-authority-secret";
const ETHSWITCH_PUBLIC_KEY_PEM = process.env.ETHSWITCH_PUBLIC_KEY_PEM;

if (process.env.NODE_ENV === "production") {
  if (!process.env.ETHSWITCH_AUTHORITY_SECRET && !process.env.ETHSWITCH_PUBLIC_KEY_PEM) {
    throw new Error("Production configuration error: ETHSWITCH_AUTHORITY_SECRET or ETHSWITCH_PUBLIC_KEY_PEM must be set in production");
  }
}
const processedPullRefs = new Set<string>();

const round2 = (n: number) => Math.round(n * 100) / 100;

interface AuthorityPayload {
  sub?: string;
  pullRef?: string;
  amount?: number;
  iss?: string;
  exp?: number;
}

/**
 * Verifies an EthSwitch-issued authority JWT (RS256 via public key or HS256 in sandbox).
 */
export function verifyEthSwitchAuthorityJWT(token: string): AuthorityPayload {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Malformed ethswitchAuthorityJWT");
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf8")) as { alg?: string };
  const signingInput = `${headerB64}.${payloadB64}`;

  if (header.alg === "RS256") {
    if (!ETHSWITCH_PUBLIC_KEY_PEM) throw new Error("ETHSWITCH_PUBLIC_KEY_PEM not configured");
    const ok = createVerify("RSA-SHA256")
      .update(signingInput)
      .verify(ETHSWITCH_PUBLIC_KEY_PEM, Buffer.from(sigB64, "base64url"));
    if (!ok) throw new Error("Invalid RS256 EthSwitch authority signature");
  } else if (header.alg === "HS256") {
    const expected = createHmac("sha256", ETHSWITCH_AUTH_SECRET).update(signingInput).digest();
    const actual = Buffer.from(sigB64, "base64url");
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      throw new Error("Invalid HS256 EthSwitch authority signature");
    }
  } else {
    throw new Error(`Unsupported JWT algorithm: ${header.alg ?? "unknown"}`);
  }

  const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as AuthorityPayload;
  if (payload.iss !== "ethswitch") throw new Error("Invalid JWT issuer: expected ethswitch");
  if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) throw new Error("Expired ethswitchAuthorityJWT");
  return payload;
}

function sendJson(res: http.ServerResponse, statusCode: number, data: unknown): void {
  res.writeHead(statusCode, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

async function parseBody<T = Record<string, unknown>>(req: http.IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk: Buffer | string) => { body += chunk.toString(); });
    req.on("end", () => {
      try {
        resolve((body ? JSON.parse(body) : {}) as T);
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
    return sendJson(res, 200, { status: "UP", service: "ledger-service", port });
  }

  // 1. Post Payment Lifecycle Entry (Double-Entry Balanced)
  if (method === "POST" && url.pathname === "/api/v1/ledger/postings") {
    try {
      const b = await parseBody<{
        merchantId?: string;
        cashierId?: string;
        paymentId?: string;
        amount?: number;
        event?: string;
      }>(req);
      const { merchantId, cashierId, paymentId, amount, event } = b;
      if (!merchantId || !paymentId || typeof amount !== "number" || amount <= 0 || !event) {
        return sendJson(res, 400, { error: "Missing or invalid required fields: merchantId, paymentId, amount, event" });
      }

      const merchantJournalId = await repo.getOrCreateJournal(merchantId, "MERCHANT");
      let cashierJournalId: string | undefined;
      if (cashierId) {
        cashierJournalId = await repo.getOrCreateJournal(cashierId, "CASHIER");
      }

      let merchantLines: PostingLine[] = [];
      let cashierLines: PostingLine[] = [];

      switch (event) {
        case "ASSIGNED":
        case "APPROVED":
          merchantLines = [{ account: "RECEIVABLE", debit: amount }, { account: "SALES", credit: amount }];
          if (cashierJournalId) {
            cashierLines = [{ account: "PENDING_COLLECTION", debit: amount }, { account: "DUE_TO_MERCHANT", credit: amount }];
          }
          break;
        case "SETTLED":
          merchantLines = [{ account: "BANK", debit: amount }, { account: "RECEIVABLE", credit: amount }];
          if (cashierJournalId) {
            cashierLines = [{ account: "DUE_TO_MERCHANT", debit: amount }, { account: "PENDING_COLLECTION", credit: amount }];
          }
          break;
        case "CANCELLED":
          merchantLines = [{ account: "SALES", debit: amount }, { account: "RECEIVABLE", credit: amount }];
          if (cashierJournalId) {
            cashierLines = [{ account: "DUE_TO_MERCHANT", debit: amount }, { account: "PENDING_COLLECTION", credit: amount }];
          }
          break;
        default:
          return sendJson(res, 400, { error: `Invalid event type: ${event}` });
      }

      const batchEntries = [
        { journalId: merchantJournalId, ref: paymentId, event, lines: merchantLines },
      ];
      if (cashierJournalId && cashierLines.length > 0) {
        batchEntries.push({ journalId: cashierJournalId, ref: paymentId, event, lines: cashierLines });
      }

      const outboxPayload = JSON.stringify({
        paymentId,
        merchantId,
        cashierId,
        amount,
        event,
        timestamp: new Date().toISOString(),
      });

      const { entryIds, outboxId } = await repo.postAtomicBatch(batchEntries, {
        aggregateType: "LEDGER",
        aggregateId: paymentId,
        eventType: `POSTING_${event}`,
        payload: outboxPayload,
      });

      return sendJson(res, 201, {
        paymentId,
        merchantEntryId: entryIds[0],
        cashierEntryId: entryIds[1],
        outboxId,
        balanced: true,
      });
    } catch (e: unknown) {
      return sendJson(res, 500, { error: (e as Error).message });
    }
  }

  // 1b. Payer Wallet Credit (EthSwitch-authority-gated, INV-1 & INV-6)
  if (method === "POST" && url.pathname === "/api/v1/ledger/payer-credit") {
    try {
      const b = await parseBody<{
        userId?: string;
        pullRef?: string;
        amount?: number;
        route?: string;
        ethswitchAuthorityJWT?: string;
      }>(req);

      if (!b.userId || !b.pullRef || typeof b.amount !== "number" || b.amount <= 0 || !b.ethswitchAuthorityJWT) {
        return sendJson(res, 400, { error: "userId, pullRef, positive amount, and ethswitchAuthorityJWT are required" });
      }

      let authPayload: AuthorityPayload;
      try {
        authPayload = verifyEthSwitchAuthorityJWT(b.ethswitchAuthorityJWT);
      } catch (authErr: unknown) {
        return sendJson(res, 403, { error: (authErr as Error).message });
      }

      if (
        authPayload.sub !== b.userId ||
        authPayload.pullRef !== b.pullRef ||
        typeof authPayload.amount !== "number" ||
        Math.round(authPayload.amount * 100) !== Math.round(b.amount * 100)
      ) {
        return sendJson(res, 403, { error: "EthSwitch authority JWT does not match userId, pullRef, or amount" });
      }

      if (processedPullRefs.has(b.pullRef)) {
        return sendJson(res, 409, { error: `Duplicate pullRef already credited: ${b.pullRef}` });
      }

      const rounded = round2(b.amount);
      const payerJournalId = await repo.getOrCreateJournal(b.userId, "PAYER");
      const existingEntries = await repo.getJournalEntries(payerJournalId);
      if (existingEntries.some((e) => e.ref === b.pullRef)) {
        processedPullRefs.add(b.pullRef);
        return sendJson(res, 409, { error: `Duplicate pullRef already credited: ${b.pullRef}` });
      }

      const { entryIds, outboxId } = await repo.postAtomicBatch(
        [
          {
            journalId: payerJournalId,
            ref: b.pullRef,
            event: "PAYER_CREDIT",
            idempotencyKey: b.pullRef,
            lines: [
              { account: "ETHSWITCH_FLOAT", debit: rounded },
              { account: "PAYER_BALANCE", credit: rounded },
            ],
          },
        ],
        {
          aggregateType: "PAYER_WALLET",
          aggregateId: b.pullRef,
          eventType: "PAYER_CREDIT",
          payload: JSON.stringify({ userId: b.userId, pullRef: b.pullRef, amount: rounded, route: b.route }),
        }
      );

      processedPullRefs.add(b.pullRef);
      const netDebit = await repo.balance(payerJournalId, "PAYER_BALANCE");
      const newBalance = round2(-netDebit);

      return sendJson(res, 201, {
        entryId: entryIds[0],
        outboxId,
        userId: b.userId,
        pullRef: b.pullRef,
        newBalance,
        balanced: true,
      });
    } catch (e: unknown) {
      return sendJson(res, 500, { error: (e as Error).message });
    }
  }

  // 1c. Query Payer Wallet Spendable Balance
  const payerBalMatch = url.pathname.match(/^\/api\/v1\/ledger\/payer\/([a-zA-Z0-9-]+)\/balance$/);
  if (method === "GET" && payerBalMatch) {
    try {
      const userId = payerBalMatch[1];
      const payerJournalId = await repo.getOrCreateJournal(userId, "PAYER");
      const netDebit = await repo.balance(payerJournalId, "PAYER_BALANCE");
      return sendJson(res, 200, {
        userId,
        balance: round2(-netDebit),
        currency: "ETB",
      });
    } catch (e: unknown) {
      return sendJson(res, 500, { error: (e as Error).message });
    }
  }

  // 1d. Payer Wallet Debit on Merchant Payment (Guard 1 + INV-6)
  if (method === "POST" && url.pathname === "/api/v1/ledger/payer-debit") {
    try {
      const b = await parseBody<{ userId?: string; paymentId?: string; amount?: number }>(req);
      if (!b.userId || !b.paymentId || typeof b.amount !== "number" || b.amount <= 0) {
        return sendJson(res, 400, { error: "userId, paymentId, and positive amount are required" });
      }
      const rounded = round2(b.amount);
      const payerJournalId = await repo.getOrCreateJournal(b.userId, "PAYER");
      const currentBalance = round2(-(await repo.balance(payerJournalId, "PAYER_BALANCE")));
      if (currentBalance < rounded) {
        return sendJson(res, 400, { error: `Insufficient PAYER_BALANCE: available ${currentBalance}, required ${rounded}` });
      }

      const { entryIds, outboxId } = await repo.postAtomicBatch(
        [
          {
            journalId: payerJournalId,
            ref: b.paymentId,
            event: "PAYER_DEBIT",
            idempotencyKey: b.paymentId,
            lines: [
              { account: "PAYER_BALANCE", debit: rounded },
              { account: "MERCHANT_PAYABLE", credit: rounded },
            ],
          },
        ],
        {
          aggregateType: "PAYER_WALLET",
          aggregateId: b.paymentId,
          eventType: "PAYER_DEBIT",
          payload: JSON.stringify({ userId: b.userId, paymentId: b.paymentId, amount: rounded }),
        }
      );

      const newBalance = round2(-(await repo.balance(payerJournalId, "PAYER_BALANCE")));
      return sendJson(res, 201, {
        entryId: entryIds[0],
        outboxId,
        userId: b.userId,
        paymentId: b.paymentId,
        newBalance,
        balanced: true,
      });
    } catch (e: unknown) {
      return sendJson(res, 500, { error: (e as Error).message });
    }
  }

  // 1e. T+1 Settlement Notification (EthSwitch -> Merchant Bank, INV-6)
  if (method === "POST" && url.pathname === "/api/v1/ledger/settlement-notify") {
    try {
      const b = await parseBody<{
        merchantId?: string;
        amount?: number;
        railRef?: string;
        settlementDate?: string;
        ethswitchAuthorityJWT?: string;
      }>(req);
      if (!b.merchantId || typeof b.amount !== "number" || b.amount <= 0 || !b.railRef || !b.ethswitchAuthorityJWT) {
        return sendJson(res, 400, { error: "merchantId, positive amount, railRef, and ethswitchAuthorityJWT are required" });
      }

      let authPayload: AuthorityPayload;
      try {
        authPayload = verifyEthSwitchAuthorityJWT(b.ethswitchAuthorityJWT);
      } catch (authErr: unknown) {
        return sendJson(res, 403, { error: (authErr as Error).message });
      }

      if (
        authPayload.sub !== b.merchantId ||
        (authPayload.pullRef && authPayload.pullRef !== b.railRef) ||
        (typeof authPayload.amount === "number" && Math.round(authPayload.amount * 100) !== Math.round(b.amount * 100))
      ) {
        return sendJson(res, 403, { error: "EthSwitch authority JWT does not match merchantId, railRef, or amount" });
      }

      const rounded = round2(b.amount);
      const merchantJournalId = await repo.getOrCreateJournal(b.merchantId, "MERCHANT");
      const { entryIds, outboxId } = await repo.postAtomicBatch(
        [
          {
            journalId: merchantJournalId,
            ref: b.railRef,
            event: "T1_SETTLEMENT",
            idempotencyKey: b.railRef,
            lines: [
              { account: "MERCHANT_PAYABLE", debit: rounded },
              { account: "ETHSWITCH_SETTLEMENT", credit: rounded },
            ],
          },
        ],
        {
          aggregateType: "SETTLEMENT",
          aggregateId: b.railRef,
          eventType: "T1_SETTLEMENT",
          payload: JSON.stringify({ merchantId: b.merchantId, amount: rounded, railRef: b.railRef, settlementDate: b.settlementDate }),
        }
      );

      return sendJson(res, 201, {
        entryId: entryIds[0],
        outboxId,
        merchantId: b.merchantId,
        railRef: b.railRef,
        settled: true,
        balanced: true,
      });
    } catch (e: unknown) {
      return sendJson(res, 500, { error: (e as Error).message });
    }
  }

  // 2. Query Account Balances
  const balanceMatch = url.pathname.match(/^\/api\/v1\/ledger\/journals\/([a-zA-Z0-9-]+)\/balances$/);
  if (method === "GET" && balanceMatch) {
    const ownerId = balanceMatch[1];
    const ownerType = (url.searchParams.get("ownerType") ?? "MERCHANT") as "MERCHANT" | "CASHIER" | "PAYER";

    try {
      const journalId = await repo.getOrCreateJournal(ownerId, ownerType);
      let accounts: string[];
      if (ownerType === "MERCHANT") {
        accounts = ["RECEIVABLE", "SALES", "BANK", "MERCHANT_PAYABLE", "ETHSWITCH_SETTLEMENT"];
      } else if (ownerType === "PAYER") {
        accounts = ["ETHSWITCH_FLOAT", "PAYER_BALANCE", "MERCHANT_PAYABLE"];
      } else {
        accounts = ["PENDING_COLLECTION", "DUE_TO_MERCHANT"];
      }

      const balances: Record<string, number> = {};
      for (const acc of accounts) {
        balances[acc] = await repo.balance(journalId, acc);
      }

      return sendJson(res, 200, {
        ownerId,
        ownerType,
        journalId,
        balances,
      });
    } catch (e: unknown) {
      return sendJson(res, 500, { error: (e as Error).message });
    }
  }

  // 3. EthSwitch Settlement Reconciliation
  if (method === "POST" && url.pathname === "/api/v1/ledger/reconciliation") {
    try {
      const b = await parseBody<{ merchantId?: string; settlement?: SettlementLine[] }>(req);
      const { merchantId, settlement } = b;
      if (!merchantId || !Array.isArray(settlement)) {
        return sendJson(res, 400, { error: "Missing required fields: merchantId, settlement[]" });
      }

      const journalId = await repo.getOrCreateJournal(merchantId, "MERCHANT");
      const entries = await repo.getJournalEntries(journalId);

      // Rehydrate in-memory Journal
      const journal = new Journal(merchantId, "MERCHANT");
      for (const e of entries) {
        try {
          journal.post(e.ref, e.lines);
        } catch {
          // Lines already validated in database
        }
      }

      const discrepancies = reconciliation.compare(settlement, journal);
      return sendJson(res, 200, {
        merchantId,
        settlementCount: settlement.length,
        discrepancies,
        reconciled: discrepancies.length === 0,
      });
    } catch (e: unknown) {
      return sendJson(res, 500, { error: (e as Error).message });
    }
  }

  // 4. Cashier End-of-Day Close
  if (method === "POST" && url.pathname === "/api/v1/ledger/close") {
    try {
      const b = await parseBody<{ cashierId?: string; items?: DayItem[]; carryOverOpen?: boolean }>(req);
      const { cashierId, items, carryOverOpen } = b;
      if (!cashierId || !Array.isArray(items)) {
        return sendJson(res, 400, { error: "Missing required fields: cashierId, items[]" });
      }

      const journalId = await repo.getOrCreateJournal(cashierId, "CASHIER");
      const entries = await repo.getJournalEntries(journalId);

      const journal = new Journal(cashierId, "CASHIER");
      for (const e of entries) {
        try {
          journal.post(e.ref, e.lines);
        } catch {
          // Lines already validated in database
        }
      }

      const report = EndOfDayClose.run(journal, items, { carryOverOpen: !!carryOverOpen });
      return sendJson(res, 200, report);
    } catch (e: unknown) {
      return sendJson(res, 500, { error: (e as Error).message });
    }
  }

  sendJson(res, 404, { error: "Not Found" });
});

if (require.main === module) {
  server.listen(port, () => {
    console.log(`ledger-service listening on port ${port}`);
  });
}
