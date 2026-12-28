<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Changelog

> 🌐 **Language:** **English (Canonical)** · [🇪🇸 Leer en Español](CHANGELOG.es.md)

All notable changes to **`qa-11x-lab`** are documented in this file (Keep a Changelog / SemVer format).

## [Unreleased]

## [1.5.1] - 2026-12-27

### Added
- **Skill #14 `qa-11x-convergence-loop` & Skill #15 `qa-11x-curia` Ground-Truth Assertions (`harness/verify-cli.mjs`, `harness/verify-resources-and-toolsets.mjs`):** Synchronized `install-skill` and global `uninstall` assertions to `15/15` modular skills verifying `qa-11x-convergence-loop/SKILL.md` (3 refs), `qa-11x-curia/SKILL.md` (2 refs), `.agents/scripts/convergence_loop_ctl.py`, `.agents/schemas/convergence-state.v1.schema.json`, and `.agents/schemas/curia-decision.v1.schema.json` in `manifest.json` while keeping `20/20` canonical MCP tools and `13/13` resources unchanged (`25/25` scenarios, `17/17` CLI checks, `10/10` reverse-specs mutants PASS).

## [1.5.0] - 2026-12-25

### Added
- **Level-1 Frameworks & First-Class Kotlin JVM Ground-Truth Benchmarks (`scenarios/24-v326-polyglot-frameworks-and-kotlin-parity/`, `scenarios/25-compliant-v326-polyglot-frameworks-and-kotlin/`):** Added negative (`24`) and Gold-Standard positive (`25`) benchmarks validating Astro, Remix/React Router v7, TanStack Start, Drizzle ORM/TypeORM, Litestar, Blazor/Razor (`bUnit`), Quarkus/JAX-RS, Micronaut, Ktor, and Kotlin JVM (`Detekt`, JetBrains Exposed, `SEC-03` SQL string-template injection) with zero new Docker images (`25` total scenarios, preserving `01..23` untouched).
- **IaC Stack #16 Ground-Truth Coverage (`iac/` — OpenTofu 1.13 & Terraform 1.17):** Added `img:base-opentofu` and `img:base-terraform` offline runtime contract probes to `harness/verify-docker-images.mjs`, expanded `harness/verify-resources-and-toolsets.mjs` and `harness/verify-mutations.mjs` to `16/16` stacks (including bilingual `blueprint://iac/readme`), added gold-standard positive benchmark `scenarios/13-compliant-polyglot-stacks/iac-module/`, and added HCL `SEC-03` negative trap `scenarios/12-polyglot-security-parity-and-debt/polyglot-sec-traps/iac/insecure.tf`.

### Fixed
- **Suppression Debt Fixture Parity & OpenGrep `42`-Rule Probe (`scenarios/09-ci-docker-boundaries-sarif/`, `scenarios/12-polyglot-security-parity-and-debt/`, `harness/verify-docker-images.mjs`):** Aligned `QA-IGNORE-EXPIRED` and `QA-IGNORE-NO-TRIGGER` fixtures in Scenarios `09` and `12` with `v3.24+` `QA-IGNORE-FORBIDDEN` enforcement (using non-forbidden `SEC-07` lines alongside forbidden `SEC-03` traps so all three debt rules are verified), and rotated `img:base-sast-opengrep` to live multi-arch digest `sha256:759284e4...` verifying `>= 42` rules including Terraform/OpenTofu HCL (`qa11x.terraform.security.unrestricted-ingress-cidr`).

## [1.4.0] - 2026-12-24

### Added
- **Native `gemini` Benchmark Driver, PCG32/McNemar/Holm-Bonferroni & Inspect JSONL Exporter (`SPEC-LAB-V140-GEMINI-STATS`, `benchmarks/agentic/{isolation,compare,run}.mjs`, `tests/unit/test_harness_node.test.mjs`):**
  - Added opt-in native `--runner gemini` driver with isolated `cellHome/.gemini/settings.json` strictly on non-baseline arms (fail-closed anti-placebo baseline leak guard) and deterministic `extractGeminiTelemetry` parsing.
  - Added opt-in `--bootstrap-resamples <N>` (`100..50000`, incl. `10000`), `--prng pcg32|lcg` (64-bit `BigInt` PCG32), `--stats-extended` (exact two-sided McNemar + Holm-Bonferroni adjustment), and `--export-inspect-jsonl <path>` (`SEC-PATH-01` & `SEC-06`) while keeping default `$0` offline gates (`1000`/LCG) unchanged.

