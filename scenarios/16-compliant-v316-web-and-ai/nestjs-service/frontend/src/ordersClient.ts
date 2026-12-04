export async function syncOrders(): Promise<void> {
  await fetch('/api/v1/orders/list');
  await fetch('/api/v2/orders/create', { method: 'POST' });
}
