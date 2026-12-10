import { describe, expect, it } from 'vitest';
import updateTask from '../server/api/tasks/[id].post';

describe('Nitro POST /api/tasks/:id', () => {
  it('exports task mutation handler', () => {
    expect(updateTask).toBeDefined();
  });
});