## [1.3.3] - 2026-12-24

### Changed
- **Stage 2 Hub `1.2.2` Alignment & Governance Sync (`harness/ecosystem/stage2_fleet_sync.py`, `architecture/qa-11x-lab.calm.json`, `ROADMAP.{md,es.md}`, `CHANGELOG.{md,es.md}`):** Updated Stage 2 required `qa-11x-hub-{api,web}` tags to live Docker Hub `1.2.2`, synchronized `ROADMAP.{md,es.md}` (9-stage `E2E-01` incl. `ops-11x`, `44/44` MCP, `16/16` CLI), and backfilled Wave 5.5 Stage 9 notes under `[1.3.1]`.

### Fixed
- **CI Lint Compliance (`harness/*.sh`, `harness/ecosystem/*.py`, `harness/verify-dual-consumer-parity.py`):** Formatted `harness/{_sandbox-path-guard,clean-sandbox,spawn-sandbox}.sh` with `shfmt -i 2 -ci` and resolved 41 Ruff findings (`I001`, `RUF100`, `PLW1510`, `TRY004`, `ISC004`) across ecosystem harness scripts.

## [1.3.2] - 2026-12-22

### Hardening, Self-Test Suites & `QA-LAB-11X-STD` (2026-12-22 Audit Remediation)
- **Harness Isolation & Clock Determinism (`CON-01`, `CON-19`, `CON-22`):** Enforced allowlisted child env (`0o700` dirs, 8 MiB capture cap) in `benchmarks/agentic/isolation.mjs`, `assert_upstream_env_safe` + `.env` `/dev/null` mask + `--read-only`/limits + `root:*`/symlink-ancestor validation in `harness/run-lab.sh`, `--skip-optional-siblings` in `run-ecosystem.sh`, and deterministic `QA11X_REFERENCE_DATE=2026-12-15` clock pinning for Scenario 22.
- **Self-Testing, AST & `QA-LAB-11X-STD` (`CON-05`):** Added `docker-compose.qa.yml`, `lefthook.yml`, `.github/workflows/ci.yml`, `tests/bats/test_harness_scripts.bats`, `tests/unit/test_harness_node.test.mjs`, `tests/unit/test_ecosystem_stages.unit.py`, `.graphifyignore` + root AST graph (`graphify-out/graph.json`), `architecture/qa-11x-lab.calm.json` 9-stage parity, and 4-scenario self-lab (`tests/lab/run-lab.mjs --json`) preserving `scenarios/01..23`.
- **Ecosystem Alignment (`16220dc`):** Aligned Stage 2 Hub digest/tag checks to `1.2.1`, updated Stage 8 `qa-11x-website` `ADR-002` `10`-route verification log, and added canonical bilingual `docs-11x` links in `README.{md,es.md}`.

## [1.3.1] - 2026-12-18

### Added
- **Wave 5.5 Stabilization (`139075e`) — Stage 9 `ops-11x`, Modular `local-mcp` Split & Real Wave 4–5/Boundaries Parity:** Added Stage 9 (`harness/ecosystem/stage9_ops_deploy_gate.py`) validating `ops-11x` `deploy_gate.py` against `pr_verdict_attestation.json` and `fleet.lock.json --group ops-11x` in `E2E-01`/`E2E-02`, modularized `harness/verify-local-mcp.mjs` across `harness/local-mcp/{clientAndHelpers,ecosystemAssertions,governancePreflight,polyglotVerifiers,scenarioVerifiers}.mjs`, added Dual-Consumer Python↔TS `boundaries.json` parity (`harness/verify-dual-consumer-boundaries-ts.mjs`), and upgraded Wave 4–5 E2E checks to execute real offline tools.
- **Docker Quiet Execution & Pass-Quiet Runner Modes (`QA-AI-TOKEN-ECON-01`, `harness/run-lab.sh`):** Added global `-q/--quiet`, `--json`, `--tail <N>`, and `--log-dir <dir>` modes to `harness/run-lab.sh` (persisting full logs in mode-`0700` sandbox `.logs/` outside repo root to preserve Zero-Footprint, stripping CSI+OSC+control bytes, and enforcing exact UTF-8 byte caps `<= 2048 B` PASS / `<= 8192 B` FAIL) and injected `NO_COLOR=1` + `TERM=dumb` across all ephemeral Docker helpers.
- **Mandate #5 — Strict AI Token Economy Verification Gates (`QA-AI-TOKEN-ECON-01`, `harness/verify-resources-and-toolsets.mjs`, `harness/verify-cli.mjs`):**
  - Added `m5:ai-token-economy-budgets` (`44/44` MCP checks) validating live `mcp-qa-11x` `tools/list` (`full <= 22,528 B`, `core <= 14,336 B`, `0` tools `> 160c`, `0` params `> 80c`), `18-ai-token-economy.md`, and `llms.txt <= 4096 B` / `AGENTS.md <= 8192 B` budgets.
  - Added `cli:mandate5-ai-token-economy` (`16/16` CLI checks) validating minified ANSI-free `--json` stdout (`PASS <= 2 KB`, synthetic massive `FAIL <= 8 KB` with `truncated: true`, `remaining > 0`) on real compiled `qa-11x audit` and `sarif_baseline.py`.
