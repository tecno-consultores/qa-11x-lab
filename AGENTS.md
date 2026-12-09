# AGENTS.md — QA 11X Ground-Truth Testbed (`qa-11x-lab`)

## 1. Repository Purpose
`qa-11x-lab` is a local multi-stack, polyrepo Ground-Truth Testbed for validating `@sinfallas/mcp-qa-11x` (`v3.19.0`, compiled locally from `QA11X_UPSTREAM_DIR`) across all `15/15` stacks (plus Zero-New-Image parity for Flask, 5 agentic AI frameworks, Fastify, NestJS, Koa, Hono HTTP/OpenAPI, and Nuxt 3–4 / Nitro), `20/20` MCP tools, `13/13` MCP resources (`?lang=es|en`), `--toolset=core|auto|full`, `13/13` CLI subcommands, `13/13` modular skills (incl. `qa-11x-spec-driven` SDD/EARS conformance & Pattern A Living Roadmap), `45` static scanner rules (OWASP ASVS 5.0, MASVS, `SEC-17` Unicode/MCP Anti-Rug-Pull `mcp_tools_catalog_sha256`, zizmor CI/CD, PG17 `security_invoker`, `SEC-RSC-01`, `SEC-MOB-01`, Spring Actuator/Go Slowloris), Vitest 4 `coverage.include`, `QA-PLAYWRIGHT-PIN-01` (`1.65.2`), `QA-GITIGNORE-TEST-01`, `13/13` certified `sinfallas/*` + Playwright Docker images, and interactive skills against real, executable source code, positive benchmarks, and intentionally seeded defects.

## 2. Strict Operating Rules for AI Agents
1. **Never mutate `scenarios/` during experiments:**
   - `scenarios/01-*`..`06-*`, `08-*`..`12-*`, `14-*`..`15-*`, `17-*`, `19-*`, and `21-*` contain **intentionally seeded Ground-Truth defects** (broken 404/405 consumer calls, orphan endpoints, Web vs Mobile asymmetries, `.env`/`appsettings.json` drift, circular AST imports, RLS/WORM/STIG/CI/Docker/polyglot/AI-agent/Flask/Fastify security defects, suppression debt, external SARIF + `boundaries.json` traps, XXE payloads, SSR hydration & Vibe-Rescue anti-patterns, Django/Laravel/Symfony/Flask/Fastify/NestJS/Koa/Hono/Nuxt parity traps, Vitest 4 `coverage.include`/`coverage.all` traps, Playwright pin drift, `QA-GITIGNORE-TEST-01` ignored-test traps, `v3.18` SDD/EARS spec-conformance & Living Roadmap traps, and `v3.19` Unicode/MCP/zizmor/PG17-view/RSC/MASVS/Actuator/Go-Slowloris traps).
   - `scenarios/07-compliant-enterprise-11x`, `scenarios/13-compliant-polyglot-stacks`, `scenarios/16-compliant-v316-web-and-ai`, `scenarios/18-compliant-v317-fastify-and-vitest4`, `scenarios/20-compliant-v318-sdd-and-living-roadmap`, and `scenarios/22-compliant-v319-asvs5-polyglot-and-mobile` are the **Gold-Standard positive benchmarks** (zero false positives across security, CALM/ORM/web/AI/Fastify/Vitest 4/Playwright/gitignore/SDD/Living Roadmap/ASVS 5.0/MASVS/PG17/RSC parity, pyramid L1–L3 + `spec_coverage`, and `certify_11x_gate`).
   - **Do NOT alter scenario code or defects** unless explicitly updating a scenario specification and its corresponding `expected-findings.json`.
   - Always generate disposable copies in `/tmp/qa-11x-sandbox/` via `./harness/run-lab.sh sandbox` (or `make sandbox`) before testing mutating workflows.
2. **Rule Zero (Ephemeral Non-Root Docker Only):**
   - Never install dependencies or run test runners directly on the host OS.
   - Use `./harness/run-lab.sh <all|local|mutations|resources|cli|images|graphs|clean>` (and `Makefile` targets which delegate to it inside `sinfallas/base-node-ionic:26` with `--rm --restart=no --network none -u $(id -u):$(id -g) -e HOME=/tmp`).
   - Serialize containers 1 at a time (`QA_MAX_CONCURRENT_CONTAINERS=1`).
3. **Local Upstream MCP Build Only:**
   - All harness checks connect over real `stdio` or CLI invocation to `${QA11X_UPSTREAM_DIR}/mcp-server/dist/index.js` (default `../qa-testing-blueprints`).
   - Never invoke `npx @sinfallas/mcp-qa-11x@latest` from this lab.
4. **Synthetic Secrets Only:**
   - Any secret seeded in `06-*`, `09-*`, `10-*`, `12-*`, `15-*`, or `21-*` MUST use clearly synthetic markers (`FAKE_TEST_ONLY_...`) that trigger local heuristics without matching real cloud/SCM token formats.
5. **Git Gate (`QA-GIT-GATE-01`):**
   - Run `./harness/run-lab.sh clean` before committing to ensure zero transient artifacts remain.
   - Perform local `git commit` only; **NEVER run `git push` automatically**.

