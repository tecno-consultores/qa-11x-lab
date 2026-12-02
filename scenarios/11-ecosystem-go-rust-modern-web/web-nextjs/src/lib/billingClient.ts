export async function fetchInvoices(): Promise<unknown> {
  const res = await fetch('/api/v1/billing/invoices');
  if (!res.ok) throw new Error('failed');
  return res.json();
}

export async function createInvoice(payload: Record<string, unknown>): Promise<unknown> {
  const res = await fetch('/api/v1/billing/invoices', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('failed');
  return res.json();
}

export async function fetchPlans(): Promise<unknown> {
  const res = await fetch('/api/v1/billing/plans');
  if (!res.ok) throw new Error('failed');
  return res.json();
}

// Seeded 405: /api/v1/billing/invoices only exposes GET and POST
export async function wipeInvoices(): Promise<void> {
  const res = await fetch('/api/v1/billing/invoices', { method: 'DELETE' });
  if (!res.ok) throw new Error('failed');
}
