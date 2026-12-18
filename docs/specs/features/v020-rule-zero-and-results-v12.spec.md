<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Feature Spec: `qa-11x-lab` `v0.2.0` — Rule Zero Hardening, `results.json` `1.2.0` Contract & Enterprise Governance

- **Spec-ID:** SPEC-LAB-V020-RULE-ZERO-AND-RESULTS
- **Status:** APPROVED
- **Origin:** FORWARD
- **Scope:** `harness/run-lab.sh`, `harness/verify-docker-images.mjs`, `harness/verify-local-mcp.mjs`, `harness/local-mcp/*`, `Makefile`, `benchmarks/agentic/run.mjs`, `benchmarks/agentic/isolation.mjs`, `architecture/qa-11x-lab.calm.json`, `.qa-11x.json`, `README.md`, `README.es.md`, `CHANGELOG.md`, `CHANGELOG.es.md`, `TESTING.md`, `TESTING.es.md`, `SECURITY.md`, `SECURITY.es.md`, `ROADMAP.md`, `ROADMAP.es.md`
- **Updated:** 2026-12-18

> **Cross-References:** Aligns Milestone 1 (`v0.2.0`) of [`ROADMAP.md`](../../../ROADMAP.md) with `SPEC-ECOSYSTEM-WAVE1-SHARED-CONTRACTS` (`REQ-002`, `REQ-007`, `REQ-009`, `REQ-010`, `REQ-012`) in `qa-11x-ecosystem`.

---

## Requirements (EARS)

