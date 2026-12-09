export function recordLedgerEntry(amountCents: number): number {
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    throw new Error('INVALID_AMOUNT');
  }
  return amountCents;
}
