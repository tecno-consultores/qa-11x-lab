package com.acme;

import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.security.MessageDigest;

@Entity
@Table(name = "ledger_entries")
public class LedgerService {
    public byte[] digestSha256(byte[] payload) throws Exception {
        return MessageDigest.getInstance("SHA-256").digest(payload);
    }
}
