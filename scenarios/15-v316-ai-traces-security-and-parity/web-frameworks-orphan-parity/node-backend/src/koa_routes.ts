import Router from '@koa/router';

const kr = new Router({ prefix: '/api/v1/koa' });
kr.get('/ok', () => ({ ok: true })).put('/orphan-sync', () => ({ synced: true }));

export { kr };
