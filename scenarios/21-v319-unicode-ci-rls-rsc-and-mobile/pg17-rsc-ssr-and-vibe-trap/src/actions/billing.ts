'use server';

export async function deleteInvoice(invoiceId: string) {
  return { deleted: invoiceId };
}
