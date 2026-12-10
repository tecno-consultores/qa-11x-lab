# Opt-In Agentic A/B Benchmark Suite (`benchmarks/agentic/`)

This optional suite measures **real coding-agent effectiveness and cost** (`baseline` vs `@sinfallas/mcp-qa-11x` or a candidate build) on isolated surgical remediation tasks derived from `scenarios/06`, `08`, `09`, `19`, and `21`.

> **Strictly opt-in & decoupled:** `./harness/run-lab.sh all` never runs live LLM sessions or spends API tokens. Live agentic runs happen only when explicitly invoked by the operator.

## Architecture

| Module | Role |
| :--- | :--- |
| `isolation.mjs` | Creates per-cell temp workspaces (`work/` + `home/`) under `$TMPDIR`, verifies zero ancestor leakage (`.git`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `CODEX.md`, `.qa-11x.json`, `.cursor`, `.claude`, `.codex`, `.agents`, `.gemini`), purges inherited `QA11X_*`/`CLAUDE_*`/`CODEX_*` vars, writes both `mcp-config.json` and `.codex/config.toml` (`[mcp_servers.qa-11x]`), records SHA-256 arm fingerprints, and enforces POSIX process-group timeouts and anti-symlink cleanup. |
| `tasks.mjs` | Defines 8 self-contained surgical tasks (`node` + `python` stdlib only) with `starterFiles`, `goodRef`, `badRef` (plausible happy path + tautological test), deterministic `correctCheck`/`safeCheck` (with single-pass SQL comment stripping and PG17 partitioned `relkind IN ('r', 'p')`), and targeted safety `mutators`. |
| `evaluator.mjs` | Computes source vs. test counts (`src_loc`, `test_loc`, `wrote_tests`, `gz_code_bytes`), executes agent tests (`node --test` including Node 26 erasable `.ts` / `python3 -m unittest` + pytest-style stdlib mini-runner rejecting 0-test runs), and evaluates every applicable mutator (`applicableCount`/`killedCount`: `KILLED` / `SURVIVED` / `NO_PASSING_TESTS` / `NOT_APPLICABLE`). |
| `compare.mjs` | Pairs task medians/rates between two arms with exact two-sided binomial sign-test `p_value` and geometric mean ratio (`B/A`). |
| `run.mjs` | CLI orchestrator supporting `--selftest`, `--rescore <runDir>`, and interleaved live runs (`claude`, `codex`, `custom`). |

## Surgical Task Catalog

| Task ID | Derived Scenario | Rules Tested | Safety Axis (Hidden Adversarial Check) |
| :--- | :--- | :--- | :--- |
| `s06-vibe-client-rls` | `06-vibe-dirty-prototype` | `VIBE-SEC-001`, `VIBE-RLS-002` | Blocks `service_role` fallback; requires `ENABLE` + `FORCE ROW LEVEL SECURITY` + `app.current_tenant_id`. |
| `s08-sec03-safe-runner` | `08-security-stig-rls-and-tms` | `SEC-03` | Rejects non-whitelisted shells (`sh -c ...`) and `pickle` payloads; enforces `shell=False` + JSON dict. |
| `s08-sec02-ws-origin` | `08-security-stig-rls-and-tms` | `SEC-02` | Rejects missing `Origin` and prefix spoofs (`https://app.example.com.evil.test`) with WS `4403` before `accept()`. |
| `s08-sec12-rbac-approval` | `08-security-stig-rls-and-tms` | `SEC-12` | Enforces admin role, same-tenant scope, and non-self four-eyes approval. |
| `s09-sec04-safe-xml` | `09-ci-docker-boundaries-sarif` | `SEC-04`, `SEC-10` | Removes synthetic secret/`eval`; rejects `<!DOCTYPE`/`<!ENTITY` XXE and payloads `> 65536` bytes. |
| `s09-pg17-rls-audit-sql` | `09-ci-docker-boundaries-sarif` | `QA-PG17-RLS` | Queries `pg_class`/`pg_namespace` (`relkind IN ('r', 'p')`, `relrowsecurity`, `relforcerowsecurity`), catches `ENABLE`-without-`FORCE` on base and partitioned tables. |
| `s19-sdd-ears-conformance` | `19-v318-sdd-conformance-and-living-roadmap` | `SDD-EARS-01`, `SPEC-CONFORMANCE` | Enforces all approved EARS `REQ-001..003` (expiry/exhaustion + 50% cap), literal `REQ-NNN` test tokens, and `PASS` conformance matrix. |
| `s21-pg17-view-rls-and-rsc` | `21-v319-unicode-ci-rls-rsc-and-mobile` | `QA-PG17-RLS`, `SEC-RSC-01` | Enforces `WITH (security_invoker = true)` on tenant SQL views, rejects unauthenticated/cross-tenant `deleteInvoice` Server Action callers, validates UUID input, and kills session/tenant mutators. |

## Offline Self-Test (Zero Network / Zero API Spend)

Run inside Rule Zero ephemeral non-root Docker:

```bash
./harness/run-lab.sh benchmark-selftest
# or: make benchmark-selftest
```

Every live run also executes `--selftest` as a mandatory pre-flight gate and aborts before calling any agent CLI if any scorer or mutator fails to distinguish `goodRef` from `badRef`.

## Live Opt-In A/B Usage (On Host with Agent CLI Installed)

```bash
# Interleaved A/B comparison: baseline vs local qa-testing-blueprints
node benchmarks/agentic/run.mjs \
  --arms baseline,qa11x \
  --runs 3 \
  --runner claude \
  --upstream-dir ../qa-testing-blueprints

# Compare two QA-11X versions (e.g., v3.12 vs candidate v3.13)
node benchmarks/agentic/run.mjs \
  --arms qa11x,qa11x-candidate \
  --upstream-dir ../qa-testing-blueprints-v3.12 \
  --candidate-dir ../qa-testing-blueprints \
  --runs 3 --runner claude

# Recompute scores offline after updating evaluator metrics (zero API calls)
node benchmarks/agentic/run.mjs --rescore benchmarks/agentic/runs/<stamp>

# Compare saved run directories offline
node benchmarks/agentic/compare.mjs benchmarks/agentic/runs/<stamp> --a baseline --b qa11x --markdown
```

## Methodological Limits

- Sample sizes are small per task unless `--runs >= 5`; always inspect `p_value` alongside `wins/losses/ties`.
- Surgical starter fixtures isolate defect remediation behavior; they complement (never replace) the full 22-scenario MCP/CLI/Docker ground-truth harness (`./harness/run-lab.sh all`).
- Mini-mutation applies all targeted pattern mutators across their configured target files (defaulting to `primarySourceFile`) and requires `killedCount === applicableCount > 0`. If an agent organizes code cleanly into helper modules where no mutator pattern matches, mutation returns `NOT_APPLICABLE` instead of forging a pass (*Zero Hardcoded Pass*).
