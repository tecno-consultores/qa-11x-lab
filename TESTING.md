<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# 🛡️ Testing Strategy & Verification Matrix (`TESTING.md`) — `qa-11x-lab` (`v0.3.0`)

> 🌐 **Language:** **English (Canonical)** · [🇪🇸 Leer en Español](TESTING.es.md)

- **QA-11X Tier:** `enterprise` (`.qa-11x.json` v3, `roadmapPolicy: "living"`, FINOS CALM `architecture/qa-11x-lab.calm.json`)
- **Purpose:** Multi-stack and polyrepo Ground-Truth Testbed validating `@sinfallas/mcp-qa-11x` (`15/15` hydratable stacks + Zero-New-Image Flask/5 agentic-AI frameworks/Fastify/NestJS/Koa/Hono/Nuxt Nitro parity, `20/20` canonical MCP tools, `13/13` MCP resources, `--toolset=core|auto|full`, `14/14` CLI subcommands incl. `diagnose-session`, `13/13` modular skills incl. `qa-11x-spec-driven` and `16` architect refs, multi-marketplace plugins + `SessionStart` hook, `find_test_polluter.py` `O(log N)`, SDD/EARS conformance + `spec_coverage` + Pattern A Living Roadmap, `45` static OWASP ASVS 5.0/MASVS/zizmor/`SEC-17`/PG17/`SEC-RSC-01`/`SEC-MOB-01`/Actuator/Go-Slowloris rules + `mcp_tools_catalog_sha256`, Vitest 4 `coverage.include`, `QA-PLAYWRIGHT-PIN-01` `1.65.2`, `QA-GITIGNORE-TEST-01`, and `13/13` `sinfallas/*` + Playwright images).
- **Rule Zero & Zero `docker.sock`:** Every command runs inside `@sha256:`-pinned non-root ephemeral offline Docker containers (`--rm --restart=no --network none --cap-drop=ALL --security-opt=no-new-privileges:true -u $(id -u):$(id -g) -e HOME=/tmp`, serialized `QA_MAX_CONCURRENT_CONTAINERS=1`, `0` `/var/run/docker.sock` mounts), operating exclusively on disposable copies under `/tmp/qa-11x-sandbox/`.

## Verification Commands

