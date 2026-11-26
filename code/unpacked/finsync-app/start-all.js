const { spawn } = require("child_process");
const path = require("path");

console.log("\x1b[36m============================================================\x1b[0m");
console.log("\x1b[33m   FinSync on EthSwitch — Starting All Core Services...     \x1b[0m");
console.log("\x1b[36m============================================================\x1b[0m");

const services = [
  { name: "user-service", port: 3001, script: "services/user-service/dist/main.js" },
  { name: "bank-gateway", port: 3002, script: "services/bank-gateway-service/dist/main.js" },
  { name: "payment-service", port: 3003, script: "services/payment-service/dist/main.js" },
  { name: "merchant-service", port: 3004, script: "services/merchant-service/dist/main.js" },
  { name: "ledger-service", port: 3005, script: "services/ledger-service/dist/main.js" },
  { name: "delivery-service", port: 3006, script: "services/delivery-service/dist/main.js" },
  { name: "tax-gateway", port: 3007, script: "services/tax-gateway-service/dist/main.js" },
  { name: "outbox-worker", port: 9092, script: "services/payment-service/dist/outbox-worker.js" }
];

const processes = [];

services.forEach((s) => {
  const child = spawn("node", [s.script], {
    cwd: __dirname,
    env: { ...process.env, PORT: String(s.port) },
    stdio: ["ignore", "pipe", "pipe"]
  });

  child.stdout.on("data", (data) => {
    process.stdout.write(`\x1b[32m[${s.name}:${s.port}]\x1b[0m ${data.toString()}`);
  });

  child.stderr.on("data", (data) => {
    process.stderr.write(`\x1b[31m[${s.name} ERROR]\x1b[0m ${data.toString()}`);
  });

  child.on("exit", (code) => {
    if (code !== 0 && code !== null) {
      console.log(`\x1b[31m[${s.name}] exited with code ${code}\x1b[0m`);
    }
  });

  processes.push(child);
});

setTimeout(() => {
  console.log("\n\x1b[32m✔ All services initialized successfully!\x1b[0m");
  console.log("\x1b[36m------------------------------------------------------------\x1b[0m");
  console.log("\x1b[1m\x1b[33m👉 OPEN IN YOUR BROWSER:\x1b[0m \x1b[4mhttp://localhost:3003\x1b[0m");
  console.log("\x1b[36m------------------------------------------------------------\x1b[0m");
  console.log("  • Payment Service & Live Simulator: \x1b[34mhttp://localhost:3003\x1b[0m");
  console.log("  • Bank Gateway Service:             \x1b[34mhttp://localhost:3002/health\x1b[0m");
  console.log("  • User & KYC Service:               \x1b[34mhttp://localhost:3001/health\x1b[0m");
  console.log("  • Merchant & Governance Service:    \x1b[34mhttp://localhost:3004/health\x1b[0m");
  console.log("  • Double-Entry Ledger Service:      \x1b[34mhttp://localhost:3005/health\x1b[0m");
  console.log("  • Escrow Delivery Service:          \x1b[34mhttp://localhost:3006/health\x1b[0m");
  console.log("  • Tax & MOR Fiscal Gateway:         \x1b[34mhttp://localhost:3007/health\x1b[0m");
  console.log("  • Kafka Transactional Outbox Worker:\x1b[34mStreaming to localhost:9092\x1b[0m");
  console.log("\x1b[90m(Press Ctrl+C to stop all services)\x1b[0m\n");
}, 1000);

function cleanup() {
  console.log("\n\x1b[33mShutting down FinSync services...\x1b[0m");
  processes.forEach((p) => p.kill());
  process.exit(0);
}

process.on("SIGINT", cleanup);
process.on("SIGTERM", cleanup);