- **REQ-001** `[MUST]` (`Ubiquitous` + `Unwanted`): THE SYSTEM SHALL completely remove `run_docker_node_with_sock`, all `/var/run/docker.sock` container mounts, and all host Docker CLI bind mounts from `harness/run-lab.sh`, re-architecting `graphs` and `images` as sequential host-orchestrated ephemeral non-root Docker invocations (`--rm --restart=no --network none --cap-drop=ALL --security-opt=no-new-privileges:true`, `-u "$(id -u):$(id -g)"`, `-e HOME=/tmp`, `QA_MAX_CONCURRENT_CONTAINERS=1`), where `graphs` pre-builds per-subproject Graphify AST caches into `<sandbox>/<scenario>/analisis/.graphs/<slug>/` using `QA_GRAPHIFY_IMAGE` (`:ro` source mounts, `OLLAMA_BASE_URL=`) before executing `harness/verify-local-mcp.mjs --with-graphs` in a socketless `QA_NODE_IMAGE` container, and `images` plans probes via socketless `harness/verify-docker-images.mjs` while executing `docker image inspect` and `--read-only` probe containers sequentially from host Bash (`13/13` non-root `sinfallas/*` plus Playwright `allowRootImageDefault`, requiring `>= 1` verified image); IF any path in `harness/run-lab.sh` mounts `/var/run/docker.sock`, binds a host Docker binary into a container, spawns `> 1` concurrent container, or verifies `0` images in `images` THEN execution and governance preflight SHALL fail closed with a non-zero exit code.
- **REQ-002** `[MUST]` (`Ubiquitous` + `Unwanted`): THE SYSTEM SHALL pin all default container images by immutable `@sha256:<64-hex>` digest in both `Makefile` (forwarded via `LAB_ENV`) and `harness/run-lab.sh` aligned with `qa-11x-fleet-sync` `fleet.lock.json` `"1.0"` — specifically `QA_NODE_IMAGE=sinfallas/base-node-ionic:26@sha256:3349056a95914ff0d8ea2373ef21f9519d2350c5fbf14cbc99b5b87b1904ccf9`, `QA_PYTHON_IMAGE=sinfallas/base-python-uv:3.15@sha256:b7b2fe03853e3e26229d3f61bb0a92ccfae3251b450eb402cd5f9c57e0e530f7`, and `QA_GRAPHIFY_IMAGE=sinfallas/remote-graphify:latest@sha256:25519c837d7a772de97928565ea9765ad3b87230a7c2d5160dc3f87e6065692c` — and SHALL preserve Git mode `100755` and disk `+x` on every shebang script under `harness/` and `benchmarks/agentic/` (`QA-GIT-MODE-01`); IF any default image reference omits an `@sha256:[0-9a-f]{64}` digest or any shebang script drifts to mode `100644` THEN preflight validation SHALL fail closed with a non-zero exit code.
- **REQ-003** `[MUST]` (`Event-driven` + `Unwanted`): WHEN `benchmarks/agentic/run.mjs` and `benchmarks/agentic/isolation.mjs` compute arm fingerprints or write `runs/<run_id>/results.json`, THE SYSTEM SHALL emit `schema_version: "1.2.0"` with root fields `run_id`, `started_at` (ISO-8601 UTC), `suite` (`core | extended`), `seed` (safe integer), `selftest_passed` (`true` boolean), `runner` (frozen enum `claude | codex | custom`, regression guard `R4`), `model` (non-empty string, defaulting to `"unspecified"` when omitted), `qa11x_version` (non-empty string resolved from upstream manifest/package or `"unknown"`), `synthetic_demo` (`boolean`, `false` for live runs), `arms`, `arm_fingerprints` (map of arm name to 64-character lowercase hex SHA-256 `/^[0-9a-f]{64}$/`, retiring `'baseline-none'`, `'external-provided'`, and 16-hex truncation), `runs_per_task` (`>= 1` integer), `runs_per_cell` (backwards-compatible alias equal to `runs_per_task`), and `results[]` (each cell recording its matching 64-hex `arm_fingerprint`), verified offline at `$0` API spend in `benchmarks/agentic/run.mjs --selftest`; IF `--runner` is outside `claude | codex | custom` (including retired `'gemini'`), any arm fingerprint fails `/^[0-9a-f]{64}$/`, two distinct arms share an identical fingerprint (anti-placebo A/A check), or `selftest_passed !== true` THEN `benchmarks/agentic/run.mjs` SHALL abort fail-closed with a non-zero exit code without writing `results.json`.
- **REQ-004** `[MUST]` (`Ubiquitous` + `Unwanted`): THE SYSTEM SHALL upgrade `.qa-11x.json` to `schemaVersion: 3`, `tier: "enterprise"`, `tierConfirmedByUser: true`, `ruleZeroEphemeralDocker: true`, `roadmapPolicy: "living"`, and `governanceDocs` using only `enabled | declined | legacy_preserved` with `"ROADMAP.md": "enabled"` and `"architecture/calm.json": "enabled"`, SHALL publish a valid FINOS CALM architecture specification at `architecture/qa-11x-lab.calm.json` (`>= 3` connected nodes, zero duplicate or dangling IDs, and active security controls covering Rule Zero ephemeral Docker, sandbox Zero-Footprint, and `QA-GIT-GATE-01`), and SHALL verify `.qa-11x.json` and `AGENTS.md` (`<= 8192` bytes) inside `harness/verify-local-mcp.mjs` (`runGovernancePreflight`); IF `.qa-11x.json` declares `tier` other than `"enterprise"`, omits `ruleZeroEphemeralDocker: true` or `roadmapPolicy: "living"`, uses a non-enum `governanceDocs` value, or `architecture/qa-11x-lab.calm.json` fails structural, referential, or duplicate-key validation THEN `runGovernancePreflight` and `validate_calm_architecture` SHALL fail closed with a non-zero exit code.
- **REQ-005** `[MUST]` (`Ubiquitous` + `Unwanted`): THE SYSTEM SHALL maintain canonical English (`*.md`) and 1:1 Spanish mirror (`*.es.md`) governance documents for `README.{md,es.md}`, `CHANGELOG.{md,es.md}`, `TESTING.{md,es.md}`, `SECURITY.{md,es.md}`, and Pattern A Living `ROADMAP.{md,es.md}` (passing `verify_roadmap_consistency.py --workspace . --require-living-roadmap`), include the unified `10`-repository `github.com/tecno-consultores/*` Ecosystem Map block with `0` legacy `github.com/sinfallas/qa-11x-*` repository URLs, and enforce `0` hardcoded OS user-home paths or unredacted secrets (`SEC-06`); IF any of the `5` governance document pairs is missing either language file, retains legacy `github.com/sinfallas/qa-11x-*` URLs, violates Pattern A Living Roadmap graduation rules, or leaks local host user paths THEN governance documentation validators SHALL fail closed with a non-zero exit code.
- **REQ-006** `[MUST]` (`Event-driven` + `Unwanted`): WHEN `./harness/run-lab.sh all` and `./harness/run-lab.sh benchmark-selftest` run offline inside pinned non-root ephemeral Docker (`--network none`, `QA_MAX_CONCURRENT_CONTAINERS=1`, `$0` API spend), THE SYSTEM SHALL pass with `0` regressions across all `22/22` scenarios (`01`–`22`, Zero-Footprint verified), MCP resources and mutation suites (`41/41`), CLI E2E (`14/14` subcommands), reverse-specs grader self-test (`10/10` negative mutants), and all `12/12` agentic surgical benchmark tasks (`8` core + `4` extended) plus `results.json` `"1.2.0"` contract self-tests, while performing `0` mutations under `scenarios/01..22` and `0` remote `git push` operations (`QA-GIT-GATE-01`); IF any lab suite, scenario assertion, or benchmark self-test fails or mutates any source file under `scenarios/01..22` THEN `./harness/run-lab.sh` SHALL exit with a non-zero code and block certification.

