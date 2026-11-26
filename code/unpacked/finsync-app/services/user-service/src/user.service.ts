import { User } from "./user";
import { IUserRepository } from "./user.repository";
import { KYCStatus, Role } from "./types";

/** Depends on IUserRepository (DIP). */
export class UserService {
  constructor(
    private readonly repo: IUserRepository,
    private readonly jwtSecret: string,
    private readonly pepper: string = process.env.NATIONAL_ID_PEPPER ?? "dev-national-id-pepper-secret"
  ) {}

  async register(nationalId: string, phone: string): Promise<User> {
    const user = User.register(nationalId, phone, this.pepper);
    await this.repo.save(user);
    return user;
  }
  private async get(userId: string): Promise<User> {
    const user = await this.repo.findById(userId);
    if (!user) throw new Error(`User ${userId} not found`);
    return user;
  }
  async addRole(userId: string, role: Role): Promise<User> {
    const user = await this.get(userId); user.addRole(role); await this.repo.save(user); return user;
  }
  /** Dev/testing helper — production KYC is driven by an external verification callback. */
  async markVerified(userId: string): Promise<User> {
    const user = await this.get(userId); user.kycStatus = KYCStatus.VERIFIED; await this.repo.save(user); return user;
  }
  async issueKYCPack(userId: string) { return (await this.get(userId)).generateKYCPack(this.jwtSecret); }
}
