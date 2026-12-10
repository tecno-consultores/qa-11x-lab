import { describe, expect, it } from 'vitest';
import { honoApp } from '../node-backend/src/hono_routes';

describe('hono routes', () => {
  it('mounts honoApp instance with fetch handler', () => {
    expect(honoApp).toBeDefined();
  });
});
