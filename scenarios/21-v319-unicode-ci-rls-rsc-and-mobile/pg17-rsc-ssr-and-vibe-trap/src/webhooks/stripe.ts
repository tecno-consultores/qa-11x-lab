export function registerStripeWebhook(app: { post: (p: string, h: (req: unknown, res: { json: (v: unknown) => void }) => Promise<void>) => void }) {
  app.post('/webhooks/stripe', async (req, res) => {
    res.json({ received: Boolean(req) });
  });
}
