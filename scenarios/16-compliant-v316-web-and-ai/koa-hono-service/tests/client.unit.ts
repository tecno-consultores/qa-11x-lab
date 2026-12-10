import { describe, expect, it } from 'vitest';
import { fetchAll } from '../frontend/src/client';

describe('koa-hono client', () => {
  it('exposes fetchAll API consumer function', () => {
    expect(typeof fetchAll).toBe('function');
  });
});
