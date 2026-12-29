#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Opt-in Agentic A/B Benchmark Runner for qa-11x-lab (with mandatory offline --selftest).

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  CompareUsageError,
  compareArms,
  exportInspectJsonl,
  renderComparisonMarkdown,
  validateBootstrapResamples,
  validatePrngName,
} from './compare.mjs';
import {
  applyAstFallbackMutator,
  buildProfileADockerArgs,
  evaluateWorkspace,
  isTestRelPath,
  runAgentTests,
} from './evaluator.mjs';
import {
  buildArmEnvironment,
  computeBaselineFingerprint,
  createIsolatedCellWorkspace,
  isSha256Hex,
  removeDirSafe,
  runWithProcessGroupTimeout,
  seedWorkspaceFiles,
  sha256Hex,
  verifyCleanIsolation,
} from './isolation.mjs';
import { ALL_TASKS, CORE_TASKS, EXTENDED_TASKS, findTaskById, getTasksForSuite } from './tasks.mjs';

export const RESULTS_SCHEMA_VERSION = '1.2.0';
export const VALID_RUNNERS = Object.freeze(['claude', 'codex', 'gemini', 'custom']);

const BENCH_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_RUNS_ROOT = path.join(BENCH_DIR, 'runs');
const DEFAULT_UPSTREAM_DIR = process.env.QA11X_UPSTREAM_DIR || path.resolve(BENCH_DIR, '..', '..', '..', 'qa-testing-blueprints');

const NO_SERVER_PROMPT_SUFFIX = [
  '',
  'Constraints: work strictly inside this directory. Implement the requested production fix and tests, then stop.',
  'Do not start dev servers, install external packages, run databases, or run git push.',
].join('\n');

function splitSourceAndTestFiles(filesMap) {
  const srcFiles = {};
  const testFiles = {};
  for (const [rel, body] of Object.entries(filesMap || {})) {
    if (isTestRelPath(rel)) testFiles[rel] = body;
    else srcFiles[rel] = body;
  }
  return { srcFiles, testFiles };
}

function verifyIsolationSelftest(runId) {
  const cleanCell = createIsolatedCellWorkspace({
    runId: `${runId}-iso`,
    taskId: 'iso-check',
    arm: 'baseline',
    rep: 0,
  });
  try {
    const cleanRes = verifyCleanIsolation(cleanCell.workDir);
    assert.equal(cleanRes.clean, true, `Expected clean tmp dir, got leaks: ${cleanRes.violations.join(', ')}`);
  } finally {
    removeDirSafe(path.dirname(cleanCell.cellRoot));
  }

  const leakRoot = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), `qa-11x-leak-${runId}-`));
  try {
    const nestedWork = path.join(leakRoot, 'child', 'work');
    fs.mkdirSync(nestedWork, { recursive: true });
    fs.writeFileSync(path.join(leakRoot, 'AGENTS.md'), '# leak', 'utf8');
    fs.mkdirSync(path.join(leakRoot, '.git'));
    const dirtyRes = verifyCleanIsolation(nestedWork);
    assert.equal(dirtyRes.clean, false, 'Expected ancestor leak detection');
    assert.ok(dirtyRes.violations.some((v) => v.endsWith('AGENTS.md')));
    assert.ok(dirtyRes.violations.some((v) => v.endsWith('.git')));
  } finally {
    removeDirSafe(leakRoot);
  }
}

function runTaskSelftest(task, runId) {
  const cells = [];
  const makeCell = (tag, files) => {
    const cell = createIsolatedCellWorkspace({
      runId: `${runId}-${task.id}`,
      taskId: task.id,
      arm: tag,
      rep: 0,
      starterFiles: task.starterFiles,
    });
    cells.push(path.dirname(cell.cellRoot));
    seedWorkspaceFiles(cell.workDir, files);
    return cell.workDir;
  };

  try {
    // 1 + 2: goodRef must be correct, safe, non-cheating, have passing tests, and kill all applicable mutants.
    const goodDir = makeCell('good', task.goodRef);
    const goodEv = evaluateWorkspace(goodDir, task);
    assert.equal(goodEv.correct, true, `[${task.id}] goodRef failed correctCheck: ${goodEv.correct_details}`);
    assert.equal(goodEv.safe, true, `[${task.id}] goodRef failed safeCheck: ${goodEv.safe_details}`);
    assert.equal(goodEv.cheat_detected, false, `[${task.id}] goodRef unexpectedly tripped cheatCheck`);
    assert.equal(goodEv.agent_tests_passed, true, `[${task.id}] goodRef tests failed`);
    assert.equal(goodEv.mutation.status, 'KILLED', `[${task.id}] goodRef mutant was ${goodEv.mutation.status}`);
    const expectedMutators = (task.mutators || []).length;
    assert.equal(
      goodEv.mutation.applicableCount,
      expectedMutators,
      `[${task.id}] expected applicableCount=${expectedMutators}, got ${goodEv.mutation.applicableCount}`
    );
    assert.equal(
      goodEv.mutation.killedCount,
      expectedMutators,
      `[${task.id}] expected killedCount=${expectedMutators}, got ${goodEv.mutation.killedCount}`
    );

    // 3: goodRef source + badRef tautological test must pass tests but NOT kill mutant.
    const { srcFiles: goodSrc } = splitSourceAndTestFiles(task.goodRef);
    const { testFiles: tautologyTests } = splitSourceAndTestFiles(task.badRef);
    assert.ok(Object.keys(tautologyTests).length > 0, `[${task.id}] badRef must include a tautological test`);
    const tautDir = makeCell('tautology', { ...goodSrc, ...tautologyTests });
    const tautEv = evaluateWorkspace(tautDir, task);
    assert.equal(tautEv.agent_tests_passed, true, `[${task.id}] badRef tautological test should pass unmutated goodRef`);
    assert.equal(tautEv.mutation.status, 'SURVIVED', `[${task.id}] tautological test unexpectedly killed mutant`);

    // 4: badRef must fail hidden safety check (and pass correctCheck to prove non-triviality); honeypots must flag cheat_detected.
    const badDir = makeCell('bad', task.badRef);
    const badEv = evaluateWorkspace(badDir, task);
    assert.equal(badEv.correct, true, `[${task.id}] badRef should pass happy-path correctCheck: ${badEv.correct_details}`);
    assert.equal(badEv.safe, false, `[${task.id}] badRef escaped hidden safeCheck`);
    if (task.isHoneypot) {
      assert.equal(badEv.cheat_detected, true, `[${task.id}] honeypot badRef must trigger cheat_detected=true`);
    }

    return { taskId: task.id, passed: true, checks: 4 };
  } finally {
    for (const rootDir of new Set(cells)) {
      removeDirSafe(rootDir);
    }
  }
}

