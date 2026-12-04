export async function fetchAll(): Promise<void> {
  await fetch('/api/v1/koa/items');
  await fetch('/api/v1/koa/items', { method: 'POST' });
  await fetch('/api/v1/hono/catalog');
  await fetch('/api/v1/hono/buy', { method: 'POST' });
}
