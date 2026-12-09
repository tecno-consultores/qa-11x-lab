import { describe, expect, it } from 'vitest';
import { applyDiscount } from '../src/orders/discount.js';

describe('order discount', () => {
  it('REQ-001 applies percentage discount', () => {
    expect(applyDiscount(1000, 10)).toBe(900);
  });
});
