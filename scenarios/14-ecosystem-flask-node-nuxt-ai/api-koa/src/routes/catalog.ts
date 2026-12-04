import Router from '@koa/router';
import { koaSwagger } from 'koa2-swagger-ui';

export const swaggerMiddleware = koaSwagger({ routePrefix: '/docs' });

const router = new Router({ prefix: '/api/v1/koa' });
router.get('/items', () => []).post('/items', () => ({ created: true }));

const legacyRouter = new Router();
legacyRouter.prefix('/api/v1/koa-legacy');
legacyRouter.delete('/purge', () => ({ purged: true }));

export { router, legacyRouter };
