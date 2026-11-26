export function getOpenApiSpec(): Record<string, any> {
  return {
    openapi: "3.1.0",
    info: {
      title: "FinSync on EthSwitch API",
      version: "2.1.0",
      description: "National payment coordination, asymmetric ECDSA QR tokens, double-entry ledger, and delivery escrow platform for Ethiopia.",
      contact: {
        name: "EthSwitch & FinSync Engineering Team",
        url: "https://ethswitch.et",
      },
    },
    servers: [
      { url: "http://localhost:3003", description: "Payment Service & Web Console" },
      { url: "http://localhost:3001", description: "User & KYC Service" },
      { url: "http://localhost:3002", description: "Bank Gateway (EthSwitch Simulated Sandbox)" },
      { url: "http://localhost:3004", description: "Merchant & Governance Service" },
      { url: "http://localhost:3005", description: "Double-Entry Ledger Service" },
      { url: "http://localhost:3006", description: "Delivery Escrow Service" },
      { url: "http://localhost:3007", description: "Ministry of Revenues (MOR) Fiscal Tax Gateway" },
    ],
    tags: [
      { name: "Payments", description: "Cart creation, ECDSA QR tokens, and mobile scanning" },
      { name: "Merchants & Governance", description: "Merchant registration, cashier anti-collusion, and inventory pricing" },
      { name: "Ledger", description: "Double-entry books, balance reconciliation, and end-of-day close" },
      { name: "Banking & EthSwitch", description: "Account validation, push payments, and multi-recipient split holds" },
      { name: "Identity & KYC", description: "National ID privacy hashing, KYC verification, and bank linking" },
      { name: "Escrow & Delivery", description: "100m geofence pre-consumption QR scans and 3-way split escrow" },
      { name: "Tax Authority", description: "Ministry of Revenues TIN checks, e-invoicing, and VAT calculation" },
    ],
    paths: {
      // 1. PAYMENT SERVICE
      "/health": {
        get: {
          tags: ["Payments"],
          summary: "Payment service health probe",
          responses: {
            "200": { description: "Service is online" },
          },
        },
      },
      "/api/v1/payments/public-key": {
        get: {
          tags: ["Payments"],
          summary: "JWKS NIST P-256 public key distribution",
          description: "Returns the ECDSA secp256r1 public key for mobile clients to cache and verify QR codes offline.",
          responses: {
            "200": {
              description: "Public key in SPKI PEM format",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      algorithm: { type: "string", example: "ES256" },
                      curve: { type: "string", example: "P-256" },
                      publicKeyPem: { type: "string" },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/api/v1/payments": {
        post: {
          tags: ["Payments"],
          summary: "Create a payment request",
          description: "Prices are strictly resolved from the merchant's inventory catalog. Callers send item IDs and quantities, never prices.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["merchantId", "destinationAccountId", "items", "createdBy"],
                  properties: {
                    merchantId: { type: "string", format: "uuid" },
                    destinationAccountId: { type: "string", example: "acc-cbe-2210" },
                    mode: { type: "string", enum: ["CART", "ITEM_QR", "ASSIGNED"], default: "CART" },
                    createdBy: {
                      type: "object",
                      required: ["role", "id"],
                      properties: {
                        role: { type: "string", enum: ["CASHIER", "MERCHANT"] },
                        id: { type: "string" },
                      },
                    },
                    items: {
                      type: "array",
                      items: {
                        type: "object",
                        required: ["itemId", "qty"],
                        properties: {
                          itemId: { type: "string", example: "item-coffee" },
                          qty: { type: "integer", minimum: 1, example: 2 },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          responses: {
            "201": { description: "Payment request created in DRAFT or PENDING_APPROVAL status" },
            "400": { description: "Invalid items or unregistered destination account" },
          },
        },
      },
      "/api/v1/payments/{paymentId}": {
        get: {
          tags: ["Payments"],
          summary: "Get payment request details and status",
          parameters: [{ name: "paymentId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
          responses: {
            "200": { description: "Payment request found" },
            "404": { description: "Payment not found" },
          },
        },
      },
      "/api/v1/payments/{paymentId}/approve": {
        post: {
          tags: ["Payments"],
          summary: "Merchant approves cart and issues asymmetric ECDSA QR token",
          parameters: [{ name: "paymentId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
          responses: {
            "200": { description: "Payment approved and QR token issued" },
          },
        },
      },
      "/api/v1/payments/{paymentId}/pay": {
        post: {
          tags: ["Payments"],
          summary: "Payer scans QR and authorizes bank settlement",
          description: "Burns the single-use token nonce atomically in Redis to permanently prevent replay attacks.",
          parameters: [{ name: "paymentId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["token", "payerId", "bankAccountId"],
                  properties: {
                    token: { type: "string" },
                    payerId: { type: "string", format: "uuid" },
                    bankAccountId: { type: "string", example: "acc-payer-cbe-5510" },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Payment marked paid and settled via EthSwitch" },
            "400": { description: "Token expired, bad signature, or already replayed" },
          },
        },
      },

      // 2. MERCHANTS & GOVERNANCE SERVICE (:3004)
      "/api/v1/merchants": {
        post: {
          tags: ["Merchants & Governance"],
          summary: "Register business identity and settlement accounts",
          description: "Anti-collusion: Active cashiers are barred from registering separate businesses.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["ownerUserId", "tin", "kind"],
                  properties: {
                    ownerUserId: { type: "string", format: "uuid" },
                    tin: { type: "string", example: "TIN-10045678" },
                    kind: { type: "string", enum: ["PHYSICAL", "VIRTUAL"] },
                    accounts: {
                      type: "array",
                      items: {
                        type: "object",
                        required: ["accountId", "bankCode", "maskedNumber"],
                        properties: {
                          accountId: { type: "string" },
                          bankCode: { type: "string", example: "CBE" },
                          maskedNumber: { type: "string", example: "****8800" },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          responses: {
            "201": { description: "Merchant registered" },
            "403": { description: "Active cashier cannot register business" },
          },
        },
      },
      "/api/v1/merchants/{merchantId}/cashiers": {
        post: {
          tags: ["Merchants & Governance"],
          summary: "Onboard cashier under merchant",
          description: "Separation of interest: Blocks any user who owns an unrelated business.",
          parameters: [{ name: "merchantId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["userId"],
                  properties: { userId: { type: "string", format: "uuid" } },
                },
              },
            },
          },
          responses: {
            "201": { description: "Cashier assigned" },
            "403": { description: "User owns unrelated business (anti-collusion violation)" },
          },
        },
      },
      "/api/v1/merchants/{merchantId}/inventory": {
        post: {
          tags: ["Merchants & Governance"],
          summary: "Add/update inventory item with authoritative pricing",
          parameters: [{ name: "merchantId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["itemId", "name", "price"],
                  properties: {
                    itemId: { type: "string" },
                    name: { type: "string" },
                    price: { type: "number", minimum: 0.01 },
                    stock: { type: "integer", default: 100 },
                  },
                },
              },
            },
          },
          responses: {
            "201": { description: "Inventory item saved" },
          },
        },
      },
      "/api/v1/merchants/{merchantId}/governance": {
        put: {
          tags: ["Merchants & Governance"],
          summary: "Update governance policy preset",
          parameters: [{ name: "merchantId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["preset"],
                  properties: {
                    preset: { type: "string", enum: ["strict", "loose"] },
                    changedBy: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Policy updated and audited" },
          },
        },
      },
      "/api/v1/merchants/{merchantId}/tills/open": {
        post: {
          tags: ["Merchants & Governance"],
          summary: "Open cashier till session with opening float",
          parameters: [{ name: "merchantId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["cashierId", "registerId"],
                  properties: {
                    cashierId: { type: "string", format: "uuid" },
                    registerId: { type: "string", example: "REG-01" },
                    openingFloat: { type: "number", minimum: 0, default: 0 },
                  },
                },
              },
            },
          },
          responses: {
            "201": { description: "Till session opened" },
            "409": { description: "Conflict: register or cashier already has an active till" },
          },
        },
      },
      "/api/v1/merchants/{merchantId}/tills/{sessionId}/transactions": {
        post: {
          tags: ["Merchants & Governance"],
          summary: "Record till transaction (cash sale, QR sale, cash drop)",
          parameters: [
            { name: "merchantId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
            { name: "sessionId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["type", "amount"],
                  properties: {
                    type: { type: "string", enum: ["CASH_SALE", "QR_SALE", "CASH_DROP"] },
                    amount: { type: "number", minimum: 0.01 },
                    reference: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            "201": { description: "Transaction recorded" },
            "400": { description: "Invalid transaction" },
          },
        },
      },
      "/api/v1/merchants/{merchantId}/tills/close": {
        post: {
          tags: ["Merchants & Governance"],
          summary: "Close till session and reconcile cash drawer variance",
          parameters: [{ name: "merchantId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["countedCash"],
                  properties: {
                    sessionId: { type: "string" },
                    registerId: { type: "string" },
                    cashierId: { type: "string" },
                    countedCash: { type: "number", minimum: 0 },
                    notes: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Reconciliation report with BALANCED or DISCREPANCY status" },
          },
        },
      },
      "/api/v1/merchants/{merchantId}/tills/{sessionId}": {
        get: {
          tags: ["Merchants & Governance"],
          summary: "Get till session details by session ID",
          parameters: [
            { name: "merchantId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
            { name: "sessionId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": { description: "Till session state" },
            "404": { description: "Till session not found" },
          },
        },
      },
      "/api/v1/merchants/{merchantId}/tills/active/{registerId}": {
        get: {
          tags: ["Merchants & Governance"],
          summary: "Get currently active till session for a register",
          parameters: [
            { name: "merchantId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
            { name: "registerId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": { description: "Active till session" },
            "404": { description: "No active session on register" },
          },
        },
      },

      // 3. DOUBLE-ENTRY LEDGER SERVICE (:3005)
      "/api/v1/ledger/postings": {
        post: {
          tags: ["Ledger"],
          summary: "Record balanced double-entry payment postings",
          description: "Enforces Sum(Debits) = Sum(Credits) != 0 at the PostgreSQL constraint level.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["merchantId", "paymentId", "amount", "event"],
                  properties: {
                    merchantId: { type: "string" },
                    cashierId: { type: "string" },
                    paymentId: { type: "string" },
                    amount: { type: "number", minimum: 0.01 },
                    event: { type: "string", enum: ["ASSIGNED", "APPROVED", "SETTLED", "CANCELLED"] },
                  },
                },
              },
            },
          },
          responses: {
            "201": { description: "Balanced entries posted" },
            "500": { description: "Unbalanced entries rejected by DB constraint" },
          },
        },
      },
      "/api/v1/ledger/journals/{ownerId}/balances": {
        get: {
          tags: ["Ledger"],
          summary: "Query net account balances",
          parameters: [
            { name: "ownerId", in: "path", required: true, schema: { type: "string" } },
            { name: "ownerType", in: "query", schema: { type: "string", enum: ["MERCHANT", "CASHIER"], default: "MERCHANT" } },
          ],
          responses: {
            "200": { description: "Balances retrieved" },
          },
        },
      },
      "/api/v1/ledger/reconciliation": {
        post: {
          tags: ["Ledger"],
          summary: "Reconcile EthSwitch bank settlement file vs merchant books",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["merchantId", "settlement"],
                  properties: {
                    merchantId: { type: "string" },
                    settlement: {
                      type: "array",
                      items: {
                        type: "object",
                        required: ["paymentId", "amount"],
                        properties: {
                          paymentId: { type: "string" },
                          amount: { type: "number" },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Reconciliation report with discrepancies" },
          },
        },
      },
      "/api/v1/ledger/close": {
        post: {
          tags: ["Ledger"],
          summary: "Cashier end-of-day closing verification",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["cashierId", "items"],
                  properties: {
                    cashierId: { type: "string" },
                    items: {
                      type: "array",
                      items: {
                        type: "object",
                        required: ["paymentId", "amount", "status"],
                        properties: {
                          paymentId: { type: "string" },
                          amount: { type: "number" },
                          status: { type: "string", enum: ["SETTLED", "CANCELLED", "PENDING"] },
                        },
                      },
                    },
                    carryOverOpen: { type: "boolean", default: false },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Close report and balance confirmation" },
          },
        },
      },

      // 4. DELIVERY ESCROW SERVICE (:3006)
      "/api/v1/deliveries": {
        post: {
          tags: ["Escrow & Delivery"],
          summary: "Create delivery order and lock funds",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["payerId", "merchantId", "fees", "destination"],
                  properties: {
                    payerId: { type: "string", format: "uuid" },
                    merchantId: { type: "string", format: "uuid" },
                    fees: {
                      type: "object",
                      required: ["itemTotal", "deliveryFee", "serviceFee"],
                      properties: {
                        itemTotal: { type: "number" },
                        deliveryFee: { type: "number" },
                        serviceFee: { type: "number" },
                      },
                    },
                    destination: {
                      type: "object",
                      required: ["lat", "lng"],
                      properties: { lat: { type: "number" }, lng: { type: "number" } },
                    },
                    scanRadiusMeters: { type: "integer", default: 100 },
                  },
                },
              },
            },
          },
          responses: {
            "201": { description: "Delivery order created with funds locked" },
          },
        },
      },
      "/api/v1/deliveries/{orderId}/scan": {
        post: {
          tags: ["Escrow & Delivery"],
          summary: "Payer scans handover QR with GPS proximity check",
          description: "Pre-consumption invariant: Handover code is only burned if GPS distance is <= 100m from destination.",
          parameters: [{ name: "orderId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["token", "payerId", "gps"],
                  properties: {
                    token: { type: "string" },
                    payerId: { type: "string", format: "uuid" },
                    gps: {
                      type: "object",
                      required: ["lat", "lng"],
                      properties: { lat: { type: "number" }, lng: { type: "number" } },
                    },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Delivery confirmed" },
            "400": { description: "Not at delivery location or token replayed" },
          },
        },
      },

      // 5. TAX GATEWAY SERVICE (:3007)
      "/api/v1/tax/tin/verify": {
        post: {
          tags: ["Tax Authority"],
          summary: "Verify business TIN with Ministry of Revenues registry",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["tin"],
                  properties: { tin: { type: "string", example: "TIN-ETH-CBE" } },
                },
              },
            },
          },
          responses: {
            "200": { description: "TIN verification result" },
          },
        },
      },
      "/api/v1/tax/sales": {
        post: {
          tags: ["Tax Authority"],
          summary: "Report electronic sales invoice and compute 15% VAT",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["merchantTin", "paymentId", "amount"],
                  properties: {
                    merchantTin: { type: "string" },
                    paymentId: { type: "string" },
                    amount: { type: "number" },
                    itemCount: { type: "integer", default: 1 },
                  },
                },
              },
            },
          },
          responses: {
            "201": { description: "Fiscal receipt number issued" },
          },
        },
      },
    },
  };
}