---

## Out of Scope

- Creating `scenarios/23-ecosystem-e2e-golden/` or implementing `./harness/run-lab.sh ecosystem` / `make verify-ecosystem` (`E2E-01`, `E2E-02`, and `--with-live-hub`), which belong to Milestone 2 (`v0.3.0`, Wave 3).
- Mutating any source files, fixtures, or `expected-findings.json` manifests inside immutable ground-truth scenarios `scenarios/01-*` through `scenarios/22-*`.
- Adding a native `gemini` CLI runner driver in `benchmarks/agentic/run.mjs` (deferred post-`v1.0`; Gemini models execute via `--runner custom` + `--model`).
- Adding new canonical MCP tools beyond `20` in upstream `@sinfallas/mcp-qa-11x`, creating separate `*-lab` repositories, requiring live paid LLM API calls in default gates, or automating `git push` / remote deployments (`QA-GIT-GATE-01`).

---

## Contracts & Behavioral Invariants

### Pinned Default Container Images (`Makefile` & `harness/run-lab.sh`)

| Variable | Immutable Digest Reference |
| :--- | :--- |
| `QA_NODE_IMAGE` | `sinfallas/base-node-ionic:26@sha256:3349056a95914ff0d8ea2373ef21f9519d2350c5fbf14cbc99b5b87b1904ccf9` |
| `QA_PYTHON_IMAGE` | `sinfallas/base-python-uv:3.15@sha256:b7b2fe03853e3e26229d3f61bb0a92ccfae3251b450eb402cd5f9c57e0e530f7` |
| `QA_GRAPHIFY_IMAGE` | `sinfallas/remote-graphify:latest@sha256:25519c837d7a772de97928565ea9765ad3b87230a7c2d5160dc3f87e6065692c` |

### `results.json` Schema `"1.2.0"` Wire Contract (`R4` with `qa-11x-bench`)

