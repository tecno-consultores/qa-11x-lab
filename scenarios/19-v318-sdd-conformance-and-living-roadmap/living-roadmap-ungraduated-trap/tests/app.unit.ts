import { describe, expect, it } from 'vitest';
import { formatHealth } from '../src/app.js';

describe('app health', () => {
  it('returns ok', () => {
    expect(formatHealth()).toBe('ok');
  });
});
