export interface WebhookBadgeProps {
  readonly status: 'active' | 'paused';
}

export function renderWebhookBadgeLabel(props: WebhookBadgeProps): string {
  return props.status === 'active' ? 'Webhook Active' : 'Webhook Paused';
}
