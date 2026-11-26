package com.finsync.bankgateway.domain;

import java.util.UUID;
import java.util.regex.Pattern;

/**
 * NPGCardTokenizer: Tokenizes ATM card PAN + CVV + Expiry at the API entry boundary.
 * Raw PAN and CVV are NEVER stored, logged, or forwarded to downstream services.
 */
public class NPGCardTokenizer {

    private static final Pattern PAN_PATTERN = Pattern.compile("^\\d{13,19}$");
    private static final Pattern CVV_PATTERN = Pattern.compile("^\\d{3,4}$");
    private static final Pattern EXPIRY_PATTERN = Pattern.compile("^(0[1-9]|1[0-2])/\\d{2,4}$");

    public String tokenize(String pan, String cvv, String expiry) {
        if (pan == null || cvv == null || expiry == null) {
            throw new IllegalArgumentException("Card details must not be null");
        }
        String cleanPan = pan.replaceAll("[\\s-]", "");
        if (!PAN_PATTERN.matcher(cleanPan).matches()) {
            throw new IllegalArgumentException("Invalid card PAN format");
        }
        if (!CVV_PATTERN.matcher(cvv).matches()) {
            throw new IllegalArgumentException("Invalid CVV format");
        }
        if (!EXPIRY_PATTERN.matcher(expiry).matches()) {
            throw new IllegalArgumentException("Invalid expiry format (expected MM/YY or MM/YYYY)");
        }

        if (cleanPan.endsWith("0000")) {
            throw new IllegalArgumentException("Card rejected by NPG issuer");
        }

        return "npg-token-" + UUID.randomUUID().toString();
    }
}
