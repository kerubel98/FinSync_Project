import test from "node:test";
import assert from "node:assert/strict";
import { InMemoryTaxAuthority, TaxAuthorityGateway } from "./itax-authority";

test("TIN verification, sale reporting and notices flow through the interface", async () => {
  const t = new InMemoryTaxAuthority(new Map([["TIN-1", "Abebe Coffee PLC"]]));
  assert.equal((await t.verifyTin("TIN-1")).valid, true);
  assert.equal((await t.verifyTin("NOPE")).valid, false);
  await t.reportSale({ merchantTin: "TIN-1", paymentId: "p1", amount: 350, at: new Date(), itemCount: 3 });
  assert.equal(t.reports.length, 1);
  t.addNotice({ merchantTin: "TIN-1", period: "2026-11", amountDue: 52.5, message: "VAT due" });
  assert.equal((await t.fetchNotices("TIN-1")).length, 1);
  assert.throws(() => new TaxAuthorityGateway().verifyTin());
});
