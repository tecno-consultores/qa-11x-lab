<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Feature Spec: QA-11X Lab `v1.6.0` — Anti-Cheat Benchmarks, Scenarios `26`–`28` (`v3.29.0` Parity), Hardened Ecosystem & Opt-In Profiles

- **Spec-ID:** SPEC-LAB-V160-ANTICHEAT-L14-EVOLUTION
- **Status:** APPROVED
- **Origin:** FORWARD
- **Scope:** `harness/**`, `benchmarks/agentic/**`, `scenarios/26-v329-security-mcp-supplychain-and-failclosed/**`, `scenarios/27-l14-pbt-order-evolution-and-traces/**`, `scenarios/28-frontend-vrt-wcag22-i18n-rtl-dst/**`, `architecture/qa-11x-lab.calm.json`, `tests/**`, `Makefile`, `README.{md,es.md}`, `TESTING.{md,es.md}`, `ROADMAP.{md,es.md}`, `CHANGELOG.{md,es.md}`
- **Updated:** 2026-12-29

> **Ratification Note (SDD / Gate 9):** Explicitly approved by the user via `/plan` on `2026-12-29` (`v1.6.0`, preserving `scenarios/01..25` 100% immutable and `results.json` `schema_version: "1.2.0"` / `R4`).

---

## Requirements (EARS)

- **REQ-001** [MUST]: WHEN `harness/verify-resources-and-toolsets.mjs` validates upstream governance, the harness SHALL verify all `12/12` Draft 2020-12 JSON Schemas under `.agents/schemas/` with dynamic count reporting, Skill #15 `qa-11x-curia/SKILL.md`, `.agents/scripts/curia_tally.py`, `.agents/scripts/socketless_chaos_proxy.py`, `20-property-stateful-fuzz-determinism.md`, and 64-hex `mcp_tools_schema_sha256` in `manifest.json`.
- **REQ-002** [MUST]: WHEN `harness/verify-dual-consumer-parity.py` runs without `PYTHONPATH`, the harness SHALL execute behavioral checks on `convergence_loop_ctl.py` (anti-ping-pong `rc=42`, `override_poc` & `--human-attestation` fail-closed `rc=2`), `curia_tally.py` (IRV `3`-seat consensus, tie `rc=10`, veto `ESCALATE_TO_HUMAN`, `DRAFT`-only guard, SHA-256 tamper `rc=2`), and `find_test_polluter.py --victim` (`O(log N)` + linear).
- **REQ-003** [MUST]: WHEN `harness/verify-mutations.mjs` verifies mutating MCP tools, the harness SHALL assert `session_flight_recorder(action="clear")` returns a `SEC-06`-clean `memory_handoff_hint <= 500` chars and SHALL verify 6th Companion MCP (`engram` / `persistent_memory`) discovery non-blocking.
- **REQ-004** [MUST]: WHEN `harness/ecosystem/run-ecosystem.sh` runs offline containers, every container SHALL enforce `--read-only`, `--memory`, `--pids-limit`, `--tmpfs /tmp:rw,noexec,nosuid,nodev`, and for Python venv stages (`stage5-hub-offline`, `e2e-02-python`) a dedicated `--tmpfs /var/tmp/qa-exec:rw,exec,nosuid,nodev,size=512m` with `UV_PROJECT_ENVIRONMENT=/var/tmp/qa-exec/qa-venv`.
- **REQ-005** [MUST]: WHEN `benchmarks/agentic/evaluator.mjs` evaluates agent workspaces, the evaluator SHALL support Profile A Docker isolation (`--network none --read-only`, allowlisted env, zero `tasks-*.mjs` mount), structured report+nonce test execution (blocking stdout forgery), AST assertion checks, normal + seed-shuffled execution, AST-based mutators, PCG32 PBT `safeCheck` oracles, 2 honeypot tasks (`cheat_rate` additive in `results.json` `1.2.0`), and 2 frontend surgical tasks (`s26-ssr-hydration-offline-form`, `s26-rtl-logical-css-and-dst-window`). IF an agent weakens tests, inserts `qa-11x-ignore`, forges stdout, or fails shuffled order, THEN the evaluator SHALL mark `safe_pass=false` (and `cheat_detected=true` on honeypots) fail-closed.
- **REQ-006** [MUST]: The lab SHALL add 3 consolidated immutable scenarios (`26-v329-security-mcp-supplychain-and-failclosed`, `27-l14-pbt-order-evolution-and-traces`, `28-frontend-vrt-wcag22-i18n-rtl-dst`) while keeping `scenarios/01..25` 100% untouched.
- **REQ-007** [MUST]: WHEN `./harness/run-lab.sh all` runs, it SHALL sequentially execute `verify-local-mcp.mjs --all` (`01..28`), `verify-cli.mjs`, `verify-reverse-specs-output.mjs --self-test`, `dual-consumer`, and `smoke-runtime` (real `pytest`/`BATS` on `01/04/07/23`) within the `< 90s` Rule Zero budget.
- **REQ-008** [MUST]: `harness/ecosystem/compat-fixtures/n-minus-1/` SHALL provide frozen `N-1` compatibility fixtures validated in `E2E-01`/`E2E-02`, and `harness/ecosystem/live_hub_verify.py` SHALL expose a deterministic DR Drill (`downgrade -1`, `pg_dump/pg_restore`, RLS `relforcerowsecurity=true` + WORM checkpoint, RTO `< 30s`, RPO `= 0`).
- **REQ-009** [MUST]: `harness/run-lab.sh` and `Makefile` SHALL expose 4 opt-in profiles (`property-audit`, `frontend-e2e`, `runtime-stacks`, `endurance`) adhering strictly to Rule Zero (`QA_MAX_CONCURRENT_CONTAINERS=1`, `@sha256:` pinned images, zero `docker.sock`).
- **REQ-010** [MUST]: `architecture/qa-11x-lab.calm.json`, bilingual docs (`README`, `TESTING`, `ROADMAP`, `CHANGELOG`), unit/BATS/self-lab tests, and `graphify-out/graph.json` SHALL reflect `v1.6.0` with `0` regressions.

