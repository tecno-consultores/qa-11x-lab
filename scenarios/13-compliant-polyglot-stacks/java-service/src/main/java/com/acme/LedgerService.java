package com.acme;

import jakarta.persistence.Entity;
import java.security.MessageDigest;

@Entity
public class LedgerService {
    public byte[] digestSha256(byte[] payload) throws Exception {
        return MessageDigest.getInstance("SHA-256").digest(payload);
    }
}
