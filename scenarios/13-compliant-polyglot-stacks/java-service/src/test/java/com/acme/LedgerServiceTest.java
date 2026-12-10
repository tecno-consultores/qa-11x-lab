package com.acme;

import static org.junit.jupiter.api.Assertions.assertEquals;
import org.junit.jupiter.api.Test;

public class LedgerServiceTest {
    @Test
    public void verifiesSha256DigestLength() throws Exception {
        byte[] out = new LedgerService().digestSha256("ok".getBytes());
        assertEquals(32, out.length);
    }
}