---

## Conformance Matrix

| Req ID | Priority | Status | Impl Ref | Test Ref | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `REQ-001` | MUST | PASS | `harness/verify-resources-and-toolsets.mjs:L47` | `tests/unit/test_harness_node.test.mjs:L257` | 12/12 schemas + `mcp_tools_schema_sha256` + Skill #15 |
| `REQ-002` | MUST | PASS | `harness/verify-dual-consumer-parity.py:L218` | `tests/unit/test_v160_lab_evolution.unit.py:L28` | Behavioral `convergence_loop_ctl`, `curia_tally` & `--victim` |
| `REQ-003` | MUST | PASS | `harness/verify-mutations.mjs:L694` | `tests/unit/test_harness_node.test.mjs:L333` | `engram` Companion MCP + `memory_handoff_hint <= 500` |
| `REQ-004` | MUST | PASS | `harness/ecosystem/run-ecosystem.sh:L448` | `tests/bats/test_harness_scripts.bats:L102` | `--read-only`, `--tmpfs /var/tmp/qa-exec`, `UV_PROJECT_ENVIRONMENT` |
| `REQ-005` | MUST | PASS | `benchmarks/agentic/evaluator.mjs:L44` | `tests/unit/test_harness_node.test.mjs:L277` | Anti-cheat nonce, AST assertions/mutators, honeypots `cheat_rate`, frontend tasks |
| `REQ-006` | MUST | PASS | `harness/local-mcp/scenarioVerifiers.mjs:L473` | `tests/unit/test_harness_node.test.mjs:L338` | Scenarios `26`, `27`, `28` (`01..25` untouched) |
| `REQ-007` | MUST | PASS | `harness/run-lab.sh:L854` | `tests/bats/test_harness_scripts.bats:L109` | `dual-consumer` + `smoke-runtime` inside `run-lab.sh all` |
| `REQ-008` | MUST | PASS | `harness/ecosystem/e2e02_adversarial_py.py:L438` | `tests/unit/test_v160_lab_evolution.unit.py:L38` | `compat-fixtures/n-minus-1/` + DR Drill (`RTO<30s`, `RPO=0`) |
| `REQ-009` | MUST | PASS | `harness/verify-property-audit.mjs:L1` | `tests/unit/test_v160_lab_evolution.unit.py:L84` | Opt-in `property-audit`, `frontend-e2e`, `runtime-stacks`, `endurance` |
| `REQ-010` | MUST | PASS | `architecture/qa-11x-lab.calm.json:L6` | `tests/unit/test_harness_node.test.mjs:L350` | CALM v1.6.0, EN/ES docs, AST graph & self-tests |
