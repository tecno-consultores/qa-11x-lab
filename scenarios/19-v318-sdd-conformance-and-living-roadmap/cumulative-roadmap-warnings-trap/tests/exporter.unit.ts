import { describe, expect, it } from 'vitest';
import { exportCsvRow } from '../src/reports/exporter.js';

describe('csv exporter', () => {
  it('sanitizes commas in cells', () => {
    expect(exportCsvRow(['a,b', 'c'])).toBe('a;b,c');
  });
});
