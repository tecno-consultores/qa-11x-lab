import { describe, expect, it } from 'vitest';
import { koaRouter } from '../node-backend/src/koa_routes';

describe('koa routes', () => {
  it('defines koaRouter instance', () => {
    expect(koaRouter).toBeDefined();
  });
});
