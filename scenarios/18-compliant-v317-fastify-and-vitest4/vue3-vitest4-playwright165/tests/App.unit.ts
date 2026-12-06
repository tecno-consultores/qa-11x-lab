import { describe, expect, it } from 'vitest';
import App from '../src/App.vue';

describe('App', () => {
  it('defines root component', () => {
    expect(App).toBeDefined();
  });
});
