# Class contracts (as implemented)

| Class | Service | Principle | Contract |
|---|---|---|---|
| `User` | user | SRP | `register(nationalId, phone)` hashes the ID; `generateKYCPack(secret)` needs VERIFIED |
| `KYCPack` | user | ISP | `getProof(type)`, `isValid()`, `toJWT(secret)`; no raw identity |
| `LinkedBankAccount` | user | SRP | masked number only; `approve()`, `revoke()`, `isUsable()`; revoked cannot be re-approved |
| `PaymentLimit` | user | SRP | `check(amount, spentToday, spentToMerchantToday): {ok, reason}` |
| `IPaymentRail` | bank-gateway | DIP | `requestAccountApproval`, `pay`, `lockFunds`, `releaseLock`, `settleLock(lockId, splits)`; splits must equal the lock |
| `EthSwitchGateway` | bank-gateway | DIP | real client; every method throws until the spec exists |
| `Merchant` | merchant | SRP | `addAccount`, `registeredAccountIds()`, `authorize(tinVerified, virtualReviewPassed)`, `canSell()` |
| `Cashier`, `CashierEligibility` | merchant | SRP | `check(userId, merchant)` blocks unrelated owners; `mayRegisterBusiness(activeCashierships)` |
| `GovernancePolicy`, `IGovernanceRule` | merchant | OCP | `strict()` default, `loose()`, `evaluate(ctx)`, `qrTtlSeconds()`, `change(rule, by)` audited; QR expiry 30-900 s |
| `InventoryItem`, `Inventory` | merchant | SRP | live price, `setPrice(p, by)` with history, `lookup(merchantId, itemId)` |
| `DiscountOffer` | merchant | SRP | per buyer, expiring, `isValidFor(buyer, now)` |
| `QRTokenService` | payment | SRP | `issuePaymentToken`, `issueItemToken`, `validate`; payment tokens single-use |
| `PaymentRequest` | payment | OCP | `create(params)` (destination must be registered; prices from `IPriceSource`); transitions listed in data-models-api.md |
| `Journal`, `JournalEntry` | ledger | immutability | `post(ref, lines)` must balance; `balance(account)` |
| `PaymentPosting` | ledger | SRP | `onAssigned`, `onApprovedCart`, `onSettled`, `onCancelled` |
| `EndOfDayClose` | ledger | SRP | `run(cashierJournal, items, {carryOverOpen})` returns `canClose` |
| `ReconciliationService` | ledger | SRP | `compare(settlementLines, merchantJournal)` |
| `DeliveryOrder` | delivery | OCP | see state machine; `scanDelivery` checks status, payer, signature, expiry, order, location, then consumes |
| `FundLock` | delivery | SRP | mirrors the bank's lock |
| `DeliveryQR` | delivery | SRP | `issue`, `verify` (no consume), `use` (consume) |
| `ITaxAuthority` | tax-gateway | DIP | `verifyTin`, `reportSale`, `fetchNotices` |

Removed in v2: SMSListenerModule, MirrorAccount, BankAdapter, CBEAdapter, DashenAdapter, BankAdapterFactory, CashRegister, EscrowOrder.
