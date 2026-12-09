import { describe, expect, it } from 'vitest';
import { handleStripeWebhook } from '../src/webhooks/stripe';

describe('stripe webhook', () => {
  it('requires idempotency key', () => {
    expect(() =>
      handleStripeWebhook(
        { webhooks: { constructEvent: () => ({}) } },
        '{}',
        {},
        'sec'
      )
    ).toThrow();
  });
});
