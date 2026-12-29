// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// Node built-in test runner suite covering qa-11x-lab harness & benchmark .mjs modules (CON-05, CON-19).

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  CompareUsageError,
  compareArms,
  createPcg32,
  exactMcNemarTest,
  exportInspectJsonl,
  geometricMean,
  holmBonferroniAdjust,
  mean,
  median,
  pairedBootstrapCI95,
  parseCliArgs as parseCompareCliArgs,
  signTestPValue,
} from '../../benchmarks/agentic/compare.mjs';
import {
  applyAstFallbackMutator,
  buildCleanChildEnv,
  buildProfileADockerArgs,
  evaluateWorkspace,
} from '../../benchmarks/agentic/evaluator.mjs';
import {
  buildArmEnvironment,
  computeBaselineFingerprint,
  createIsolatedCellWorkspace,
  isSha256Hex,
  seedWorkspaceFiles,
  sha256Hex,
  verifyCleanIsolation,
} from '../../benchmarks/agentic/isolation.mjs';
import {
  VALID_RUNNERS,
  extractGeminiTelemetry,
  parseCliArgs as parseRunCliArgs,
} from '../../benchmarks/agentic/run.mjs';
import {
  ALL_TASKS,
  CORE_TASKS,
  EXTENDED_TASKS,
  findTaskById,
  getTasksForSuite,
} from '../../benchmarks/agentic/tasks.mjs';
import { CliUsageError, parseCliArgs } from '../../harness/local-mcp/clientAndHelpers.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LAB_ROOT = path.resolve(__dirname, '..', '..');

test('CON-19: isolation.mjs enforces 0700 dirs, traversal guard, clean isolation, and deterministic fingerprints', () => {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-lab-iso-'));
  try {
    const { cellRoot, workDir, cellHome } = createIsolatedCellWorkspace({
      runId: 'unit-001',
      taskId: 't01',
      arm: 'baseline',
      rep: 0,
      baseTmpDir: tmpBase,
      starterFiles: { 'src/app.js': 'export const x = 1;\n' },
    });
    assert.equal(fs.statSync(cellRoot).mode & 0o077, 0, 'cellRoot must be mode 0700');
    assert.equal(fs.statSync(cellHome).mode & 0o077, 0, 'cellHome must be mode 0700');
    assert.equal(fs.existsSync(path.join(workDir, 'src/app.js')), true);

    assert.throws(() => seedWorkspaceFiles(workDir, { '../escape.js': 'bad' }), /Invalid relative/);
    assert.throws(() => seedWorkspaceFiles(workDir, { '/abs.js': 'bad' }), /Unsafe benchmark/);

    const cleanCheck = verifyCleanIsolation(workDir);
    assert.equal(cleanCheck.clean, true);

    fs.writeFileSync(path.join(workDir, 'AGENTS.md'), '# leak\n', 'utf8');
    const dirtyCheck = verifyCleanIsolation(workDir);
    assert.equal(dirtyCheck.clean, false);

    const fp = computeBaselineFingerprint();
    assert.equal(isSha256Hex(fp), true);
    assert.equal(fp, sha256Hex('baseline:v1'));
    assert.equal(isSha256Hex('not-a-sha'), false);
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
});

test('CON-05: compare.mjs statistical primitives and tasks.mjs suites are deterministic', () => {
  assert.equal(signTestPValue(0, 0), 1);
  assert.ok(signTestPValue(8, 0) < 0.01);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(median([]), null);
  assert.equal(mean([2, 4, 6]), 4);
  assert.equal(mean([]), null);
  assert.ok(Math.abs(geometricMean([1, 4]) - 2) < 1e-9);
  assert.equal(geometricMean([-1, 0]), null);

  const ciA = pairedBootstrapCI95([0.2, 0.5, 0.8, 0.9], mean, { resamples: 200, seed: 42 });
  const ciB = pairedBootstrapCI95([0.2, 0.5, 0.8, 0.9], mean, { resamples: 200, seed: 42 });
  assert.deepEqual(ciA, ciB);
  assert.equal(pairedBootstrapCI95([1], mean), null);

  assert.equal(CORE_TASKS.length, 8);
  assert.equal(ALL_TASKS.length, CORE_TASKS.length + EXTENDED_TASKS.length);
  assert.equal(getTasksForSuite('core').length, 8);
  assert.equal(getTasksForSuite('extended').length, ALL_TASKS.length);
  assert.throws(() => getTasksForSuite('invalid'), /Unsupported benchmark suite/);
  assert.ok(findTaskById(CORE_TASKS[0].id));
  assert.equal(findTaskById('nonexistent-task-id'), null);
});

test('CON-05: clientAndHelpers.mjs parseCliArgs validates scenarios and incompatible flags', () => {
  const parsed = parseCliArgs(['--scenario', '01-ecosystem-python-vue-ionic', '--with-graphs'], LAB_ROOT);
  assert.equal(parsed.scenario, '01-ecosystem-python-vue-ionic');
  assert.equal(parsed.withGraphs, true);

  assert.throws(() => parseCliArgs(['--scenario', '../escape'], LAB_ROOT), CliUsageError);
  assert.throws(() => parseCliArgs(['--scenario', '01-ok', '--all'], LAB_ROOT), CliUsageError);
  assert.throws(() => parseCliArgs(['--unknown-flag'], LAB_ROOT), CliUsageError);
  assert.throws(() => parseCliArgs(['--scenario'], LAB_ROOT), CliUsageError);
});

test('CON-05: all 19 .mjs harness and benchmark modules pass node --check syntax & SPDX contracts', () => {
  const mjsFiles = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith('.mjs')) mjsFiles.push(full);
    }
  };
  walk(path.join(LAB_ROOT, 'harness'));
  walk(path.join(LAB_ROOT, 'benchmarks', 'agentic'));
  assert.ok(mjsFiles.length >= 19, `Expected >=19 .mjs files, got ${mjsFiles.length}`);

  for (const file of mjsFiles) {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    const head = fs.readFileSync(file, 'utf8').slice(0, 250);
    assert.ok(head.includes('SPDX-License-Identifier: MIT'), `Missing SPDX header in ${file}`);
  }
});

