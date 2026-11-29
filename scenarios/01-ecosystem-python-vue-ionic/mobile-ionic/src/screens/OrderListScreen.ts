import {
  createMobileOrder,
  fetchMobileOrders,
  getMobileOrderById,
  patchMobileOrderStatus,
  type MobileOrder,
} from '../services/orderMobileService';

export class OrderListScreen {
  private orders: MobileOrder[] = [];

  async load(): Promise<readonly MobileOrder[]> {
    this.orders = await fetchMobileOrders();
    return this.orders;
  }

  async openOrder(orderId: string): Promise<MobileOrder> {
    return getMobileOrderById(orderId);
  }

  async quickCreate(customerName: string, sku: string, quantity: number): Promise<MobileOrder> {
    const created = await createMobileOrder({ customer_name: customerName, sku, quantity });
    this.orders = [...this.orders, created];
    return created;
  }

  async markFulfilled(orderId: string): Promise<MobileOrder> {
    return patchMobileOrderStatus(orderId, 'fulfilled');
  }
}
