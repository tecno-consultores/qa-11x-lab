import { describe, expect, it } from 'vitest';
import { reserveStock } from '../src/inventory/stock.js';

describe('inventory stock specification', () => {
  it('REQ-001 deducts requested units from available stock', () => {
    expect(reserveStock(10, 4)).toBe(6);
  });

  it('REQ-002 rejects requests exceeding available stock', () => {
    expect(() => reserveStock(3, 5)).toThrow('INSUFFICIENT_STOCK');
  });
});
