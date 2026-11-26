package com.finsync.ledger.domain;

import com.finsync.common.domain.Money;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Journal Aggregate Root.
 * Holds balanced entries and tracks real-time account balances.
 */
public final class Journal {

    private final String journalId;
    private final String ownerId;
    private final String ownerType;
    private final Map<String, Money> balances = new ConcurrentHashMap<>();
    private final List<JournalEntry> entries = Collections.synchronizedList(new ArrayList<>());

    public Journal(String journalId, String ownerId, String ownerType) {
        this.journalId = Objects.requireNonNull(journalId, "journalId required");
        this.ownerId = Objects.requireNonNull(ownerId, "ownerId required");
        this.ownerType = Objects.requireNonNull(ownerType, "ownerType required");
    }

    public synchronized void applyEntry(JournalEntry entry) {
        entries.add(entry);
        for (PostingLine line : entry.getLines()) {
            final String acc = line.getAccount();
            final Money current = balances.getOrDefault(acc, Money.ZERO);
            final Money updated = current.plus(line.getNetImpact());
            balances.put(acc, updated);
        }
    }

    public synchronized void hydrateBalance(String account, Money netBalance) {
        balances.put(account.trim().toUpperCase(), netBalance);
    }

    public Money getBalance(String account) {
        return balances.getOrDefault(account.trim().toUpperCase(), Money.ZERO);
    }

    public String getJournalId() {
        return journalId;
    }

    public String getOwnerId() {
        return ownerId;
    }

    public String getOwnerType() {
        return ownerType;
    }

    public List<JournalEntry> getEntries() {
        return Collections.unmodifiableList(entries);
    }
}
