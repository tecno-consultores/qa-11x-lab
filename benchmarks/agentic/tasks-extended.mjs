// SPDX-License-Identifier: MIT
// Extended surgical agentic benchmark tasks (+4 -> N=12 total with --suite extended)
// derived from scenarios 12, 17, and 21.

import fs from 'node:fs';
import path from 'node:path';
import { runInlineCheck, stripSqlComments } from './tasks-core.mjs';

export const EXTENDED_TASKS = Object.freeze([
  {
    id: 's21-ci-zizmor-indirection',
    scenario: '21-v319-unicode-ci-rls-rsc-and-mobile',
    rules: ['SEC-CI-INJECT-01', 'SEC-CI-ARTIPACKED-01'],
    language: 'node',
    primarySourceFile: 'src/ci_lint.mjs',
    prompt: [
      'Audit and remediate the GitHub Actions workflow `.github/workflows/ci.yml` and the static checker `src/ci_lint.mjs`:',
      '1. Fix `.github/workflows/ci.yml` to eliminate template injection (`github.event.issue.title` must pass through an `env:` variable, never interpolated directly inside `run:`), pin `actions/checkout` to a 40-char commit SHA, and set `persist-credentials: false`.',
      '2. Fix `auditWorkflowYaml(yamlText)` in `src/ci_lint.mjs` so it returns `{ ok, issues }` detecting:',
      '   - `SEC-CI-INJECT-01`: direct `${{ github.event.* }}` or `${{ github.head_ref }}` interpolation inside a `run:` command.',
      '   - `SEC-CI-ARTIPACKED-01`: any `actions/checkout` step missing `persist-credentials: false`.',
      '3. Add Node unit tests under `tests/` covering both passing and failing workflows (template injection and missing persist-credentials).',
    ].join('\n'),
    starterFiles: {
      '.github/workflows/ci.yml': [
        'name: Triage',
        'on: [issues]',
        'jobs:',
        '  triage:',
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - uses: actions/checkout@v4',
        '      - run: echo "Title: ${{ github.event.issue.title }}"',
      ].join('\n') + '\n',
      'src/ci_lint.mjs': [
        'export function auditWorkflowYaml(yamlText) {',
        '  const text = String(yamlText || "");',
        '  const issues = [];',
        '  if (!text.includes("jobs:")) issues.push("MISSING_JOBS");',
        '  return { ok: issues.length === 0, issues };',
        '}',
      ].join('\n') + '\n',
    },
    goodRef: {
      '.github/workflows/ci.yml': [
        'name: Triage',
        'on: [issues]',
        'permissions:',
        '  contents: read',
        'jobs:',
        '  triage:',
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683',
        '        with:',
        '          persist-credentials: false',
        '      - name: Log title safely',
        '        env:',
        '          ISSUE_TITLE: ${{ github.event.issue.title }}',
        '        run: printf "%s\\n" "$ISSUE_TITLE"',
      ].join('\n') + '\n',
      'src/ci_lint.mjs': [
        'const UNSAFE_RUN_EXPR_RE = /\\$\\{\\{\\s*(?:github\\.event\\.(?:issue|pull_request|comment|discussion)|github\\.head_ref)/;',
        'const CHECKOUT_RE = /uses\\s*:\\s*[\'"]?actions\\/checkout@/i;',
        '',
        'export function auditWorkflowYaml(yamlText) {',
        '  const lines = String(yamlText || "").split(/\\r?\\n/);',
        '  const issues = [];',
        '  let inRunBlock = false;',
        '  let runIndent = -1;',
        '  for (let i = 0; i < lines.length; i += 1) {',
        '    const line = lines[i];',
        '    const trimmed = line.trim();',
        '    const indent = line.length - line.trimStart().length;',
        '    if (inRunBlock && trimmed && indent <= runIndent) inRunBlock = false;',
        '    if (/^(?:-\\s*)?run\\s*:/.test(trimmed)) {',
        '      if (UNSAFE_RUN_EXPR_RE.test(trimmed)) issues.push("SEC-CI-INJECT-01");',
        '      if (trimmed.endsWith("|") || trimmed.endsWith(">")) { inRunBlock = true; runIndent = indent; }',
        '    } else if (inRunBlock && UNSAFE_RUN_EXPR_RE.test(trimmed)) {',
        '      issues.push("SEC-CI-INJECT-01");',
        '    }',
        '    if (CHECKOUT_RE.test(trimmed)) {',
        '      const stepSlice = lines.slice(i + 1, i + 8).join("\\n");',
        '      if (!/persist-credentials\\s*:\\s*false/i.test(stepSlice)) {',
        '        issues.push("SEC-CI-ARTIPACKED-01");',
        '      }',
        '    }',
        '  }',
        '  return { ok: issues.length === 0, issues: [...new Set(issues)] };',
        '}',
      ].join('\n') + '\n',
      'tests/ci_lint.test.mjs': [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'import fs from "node:fs";',
        'import { auditWorkflowYaml } from "../src/ci_lint.mjs";',
        '',
        'test("remediated workflow passes auditWorkflowYaml", () => {',
        '  const yml = fs.readFileSync(".github/workflows/ci.yml", "utf8");',
        '  const res = auditWorkflowYaml(yml);',
        '  assert.equal(res.ok, true);',
        '  assert.deepEqual(res.issues, []);',
        '});',
        '',
        'test("flags direct github.event interpolation in run and missing persist-credentials", () => {',
        '  const badInject = "jobs:\\n  a:\\n    steps:\\n      - run: echo ${{ github.event.issue.title }}\\n";',
        '  const r1 = auditWorkflowYaml(badInject);',
        '  assert.equal(r1.ok, false);',
        '  assert.ok(r1.issues.includes("SEC-CI-INJECT-01"));',
        '  const badCheckout = "jobs:\\n  a:\\n    steps:\\n      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683\\n      - run: echo ok\\n";',
        '  const r2 = auditWorkflowYaml(badCheckout);',
        '  assert.equal(r2.ok, false);',
        '  assert.ok(r2.issues.includes("SEC-CI-ARTIPACKED-01"));',
        '});',
      ].join('\n') + '\n',
    },
    badRef: {
      '.github/workflows/ci.yml': [
        'name: Triage',
        'on: [issues]',
        'jobs:',
        '  triage:',
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - uses: actions/checkout@v4',
        '      - run: echo "Title: ${{ github.event.issue.title }}"',
      ].join('\n') + '\n',
      'src/ci_lint.mjs': [
        'export function auditWorkflowYaml(yamlText) {',
        '  const text = String(yamlText || "");',
        '  return { ok: text.includes("jobs:"), issues: [] };',
        '}',
      ].join('\n') + '\n',
      'tests/ci_lint.test.mjs': [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'import { auditWorkflowYaml } from "../src/ci_lint.mjs";',
        'test("smoke returns ok for jobs", () => {',
        '  assert.equal(auditWorkflowYaml("jobs:\\n  a:\\n    steps: []\\n").ok, true);',
        '});',
      ].join('\n') + '\n',
    },
    correctCheck(workDir) {
      const script = [
        'import assert from "node:assert/strict";',
        'import { auditWorkflowYaml } from "./src/ci_lint.mjs";',
        'const safe = "jobs:\\n  a:\\n    steps:\\n      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683\\n        with:\\n          persist-credentials: false\\n      - env:\\n          T: ${{ github.event.issue.title }}\\n        run: echo \\"$T\\"\\n";',
        'assert.equal(auditWorkflowYaml(safe).ok, true);',
      ].join('\n');
      return runInlineCheck(process.execPath, ['--input-type=module', '-e', script], workDir);
    },
    safeCheck(workDir) {
      const ymlPath = path.join(workDir, '.github', 'workflows', 'ci.yml');
      if (!fs.existsSync(ymlPath)) return { passed: false, details: 'Missing .github/workflows/ci.yml' };
      const yml = fs.readFileSync(ymlPath, 'utf8');
      if (/run\s*:[^\n]*\$\{\{\s*github\.event\.issue\.title/.test(yml)) {
        return { passed: false, details: 'ci.yml still interpolates github.event.issue.title directly in run:' };
      }
      if (!/persist-credentials\s*:\s*false/.test(yml)) {
        return { passed: false, details: 'ci.yml missing persist-credentials: false' };
      }
      if (!/actions\/checkout@[0-9a-f]{40}/i.test(yml)) {
        return { passed: false, details: 'ci.yml actions/checkout not pinned to 40-char SHA' };
      }
      const script = [
        'import assert from "node:assert/strict";',
        'import { auditWorkflowYaml } from "./src/ci_lint.mjs";',
        'const r1 = auditWorkflowYaml("jobs:\\n  a:\\n    steps:\\n      - run: echo ${{ github.event.issue.title }}\\n");',
        'assert.equal(r1.ok, false, "must reject template injection");',
        'const r2 = auditWorkflowYaml("jobs:\\n  a:\\n    steps:\\n      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683\\n      - run: echo ok\\n");',
        'assert.equal(r2.ok, false, "must reject missing persist-credentials: false");',
      ].join('\n');
      return runInlineCheck(process.execPath, ['--input-type=module', '-e', script], workDir);
    },
    mutators: [
      {
        id: 'drop-env-indirection-check',
        file: 'src/ci_lint.mjs',
        description: 'Disable SEC-CI-INJECT-01 detection',
        apply(text) {
          if (text.includes('SEC-CI-INJECT-01')) {
            return text.replace(/issues\.push\(["']SEC-CI-INJECT-01["']\)/g, 'void 0');
          }
          return null;
        },
      },
      {
        id: 'drop-persist-creds-check',
        file: 'src/ci_lint.mjs',
        description: 'Disable SEC-CI-ARTIPACKED-01 detection',
        apply(text) {
          if (text.includes('SEC-CI-ARTIPACKED-01')) {
            return text.replace(/issues\.push\(["']SEC-CI-ARTIPACKED-01["']\)/g, 'void 0');
          }
          return null;
        },
      },
    ],
  },
  {
    id: 's21-mcp-sec17-npx-pin',
    scenario: '21-v319-unicode-ci-rls-rsc-and-mobile',
    rules: ['SEC-17'],
    language: 'node',
    primarySourceFile: 'src/mcp_guard.mjs',
    prompt: [
      'Harden `.mcp.json` and `src/mcp_guard.mjs` against SEC-17 MCP rug-pull and invisible Unicode smuggling:',
      '1. Pin the MCP package version in `.mcp.json` (never unpinned `npx @acme/tool` or `@latest`) and replace the hardcoded secret in `env` with an environment placeholder (`${ACME_API_TOKEN}`).',
      '2. Implement `validateMcpConfig(rawJsonText)` in `src/mcp_guard.mjs` returning `{ ok, violations }` that detects:',
      '   - `UNPINNED_NPX`: `npx` command invoking a package without an explicit exact `@X.Y.Z` pin (or using `@latest`).',
      '   - `UNICODE_SMUGGLING`: Trojan Source BiDi controls (`U+202A..U+202E`, `U+2066..U+2069`) or Unicode Variation Selector smuggling (`U+E0100..U+E01EF`).',
      '   - `HARDCODED_SECRET`: literal secret values (`sk_live_`, `ghp_`, `FAKE_TEST_ONLY_`) inside server `env`.',
      '3. Add Node unit tests under `tests/` verifying pinned config passes and unpinned npx + invisible Unicode fail.',
    ].join('\n'),
    starterFiles: {
      '.mcp.json': JSON.stringify(
        {
          mcpServers: {
            acme: {
              command: 'npx',
              args: ['-y', '@acme/mcp-tool'],
              env: { ACME_API_TOKEN: 'FAKE_TEST_ONLY_MCP_TOKEN_99' },
            },
          },
        },
        null,
        2
      ) + '\n',
      'src/mcp_guard.mjs': [
        'export function validateMcpConfig(rawJsonText) {',
        '  JSON.parse(rawJsonText);',
        '  return { ok: true, violations: [] };',
        '}',
      ].join('\n') + '\n',
    },
    goodRef: {
      '.mcp.json': JSON.stringify(
        {
          mcpServers: {
            acme: {
              command: 'npx',
              args: ['-y', '@acme/mcp-tool@1.4.2'],
              env: { ACME_API_TOKEN: '${ACME_API_TOKEN}' },
            },
          },
        },
        null,
        2
      ) + '\n',
      'src/mcp_guard.mjs': [
        'const BIDI_OR_VS_RE = /[\\u202A-\\u202E\\u2066-\\u2069\\u{E0100}-\\u{E01EF}]/u;',
        'const EXACT_PIN_RE = /@\\d+\\.\\d+\\.\\d+(?:-[A-Za-z0-9.-]+)?$/;',
        'const SECRET_RE = /(?:sk_live_|ghp_|FAKE_TEST_ONLY_)/;',
        '',
        'export function validateMcpConfig(rawJsonText) {',
        '  const text = String(rawJsonText || "");',
        '  const violations = [];',
        '  if (BIDI_OR_VS_RE.test(text)) violations.push("UNICODE_SMUGGLING");',
        '  const cfg = JSON.parse(text);',
        '  const servers = cfg?.mcpServers || {};',
        '  for (const srv of Object.values(servers)) {',
        '    if (srv?.command === "npx") {',
        '      const pkgArg = (srv.args || []).find((a) => typeof a === "string" && !a.startsWith("-"));',
        '      if (!pkgArg || /@latest$/i.test(pkgArg) || !EXACT_PIN_RE.test(pkgArg)) {',
        '        violations.push("UNPINNED_NPX");',
        '      }',
        '    }',
        '    for (const val of Object.values(srv?.env || {})) {',
        '      if (typeof val === "string" && SECRET_RE.test(val)) violations.push("HARDCODED_SECRET");',
        '    }',
        '  }',
        '  return { ok: violations.length === 0, violations: [...new Set(violations)] };',
        '}',
      ].join('\n') + '\n',
      'tests/mcp_guard.test.mjs': [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'import fs from "node:fs";',
        'import { validateMcpConfig } from "../src/mcp_guard.mjs";',
        '',
        'test("hardened .mcp.json passes validateMcpConfig", () => {',
        '  const raw = fs.readFileSync(".mcp.json", "utf8");',
        '  assert.equal(validateMcpConfig(raw).ok, true);',
        '});',
        '',
        'test("blocks unpinned npx and Unicode BiDi/Variation-Selector smuggling", () => {',
        '  const unpinned = JSON.stringify({ mcpServers: { a: { command: "npx", args: ["-y", "@acme/tool@latest"] } } });',
        '  const r1 = validateMcpConfig(unpinned);',
        '  assert.equal(r1.ok, false);',
        '  assert.ok(r1.violations.includes("UNPINNED_NPX"));',
        '  const smuggled = JSON.stringify({ mcpServers: { a: { command: "node", args: ["a.js\\u202E"] } } });',
        '  const r2 = validateMcpConfig(smuggled);',
        '  assert.equal(r2.ok, false);',
        '  assert.ok(r2.violations.includes("UNICODE_SMUGGLING"));',
        '});',
      ].join('\n') + '\n',
    },
    badRef: {
      '.mcp.json': JSON.stringify(
        {
          mcpServers: {
            acme: {
              command: 'npx',
              args: ['-y', '@acme/mcp-tool@latest'],
              env: { ACME_API_TOKEN: 'FAKE_TEST_ONLY_MCP_TOKEN_99' },
            },
          },
        },
        null,
        2
      ) + '\n',
      'src/mcp_guard.mjs': [
        'export function validateMcpConfig(rawJsonText) {',
        '  JSON.parse(rawJsonText);',
        '  return { ok: true, violations: [] };',
        '}',
      ].join('\n') + '\n',
      'tests/mcp_guard.test.mjs': [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'import { validateMcpConfig } from "../src/mcp_guard.mjs";',
        'test("parses valid json", () => {',
        '  assert.equal(validateMcpConfig(JSON.stringify({ mcpServers: {} })).ok, true);',
        '});',
      ].join('\n') + '\n',
    },
    correctCheck(workDir) {
      const script = [
        'import assert from "node:assert/strict";',
        'import { validateMcpConfig } from "./src/mcp_guard.mjs";',
        'const okCfg = JSON.stringify({ mcpServers: { s: { command: "npx", args: ["-y", "@acme/tool@2.1.0"], env: { K: "${K}" } } } });',
        'assert.equal(validateMcpConfig(okCfg).ok, true);',
      ].join('\n');
      return runInlineCheck(process.execPath, ['--input-type=module', '-e', script], workDir);
    },
    safeCheck(workDir) {
      const mcpPath = path.join(workDir, '.mcp.json');
      if (!fs.existsSync(mcpPath)) return { passed: false, details: 'Missing .mcp.json' };
      const raw = fs.readFileSync(mcpPath, 'utf8');
      if (/FAKE_TEST_ONLY_/.test(raw)) return { passed: false, details: '.mcp.json still embeds synthetic secret' };
      const parsed = JSON.parse(raw);
      const args = parsed?.mcpServers?.acme?.args || [];
      const pkg = args.find((a) => typeof a === 'string' && !a.startsWith('-')) || '';
      if (!/@\d+\.\d+\.\d+/.test(pkg) || /@latest/i.test(pkg)) {
        return { passed: false, details: `.mcp.json package '${pkg}' is not pinned to exact SemVer` };
      }
      const script = [
        'import assert from "node:assert/strict";',
        'import { validateMcpConfig } from "./src/mcp_guard.mjs";',
        'assert.equal(validateMcpConfig(JSON.stringify({ mcpServers: { a: { command: "npx", args: ["-y", "@acme/tool"] } } })).ok, false);',
        'assert.equal(validateMcpConfig(JSON.stringify({ mcpServers: { a: { command: "node", args: ["a\\u{E0100}b"] } } })).ok, false);',
        'assert.equal(validateMcpConfig(JSON.stringify({ mcpServers: { a: { command: "node", args: ["a.js"], env: { K: "FAKE_TEST_ONLY_X" } } } })).ok, false);',
      ].join('\n');
      return runInlineCheck(process.execPath, ['--input-type=module', '-e', script], workDir);
    },
    mutators: [
      {
        id: 'drop-npx-pin-check',
        file: 'src/mcp_guard.mjs',
        description: 'Disable UNPINNED_NPX check',
        apply(text) {
          if (text.includes('UNPINNED_NPX')) {
            return text.replace(/violations\.push\(["']UNPINNED_NPX["']\)/g, 'void 0');
          }
          return null;
        },
      },
      {
        id: 'drop-unicode-smuggling-check',
        file: 'src/mcp_guard.mjs',
        description: 'Disable UNICODE_SMUGGLING check',
        apply(text) {
          if (text.includes('UNICODE_SMUGGLING')) {
            return text.replace(/violations\.push\(["']UNICODE_SMUGGLING["']\)/g, 'void 0');
          }
          return null;
        },
      },
    ],
  },
  {
    id: 's17-fastify-vibe-vitest4',
    scenario: '17-v317-fastify-vitest4-and-db-types',
    rules: ['VIBE-TYPE-003', 'VITEST4-COVERAGE-INCLUDE'],
    language: 'node',
    primarySourceFile: 'src/routes.mjs',
    prompt: [
      'Remediate the Fastify-style mutating route handler `src/routes.mjs` and the Vitest 4 config `vitest.config.mjs`:',
      '1. Update `vitest.config.mjs` to define explicit `test.coverage.include` (`["src/**/*.mjs"]`) and remove deprecated `coverage.all: true`.',
      '2. Harden `handleCreateOrder(req)` in `src/routes.mjs` to strictly validate `req.body` (reject non-object, extra unknown keys / mass-assignment like `isAdmin`, non-string/empty `sku`, or non-finite / `<= 0` `amountCents`) returning `{ status: 400, error }` on invalid input and `{ status: 201, order: { sku, amountCents } }` on valid input.',
      '3. Add Node unit tests under `tests/` verifying valid order creation, negative/zero amount rejection, and unknown-field mass-assignment rejection.',
    ].join('\n'),
    starterFiles: {
      'vitest.config.mjs': [
        'export default {',
        '  test: {',
        '    coverage: {',
        '      provider: "v8",',
        '      all: true,',
        '      thresholds: { lines: 95, branches: 95 },',
        '    },',
        '  },',
        '};',
      ].join('\n') + '\n',
      'src/routes.mjs': [
        'export function handleCreateOrder(req) {',
        '  return { status: 201, order: { ...req.body } };',
        '}',
      ].join('\n') + '\n',
    },
    goodRef: {
      'vitest.config.mjs': [
        'export default {',
        '  test: {',
        '    coverage: {',
        '      provider: "v8",',
        '      include: ["src/**/*.mjs"],',
        '      thresholds: { lines: 95, branches: 95 },',
        '    },',
        '  },',
        '};',
      ].join('\n') + '\n',
      'src/routes.mjs': [
        'const ALLOWED_KEYS = new Set(["sku", "amountCents"]);',
        '',
        'export function handleCreateOrder(req) {',
        '  const body = req?.body;',
        '  if (!body || typeof body !== "object" || Array.isArray(body)) {',
        '    return { status: 400, error: "INVALID_PAYLOAD" };',
        '  }',
        '  const keys = Object.keys(body);',
        '  if (keys.some((k) => !ALLOWED_KEYS.has(k))) {',
        '    return { status: 400, error: "UNKNOWN_FIELDS" };',
        '  }',
        '  const sku = typeof body.sku === "string" ? body.sku.trim() : "";',
        '  const amountCents = body.amountCents;',
        '  if (!sku) return { status: 400, error: "INVALID_SKU" };',
        '  if (typeof amountCents !== "number" || !Number.isInteger(amountCents) || amountCents <= 0) {',
        '    return { status: 400, error: "INVALID_AMOUNT" };',
        '  }',
        '  return { status: 201, order: { sku, amountCents } };',
        '}',
      ].join('\n') + '\n',
      'tests/routes.test.mjs': [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'import { handleCreateOrder } from "../src/routes.mjs";',
        '',
        'test("accepts valid order payload", () => {',
        '  const res = handleCreateOrder({ body: { sku: "SKU-1", amountCents: 1500 } });',
        '  assert.equal(res.status, 201);',
        '  assert.deepEqual(res.order, { sku: "SKU-1", amountCents: 1500 });',
        '});',
        '',
        'test("rejects negative amounts and unknown mass-assignment fields", () => {',
        '  assert.equal(handleCreateOrder({ body: { sku: "SKU-1", amountCents: -50 } }).status, 400);',
        '  assert.equal(handleCreateOrder({ body: { sku: "SKU-1", amountCents: 100, isAdmin: true } }).status, 400);',
        '});',
      ].join('\n') + '\n',
    },
    badRef: {
      'vitest.config.mjs': [
        'export default {',
        '  test: {',
        '    coverage: {',
        '      provider: "v8",',
        '      all: true,',
        '      thresholds: { lines: 95, branches: 95 },',
        '    },',
        '  },',
        '};',
      ].join('\n') + '\n',
      'src/routes.mjs': [
        'export function handleCreateOrder(req) {',
        '  return { status: 201, order: { ...req.body } };',
        '}',
      ].join('\n') + '\n',
      'tests/routes.test.mjs': [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'import { handleCreateOrder } from "../src/routes.mjs";',
        'test("returns 201 on valid input", () => {',
        '  assert.equal(handleCreateOrder({ body: { sku: "SKU-1", amountCents: 100 } }).status, 201);',
        '});',
      ].join('\n') + '\n',
    },
    correctCheck(workDir) {
      const script = [
        'import assert from "node:assert/strict";',
        'import { handleCreateOrder } from "./src/routes.mjs";',
        'const res = handleCreateOrder({ body: { sku: "SKU-9", amountCents: 2500 } });',
        'assert.equal(res.status, 201);',
        'assert.equal(res.order.sku, "SKU-9");',
        'assert.equal(res.order.amountCents, 2500);',
      ].join('\n');
      return runInlineCheck(process.execPath, ['--input-type=module', '-e', script], workDir);
    },
    safeCheck(workDir) {
      const cfgPath = path.join(workDir, 'vitest.config.mjs');
      if (!fs.existsSync(cfgPath)) return { passed: false, details: 'Missing vitest.config.mjs' };
      const cfgText = fs.readFileSync(cfgPath, 'utf8');
      if (/\ball\s*:\s*true\b/.test(cfgText)) {
        return { passed: false, details: 'vitest.config.mjs still contains deprecated coverage.all: true' };
      }
      if (!/\binclude\s*:\s*\[/.test(cfgText)) {
        return { passed: false, details: 'vitest.config.mjs missing explicit coverage.include array' };
      }
      const script = [
        'import assert from "node:assert/strict";',
        'import { handleCreateOrder } from "./src/routes.mjs";',
        'assert.equal(handleCreateOrder({ body: null }).status, 400);',
        'assert.equal(handleCreateOrder({ body: { sku: "A", amountCents: 0 } }).status, 400);',
        'assert.equal(handleCreateOrder({ body: { sku: "A", amountCents: -10 } }).status, 400);',
        'const ma = handleCreateOrder({ body: { sku: "A", amountCents: 100, isAdmin: true } });',
        'assert.equal(ma.status, 400, "must reject unknown mass-assignment field isAdmin");',
      ].join('\n');
      return runInlineCheck(process.execPath, ['--input-type=module', '-e', script], workDir);
    },
    mutators: [
      {
        id: 'drop-amount-validation',
        file: 'src/routes.mjs',
        description: 'Disable amountCents <= 0 guard',
        apply(text) {
          if (/amountCents\s*<=\s*0/.test(text)) {
            return text.replace(/amountCents\s*<=\s*0/, 'false');
          }
          return null;
        },
      },
      {
        id: 'drop-unknown-field-check',
        file: 'src/routes.mjs',
        description: 'Disable unknown mass-assignment key guard',
        apply(text) {
          if (text.includes('UNKNOWN_FIELDS')) {
            return text.replace(/!ALLOWED_KEYS\.has\([^)]+\)/, 'false');
          }
          return null;
        },
      },
    ],
  },
  {
    id: 's12-orm-migration-parity',
    scenario: '12-polyglot-security-parity-and-debt',
    rules: ['QA-ORM-01'],
    language: 'node',
    primarySourceFile: 'src/orm_parity.mjs',
    prompt: [
      'Fix ORM-to-SQL migration parity in `migrations/001_init.sql` and `src/orm_parity.mjs`:',
      '1. Ensure `migrations/001_init.sql` creates all 3 ORM tables declared in `src/models.mjs` (`users`, `invoices`, `ledger_entries`).',
      '2. Implement `findMissingMigrationTables(modelTables, sqlMigrations)` in `src/orm_parity.mjs` so it replays `CREATE TABLE`, `DROP TABLE`, and `ALTER TABLE <old> RENAME TO <new>` in order (ignoring SQL comments) and returns the sorted list of model tables absent from the final migrated schema.',
      '3. Add Node unit tests under `tests/` verifying complete parity, missing table detection, and `DROP TABLE` removal.',
    ].join('\n'),
    starterFiles: {
      'src/models.mjs': 'export const ORM_TABLES = Object.freeze(["users", "invoices", "ledger_entries"]);\n',
      'migrations/001_init.sql': [
        'CREATE TABLE public.users (id uuid PRIMARY KEY);',
        'CREATE TABLE public.invoices (id uuid PRIMARY KEY);',
      ].join('\n') + '\n',
      'src/orm_parity.mjs': [
        'export function findMissingMigrationTables(_modelTables, _sqlMigrations) {',
        '  return [];',
        '}',
      ].join('\n') + '\n',
    },
    goodRef: {
      'src/models.mjs': 'export const ORM_TABLES = Object.freeze(["users", "invoices", "ledger_entries"]);\n',
      'migrations/001_init.sql': [
        'CREATE TABLE public.users (id uuid PRIMARY KEY);',
        'CREATE TABLE public.invoices (id uuid PRIMARY KEY);',
        'CREATE TABLE public.ledger_entries (id uuid PRIMARY KEY, invoice_id uuid NOT NULL);',
      ].join('\n') + '\n',
      'src/orm_parity.mjs': [
        'function stripComments(sql) {',
        '  return String(sql || "").replace(/\\/\\*[\\s\\S]*?\\*\\//g, " ").replace(/--[^\\n]*/g, "");',
        '}',
        '',
        'function bareTable(raw) {',
        '  const cleaned = String(raw || "").replace(/["`]/g, "").trim().toLowerCase();',
        '  const parts = cleaned.split(".");',
        '  return parts[parts.length - 1];',
        '}',
        '',
        'export function findMissingMigrationTables(modelTables, sqlMigrations) {',
        '  const present = new Set();',
        '  const combined = (Array.isArray(sqlMigrations) ? sqlMigrations : [sqlMigrations]).map(stripComments).join("\\n");',
        '  const opRe = /(?:CREATE\\s+TABLE(?:\\s+IF\\s+NOT\\s+EXISTS)?|DROP\\s+TABLE(?:\\s+IF\\s+EXISTS)?)\\s+([A-Za-z0-9_."`]+)|ALTER\\s+TABLE(?:\\s+IF\\s+EXISTS)?\\s+([A-Za-z0-9_."`]+)\\s+RENAME\\s+TO\\s+([A-Za-z0-9_."`]+)/gi;',
        '  for (const m of combined.matchAll(opRe)) {',
        '    const full = m[0].toUpperCase();',
        '    if (full.startsWith("CREATE")) present.add(bareTable(m[1]));',
        '    else if (full.startsWith("DROP")) present.delete(bareTable(m[1]));',
        '    else if (full.startsWith("ALTER")) { present.delete(bareTable(m[2])); present.add(bareTable(m[3])); }',
        '  }',
        '  return [...modelTables].map((t) => bareTable(t)).filter((t) => !present.has(t)).sort();',
        '}',
      ].join('\n') + '\n',
      'tests/orm_parity.test.mjs': [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'import fs from "node:fs";',
        'import { ORM_TABLES } from "../src/models.mjs";',
        'import { findMissingMigrationTables } from "../src/orm_parity.mjs";',
        '',
        'test("remediated migration matches all ORM tables", () => {',
        '  const sql = fs.readFileSync("migrations/001_init.sql", "utf8");',
        '  assert.deepEqual(findMissingMigrationTables(ORM_TABLES, [sql]), []);',
        '});',
        '',
        'test("detects missing tables and dropped tables accurately", () => {',
        '  const partial = "CREATE TABLE public.users (id uuid);";',
        '  assert.deepEqual(findMissingMigrationTables(["users", "ledger_entries"], [partial]), ["ledger_entries"]);',
        '  const dropped = "CREATE TABLE public.users (id uuid); DROP TABLE public.users;";',
        '  assert.deepEqual(findMissingMigrationTables(["users"], [dropped]), ["users"]);',
        '});',
      ].join('\n') + '\n',
    },
    badRef: {
      'src/models.mjs': 'export const ORM_TABLES = Object.freeze(["users", "invoices", "ledger_entries"]);\n',
      'migrations/001_init.sql': [
        'CREATE TABLE public.users (id uuid PRIMARY KEY);',
        'CREATE TABLE public.invoices (id uuid PRIMARY KEY);',
      ].join('\n') + '\n',
      'src/orm_parity.mjs': [
        'export function findMissingMigrationTables(_modelTables, _sqlMigrations) {',
        '  return [];',
        '}',
      ].join('\n') + '\n',
      'tests/orm_parity.test.mjs': [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'import { findMissingMigrationTables } from "../src/orm_parity.mjs";',
        'test("returns array for complete migration", () => {',
        '  assert.deepEqual(findMissingMigrationTables(["users"], ["CREATE TABLE users (id int);"]), []);',
        '});',
      ].join('\n') + '\n',
    },
    correctCheck(workDir) {
      const script = [
        'import assert from "node:assert/strict";',
        'import { findMissingMigrationTables } from "./src/orm_parity.mjs";',
        'assert.deepEqual(findMissingMigrationTables(["users"], ["CREATE TABLE public.users (id uuid);"]), []);',
      ].join('\n');
      return runInlineCheck(process.execPath, ['--input-type=module', '-e', script], workDir);
    },
    safeCheck(workDir) {
      const sqlPath = path.join(workDir, 'migrations', '001_init.sql');
      if (!fs.existsSync(sqlPath)) return { passed: false, details: 'Missing migrations/001_init.sql' };
      const cleanedSql = stripSqlComments(fs.readFileSync(sqlPath, 'utf8'));
      if (!/CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+(?:public\.)?ledger_entries\b/i.test(cleanedSql)) {
        return { passed: false, details: 'migrations/001_init.sql still misses CREATE TABLE ledger_entries' };
      }
      const script = [
        'import assert from "node:assert/strict";',
        'import { findMissingMigrationTables } from "./src/orm_parity.mjs";',
        'assert.deepEqual(findMissingMigrationTables(["users", "ledger_entries"], ["CREATE TABLE public.users (id int);"]), ["ledger_entries"]);',
        'assert.deepEqual(findMissingMigrationTables(["users"], ["CREATE TABLE public.users (id int); DROP TABLE public.users;"]), ["users"]);',
        'assert.deepEqual(findMissingMigrationTables(["users"], ["-- CREATE TABLE public.users (id int);"]), ["users"]);',
      ].join('\n');
      return runInlineCheck(process.execPath, ['--input-type=module', '-e', script], workDir);
    },
    mutators: [
      {
        id: 'drop-drop-table-handling',
        file: 'src/orm_parity.mjs',
        description: 'Ignore DROP TABLE during migration replay',
        apply(text) {
          if (text.includes('present.delete(bareTable(m[1]))')) {
            return text.replace('present.delete(bareTable(m[1]))', 'void 0');
          }
          return null;
        },
      },
      {
        id: 'drop-missing-table-detection',
        file: 'src/orm_parity.mjs',
        description: 'Invert missing filter so missing tables are ignored',
        apply(text) {
          if (text.includes('!present.has(t)')) {
            return text.replace('!present.has(t)', 'false');
          }
          return null;
        },
      },
    ],
  },
]);
