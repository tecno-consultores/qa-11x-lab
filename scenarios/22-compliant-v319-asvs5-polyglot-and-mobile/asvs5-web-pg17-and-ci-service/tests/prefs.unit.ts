import { describe, expect, it } from 'vitest';
import { saveUiTheme } from '../src/prefs';

describe('prefs', () => {
  it('stores ui theme', async () => {
    let val = '';
    await saveUiTheme({ setItem: async (_k, v) => { val = v; } }, 'light');
    expect(val).toBe('light');
  });
});
