import { describe, expect, it } from 'vitest';
import { renderWebhookBadgeLabel } from '../src/components/WebhookBadge';

describe('WebhookBadge', () => {
  it('renders active and paused labels', () => {
    expect(renderWebhookBadgeLabel({ status: 'active' })).toBe('Webhook Active');
    expect(renderWebhookBadgeLabel({ status: 'paused' })).toBe('Webhook Paused');
  });
});
