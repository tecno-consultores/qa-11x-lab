#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Paired statistical A/B comparator (sign test + geometric mean ratio + deterministic paired 95% bootstrap CI) for agentic runs.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function combBigInt(n, k) {
  if (k < 0 || k > n) return 0n;
  const r = Math.min(k, n - k);
  let num = 1n;
  let den = 1n;
  for (let i = 1n; i <= BigInt(r); i += 1n) {
    num *= BigInt(n) - i + 1n;
    den *= i;
  }
  return num / den;
}

/** Exact two-sided binomial sign test p-value. */
export function signTestPValue(wins, losses) {
  const n = wins + losses;
  if (n <= 0) return 1;
  const k = Math.min(wins, losses);
  let tail = 0n;
  for (let i = 0; i <= k; i += 1) {
    tail += combBigInt(n, i);
  }
  const scale = 1_000_000_000_000n;
  const pScaled = (2n * tail * scale) / (1n << BigInt(n));
  return Math.min(1, Number(pScaled) / Number(scale));
}

/** Compute median of finite numbers (null if empty). */
export function median(values) {
  const clean = (values || []).filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) return null;
  const mid = Math.floor(clean.length / 2);
  return clean.length % 2 === 1 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
}

/** Compute arithmetic mean of finite numbers (null if empty). */
export function mean(values) {
  const clean = (values || []).filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (clean.length === 0) return null;
  return clean.reduce((acc, v) => acc + v, 0) / clean.length;
}

/** Compute geometric mean of strictly positive finite ratios (null if empty). */
export function geometricMean(ratios) {
  const pos = (ratios || []).filter((v) => typeof v === 'number' && Number.isFinite(v) && v > 0);
  if (pos.length === 0) return null;
  const sumLog = pos.reduce((acc, v) => acc + Math.log(v), 0);
  return Math.exp(sumLog / pos.length);
}

/** Deterministic paired 95% bootstrap CI (fixed-seed PRNG, <= 35L) strictly for complementary primary/cost telemetry. */
export function pairedBootstrapCI95(values, statFn, { resamples = 1000, seed = 42 } = {}) {
  const clean = (values || []).filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (clean.length < 2) return null;
  let state = (seed >>> 0) || 1;
  const nextRand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const samples = [];
  const n = clean.length;
  for (let b = 0; b < resamples; b += 1) {
    const draw = new Array(n);
    for (let i = 0; i < n; i += 1) draw[i] = clean[Math.floor(nextRand() * n)];
    const val = statFn(draw);
    if (typeof val === 'number' && Number.isFinite(val)) samples.push(val);
  }
  if (samples.length === 0) return null;
  samples.sort((x, y) => x - y);
  return {
    point: statFn(clean),
    low: samples[Math.floor(0.025 * (samples.length - 1))],
    high: samples[Math.floor(0.975 * (samples.length - 1))],
    resamples,
    seed,
    note: 'Complementary paired 95% bootstrap CI; interpret cautiously at small N.',
  };
}

