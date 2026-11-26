import express, { NextFunction, Request, Response } from "express";
import { createHmac, timingSafeEqual } from "node:crypto";
import jwt from "jsonwebtoken";
import { UserService } from "./user.service";
import { InMemoryUserRepository } from "./user.repository";
import { LinkedBankAccount } from "./linked-bank-account";
import { ConnectedAccount, ConnectionStatus } from "./connected-account";
import { PullRequest, PullRoute, PullStatus } from "./pull-request";
import { IPullRepository, PostgresPullRepository } from "./postgres-pull.repository";
import { Role } from "./types";

export interface IPullGatewayClient {
  tokenizeNPG(pan: string, cvv: string, expiry: string): Promise<string>;
  pullFundsNPG(npgCardToken: string, amount: number, idempotencyKey: string): Promise<{ pullRef: string; status: "OK" | "FAILED"; amount: number; reason?: string }>;
  initiateIPSConnect(userId: string, bankCode: string, kycPackJWT: string): Promise<{ sessionId: string; redirectUrl: string }>;
  pullFundsIPS(connectionToken: string, amount: number, idempotencyKey: string): Promise<{ pullRef: string; status: "PENDING" | "FAILED"; reason?: string }>;
  creditPayerLedger(userId: string, pullRef: string, amount: number, route: "NPG" | "IPS"): Promise<{ newBalance: number }>;
}

const BANK_GW_URL = process.env.BANK_GATEWAY_URL ?? "http://localhost:3002";
const LEDGER_URL = process.env.LEDGER_SERVICE_URL ?? "http://localhost:3005";
const ETHSWITCH_AUTH_SECRET = process.env.ETHSWITCH_AUTHORITY_SECRET ?? "dev-ethswitch-authority-secret";
const WEBHOOK_SECRET = process.env.ETHSWITCH_WEBHOOK_SECRET ?? "dev-ethswitch-webhook-secret";

if (process.env.NODE_ENV === "production") {
  if (
    !process.env.JWT_SECRET ||
    !process.env.CONNECTION_TOKEN_SECRET ||
    !process.env.ETHSWITCH_WEBHOOK_SECRET ||
    !process.env.ETHSWITCH_AUTHORITY_SECRET ||
    !process.env.NATIONAL_ID_PEPPER
  ) {
    throw new Error("Production configuration error: All secrets must be securely set in production");
  }
}

const defaultGatewayClient: IPullGatewayClient = {
  async tokenizeNPG(pan, cvv, expiry) {
    const resp = await fetch(`${BANK_GW_URL}/api/v1/npg/tokenize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pan, cvv, expiry }),
    });
    const data = (await resp.json()) as { npgCardToken?: string; error?: string };
    if (!resp.ok || !data.npgCardToken) throw new Error(data.error ?? "NPG tokenization failed");
    return data.npgCardToken;
  },
  async pullFundsNPG(npgCardToken, amount, idempotencyKey) {
    const resp = await fetch(`${BANK_GW_URL}/api/v1/npg/pull`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ npgCardToken, amount, idempotencyKey }),
    });
    return (await resp.json()) as { pullRef: string; status: "OK" | "FAILED"; amount: number; reason?: string };
  },
  async initiateIPSConnect(userId, bankCode, kycPackJWT) {
    const resp = await fetch(`${BANK_GW_URL}/api/v1/ips/connect`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, bankCode, kycPackJWT }),
    });
    const data = (await resp.json()) as { sessionId?: string; redirectUrl?: string; error?: string };
    if (!resp.ok || !data.sessionId || !data.redirectUrl) throw new Error(data.error ?? "IPS connect failed");
    return { sessionId: data.sessionId, redirectUrl: data.redirectUrl };
  },
  async pullFundsIPS(connectionToken, amount, idempotencyKey) {
    const resp = await fetch(`${BANK_GW_URL}/api/v1/ips/pull`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ connectionToken, amount, idempotencyKey }),
    });
    return (await resp.json()) as { pullRef: string; status: "PENDING" | "FAILED"; reason?: string };
  },
  async creditPayerLedger(userId, pullRef, amount, route) {
    const ethswitchAuthorityJWT = jwt.sign({ sub: userId, pullRef, amount, route, iss: "ethswitch" }, ETHSWITCH_AUTH_SECRET, { expiresIn: "5m" });
    const resp = await fetch(`${LEDGER_URL}/api/v1/ledger/payer-credit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, pullRef, amount, route, ethswitchAuthorityJWT }),
    });
    const data = (await resp.json()) as { newBalance?: number; error?: string };
    if (!resp.ok) throw new Error(data.error ?? "Ledger payer-credit failed");
    return { newBalance: data.newBalance ?? amount };
  },
};

