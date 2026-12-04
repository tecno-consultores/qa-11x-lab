import Router from '@koa/router';

export const koaRouter = new Router({ prefix: '/api/v1/koa' });
koaRouter.get('/items', () => []).post('/items', () => ({ ok: true }));
