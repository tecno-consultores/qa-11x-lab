import { OpenAPIHono, createRoute } from '@hono/zod-openapi';

const app = new OpenAPIHono();
const base = app.basePath('/api/v1/hono');
const okRoute = createRoute({ method: 'get', path: '/ok' });
base.openapi(okRoute, (c) => c.json({ ok: true }));
base.openapi(createRoute({ method: 'post', path: '/orphan-buy' }), (c) => c.json({ bought: true }));

export { app };
