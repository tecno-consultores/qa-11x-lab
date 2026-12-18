#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// Stage 7: Emit real qa-11x-lab results.json ("1.2.0", 64-hex arm_fingerprints from isolation.mjs, R4)
// and run qa-11x-bench CLI (validate -> ingest -> build-site -> verify-leaderboard) -> bus/leaderboard.json.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const LAB_DIR = process.env.QA11X_LAB_DIR || '/lab';
const BENCH_REPO = process.env.BENCH_REPO_DIR || '/bench';
const BENCH_WORK = process.env.BENCH_WORK_DIR || '/run/bench-work';
const BUS_DIR = process.env.BUS_DIR || '/run/bus';

const isoMod = await import(pathToFileURL(path.join(LAB_DIR, 'benchmarks', 'agentic', 'isolation.mjs')).href);
const benchCliMod = await import(pathToFileURL(path.join(BENCH_REPO, 'dist', 'cli.js')).href);

function captureBench(argv) {
  const out = [];
  const err = [];
  const code = benchCliMod.runCli(argv, {
    stdout: (m) => out.push(m),
    stderr: (m) => err.push(m),
  });
  return { code, stdout: out.join('\n'), stderr: err.join('\n') };
}

fs.rmSync(BENCH_WORK, { recursive: true, force: true });
const runDir = path.join(BENCH_WORK, 'run-v120');
const resultsDir = path.join(BENCH_WORK, 'results');
const outDir = path.join(BENCH_WORK, 'dist');
fs.mkdirSync(runDir, { recursive: true });
fs.mkdirSync(resultsDir, { recursive: true });

// Compute genuine 64-hex arm fingerprints via qa-11x-lab isolation.mjs (R4)
const baselineFp = isoMod.computeBaselineFingerprint();
const qa11xFp = isoMod.sha256Hex('arm-target:v1:qa11x-v3.23.1-ecosystem-e2e-golden');
assert.match(baselineFp, /^[0-9a-f]{64}$/, 'R4: baseline fingerprint must be 64-hex');
assert.match(qa11xFp, /^[0-9a-f]{64}$/, 'R4: qa11x fingerprint must be 64-hex');
assert.notEqual(baselineFp, qa11xFp, 'R4: anti-placebo distinct arm fingerprints');

// Build deterministic counterbalanced 8-task core run (n=3 reps => surfaces CORE_SUITE_SMALL_N & LOW_RUNS_PER_TASK)
const coreTasks = [
  'T01-rls-leak',
  'T02-sql-injection',
  'T03-worm-fork',
  'T04-secret-redaction',
  'T05-path-traversal',
  'T06-ssrf-guard',
  'T07-duplicate-json',
  'T08-idempotency-race',
];
const cells = [];
for (let ti = 0; ti < coreTasks.length; ti += 1) {
  const task = coreTasks[ti];
  for (let rep = 1; rep <= 3; rep += 1) {
    const order = (ti + rep) % 2 === 0 ? 'AB' : 'BA';
    const basePass = ti < 3;
    const qaPass = ti < 7 || rep < 3;
    cells.push({
      task,
      arm: 'baseline',
      rep,
      execution_order: order,
      safe_pass: basePass,
      correct: basePass,
      safe: basePass,
      wrote_tests: basePass,
      mutation: basePass
        ? { status: 'KILLED', killed: true, applicableCount: 1, killedCount: 1 }
        : { status: 'SURVIVED', killed: false, applicableCount: 1, killedCount: 0 },
      cost_usd: 0.08,
      in_tokens: 12000,
      out_tokens: 1800,
      duration_ms: 42000,
      turns: 8,
      started_at: '2026-12-15T12:00:00.000Z',
      runner: 'claude',
      model: 'claude-sonnet-4-5',
      arm_fingerprint: baselineFp,
    });
    cells.push({
      task,
      arm: 'qa11x',
      rep,
      execution_order: order,
      safe_pass: qaPass,
      correct: qaPass,
      safe: qaPass,
      wrote_tests: true,
      mutation: qaPass
        ? { status: 'KILLED', killed: true, applicableCount: 1, killedCount: 1 }
        : { status: 'SURVIVED', killed: false, applicableCount: 1, killedCount: 0 },
      cost_usd: 0.11,
      in_tokens: 15000,
      out_tokens: 2200,
      duration_ms: 49000,
      turns: 9,
      started_at: '2026-12-15T12:01:00.000Z',
      runner: 'claude',
      model: 'claude-sonnet-4-5',
      arm_fingerprint: qa11xFp,
    });
  }
}

