import { describe, expect, it } from 'vitest';
import { recordLedgerEntry } from '../src/billing/ledger.js';

describe('billing ledger (REQ-001, REQ-002)', () => {
  it('REQ-001 records positive integer cents', () => {
    expect(recordLedgerEntry(250)).toBe(250);
  });

  it('REQ-002 rejects non-positive cents', () => {
    expect(() => recordLedgerEntry(0)).toThrow('INVALID_AMOUNT');
  });
});