export function createUserApp(
  gatewayClient: IPullGatewayClient = defaultGatewayClient,
  pullRepo: IPullRepository = new PostgresPullRepository()
) {
  const app = express();
  app.use(express.json());
  const JWT_SECRET = process.env.JWT_SECRET ?? "dev-only-secret-do-not-use-in-prod";
  const TOKEN_ENC_SECRET = process.env.CONNECTION_TOKEN_SECRET ?? "dev-connection-token-encryption-secret";
  const svc = new UserService(new InMemoryUserRepository(), JWT_SECRET);

  const linkedAccounts = new Map<string, LinkedBankAccount>();

  function requireBearerAuth(req: Request, res: Response, next: NextFunction): void {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({ error: "Authorization Bearer token is required" });
      return;
    }
    const token = authHeader.slice("Bearer ".length).trim();
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as { sub?: string };
      if (req.params.userId && decoded.sub !== req.params.userId) {
        res.status(403).json({ error: "Token subject does not match target userId" });
        return;
      }
      next();
    } catch {
      res.status(401).json({ error: "Invalid or expired Bearer token" });
    }
  }

  app.post("/api/v1/users/register", async (req: Request, res: Response) => {
    const { nationalId, phone } = req.body as { nationalId?: string; phone?: string };
    if (!nationalId || !phone) return res.status(400).json({ error: "nationalId and phone are required" });
    const u = await svc.register(nationalId, phone);
    const accessToken = jwt.sign({ sub: u.userId, roles: u.roles }, JWT_SECRET, { expiresIn: "24h" });
    res.status(201).json({ userId: u.userId, phone: u.phone, kycStatus: u.kycStatus, roles: u.roles, accessToken });
  });

  app.post("/api/v1/users/:userId/roles", async (req: Request, res: Response) => {
    try {
      const u = await svc.addRole(req.params.userId, req.body.role as Role);
      res.json({ userId: u.userId, roles: u.roles });
    } catch (e) {
      res.status(404).json({ error: (e as Error).message });
    }
  });

  app.post("/api/v1/users/:userId/kyc/verify", async (req: Request, res: Response) => {
    try {
      const u = await svc.markVerified(req.params.userId);
      res.json({ userId: u.userId, kycStatus: u.kycStatus });
    } catch (e) {
      res.status(404).json({ error: (e as Error).message });
    }
  });

  app.get("/api/v1/users/:userId/kyc-pack", async (req: Request, res: Response) => {
    try {
      const p = await svc.issueKYCPack(req.params.userId);
      res.json({ userId: p.userId, jwt: p.toJWT(JWT_SECRET), issuedAt: p.issuedAt });
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  // --- Route B: IPS Account Connect (One-time KYC dispatch -> Bank Auth Redirect) ---
  app.post("/api/v1/users/:userId/connect-account", requireBearerAuth, async (req: Request, res: Response) => {
    try {
      const { bankCode, accountNumber, bankReference } = req.body as {
        bankCode?: string;
        accountNumber?: string;
        bankReference?: string;
      };
      if (!bankCode || !accountNumber) {
        return res.status(400).json({ error: "bankCode and accountNumber are required" });
      }
      const kycPack = await svc.issueKYCPack(req.params.userId);
      const kycJWT = kycPack.toJWT(JWT_SECRET);
      const linked = new LinkedBankAccount(
        req.params.userId,
        bankCode,
        bankReference ?? `ref-${req.params.userId}`,
        accountNumber
      );
      const { sessionId, redirectUrl } = await gatewayClient.initiateIPSConnect(
        req.params.userId,
        bankCode,
        kycJWT
      );
      const conn = new ConnectedAccount(req.params.userId, linked.accountId, bankCode, sessionId);
      linkedAccounts.set(linked.accountId, linked);
      await pullRepo.saveConnectedAccount(conn);

      return res.status(201).json({
        connectionId: conn.connectionId,
        linkedAccountId: linked.accountId,
        maskedNumber: linked.maskedNumber,
        sessionId,
        redirectUrl,
        status: conn.status,
      });
    } catch (e) {
      return res.status(400).json({ error: (e as Error).message });
    }
  });

  // --- Route B: IPS Bank Redirect Callback (HMAC-SHA256 signature verified) ---
  app.post("/api/v1/connect/callback", async (req: Request, res: Response) => {
    try {
      const sig = String(req.headers["x-ethswitch-signature"] ?? "");
      const expected = createHmac("sha256", WEBHOOK_SECRET).update(JSON.stringify(req.body)).digest("hex");
      const a = Buffer.from(sig, "hex");
      const b = Buffer.from(expected, "hex");
      if (!sig || a.length !== b.length || !timingSafeEqual(a, b)) {
        return res.status(403).json({ error: "Invalid or missing EthSwitch callback signature" });
      }

      const { sessionId, status, connectionToken } = req.body as {
        sessionId?: string;
        status?: "AUTHORIZED" | "REJECTED";
        connectionToken?: string;
      };
      if (!sessionId || !status) {
        return res.status(400).json({ error: "sessionId and status are required" });
      }
      const conn = await pullRepo.findConnectedAccountBySession(sessionId);
      if (!conn) {
        return res.status(404).json({ error: "Unknown IPS connect sessionId" });
      }
      const linked = linkedAccounts.get(conn.linkedAccountId);

      if (status === "AUTHORIZED") {
        if (!connectionToken) {
          return res.status(400).json({ error: "connectionToken is required when status is AUTHORIZED" });
        }
        conn.authorize(connectionToken, TOKEN_ENC_SECRET);
        linked?.approve();
      } else if (status === "REJECTED") {
        conn.reject();
      } else {
        return res.status(400).json({ error: "Invalid callback status" });
      }

      await pullRepo.saveConnectedAccount(conn);

      return res.json({
        userId: conn.userId,
        linkedAccountId: conn.linkedAccountId,
        connectionId: conn.connectionId,
        status: conn.status,
      });
    } catch (e) {
      return res.status(400).json({ error: (e as Error).message });
    }
  });

  // --- Dual-Route Fund Pull (Route A: NPG Card | Route B: IPS Digital Account) ---
  app.post("/api/v1/users/:userId/pull-funds", requireBearerAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.params.userId;
      const body = req.body as {
        route?: "NPG" | "IPS";
        pan?: string;
        cvv?: string;
        expiry?: string;
        linkedAccountId?: string;
        amount?: number;
        idempotencyKey?: string;
      };

      if (!body.route || typeof body.amount !== "number" || !body.idempotencyKey) {
        return res.status(400).json({ error: "route, amount, and idempotencyKey are required" });
      }

      const existing = await pullRepo.findPullRequestByIdempotencyKey(body.idempotencyKey);
      if (existing) {
        return res.status(409).json({
          error: "Duplicate idempotencyKey",
          pullRequestId: existing.pullRequestId,
          pullRef: existing.pullRef,
          status: existing.status,
        });
      }

      if (body.route === "NPG") {
        if (!body.pan || !body.cvv || !body.expiry) {
          return res.status(400).json({ error: "pan, cvv, and expiry are required for NPG route" });
        }
        const pr = new PullRequest(userId, PullRoute.NPG, body.amount, body.idempotencyKey);
        await pullRepo.savePullRequest(pr);

        // Tokenize immediately; raw PAN/CVV are never stored or logged
        const npgCardToken = await gatewayClient.tokenizeNPG(body.pan, body.cvv, body.expiry);
        const pullRes = await gatewayClient.pullFundsNPG(npgCardToken, pr.amount, body.idempotencyKey);
        if (pullRes.status !== "OK" || !pullRes.pullRef) {
          pr.markFailed();
          await pullRepo.savePullRequest(pr);
          return res.status(400).json({ error: pullRes.reason ?? "NPG card pull failed", status: PullStatus.FAILED });
        }
        const credit = await gatewayClient.creditPayerLedger(userId, pullRes.pullRef, pullRes.amount, "NPG");
        pr.markCredited(pullRes.pullRef);
        await pullRepo.savePullRequest(pr);

        return res.status(200).json({
          pullRequestId: pr.pullRequestId,
          pullRef: pr.pullRef,
          route: pr.route,
          amount: pr.amount,
          status: pr.status,
          newBalance: credit.newBalance,
        });
      }

      if (body.route === "IPS") {
        if (!body.linkedAccountId) {
          return res.status(400).json({ error: "linkedAccountId is required for IPS route" });
        }
        const conn = await pullRepo.findConnectedAccountByAccountId(body.linkedAccountId);
        if (!conn || conn.userId !== userId) {
          return res.status(404).json({ error: "ConnectedAccount not found for user" });
        }
        if (conn.status !== ConnectionStatus.AUTHORIZED) {
          return res.status(403).json({ error: `Account is not AUTHORIZED (current status: ${conn.status})` });
        }

        const pr = new PullRequest(userId, PullRoute.IPS, body.amount, body.idempotencyKey);
        await pullRepo.savePullRequest(pr);

        const connectionToken = conn.decryptToken(TOKEN_ENC_SECRET);
        const pullRes = await gatewayClient.pullFundsIPS(connectionToken, pr.amount, body.idempotencyKey);
        if (pullRes.status !== "PENDING" || !pullRes.pullRef) {
          pr.markFailed();
          await pullRepo.savePullRequest(pr);
          return res.status(400).json({ error: pullRes.reason ?? "IPS pull failed", status: PullStatus.FAILED });
        }
        pr.assignPullRef(pullRes.pullRef);
        await pullRepo.savePullRequest(pr);

        return res.status(202).json({
          pullRequestId: pr.pullRequestId,
          pullRef: pr.pullRef,
          route: pr.route,
          amount: pr.amount,
          status: pr.status,
        });
      }

      return res.status(400).json({ error: "Invalid route; expected NPG or IPS" });
    } catch (e) {
      return res.status(400).json({ error: (e as Error).message });
    }
  });

  app.get("/health", (_req: Request, res: Response) => {
    res.json({ status: "UP", service: "user-service", port: process.env.PORT ?? 3001 });
  });

  return app;
}

export const app = createUserApp();

const PORT = process.env.PORT ?? 3001;
if (require.main === module) {
  app.listen(PORT, () => console.log(`user-service listening on :${PORT}`));
}