- **Root keys:** `schema_version` (`"1.2.0"`), `run_id` (`/^[A-Za-z0-9._-]{1,128}$/`), `started_at` (ISO-8601 UTC), `suite` (`"core" | "extended"`), `seed` (safe integer), `selftest_passed` (`true`), `runner` (`"claude" | "codex" | "custom"`), `model` (non-empty string), `qa11x_version` (non-empty string), `synthetic_demo` (`boolean`), `arms` (distinct arm names), `arm_fingerprints` (`Record<arm, sha256_64hex>` with distinct digests per arm), `runs_per_task` (`>= 1`), `runs_per_cell` (alias `=== runs_per_task`), `results[]`.
- **Fingerprint derivation (`benchmarks/agentic/isolation.mjs`):** Deterministic 64-hex lowercase SHA-256 for every arm (`baseline` hashes a canonical domain-separated baseline descriptor; treatment arms hash canonical target artifacts or a domain-separated external descriptor when target files are absent), never emitting `'baseline-none'`, `'external-provided'`, or truncated 16-hex digests.

### Security, Isolation & Local Sovereignty

- **Rule Zero:** Zero `/var/run/docker.sock` inside any container; all Docker orchestration runs sequentially from host Bash (`QA_MAX_CONCURRENT_CONTAINERS=1`, `--rm --restart=no --network none --cap-drop=ALL --security-opt=no-new-privileges:true`).
- **Path & File Hygiene (`SEC-PATH-01`, `SEC-06`, `QA-GIT-MODE-01`, `QA-GIT-GATE-01`):** Sandbox path containment preserved via `harness/_sandbox-path-guard.sh`, executable mode `100755` on all shebang scripts, zero host-path leaks in committed docs, and local `git commit` only.

---

## Conformance Matrix

| REQ-ID | Priority | Status | Implementation | Verification Test | Notes |
| :--- | :---: | :---: | :--- | :--- | :--- |
| REQ-001 | MUST | PASS | `harness/run-lab.sh:L169`, `harness/run-lab.sh:L268`, `harness/verify-docker-images.mjs:L394`, `harness/local-mcp/ecosystemAssertions.mjs:L393` | `harness/local-mcp/governancePreflight.mjs:L171` | Zero `docker.sock`, sequential host-orchestrated `graphs`/`images` (`QA_MAX_CONCURRENT_CONTAINERS=1`) |
| REQ-002 | MUST | PASS | `harness/run-lab.sh:L17`, `Makefile:L10` | `harness/local-mcp/governancePreflight.mjs:L66` | `@sha256:` pinned defaults (`QA_NODE_IMAGE`, `QA_PYTHON_IMAGE`, `QA_GRAPHIFY_IMAGE`) & `QA-GIT-MODE-01` `100755` |
| REQ-003 | MUST | PASS | `benchmarks/agentic/isolation.mjs:L92`, `benchmarks/agentic/run.mjs:L793` | `benchmarks/agentic/run.mjs:L471` | `results.json` `"1.2.0"`, 64-hex `arm_fingerprints` (`sha256("baseline:v1")`), frozen `claude\|codex\|custom` (`R4`) |
| REQ-004 | MUST | PASS | `.qa-11x.json:L3`, `architecture/qa-11x-lab.calm.json:L1` | `harness/local-mcp/governancePreflight.mjs:L204` | `tier: "enterprise"` `.qa-11x.json` + valid FINOS CALM `architecture/qa-11x-lab.calm.json` |
| REQ-005 | MUST | PASS | `README.md:L1`, `README.es.md:L1`, `CHANGELOG.md:L1`, `TESTING.md:L1`, `SECURITY.md:L1`, `ROADMAP.md:L1` | `harness/local-mcp/governancePreflight.mjs:L142` | EN canonical + 1:1 ES mirrors (`README`/`CHANGELOG`/`TESTING`/`SECURITY`/`ROADMAP`) + 10-repo block |
| REQ-006 | MUST | PASS | `harness/run-lab.sh:L805`, `harness/run-lab.sh:L822`, `benchmarks/agentic/run.mjs:L1004` | `harness/local-mcp/governancePreflight.mjs:L236`, `benchmarks/agentic/run.mjs:L471` | Zero regressions in `run-lab.sh all` and `benchmark-selftest` (`12/12` tasks, `$0` offline) |
