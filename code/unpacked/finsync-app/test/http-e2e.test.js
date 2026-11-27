const test = require("node:test");
const assert = require("node:assert/strict");

test("FinSync HTTP E2E — All 7 Live Microservices Health & Public Key Distribution (AUD-PLAT-011)", async () => {
  const ports = [3001, 3002, 3003, 3004, 3005, 3006, 3007];
  const results = await Promise.all(
    ports.map(async (p) => {
      const resp = await fetch(`http://localhost:${p}/health`);
      return { port: p, status: resp.status, body: await resp.json() };
    })
  );

  for (const r of results) {
    assert.equal(r.status, 200, `Port ${r.port} must return HTTP 200`);
    assert.equal(r.body.status, "UP", `Service on port ${r.port} must be UP`);
  }

  // Verify asymmetric NIST P-256 public key distribution over HTTP
  const pkResp = await fetch("http://localhost:3003/api/v1/payments/public-key");
  assert.equal(pkResp.status, 200);
  const pkBody = await pkResp.json();
  assert.equal(pkBody.algorithm, "ES256");
  assert.equal(pkBody.curve, "P-256");
  assert.ok(pkBody.publicKeyPem.includes("BEGIN PUBLIC KEY"));
});
