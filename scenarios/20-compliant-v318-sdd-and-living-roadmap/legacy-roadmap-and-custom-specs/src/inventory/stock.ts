export function reserveStock(available: number, requested: number): number {
  if (!Number.isInteger(requested) || requested <= 0 || requested > available) {
    throw new Error('INSUFFICIENT_STOCK');
  }
  return available - requested;
}
