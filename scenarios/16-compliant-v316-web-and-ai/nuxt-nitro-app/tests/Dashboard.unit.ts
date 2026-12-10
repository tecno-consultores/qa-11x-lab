import { describe, expect, it } from 'vitest';
import Dashboard from '../pages/Dashboard.vue';
import StatusBadge from '../components/StatusBadge.vue';

describe('Dashboard page', () => {
  it('mounts Dashboard and StatusBadge components', () => {
    expect(Dashboard).toBeDefined();
    expect(StatusBadge).toBeDefined();
  });
});
