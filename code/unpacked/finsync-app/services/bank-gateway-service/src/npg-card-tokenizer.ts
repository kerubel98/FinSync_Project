import { randomUUID } from "crypto";

export interface TokenizeConfig {
  mode: "SIMULATED_SANDBOX" | "HTTP_ENDPOINT";
  endpointUrl?: string;
  apiKey?: string;
  timeoutMs?: number;
}

/**
 * NPGCardTokenizer: Tokenizes ATM card PAN + CVV + expiry at the API entry boundary.
 * Raw PAN and CVV are NEVER stored, logged, or forwarded to downstream services.
 */
export class NPGCardTokenizer {
  private readonly mode: "SIMULATED_SANDBOX" | "HTTP_ENDPOINT";
  private readonly endpointUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;

  constructor(config: TokenizeConfig = { mode: "SIMULATED_SANDBOX" }) {
    this.mode = config.mode;
    this.endpointUrl = config.endpointUrl ?? "https://npg.ethswitch.et/api/v1";
    this.apiKey = config.apiKey ?? "dev-sandbox-key";
    this.timeoutMs = config.timeoutMs ?? 5000;
  }

  /**
   * Validates card format and exchanges PAN/CVV/expiry for a single-use opaque npgCardToken.
   */
  async tokenize(pan: string, cvv: string, expiry: string): Promise<string> {
    const cleanPan = pan.replace(/[\s-]/g, "");
    if (!/^\d{13,19}$/.test(cleanPan)) {
      throw new Error("Invalid card PAN format");
    }
    if (!/^\d{3,4}$/.test(cvv)) {
      throw new Error("Invalid CVV format");
    }
    if (!/^(0[1-9]|1[0-2])\/\d{2,4}$/.test(expiry)) {
      throw new Error("Invalid expiry format (expected MM/YY or MM/YYYY)");
    }

    if (this.mode === "SIMULATED_SANDBOX") {
      if (cleanPan.endsWith("0000")) {
        throw new Error("Card rejected by NPG issuer");
      }
      return `npg-token-${randomUUID()}`;
    }

    const resp = await fetch(`${this.endpointUrl}/npg/tokenize`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({ pan: cleanPan, cvv, expiry }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!resp.ok) {
      throw new Error("NPG card tokenization failed");
    }
    const data = (await resp.json()) as { npgCardToken?: string };
    if (!data.npgCardToken) {
      throw new Error("NPG card tokenizer returned no token");
    }
    return data.npgCardToken;
  }
}
