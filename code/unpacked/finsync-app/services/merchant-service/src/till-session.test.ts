import test from "node:test";
import assert from "node:assert/strict";
import { TillSession } from "./till-session";

test("TillSession - Opening float validation and initialization", () => {
  const session = new TillSession("merch-101", "cashier-01", "REG-1", 500);
  assert.equal(session.merchantId, "merch-101");
  assert.equal(session.cashierId, "cashier-01");
  assert.equal(session.registerId, "REG-1");
  assert.equal(session.openingFloat, 500);
  assert.equal(session.status, "OPEN");
  assert.equal(session.expectedCash, 500);
  assert.equal(session.totalSales, 0);

  assert.throws(() => new TillSession("merch-101", "cashier-01", "REG-1", -50), /Opening float cannot be negative/);
});

test("TillSession - Records cash sales, QR sales and updates totals", () => {
  const session = new TillSession("merch-101", "cashier-01", "REG-1", 200);

  const tx1 = session.recordCashSale(150, "RECEIPT-001");
  assert.equal(tx1.type, "CASH_SALE");
  assert.equal(tx1.amount, 150);
  assert.equal(session.cashSales, 150);
  assert.equal(session.expectedCash, 350); // 200 float + 150 cash

  const tx2 = session.recordQRSale(300, "pay-req-7788");
  assert.equal(tx2.type, "QR_SALE");
  assert.equal(tx2.amount, 300);
  assert.equal(session.qrSales, 300);
  assert.equal(session.expectedCash, 350); // QR does not increase cash in drawer
  assert.equal(session.totalSales, 450); // 150 cash + 300 QR

  assert.throws(() => session.recordCashSale(0), /Sale amount must be greater than zero/);
});

test("TillSession - Records cash drops and deducts from expected cash", () => {
  const session = new TillSession("merch-101", "cashier-01", "REG-1", 1000);
  session.recordCashSale(500); // expected cash is now 1500

  const drop = session.recordCashDrop(1000, "Mid-day safe deposit");
  assert.equal(drop.type, "CASH_DROP");
  assert.equal(drop.amount, 1000);
  assert.equal(session.cashDrops, 1000);
  assert.equal(session.expectedCash, 500); // 1500 - 1000 = 500

  assert.throws(() => session.recordCashDrop(600, "Exceeds cash"), /Cash drop cannot exceed current expected cash/);
});

test("TillSession - Closes with BALANCED status when counted cash matches expected", () => {
  const session = new TillSession("merch-101", "cashier-01", "REG-1", 500);
  session.recordCashSale(250); // expected: 750
  session.recordQRSale(500, "pay-qr-1");

  const report = session.close(750, "Perfect balance at shift end");
  assert.equal(report.status, "BALANCED");
  assert.equal(report.expectedCash, 750);
  assert.equal(report.countedCash, 750);
  assert.equal(report.cashVariance, 0);
  assert.equal(session.status, "BALANCED");

  // Subsequent transactions are rejected after closing
  assert.throws(() => session.recordCashSale(100), /Cannot record transaction in BALANCED till session/);
  assert.throws(() => session.close(750), /Till session is already BALANCED/);
});

test("TillSession - Closes with DISCREPANCY status when counted cash has a variance", () => {
  const session = new TillSession("merch-101", "cashier-01", "REG-1", 500);
  session.recordCashSale(250); // expected: 750

  // Counted 720 (30 ETB short)
  const reportShort = session.close(720, "Drawer short by 30 ETB");
  assert.equal(reportShort.status, "DISCREPANCY");
  assert.equal(reportShort.expectedCash, 750);
  assert.equal(reportShort.countedCash, 720);
  assert.equal(reportShort.cashVariance, -30);
  assert.equal(session.status, "DISCREPANCY");
});
