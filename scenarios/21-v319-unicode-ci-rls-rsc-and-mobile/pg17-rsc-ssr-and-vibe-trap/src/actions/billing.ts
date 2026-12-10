'use server';

import { cookies } from 'next/headers';

export async function deleteInvoice(invoiceId: string) {
  return { deleted: invoiceId };
}

export async function refundInvoice(raw: { invoiceId: string }) {
  // Seeded SEC-RSC-01 bypass trap: naked cookies() call without session verification or Zod schema
  const cookieStore = await cookies();
  return { refunded: raw.invoiceId, hasCookie: Boolean(cookieStore) };
}
