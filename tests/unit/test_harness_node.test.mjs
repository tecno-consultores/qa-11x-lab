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