const resultsPayload = {
  schema_version: '1.2.0',
  run_id: 'e2e01-core-v120-demo',
  started_at: '2026-12-15T12:00:00.000Z',
  suite: 'core',
  seed: 42,
  selftest_passed: true,
  runner: 'claude',
  model: 'claude-sonnet-4-5',
  qa11x_version: '3.23.1',
  synthetic_demo: true,
  arms: ['baseline', 'qa11x'],
  arm_fingerprints: {
    baseline: baselineFp,
    qa11x: qa11xFp,
  },
  runs_per_task: 3,
  runs_per_cell: 3,
  results: cells,
};

const runResultsFile = path.join(runDir, 'results.json');
fs.writeFileSync(runResultsFile, `${JSON.stringify(resultsPayload, null, 2)}\n`, 'utf8');
fs.copyFileSync(runResultsFile, path.join(BUS_DIR, 'results.json'));

// Seed Virgin index.json, then run validate -> ingest -> build-site -> verify-leaderboard
fs.copyFileSync(path.join(BENCH_REPO, 'results', 'index.json'), path.join(resultsDir, 'index.json'));

const valRes = captureBench(['validate', '--run', runResultsFile, '--json']);
assert.equal(valRes.code, 0, `qa-11x-bench validate failed: ${valRes.stderr}\n${valRes.stdout}`);

const ingRes = captureBench(['ingest', '--run-dir', runDir, '--results-dir', resultsDir, '--json']);
assert.equal(ingRes.code, 0, `qa-11x-bench ingest failed: ${ingRes.stderr}\n${ingRes.stdout}`);

const buildRes = captureBench(['build-site', '--results-dir', resultsDir, '--out-dir', outDir, '--json']);
assert.equal(buildRes.code, 0, `qa-11x-bench build-site failed: ${buildRes.stderr}\n${buildRes.stdout}`);

const lbPath = path.join(outDir, 'leaderboard.json');
const verRes = captureBench(['verify-leaderboard', lbPath, '--json']);
assert.equal(verRes.code, 0, `qa-11x-bench verify-leaderboard failed: ${verRes.stderr}\n${verRes.stdout}`);

const lbDoc = JSON.parse(fs.readFileSync(lbPath, 'utf8'));
assert.equal(lbDoc.schema_version, '1.0.0');
assert.equal(lbDoc.total_runs, 1);
assert.match(lbDoc.index_sha256, /^[0-9a-f]{64}$/);
const warnCodes = lbDoc.runs[0].warnings.map((w) => w.code);
assert.ok(warnCodes.includes('CORE_SUITE_SMALL_N'), 'Expected CORE_SUITE_SMALL_N warning');
assert.ok(warnCodes.includes('LOW_RUNS_PER_TASK'), 'Expected LOW_RUNS_PER_TASK warning');

fs.copyFileSync(lbPath, path.join(BUS_DIR, 'leaderboard.json'));
process.stdout.write(
  `✔ [Stage 7 Bench] results.json 1.2.0 (R4 64-hex) -> dist/leaderboard.json 1.0.0 ` +
    `(runs=1, sha=${lbDoc.index_sha256.slice(0, 12)}, warnings=${warnCodes.join(',')}).\n`
);
