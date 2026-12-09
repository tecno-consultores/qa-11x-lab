export function calculateCheckoutTotal(subtotalCents: number, taxRatePct: number): number {
  if (!Number.isInteger(subtotalCents) || subtotalCents < 0 || taxRatePct < 0 || taxRatePct > 30) {
    throw new Error('INVALID_PRICING_INPUT');
  }
  return Math.round(subtotalCents * (100 + taxRatePct) / 100);
}
