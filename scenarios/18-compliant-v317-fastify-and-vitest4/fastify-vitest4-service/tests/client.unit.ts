import { describe, expect, it } from 'vitest';
import { fetchBilling } from '../frontend/src/client';

describe('fetchBilling', () => {
  it('exports client helper', () => {
    expect(typeof fetchBilling).toBe('function');
  });
});