- **Wave 5 (`Steps 17–20`) — Offline Image Contracts & Cross-Repo E2E Certification (`harness/verify-docker-images.mjs`, `harness/ecosystem/`):**
  - Extended `harness/verify-docker-images.mjs` to `15` image contracts: upgraded `img:base-python-uv` to verify offline `squawk`, `cosign`, and `zizmor` binaries (`tools=10`), and added `img:base-sast-opengrep` verifying non-root `sinfallas/base-sast-opengrep:2.2.0@sha256:25f086e7...`, `39` offline OWASP/ASVS rules under `/opt/opengrep-rules`, and `0` false positives on Gold-Standard `07-compliant-enterprise-11x`.
  - Extended 8-stage cross-repo `E2E-01` & `E2E-02` (`17s` offline, `9/9` Zero-Footprint): Stage 1 live offline `cosign` v3 detached `.cosign.bundle` signing (`I1`) + `Squawk` PG17 Gate 7 (`exit 20` N/A & `exit 1` with `I4` zero-snippet SARIF) + `.agents/.cache/mutation_summary.json` (`I8`); Stage 2 `36`-image `fleet.lock.json` (`sast-opengrep` + Hub); Stage 3 `ci-adapters` `mutation_msi_pct`/`mutation_mode` propagation; Stage 5 `qa-11x-hub v1.2.0` pure-Python `verify_cosign_bundle_offline` (`VERIFIED_COSIGN`) & mutation ingestion; Stage 6 `qa-11x-ui v1.1.0` live MCP stdio `mutationSummary` & `cosignSidecar`; E2E-02 adversarial Cosign tamper and `SEC-06` private-key rejection.
  - Rotated all `sinfallas/base-python-uv:3.15` digests across `Makefile`, `harness/run-lab.sh`, `harness/ecosystem/run-ecosystem.sh`, `scenarios/23-ecosystem-e2e-golden/docker-compose.qa.yml`, and `docs/specs/features/v020-rule-zero-and-results-v12.spec.md`.
- **Wave 4 (`Steps 14 & 15`) — Ground-Truth CLI Verification for M45 Brownfield SARIF Baseline & M46 Graphify AST Incremental Mutation (`harness/verify-cli.mjs`):**
  - Added `cli:m45-sarif-brownfield-baseline` validating valid legacy SARIF `2.1.0` `partialFingerprints` baselining (`PASSED`), fail-closed `QA-BASELINE-EXPIRED` expiry rejection, and fail-closed `QA-BASELINE-FORBIDDEN` rejection on `CRITICAL` / `SEC-10` entries via real compiled `qa-11x audit`.
  - Added `cli:m46-ast-incremental-mutation` validating `select_tests_by_blast_radius.py --emit-mutation-targets --write-summary` 1-hop incremental scope, fail-closed `--full` escalation on security/RLS, protected branches, and missing `graph.json`, untouched `_budgets.py`, dedicated `.agents/.cache/mutation_summary.json` (`mutation-summary.v1.schema.json` `"1.0"`), and `I1` zero-root-mutation of `pr-verdict-attestation.v1.schema.json` (`15/15` CLI checks passing alongside `43/43` MCP, `10/10` reverse-specs, `12/12` benchmark-selftest, and `E2E-01`/`E2E-02` offline with `Zero-Footprint 9/9`).

## [1.3.0] - 2026-12-15

