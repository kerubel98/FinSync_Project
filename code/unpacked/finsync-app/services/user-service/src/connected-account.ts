import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "crypto";

export enum ConnectionStatus {
  PENDING = "PENDING",
  AUTHORIZED = "AUTHORIZED",
  REJECTED = "REJECTED",
  REVOKED = "REVOKED",
}

function deriveKey(secret: string): Buffer {
  return createHash("sha256").update(secret).digest();
}

/**
 * ConnectedAccount (IPS Route B):
 * Tracks the one-time KYC-authorized connection between a FinSync user's LinkedBankAccount
 * and their bank via EthSwitch IPS. Stores the connectionToken encrypted at rest (AES-256-GCM).
 */
export class ConnectedAccount {
  readonly connectionId: string;
  readonly createdAt: Date;
  private encryptedToken?: string;
  private _status: ConnectionStatus = ConnectionStatus.PENDING;
  private _authorizedAt?: Date;

  constructor(
    readonly userId: string,
    readonly linkedAccountId: string,
    readonly bankCode: string,
    readonly sessionId: string,
    connectionId?: string
  ) {
    this.connectionId = connectionId ?? randomUUID();
    this.createdAt = new Date();
  }

  get status(): ConnectionStatus {
    return this._status;
  }

  get rawEncryptedToken(): string | undefined {
    return this.encryptedToken;
  }

  setEncryptedToken(token: string): void {
    this.encryptedToken = token;
  }

  get authorizedAt(): Date | undefined {
    return this._authorizedAt;
  }

  authorize(rawConnectionToken: string, encryptionSecret: string): void {
    if (this._status === ConnectionStatus.REVOKED) {
      throw new Error("Revoked connection cannot be re-authorized");
    }
    if (!rawConnectionToken) {
      throw new Error("connectionToken is required to authorize");
    }
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", deriveKey(encryptionSecret), iv);
    const enc = Buffer.concat([cipher.update(rawConnectionToken, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    this.encryptedToken = `${iv.toString("hex")}:${tag.toString("hex")}:${enc.toString("hex")}`;
    this._status = ConnectionStatus.AUTHORIZED;
    this._authorizedAt = new Date();
  }

  reject(): void {
    if (this._status === ConnectionStatus.AUTHORIZED) {
      throw new Error("Authorized connection cannot be rejected");
    }
    this._status = ConnectionStatus.REJECTED;
  }

  revoke(): void {
    this._status = ConnectionStatus.REVOKED;
    this.encryptedToken = undefined;
  }

  decryptToken(encryptionSecret: string): string {
    if (this._status !== ConnectionStatus.AUTHORIZED || !this.encryptedToken) {
      throw new Error(`ConnectedAccount is not authorized (status: ${this._status})`);
    }
    const [ivHex, tagHex, encHex] = this.encryptedToken.split(":");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      deriveKey(encryptionSecret),
      Buffer.from(ivHex, "hex")
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(encHex, "hex")),
      decipher.final(),
    ]);
    return dec.toString("utf8");
  }
}