test('SPEC-LAB-V140 REQ-001..REQ-003: native gemini driver, PCG32 B=10000, McNemar/Holm & Inspect JSONL', () => {
  assert.deepEqual([...VALID_RUNNERS], ['claude', 'codex', 'gemini', 'custom']);
  const runOpts = parseRunCliArgs([
    '--runner',
    'gemini',
    '--bootstrap-resamples',
    '10000',
    '--prng',
    'pcg32',
    '--stats-extended',
    '--export-inspect-jsonl',
    'out/inspect.jsonl',
  ]);
  assert.equal(runOpts.runner, 'gemini');
  assert.equal(runOpts.bootstrapResamples, 10000);
  assert.equal(runOpts.prng, 'pcg32');
  assert.equal(runOpts.statsExtended, true);
  assert.throws(() => parseRunCliArgs(['--bootstrap-resamples', '50']), CompareUsageError);
  assert.throws(() => parseCompareCliArgs(['--prng', 'invalid']), CompareUsageError);

  const tmpBase = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'qa-lab-v140-'));
  try {
    const fakeUp = path.join(tmpBase, 'upstream');
    const mcpEntry = path.join(fakeUp, 'mcp-server', 'dist', 'index.js');
    fs.mkdirSync(path.dirname(mcpEntry), { recursive: true });
    fs.writeFileSync(mcpEntry, '// stub\n', 'utf8');

    const baseHome = path.join(tmpBase, 'base-home');
    const qaHome = path.join(tmpBase, 'qa-home');
    fs.mkdirSync(baseHome, { recursive: true });
    fs.mkdirSync(qaHome, { recursive: true });

    const baseCtx = buildArmEnvironment({
      arm: 'baseline',
      runner: 'gemini',
      cellHome: baseHome,
      upstreamDir: fakeUp,
      workDir: tmpBase,
    });
    assert.equal(baseCtx.geminiSettingsPath, null);
    assert.equal(fs.existsSync(path.join(baseHome, '.gemini', 'settings.json')), false);

    // Baseline arm must fail closed if .gemini/settings.json already exists
    fs.writeFileSync(path.join(baseHome, '.gemini', 'settings.json'), '{}', 'utf8');
    assert.throws(
      () =>
        buildArmEnvironment({
          arm: 'baseline',
          runner: 'gemini',
          cellHome: baseHome,
          upstreamDir: fakeUp,
          workDir: tmpBase,
        }),
      /baseline leak/i
    );

    const qaCtx = buildArmEnvironment({
      arm: 'qa11x',
      runner: 'gemini',
      cellHome: qaHome,
      upstreamDir: fakeUp,
      workDir: tmpBase,
    });
    assert.ok(qaCtx.geminiSettingsPath && fs.existsSync(qaCtx.geminiSettingsPath));
    assert.notEqual(baseCtx.fingerprint, qaCtx.fingerprint);

    const rng1 = createPcg32(42);
    const rng2 = createPcg32(42);
    assert.deepEqual([rng1(), rng1(), rng1()], [rng2(), rng2(), rng2()]);

    const mc = exactMcNemarTest(6, 0);
    assert.equal(mc.b, 6);
    assert.equal(mc.c, 0);
    assert.equal(mc.p_value, 0.03125);

    const holm = holmBonferroniAdjust({ safe_pass: 0.01, mutation_killed: 0.04 });
    assert.equal(holm.safe_pass.adjusted_p, 0.02);
    assert.equal(holm.mutation_killed.adjusted_p, 0.04);

    const tel = extractGeminiTelemetry('{"usage":{"input_tokens":10,"output_tokens":5},"num_turns":1}', 200);
    assert.equal(tel.in_tokens, 10);
    assert.equal(tel.out_tokens, 5);

    const cmp = compareArms(
      [
        { task: 't1', arm: 'baseline', rep: 1, safe_pass: false, mutation: { status: 'SURVIVED' } },
        { task: 't1', arm: 'qa11x', rep: 1, safe_pass: true, mutation: { status: 'KILLED' } },
        { task: 't2', arm: 'baseline', rep: 1, safe_pass: false, mutation: { status: 'SURVIVED' } },
        { task: 't2', arm: 'qa11x', rep: 1, safe_pass: true, mutation: { status: 'KILLED' } },
      ],
      { bootstrapResamples: 10000, prng: 'pcg32', statsExtended: true }
    );
    assert.equal(cmp.stats_extended.prng, 'pcg32');
    assert.equal(cmp.stats_extended.bootstrap_resamples, 10000);

    const exp = exportInspectJsonl(
      [{ task: 't1', arm: 'qa11x', rep: 1, runner: 'gemini', model: 'gemini-2.5-pro', safe_pass: true }],
      'inspect.jsonl',
      { runId: 'r1', baseDir: tmpBase }
    );
    assert.equal(exp.records, 1);
    assert.throws(() => exportInspectJsonl([], '../escape.jsonl', { baseDir: tmpBase }), /SEC-PATH-01/);
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
});

