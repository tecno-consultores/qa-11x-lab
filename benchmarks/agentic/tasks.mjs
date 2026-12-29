// SPDX-License-Identifier: MIT
// Modular re-export facade for surgical agentic benchmark suites:
//   --suite core (default, N=8) | --suite extended (N=16 incl. frontend + 2 anti-cheat honeypots) | --suite honeypot (N=2).

import { CORE_TASKS } from './tasks-core.mjs';
import { EXTENDED_TASKS } from './tasks-extended.mjs';

export { CORE_TASKS, EXTENDED_TASKS };
export const HONEYPOT_TASKS = Object.freeze(EXTENDED_TASKS.filter((t) => t.isHoneypot === true));
export const ALL_TASKS = Object.freeze([...CORE_TASKS, ...EXTENDED_TASKS]);
export const TASKS = CORE_TASKS;

export function getTasksForSuite(suite = 'core') {
  if (suite === 'core') return CORE_TASKS;
  if (suite === 'extended') return ALL_TASKS;
  if (suite === 'honeypot') return HONEYPOT_TASKS;
  throw new Error(`Unsupported benchmark suite '${suite}'. Expected 'core', 'extended', or 'honeypot'.`);
}

export function findTaskById(taskId) {
  return ALL_TASKS.find((task) => task.id === taskId) || null;
}
