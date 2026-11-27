# Class contracts (as implemented)

| Class | Service | Principle | Contract |
|---|---|---|---|
| `User`, `KYCPack` | user | SRP, ISP | ID hashed; pack needs VERIFIED; pack exposes only requested proof |
| `LinkedBankAccount` | user | SRP | masked number; unusable until the bank approves; revoked cannot be re-approved |
| `PaymentLimit` | user | SRP | `check(amount, spentToday, spentToMerchantToday)` |
| `IPaymentRail` | bank-gateway | DIP | `requestAccountApproval`, `pay`, `lockFunds`, `settleFromLock(lockId, splits)` (repeatable, total must not exceed what is left), `releaseRemainder`, `lockRemaining` |
| `BalanceAccount` | balance | SRP | `total`, `reserved`, `available`; `addLock`, `reserve`, `releaseReserve`, `markReservePaid`, `plan` (oldest lock first), `commit`, `releasableLocks`; `needsAttention` blocks use |
| `TopUp`, `BalanceReserve` | balance | SRP | request for a bank lock; amount set aside for one order (HELD, RELEASED, PAID) |
| `BalanceService` | balance | SRP | `topUp`, `payFromBalance(splits)`, `reserveForOrder`, `payReserve(splits must equal reserve)`, `releaseUnused`, `reconcile` |
| `Merchant`, `Cashier`, `CashierEligibility` | merchant | SRP | see security rules |
| `GovernancePolicy`, `IGovernanceRule` | merchant | OCP | strict default; audited changes; QR expiry 30-900 s |
| `InventoryItem`, `Inventory`, `DiscountOffer` | merchant | SRP | live price and history; per-buyer expiring offer |
| `QRTokenService` | payment | SRP | payment tokens single-use; item tokens carry only a reference |
| `PaymentRequest` | payment | OCP | destination must be registered; prices from `IPriceSource`; `markPaid(payerId, source)` with source BALANCE or BANK |
| `Journal`, `PaymentPosting`, `EndOfDayClose`, `ReconciliationService` | ledger | immutability, SRP | balanced append-only entries; daily close; settlement file match |
| `DeliveryOrder` | delivery | OCP | state machine in data-models-api.md; `reserve`, `accept`, `decline`, `assign`, `portalView`, `courierView`, `preparePickup`, `dispatch`, `startTransit`, `issueHandoverCode`, `startHandover`, `approve`, `dispute`, `settle`, `cancelByCustomer`, `requestCancel`, `approveCancel` |
| `CodeService` | delivery | SRP | `issue(kind, orderId, by, ttl)`, `verify` (no consume), `use` (consume) |
| `ItemPhoto` | delivery | SRP | photo ref and item ID (1-12 letters, digits, dashes) |
| `TrackingSession` | delivery | SRP | position and ETA; viewable only by the order's merchant and customer while active |
| `INotifier`, `DeliveryNotifications` | notification | DIP, SRP | dispatch and handover messages |
| `ITaxAuthority` | tax-gateway | DIP | `verifyTin`, `reportSale`, `fetchNotices` |

Removed: SMSListenerModule, MirrorAccount, BankAdapter family, CashRegister, EscrowOrder, the bank-level FundLock for deliveries.
