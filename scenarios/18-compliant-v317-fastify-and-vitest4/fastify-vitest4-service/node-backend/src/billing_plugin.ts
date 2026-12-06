import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

export const autoPrefix = '/api/v1/billing';

const ChargeSchema = z.object({ amount: z.number().positive() });

export async function billingPlugin(fastify: FastifyInstance): Promise<void> {
  fastify.get('/invoices', async () => ({ items: [] }));

  fastify.route({
    method: ['GET', 'POST'],
    url: '/charges',
    preHandler: [async () => undefined],
    handler: async (req) => {
      const parsed = ChargeSchema.parse(req.body);
      return { ok: true, amount: parsed.amount };
    },
  });
}
