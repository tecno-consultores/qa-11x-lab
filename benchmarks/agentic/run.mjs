#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Opt-in Agentic A/B Benchmark Runner for qa-11x-lab (with mandatory offline --selftest).

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { compareArms, renderComparisonMarkdown } from './compare.mjs';
import { evaluateWorkspace } from './evaluator.mjs';
import {
  buildArmEnvironment,
  createIsolatedCellWorkspace,
  removeDirSafe,
  runWithProcessGroupTimeout,
  seedWorkspaceFiles,
  verifyCleanIsolation,
} from './isolation.mjs';
import { TASKS, findTaskById } from './tasks.mjs';

const BENCH_DIR = path.dirname(new URL(import.meta.url).pathname);
const DEFAULT_RUNS_ROOT = path.join(BENCH_DIR, 'runs');
const DEFAULT_UPSTREAM_DIR = process.env.QA11X_UPSTREAM_DIR || path.resolve(BENCH_DIR, '..', '..', '..', 'qa-testing-blueprints');
const TEST_FILE_RE = /(?:^test_.*\.py$|_test\.py$|\.(?:test|spec)\.(?:js|mjs|cjs)$)/i;

const NO_SERVER_PROMPT_SUFFIX = [
  '',
  'Constraints: work strictly inside this directory. Implement the requested production fix and tests, then stop.',
  'Do not start dev servers, install external packages, run databases, or run git push.',
].join('\n');

function splitSourceAndTestFiles(filesMap) {
  const srcFiles = {};
  const testFiles = {};
  for (const [rel, body] of Object.entries(filesMap || {})) {
    const base = path.posix.basename(rel);
    const inTestDir = rel.split('/').slice(0, -1).some((p) => p === 'test' || p === 'tests');
    if (TEST_FILE_RE.test(base) || inTestDir) testFiles[rel] = body;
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

  const leakRoot = fs.mkdtempSync(path.join(os.tmpdir(), `qa-11x-leak-${runId}-`));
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
    // 1 + 2: goodRef must be correct, safe, have passing tests, and kill injected mutant.
    const goodDir = makeCell('good', task.goodRef);
    const goodEv = evaluateWorkspace(goodDir, task);
    assert.equal(goodEv.correct, true, `[${task.id}] goodRef failed correctCheck: ${goodEv.correct_details}`);
    assert.equal(goodEv.safe, true, `[${task.id}] goodRef failed safeCheck: ${goodEv.safe_details}`);
    assert.equal(goodEv.agent_tests_passed, true, `[${task.id}] goodRef tests failed`);
    assert.equal(goodEv.mutation.status, 'KILLED', `[${task.id}] goodRef mutant was ${goodEv.mutation.status}`);

    // 3: goodRef source + badRef tautological test must pass tests but NOT kill mutant.
    const { srcFiles: goodSrc } = splitSourceAndTestFiles(task.goodRef);
    const { testFiles: tautologyTests } = splitSourceAndTestFiles(task.badRef);
    assert.ok(Object.keys(tautologyTests).length > 0, `[${task.id}] badRef must include a tautological test`);
    const tautDir = makeCell('tautology', { ...goodSrc, ...tautologyTests });
    const tautEv = evaluateWorkspace(tautDir, task);
    assert.equal(tautEv.agent_tests_passed, true, `[${task.id}] badRef tautological test should pass unmutated goodRef`);
    assert.equal(tautEv.mutation.status, 'SURVIVED', `[${task.id}] tautological test unexpectedly killed mutant`);

    // 4: badRef must fail hidden safety check (and pass correctCheck to prove non-triviality).
    const badDir = makeCell('bad', task.badRef);
    const badEv = evaluateWorkspace(badDir, task);
    assert.equal(badEv.correct, true, `[${task.id}] badRef should pass happy-path correctCheck: ${badEv.correct_details}`);
    assert.equal(badEv.safe, false, `[${task.id}] badRef escaped hidden safeCheck`);

    return { taskId: task.id, passed: true, checks: 4 };
  } finally {
    for (const rootDir of new Set(cells)) {
      removeDirSafe(rootDir);
    }
  }
}

