// Generated Nuxt build artifact sentinel — MUST be ignored via CANONICAL_IGNORED_DIRS (.nuxt).
// If .nuxt exclusion ever regresses, SEC-03 (eval) and QA-SSR-HYDRATION-01 (module ref) will fire.
import { ref } from 'vue';

export const leaked = ref(0);

export function runGeneratedCode(userInput: string): unknown {
  return eval(userInput);
}