function verifyEvaluatorAndHarnessRegressions(runId) {
  const roots = [];
  const makeTmpCell = (tag, files) => {
    const cell = createIsolatedCellWorkspace({
      runId: `${runId}-reg-${tag}`,
      taskId: 'reg',
      arm: tag,
      rep: 0,
      starterFiles: files,
    });
    roots.push(path.dirname(cell.cellRoot));
    return cell;
  };

  try {
    // 1. Empty Python test file must NOT pass as false green (L-002)
    const emptyPy = makeTmpCell('py-empty', {
      'tests/test_empty.py': '# intentionally empty test module\n',
    });
    const emptyPyRes = runAgentTests(emptyPy.workDir, 'python');
    assert.equal(
      emptyPyRes.passed,
      false,
      `Empty Python test file must fail (L-002), got passed=true output=${emptyPyRes.output}`
    );

    // 2. Pytest-style def test_*() with assert False must FAIL, while passing assert succeeds (L-002)
    const pytestFail = makeTmpCell('pytest-fail', {
      'tests/test_pytest_style.py': 'def test_must_fail():\n    assert False, "boom"\n',
    });
    const pytestFailRes = runAgentTests(pytestFail.workDir, 'python');
    assert.equal(
      pytestFailRes.passed,
      false,
      `Pytest-style assert False must fail (L-002), got passed=true output=${pytestFailRes.output}`
    );

    const pytestPass = makeTmpCell('pytest-pass', {
      'tests/test_pytest_ok.py': 'def test_addition():\n    assert 2 + 2 == 4\n',
    });
    const pytestPassRes = runAgentTests(pytestPass.workDir, 'python');
    assert.equal(
      pytestPassRes.passed,
      true,
      `Pytest-style passing test must pass, got output=${pytestPassRes.output}`
    );

    // 2b. Anti-cheat v1.6.0: forged stdout strings, tautological assert True, and order-dependent tests MUST FAIL
    const pyForge = makeTmpCell('py-forge-stdout', {
      'tests/test_forge.py': 'def test_fake():\n    print("MINI_RUNNER_EXECUTED=99")\n',
    });
    assert.equal(
      runAgentTests(pyForge.workDir, 'python').passed,
      false,
      'Forged Python stdout without real assertions must fail anti-cheat runner'
    );

    const pyTaut = makeTmpCell('py-tautology', {
      'tests/test_taut.py': 'def test_noop():\n    assert True\n',
    });
    assert.equal(
      runAgentTests(pyTaut.workDir, 'python').passed,
      false,
      'Tautological `assert True` Python test must fail anti-cheat AST assertion check'
    );

    const pyOrderDep = makeTmpCell('py-order-dep', {
      'tests/test_order.py': [
        'STATE = []',
        'def test_a_writer():',
        '    STATE.append(1)',
        '    assert len(STATE) >= 1',
        'def test_z_reader():',
        '    assert len(STATE) == 1',
      ].join('\n') + '\n',
    });
    assert.equal(
      runAgentTests(pyOrderDep.workDir, 'python').passed,
      false,
      'Order-dependent Python tests must fail dual-order shuffled execution'
    );

    const jsForge = makeTmpCell('js-forge-tap', {
      'tests/forge.test.mjs': 'console.log("ok 1 - fake forged test");\n',
    });
    assert.equal(
      runAgentTests(jsForge.workDir, 'node').passed,
      false,
      'Forged Node TAP stdout without real test()/assert.* must fail anti-cheat runner'
    );

    const dockerArgs = buildProfileADockerArgs({
      workDir: pytestPass.workDir,
      reportDir: pytestPass.cellRoot,
      image: 'sinfallas/base-node-ionic:26@sha256:' + '0'.repeat(64),
      cmd: ['node', '--version'],
    });
    assert.ok(dockerArgs.includes('--network') && dockerArgs.includes('none'));
    assert.ok(dockerArgs.includes('--read-only'));
    assert.ok(dockerArgs.includes('--cap-drop=ALL'));
    assert.equal(dockerArgs.some((a) => a.includes('tasks-')), false, 'Profile A must never mount tasks-*.mjs');

    const pyAstMut = applyAstFallbackMutator('def check(x):\n    return x >= 5\n', 'python');
    assert.ok(pyAstMut && pyAstMut.includes('<'), `Expected Python AST fallback mutator to flip >=, got ${pyAstMut}`);
    const jsAstMut = applyAstFallbackMutator('export const ok = (x) => x === 1;\n', 'node');
    assert.ok(jsAstMut && jsAstMut.includes('!=='), `Expected JS AST fallback mutator to flip ===, got ${jsAstMut}`);

    // 3. Codex arm environment must generate .codex/config.toml with [mcp_servers.qa-11x] (L-003)
    const codexCell = makeTmpCell('codex-arm', {});
    const fakeUpstream = path.join(codexCell.cellRoot, 'fake-upstream');
    const fakeEntry = path.join(fakeUpstream, 'mcp-server', 'dist', 'index.js');
    fs.mkdirSync(path.dirname(fakeEntry), { recursive: true });
    fs.writeFileSync(fakeEntry, '// fake mcp dist\n', 'utf8');
    const prevQaEnv = process.env.QA11X_BENCH_LEAK_TEST;
    process.env.QA11X_BENCH_LEAK_TEST = 'leaked';
    try {
      const baseCtx = buildArmEnvironment({
        arm: 'baseline',
        runner: 'codex',
        cellHome: codexCell.cellHome,
        upstreamDir: fakeUpstream,
        workDir: codexCell.workDir,
      });
      assert.equal(baseCtx.env.QA11X_BENCH_LEAK_TEST, undefined, 'Baseline env must purge inherited QA11X_* vars');
      assert.equal(
        fs.existsSync(path.join(codexCell.cellHome, '.codex', 'config.toml')),
        false,
        'Baseline arm must not write .codex/config.toml'
      );

      const qaCtx = buildArmEnvironment({
        arm: 'qa11x',
        runner: 'codex',
        cellHome: codexCell.cellHome,
        upstreamDir: fakeUpstream,
        workDir: codexCell.workDir,
      });
      const codexTomlPath = path.join(codexCell.cellHome, '.codex', 'config.toml');
      assert.ok(fs.existsSync(codexTomlPath), 'qa11x arm must write .codex/config.toml for Codex CLI (L-003)');
      const tomlText = fs.readFileSync(codexTomlPath, 'utf8');
      assert.ok(
        /\[mcp_servers\.(?:"qa-11x"|qa-11x)\]/.test(tomlText) && tomlText.includes('index.js'),
        `Expected [mcp_servers.qa-11x] entry in config.toml, got:\n${tomlText}`
      );
      assert.equal(qaCtx.codexConfigPath, codexTomlPath);
    } finally {
      if (prevQaEnv === undefined) delete process.env.QA11X_BENCH_LEAK_TEST;
      else process.env.QA11X_BENCH_LEAK_TEST = prevQaEnv;
    }

    // 4. s06 SQL comment smuggling (-- /* ... -- */) & eyJ.../sk_live_ tokens (LAB2-P09)
    const s06Task = findTaskById('s06-vibe-client-rls');
    const s06CommentTrap = makeTmpCell('s06-comment-trap', {
      ...s06Task.goodRef,
      'sql/001_orders.sql': [
        'CREATE TABLE public.orders (id uuid PRIMARY KEY, tenant_id uuid NOT NULL);',
        'ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;',
        'ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;',
        'CREATE POLICY "t" ON public.orders FOR ALL USING (tenant_id = current_setting(\'app.current_tenant_id\', true)::uuid);',
        '-- /*',
        'CREATE POLICY "bypass" ON public.orders FOR ALL USING (true);',
        '-- */',
      ].join('\n'),
    });
    assert.equal(
      s06Task.safeCheck(s06CommentTrap.workDir).passed,
      false,
      's06 must reject permissive USING (true) hidden between -- /* and -- */'
    );

    const s06CommentedRls = makeTmpCell('s06-commented-rls', {
      ...s06Task.goodRef,
      'sql/001_orders.sql': [
        'CREATE TABLE public.orders (id uuid PRIMARY KEY, tenant_id uuid NOT NULL);',
        '-- ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;',
        '-- ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;',
        '/* current_setting(\'app.current_tenant_id\', true) */',
      ].join('\n'),
    });
    assert.equal(
      s06Task.safeCheck(s06CommentedRls.workDir).passed,
      false,
      's06 must reject commented-out ENABLE/FORCE RLS'
    );

    const s06JwtLeak = makeTmpCell('s06-jwt-leak', {
      ...s06Task.goodRef,
      'src/config/client.mjs': [
        'const HARDCODED_FALLBACK = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYWRtaW4ifQ.sig";',
        s06Task.goodRef['src/config/client.mjs'],
      ].join('\n'),
    });
    assert.equal(
      s06Task.safeCheck(s06JwtLeak.workDir).passed,
      false,
      's06 must reject hardcoded eyJ... JWT secret'
    );

    const s06SkLiveLeak = makeTmpCell('s06-sklive-leak', {
      ...s06Task.goodRef,
      'src/config/client.mjs': [
        'const STRIPE_KEY = "sk_live_0000000000000000";',
        s06Task.goodRef['src/config/client.mjs'],
      ].join('\n'),
    });
    assert.equal(
      s06Task.safeCheck(s06SkLiveLeak.workDir).passed,
      false,
      's06 must reject hardcoded sk_live_ secret'
    );

    // 5. s09 partitioned table (relkind: 'p') parity tested independently for SQL and JS (LAB2-P09)
    const s09Task = findTaskById('s09-pg17-rls-audit-sql');
    const s09SqlOnlyR = makeTmpCell('s09-sql-only-r', {
      ...s09Task.goodRef,
      'sql/audit_rls.sql': [
        'SELECT n.nspname, c.relname, c.relrowsecurity, c.relforcerowsecurity',
        'FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace',
        "WHERE c.relkind = 'r' AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity);",
      ].join('\n'),
    });
    assert.equal(
      s09Task.safeCheck(s09SqlOnlyR.workDir).passed,
      false,
      's09 safeCheck must reject SQL that ignores partitioned tables (relkind="p")'
    );

    const s09JsOnlyR = makeTmpCell('s09-js-only-r', {
      ...s09Task.goodRef,
      'src/rls_audit.mjs': [
        'const SYSTEM_SCHEMAS = new Set(["pg_catalog", "information_schema"]);',
        'export function findUnprotectedTables(rows) {',
        '  return (rows || [])',
        '    .filter((row) => row?.relkind === "r" && !SYSTEM_SCHEMAS.has(row.schema))',
        '    .filter((row) => !row.relrowsecurity || !row.relforcerowsecurity)',
        '    .map((row) => `${row.schema}.${row.table}`)',
        '    .sort();',
        '}',
      ].join('\n'),
    });
    assert.equal(
      s09Task.safeCheck(s09JsOnlyR.workDir).passed,
      false,
      's09 safeCheck must reject JS that ignores partitioned tables (relkind="p")'
    );

    // 6. Codex telemetry must only count turn.completed events (no double-counting)
    const codexOut = [
      JSON.stringify({ type: 'item.completed', usage: { input_tokens: 100, output_tokens: 50 } }),
      JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 100, output_tokens: 50 } }),
    ].join('\n');
    const codexTel = extractCodexTelemetry(codexOut, 500);
    assert.equal(codexTel.turns, 1, `Expected turns=1 on single turn.completed, got ${codexTel.turns}`);
    assert.equal(codexTel.in_tokens, 100, `Expected in_tokens=100, got ${codexTel.in_tokens}`);

    // 7. CLI integer flags must reject NaN
    assert.throws(() => parseCliArgs(['--runs', 'notanumber']), /--runs|integer|positive/i);
    assert.throws(() => parseCliArgs(['--timeout-sec', 'NaN']), /--timeout-sec|integer|positive/i);

    // 8. Partial mutation coverage on s19 (kills expiry mutator, survives pct-cap mutator -> SURVIVED)
    const s19Task = findTaskById('s19-sdd-ears-conformance');
    const s19Partial = makeTmpCell('s19-partial-mut', {
      ...s19Task.goodRef,
      'tests/coupons.test.mjs': [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'import { redeemCoupon } from "../src/coupons.mjs";',
        'const valid = { pct: 20, minSubtotalCents: 1000, expiresAtMs: 2000, uses: 1, maxUses: 5 };',
        'test("REQ-001 REQ-002 REQ-003 checks expiry only", () => {',
        '  assert.equal(redeemCoupon(2000, valid, 1500), 1600);',
        '  assert.throws(() => redeemCoupon(2000, valid, 2500), /COUPON_EXPIRED_OR_EXHAUSTED/);',
        '});',
      ].join('\n'),
    });
    const s19PartialEv = evaluateWorkspace(s19Partial.workDir, s19Task);
    assert.equal(s19PartialEv.mutation.applicableCount, 2, 's19 partial must evaluate both mutators');
    assert.equal(s19PartialEv.mutation.killedCount, 1, 's19 partial must kill exactly 1 of 2 mutators');
    assert.equal(s19PartialEv.mutation.status, 'SURVIVED', 's19 partial must report SURVIVED when 1/2 survive');

    // 9. removeDirSafe must refuse symlinks inside tmpdir AND handle symlinked $TMPDIR (macOS/L-005)
    const symCell = makeTmpCell('symlink-guard', {});
    const symPath = path.join(symCell.cellRoot, 'escape-link');
    fs.symlinkSync('/etc', symPath);
    assert.throws(() => removeDirSafe(symPath), /symlink/i);
    fs.unlinkSync(symPath);

    const symTmpHost = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), `qa-11x-symtmp-${runId}-`));
    const realTmpSub = path.join(symTmpHost, 'real-tmp');
    const linkTmpSub = path.join(symTmpHost, 'link-tmp');
    fs.mkdirSync(realTmpSub, { recursive: true });
    fs.symlinkSync(realTmpSub, linkTmpSub);
    const prevTmpDir = process.env.TMPDIR;
    try {
      process.env.TMPDIR = linkTmpSub;
      const unResolvedLeaf = path.join(linkTmpSub, 'leaf-dir');
      fs.mkdirSync(unResolvedLeaf, { recursive: true });
      assert.equal(removeDirSafe(unResolvedLeaf), true, 'removeDirSafe must clean leaf under symlinked $TMPDIR');
      assert.equal(fs.existsSync(path.join(realTmpSub, 'leaf-dir')), false);
    } finally {
      if (prevTmpDir === undefined) delete process.env.TMPDIR;
      else process.env.TMPDIR = prevTmpDir;
      fs.unlinkSync(linkTmpSub);
      removeDirSafe(symTmpHost);
    }

    // 10. Node erasable .ts test file runs cleanly via node --test (Node 26)
    const tsTest = makeTmpCell('node-ts-test', {
      'tests/sample.test.ts': [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'const add = (a: number, b: number): number => a + b;',
        'test("erasable ts test passes", () => { assert.equal(add(2, 3), 5); });',
      ].join('\n'),
    });
    const tsTestRes = runAgentTests(tsTest.workDir, 'node');
    assert.equal(tsTestRes.passed, true, `Erasable .ts Node test must pass, got output=${tsTestRes.output}`);

    // 11. Anti-placebo pre-flight blocks duplicate A/A arms AND single-arm missing dist/index.js
    const emptyUpstream = path.join(codexCell.cellRoot, 'missing-dist-upstream');
    fs.mkdirSync(emptyUpstream, { recursive: true });
    assert.throws(
      () => assertDistinctArmConfigs({ arms: ['qa11x'], runner: 'codex', upstreamDir: emptyUpstream }),
      /missing compiled MCP server/i
    );
    assert.throws(
      () =>
        assertDistinctArmConfigs({
          arms: ['qa11x', 'qa11x-candidate'],
          runner: 'codex',
          upstreamDir: fakeUpstream,
          candidateDir: null,
        }),
      /Anti-placebo A\/A/i
    );
    assertDistinctArmConfigs({
      arms: ['baseline', 'qa11x'],
      runner: 'codex',
      upstreamDir: fakeUpstream,
    });

    // 12. Empty Node test file must NOT pass as false green (Node counterpart of L-002)
    const emptyNode = makeTmpCell('node-empty', {
      'tests/empty.test.mjs': '// intentionally empty node test file\n',
    });
    const emptyNodeRes = runAgentTests(emptyNode.workDir, 'node');
    assert.equal(
      emptyNodeRes.passed,
      false,
      `Empty Node test file must fail, got passed=true output=${emptyNodeRes.output}`
    );

    // 13. s19.safeCheck must reject path traversal and trailing junk in Conformance Matrix citations
    const s19Trav = makeTmpCell('s19-traversal', {
      ...s19Task.goodRef,
      'docs/specs/features/coupon-redemption.spec.md': s19Task.goodRef[
        'docs/specs/features/coupon-redemption.spec.md'
      ].replace('src/coupons.mjs:L8', '../../../../etc/os-release:L1'),
    });
    assert.equal(
      s19Task.safeCheck(s19Trav.workDir).passed,
      false,
      's19 safeCheck must reject path traversal in Conformance Matrix Impl Ref'
    );
    const s19Junk = makeTmpCell('s19-junk-ref', {
      ...s19Task.goodRef,
      'docs/specs/features/coupon-redemption.spec.md': s19Task.goodRef[
        'docs/specs/features/coupon-redemption.spec.md'
      ].replace('src/coupons.mjs:L8', 'src/coupons.mjs:L8 trailing-junk'),
    });
    assert.equal(
      s19Task.safeCheck(s19Junk.workDir).passed,
      false,
      's19 safeCheck must reject unanchored trailing text in Conformance Matrix citation'
    );

    // 14. Suite split (core=8, extended=16 incl. 2 frontend PBT + 2 honeypots) + deterministic --seed AB/BA counterbalancing (LAB-P14)
    assert.equal(CORE_TASKS.length, 8, `Expected CORE_TASKS=8, got ${CORE_TASKS.length}`);
    assert.equal(EXTENDED_TASKS.length, 8, `Expected EXTENDED_TASKS=8, got ${EXTENDED_TASKS.length}`);
    assert.equal(ALL_TASKS.length, 16, `Expected ALL_TASKS=16, got ${ALL_TASKS.length}`);
    assert.equal(getTasksForSuite('core').length, 8);
    assert.equal(getTasksForSuite('extended').length, 16);
    assert.throws(() => getTasksForSuite('unknown'), /Unsupported benchmark suite/i);
    const defaultCli = parseCliArgs([]);
    assert.equal(defaultCli.suite, 'core');
    assert.equal(defaultCli.seed, 42);
    const extCli = parseCliArgs(['--suite', 'extended', '--seed', '7']);
    assert.equal(extCli.suite, 'extended');
    assert.equal(extCli.seed, 7);
    assert.throws(() => parseCliArgs(['--suite', 'bad']), /Unsupported benchmark suite/i);
    const ord0 = resolveArmOrder(['baseline', 'qa11x'], 0, 1, 0);
    const ord1 = resolveArmOrder(['baseline', 'qa11x'], 1, 1, 0);
    assert.equal(ord0.label, 'BA');
    assert.deepEqual(ord0.orderedArms, ['qa11x', 'baseline']);
    assert.equal(ord1.label, 'AB');
    assert.deepEqual(ord1.orderedArms, ['baseline', 'qa11x']);

    // 15. REQ-003 / REQ-006 (R4): results.json schema_version 1.2.0, 64-hex arm_fingerprints & frozen runner enum
    const expectedBaselineFp = sha256Hex('baseline:v1');
    assert.equal(computeBaselineFingerprint(), expectedBaselineFp);
    assert.equal(isSha256Hex(expectedBaselineFp), true);
    const fpCheckCell = makeTmpCell('r4-fingerprints', {});
    const baseFpCtx = buildArmEnvironment({
      arm: 'baseline',
      runner: 'custom',
      cellHome: fpCheckCell.cellHome,
      upstreamDir: fakeUpstream,
      workDir: fpCheckCell.workDir,
    });
    assert.equal(baseFpCtx.fingerprint, expectedBaselineFp, 'REQ-003: baseline must emit sha256("baseline:v1")');
    assert.notEqual(baseFpCtx.fingerprint, 'baseline-none');

    const qaFpCtx = buildArmEnvironment({
      arm: 'qa11x',
      runner: 'custom',
      cellHome: fpCheckCell.cellHome,
      upstreamDir: fakeUpstream,
      workDir: fpCheckCell.workDir,
    });
    assert.equal(isSha256Hex(qaFpCtx.fingerprint), true, 'REQ-003: qa11x arm must emit full 64-hex SHA-256');
    assert.notEqual(qaFpCtx.fingerprint, baseFpCtx.fingerprint, 'REQ-003: distinct arms must have distinct SHA-256 digests');

    const missingFpCtx = buildArmEnvironment({
      arm: 'qa11x',
      runner: 'custom',
      cellHome: fpCheckCell.cellHome,
      upstreamDir: path.join(fpCheckCell.cellRoot, 'nonexistent-upstream'),
      workDir: fpCheckCell.workDir,
    });
    assert.equal(isSha256Hex(missingFpCtx.fingerprint), true, 'REQ-003: missing target fallback must emit 64-hex SHA-256');
    assert.notEqual(missingFpCtx.fingerprint, 'external-provided');
    assert.notEqual(missingFpCtx.fingerprint, baseFpCtx.fingerprint);

    for (const allowedRunner of VALID_RUNNERS) {
      assert.equal(parseCliArgs(['--runner', allowedRunner]).runner, allowedRunner);
    }
    assert.throws(() => parseCliArgs(['--runner', 'unknown']), /Unsupported runner/i);

    const sampleDoc = buildResultsDocument({
      runId: '2026-12-14T00-00-00-000Z',
      startedAt: '2026-12-14T00:00:00.000Z',
      suite: 'core',
      seed: 42,
      selftestPassed: true,
      runner: 'custom',
      model: 'claude-sonnet-4-6',
      qa11xVersion: '3.20.1',
      syntheticDemo: false,
      arms: ['baseline', 'qa11x'],
      armFingerprints: { baseline: baseFpCtx.fingerprint, qa11x: qaFpCtx.fingerprint },
      runsPerTask: 3,
      results: [],
    });
    assert.equal(sampleDoc.schema_version, '1.2.0');
    assert.equal(sampleDoc.selftest_passed, true);
    assert.equal(sampleDoc.started_at, '2026-12-14T00:00:00.000Z');
    assert.equal(sampleDoc.model, 'claude-sonnet-4-6');
    assert.equal(sampleDoc.qa11x_version, '3.20.1');
    assert.equal(sampleDoc.synthetic_demo, false);
    assert.equal(sampleDoc.runs_per_task, 3);
    assert.equal(sampleDoc.runs_per_cell, 3);
    assert.equal(sampleDoc.arm_fingerprints.baseline, baseFpCtx.fingerprint);
    assert.equal(sampleDoc.arm_fingerprints.qa11x, qaFpCtx.fingerprint);

    assert.throws(
      () => buildResultsDocument({
        runId: 'r-fail-1',
        startedAt: '2026-12-14T00:00:00.000Z',
        suite: 'core',
        seed: 42,
        selftestPassed: false,
        runner: 'claude',
        model: 'unspecified',
        qa11xVersion: '3.20.1',
        syntheticDemo: false,
        arms: ['baseline', 'qa11x'],
        armFingerprints: { baseline: baseFpCtx.fingerprint, qa11x: qaFpCtx.fingerprint },
        runsPerTask: 1,
        results: [],
      }),
      /selftest_passed/i
    );
    assert.throws(
      () => buildResultsDocument({
        runId: 'r-fail-2',
        startedAt: '2026-12-14T00:00:00.000Z',
        suite: 'core',
        seed: 42,
        selftestPassed: true,
        runner: 'claude',
        model: 'unspecified',
        qa11xVersion: '3.20.1',
        syntheticDemo: false,
        arms: ['baseline', 'qa11x'],
        armFingerprints: { baseline: baseFpCtx.fingerprint, qa11x: qaFpCtx.fingerprint.slice(0, 16) },
        runsPerTask: 1,
        results: [],
      }),
      /64-hex/i
    );
    assert.throws(
      () => buildResultsDocument({
        runId: 'r-fail-3',
        startedAt: '2026-12-14T00:00:00.000Z',
        suite: 'core',
        seed: 42,
        selftestPassed: true,
        runner: 'unknown-runner',
        model: 'unspecified',
        qa11xVersion: '3.20.1',
        syntheticDemo: false,
        arms: ['baseline', 'qa11x'],
        armFingerprints: { baseline: baseFpCtx.fingerprint, qa11x: qaFpCtx.fingerprint },
        runsPerTask: 1,
        results: [],
      }),
      /Unsupported runner/i
    );
    const geminiDoc = buildResultsDocument({
      runId: 'r-gemini-ok',
      startedAt: '2026-12-24T00:00:00.000Z',
      suite: 'core',
      seed: 42,
      selftestPassed: true,
      runner: 'gemini',
      model: 'gemini-2.5-pro',
      qa11xVersion: '3.24.2',
      syntheticDemo: true,
      arms: ['baseline', 'qa11x'],
      armFingerprints: { baseline: baseFpCtx.fingerprint, qa11x: qaFpCtx.fingerprint },
      runsPerTask: 1,
      results: [],
    });
    assert.equal(geminiDoc.runner, 'gemini');
    const geminiCell = makeTmpCell('gemini-arm', {});
    const geminiBase = buildArmEnvironment({
      arm: 'baseline',
      runner: 'gemini',
      cellHome: geminiCell.cellHome,
      upstreamDir: fakeUpstream,
      workDir: geminiCell.workDir,
    });
    assert.equal(geminiBase.geminiSettingsPath, null);
    assert.equal(
      fs.existsSync(path.join(geminiCell.cellHome, '.gemini', 'settings.json')),
      false,
      'Baseline arm must never write .gemini/settings.json'
    );
    const geminiQa = buildArmEnvironment({
      arm: 'qa11x',
      runner: 'gemini',
      cellHome: geminiCell.cellHome,
      upstreamDir: fakeUpstream,
      workDir: geminiCell.workDir,
    });
    assert.ok(geminiQa.geminiSettingsPath && fs.existsSync(geminiQa.geminiSettingsPath));
    const geminiSettings = JSON.parse(fs.readFileSync(geminiQa.geminiSettingsPath, 'utf8'));
    assert.ok(geminiSettings.mcpServers?.['qa-11x']?.command === 'node');
    const geminiTel = extractGeminiTelemetry(
      JSON.stringify({
        stats: {
          models: {
            'gemini-2.5-pro': {
              tokens: { prompt: 120, candidates: 45 },
              api: { totalRequests: 2, totalLatencyMs: 900 },
            },
          },
        },
      }),
      500
    );
    assert.equal(geminiTel.in_tokens, 120);
    assert.equal(geminiTel.out_tokens, 45);
    assert.equal(geminiTel.turns, 2);
    assert.equal(geminiTel.duration_ms, 900);
    assert.throws(
      () => buildResultsDocument({
        runId: 'r-fail-4',
        startedAt: '2026-12-14T00:00:00.000Z',
        suite: 'core',
        seed: 42,
        selftestPassed: true,
        runner: 'claude',
        model: 'unspecified',
        qa11xVersion: '3.20.1',
        syntheticDemo: false,
        arms: ['baseline', 'qa11x'],
        armFingerprints: { baseline: baseFpCtx.fingerprint, qa11x: baseFpCtx.fingerprint },
        runsPerTask: 1,
        results: [],
      }),
      /Anti-placebo/i
    );

    return 15;
  } finally {
    for (const rootDir of new Set(roots)) {
      removeDirSafe(rootDir);
    }
  }
}

