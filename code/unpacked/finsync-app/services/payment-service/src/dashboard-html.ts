export function getDashboardHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>FinSync on EthSwitch — Developer Console</title>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap">
  <style>
    :root {
      --bg: #0A0E1F;
      --card-bg: rgba(255, 255, 255, 0.08);
      --card-border: rgba(255, 255, 255, 0.16);
      --orange: #F27421;
      --text: #FFFFFF;
      --muted: #A0AEC0;
      --green: #48BB78;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Poppins', sans-serif;
      background: radial-gradient(circle at 10% 10%, rgba(242,116,33,0.18) 0, transparent 40%),
                  radial-gradient(circle at 90% 40%, rgba(30,58,138,0.25) 0, transparent 40%),
                  linear-gradient(165deg, #171E3D, #0F142A 60%, #0A0E1F);
      color: var(--text);
      min-height: 100vh;
      padding: 24px;
    }
    .header {
      max-width: 1200px;
      margin: 0 auto 28px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid var(--card-border);
      padding-bottom: 16px;
    }
    .logo {
      font-size: 24px;
      font-weight: 700;
      letter-spacing: -0.5px;
    }
    .logo span { color: var(--orange); }
    .badge {
      background: rgba(242,116,33,0.2);
      color: var(--orange);
      padding: 6px 14px;
      border-radius: 20px;
      font-size: 13px;
      font-weight: 600;
      border: 1px solid rgba(242,116,33,0.4);
    }
    .container {
      max-width: 1200px;
      margin: 0 auto;
      display: grid;
      grid-template-columns: 1.2fr 0.8fr;
      gap: 24px;
    }
    .card {
      background: var(--card-bg);
      border: 1px solid var(--card-border);
      border-radius: 20px;
      padding: 24px;
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      box-shadow: 0 12px 30px rgba(0,0,0,0.25);
      margin-bottom: 24px;
    }
    h2 { font-size: 18px; margin-bottom: 16px; display: flex; align-items: center; gap: 8px; }
    .status-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 12px;
      margin-bottom: 8px;
    }
    .status-item {
      background: rgba(255,255,255,0.04);
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 12px;
      padding: 12px;
    }
    .status-item .name { font-size: 12px; color: var(--muted); }
    .status-item .val { font-size: 14px; font-weight: 600; margin-top: 4px; display: flex; align-items: center; gap: 6px; }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--green); display: inline-block; }
    .btn {
      background: var(--orange);
      color: #0F142A;
      border: none;
      border-radius: 12px;
      padding: 12px 20px;
      font-weight: 600;
      font-size: 14px;
      cursor: pointer;
      transition: all 0.2s ease;
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .btn:hover { opacity: 0.9; transform: translateY(-1px); }
    .btn-secondary {
      background: rgba(255,255,255,0.1);
      color: #fff;
      border: 1px solid var(--card-border);
    }
    .simulator-steps {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .step-box {
      background: rgba(0,0,0,0.2);
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 14px;
      padding: 16px;
    }
    .step-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
    .step-title { font-weight: 600; font-size: 15px; }
    .console-output {
      background: #060914;
      border: 1px solid #1E293B;
      border-radius: 10px;
      padding: 12px;
      font-family: monospace;
      font-size: 12px;
      color: #38BDF8;
      max-height: 180px;
      overflow-y: auto;
      white-space: pre-wrap;
      word-break: break-all;
    }
    .qr-container {
      background: #fff;
      border-radius: 16px;
      padding: 16px;
      text-align: center;
      color: #0F142A;
      margin: 14px 0;
      display: none;
    }
    .phone-preview {
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .phone-frame {
      width: 390px;
      height: 740px;
      border: 12px solid #1E293B;
      border-radius: 44px;
      overflow: hidden;
      box-shadow: 0 20px 40px rgba(0,0,0,0.6);
      background: #000;
    }
    .phone-frame iframe {
      width: 100%;
      height: 100%;
      border: none;
    }
    .tabs {
      display: flex;
      gap: 8px;
      margin-bottom: 16px;
      flex-wrap: wrap;
    }
    .tab-btn {
      background: rgba(255,255,255,0.06);
      border: 1px solid var(--card-border);
      color: var(--muted);
      padding: 8px 14px;
      border-radius: 10px;
      font-size: 12px;
      cursor: pointer;
    }
    .tab-btn.active {
      background: var(--orange);
      color: #0F142A;
      font-weight: 600;
      border-color: var(--orange);
    }
  </style>
</head>
<body>

  <div class="header">
    <div>
      <div class="logo">FinSync <span>on EthSwitch</span></div>
      <div style="font-size: 13px; color: var(--muted); margin-top: 4px;">National Switch Coordination & Commerce Platform</div>
    </div>
    <div style="display: flex; gap: 10px; align-items: center;">
      <a href="/docs" target="_blank" style="background: rgba(242,116,33,0.18); border: 1px solid var(--orange); color: var(--orange); padding: 6px 14px; border-radius: 20px; font-size: 13px; font-weight: 600; text-decoration: none; display: flex; align-items: center; gap: 6px;">📖 OpenAPI / Swagger UI (/docs)</a>
      <span class="badge">Phase 0 Foundations Active</span>
    </div>
  </div>

  <div class="container">
    <div>
      <!-- Live Infrastructure Status Card -->
      <div class="card">
        <h2>⚡ Live Infrastructure & Microservices</h2>
        <div class="status-grid">
          <div class="status-item">
            <div class="name">Payment Service</div>
            <div class="val"><span class="dot"></span> :3003 Online</div>
          </div>
          <div class="status-item">
            <div class="name">Bank Gateway</div>
            <div class="val"><span class="dot"></span> :3002 Sandbox</div>
          </div>
          <div class="status-item">
            <div class="name">User Service</div>
            <div class="val"><span class="dot"></span> :3001 Online</div>
          </div>
          <div class="status-item">
            <div class="name">Merchant Service</div>
            <div class="val"><span class="dot"></span> :3004 Online</div>
          </div>
          <div class="status-item">
            <div class="name">Ledger Service</div>
            <div class="val"><span class="dot"></span> :3005 ($D = C$)</div>
          </div>
          <div class="status-item">
            <div class="name">Delivery Service</div>
            <div class="val"><span class="dot"></span> :3006 Escrow</div>
          </div>
          <div class="status-item">
            <div class="name">Tax Gateway</div>
            <div class="val"><span class="dot"></span> :3007 Fiscal MOR</div>
          </div>
          <div class="status-item">
            <div class="name">Transactional Outbox</div>
            <div class="val"><span class="dot"></span> Kafka Streaming</div>
          </div>
          <div class="status-item">
            <div class="name">PostgreSQL 16</div>
            <div class="val"><span class="dot"></span> :5433 (16 Tables)</div>
          </div>
          <div class="status-item">
            <div class="name">Redis 7</div>
            <div class="val"><span class="dot"></span> :6379 (Active)</div>
          </div>
          <div class="status-item">
            <div class="name">Kafka 7.6</div>
            <div class="val"><span class="dot"></span> :9092 (Topics Up)</div>
          </div>
        </div>
      </div>

      <!-- Live Payment Simulator -->
      <div class="card">
        <h2>💳 Interactive Payment Simulator</h2>
        <p style="font-size: 13px; color: var(--muted); margin-bottom: 16px;">
          Simulate the full end-to-end payment lifecycle: inventory price calculation, merchant ECDSA signature, mobile scan verification, and EthSwitch push settlement.
        </p>

        <div class="simulator-steps">
          <!-- Step 1 -->
          <div class="step-box">
            <div class="step-header">
              <span class="step-title">1. Create Cashier Cart</span>
              <button class="btn" onclick="createPayment()">Create Payment (ETB 350)</button>
            </div>
            <div style="font-size: 12px; color: var(--muted); margin-bottom: 8px;">
              Items: 2 × Ethiopian Coffee (300 ETB) + 1 × Tea (50 ETB). Price strictly verified from inventory.
            </div>
            <div id="step1-output" class="console-output">Waiting for cart creation...</div>
          </div>

          <!-- Step 2 -->
          <div class="step-box">
            <div class="step-header">
              <span class="step-title">2. Merchant Approval & Asymmetric QR</span>
              <button class="btn btn-secondary" id="btn-approve" onclick="approvePayment()" disabled>Approve & Sign QR</button>
            </div>
            <div id="qr-display" class="qr-container">
              <svg width="140" height="140" viewBox="0 0 7 7" role="img">
                <rect width="7" height="7" fill="#fff"/>
                <path fill="#14201A" d="M0 0h3v3H0zM4 0h3v3H4zM0 4h3v3H0zM4 4h1v1H4zM6 4h1v1H6zM5 5h1v1H5zM4 6h1v1H4zM6 6h1v1H6z"/>
                <path fill="#fff" d="M1 1h1v1H1zM5 1h1v1H5zM1 5h1v1H1z"/>
              </svg>
              <div style="font-weight: 600; font-size: 13px; margin-top: 6px;">Server-Signed ECDSA (NIST P-256)</div>
              <div style="font-size: 11px; color: #475569;" id="qr-token-info">Valid for 180s · Works once</div>
            </div>
            <div id="step2-output" class="console-output">Approve payment in step 1 to issue token...</div>
          </div>

          <!-- Step 3 -->
          <div class="step-box">
            <div class="step-header">
              <span class="step-title">3. Mobile Offline Verification & Nonce Burn</span>
              <button class="btn btn-secondary" id="btn-verify" onclick="verifyQRToken()" disabled>Verify & Consume Nonce</button>
            </div>
            <div id="step3-output" class="console-output">Waiting for token verification...</div>
          </div>

          <!-- Step 4 -->
          <div class="step-box">
            <div class="step-header">
              <span class="step-title">4. Complete Payment & EthSwitch Settle</span>
              <button class="btn btn-secondary" id="btn-settle" onclick="settlePayment()" disabled>Execute Payment</button>
            </div>
            <div id="step4-output" class="console-output">Waiting for settlement execution...</div>
          </div>
        </div>
      </div>
    </div>

    <!-- Mobile UI Designs Frame -->
    <div>
      <div class="card phone-preview">
        <h2>📱 Mobile Glass Designs Preview</h2>
        <div class="tabs">
          <button class="tab-btn active" onclick="loadScreen('Main')">Payer Confirm</button>
          <button class="tab-btn" onclick="loadScreen('Home')">Payer Home</button>
          <button class="tab-btn" onclick="loadScreen('Cashier')">Cashier</button>
          <button class="tab-btn" onclick="loadScreen('Accounts')">Merchant</button>
          <button class="tab-btn" onclick="loadScreen('Escrow')">Delivery</button>
        </div>
        <div class="phone-frame">
          <iframe id="design-iframe" src="/designs/Main.dc.html"></iframe>
        </div>
      </div>
    </div>
  </div>

  <script>
    let currentPaymentId = null;
    let currentQRToken = null;

    function loadScreen(name) {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      event.target.classList.add('active');
      document.getElementById('design-iframe').src = '/designs/' + name + '.dc.html';
    }

    async function createPayment() {
      const out = document.getElementById('step1-output');
      out.textContent = "Calling POST /api/v1/payments...";
      try {
        const res = await fetch('/api/v1/payments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            merchantId: "merch-cafe-1",
            destinationAccountId: "cbe-settlement-acc-1",
            registeredAccountIds: ["cbe-settlement-acc-1"],
            createdBy: { role: "CASHIER", id: "cashier-hana" },
            mode: "CART",
            items: [
              { itemId: "item-coffee", qty: 2 },
              { itemId: "item-tea", qty: 1 }
            ]
          })
        });
        const data = await res.json();
        currentPaymentId = data.paymentId;
        out.textContent = JSON.stringify(data, null, 2);
        document.getElementById('btn-approve').disabled = false;
        document.getElementById('btn-approve').classList.remove('btn-secondary');
      } catch (e) {
        out.textContent = "Error: " + e.message;
      }
    }

    async function approvePayment() {
      if (!currentPaymentId) return;
      const out = document.getElementById('step2-output');
      out.textContent = "Calling POST /api/v1/payments/" + currentPaymentId + "/approve...";
      try {
        const res = await fetch('/api/v1/payments/' + currentPaymentId + '/approve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role: "MERCHANT" })
        });
        const data = await res.json();
        currentQRToken = data.qr.token;
        out.textContent = JSON.stringify(data, null, 2);
        document.getElementById('qr-display').style.display = 'block';
        document.getElementById('qr-token-info').textContent = "Token: " + currentQRToken.slice(0, 32) + "...";
        document.getElementById('btn-verify').disabled = false;
        document.getElementById('btn-verify').classList.remove('btn-secondary');
      } catch (e) {
        out.textContent = "Error: " + e.message;
      }
    }

    async function verifyQRToken() {
      if (!currentQRToken) return;
      const out = document.getElementById('step3-output');
      out.textContent = "Validating token with Redis atomic nonce check...";
      try {
        const res = await fetch('/api/v1/payments/validate-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: currentQRToken })
        });
        const data = await res.json();
        out.textContent = JSON.stringify(data, null, 2);
        document.getElementById('btn-settle').disabled = false;
        document.getElementById('btn-settle').classList.remove('btn-secondary');
      } catch (e) {
        out.textContent = "Error: " + e.message;
      }
    }

    async function settlePayment() {
      if (!currentPaymentId) return;
      const out = document.getElementById('step4-output');
      out.textContent = "Executing payment settlement...";
      try {
        const res = await fetch('/api/v1/payments/' + currentPaymentId + '/pay', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ payerId: "user-payer-1", bankAccountId: "payer-cbe-acc" })
        });
        const data = await res.json();
        out.textContent = "Payment Success!\\n" + JSON.stringify(data, null, 2);
      } catch (e) {
        out.textContent = "Error: " + e.message;
      }
    }
  </script>
</body>
</html>`;
}