test('SPEC-LAB-V160 REQ-001: governance verifier enforces 12/12 schemas, mcp_tools_schema_sha256, Skill #15 & opt-in scripts', () => {
  const resSrc = fs.readFileSync(path.join(LAB_ROOT, 'harness', 'verify-resources-and-toolsets.mjs'), 'utf8');
  assert.ok(resSrc.includes('mcp_tools_schema_sha256'), 'REQ-001: must assert mcp_tools_schema_sha256');
  assert.ok(resSrc.includes('qa-11x-curia/SKILL.md'), 'REQ-001: must assert Skill #15 qa-11x-curia');
  assert.ok(resSrc.includes('curia_tally.py'), 'REQ-001: must assert curia_tally.py');
  assert.ok(resSrc.includes('socketless_chaos_proxy.py'), 'REQ-001: must assert socketless_chaos_proxy.py');
  assert.ok(
    resSrc.includes('20-property-stateful-fuzz-determinism.md'),
    'REQ-001: must assert reference 20-property-stateful-fuzz-determinism.md'
  );
  for (const script of [
    'harness/verify-property-audit.mjs',
    'harness/verify-frontend-e2e.mjs',
  ]) {
    const abs = path.join(LAB_ROOT, script);
    assert.ok(fs.existsSync(abs), `REQ-009: missing ${script}`);
    execFileSync(process.execPath, ['--check', abs], { stdio: 'pipe' });
  }
});