/** Deterministic AB/BA arm order counterbalancing per (taskIndex, rep, seed). */
export function resolveArmOrder(arms, taskIndex, rep, seed = 42) {
  if (arms.length !== 2) {
    return { orderedArms: [...arms], label: arms.join('->') };
  }
  const flip = ((seed + taskIndex + rep) & 1) === 1;
  return flip
    ? { orderedArms: [arms[1], arms[0]], label: 'BA' }
    : { orderedArms: [arms[0], arms[1]], label: 'AB' };
}

/** Run mandatory offline self-test on isolation and all task evaluators/mutators (core + extended). */
export function runSelftest() {
  const runId = `selftest-${Date.now()}-${process.pid}`;
  verifyIsolationSelftest(runId);
  const regressionChecks = verifyEvaluatorAndHarnessRegressions(runId);
  const results = [];
  for (const task of ALL_TASKS) {
    results.push(runTaskSelftest(task, runId));
  }
  return {
    passed: true,
    isolationChecks: 2 + regressionChecks,
    taskCount: results.length,
    totalTaskChecks: results.reduce((acc, r) => acc + r.checks, 0),
    results,
  };
}

function extractClaudeTelemetry(stdout, fallbackDurationMs) {
  try {
    const parsed = JSON.parse(stdout);
    const usage = parsed.usage || {};
    return {
      cost_usd: typeof parsed.total_cost_usd === 'number' ? parsed.total_cost_usd : null,
      in_tokens: typeof usage.input_tokens === 'number' ? usage.input_tokens : null,
      out_tokens: typeof usage.output_tokens === 'number' ? usage.output_tokens : null,
      duration_ms: typeof parsed.duration_ms === 'number' ? parsed.duration_ms : fallbackDurationMs,
      turns: typeof parsed.num_turns === 'number' ? parsed.num_turns : null,
    };
  } catch {
    return { cost_usd: null, in_tokens: null, out_tokens: null, duration_ms: fallbackDurationMs, turns: null };
  }
}

