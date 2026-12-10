import { describe, expect, it } from 'vitest';
import { syncOrders } from '../frontend/src/ordersClient';

describe('ordersClient', () => {
  it('exports syncOrders consumer function', () => {
    expect(typeof syncOrders).toBe('function');
  });
});
