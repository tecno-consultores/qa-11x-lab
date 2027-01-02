# AGENTS.md — QA 11X Ground-Truth Testbed (`qa-11x-lab`)

## 1. Repository Purpose
`qa-11x-lab` is a local multi-stack, polyrepo Ground-Truth Testbed validating the local development build of `@sinfallas/mcp-qa-11x` (`QA11X_UPSTREAM_DIR`, default `../qa-testing-blueprints`) across the `14`-layer Quality Pyramid (incl. Layer 14 PBT/MBT/Stateful/Fuzz & Meta-Gates `MG-05`/`MG-06`), all `18/18` hydratable stacks (incl. `c-cpp` & `linux-kernel`), Zero-New-Image web/AI/JVM parity frameworks, `20/20` MCP tools, `13/13` MCP resources (`?lang=es|en`), `--toolset=core|auto|full`, `14/14` CLI subcommands (incl. `diagnose-session`), `15/15` modular skills (`22` architect refs), `12/12` Draft 2020-12 schemas + `mcp_tools_schema_sha256`, Milestone 42 plugins & `SessionStart` hook, all `52` static security/governance/SDD rules (`SEC-C-01..02`, `SEC-KRN-01..02`), and `17/17` certified `sinfallas/*` + Playwright Docker images against real source code, Gold-Standard positive benchmarks, and intentionally seeded defects.

## 2. Strict Operating Rules for AI Agents
1. **Never mutate `scenarios/` during experiments:**
   - All `scenarios/` directories contain intentionally seeded Ground-Truth defects EXCEPT positive Gold-Standard benchmarks (`*-compliant-*`), which assert zero false positives across security, architecture, pyramid L1–L3, and `certify_11x_gate`.
   - Do NOT alter scenario code or defects unless explicitly updating a scenario specification together with its `expected-findings.json`.
   - Always spawn disposable copies in `/tmp/qa-11x-sandbox/` via `./harness/run-lab.sh sandbox` (or `make sandbox`) before running mutating workflows.
2. **Rule Zero (Ephemeral Non-Root Docker Only):**
   - Never install dependencies or run test/grader harnesses directly on the host OS.
   - Invoke `./harness/run-lab.sh <command>` (or `Makefile` targets delegating 1:1 to it) inside non-root ephemeral Docker (`--rm --restart=no --network none --cap-drop=ALL --security-opt=no-new-privileges:true -u $(id -u):$(id -g) -e HOME=/tmp`).
   - Serialize containers 1 at a time (`QA_MAX_CONCURRENT_CONTAINERS=1`).
3. **Local Upstream MCP Build Only:**
   - All harness checks connect over `stdio` or CLI to `${QA11X_UPSTREAM_DIR}/mcp-server/dist/index.js`; never invoke `npx @sinfallas/mcp-qa-11x@latest`.
4. **Synthetic Secrets Only:**
   - Seeded secrets under `scenarios/` MUST use clearly synthetic markers (`FAKE_TEST_ONLY_...`), never real credentials.
5. **Git Gate (`QA-GIT-GATE-01`):**
   - Run `./harness/run-lab.sh clean` before committing so zero transient artifacts remain.
   - Local `git commit` only; **NEVER run `git push` automatically**.