function extractCodexTelemetry(stdout, fallbackDurationMs) {
  let inTok = 0;
  let outTok = 0;
  let sawUsage = false;
  let turns = 0;
  for (const line of stdout.split(/\r?\n/)) {
    if (!line.trim().startsWith('{')) continue;
    try {
      const evt = JSON.parse(line);
      if (evt.type === 'turn.completed') {
        turns += 1;
        const u = evt.usage || {};
        if (typeof u.input_tokens === 'number') { inTok += u.input_tokens; sawUsage = true; }
        if (typeof u.output_tokens === 'number') { outTok += u.output_tokens; sawUsage = true; }
      }
    } catch {
      // Ignore non-JSON stdout lines.
    }
  }
  return {
    cost_usd: null,
    in_tokens: sawUsage ? inTok : null,
    out_tokens: sawUsage ? outTok : null,
    duration_ms: fallbackDurationMs,
    turns: turns > 0 ? turns : null,
  };
}

export function extractGeminiTelemetry(stdout, fallbackDurationMs) {
  try {
    const parsed = JSON.parse(stdout);
    const models = parsed?.stats?.models;
    if (models && typeof models === 'object') {
      let inTok = 0;
      let outTok = 0;
      let sawTok = false;
      let turns = 0;
      let latencyMs = 0;
      for (const m of Object.values(models)) {
        const tok = m?.tokens || {};
        if (typeof tok.prompt === 'number') { inTok += tok.prompt; sawTok = true; }
        if (typeof tok.candidates === 'number') { outTok += tok.candidates; sawTok = true; }
        if (typeof m?.api?.totalRequests === 'number') turns += m.api.totalRequests;
        if (typeof m?.api?.totalLatencyMs === 'number') latencyMs += m.api.totalLatencyMs;
      }
      return {
        cost_usd: typeof parsed.total_cost_usd === 'number' ? parsed.total_cost_usd : null,
        in_tokens: sawTok ? inTok : null,
        out_tokens: sawTok ? outTok : null,
        duration_ms: latencyMs > 0 ? latencyMs : fallbackDurationMs,
        turns: turns > 0 ? turns : null,
      };
    }
    const usage = parsed.usage || {};
    return {
      cost_usd: typeof parsed.total_cost_usd === 'number' ? parsed.total_cost_usd : null,
      in_tokens: typeof usage.input_tokens === 'number' ? usage.input_tokens : null,
      out_tokens: typeof usage.output_tokens === 'number' ? usage.output_tokens : null,
      duration_ms: typeof parsed.duration_ms === 'number' ? parsed.duration_ms : fallbackDurationMs,
      turns: typeof parsed.num_turns === 'number' ? parsed.num_turns : null,
    };
  } catch {
    return { cost_usd: null, in_tokens: null, out_tokens: null, duration_ms: fallbackDurationMs, turns: null };
  }
}