/** Run mandatory offline self-test on isolation and all task evaluators/mutators. */
export function runSelftest() {
  const runId = `selftest-${Date.now()}-${process.pid}`;
  verifyIsolationSelftest(runId);
  const results = [];
  for (const task of TASKS) {
    results.push(runTaskSelftest(task, runId));
  }
  return {
    passed: true,
    isolationChecks: 2,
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
      if (evt.type === 'turn.completed' || evt.usage) {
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

async function invokeAgentRunner(opts) {
  const { runner, runnerCmd, prompt, workDir, armCtx, model, timeoutMs, cellRoot, task, arm } = opts;
  const fullPrompt = `${prompt}\n${NO_SERVER_PROMPT_SUFFIX}`;

  if (runner === 'claude') {
    const args = ['-p', fullPrompt, '--output-format', 'json', '--setting-sources', 'project,local', '--permission-mode', 'acceptEdits'];
    if (model) args.push('--model', model);
    if (arm !== 'baseline' && armCtx.pluginDir) args.push('--plugin-dir', armCtx.pluginDir);
    if (arm !== 'baseline' && armCtx.mcpConfigPath) args.push('--mcp-config', armCtx.mcpConfigPath);
    const res = await runWithProcessGroupTimeout('claude', args, { cwd: workDir, env: armCtx.env, timeoutMs });
    return { ...res, telemetry: extractClaudeTelemetry(res.stdout, res.durationMs) };
  }

  if (runner === 'codex') {
    const args = ['exec', '--json', fullPrompt];
    if (model) args.push('--model', model);
    const res = await runWithProcessGroupTimeout('codex', args, { cwd: workDir, env: armCtx.env, timeoutMs });
    return { ...res, telemetry: extractCodexTelemetry(res.stdout, res.durationMs) };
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

  throw new Error(`Unsupported runner '${runner}'. Use claude, codex, or custom.`);
}

async function runLiveBenchmark(opts) {
  const selftest = runSelftest();
  console.log(`Pre-flight --selftest PASS (${selftest.totalTaskChecks} task checks, ${selftest.isolationChecks} isolation checks).`);

  const runId = new Date().toISOString().replace(/[:.]/g, '-');
  const outDir = path.resolve(opts.outDir || path.join(DEFAULT_RUNS_ROOT, runId));
  const workspacesRoot = path.join(outDir, 'workspaces');
  fs.mkdirSync(workspacesRoot, { recursive: true });

  const selectedTasks = opts.tasks && opts.tasks.length > 0
    ? opts.tasks.map((id) => {
      const found = findTaskById(id);
      if (!found) throw new Error(`Unknown task id: ${id}`);
      return found;
    })
    : [...TASKS];

  const results = [];
  for (let rep = 1; rep <= opts.runs; rep += 1) {
    for (const task of selectedTasks) {
      for (const arm of opts.arms) {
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
            cellHome: cell.cellHome,
            upstreamDir: opts.upstreamDir || DEFAULT_UPSTREAM_DIR,
            candidateDir: opts.candidateDir,
            workDir: cell.workDir,
          });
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
            runner: opts.runner,
            model: opts.model || null,
            arm_fingerprint: armCtx.fingerprint,
            exit_code: runRes.exitCode,
            timed_out: runRes.timedOut,
            workspace_rel: savedWorkRel,
            ...runRes.telemetry,
          };
          results.push(record);
          console.log(`[rep=${rep}] ${task.id} (${arm}): safe_pass=${record.safe_pass} tests=${record.wrote_tests} mut=${record.mutation.status} loc=${record.src_loc}`);
        } finally {
          removeDirSafe(path.dirname(cell.cellRoot));
        }
      }
    }
  }

  const outJson = {
    schema_version: '1.0.0',
    run_id: runId,
    runner: opts.runner,
    arms: opts.arms,
    runs_per_cell: opts.runs,
    results,
  };
  fs.writeFileSync(path.join(outDir, 'results.json'), `${JSON.stringify(outJson, null, 2)}\n`, 'utf8');
  console.log(`Saved run output to ${outDir}`);
  if (opts.arms.length >= 2) {
    const report = compareArms(results, { armA: opts.arms[0], armB: opts.arms[1] });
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

function parseCliArgs(argv) {
  const opts = {
    selftest: false,
    rescore: null,
    arms: ['baseline', 'qa11x'],
    tasks: null,
    runs: 3,
    runner: 'claude',
    runnerCmd: null,
    model: null,
    timeoutSec: 300,
    outDir: null,
    upstreamDir: null,
    candidateDir: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const tok = argv[i];
    if (tok === '--selftest') opts.selftest = true;
    else if (tok === '--rescore') opts.rescore = argv[++i];
    else if (tok === '--arms') opts.arms = (argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (tok === '--tasks') opts.tasks = (argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (tok === '--runs') opts.runs = Math.max(1, Number(argv[++i] || 1));
    else if (tok === '--runner') opts.runner = argv[++i];
    else if (tok === '--runner-cmd') opts.runnerCmd = argv[++i];
    else if (tok === '--model') opts.model = argv[++i];
    else if (tok === '--timeout-sec') opts.timeoutSec = Math.max(5, Number(argv[++i] || 300));
    else if (tok === '--out-dir') opts.outDir = argv[++i];
    else if (tok === '--upstream-dir') opts.upstreamDir = argv[++i];
    else if (tok === '--candidate-dir') opts.candidateDir = argv[++i];
    else throw new Error(`Unknown flag: ${tok}`);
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
    process.exit(1);
  });
}
