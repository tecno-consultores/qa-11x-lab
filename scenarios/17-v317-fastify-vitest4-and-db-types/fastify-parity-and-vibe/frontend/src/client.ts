export async function loadBilling(): Promise<void> {
  await fetch('/api/v1/billing/invoices');
  await fetch('/api/v1/billing/charges');
  await fetch('/api/v1/billing/charges', { method: 'PUT' });
}
