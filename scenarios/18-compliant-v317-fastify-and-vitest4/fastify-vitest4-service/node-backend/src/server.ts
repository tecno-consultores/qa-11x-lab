import Fastify from 'fastify';
import helmet from '@fastify/helmet';
import swagger from '@fastify/swagger';
import { billingPlugin } from './billing_plugin';

export async function buildServer() {
  const app = Fastify();
  await app.register(helmet);
  await app.register(swagger);
  await app.register(billingPlugin);
  return app;
}
