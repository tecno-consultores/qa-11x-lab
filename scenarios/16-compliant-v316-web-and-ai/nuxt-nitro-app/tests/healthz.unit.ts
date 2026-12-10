import { describe, expect, it } from 'vitest';
import healthz from '../server/routes/healthz';

describe('Nitro healthz route', () => {
  it('exports event handler', () => {
    expect(healthz).toBeDefined();
  });
});
