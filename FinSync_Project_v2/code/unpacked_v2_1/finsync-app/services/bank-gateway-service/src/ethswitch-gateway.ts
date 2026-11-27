import { IPaymentRail, LockResult, RailResult, Split } from "./ipayment-rail";

/** Real EthSwitch client. Intentionally unimplemented: the interface spec and sandbox access are not available yet. */
export class EthSwitchGateway implements IPaymentRail {
  private nope(): never { throw new Error("EthSwitchGateway not implemented: obtain the interface spec and confirm lock, partial settlement and release support (Phase 0)"); }
  requestAccountApproval(): Promise<"PENDING" | "APPROVED" | "REJECTED"> { return this.nope(); }
  pay(): Promise<RailResult> { return this.nope(); }
  lockFunds(): Promise<LockResult> { return this.nope(); }
  settleFromLock(_id: string, _s: Split[]): Promise<RailResult> { return this.nope(); }
  releaseRemainder(): Promise<number> { return this.nope(); }
  lockRemaining(): Promise<number> { return this.nope(); }
}
