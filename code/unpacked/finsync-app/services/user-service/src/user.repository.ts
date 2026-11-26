import { User } from "./user";
/** Production: back with PostgreSQL, keep the interface. */
export interface IUserRepository {
  save(user: User): Promise<void>;
  findById(userId: string): Promise<User | undefined>;
}
export class InMemoryUserRepository implements IUserRepository {
  private store = new Map<string, User>();
  async save(user: User) { this.store.set(user.userId, user); }
  async findById(userId: string) { return this.store.get(userId); }
}