### Added
- **Milestone 3 (Suite `v1.0.0` Freeze) — Full 9-Repo Ecosystem Certification Freeze & M43/M44 Contract Parity (`SPEC-ECOSYSTEM-WAVE3-STEP12-V100-FREEZE` `REQ-008`):**
  - Extended `harness/verify-resources-and-toolsets.mjs` with `m43:frozen-schemas-and-20-tools` validating exact `20/20` canonical MCP tools, 64-hex `mcp_tools_catalog_sha256`, and all `5/5` M43 Draft 2020-12 schemas under `.agents/schemas/` (`43/43` total checks in `verify-local-mcp.mjs --all`).
  - Extended `harness/verify-cli.mjs` with deterministic 64-hex SARIF `partialFingerprints` assertions, `diagnose-session` `schema_version: "1.0.0"` assertions, and `cli:m44-doctor-fleet-lock` testing valid lockfiles (`PASSED`), drifted/uncertified/unpinned lockfiles (`FAILED`), and duplicate JSON key / `SEC-PATH-01` traversal rejection (`INVALID`) (`13/13` CLI checks passing).
  - Updated `harness/ecosystem/stage2_fleet_sync.py` to assert `35` pinned images (including live multi-arch `qa-11x-hub-api-1.0.0` & `qa-11x-hub-web-1.0.0`) and verify the deterministic `fleet.lock.json.sha256` sidecar via `verify_lockfile_sidecars()`.
  - Extended `harness/ecosystem/e2e02_adversarial_node.mjs` to validate M44 `qa-11x doctor --fleet-lock` nominal pass and drifted/uncertified fail-closed checks against live Stage 2 `fleet.lock.json`, and updated `harness/ecosystem/live_hub_verify.py` (`--with-live-hub`) to verify tenant-scoped `GET /api/v1/audit-log/checkpoint` (`HTTP 200`, `schema_version: "1.0.0"`, `valid: true`, independent canonical `checkpoint_sha256` recomputation).
  - Certified the entire 9-repo QA-11X suite end-to-end (`run-lab.sh all`: `43/43` MCP + `13/13` CLI + `10/10` reverse-specs; `benchmark-selftest`: `12/12` tasks; `ecosystem`: `E2E-01` `8/8` + `E2E-02` PASS in `17s` offline with `9/9` Zero-Footprint; `ecosystem --with-live-hub`: `6/6` `HTTP 201` + `dashboard/summary=200` + `WORM checkpoint=200` + `SEC-06 422`; FINOS CALM `v1.3.0` valid; `0` ShellCheck/STIG errors).
- **Milestone 2 (`v0.3.0`) — Dedicated `23-ecosystem-e2e-golden` Scenario & Cross-Repo `E2E-01` / `E2E-02` Harness (`SPEC-LAB-V030-ECOSYSTEM-E2E-CHAIN`):**
  - Authored `APPROVED` EARS feature specification [`docs/specs/features/v030-ecosystem-e2e-chain.spec.md`](docs/specs/features/v030-ecosystem-e2e-chain.spec.md) (`REQ-001`..`REQ-006`) aligned with all `11/11` frozen cross-repo contracts and `R1`–`R6` regression guards in `qa-11x-ecosystem/CONTRACTS.md`.
  - Added immutable read-only scenario `scenarios/23-ecosystem-e2e-golden/` (preserving `scenarios/01`..`22` untouched) with `.qa-11x.json` v3 (`tier: "enterprise"`, deliberately omitting `manifest.json` for `R1`), FINOS CALM `architecture/service.calm.json` (`R5`), `APPROVED` EARS `docs/specs/features/golden.spec.md`, `sbom.cyclonedx.json` (`R5`), `.openvex.json`, synthetic session transcript (`R3`), `graphify-out/graph.json`, `100%`-covered minimal Python source/tests, and `expected-findings.json` (`kind: "ecosystem-e2e-golden"`).
  - Implemented host-orchestrated `./harness/run-lab.sh ecosystem` (`make verify-ecosystem`) and modular scripts under `harness/ecosystem/` executing **E2E-01 (`golden-chain-offline`, 8 stages)** and **E2E-02 (`adversarial-chain-fail-closed`, `R1`–`R6`, `SEC-06`, compliance bit-flip, UI/bench/website tampering + `9/9` Zero-Footprint)** strictly offline (`--network none`, `QA_MAX_CONCURRENT_CONTAINERS=1`, `0` `docker.sock`, `$0`, `~15s` warm `< 90s` budget) with all `9` functional sibling repositories mounted `:ro`.
  - Added opt-in `--with-live-hub` flag (`WITH_LIVE_HUB=1 make verify-ecosystem`) booting `qa-11x-hub`'s ephemeral Compose stack on an `internal: true` network (`QA_OFFLINE=1`, PostgreSQL 17 `NOBYPASSRLS` + KeyDB + FastAPI API, guaranteed `trap EXIT` teardown) to verify live `6/6` `POST /api/v1/ingest/*` (`HTTP 201`), `GET /api/v1/dashboard/summary` (`HTTP 200`), and server-side `SEC-06` raw-snippet SARIF rejection (`HTTP 422`).
  - Updated FINOS CALM [`architecture/qa-11x-lab.calm.json`](architecture/qa-11x-lab.calm.json) (`v0.3.0`) with `lab-ecosystem-e2e-orchestrator` and active `QA-E2E-ZERO-FOOTPRINT` control, and extended `harness/verify-local-mcp.mjs` preflight (`42/42` checks) to enforce `23-ecosystem-e2e-golden`, zero `docker.sock`, and `QA-GIT-MODE-01` across `harness/ecosystem/`.

