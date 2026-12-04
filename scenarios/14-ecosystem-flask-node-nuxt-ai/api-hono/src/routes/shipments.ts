import { OpenAPIHono, createRoute } from '@hono/zod-openapi';

const app = new OpenAPIHono();
const router = app.basePath('/api/v1/hono');

const listShipments = createRoute({ method: 'get', path: '/shipments' });
router.openapi(listShipments, (c) => c.json([]));
router.openapi(createRoute({ method: 'post', path: '/shipments' }), (c) => c.json({ ok: true }));
router.get('/legacy-dispatch', (c) => c.json({ ok: true }));

export default app;
