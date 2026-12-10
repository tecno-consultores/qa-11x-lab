import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

export const autoPrefix = '/api/v1/billing';

const ChargeSchema = z.object({ amount: z.number().positive() });

export async function billingPlugin(fastify: FastifyInstance): Promise<void> {
  fastify.get('/invoices', async () => ({ items: [] }));

  fastify.get('/charges', async () => ({ items: [] }));

  fastify.route({
    method: 'POST',
    url: '/charges',
    preHandler: [async () => undefined],
    handler: async (req) => {
      const idempotencyKey = req.headers['idempotency-key'];
      if (typeof idempotencyKey !== 'string' || idempotencyKey.trim().length === 0) {
        throw new Error('Missing Idempotency-Key');
      }
      const parsed = ChargeSchema.parse(req.body);
      return { ok: true, amount: parsed.amount, idempotencyKey };
    },
  });
}