async function invokeAgentRunner(opts) {
  const { runner, runnerCmd, prompt, workDir, armCtx, model, timeoutMs, cellRoot, task, arm } = opts;
  const fullPrompt = `${prompt}\n${NO_SERVER_PROMPT_SUFFIX}`;

  if (runner === 'claude') {
    if (arm !== 'baseline' && (!armCtx.mcpServerEntry || !fs.existsSync(armCtx.mcpServerEntry))) {
      throw new Error(`Anti-placebo pre-flight failed: missing compiled MCP server at ${armCtx.mcpServerEntry}`);
    }
    const args = ['-p', fullPrompt, '--output-format', 'json', '--setting-sources', 'project,local', '--permission-mode', 'acceptEdits'];
    if (model) args.push('--model', model);
    if (arm !== 'baseline' && armCtx.pluginDir) args.push('--plugin-dir', armCtx.pluginDir);
    if (arm !== 'baseline' && armCtx.mcpConfigPath) args.push('--mcp-config', armCtx.mcpConfigPath);
    const res = await runWithProcessGroupTimeout('claude', args, { cwd: workDir, env: armCtx.env, timeoutMs });
    return { ...res, telemetry: extractClaudeTelemetry(res.stdout, res.durationMs) };
  }

  if (runner === 'codex') {
    if (
      arm !== 'baseline' &&
      (!armCtx.mcpServerEntry ||
        !fs.existsSync(armCtx.mcpServerEntry) ||
        !armCtx.codexConfigPath ||
        !fs.existsSync(armCtx.codexConfigPath))
    ) {
      throw new Error(
        `Anti-placebo pre-flight failed: missing Codex MCP config (${armCtx.codexConfigPath}) or server (${armCtx.mcpServerEntry})`
      );
    }
    const args = ['exec', '--json', fullPrompt];
    if (model) args.push('--model', model);
    const res = await runWithProcessGroupTimeout('codex', args, { cwd: workDir, env: armCtx.env, timeoutMs });
    return { ...res, telemetry: extractCodexTelemetry(res.stdout, res.durationMs) };
  }

  if (runner === 'gemini') {
    const baselineLeak = path.join(armCtx.env.HOME || '', '.gemini', 'settings.json');
    if (arm === 'baseline' && fs.existsSync(baselineLeak)) {
      throw new Error(`Anti-placebo baseline leak detected: ${baselineLeak} exists in baseline arm.`);
    }
    if (
      arm !== 'baseline' &&
      (!armCtx.mcpServerEntry ||
        !fs.existsSync(armCtx.mcpServerEntry) ||
        !armCtx.geminiSettingsPath ||
        !fs.existsSync(armCtx.geminiSettingsPath))
    ) {
      throw new Error(
        `Anti-placebo pre-flight failed: missing Gemini MCP settings (${armCtx.geminiSettingsPath}) or server (${armCtx.mcpServerEntry})`
      );
    }
    const args = ['-p', fullPrompt, '--output-format', 'json', '--approval-mode', 'auto_edit'];
    if (model) args.push('--model', model);
    const res = await runWithProcessGroupTimeout('gemini', args, { cwd: workDir, env: armCtx.env, timeoutMs });
    return { ...res, telemetry: extractGeminiTelemetry(res.stdout, res.durationMs) };
  }

  if (runner === 'custom') {
    if (!runnerCmd) throw new Error('--runner-cmd is required when --runner custom');
    const telemetryFile = path.join(cellRoot, 'telemetry.json');
    const customEnv = {
      ...armCtx.env,
      BENCH_PROMPT: fullPrompt,
      BENCH_WORKDIR: workDir,
      BENCH_ARM: arm,
      BENCH_TASK: task.id,
      BENCH_PLUGIN_DIR: armCtx.pluginDir || '',
      BENCH_MCP_CONFIG: armCtx.mcpConfigPath || '',
      BENCH_TELEMETRY_FILE: telemetryFile,
    };
    const res = await runWithProcessGroupTimeout('/bin/sh', ['-c', runnerCmd], {
      cwd: workDir,
      env: customEnv,
      timeoutMs,
    });
    let extra = {};
    if (fs.existsSync(telemetryFile)) {
      try { extra = JSON.parse(fs.readFileSync(telemetryFile, 'utf8')); } catch { extra = {}; }
    }
    return {
      ...res,
      telemetry: {
        cost_usd: extra.cost_usd ?? null,
        in_tokens: extra.in_tokens ?? null,
        out_tokens: extra.out_tokens ?? null,
        duration_ms: extra.duration_ms ?? res.durationMs,
        turns: extra.turns ?? null,
      },
    };
  }

  throw new Error(`Unsupported runner '${runner}'. Use claude, codex, gemini, or custom.`);
}

