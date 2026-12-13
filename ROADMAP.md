<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# 🗺️ Master Living Roadmap (`ROADMAP.md`) — `qa-11x-lab`

> 🌐 **Language:** **English (Canonical)** · [🇪🇸 Leer en Español](ROADMAP.es.md)

**Project:** `qa-11x-lab` (`tecno-consultores/qa-11x-lab`)  
**Ecosystem Control Plane:** [`tecno-consultores/qa-11x-ecosystem`](https://github.com/tecno-consultores/qa-11x-ecosystem)  
**Architecture:** Local Multi-Stack & Polyrepo Ground-Truth Testbed (`22` core scenarios + `benchmarks/agentic/` + Cross-Repo Ecosystem E2E) executing strictly in digest-pinned, non-root ephemeral Docker (`QA_MAX_CONCURRENT_CONTAINERS=1`, zero `/var/run/docker.sock`, `$0` offline default, `100%` local sovereignty under `QA-GIT-GATE-01`)

> **LIVING ROADMAP POLICY (Pattern A — Standard QA-11X):**
> 1. This file tracks **only active (`🚧 In Progress`) and planned (`⏳ Pending`) milestones** so maintainers and AI agents always see current priorities without historical token bloat.
> 2. Once a milestone reaches `100%`, summarize user-facing deliverables under `## [Unreleased]` in [`CHANGELOG.md`](CHANGELOG.md) and graduate it out of `ROADMAP.{md,es.md}`.
> 3. **Delivered History (`v0.1.0` + Scenarios `01`–`22` + Milestone 42 Parity):** Permanently preserved in [`CHANGELOG.md`](CHANGELOG.md), [`TESTING.md`](TESTING.md), and `git log`.

---

## 📊 Active & Planned Milestones

| Milestone | Scope & Target Release | Priority · Wave · Dependencies | Status | Progress |
| :--- | :--- | :--- | :---: | :---: |
| **Milestone 1** | `v0.2.0` — Rule Zero Hardening (Zero `docker.sock` & `@sha256:` Pins), `results.json` v1.2.0 Contract & Governance Alignment | High · Wave 1 · None (unblocks `qa-11x-bench` v0.2.0 & Wave 3 E2E) | ⏳ Pending | `0%` |
| **Milestone 2** | `v0.3.0` — Dedicated `23-ecosystem-e2e-golden` Scenario & Cross-Repo `E2E-01` / `E2E-02` Harness (`< 90s` Offline) | High · Wave 3 · Wave 1 (`qa-testing-blueprints`, `qa-11x-fleet-sync`, Milestone 1) + Wave 2 (5 satellites v0.2.0) + Wave 3 (`qa-11x-website`) | ⏳ Pending | `0%` |
| **Milestone 3** | `v1.0.0` — Full 9-Repo Ecosystem Certification Freeze & Contract Parity | Medium · Wave 3 · Milestone 2 + `v1.0.0` freeze across 6 satellites & `qa-testing-blueprints` | ⏳ Pending | `0%` |

---

## ⏳ Milestone 1: `v0.2.0` — Rule Zero Hardening (Zero `docker.sock` & `@sha256:` Pins), `results.json` v1.2.0 Contract & Governance Alignment

- [ ] Eliminate `run_docker_node_with_sock` and all `/var/run/docker.sock` container mounts from `harness/run-lab.sh`, re-architecting `graphs` and `images` as sequential host-orchestrated ephemeral Docker invocations (`--rm --restart=no --network none --cap-drop=ALL --security-opt=no-new-privileges:true`, `QA_MAX_CONCURRENT_CONTAINERS=1`).
- [ ] Pin default container images by immutable `@sha256:` digest in `Makefile` and `harness/run-lab.sh` (`sinfallas/base-node-ionic:26@sha256:3349056a95914ff0d8ea2373ef21f9519d2350c5fbf14cbc99b5b87b1904ccf9` and `sinfallas/base-python-uv:3.15@sha256:af07117bff4fe45e86f38e474ad16b45c8fd7e20b07952d1ec6d9d8a85b78653`) aligned with `qa-11x-fleet-sync` `fleet.lock.json` `1.0`.
- [ ] Upgrade `benchmarks/agentic/run.mjs` and `benchmarks/agentic/isolation.mjs` to emit `results.json` `schema_version: "1.2.0"` with full 64-hex SHA-256 `arm_fingerprints` (retiring `'baseline-none'` and 16-hex truncation), root fields `selftest_passed`, `started_at`, `model`, `qa11x_version`, `synthetic_demo`, and `runs_per_task` (preserving `runs_per_cell` as backwards-compatible alias), plus frozen `runner` enum `claude | codex | custom` (regression R4 with `qa-11x-bench`).
- [ ] Author `APPROVED` EARS feature specification (`docs/specs/features/v020-rule-zero-and-results-v12.spec.md`), upgrade `.qa-11x.json` to `tier: "enterprise"` (`"governanceDocs": { "ROADMAP.md": "enabled" }`, `"roadmapPolicy": "living"`), create missing Spanish governance mirrors (`README.es.md`, `CHANGELOG.es.md`, `TESTING.es.md`, `SECURITY.es.md`), synchronize the unified `10`-repo Ecosystem block (`tecno-consultores/*`), and verify `0` regressions in `./harness/run-lab.sh benchmark-selftest` (`12/12` surgical tasks) and `./harness/run-lab.sh all`.

**Exit Criteria:** Zero occurrences of `/var/run/docker.sock` in `harness/run-lab.sh`; `100%` `@sha256:` pinned default images; `./harness/run-lab.sh all` and `./harness/run-lab.sh benchmark-selftest` exit `0` offline (`$0` API spend); generated `results.json` `1.2.0` passes `qa-11x-bench` validation without adapters.

## ⏳ Milestone 2: `v0.3.0` — Dedicated `23-ecosystem-e2e-golden` Scenario & Cross-Repo `E2E-01` / `E2E-02` Harness (`< 90s` Offline)

- [ ] Author `APPROVED` EARS feature specification (`docs/specs/features/v030-ecosystem-e2e-chain.spec.md`, cross-referenced with `qa-11x-ecosystem/CONTRACTS.md`) before implementation.
- [ ] Add immutable read-only scenario `scenarios/23-ecosystem-e2e-golden/` (preserving `scenarios/07-compliant-enterprise-11x/` untouched) containing `.qa-11x.json` v3 (deliberately omitting `manifest.json` to exercise `manifest_sha256: null`), `architecture/service.calm.json`, `docs/specs/features/golden.spec.md` (`APPROVED` EARS + conformance matrix), `sbom.cyclonedx.json`, `.openvex.json`, synthetic session transcript (yielding `.agents/.cache/forensics/case.json`), and `graphify-out/graph.json`.
- [ ] Implement host-orchestrated `./harness/run-lab.sh ecosystem` and `Makefile` target `make verify-ecosystem` executing **E2E-01 (`golden-chain-offline`)** across all 8 sequential stages (`qa-11x` -> `qa-11x-fleet-sync` -> `qa-11x-ci-adapters` -> `qa-11x-compliance-bundle` -> `qa-11x-hub` dry-run/domain -> `qa-11x-ui` live MCP stdio `:ro` -> `qa-11x-bench` -> `qa-11x-website` `sync-leaderboard.mjs --from-bench` + offline SSG build) over `/tmp/qa-11x-sandbox/ecosystem/<run>/bus/` in `< 90s` (`--network none`, `QA_MAX_CONCURRENT_CONTAINERS=1`, zero `docker.sock`).
- [ ] Implement **E2E-02 (`adversarial-chain-fail-closed`)** injecting all 6 v0.1.0 regressions (R1–R6) and adversarial mutants into the artifact bus (tampered attestation, SARIF with `snippet`/secret `SEC-06` and `status: "rejected"` suppression, uncertified/drifted `fleet.lock.json`, bit-flipped `bundle-manifest.json`, truncated 16-hex fingerprint and falsified `declared_metrics` in `results.json`) asserting fail-closed rejection (`rc != 0`) and Zero-Footprint across all 9 source repositories mounted `:ro`.
- [ ] Add strictly opt-in `--with-live-hub` flag launching `qa-11x-hub` ephemeral Compose on an `internal: true` network (`QA_OFFLINE=1`, PostgreSQL 17 `NOBYPASSRLS` + KeyDB + API) to validate live HTTP `POST /api/v1/ingest/*` and `/api/v1/dashboard/summary` parity while keeping default `make verify-ecosystem` single-container and `< 90s`.

**Exit Criteria:** `make verify-ecosystem` executes `E2E-01` + `E2E-02` in `< 90s` offline with `0` `docker.sock`, `$0` API spend, `6/6` R1–R6 regression assertions green, and unchanged `git status --porcelain` / SHA-256 tree hash across all 9 `:ro` repositories; `--with-live-hub` exits `0` on `internal: true`.

## ⏳ Milestone 3: `v1.0.0` — Full 9-Repo Ecosystem Certification Freeze & Contract Parity

- [ ] Extend `harness/verify-cli.mjs` and `harness/verify-resources-and-toolsets.mjs` to validate `qa-testing-blueprints` M43/M44 contracts (`.agents/schemas/*.schema.json`, `diagnose-session` `schema_version: "1.0.0"`, deterministic SARIF 2.1.0 `partialFingerprints`, and opt-in `qa-11x doctor --fleet-lock`) while verifying exact `20/20` canonical MCP tools (`mcp_tools_catalog_sha256`).
- [ ] Certify the complete 9-repository QA-11X ecosystem (`qa-testing-blueprints`, all 6 satellites at `v1.0.0`, `qa-11x-website`, and `qa-11x-lab`) end-to-end via `./harness/run-lab.sh all`, `./harness/run-lab.sh benchmark-selftest`, `./harness/run-lab.sh ecosystem`, and `./harness/run-lab.sh clean` under strict local sovereignty (`QA-GIT-GATE-01`).

**Exit Criteria:** `100%` pass across `verify-all`, `benchmark-selftest`, `verify-ecosystem`, and `--with-live-hub` with clean `/tmp/qa-11x-sandbox/` teardown and zero host runtime dependencies.

---

## 🧪 Laboratory Design

### Embedded Satellite Labs Standard (6/6 — Zero Separate `-lab` Repos)

- **Zero proliferation:** Each of the 6 satellite repositories (`qa-11x-fleet-sync`, `qa-11x-ci-adapters`, `qa-11x-compliance-bundle`, `qa-11x-hub`, `qa-11x-ui`, `qa-11x-bench`) hosts its own embedded laboratory under `tests/lab/` (`fixtures/{virgin,nominal,degraded}/`, `mutants/`, `verify_lab.{py,mjs}`) instead of spawning 6 separate `*-lab` repositories.
- **Fast offline contract (`< 60s`):** Every satellite exposes `make qa-lab` running strictly offline (`--rm --restart=no --network none --cap-drop=ALL --security-opt=no-new-privileges:true`, `QA_MAX_CONCURRENT_CONTAINERS=1`) over read-only fixtures copied to `/tmp`, verifying trimodal behavior (Virgin / Nominal / Degraded), domain-specific negative mutants, and Zero-Footprint.
- **Separated heavy profiles:** Browser accessibility checks live in `make qa-lab-e2e` (`qa-11x-ui`, `qa-11x-bench` replacing `ipc: host` with `shm_size: "1gb"`), and multi-service database isolation lives in `make qa-lab-live` (`qa-11x-hub` Compose with `internal: true` and `QA_OFFLINE=1` for PostgreSQL 17 `NOBYPASSRLS` RLS and WORM checks).

### Cross-Repo E2E Harness (`scenarios/23-ecosystem-e2e-golden` & `run-lab.sh ecosystem`)

- **Host-orchestrated Rule Zero:** `./harness/run-lab.sh ecosystem` runs sequential single-container steps from host Bash (never mounting `/var/run/docker.sock` inside any container), mounting all 9 sibling repositories `:ro` and exchanging artifacts exclusively through `/tmp/qa-11x-sandbox/ecosystem/<run>/bus/`.
- **E2E-01 (`golden-chain-offline`, 8 stages, `< 90s`):** (1) `qa-11x` CLI + `generate_pr_verdict.py` + `diagnose-session` on sandboxed `23-ecosystem-e2e-golden` -> (2) `qa-11x-fleet-sync` `export-lock` -> (3) `qa-11x-ci-adapters` `sarif_to_ci.py` + `validate_adapters.py` -> (4) `qa-11x-compliance-bundle` deterministic double `build --repo :ro` + `verify` (`0` source-code lines) -> (5) `qa-11x-hub` `hub_ingest_client.py --dry-run` + domain validators (plus opt-in `--with-live-hub`) -> (6) `qa-11x-ui` live MCP stdio `open_qa11x_studio` + `app_*` loaders `:ro` -> (7) `qa-11x-bench` `validate` + `ingest` + `build-site` (`$0`) -> (8) `qa-11x-website` `sync-leaderboard.mjs --from-bench` + offline SSG build verifying `index_sha256`, `0 v-html`, and `0 <form>`.
- **E2E-02 (`adversarial-chain-fail-closed`):** Injects tampered attestations, `SEC-06` SARIF `snippet`/secret payloads, `status: "rejected"` suppressions, uncertified/drifted `fleet.lock.json`, corrupted `bundle-manifest.json`, and falsified `results.json` metrics, asserting `rc != 0` at every stage and `0` mutations across all 9 `:ro` repositories.
- **Opt-in Agentic A/B Suite:** Live LLM runs in [`benchmarks/agentic/README.md`](benchmarks/agentic/README.md) remain strictly opt-in; default lab gates execute `benchmark-selftest` (`12/12` tasks) offline at `$0` API spend.

---

## 🔗 Integration Contracts & Non-Regression

| Contract / Artifact | Owner | Consumers | `schema_version` | Compatibility & E2E Assertion |
| :--- | :--- | :--- | :---: | :--- |
| `runs/*/results.json` | `qa-11x-lab` | `qa-11x-bench` | `"1.2.0"` | 64-hex `arm_fingerprints`, root `selftest_passed`, `started_at`, `runs_per_task` (`runs_per_cell` alias), `runner` `claude\|codex\|custom`. |
| `pr_verdict_attestation.json` | `qa-testing-blueprints` | `hub`, `compliance-bundle`, `ui`, `ci-adapters` | `1` (int) | Frozen v1 canonical JSON + HMAC; `manifest_sha256: str\|null` verified on consumer repos without `manifest.json`. |
| `*.sarif` (`.agents/{artifacts,.cache/sarif}`) | `qa-testing-blueprints` | `ci-adapters`, `compliance-bundle`, `hub`, `ui` | `"2.1.0"` | Unified 4-level severity precedence, deterministic `partialFingerprints`, ignore `status: "rejected"`, `--strip-snippets` + `SEC-06` gate. |
| `diagnose-session` (`case.json` / `--json`) | `qa-testing-blueprints` | `qa-11x-ui` | `"1.0.0"` | Additive wrapper `{schema_version, redact, report}` read from `.agents/.cache/forensics/case.json` and `.agents/artifacts/`. |
| `dist/fleet.lock.json` | `qa-11x-fleet-sync` | `hub`, `compliance-bundle`, `ci-adapters`, `core` (`doctor`) | `"1.0"` | `fleet-sync` schema is single source of truth; remains `certified: true` after `rotate --apply`. |
| `ci_gate_result.json` | `qa-11x-ci-adapters` | `compliance-bundle`, `hub`, `ui` | `"1.0.0"` | Properly escaped JSON emitted by Python stdlib (zero raw `printf`). |
| `bundle-manifest.json` / `oscal-assessment-results.json` / `provenance.intoto.jsonl` | `qa-11x-compliance-bundle` | `hub` (manifest only), auditors | `1` / `1.1.3` / in-toto v1 | Bit-for-bit deterministic (`mtime=0`), OSCAL `1.1.3` with `back-matter`, zero source code. |
| `results/index.json` -> `dist/leaderboard.json` | `qa-11x-bench` | `qa-11x-website` | `"1.0.0"` | Offline build-time consumption verified by `index_sha256`, unbiased `pass^k`, zero runtime fetch. |

**Mandatory v0.1.0 Non-Regression Matrix (`R1`–`R6`, enforced in `E2E-01` & `E2E-02`):**

- **R1 (`manifest_sha256: null`):** Consumer repos without `manifest.json` produce `pr_verdict_attestation.json` accepted by `qa-11x-hub` (`0` HTTP 422 errors).
- **R2 (`fleet.lock.json` post-`rotate`):** `qa-11x-fleet-sync` preserves `certified: true` after `rotate --apply`, and `qa-11x-hub` ingests the real lockfile directly.
- **R3 (`diagnose-session` `{report}`):** `qa-11x-ui` live MCP stdio reads `.agents/.cache/forensics/case.json` (`schema_version: "1.0.0"`) read-only and verifies `attestation_sha256` and `_meta.ui.csp`.
- **R4 (`results.json` `1.2.0` 64-hex):** `qa-11x-bench` ingests real `qa-11x-lab` output directly; `E2E-02` rejects truncated 16-hex fingerprints and falsified `declared_metrics`.
- **R5 (`sbom.cyclonedx.json` + `calm.json`):** `qa-11x-compliance-bundle` discovers both `sbom.cyclonedx.json` and `*.cdx.json`, emits valid OSCAL `1.1.3` with `back-matter`, and embeds `0` lines of source code.
- **R6 (Unified SARIF 2.1.0 + `SEC-06`):** All 4 consumers classify `CRITICAL|HIGH|MEDIUM|LOW` identically, never hide `status: "rejected"` suppressions, and block `snippet`/secret leakage (`SEC-06`).

---

## 🚫 Out of Scope / Non-Goals

- **Zero separate `*-lab` repositories:** Satellite laboratories stay embedded under `tests/lab/` inside each satellite repo; `qa-11x-lab` owns core ground-truth scenarios (`01`–`22`), opt-in agentic benchmarks, and cross-repo E2E (`23-*`).
- **Zero `/var/run/docker.sock` inside containers:** Strictly forbidden by Rule Zero (VETO #2); all multi-container orchestration executes sequentially from host Bash.
- **Zero mandatory paid LLM calls:** All default suites (`all`, `benchmark-selftest`, `ecosystem`) run `100%` offline at `$0` API spend.
- **Zero mutation of `scenarios/01`–`22`:** Existing ground-truth scenarios remain immutable; ecosystem E2E uses dedicated `scenarios/23-ecosystem-e2e-golden/`.
- **Zero new canonical MCP tools or dedicated CI/lab Docker images:** Core remains locked at `20` canonical tools (`mcp_tools_catalog_sha256`), and all steps reuse existing `@sha256:` pinned `sinfallas/*` and Playwright images.
- **Zero auto-`git push` or remote deployment automation:** Local sovereignty (`QA-GIT-GATE-01`) applies unconditionally across `qa-11x-lab` and every ecosystem E2E stage.
- **Deferred post-v1.0 benchmark extensions:** Native `gemini` CLI driver in `benchmarks/agentic/run.mjs` (use `--runner custom` + `model` until implemented), `B=10000` PCG32 bootstrap, Holm-Bonferroni/McNemar adjustments, and Inspect/JSONL exporters remain out of scope for `v0.2.0`–`v1.0.0`.
