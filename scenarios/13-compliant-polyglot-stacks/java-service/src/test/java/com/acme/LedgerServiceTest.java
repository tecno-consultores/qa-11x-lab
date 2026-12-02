package com.acme;

public class LedgerServiceTest {
    public void verifiesSha256DigestLength() throws Exception {
        byte[] out = new LedgerService().digestSha256("ok".getBytes());
        if (out.length != 32) {
            throw new AssertionError("expected 32 bytes");
        }
    }
}
