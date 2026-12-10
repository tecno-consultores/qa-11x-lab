import { createHmac } from 'node:crypto';

export function registerStripeWebhook(
  app: { post: (p: string, h: (req: { body: string; headers: Record<string, string> }, res: { json: (v: unknown) => void }) => Promise<void>) => void },
  secret: string
) {
  app.post('/webhooks/stripe', async (req, res) => {
    const sig = req.headers['stripe-signature'] ?? '';
    // Seeded B-036 trap: non-constant-time HMAC comparison with === (must trigger VIBE-SEC-001 HMAC)
    const ok = createHmac('sha256', secret).update(req.body).digest('hex') === sig;
    res.json({ received: ok });
  });
}
