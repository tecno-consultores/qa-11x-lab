import { describe, expect, it } from 'vitest';
import listTasks from '../server/api/tasks/index.get';

describe('Nitro GET /api/tasks', () => {
  it('exports task listing handler', () => {
    expect(listTasks).toBeDefined();
  });
});
