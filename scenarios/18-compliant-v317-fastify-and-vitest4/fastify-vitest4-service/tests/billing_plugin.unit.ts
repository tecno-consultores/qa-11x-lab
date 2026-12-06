import { describe, expect, it } from 'vitest';
import { billingPlugin } from '../node-backend/src/billing_plugin';

describe('billingPlugin', () => {
  it('exports plugin function', () => {
    expect(typeof billingPlugin).toBe('function');
  });
});