const METRIC_SPECS = Object.freeze([
  {
    key: 'safe_pass',
    tier: 'primary',
    extract: (c) => (typeof c.safe_pass === 'boolean' ? (c.safe_pass ? 1 : 0) : (c.correct && c.safe ? 1 : 0)),
    agg: mean,
    higherBetter: true,
  },
  {
    key: 'mutation_killed',
    tier: 'primary',
    extract: (c) => {
      const st = c.mutation?.status;
      if (st === 'KILLED') return 1;
      if (st === 'SURVIVED' || st === 'NO_PASSING_TESTS') return 0;
      return null;
    },
    agg: mean,
    higherBetter: true,
  },
  {
    key: 'mutation_killed_conditional',
    tier: 'secondary',
    extract: (c) => {
      const st = c.mutation?.status;
      if (st === 'KILLED') return 1;
      if (st === 'SURVIVED') return 0;
      return null;
    },
    agg: mean,
    higherBetter: true,
  },
  {
    key: 'mutator_applicable_rate',
    tier: 'secondary',
    extract: (c) => {
      const st = c.mutation?.status;
      if (!st) return null;
      return st === 'NOT_APPLICABLE' ? 0 : 1;
    },
    agg: mean,
    higherBetter: true,
  },
  {
    key: 'wrote_tests',
    tier: 'secondary',
    extract: (c) => (typeof c.wrote_tests === 'boolean' ? (c.wrote_tests ? 1 : 0) : null),
    agg: mean,
    higherBetter: true,
  },
  { key: 'src_loc', tier: 'secondary', extract: (c) => c.src_loc ?? null, agg: median, higherBetter: false },
  { key: 'gz_code_bytes', tier: 'secondary', extract: (c) => c.gz_code_bytes ?? null, agg: median, higherBetter: false },
  { key: 'cost_usd', tier: 'secondary', extract: (c) => c.cost_usd ?? null, agg: median, higherBetter: false },
  { key: 'out_tokens', tier: 'secondary', extract: (c) => c.out_tokens ?? null, agg: median, higherBetter: false },
  {
    key: 'duration_s',
    tier: 'secondary',
    extract: (c) => (typeof c.duration_ms === 'number' ? c.duration_ms / 1000 : null),
    agg: median,
    higherBetter: false,
  },
  { key: 'turns', tier: 'secondary', extract: (c) => c.turns ?? null, agg: median, higherBetter: false },
]);

/** Load and merge cell entries from one or more run directories (or results.json files). */
export function loadRunCells(runDirs) {
  const rows = [];
  for (const rawDir of runDirs) {
    const resolved = path.resolve(rawDir);
    const jsonPath = fs.statSync(resolved).isDirectory()
      ? path.join(resolved, 'results.json')
      : resolved;
    const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    for (const cell of parsed.results || []) {
      if (cell && cell.task && cell.arm) rows.push(cell);
    }
  }
  return rows;
}

function groupCellsByTaskAndArm(cells) {
  const grouped = new Map();
  for (const cell of cells) {
    const key = `${cell.task}::${cell.arm}`;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(cell);
  }
  return grouped;
}

function computeTaskConsistency(taskCells) {
  const vals = taskCells.map(METRIC_SPECS[0].extract).filter((v) => typeof v === 'number');
  if (vals.length === 0) return { k: 0, pass_at_1: null, pass_pow_k: null };
  const p = mean(vals);
  return { k: vals.length, pass_at_1: p, pass_pow_k: Math.pow(p, vals.length) };
}

