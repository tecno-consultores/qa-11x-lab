export function handleStripeWebhook(
  stripe: { webhooks: { constructEvent: (body: string, sig: string, secret: string) => unknown } },
  rawBody: string,
  headers: Record<string, string>,
  secret: string
) {
  const idemp = headers['idempotency-key'];
  if (!idemp) throw new Error('missing Idempotency-Key');
  return stripe.webhooks.constructEvent(rawBody, headers['stripe-signature'] ?? '', secret);
}
