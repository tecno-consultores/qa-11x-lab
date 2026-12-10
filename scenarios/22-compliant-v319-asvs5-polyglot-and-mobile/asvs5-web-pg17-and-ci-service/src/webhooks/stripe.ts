import { createHmac, timingSafeEqual } from 'node:crypto';

export function verifyStripeHmac(rawBody: string, signatureHex: string, secret: string): boolean {
  const expected = createHmac('sha256', secret).update(rawBody).digest();
  const provided = Buffer.from(signatureHex, 'hex');
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}

export function handleStripeWebhook(
  stripe: { webhooks: { constructEvent: (body: string, sig: string, secret: string) => unknown } },
  rawBody: string,
  headers: Record<string, string>,
  secret: string
) {
  const idemp = headers['idempotency-key'];
  if (!idemp) throw new Error('missing Idempotency-Key');
  const sig = headers['stripe-signature'] ?? '';
  if (!sig) throw new Error('missing stripe-signature');
  return stripe.webhooks.constructEvent(rawBody, sig, secret);
}
