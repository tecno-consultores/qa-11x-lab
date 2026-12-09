export function applyDiscount(subtotalCents: number, pct: number): number {
  if (subtotalCents < 0 || pct < 0 || pct > 50) {
    throw new Error('INVALID_DISCOUNT');
  }
  return Math.round(subtotalCents * (100 - pct) / 100);
}
