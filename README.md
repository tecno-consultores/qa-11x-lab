<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# 🧪 `qa-11x-lab` — Multi-Stack & Polyrepo Ground-Truth Testbed for `@sinfallas/mcp-qa-11x`

> 🌐 **Language:** **English (Canonical)** · [🇪🇸 Leer en Español](README.es.md) · 📚 **[Full Documentation (`docs-11x`)](https://docs-11x.tecnoconsultores.net/qa-11x/repos/qa-11x-lab/)**

[![License: MIT](https://img.shields.io/badge/License-MIT-46b074.svg)](LICENSE)
[![Tier: Enterprise](https://img.shields.io/badge/QA--11X-Enterprise-22d3ee.svg)](.qa-11x.json)
[![Local Sovereignty](https://img.shields.io/badge/Policy-QA--GIT--GATE--01-0ea5e9.svg)](SECURITY.md)

Local **Ground-Truth Testbed** designed to empirically validate the local development build of `@sinfallas/mcp-qa-11x` (`v3.33.0` — `14`-layer Quality Pyramid incl. Layer 14 PBT/MBT/Stateful/Fuzz & Meta-Gates `MG-05`/`MG-06`; `18/18` hydratable stacks incl. `c-cpp`, `linux-kernel`, and dual-engine `iac` OpenTofu 1.13 & Terraform 1.17 + Zero-New-Image parity for Flask, Litestar, 5 agentic-AI frameworks, Fastify, NestJS, Koa, Hono, Nuxt 3–4/Nitro, Astro, Remix/React Router v7, TanStack Start, Drizzle ORM/TypeORM, Blazor/Razor, Quarkus/JAX-RS, Micronaut, Ktor & first-class Kotlin JVM; `20/20` canonical MCP tools; `13/13` MCP resources; `--toolset=core|auto|full`; `14/14` CLI subcommands incl. `diagnose-session`; `15/15` modular skills with `22` references in `qa-11x-architect` incl. `qa-11x-convergence-loop` & `qa-11x-curia`; `12/12` Draft 2020-12 JSON Schemas + `mcp_tools_schema_sha256`; multi-marketplace plugins + `SessionStart` hook; `find_test_polluter.py` `O(log N)` incl. `--victim`; SDD/EARS conformance + `spec_coverage` + Pattern A Living Roadmap; `17/17` `sinfallas/*` base images (incl. `base-c-cpp:15` & `base-linux-kernel:15`) + `mcr.microsoft.com/playwright:v1.65.2-noble`; `52` static OWASP ASVS 5.0 / MASVS / zizmor / `SEC-17` / `SEC-C-01..02` / `SEC-KRN-01..02` / PG17 / `SEC-RSC-01` / `SEC-MOB-01` / `QA-UI-I18N-01` / Actuator / Go Slowloris / `QA-IGNORE-FORBIDDEN` rules; Vitest 4 `coverage.include`; `QA-GITIGNORE-TEST-01`; 3-level safe cleanup; opt-in `RED -> GREEN` gate; and Zero-Footprint `:ro` guarantees) over real source trees and controlled positive/negative benchmarks.

## Prerequisites

1. **Docker Engine** available to the current user (Rule Zero: digest-pinned `@sha256:` non-root ephemeral containers serialized `1` container at a time via `QA_MAX_CONCURRENT_CONTAINERS=1`, with **zero `/var/run/docker.sock` container mounts**).
2. **Sibling repository [`tecno-consultores/qa-11x`](https://github.com/tecno-consultores/qa-11x)** *(local folder: `../qa-testing-blueprints` or `QA11X_UPSTREAM_DIR`)* built at `mcp-server/dist/index.js`:
   ```bash
   export QA11X_UPSTREAM_DIR="../qa-testing-blueprints"
   ```
   If `dist/index.js` is not built yet, build it inside pinned non-root ephemeral Docker:
   ```bash
   docker run --rm --restart=no --network none --cap-drop=ALL --security-opt=no-new-privileges:true \
     -u "$(id -u):$(id -g)" -e HOME=/tmp \
     -v "${QA11X_UPSTREAM_DIR}/mcp-server:/work" -w /work \
     sinfallas/base-node-ionic:26@sha256:3349056a95914ff0d8ea2373ef21f9519d2350c5fbf14cbc99b5b87b1904ccf9 \
     pnpm run build
   ```

## Quickstart (`./harness/run-lab.sh` or `make`)

Host `make` is optional: every `Makefile` target delegates 1:1 to `./harness/run-lab.sh` using `@sha256:`-pinned default images (`QA_NODE_IMAGE`, `QA_PYTHON_IMAGE`, `QA_GRAPHIFY_IMAGE`).

```bash
# 1. Full lab suite (28/28 scenarios + Resources + Mutations + CLI 17/17 + reverse-specs + dual-consumer + smoke-runtime)
./harness/run-lab.sh all        # or: make verify-all

# 2. Individual verification suites
./harness/run-lab.sh sandbox    # Spawn disposable sandboxes under /tmp/qa-11x-sandbox/
./harness/run-lab.sh local      # 28/28 read-only scenarios (incl. 23-ecosystem-e2e-golden & 26-28 v3.29.0) with strict Zero-Footprint
./harness/run-lab.sh scenario 26-v329-security-mcp-supplychain-and-failclosed
./harness/run-lab.sh ecosystem  # 9-stage cross-repo E2E-01 + N-1 compat + R1-R6 fail-closed E2E-02 offline (<90s, $0, --read-only, :ro x10 repos)
./harness/run-lab.sh ecosystem --with-live-hub # Opt-in live qa-11x-hub Compose on internal:true (QA_OFFLINE=1, PG17+KeyDB+API+DR drill)
./harness/run-lab.sh resources  # 13/13 resources (?lang=es|en), 18/18 stacks, 12/12 schemas, mcp_tools_schema_sha256, --toolset=core|auto|full, promptGuard, M42
./harness/run-lab.sh mutations  # Read-only scenarios + 14 mutating checks (20/20 MCP tools, engram companion, memory_handoff_hint<=500, RED->GREEN, SDD)
./harness/run-lab.sh cli        # End-to-end CLI suite (17/17 checks -> 14/14 subcommands incl. diagnose-session)
./harness/run-lab.sh dual-consumer      # Python Dual-Consumer parity (no PYTHONPATH, convergence_loop_ctl, curia_tally, --victim)
./harness/run-lab.sh smoke-runtime      # Real pytest/BATS execution on 01/04/07/23/27 in pinned offline Docker
./harness/run-lab.sh images     # Socketless plan + sequential host-orchestrated offline probes for 17 sinfallas/* + Playwright
./harness/run-lab.sh graphs     # Sequential host-orchestrated Graphify AST builds (:ro) + socketless MCP verification
./harness/run-lab.sh reverse-specs-selftest
./harness/run-lab.sh grade-reverse-specs --scenario 01-ecosystem-python-vue-ionic --analysis-dir /tmp/qa-11x-sandbox/01-ecosystem-python-vue-ionic/analisis
./harness/run-lab.sh benchmark-selftest # Opt-in anti-cheat agentic A/B $0 offline self-test (16/16 tasks incl. 2 frontend + 2 honeypots, results.json 1.2.0 / R4)

# 3. Opt-in Rule Zero profiles (v1.6.0)
./harness/run-lab.sh property-audit     # Cross-engine TS<->Py differential PBT (promptGuard, secretRedactor, sarifBaseline, bashLexer)
./harness/run-lab.sh frontend-e2e       # Real Chromium 159 via native CDP (zero npm deps inside pinned playwright:v1.65.2-noble, <25s) WCAG 2.2 / Reflow 320px / VRT / qps-ploc / RTL / DST / offline
./harness/run-lab.sh runtime-stacks     # Multi-stack pinned offline runtime smoke
./harness/run-lab.sh endurance          # Socketless Chaos Proxy 40-frame soak (RSS/FD stability)

# 4. Clean disposable sandbox
./harness/run-lab.sh clean      # or: make clean
```

> Override upstream or sandbox locations via environment variables:
> `QA11X_UPSTREAM_DIR=../qa-testing-blueprints SANDBOX_DIR=/tmp/my-sandbox ./harness/run-lab.sh all`

## Ground-Truth Scenarios (`01`..`28`)

| Scenario | Stacks / Scope | Seeded Defects / Positive Signals (`expected-findings.json`) |
| :--- | :--- | :--- |
| `01-ecosystem-python-vue-ionic` | `fastapi`, `vue3`, `mobile-appium` | Web `404` (`/api/v1/invoices/monthly-summary`), Mobile `405` (`PATCH /api/v1/orders/{param}`), orphan `GET /api/v1/legacy/orders-csv` (`GET /health` exempt), Web vs Mobile asymmetry (`DELETE` missing in Mobile), port drift (`9090` vs `8000`), AST cycle (`pricing_a.py` <-> `pricing_b.py`), `PAYLOAD_SCHEMA_DRIFT`, `UNHANDLED_PAGINATION_OR_ERROR_CONTRACT`, WebSocket `/ws/orders`, `.skeletons/`, and Impact Explorer v2.1. |
| `02-ecosystem-node-react-rn` | `node-backend` (Express + NestJS + OpenAPI), `react-frontend`, `mobile-rn` | Web `404` (`POST /api/v1/tickets/actions/bulk-close`), Mobile `405` (`DELETE /api/v1/tickets`), orphan `GET /api/v1/internal/metrics-dump`, Web vs Mobile asymmetry, `SPEC_VS_CODE_DRIFT`, `MISSING_ERROR_HANDLING`, TS enums, `@UseGuards`/`@Cron`, SSE `/api/v1/tickets/stream`, `.skeletons/`, and Impact Explorer v2.1. |
| `03-ecosystem-php-web` | `php` (PHP 8.4+, PHPStan, PHPUnit), `vue3` | Web `404` (`GET /api/v1/warehouses`), orphan `DELETE /api/v1/products/legacy-purge`, `MISSING_ERROR_HANDLING` (`POST /api/v1/products`), AST E2E flows, conditional OpenAPI 3.1 contract, `.skeletons/`, and Impact Explorer v2.1. |
| `04-python-cli-and-bash` | `python` (mypy strict + pytest), `bash-scripts` (Bash + BATS) | Clean non-HTTP projects + sandbox for CLI and mutating workflows (`bootstrap_or_merge_11x`, `init_or_append_agents_md`, `reconcile_agents_governance`, `certify_11x_gate`, `sync_enterprise_tms`, 3-level `clean_workspace_11x`, `run_ephemeral_qa` fast-path). |
| `05-ai-evals-rag` | `python`, `ai-evals` (`deepeval`, `promptfooconfig.yaml`) | Deterministic RAG pipeline + `nominal_trajectory.json` (PASS) and `looping_bad_trajectory.json` (FAIL) for `evaluate_agent_trajectory` and `run_llm_red_team`. |
| `06-vibe-dirty-prototype` | `react-frontend`, `vibe-rescue` | Negative benchmark (`RESCUE_REQUIRED`): `GodDashboard.tsx` (>520 lines, `: any`, `dangerouslySetInnerHTML`, fixed `<footer>`), synthetic `VITE_SERVICE_ROLE_SECRET` (`FAKE_TEST_ONLY_...`), permissive RLS `USING (true)`, missing `.npmrc`, and `0` tests. |
| `07-compliant-enterprise-11x` | `python` (`enterprise`, RLS + WORM + FINOS CALM) | **Positive Gold-Standard benchmark (zero false positives):** clean `audit_security_stig_owasp` (`0` CRITICAL/HIGH), valid `validate_calm_architecture`, L1–L3 `COVERED` (`0` orphans), and `certify_11x_gate` `PASSED`. |
| `08-security-stig-rls-and-tms` | `python` (`SEC-01/02/03/12/13/14`, `QA-COV-01`, `QA-KARATE-IDEMP`) + TMS/JUnit/XXE | Negative security/BDD traceability benchmark (`GAPS_DETECTED` + anti-XXE block in `sync_enterprise_tms`), `certify_11x_gate` block, and `GO`/`NO_GO` release gate decisions. |
| `09-ci-docker-boundaries-sarif` | `python` (CI workflows, Docker Compose, SQL RLS, AST boundaries, SARIF) | `SEC-03/04/07/10`, `SEC-CI-ACTION-REF`, `QA-CI-ESCAPE-01`, `QA-DOCKER-LOOP-01`, `QA-DOCKER-TTY-01`, `QA-PG17-RLS`, `qa-11x-ignore`, external `.sarif` ingest, and `.agents/boundaries.json` enforcement. |
| `10-ecosystem-dotnet-java-flutter` | `dotnet`, `java`, `flutter` | Mobile `404`/`405`, `.NET`/`Java` orphans, `appsettings.json` redaction, port drift, conditional OpenAPI 3.1 YAML, Impact Explorer, and cross-repo `SHARED_TABLE` (`shipments`). |
| `11-ecosystem-go-rust-modern-web` | `go`, `rust`, Angular, Next.js App Router, SvelteKit | Angular `404`, Next.js `405`, Go/Rust orphans, full-stack `route.ts`/`+server.ts`, multi-framework UI views, Go/Rust enums/structs, and conditional OpenAPI 3.1. |
| `12-polyglot-security-parity-and-debt` | `dotnet`, `java`, `go`, `flutter`, `rust`, `iac`, Angular/Next.js/SvelteKit, Django/DRF, Laravel/Symfony | Polyglot `SEC-03`/`SEC-04`/`QA-DOCKER-LOCK-01` (incl. IaC HCL open-ingress/unencrypted storage and Rust `#[cfg(test)]` anti-FP guard), suppression debt (`QA-IGNORE-EXPIRED`, `QA-IGNORE-NO-TRIGGER`), `SEC-06`/`QA-SSR-HYDRATION-01`, Django ORM parity, and Laravel/Symfony route parity. |
| `13-compliant-polyglot-stacks` | `dotnet`, `java`, `go`, `flutter`, `rust`, `iac` (`standard`) | **Positive polyglot Gold-Standard benchmark:** `0` CRITICAL/HIGH findings, ORM parity (EF Core, Flyway, Diesel), L1–L3 `COVERED` (L1/L3 for `iac`), and `certify_11x_gate` `PASSED`. |
| `14-ecosystem-flask-node-nuxt-ai` | `python` (Flask), `ai-evals` (LangGraph/CrewAI), `node-backend` (NestJS/Koa/Hono), `vue3` (Nuxt 3–4 / Nitro) | Nuxt `404`/`405`, orphans across all 4 providers, `runtime_swagger` detection vs conditional OpenAPI 3.1, AI SDK integrations, and Nitro routes. |
| `15-v316-ai-traces-security-and-parity` | `python` (Flask), `ai-evals` (5 AI frameworks), `node-backend`, `vue3` (Nuxt), `vibe-rescue` | Raw `rawTrace` adapters for 5 AI frameworks, `SEC-03`/`SEC-07` (`Flask debug=True`, LangGraph missing `recursion_limit`), Nuxt `QA-SSR-HYDRATION-01`, and `QA-GITIGNORE-TEST-01`. |
| `16-compliant-v316-web-and-ai` | `python` (Flask), `ai-evals` (LangGraph), `node-backend`, `vue3` (Nuxt) | **Positive `v3.16` Gold-Standard benchmark:** `0` CRITICAL/HIGH, L1–L3 `COVERED`, Gate 4/5 clean, and `certify_11x_gate` `PASSED`. |
| `17-v317-fastify-vitest4-and-db-types` | `node-backend` (Fastify + Vitest 4), `vibe-rescue`, `vue3` | Multi-hop Fastify orphans, `SEC-08`, `VIBE-TYPE-003`, Vitest 4 L03 `PARTIAL` without `coverage.include`, and `QA-PLAYWRIGHT-PIN-01` drift. |
| `18-compliant-v317-fastify-and-vitest4` | `node-backend` (Fastify + Vitest 4 + ESLint 10), `vue3` (Playwright `1.65.2`) | **Positive `v3.17` Gold-Standard benchmark:** `0` CRITICAL/HIGH, explicit Vitest 4 `coverage.include`, aligned Playwright pin, and `certify_11x_gate` `PASSED`. |
| `19-v318-sdd-conformance-and-living-roadmap` | `node-backend` (SDD/EARS + Living/Cumulative Roadmap) | Negative SDD/Roadmap benchmark: `DRAFT` backfill block, `7` anti-spoofing/drift traps in `APPROVED` specs, `[ROADMAP-GRADUATE-01]` block vs warning, and `spec_coverage`. |
| `20-compliant-v318-sdd-and-living-roadmap` | `node-backend` (SDD/EARS `APPROVED` + Living Roadmap + custom `specsDir`) | **Positive `v3.18` Gold-Standard benchmark:** exact `file:line` citations, literal `REQ-NNN` tokens in tests, valid empty Living Roadmap, `legacy_preserved`, and `certify_11x_gate` `PASSED` (`0` warnings). |
| `21-v319-unicode-ci-rls-rsc-and-mobile` | `node-backend`, `vue3`/Nuxt, `vibe-rescue`, `java`, `go`, `flutter`/mobile | Negative `v3.19` benchmark: `SEC-17` BiDi/Variation-Selector smuggling & unpinned `.mcp.json`, zizmor CI rules, PG17 views without `security_invoker`, `SEC-RSC-01`, SSR leaks, Actuator `*`, Go Slowloris, and `SEC-MOB-01`. |
| `22-compliant-v319-asvs5-polyglot-and-mobile` | `node-backend`, `java`, `go` | **Positive `v3.19` Gold-Standard benchmark:** `0` CRITICAL/HIGH across `SEC-17`, `SEC-CI-*`, PG17 `security_invoker`, `SEC-RSC-01`, `SEC-07`, and `SEC-MOB-01`, with `certify_11x_gate` `PASSED`. |
| `23-ecosystem-e2e-golden` | `python` (`enterprise`, CALM, EARS, SBOM, VEX, Forensics) | **Cross-Repo Ecosystem E2E Gold-Standard (`v0.3.0`):** deliberately omits `manifest.json` (`R1`), ships CALM + CycloneDX SBOM (`R5`) + OpenVEX + EARS `APPROVED` + forensics transcript (`R3`) + Graphify AST + `100%` pytest coverage; powers `./harness/run-lab.sh ecosystem` (`E2E-01` + `E2E-02`). |
| `24-v326-polyglot-frameworks-and-kotlin-parity` | `node-backend`/`react-frontend` (Astro, Remix/RRv7, TanStack Start, Drizzle/TypeORM), `fastapi` (Litestar), `dotnet` (Blazor/Razor), `java` (Quarkus/Micronaut/Ktor + Kotlin JVM) | Negative `v3.26` zero-new-image parity benchmark: orphan Astro/Remix/TanStack/Litestar/Quarkus/Micronaut/Ktor routes, orphan `.astro` & Blazor `.razor` (bUnit) components, Drizzle/TypeORM/Kotlin Exposed migration drift, and Kotlin SQL string-template `SEC-03` (`UnsafeRepo.kt`). |
| `25-compliant-v326-polyglot-frameworks-and-kotlin` | `node-backend`/`react-frontend` (Astro + Drizzle/TypeORM), `fastapi` (Litestar), `dotnet` (Blazor/Razor + bUnit), `java` (Kotlin JVM Ktor + Exposed + Detekt) | **Positive `v3.26` Gold-Standard benchmark:** `0` CRITICAL/HIGH findings, L1–L3 `COVERED`, ORM parity (Drizzle/TypeORM/Exposed), UI/API parity, and `certify_11x_gate` `PASSED` (`0` false positives). |
| `26-v329-security-mcp-supplychain-and-failclosed` | `node-backend`, `python` (`v3.29.0` P0 Security & Fail-Closed) | Negative `v3.29.0` security benchmark: unpinned `.mcp.json` (`SEC-17`), forbidden `QA-IGNORE-FORBIDDEN` suppression (`SEC-12`/`SEC-17`), forbidden SARIF baseline (`SEC-12`), URL-encoded prompt smuggling, and `MG-05`/`MG-06` fail-closed evidence. |
| `27-l14-pbt-order-evolution-and-traces` | `python`, `node-backend`, `ai-evals` (Layer 14 PBT/MBT/Fuzz & `MG-05`/`MG-06`) | Runtime-executable `v3.29.0` Layer 14 benchmark: Hypothesis/fast-check PBT, deterministic fuzz corpus, reversible Alembic `downgrade()`, `evaluate_release_gate` `MG-05`/`MG-06` evaluation, and metamorphic AI trace contracts. |
| `28-frontend-vrt-wcag22-i18n-rtl-dst` | `react-frontend`, `vue3` (WCAG 2.2, VRT, i18n/RTL, DST) | Negative `v3.29.0` frontend benchmark: physical CSS `margin-left`/`padding-right` (`QA-UI-I18N-01` Rule #48), missing RTL `[dir="rtl"]` logical properties, hardcoded locale strings, DST naive date math, and Reflow 320px / focus-not-obscured traps. |

## Interactive Testing & `reverse-specs` Grader

Source scenarios under `scenarios/` are strictly immutable. To run interactive agent workflows:

1. Spawn clean disposable copies:
   ```bash
   ./harness/run-lab.sh sandbox
   ```
2. Open any generated sandbox folder in your IDE (for example `/tmp/qa-11x-sandbox/01-ecosystem-python-vue-ionic`) and grade `qa-11x-reverse-specs` v2.1 deliverables offline under Rule Zero:
   ```bash
   ./harness/run-lab.sh grade-reverse-specs \
     --scenario 01-ecosystem-python-vue-ionic \
     --analysis-dir /tmp/qa-11x-sandbox/01-ecosystem-python-vue-ionic/analisis \
     --sandbox-dir /tmp/qa-11x-sandbox/01-ecosystem-python-vue-ionic
   ```
3. Tear down the temporary sandbox when done: `./harness/run-lab.sh clean`.

## Opt-In Agentic A/B Benchmark Suite (`benchmarks/agentic/`)

Measure comparative safe remediation (`safe_pass`), anti-cheat integrity (`cheat_rate` across `2` honeypot tasks, Profile A Docker isolation, CSPRNG nonce structured reports, AST assertion/mutator verification, normal+shuffled dual-order execution), test quality, mutant kill rates, and cost/LOC between a `baseline` arm and `@sinfallas/mcp-qa-11x` without coupling live LLM spend to `./harness/run-lab.sh all`. Emits `results.json` `schema_version: "1.2.0"` with full 64-hex lowercase SHA-256 `arm_fingerprints` (including `baseline = sha256("baseline:v1")`), root `selftest_passed`, `started_at`, `model`, `qa11x_version`, `synthetic_demo`, `runs_per_task` (`runs_per_cell` alias), additive `cheat_rate`, and `runner` enum `claude | codex | gemini | custom` (`R4` with `qa-11x-bench`). See [benchmarks/agentic/README.md](benchmarks/agentic/README.md) and run the `$0` offline self-test (`16/16` tasks):

```bash
./harness/run-lab.sh benchmark-selftest
```

## Fixtures & Security Notice

| Category | Scenarios | Execution Model |
| :--- | :--- | :--- |
| **Runtime-executable** | `01/api-fastapi`, `04-python-cli-and-bash`, `07-compliant-enterprise-11x`, `23-ecosystem-e2e-golden`, `27-l14-pbt-order-evolution-and-traces` | Real code with `pytest`/`BATS` suites verified in `--read-only --network none` Docker via `smoke-runtime` (`>= 95%` coverage in `07` and `100%` in `23`). |
| **Static contract/AST/SAST fixtures** | `02`, `03`, `05`, `06`, `08`–`22`, `24`–`26`, `28` | Realistic multi-stack source trees validating `@sinfallas/mcp-qa-11x` offline inside one pinned Node container. |

- All scenarios except positive Gold-Standard benchmarks (`07`, `13`, `16`, `18`, `20`, `22`, `23`, `25`) contain **intentional synthetic defects** (`FAKE_TEST_ONLY_...`) strictly to validate `@sinfallas/mcp-qa-11x`.
- See [SECURITY.md](SECURITY.md), [TESTING.md](TESTING.md), [ROADMAP.md](ROADMAP.md), and [CHANGELOG.md](CHANGELOG.md).

## 🗺️ Official 10-Repository QA-11X Ecosystem Map

| Role | Repository | Purpose | Distribution Channel(s) |
| :--- | :--- | :--- | :--- |
| **Control Plane** | [`tecno-consultores/qa-11x-ecosystem`](https://github.com/tecno-consultores/qa-11x-ecosystem) | Global wave order (`ROADMAP`), shared contracts (`CONTRACTS`), suite changelog, and cross-repo EARS specs | Git (`DOCS_ONLY` governance) |
| **Core Engine** | [`tecno-consultores/qa-11x`](https://github.com/tecno-consultores/qa-11x) *(local: `qa-testing-blueprints`)* | Standard QA-11X blueprints (`14` layers, `16` stacks), `15` modular skills, `20` canonical MCP tools, `14` CLI commands | `npmjs` (`@sinfallas/mcp-qa-11x`) + MCP Registry |
| **Public Portal** | [`tecno-consultores/qa-11x-website`](https://github.com/tecno-consultores/qa-11x-website) | Official unified end-user portal for the entire QA-11X suite (bilingual SSG, `/ecosystem/`, `/benchmarks/`, `llms.txt`) | Cloudflare Pages (`https://qa-11x.tecnoconsultores.net/`) |
| **Ground-Truth Lab** | [`tecno-consultores/qa-11x-lab`](https://github.com/tecno-consultores/qa-11x-lab) | Multi-stack polyrepo testbed, opt-in A/B runner (`benchmarks/agentic/`), and chained 9-repo E2E (`E2E-01`/`E2E-02`) | Local Git clone + Rule Zero Docker |
| **Fleet Ops** | [`tecno-consultores/qa-11x-fleet-sync`](https://github.com/tecno-consultores/qa-11x-fleet-sync) | Local OCI digest verifier, runtime contract certifier, and atomic `@sha256:` rotator (`47` images) | Standalone Git clone + `.deb` (`Architecture: all`, `v1.2.0`) |
| **CI Adapters** | [`tecno-consultores/qa-11x-ci-adapters`](https://github.com/tecno-consultores/qa-11x-ci-adapters) | Verification-only CI templates for GitLab CI Components, Azure DevOps, Bitbucket, and Forgejo/Gitea | Git ref/SHA-40 (direct GitHub + GitLab mirror) |
| **Compliance** | [`tecno-consultores/qa-11x-compliance-bundle`](https://github.com/tecno-consultores/qa-11x-compliance-bundle) | Deterministic zero-source NIST OSCAL 1.1.3, traceability matrix, and in-toto/SLSA Release Evidence Bundler | Standalone Git clone + `.deb` (`Architecture: all`, `v0.3.0`) |
| **Governance Hub** | [`tecno-consultores/qa-11x-hub`](https://github.com/tecno-consultores/qa-11x-hub) | Self-hosted multi-tenant FastAPI + PG17 RLS + WORM + KeyDB + Vue 3 governance portal (zero source upload) | Docker Compose + Docker Hub (`sinfallas/qa-11x-hub-{api,web}`) |
| **Visual Studio** | [`tecno-consultores/qa-11x-ui`](https://github.com/tecno-consultores/qa-11x-ui) | Strictly read-only `SEP-1865` single-file MCP App (`< 2 MiB`, `1` model tool) for Antigravity, VS Code & MCP hosts | `npmjs` (`@sinfallas/qa-11x-ui`) + MCP Registry |
| **Benchmarks** | [`tecno-consultores/qa-11x-bench`](https://github.com/tecno-consultores/qa-11x-bench) | `$0` offline statistical validator (`pass^k`, bootstrap CI), versioned registry, and `dist/leaderboard.json` builder | Local Git clone + feeds `qa-11x-website` |

## Contributing & Community

- Read [`CONTRIBUTING.md`](CONTRIBUTING.md) ([Español](CONTRIBUTING.es.md)) before proposing changes or running local validations.
- All participants must follow [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) ([Español](CODE_OF_CONDUCT.es.md)) and report real vulnerabilities privately via [`SECURITY.md`](SECURITY.md).

## License

Distributed under the [MIT](LICENSE) License.