## [1.2.0] - 2026-12-14

### Added
- **Milestone 1 (`v0.2.0`) — Rule Zero Hardening, `results.json` `1.2.0` Contract (`R4`) & Enterprise Governance (`SPEC-LAB-V020-RULE-ZERO-AND-RESULTS`):**
  - Authored `APPROVED` EARS feature specification [`docs/specs/features/v020-rule-zero-and-results-v12.spec.md`](docs/specs/features/v020-rule-zero-and-results-v12.spec.md) with full `REQ-001`..`REQ-006` conformance traceability.
  - Published valid FINOS CALM architecture specification at [`architecture/qa-11x-lab.calm.json`](architecture/qa-11x-lab.calm.json) modeling host orchestration, socketless MCP/CLI/image verifiers, Graphify AST precomputation, agentic benchmarking, and immutable sandbox Zero-Footprint controls.
  - Upgraded `.qa-11x.json` to `tier: "enterprise"` (`lang: "en"`, `roadmapPolicy: "living"`, `specsDir: "docs/specs/features"`, `"ROADMAP.md": "enabled"`, `"architecture/calm.json": "enabled"`).
  - Migrated `README.md`, `CHANGELOG.md`, `TESTING.md`, and `SECURITY.md` to canonical English with 1:1 Spanish mirrors (`README.es.md`, `CHANGELOG.es.md`, `TESTING.es.md`, `SECURITY.es.md`) and the unified `10`-repository `tecno-consultores/*` Ecosystem Map block.
  - Added `--precomputed-graphs` verification and `REQ-001`, `REQ-002`, `REQ-004`, `REQ-005`, `REQ-006` governance preflight assertions in `harness/verify-local-mcp.mjs`, plus `results.json` `"1.2.0"` / `R4` assertions (`REQ-003`, `REQ-006`) in `benchmarks/agentic/run.mjs --selftest`.
- Bilingual community governance documents ([`CONTRIBUTING.md`](CONTRIBUTING.md) / [`CONTRIBUTING.es.md`](CONTRIBUTING.es.md) and [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) / [`CODE_OF_CONDUCT.es.md`](CODE_OF_CONDUCT.es.md)).
- **Wave 4 & Milestone 42 Parity (`14/14` CLI, multi-marketplace plugins, `SessionStart` hook, and `find_test_polluter.py`):**
  - Added CLI check `cli:m42-diagnose-session` in `harness/verify-cli.mjs` covering the 14th subcommand `qa-11x diagnose-session` (`--help` EN/ES, 5 forensic dimensions with `path:line` citations, `0600` redacted export with `--redact evidence --export-dir`, `[SEC-PATH-01]` path-traversal block, and read-only `--discover --json`), plus Wave 4 coverage for `blast-radius --max-tokens/--max-items`, `tms-sync --timeout-ms > 600000` rejection, and Milestone 42 skill references in `install-skill`.
  - Added `m42:plugins-and-session-hook` and Milestone 42 manifest assertions (`16-harness-tools-and-worktrees.md`, `subagent-execution-and-review.md`, `test-pollution-and-waiting.md`, `session-forensics-playbook.md`, `find_test_polluter.py`) in `harness/verify-resources-and-toolsets.mjs` covering all 7 multi-marketplace plugin manifests, 6 `promptfoo_skills_matrix.yaml` pressure evals, and `hooks/qa-11x-session-start.cjs`.
  - Extended `harness/verify-dual-consumer-parity.py` (`10 -> 12` checks without `PYTHONPATH`) covering binary bisection `O(log N)` and `[SEC-PATH-01]` guards in `.agents/scripts/find_test_polluter.py`.
