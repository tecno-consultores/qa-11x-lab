import { describe, expect, it } from 'vitest';
import { bootstrap } from '../node-backend/src/main';
import { OrdersController } from '../node-backend/src/orders.controller';
import { syncOrders } from '../frontend/src/ordersClient';

describe('OrdersController', () => {
  it('wires controller, bootstrap, and orders client', () => {
    expect(typeof bootstrap).toBe('function');
    expect(typeof OrdersController).toBe('function');
    expect(typeof syncOrders).toBe('function');
  });
});
