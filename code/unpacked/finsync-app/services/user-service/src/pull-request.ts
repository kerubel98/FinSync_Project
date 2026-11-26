import { randomUUID } from "crypto";

export enum PullRoute {
  NPG = "NPG",
  IPS = "IPS",
}

export enum PullStatus {
  PENDING = "PENDING",
  CREDITED = "CREDITED",
  FAILED = "FAILED",
}

/**
 * PullRequest (SRP):
 * Represents a payer wallet top-up request via either NPG (card) or IPS (digital account).
 */
export class PullRequest {
  readonly pullRequestId: string;
  readonly amount: number;
  readonly createdAt: Date;
  private _pullRef?: string;
  private _status: PullStatus = PullStatus.PENDING;
  private _creditedAt?: Date;

  constructor(
    readonly userId: string,
    readonly route: PullRoute,
    amount: number,
    readonly idempotencyKey: string,
    pullRequestId?: string
  ) {
    const rounded = Math.round(amount * 100) / 100;
    if (!Number.isFinite(rounded) || rounded <= 0) {
      throw new Error("Pull amount must be a positive number");
    }
    if (!idempotencyKey) {
      throw new Error("idempotencyKey is required");
    }
    this.pullRequestId = pullRequestId ?? randomUUID();
    this.amount = rounded;
    this.createdAt = new Date();
  }

  get pullRef(): string | undefined {
    return this._pullRef;
  }

  get status(): PullStatus {
    return this._status;
  }

  get creditedAt(): Date | undefined {
    return this._creditedAt;
  }

  assignPullRef(pullRef: string): void {
    if (!pullRef) throw new Error("pullRef cannot be empty");
    this._pullRef = pullRef;
  }

  markCredited(pullRef: string): void {
    if (this._status === PullStatus.FAILED) {
      throw new Error("Failed pull request cannot be credited");
    }
    this._pullRef = pullRef;
    this._status = PullStatus.CREDITED;
    this._creditedAt = new Date();
  }

  markFailed(): void {
    if (this._status === PullStatus.CREDITED) {
      throw new Error("Credited pull request cannot be marked failed");
    }
    this._status = PullStatus.FAILED;
  }
}
