export function addTax(amount: number, rate: number): number {
  return Number((amount * (1 + rate)).toFixed(2));
}