- `./harness/run-lab.sh all` (or `make verify-all`): Runs sequentially `verify-local-mcp.mjs --all` (`42/42`, including `23-ecosystem-e2e-golden` and governance preflight for `REQ-001`..`REQ-006`), `verify-cli.mjs` (`12/12` checks -> `14/14` subcommands incl. `diagnose-session`), and `verify-reverse-specs-output.mjs --self-test` (`10/10` negative mutants).
- `./harness/run-lab.sh local`: Runs scenarios `01`..`23` in read-only mode with strict Zero-Footprint verification (`git status --porcelain` clean).
- `./harness/run-lab.sh ecosystem` (or `make verify-ecosystem`): Runs **E2E-01** (`8/8` sequential stages chaining real artifacts across all `9` `:ro` sibling repositories via `/tmp/qa-11x-sandbox/ecosystem/<run>/bus/`) + **E2E-02** (adversarial fail-closed mutants covering `R1`–`R6`, `SEC-06`, compliance bit-flip, UI/bench/website tampering + `9/9` Zero-Footprint) strictly offline (`--network none`, `QA_MAX_CONCURRENT_CONTAINERS=1`, `$0`, verified in `~15s` warm `< 90s` budget).
- `./harness/run-lab.sh ecosystem --with-live-hub` (or `WITH_LIVE_HUB=1 make verify-ecosystem`): Opt-in live integration launching `qa-11x-hub` ephemeral Compose on an `internal: true` network (`QA_OFFLINE=1`, PostgreSQL 17 `NOBYPASSRLS` + KeyDB + FastAPI API, guaranteed `trap EXIT` teardown), verifying `6/6` `POST /api/v1/ingest/*` (`HTTP 201`), `GET /api/v1/dashboard/summary` (`HTTP 200`), and server-side `SEC-06` raw-snippet rejection (`HTTP 422`, verified in `~48s`).
- `./harness/run-lab.sh graphs [--scenario <name>]` (or `make verify-local-graphs`): Host Bash sequentially pre-builds per-subproject Graphify AST caches (`QA_GRAPHIFY_IMAGE` `:ro` -> `analisis/.graphs/<slug>/`) and then executes socketless `verify-local-mcp.mjs --with-graphs --precomputed-graphs` asserting `REUSED_CACHED` status and AST structural/cycle findings.
- `./harness/run-lab.sh mutations`: Runs read-only scenarios plus `13` mutating/governance checks (`20/20` MCP tools, `fetch_blueprint_bundle` across `7` stacks, polyglot `bootstrap_or_merge_11x` + Vitest 4 `coverage.include`, 3-level safe cleanup, cryptographic `RED -> GREEN` gate, `spec_path` anchoring in `session_flight_recorder`, and SDD/EARS + Living Roadmap lifecycle).
- `./harness/run-lab.sh resources`: Validates `13/13` MCP resources (`?lang=es|en`), `15/15` manifest stacks + M42 artifacts, polyglot bilingual READMEs, invalid URI rejection, `--toolset=core|auto|full`, `sec:prompt-guard` (incl. Unicode `U+E0100..U+E01EF` smuggling), and `m42:plugins-and-session-hook`.
- `./harness/run-lab.sh images [--strict-present]` (or `make verify-images STRICT_PRESENT=1`): Socketless `verify-docker-images.mjs --emit-plan` + sequential host-orchestrated `docker image inspect` and `--read-only` probe containers verifying non-root `defaultUser` across `13/13` `sinfallas/*` images (`allowRootImageDefault` exclusively on `img:playwright`), refusing vacuous `0`-image PASS via `--verify-results`.
- `./harness/run-lab.sh reverse-specs-selftest` / `grade-reverse-specs --scenario <name> --analysis-dir <dir>`: Executes the deterministic grader (`10/10` negative mutants) and grades `qa-11x-reverse-specs` deliverables inside ephemeral Docker.
- `./harness/run-lab.sh dual-consumer` (or `make verify-dual-consumer`): Opt-in Python Dual-Consumer parity smoke in pinned `QA_PYTHON_IMAGE` (`--network none`, no `PYTHONPATH`) over core `.agents/scripts/` validators.
- `./harness/run-lab.sh benchmark-selftest` (or `make benchmark-selftest`): Offline `$0` self-test of `benchmarks/agentic/` (`12/12` surgical tasks: `8` core + `4` extended; AB/BA `--seed` counterbalancing; `NO_PASSING_TESTS -> 0`; `pass^k`; 95% bootstrap CI; `results.json` `"1.2.0"` schema with 64-hex `arm_fingerprints` and frozen `claude|codex|custom` runner enum under regression guard `R4`).
- `./harness/run-lab.sh clean` (or `make clean`): Safely purges `/tmp/qa-11x-sandbox/`.

## Governance & Architecture Verification

- **FINOS CALM Architecture:** Validated via `validate_calm_architecture` against `architecture/qa-11x-lab.calm.json` and asserted in `harness/verify-local-mcp.mjs` (`runGovernancePreflight`).
- **SDD/EARS Conformance & Living Roadmap:** Validated inside pinned `QA_PYTHON_IMAGE` (`--network none`) via `verify_spec_conformance.py` (`docs/specs/features/v020-rule-zero-and-results-v12.spec.md` and `docs/specs/features/v030-ecosystem-e2e-chain.spec.md`) and `verify_roadmap_consistency.py --workspace . --require-living-roadmap`.

## Benchmark Immutability & Scope

- **Runtime-executable vs. static fixtures:** `01/api-fastapi`, `04-python-cli-and-bash`, `07-compliant-enterprise-11x`, and `23-ecosystem-e2e-golden` (validated in pinned `sinfallas/base-python-uv:3.15` `--read-only --network none` with `pytest --cov=src --cov-fail-under=95`, `ruff C901 <= 5`, and `mypy --strict`) are runtime-executable; the remaining subprojects are realistic static contract/SAST/AST fixtures so `./harness/run-lab.sh all` stays deterministic in one pinned Node image.
- Directories under `scenarios/01-*`..`23-*` (`07-*`, `13-*`, `16-*`, `18-*`, `20-*`, `22-*`, `23-*` are positive anti-FP Gold-Standard benchmarks) are **immutable** and must never be mutated unless deliberately updating a scenario specification alongside its `expected-findings.json`.
