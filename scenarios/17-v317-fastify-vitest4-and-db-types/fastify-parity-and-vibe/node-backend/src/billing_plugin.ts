import type { FastifyInstance } from 'fastify';

export const autoPrefix = '/api/v1/billing';

export async function billingPlugin(fastify: FastifyInstance): Promise<void> {
  fastify.get('/invoices', async () => ({ items: [] }));

  fastify.post('/orphan-refund', async (req) => ({ accepted: req.body }));

  fastify.route({
    method: ['POST', 'PUT'],
    url: '/charges',
    handler: async (req) => ({ updated: req.body }),
  });
}
