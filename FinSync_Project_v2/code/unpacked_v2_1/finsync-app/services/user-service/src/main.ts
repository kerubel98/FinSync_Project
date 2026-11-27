import express, { Request, Response } from "express";
import { UserService } from "./user.service";
import { InMemoryUserRepository } from "./user.repository";
import { Role } from "./types";

const app = express();
app.use(express.json());
const JWT_SECRET = process.env.JWT_SECRET ?? "dev-only-secret-do-not-use-in-prod";
const svc = new UserService(new InMemoryUserRepository(), JWT_SECRET);

app.post("/api/v1/users/register", async (req: Request, res: Response) => {
  const { nationalId, phone } = req.body;
  if (!nationalId || !phone) return res.status(400).json({ error: "nationalId and phone are required" });
  const u = await svc.register(nationalId, phone);
  res.status(201).json({ userId: u.userId, phone: u.phone, kycStatus: u.kycStatus, roles: u.roles });
});
app.post("/api/v1/users/:userId/roles", async (req: Request, res: Response) => {
  try { const u = await svc.addRole(req.params.userId, req.body.role as Role); res.json({ userId: u.userId, roles: u.roles }); }
  catch (e) { res.status(404).json({ error: (e as Error).message }); }
});
app.post("/api/v1/users/:userId/kyc/verify", async (req: Request, res: Response) => {
  try { const u = await svc.markVerified(req.params.userId); res.json({ userId: u.userId, kycStatus: u.kycStatus }); }
  catch (e) { res.status(404).json({ error: (e as Error).message }); }
});
app.get("/api/v1/users/:userId/kyc-pack", async (req: Request, res: Response) => {
  try { const p = await svc.issueKYCPack(req.params.userId); res.json({ userId: p.userId, jwt: p.toJWT(JWT_SECRET), issuedAt: p.issuedAt }); }
  catch (e) { res.status(400).json({ error: (e as Error).message }); }
});

const PORT = process.env.PORT ?? 3001;
app.listen(PORT, () => console.log(`user-service listening on :${PORT}`));
