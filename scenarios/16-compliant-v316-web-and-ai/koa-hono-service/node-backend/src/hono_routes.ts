import { OpenAPIHono, createRoute } from '@hono/zod-openapi';

export const honoApp = new OpenAPIHono();
const base = honoApp.basePath('/api/v1/hono');
const catalogRoute = createRoute({ method: 'get', path: '/catalog' });
base.openapi(catalogRoute, (c) => c.json([]));
base.openapi(createRoute({ method: 'post', path: '/buy' }), (c) => c.json({ ok: true }));