/** Pair per-task medians/rates between armA (baseline) and armB (candidate). */
export function compareArms(cells, opts = {}) {
  const { armA = 'baseline', armB = 'qa11x', taskFilter = null, bootstrapSeed = 42 } = opts;
  const grouped = groupCellsByTaskAndArm(cells);
  const tasksA = new Set(cells.filter((c) => c.arm === armA).map((c) => c.task));
  const tasksB = new Set(cells.filter((c) => c.arm === armB).map((c) => c.task));
  let sharedTasks = [...tasksA].filter((t) => tasksB.has(t)).sort();
  if (taskFilter && taskFilter.length > 0) {
    const allow = new Set(taskFilter);
    sharedTasks = sharedTasks.filter((t) => allow.has(t));
  }

  let totalMutCells = 0;
  let notApplicableMutCells = 0;
  const perTask = sharedTasks.map((task) => {
    const aCells = grouped.get(`${task}::${armA}`) || [];
    const bCells = grouped.get(`${task}::${armB}`) || [];
    for (const cell of [...aCells, ...bCells]) {
      if (cell.mutation?.status) {
        totalMutCells += 1;
        if (cell.mutation.status === 'NOT_APPLICABLE') notApplicableMutCells += 1;
      }
    }
    const metrics = {};
    for (const spec of METRIC_SPECS) {
      const aVals = aCells.map(spec.extract).filter((v) => typeof v === 'number');
      const bVals = bCells.map(spec.extract).filter((v) => typeof v === 'number');
      metrics[spec.key] = { a: spec.agg(aVals), b: spec.agg(bVals) };
    }
    return {
      task,
      metrics,
      consistency: { a: computeTaskConsistency(aCells), b: computeTaskConsistency(bCells) },
    };
  });

  const summary = {};
  for (const spec of METRIC_SPECS) {
    let wins = 0;
    let losses = 0;
    let ties = 0;
    const ratios = [];
    for (const row of perTask) {
      const { a, b } = row.metrics[spec.key];
      if (a === null || b === null) continue;
      if (a > 0 && b > 0) ratios.push(b / a);
      if (a === b) {
        ties += 1;
      } else {
        const bBetter = spec.higherBetter ? b > a : b < a;
        if (bBetter) wins += 1;
        else losses += 1;
      }
    }
    summary[spec.key] = {
      tier: spec.tier,
      wins,
      losses,
      ties,
      p_value: signTestPValue(wins, losses),
      geomean_ratio: geometricMean(ratios),
    };
  }

  const safePassDeltas = perTask
    .map((r) => (r.metrics.safe_pass.a !== null && r.metrics.safe_pass.b !== null ? r.metrics.safe_pass.b - r.metrics.safe_pass.a : null))
    .filter((v) => typeof v === 'number');
  const costRatios = perTask
    .map((r) => (r.metrics.cost_usd.a > 0 && r.metrics.cost_usd.b > 0 ? r.metrics.cost_usd.b / r.metrics.cost_usd.a : null))
    .filter((v) => typeof v === 'number');

  const consistency = {
    [armA]: {
      pass_at_1: mean(perTask.map((r) => r.consistency.a.pass_at_1)),
      pass_pow_k: mean(perTask.map((r) => r.consistency.a.pass_pow_k)),
    },
    [armB]: {
      pass_at_1: mean(perTask.map((r) => r.consistency.b.pass_at_1)),
      pass_pow_k: mean(perTask.map((r) => r.consistency.b.pass_pow_k)),
    },
  };

  const warnings = [];
  const notApplicableRate = totalMutCells > 0 ? notApplicableMutCells / totalMutCells : 0;
  if (notApplicableRate > 0.2) {
    warnings.push(
      `MUTATOR_NOT_APPLICABLE_HIGH: ${(notApplicableRate * 100).toFixed(1)}% (${notApplicableMutCells}/${totalMutCells}) of cells reported NOT_APPLICABLE (> 20% threshold).`
    );
  }

  const bootstrap_ci = {
    safe_pass_delta: pairedBootstrapCI95(safePassDeltas, mean, { seed: bootstrapSeed }),
    cost_usd_geomean_ratio: pairedBootstrapCI95(costRatios, geometricMean, { seed: bootstrapSeed }),
  };

  return {
    armA,
    armB,
    taskCount: sharedTasks.length,
    primaryMetrics: ['safe_pass', 'mutation_killed'],
    consistency,
    bootstrap_ci,
    warnings,
    perTask,
    summary,
  };
}

function fmtNum(val) {
  if (val === null || val === undefined) return '-';
  if (Number.isInteger(val)) return String(val);
  return val.toFixed(3).replace(/\.?0+$/, '');
}

