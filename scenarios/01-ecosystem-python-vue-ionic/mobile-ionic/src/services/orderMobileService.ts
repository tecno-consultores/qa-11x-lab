export interface MobileOrder {
  readonly id: string;
  readonly customer_name: string;
  readonly sku: string;
  readonly quantity: number;
  readonly total_cents: number;
  readonly status: string;
}

export interface CreateMobileOrderInput {
  readonly customer_name: string;
  readonly sku: string;
  readonly quantity: number;
}

const API_BASE: string =
  process.env.IONIC_API_URL ?? 'http://localhost:9090/api/v1';

export const MOBILE_API_BASE: string = API_BASE;

export async function fetchMobileOrders(): Promise<MobileOrder[]> {
  const response = await fetch(`${API_BASE}/orders`);
  if (!response.ok) {
    throw new Error(`Failed to fetch orders: ${response.status}`);
  }
  return (await response.json()) as MobileOrder[];
}

export async function createMobileOrder(payload: CreateMobileOrderInput): Promise<MobileOrder> {
  const response = await fetch(`${API_BASE}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`Failed to create order: ${response.status}`);
  }
  return (await response.json()) as MobileOrder;
}

export async function getMobileOrderById(orderId: string): Promise<MobileOrder> {
  const response = await fetch(`${API_BASE}/orders/${orderId}`);
  if (!response.ok) {
    throw new Error(`Failed to get order ${orderId}: ${response.status}`);
  }
  return (await response.json()) as MobileOrder;
}

/**
 * Intentionally seeded Ground-Truth defect (405 BROKEN_CONSUMER_CALL):
 * api-fastapi exposes GET and DELETE on /api/v1/orders/{order_id}, NOT PATCH.
 * Also omits DELETE /api/v1/orders/{order_id}, causing CHANNEL_ASYMMETRY vs web-vue3.
 */
export async function patchMobileOrderStatus(orderId: string, status: string): Promise<MobileOrder> {
  const response = await fetch(`${API_BASE}/orders/${orderId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  if (!response.ok) {
    throw new Error(`Failed to patch order ${orderId}: ${response.status}`);
  }
  return (await response.json()) as MobileOrder;
}