## 3. Verification Harnesses & Interactive Sandbox Workflows
- `harness/run-lab.sh`: Host-independent Rule Zero Docker wrapper (`all`, `local`, `mutations`, `resources`, `cli`, `images`, `graphs`, `reverse-specs-selftest`, `clean`).
- `harness/verify-local-mcp.mjs`: Read-only scenarios (`01`..`22`, schema v2.1.0 OpenAPI 3.1 + Impact Explorer + polyglot/v3.16/v3.17/v3.18/v3.19 security, 5-framework raw AI traces, Fastify/Vitest 4/Playwright 1.65.2 + Gate 4/5 + `QA-GITIGNORE-TEST-01` parity, SDD/EARS conformance, `spec_coverage`, Living/Cumulative Roadmap + `warnings[]`, `SEC-17`/`SEC-CI-*`/`QA-PG17-RLS`/`SEC-RSC-01`/`SEC-MOB-01`/`SEC-07`/Vibe v3.19, and Gold-Standard compliant checks), `--with-resources`/`--resources-only`, `--with-mutations`/`--mutations-only`, `--all`, and `--with-graphs`.
- `harness/verify-mutations.mjs`: Exercises mutating/governance/architecture MCP tools cleanly on `/tmp/qa-11x-sandbox` (`20/20` total MCP tool coverage, `13/13` mutation suites incl. 7-stack `fetch_blueprint_bundle`, Go/Rust/Vitest 4 `bootstrap_or_merge_11x`, 3-level `clean_workspace_11x`, opt-in `RED -> GREEN` gate, `session_flight_recorder` `spec_path` anchoring, and full `v3.18` SDD + Living Roadmap lifecycle).
- `harness/verify-resources-and-toolsets.mjs`: Validates `13/13` MCP resources (`?lang=es|en`), `15/15` manifest stacks + `v3.18`/`v3.19` artifacts (`qa-11x-spec-driven`, `verify_spec_conformance.py`, `mcp_tools_catalog_sha256`), `--graduate`/`roadmapPolicy` in `roadmap-validator`, polyglot READMEs, invalid URI rejection, `--toolset=core|auto|full` (incl. `v3.17` M1 pure `LangGraph`/`CrewAI` detection), and `promptGuard` blocking (incl. Unicode Variation Selector `U+E0100..U+E01EF` smuggling) over `stdio`.
- `harness/verify-cli.mjs`: End-to-end CLI suite (`--help`, `--version`, `completion`, `mcp-config`, `doctor` incl. `mcp_tools_catalog`, `audit` JSON/SARIF/`--share`/`--badge`, `certify`, `blast-radius`, `tms-sync`, `quickstart`, `init-agents`, `reconcile-agents`, `upgrade`, `install-skill` verifying `13/13` skills incl. `qa-11x-spec-driven`, `uninstall` — `13/13` checks covering `13/13` canonical subcommands + polyglot/v3.16/v3.17/v3.18/v3.19 checks).
- `harness/verify-docker-images.mjs`: Offline non-root contract verifier across all `13/13` official `sinfallas/*` QA Docker images plus `mcr.microsoft.com/playwright` (`v1.65.2-noble` multi-arch digest).
- `harness/verify-reverse-specs-output.mjs`: Deterministic grader for agent-authored `qa-11x-reverse-specs` v2.0 `analisis/00..05-*.md` bundles (`--scenario <name> --analysis-dir <dir>` or `--self-test`).
- `benchmarks/agentic/`: Opt-in A/B agentic benchmark suite (`isolation.mjs`, `tasks.mjs`, `evaluator.mjs`, `compare.mjs`, `run.mjs`) with 8 surgical tasks derived from `scenarios/06`, `08`, `09`, `19`, and `21` (incl. `s19-sdd-ears-conformance` and `s21-pg17-view-rls-and-rsc`), strictly decoupled from `./harness/run-lab.sh all`; verify offline with `./harness/run-lab.sh benchmark-selftest`.

When exercising `qa-11x-reverse-specs` interactively against `/tmp/qa-11x-sandbox/01-ecosystem-python-vue-ionic`, verify Zero-Footprint (`git -C <subproject> status --porcelain`) and grade the deliverables with `harness/verify-reverse-specs-output.mjs`, then purge with `./harness/run-lab.sh clean`.

---

<!-- QA_11X_MCP_CONNECTOR_START -->
## 🤖 QA 11X Thin-Repo Connector (`@sinfallas/mcp-qa-11x`)

Project `qa-11x-lab` enforces **Standard QA-11X** (stacks: `php, mobile-appium`). Do NOT duplicate global skills/rules locally in `.agents/`.

- **Language Policy:** Interact, explain reasoning, and write commits/docs strictly in **Spanish** (keep AGENTS.md & .agents/** concise English).
- **Tier & Routing (`qa-11x-architect` + MCP `qa-11x`):** Announce `[QA-11X | Tier: <tier> | Path: <DOCS_ONLY|MICRO_CHANGE|FULL_11X>]` (`.qa-11x.json` v3; default `standard`; ask once if `!tierConfirmedByUser`/missing gov docs; `/plan` reads `<=80L`; sync `CHANGELOG`/`TESTING`/`ROADMAP` pre-commit). Paths: `DOCS_ONLY` (`0` Docker), `MICRO_CHANGE` (`<=3` files), `FULL_11X` (`/plan` + `session_flight_recorder`).
- **Gates:** (1) **Rule Zero** — tests/linters/migrations in non-root ephemeral Docker (`run_ephemeral_qa`/`make`, serialized 1 container at a time; zero parallel subagent `docker run`; `--rm --restart=no --network none` offline); (2) **AST-First & Objective Critique** — `inspect_ast_blast_radius` before edits, skip praise, verify premises; (3) **`QA-TEST-SYNC-01`** — co-evolve unit (`>=95%`), BATS & Karate; (4) **`QA-GIT-GATE-01`** — `certify_11x_gate`, local `git commit` only (NEVER auto-`git push`).
<!-- QA_11X_MCP_CONNECTOR_END -->