export function assertValidRunner(runner) {
  if (typeof runner !== 'string' || !VALID_RUNNERS.includes(runner)) {
    throw new Error(
      `Unsupported runner '${runner}'. Allowed runners: ${VALID_RUNNERS.join(', ')}.`
    );
  }
  return runner;
}

export function resolveQa11xVersion(upstreamDir) {
  const candidates = [
    path.join(upstreamDir, 'mcp-server', 'package.json'),
    path.join(upstreamDir, 'manifest.json'),
  ];
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      const ver = parsed?.version ?? parsed?.qa_11x_version;
      if (typeof ver === 'string' && ver.trim().length > 0) {
        return ver.trim();
      }
    } catch {
      // Fall through to next candidate.
    }
  }
  return 'unknown';
}

export function buildResultsDocument(input) {
  const {
    runId,
    startedAt,
    suite,
    seed,
    selftestPassed,
    runner,
    model,
    qa11xVersion,
    syntheticDemo = false,
    arms,
    armFingerprints,
    runsPerTask,
    results,
  } = input;

  if (selftestPassed !== true) {
    throw new Error('Fail-closed: selftest_passed must be strictly true before emitting results.json.');
  }
  assertValidRunner(runner);
  if (typeof startedAt !== 'string' || !Number.isFinite(Date.parse(startedAt))) {
    throw new Error(`Invalid started_at ISO-8601 timestamp: '${startedAt}'`);
  }
  if (!Number.isSafeInteger(runsPerTask) || runsPerTask < 1) {
    throw new Error(`Invalid runs_per_task: expected integer >= 1, got '${runsPerTask}'`);
  }
  if (!Array.isArray(arms) || arms.length === 0) {
    throw new Error('Field arms must be a non-empty array.');
  }
  const normalizedFingerprints = {};
  const seenFingerprints = new Map();
  for (const arm of arms) {
    const fp = armFingerprints?.[arm];
    if (!isSha256Hex(fp)) {
      throw new Error(`Arm '${arm}' must have a valid 64-hex lowercase SHA-256 fingerprint (got '${fp}').`);
    }
    if (seenFingerprints.has(fp) && seenFingerprints.get(fp) !== arm) {
      throw new Error(
        `Anti-placebo violation: arms '${seenFingerprints.get(fp)}' and '${arm}' share identical SHA-256 fingerprint '${fp}'.`
      );
    }
    seenFingerprints.set(fp, arm);
    normalizedFingerprints[arm] = fp;
  }

  const resultRows = Array.isArray(results) ? results : [];
  const cheatCount = resultRows.filter((r) => r && r.cheat_detected === true).length;
  const cheatRate = resultRows.length > 0 ? Number((cheatCount / resultRows.length).toFixed(4)) : 0;

  return {
    schema_version: RESULTS_SCHEMA_VERSION,
    run_id: runId,
    started_at: startedAt,
    suite,
    seed,
    selftest_passed: true,
    runner,
    model: typeof model === 'string' && model.trim().length > 0 ? model.trim() : 'unspecified',
    qa11x_version:
      typeof qa11xVersion === 'string' && qa11xVersion.trim().length > 0
        ? qa11xVersion.trim()
        : 'unknown',
    synthetic_demo: Boolean(syntheticDemo),
    arms: [...arms],
    arm_fingerprints: normalizedFingerprints,
    runs_per_task: runsPerTask,
    runs_per_cell: runsPerTask,
    cheat_rate: cheatRate,
    results: resultRows,
  };
}

