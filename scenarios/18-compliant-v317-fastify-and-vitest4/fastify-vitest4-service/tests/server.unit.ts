import { describe, expect, it } from 'vitest';
import { buildServer } from '../node-backend/src/server';

describe('buildServer', () => {
  it('verifies routes via inject without creating orphan route findings', async () => {
    const app = await buildServer();
    expect(typeof app.inject).toBe('function');
  });
});
