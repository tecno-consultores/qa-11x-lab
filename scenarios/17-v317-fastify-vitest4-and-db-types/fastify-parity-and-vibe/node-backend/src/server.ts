import Fastify from 'fastify';
import helmet from '@fastify/helmet';
import { billingPlugin } from './billing_plugin';

export async function buildServer() {
  const app = Fastify();
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(billingPlugin);
  await app.register(
    async (scoped) => {
      scoped.get('/orphan-export', async () => ({ rows: [] }));
    },
    { prefix: '/api/v1/reports' }
  );
  return app;
}

export async function smokeInject() {
  const app = await buildServer();
  return app.inject({ method: 'GET', url: '/internal/inject-only' });
}
