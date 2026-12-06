import { describe, expect, it } from 'vitest';
import { addTax } from '../src/math';

describe('addTax', () => {
  it('computes rounded total with tax', () => {
    expect(addTax(100, 0.16)).toBe(116);
  });
});