- Scenarios `07`–`22` covering Gold-Standard positive benchmarks (`07`, `13`, `16`, `18`, `20`, `22`) and negative security/SDD/polyglot/AI/CI/mobile benchmarks (`08`, `09`, `10`, `11`, `12`, `14`, `15`, `17`, `19`, `21`), full `20/20` MCP tool coverage, `13/13` MCP resources (`?lang=es|en`), `--toolset=core|auto|full`, `13/13` `sinfallas/*` images + Playwright `v1.65.2-noble`, `harness/verify-reverse-specs-output.mjs` (`10/10` negative mutants), and the opt-in `benchmarks/agentic/` A/B benchmark suite (`12/12` surgical tasks across `--suite core` and `--suite extended`).

### Changed
- **Rule Zero Socketless Orchestration & `@sha256:` Digest Pinning (`REQ-001`, `REQ-002`):**
  - Completely removed `run_docker_node_with_sock` and all `/var/run/docker.sock` container mounts from `harness/run-lab.sh`, re-architecting `graphs` (sequential host-orchestrated `QA_GRAPHIFY_IMAGE` `:ro` precomputation into `analisis/.graphs/<slug>/` + socketless `verify-local-mcp.mjs --with-graphs --precomputed-graphs`) and `images` (socketless `verify-docker-images.mjs --emit-plan` / `--verify-results` + sequential host-orchestrated `docker image inspect` and `--read-only` probe containers under `QA_MAX_CONCURRENT_CONTAINERS=1`).
  - Pinned immutable `@sha256:` default image digests for `QA_NODE_IMAGE`, `QA_PYTHON_IMAGE`, and `QA_GRAPHIFY_IMAGE` in `Makefile` and `harness/run-lab.sh` aligned with `qa-11x-fleet-sync` `fleet.lock.json` `"1.0"`.
  - Enforced `QA-GIT-MODE-01` (`100755` / `+x`) across all shebang scripts under `harness/` and `benchmarks/agentic/`.
- **Agentic Benchmark `results.json` Schema `"1.2.0"` (`REQ-003`, Regression Guard `R4`):**
  - Upgraded `benchmarks/agentic/isolation.mjs` and `benchmarks/agentic/run.mjs` to emit `schema_version: "1.2.0"` with full 64-hex lowercase SHA-256 `arm_fingerprints` (including `baseline = sha256("baseline:v1")`, retiring `'baseline-none'`, `'external-provided'`, and 16-hex truncation), root `selftest_passed`, `started_at`, `model`, `qa11x_version`, `synthetic_demo`, and `runs_per_task` (preserving `runs_per_cell` alias), and frozen `runner` enum `claude | codex | custom`.
- **Gold-Standard `QA-GIT-MODE-01` Compliance (`13-compliant-polyglot-stacks` & `16-compliant-v316-web-and-ai`):** Restored `100755`/`+x` on all 18 `scripts/{auditar-infra,verificar-secretos}.sh` files across both positive benchmarks.
- **Wave 1B & Wave 3 Synchronization (`B-042`, `LAB-P03`..`LAB-P17`):** Hardened scenario manifests (`Python >=3.13`, `express ^4.21.2`/`vitest ^4.1.0`, `php >=8.4`), hardened `verify-docker-images.mjs` and `verify-reverse-specs-output.mjs`, added `grade-reverse-specs` and `dual-consumer` commands, hardened `benchmarks/agentic/` (`NO_PASSING_TESTS -> 0`, `pass@1`/`pass^k`, 95% paired bootstrap CI, `--seed` AB/BA counterbalancing, modular `tasks-core.mjs` + `tasks-extended.mjs`), and hardened Gold-Standard positive benchmarks `07` and `22` to zero false positives.

## [0.1.0] - 2026-11-27

### Added
- Initial `qa-11x-lab` baseline with scenarios `01`..`06`, disposable sandbox generator, and ephemeral non-root Docker `stdio` MCP verifier.