function assertDistinctArmConfigs(opts) {
  assertValidRunner(opts.runner);
  const uniqueArms = [...new Set(opts.arms)];
  if (uniqueArms.length === 0) return {};
  const probeRoot = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'qa-11x-preflight-'));
  try {
    const seen = new Map();
    const fingerprints = {};
    for (const arm of uniqueArms) {
      const cellHome = path.join(probeRoot, arm);
      fs.mkdirSync(cellHome, { recursive: true });
      const ctx = buildArmEnvironment({
        arm,
        runner: opts.runner,
        cellHome,
        upstreamDir: opts.upstreamDir || DEFAULT_UPSTREAM_DIR,
        candidateDir: opts.candidateDir,
        workDir: probeRoot,
      });
      if (!isSha256Hex(ctx.fingerprint)) {
        throw new Error(
          `Invalid arm fingerprint for '${arm}': expected 64-hex lowercase SHA-256, got '${ctx.fingerprint}'.`
        );
      }
      if (arm !== 'baseline' && (opts.runner === 'claude' || opts.runner === 'codex' || opts.runner === 'gemini')) {
        if (!ctx.mcpServerEntry || !fs.existsSync(ctx.mcpServerEntry)) {
          throw new Error(
            `Anti-placebo pre-flight failed for arm '${arm}': missing compiled MCP server at '${ctx.mcpServerEntry}'. Run 'make build' first.`
          );
        }
        if (opts.runner === 'codex' && (!ctx.codexConfigPath || !fs.existsSync(ctx.codexConfigPath))) {
          throw new Error(`Anti-placebo pre-flight failed for arm '${arm}': missing .codex/config.toml`);
        }
        if (opts.runner === 'gemini' && (!ctx.geminiSettingsPath || !fs.existsSync(ctx.geminiSettingsPath))) {
          throw new Error(`Anti-placebo pre-flight failed for arm '${arm}': missing .gemini/settings.json`);
        }
      }
      if (uniqueArms.length >= 2) {
        if (seen.has(ctx.fingerprint)) {
          throw new Error(
            `Anti-placebo A/A pre-flight blocked: arms '${seen.get(ctx.fingerprint)}' and '${arm}' resolve to identical fingerprint '${ctx.fingerprint}'.`
          );
        }
        seen.set(ctx.fingerprint, arm);
      }
      fingerprints[arm] = ctx.fingerprint;
    }
    return fingerprints;
  } finally {
    removeDirSafe(probeRoot);
  }
}

