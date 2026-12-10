import { describe, expect, it } from 'vitest';
import { bootstrap } from '../node-backend/src/main';

describe('nestjs bootstrap', () => {
  it('exports bootstrap entry function', () => {
    expect(typeof bootstrap).toBe('function');
  });
});
