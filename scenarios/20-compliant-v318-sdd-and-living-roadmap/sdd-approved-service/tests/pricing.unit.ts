import { describe, expect, it } from 'vitest';
import { calculateCheckoutTotal } from '../src/checkout/pricing.js';

describe('checkout pricing specification', () => {
  it('REQ-001 computes integer total with tax', () => {
    expect(calculateCheckoutTotal(1000, 16)).toBe(1160);
  });

  it('REQ-002 rejects invalid subtotal or tax > 30%', () => {
    expect(() => calculateCheckoutTotal(-1, 16)).toThrow('INVALID_PRICING_INPUT');
    expect(() => calculateCheckoutTotal(1000, 35)).toThrow('INVALID_PRICING_INPUT');
  });
});
