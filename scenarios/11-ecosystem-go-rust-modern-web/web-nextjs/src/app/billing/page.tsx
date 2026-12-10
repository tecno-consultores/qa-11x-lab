import { fetchInvoices } from '../../lib/billingClient';

export default async function BillingPage() {
  const invoices = await fetchInvoices();
  return (
    <main data-count={Array.isArray(invoices) ? invoices.length : 0}>
      <h1>Billing Console</h1>
    </main>
  );
}