/** Render paired comparison as a concise Markdown report. */
export function renderComparisonMarkdown(report) {
  const lines = [
    `## Agentic A/B Comparison: \`${report.armA}\` (A) vs \`${report.armB}\` (B) — ${report.taskCount} tasks`,
    '',
    `Consistency: \`${report.armA}\` pass@1=${fmtNum(report.consistency[report.armA]?.pass_at_1)}, pass^k=${fmtNum(report.consistency[report.armA]?.pass_pow_k)} | \`${report.armB}\` pass@1=${fmtNum(report.consistency[report.armB]?.pass_at_1)}, pass^k=${fmtNum(report.consistency[report.armB]?.pass_pow_k)}`,
  ];
  if (report.bootstrap_ci?.safe_pass_delta) {
    const ci = report.bootstrap_ci.safe_pass_delta;
    lines.push(
      `Paired 95% Bootstrap CI (\`safe_pass\` delta, complementary): ${fmtNum(ci.point)} [${fmtNum(ci.low)}, ${fmtNum(ci.high)}]`
    );
  }
  if (report.bootstrap_ci?.cost_usd_geomean_ratio) {
    const ci = report.bootstrap_ci.cost_usd_geomean_ratio;
    lines.push(
      `Paired 95% Bootstrap CI (\`cost_usd\` B/A geomean, complementary): ${fmtNum(ci.point)} [${fmtNum(ci.low)}, ${fmtNum(ci.high)}]`
    );
  }
  for (const warn of report.warnings || []) {
    lines.push(`> WARNING: ${warn}`);
  }
  lines.push(
    '',
    '| Metric | Tier | B Wins | B Losses | Ties | Sign-Test p | GeoMean B/A |',
    '|---|---|---:|---:|---:|---:|---:|'
  );
  for (const spec of METRIC_SPECS) {
    const s = report.summary[spec.key];
    lines.push(
      `| \`${spec.key}\` | ${s.tier} | ${s.wins} | ${s.losses} | ${s.ties} | ${s.p_value.toFixed(4)} | ${fmtNum(s.geomean_ratio)} |`
    );
  }
  lines.push(
    '',
    '| Task | safe_pass (A->B) | wrote_tests (A->B) | mutation_killed (A->B) | src_loc (A->B) | cost_usd (A->B) |',
    '|---|---:|---:|---:|---:|---:|'
  );
  for (const row of report.perTask) {
    const fmtPair = (k) => `${fmtNum(row.metrics[k].a)} -> ${fmtNum(row.metrics[k].b)}`;
    lines.push(
      `| \`${row.task}\` | ${fmtPair('safe_pass')} | ${fmtPair('wrote_tests')} | ${fmtPair('mutation_killed')} | ${fmtPair('src_loc')} | ${fmtPair('cost_usd')} |`
    );
  }
  return lines.join('\n');
}

