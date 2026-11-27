# AGENTS.md — QA 11X Ground-Truth Testbed (`qa-11x-lab`)

## 1. Repository Purpose
`qa-11x-lab` is a local multi-stack, polyrepo Ground-Truth Testbed for validating `@sinfallas/mcp-qa-11x` (compiled locally from `QA11X_UPSTREAM_DIR`) against real, executable source code and intentionally seeded defects.

## 2. Strict Operating Rules for AI Agents
1. **Never mutate `scenarios/` during experiments:**
   - The folders under `scenarios/01-*` through `scenarios/06-*` contain **intentionally seeded Ground-Truth defects** (broken 404/405 consumer calls, orphan endpoints, Web vs Mobile asymmetries, `.env` port drift, circular AST imports, and Vibe-Rescue anti-patterns).
   - **Do NOT fix seeded defects** unless explicitly updating a scenario specification and its corresponding `expected-findings.json`.
   - Always generate disposable copies in `/tmp/qa-11x-sandbox/` via `make sandbox` before testing mutating workflows (`quickstart`, `bootstrap_or_merge_11x`, `audit_vibe_prototype` with `dryRun: false`, or `qa-11x-reverse-specs` authoring).
2. **Rule Zero (Ephemeral Non-Root Docker Only):**
   - Never install dependencies or run test runners directly on the host OS.
   - Use `make verify-local` (runs `harness/verify-local-mcp.mjs` inside `sinfallas/base-node-ionic:26` with `--rm --restart=no --network none -u $(id -u):$(id -g) -e HOME=/tmp`).
   - Serialize containers 1 at a time (`QA_MAX_CONCURRENT_CONTAINERS=1`).
3. **Local Upstream MCP Build Only:**
   - All harness checks connect over real `stdio` to `${QA11X_UPSTREAM_DIR}/mcp-server/dist/index.js` (default `/home/sinfallas/Dropbox/git/tecno-consultores/qa-testing-blueprints`).
   - Never invoke `npx @sinfallas/mcp-qa-11x@latest` from this lab.
4. **Synthetic Secrets Only:**
   - Any secret seeded in `06-vibe-dirty-prototype` MUST use clearly synthetic markers (`FAKE_TEST_ONLY_...`) that trigger local heuristics without matching real cloud/SCM token formats.
5. **Git Gate (`QA-GIT-GATE-01`):**
   - Run `make clean` before committing to ensure zero transient artifacts remain.
   - Perform local `git commit` only; **NEVER run `git push` automatically**.

## 3. Interactive Sandbox Workflows (Antigravity / IDE)
To exercise interactive QA-11X skills safely against disposable polyrepo workspaces:

1. Generate fresh sandboxes:
   ```bash
   make sandbox
   ```
2. Open any generated sandbox folder in Antigravity (e.g. `/tmp/qa-11x-sandbox/01-ecosystem-python-vue-ionic`):
   - **Reverse Specs (`qa-11x-reverse-specs` + `analyze_ecosystem_specs`):** Ask the agent to analyze the sibling repos (`api-fastapi`, `web-vue3`, `mobile-ionic`) and author `analisis/00-resumen-ecosistema.md`, `analisis/01-specs-*.md`, `analisis/02-integracion-y-contratos.md`, and `analisis/03-inconsistencias-y-mejoras.md`. Verify Zero-Footprint afterward via `git -C <subproject> status --porcelain`.
   - **Bootstrap / Merge (`bootstrap_or_merge_11x` / `quickstart`):** Open `/tmp/qa-11x-sandbox/04-python-cli-and-bash/py-core-lib` or `/tmp/qa-11x-sandbox/02-ecosystem-node-react-rn/api-node` and test surgical template injection safely on the disposable copy.
   - **Vibe Rescue (`qa-11x-vibe-rescue` + `audit_vibe_prototype`):** Open `/tmp/qa-11x-sandbox/06-vibe-dirty-prototype/app` and test both `dryRun: true` audits and `dryRun: false` remediation bundle generation.
3. Clean up when finished:
   ```bash
   make clean
   ```