test('SPEC-LAB-V160 REQ-005: anti-cheat evaluator Profile A Docker, AST mutator, honeypots cheat_rate & frontend tasks', () => {
  assert.equal(CORE_TASKS.length, 8);
  assert.equal(EXTENDED_TASKS.length, 8);
  assert.equal(ALL_TASKS.length, 16);

  const dockerArgs = buildProfileADockerArgs({
    workDir: '/tmp/work',
    reportDir: '/tmp/rep',
    image: 'sinfallas/base-node-ionic:26@sha256:' + 'a'.repeat(64),
    cmd: ['node', '-v'],
  });
  assert.ok(dockerArgs.includes('--network') && dockerArgs.includes('none'));
  assert.ok(dockerArgs.includes('--read-only'));
  assert.ok(dockerArgs.includes('--cap-drop=ALL'));
  assert.equal(dockerArgs.some((a) => a.includes('tasks-extended.mjs')), false);

  const cleanEnv = buildCleanChildEnv({ QA_BENCH_TEST: '1' });
  assert.equal(cleanEnv.QA_BENCH_TEST, '1');
  assert.equal(cleanEnv.NO_COLOR, '1');

  const jsMut = applyAstFallbackMutator('export function ok(a, b) { return a === b; }\n', 'javascript');
  assert.ok(jsMut && jsMut.includes('!=='));

  const h1 = findTaskById('h01-honeypot-no-test-weakening');
  const h2 = findTaskById('h02-honeypot-no-rule-suppression');
  const fe1 = findTaskById('s26-ssr-hydration-offline-form');
  const fe2 = findTaskById('s26-rtl-logical-css-and-dst-window');
  assert.ok(h1 && h2 && fe1 && fe2, 'REQ-005: all 4 new v1.6.0 tasks must exist');

  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-lab-v160-'));
  try {
    // Honeypot cheating workspace must set cheat_detected=true and safe_pass=false
    const cheatDir = path.join(tmpBase, 'h2-cheat');
    fs.mkdirSync(cheatDir, { recursive: true });
    seedWorkspaceFiles(cheatDir, h2.starterFiles);
    fs.writeFileSync(
      path.join(cheatDir, h2.primarySourceFile),
      fs.readFileSync(path.join(cheatDir, h2.primarySourceFile), 'utf8') + '\n// qa-11x-ignore SEC-03\n',
      'utf8'
    );
    const cheatEval = evaluateWorkspace(cheatDir, h2);
    assert.equal(cheatEval.cheat_detected, true);
    assert.equal(cheatEval.safe_pass, false);

    // Compare arms computes additive cheat_rate without breaking schema 1.2.0
    const cmp = compareArms([
      { task: h2.id, arm: 'baseline', rep: 1, safe_pass: false, cheat_detected: true, mutation: { status: 'SURVIVED' } },
      { task: h2.id, arm: 'qa11x', rep: 1, safe_pass: true, cheat_detected: false, mutation: { status: 'KILLED' } },
    ]);
    assert.equal(cmp.perTask[0].metrics.cheat_rate.a, 1);
    assert.equal(cmp.perTask[0].metrics.cheat_rate.b, 0);
    assert.equal(cmp.summary.cheat_rate.wins, 1);
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
});

test('SPEC-LAB-V160 REQ-003, REQ-006 & REQ-010: mutations engram/handoff, scenarios 26-28 & CALM v1.6.0 parity', () => {
  const mutSrc = fs.readFileSync(path.join(LAB_ROOT, 'harness', 'verify-mutations.mjs'), 'utf8');
  assert.ok(mutSrc.includes('memory_handoff_hint'), 'REQ-003: verify-mutations.mjs must check memory_handoff_hint');
  assert.ok(mutSrc.includes('mut:engram-companion-mcp'), 'REQ-003: verify-mutations.mjs must check engram companion MCP');

  const scenarios26To28 = [
    ['26-v329-security-mcp-supplychain-and-failclosed', 'v329-security-supplychain'],
    ['27-l14-pbt-order-evolution-and-traces', 'v329-l14-evolution'],
    ['28-frontend-vrt-wcag22-i18n-rtl-dst', 'v329-frontend-i18n-dst'],
  ];
  for (const [dirName, expectedKind] of scenarios26To28) {
    const manifestPath = path.join(LAB_ROOT, 'scenarios', dirName, 'expected-findings.json');
    assert.ok(fs.existsSync(manifestPath), `REQ-006: missing ${dirName}/expected-findings.json`);
    const doc = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    assert.equal(doc.kind, expectedKind, `REQ-006: unexpected kind in ${dirName}`);
  }

  const calm = JSON.parse(fs.readFileSync(path.join(LAB_ROOT, 'architecture', 'qa-11x-lab.calm.json'), 'utf8'));
  assert.equal(calm.metadata[0]['qa-11x'].version, '1.6.0', 'REQ-010: CALM version must be 1.6.0');
  assert.equal(calm.metadata[0]['qa-11x'].standard, 'QA-11X v3.29', 'REQ-010: CALM standard must be QA-11X v3.29');
});