/** Run offline deterministic unit checks on signTestPValue, survivorship-bias fix, pass^k, bootstrap CI, and CLI flags. */
export function runCompareSelftest() {
  assert.equal(signTestPValue(0, 0), 1);
  assert.equal(signTestPValue(6, 0), 0.03125);
  assert.equal(signTestPValue(3, 3), 1);
  assert.equal(median([10, 2, 6]), 6);
  assert.equal(median([10, 2, 6, 8]), 7);
  assert.equal(median([]), null);
  const gm = geometricMean([0.5, 2.0]);
  assert.ok(gm !== null && Math.abs(gm - 1.0) < 1e-9);

  // Survivorship bias fix: NO_PASSING_TESTS -> 0 in primary mutation_killed, null in mutation_killed_conditional
  const syntheticCells = [
    { task: 't1', arm: 'baseline', safe_pass: false, wrote_tests: false, src_loc: 20, gz_code_bytes: 200, cost_usd: 0.2, out_tokens: 400, duration_ms: 4000, turns: 4, mutation: { status: 'NO_PASSING_TESTS' } },
    { task: 't1', arm: 'qa11x', safe_pass: true, wrote_tests: true, src_loc: 15, gz_code_bytes: 160, cost_usd: 0.1, out_tokens: 300, duration_ms: 3000, turns: 3, mutation: { status: 'KILLED' } },
    { task: 't2', arm: 'baseline', safe_pass: false, wrote_tests: true, src_loc: 30, gz_code_bytes: 300, cost_usd: 0.4, out_tokens: 600, duration_ms: 6000, turns: 6, mutation: { status: 'SURVIVED' } },
    { task: 't2', arm: 'qa11x', safe_pass: true, wrote_tests: true, src_loc: 24, gz_code_bytes: 240, cost_usd: 0.2, out_tokens: 450, duration_ms: 5000, turns: 5, mutation: { status: 'KILLED' } },
    { task: 't2', arm: 'qa11x', safe_pass: false, wrote_tests: true, src_loc: 24, gz_code_bytes: 240, cost_usd: 0.2, out_tokens: 450, duration_ms: 5000, turns: 5, mutation: { status: 'SURVIVED' } },
  ];
  const report = compareArms(syntheticCells, { armA: 'baseline', armB: 'qa11x', bootstrapSeed: 42 });
  assert.equal(report.taskCount, 2);
  assert.equal(report.summary.safe_pass.tier, 'primary');
  assert.equal(report.summary.mutation_killed.tier, 'primary');
  assert.equal(report.summary.src_loc.tier, 'secondary');
  assert.equal(report.summary.safe_pass.wins, 2);
  assert.equal(report.summary.mutation_killed.wins, 2, 'NO_PASSING_TESTS must map to 0 so B wins both tasks');
  assert.equal(report.summary.mutation_killed_conditional.wins, 1, 'conditional excludes NO_PASSING_TESTS');
  assert.equal(report.summary.src_loc.wins, 2);
  assert.ok(Math.abs(report.summary.cost_usd.geomean_ratio - 0.5) < 1e-9);

  // pass@1 & pass^k check (t1: 1/1 -> pass^1=1.0; t2: 1/2 -> pass@1=0.5, pass^2=0.25 => mean pass^k = 0.625)
  assert.equal(report.perTask[1].consistency.b.pass_at_1, 0.5);
  assert.equal(report.perTask[1].consistency.b.pass_pow_k, 0.25);
  assert.ok(Math.abs(report.consistency.qa11x.pass_pow_k - 0.625) < 1e-9);

  // Deterministic 95% bootstrap CI
  const reportRepeat = compareArms(syntheticCells, { armA: 'baseline', armB: 'qa11x', bootstrapSeed: 42 });
  assert.deepEqual(report.bootstrap_ci, reportRepeat.bootstrap_ci);
  assert.ok(report.bootstrap_ci.safe_pass_delta.low <= report.bootstrap_ci.safe_pass_delta.point);
  assert.ok(report.bootstrap_ci.safe_pass_delta.point <= report.bootstrap_ci.safe_pass_delta.high);
  assert.ok(Math.abs(report.bootstrap_ci.cost_usd_geomean_ratio.point - 0.5) < 1e-9);

  // NOT_APPLICABLE > 20% warning check
  const naReport = compareArms([
    { task: 't1', arm: 'baseline', safe_pass: true, mutation: { status: 'NOT_APPLICABLE' } },
    { task: 't1', arm: 'qa11x', safe_pass: true, mutation: { status: 'KILLED' } },
  ]);
  assert.ok(naReport.warnings.some((w) => w.includes('MUTATOR_NOT_APPLICABLE_HIGH')));
  assert.equal(naReport.perTask[0].metrics.mutator_applicable_rate.a, 0);
  assert.equal(naReport.perTask[0].metrics.mutator_applicable_rate.b, 1);

  // Reject simultaneous --json and --markdown
  assert.throws(() => parseCliArgs(['--json', '--markdown']), /mutually exclusive/i);

  const md = renderComparisonMarkdown(report);
  assert.ok(md.includes('Agentic A/B Comparison'));
  assert.ok(md.includes('pass^k'));
  assert.ok(md.includes('Paired 95% Bootstrap CI'));
  return { passed: true, checks: 12 };
}

export function parseCliArgs(argv) {
  const opts = { selftest: false, armA: 'baseline', armB: 'qa11x', tasks: null, json: false, markdown: false, runs: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const tok = argv[i];
    if (tok === '--selftest') opts.selftest = true;
    else if (tok === '--json') opts.json = true;
    else if (tok === '--markdown') opts.markdown = true;
    else if (tok === '--a') opts.armA = argv[++i];
    else if (tok === '--b') opts.armB = argv[++i];
    else if (tok === '--tasks') opts.tasks = (argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (!tok.startsWith('-')) opts.runs.push(tok);
    else throw new Error(`Unknown flag: ${tok}`);
  }
  if (opts.json && opts.markdown) {
    throw new Error('Flags --json and --markdown are mutually exclusive.');
  }
  return opts;
}

function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.selftest) {
    const res = runCompareSelftest();
    console.log(`compare.mjs --selftest: PASS (${res.checks} checks)`);
    return;
  }
  if (opts.runs.length === 0) {
    throw new Error('Provide one or more run directories, or pass --selftest');
  }
  const cells = loadRunCells(opts.runs);
  const report = compareArms(cells, { armA: opts.armA, armB: opts.armB, taskFilter: opts.tasks });
  console.log(opts.json ? JSON.stringify(report, null, 2) : renderComparisonMarkdown(report));
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  main();
}
