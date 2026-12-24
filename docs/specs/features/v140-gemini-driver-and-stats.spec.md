<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Feature Spec: v1.4.0 — Native `gemini` Benchmark Driver, PCG32/McNemar/Holm-Bonferroni & Inspect JSONL Exporter

- **Spec-ID:** SPEC-LAB-V140-GEMINI-STATS
- **Status:** APPROVED
- **Origin:** FORWARD
- **Scope:** `benchmarks/agentic/isolation.mjs`, `benchmarks/agentic/compare.mjs`, `benchmarks/agentic/run.mjs`, `tests/unit/test_harness_node.test.mjs`, `ROADMAP.md`, `ROADMAP.es.md`, `CHANGELOG.md`, `CHANGELOG.es.md`
- **Updated:** 2026-12-24

---

## 1. Requirements (EARS)

- **REQ-001** `[MUST]` (`Event-driven` + `Unwanted`): WHEN `benchmarks/agentic/run.mjs --runner gemini` is invoked, THE SYSTEM SHALL isolate `cellHome/.gemini/settings.json` strictly inside non-baseline arms (`mcpServers["qa-11x"]`), verify distinct 64-hex `arm_fingerprints`, invoke the headless `gemini` CLI under POSIX process-group timeout, and parse deterministic JSON telemetry (`extractGeminiTelemetry`); IF the baseline arm contains `.gemini/settings.json` or `upstreamDir` lacks `mcp-server/dist/index.js` THEN pre-flight SHALL fail closed.
- **REQ-002** `[MUST]` (`Optional` + `Unwanted`): WHERE opt-in flags `--bootstrap-resamples <N>` (supporting `10000`), `--prng pcg32|lcg`, and `--stats-extended` are passed to `compare.mjs`/`run.mjs`, THE SYSTEM SHALL compute deterministic 95% paired bootstrap CIs with 64-bit `BigInt` PCG32, exact two-sided McNemar tests, and Holm-Bonferroni step-down adjustments across primary metrics while keeping default `1000`/LCG behavior intact; IF `--bootstrap-resamples` is outside `[100, 50000]` or `--prng` is invalid THEN CLI parsing SHALL fail with exit code `2`.
- **REQ-003** `[MUST]` (`Optional` + `Unwanted`): WHERE `--export-inspect-jsonl <path>` is passed to `compare.mjs`/`run.mjs`, THE SYSTEM SHALL export UK AISI Inspect AI/Eval compatible JSONL lines with `SEC-06` secret redaction and `SEC-PATH-01` traversal/symlink rejection; IF the target escapes or traverses a symlink THEN export SHALL fail closed without writing.
- **REQ-004** `[MUST]` (`Ubiquitous` + `Unwanted`): All default verification gates (`--selftest`, `verify-all`, `ecosystem`) SHALL execute `100%` offline at `$0` API spend; IF any offline self-test makes a network call or mutates `:ro` repositories THEN verification SHALL fail closed.

---

## 2. Out of Scope (Anti-YAGNI)

- Executing paid live LLM A/B benchmark campaigns (strictly opt-in operator workflow).

---

## 3. Conformance Matrix

| REQ-ID | Priority | Status | Implementation | Verification Test | Notes |
| :--- | :---: | :---: | :--- | :--- | :--- |
| REQ-001 | MUST | PASS | `benchmarks/agentic/isolation.mjs:L166`, `benchmarks/agentic/run.mjs:L726` | `tests/unit/test_harness_node.test.mjs:L140` | Native `gemini` driver, isolated `.gemini/settings.json`, anti-placebo baseline leak fail-closed |
| REQ-002 | MUST | PASS | `benchmarks/agentic/compare.mjs:L48`, `benchmarks/agentic/compare.mjs:L278` | `tests/unit/test_harness_node.test.mjs:L140` | Deterministic PCG32 (`B=10000`), exact McNemar, Holm-Bonferroni, exit code `2` bounds validation |
| REQ-003 | MUST | PASS | `benchmarks/agentic/compare.mjs:L163` | `tests/unit/test_harness_node.test.mjs:L140` | Inspect AI JSONL exporter with `SEC-06` redaction and `SEC-PATH-01` containment |
| REQ-004 | MUST | PASS | `benchmarks/agentic/run.mjs:L611`, `benchmarks/agentic/compare.mjs:L440` | `tests/unit/test_harness_node.test.mjs:L140` | `$0` offline `--selftest` and Node unit tests |