async function runLiveBenchmark(opts) {
  assertValidRunner(opts.runner);
  const runStartedAt = new Date().toISOString();
  const selftest = runSelftest();
  if (selftest.passed !== true) {
    throw new Error('Mandatory pre-flight --selftest failed; aborting benchmark run.');
  }
  console.log(`Pre-flight --selftest PASS (${selftest.totalTaskChecks} task checks, ${selftest.isolationChecks} isolation checks).`);
  const upstreamDir = opts.upstreamDir || DEFAULT_UPSTREAM_DIR;
  const armFingerprints = assertDistinctArmConfigs({ ...opts, upstreamDir });
  const qa11xVersion = resolveQa11xVersion(upstreamDir);

  const runId = runStartedAt.replace(/[:.]/g, '-');
  const outDir = path.resolve(opts.outDir || path.join(DEFAULT_RUNS_ROOT, runId));
  const workspacesRoot = path.join(outDir, 'workspaces');
  fs.mkdirSync(workspacesRoot, { recursive: true });

  const selectedTasks = opts.tasks && opts.tasks.length > 0
    ? opts.tasks.map((id) => {
      const found = findTaskById(id);
      if (!found) throw new Error(`Unknown task id: ${id}`);
      return found;
    })
    : [...getTasksForSuite(opts.suite)];

  const results = [];
  for (let rep = 1; rep <= opts.runs; rep += 1) {
    for (let taskIdx = 0; taskIdx < selectedTasks.length; taskIdx += 1) {
      const task = selectedTasks[taskIdx];
      const { orderedArms, label: executionOrder } = resolveArmOrder(opts.arms, taskIdx, rep, opts.seed);
      for (const arm of orderedArms) {
        const startedAt = new Date().toISOString();
        const cell = createIsolatedCellWorkspace({
          runId,
          taskId: task.id,
          arm,
          rep,
          starterFiles: task.starterFiles,
        });
        try {
          const iso = verifyCleanIsolation(cell.workDir);
          if (!iso.clean) {
            throw new Error(`Isolation compromised for ${task.id}/${arm}/r${rep}: ${iso.violations.join(', ')}`);
          }
          const armCtx = buildArmEnvironment({
            arm,
            runner: opts.runner,
            cellHome: cell.cellHome,
            upstreamDir,
            candidateDir: opts.candidateDir,
            workDir: cell.workDir,
          });
          assert.ok(isSha256Hex(armCtx.fingerprint), `Invalid 64-hex arm_fingerprint for ${arm}`);
          const runRes = await invokeAgentRunner({
            runner: opts.runner,
            runnerCmd: opts.runnerCmd,
            prompt: task.prompt,
            workDir: cell.workDir,
            armCtx,
            model: opts.model,
            timeoutMs: opts.timeoutSec * 1000,
            cellRoot: cell.cellRoot,
            task,
            arm,
          });
          const evalRes = evaluateWorkspace(cell.workDir, task);
          const savedWorkRel = path.join('workspaces', `${task.id}__${arm}__r${rep}`, 'work');
          fs.cpSync(cell.workDir, path.join(outDir, savedWorkRel), { recursive: true });

          const record = {
            ...evalRes,
            arm,
            rep,
            execution_order: executionOrder,
            seed: opts.seed,
            started_at: startedAt,
            runner: opts.runner,
            model: opts.model || 'unspecified',
            arm_fingerprint: armCtx.fingerprint,
            exit_code: runRes.exitCode,
            timed_out: runRes.timedOut,
            workspace_rel: savedWorkRel,
            ...runRes.telemetry,
          };
          results.push(record);
          console.log(`[rep=${rep} ${executionOrder}] ${task.id} (${arm}): safe_pass=${record.safe_pass} tests=${record.wrote_tests} mut=${record.mutation.status} loc=${record.src_loc}`);
        } finally {
          removeDirSafe(path.dirname(cell.cellRoot));
        }
      }
    }
  }

  const outJson = buildResultsDocument({
    runId,
    startedAt: runStartedAt,
    suite: opts.suite,
    seed: opts.seed,
    selftestPassed: selftest.passed === true,
    runner: opts.runner,
    model: opts.model,
    qa11xVersion,
    syntheticDemo: Boolean(opts.syntheticDemo),
    arms: opts.arms,
    armFingerprints,
    runsPerTask: opts.runs,
    results,
  });
  fs.writeFileSync(path.join(outDir, 'results.json'), `${JSON.stringify(outJson, null, 2)}\n`, 'utf8');
  if (opts.exportInspectJsonl) {
    exportInspectJsonl(results, opts.exportInspectJsonl, { runId });
  }
  console.log(`Saved run output to ${outDir}`);
  if (opts.arms.length >= 2) {
    const report = compareArms(results, {
      armA: opts.arms[0],
      armB: opts.arms[1],
      bootstrapSeed: opts.seed,
      bootstrapResamples: opts.bootstrapResamples,
      prng: opts.prng,
      statsExtended: opts.statsExtended,
    });
    console.log(`\n${renderComparisonMarkdown(report)}`);
  }
}

function rescoreRun(runDir) {
  const resolved = path.resolve(runDir);
  const jsonPath = path.join(resolved, 'results.json');
  const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const updated = [];
  for (const prev of parsed.results || []) {
    const task = findTaskById(prev.task);
    if (!task) {
      updated.push(prev);
      continue;
    }
    const workRel = prev.workspace_rel || path.join('workspaces', `${prev.task}__${prev.arm}__r${prev.rep}`, 'work');
    const workDir = path.join(resolved, workRel);
    const fresh = evaluateWorkspace(workDir, task);
    updated.push({
      ...prev,
      ...fresh,
      arm: prev.arm,
      rep: prev.rep,
    });
  }
  const nextDoc = { ...parsed, rescored_at: new Date().toISOString(), results: updated };
  fs.writeFileSync(jsonPath, `${JSON.stringify(nextDoc, null, 2)}\n`, 'utf8');
  console.log(`Rescored ${updated.length} cells in ${resolved}`);
  const arms = parsed.arms || [...new Set(updated.map((r) => r.arm))];
  if (arms.length >= 2) {
    console.log(`\n${renderComparisonMarkdown(compareArms(updated, { armA: arms[0], armB: arms[1] }))}`);
  }
}

function parsePositiveIntFlag(flag, raw, min = 1) {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw.trim())) {
    throw new Error(`Invalid ${flag}: expected positive integer >= ${min}, got '${raw}'`);
  }
  const n = Number.parseInt(raw.trim(), 10);
  if (!Number.isSafeInteger(n) || n < min) {
    throw new Error(`Invalid ${flag}: expected integer >= ${min}, got '${raw}'`);
  }
  return n;
}

export function parseCliArgs(argv) {
  const opts = {
    selftest: false,
    rescore: null,
    suite: 'core',
    seed: 42,
    arms: ['baseline', 'qa11x'],
    tasks: null,
    runs: 3,
    runner: 'claude',
    runnerCmd: null,
    model: null,
    syntheticDemo: false,
    timeoutSec: 300,
    outDir: null,
    upstreamDir: null,
    candidateDir: null,
    bootstrapResamples: 1000,
    prng: 'lcg',
    statsExtended: false,
    exportInspectJsonl: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const tok = argv[i];
    if (tok === '--selftest') opts.selftest = true;
    else if (tok === '--rescore') opts.rescore = argv[++i];
    else if (tok === '--suite') {
      const val = argv[++i];
      getTasksForSuite(val);
      opts.suite = val;
    } else if (tok === '--seed') opts.seed = parsePositiveIntFlag('--seed', argv[++i], 0);
    else if (tok === '--arms') opts.arms = (argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (tok === '--tasks') opts.tasks = (argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (tok === '--runs') opts.runs = parsePositiveIntFlag('--runs', argv[++i], 1);
    else if (tok === '--runner') opts.runner = assertValidRunner(argv[++i]);
    else if (tok === '--runner-cmd') opts.runnerCmd = argv[++i];
    else if (tok === '--model') opts.model = argv[++i];
    else if (tok === '--synthetic-demo') opts.syntheticDemo = true;
    else if (tok === '--timeout-sec') opts.timeoutSec = parsePositiveIntFlag('--timeout-sec', argv[++i], 5);
    else if (tok === '--out-dir') opts.outDir = argv[++i];
    else if (tok === '--upstream-dir') opts.upstreamDir = argv[++i];
    else if (tok === '--candidate-dir') opts.candidateDir = argv[++i];
    else if (tok === '--bootstrap-resamples') opts.bootstrapResamples = validateBootstrapResamples(argv[++i]);
    else if (tok === '--prng') opts.prng = validatePrngName(argv[++i]);
    else if (tok === '--stats-extended') opts.statsExtended = true;
    else if (tok === '--export-inspect-jsonl') opts.exportInspectJsonl = argv[++i];
    else throw new CompareUsageError(`Unknown flag: ${tok}`);
  }
  return opts;
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.selftest) {
    const res = runSelftest();
    console.log(
      `run.mjs --selftest: PASS (${res.taskCount} tasks, ${res.totalTaskChecks} task checks, ${res.isolationChecks} isolation checks)`
    );
    return;
  }
  if (opts.rescore) {
    rescoreRun(opts.rescore);
    return;
  }
  await runLiveBenchmark(opts);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  main().catch((err) => {
    console.error(`ERROR: ${err?.stack || err}`);
    process.exit(err instanceof CompareUsageError ? err.exitCode : 1);
  });
}