## 3. Verification Harnesses & Commands
- `harness/run-lab.sh`: Host-independent Rule Zero Docker wrapper exposing:
  - `sandbox` — spawn isolated disposable copies with per-subproject `.git` repos.
  - `local` / `scenario <name>` — read-only MCP verification across all scenarios (`01`..`28`) with Zero-Footprint check and governance preflight.
  - `ecosystem [--with-live-hub]` — 9-stage offline cross-repo E2E-01 + `N-1 -> N` compat + adversarial E2E-02 (and opt-in live `qa-11x-hub` Compose + WORM DR drill).
  - `graphs` — live Graphify AST builds (`:ro`) and circular-dependency verification.
  - `mutations` / `mutations-only` — mutating/governance MCP suites (`20/20` tool coverage, `engram` companion, `memory_handoff_hint <= 500`, brownfield surgical merge, 3-level clean, `RED -> GREEN`, SDD/Living Roadmap).
  - `resources` — `13/13` MCP resources (`?lang=es|en`), `18/18` stacks (`c-cpp`, `linux-kernel`), `12/12` schemas, `mcp_tools_schema_sha256`, `--toolset=core|auto|full`, `promptGuard`, and M42 multi-marketplace plugins + `SessionStart` hook.
  - `cli` — end-to-end `@sinfallas/mcp-qa-11x` CLI suite (`17/17` checks -> `14/14` subcommands incl. `diagnose-session`).
  - `images [--strict-present]` — opt-in offline non-root contracts for `17/17` `sinfallas/*` images (incl. `base-c-cpp:15` & `base-linux-kernel:15`) + Playwright (`allowRootImageDefault`).
  - `reverse-specs-selftest` — deterministic `10/10` negative-mutant self-test for `verify-reverse-specs-output.mjs`.
  - `grade-reverse-specs --scenario <name> --analysis-dir <dir> [--sandbox-dir <dir>]` — grade `qa-11x-reverse-specs` deliverables inside ephemeral Docker.
  - `dual-consumer` — Python dual-consumer smoke (`verify-dual-consumer-parity.py`, no `PYTHONPATH`, incl. `convergence_loop_ctl.py`, `curia_tally.py`, `find_test_polluter.py --victim`) in `sinfallas/base-python-uv:3.15`.
  - `smoke-runtime` — real `pytest`/`BATS` execution on runtime scenarios (`01/04/07/23/27`) in pinned offline `--read-only` Docker.
  - `benchmark-selftest` — offline anti-cheat `$0` self-test of opt-in A/B agentic benchmarks (`benchmarks/agentic/`, `16/16` surgical tasks incl. `2` frontend + `2` honeypots, Profile A Docker, `cheat_rate`, `results.json` `1.2.0`).
  - `property-audit` / `frontend-e2e` / `runtime-stacks` / `endurance` — opt-in Rule Zero profiles: TS↔Py differential PBT, real Chromium 159 via native CDP (`WebSocket` + `fetch`, zero npm deps inside pinned `mcr.microsoft.com/playwright:v1.65.2-noble`, `< 25s` WCAG 2.2/Reflow 320px/VRT/`qps-ploc`/RTL/DST/offline), multi-stack runtime smoke, and `socketless_chaos_proxy.py` 40-frame soak (RSS/FD).
  - `all` — full serialized offline suite (`verify-local-mcp.mjs --all`, `verify-cli.mjs`, `verify-reverse-specs-output.mjs --self-test`, `dual-consumer`, `smoke-runtime`).
  - `clean` — safely purge `/tmp/qa-11x-sandbox/`.

---

<!-- QA_11X_MCP_CONNECTOR_START -->
## 🤖 QA 11X Thin-Repo Connector (`@sinfallas/mcp-qa-11x`)

Project `qa-11x-lab` enforces **Standard QA-11X** (stacks: `node-backend, bash-scripts`). Do NOT duplicate global skills/rules locally in `.agents/`.

- **Language Policy:** Interact, explain reasoning, and write commits/docs strictly in **Spanish** (keep AGENTS.md & .agents/** concise English).
- **Tier & Routing (`qa-11x-architect` + MCP `qa-11x`):** Announce `[QA-11X | Tier: <tier> | Path: <DOCS_ONLY|MICRO_CHANGE|FULL_11X>]` (`.qa-11x.json` v3; default `standard`; ask once if `!tierConfirmedByUser`/missing gov docs; `/plan` reads `<=80L`; sync `CHANGELOG`/`TESTING`/`ROADMAP` pre-commit). Paths: `DOCS_ONLY` (`0` Docker), `MICRO_CHANGE` (`<=3` files), `FULL_11X` (`/plan` + `session_flight_recorder`).
- **Gates:** (1) **Rule Zero** — tests/linters/migrations in non-root ephemeral Docker (`run_ephemeral_qa`/`make`, serialized 1 container at a time; zero parallel subagent `docker run`; `--rm --restart=no --network none` offline); (2) **AST-First & Objective Critique** — `inspect_ast_blast_radius` before edits, skip praise, verify premises; (3) **`QA-TEST-SYNC-01`** — co-evolve unit (`>=95%`), BATS & Karate; (4) **`QA-GIT-GATE-01`** — `certify_11x_gate`, local `git commit` only (NEVER auto-`git push`).
<!-- QA_11X_MCP_CONNECTOR_END -->
