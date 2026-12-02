export async function loadInvoices(): Promise<unknown> {
  const res = await fetch('/api/v1/invoices');
  return res.json();
}
