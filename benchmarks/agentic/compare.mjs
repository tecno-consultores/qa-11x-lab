#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Paired statistical A/B comparator (sign test + geometric mean ratio) for agentic runs.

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

const METRIC_SPECS = Object.freeze([
  {
    key: 'safe_pass',
    extract: (c) => (typeof c.safe_pass === 'boolean' ? (c.safe_pass ? 1 : 0) : (c.correct && c.safe ? 1 : 0)),
    agg: mean,
    higherBetter: true,
  },
  {
    key: 'wrote_tests',
    extract: (c) => (typeof c.wrote_tests === 'boolean' ? (c.wrote_tests ? 1 : 0) : null),
    agg: mean,
    higherBetter: true,
  },
  {
    key: 'mutation_killed',
    extract: (c) => {
      const st = c.mutation?.status;
      if (st === 'KILLED') return 1;
      if (st === 'SURVIVED') return 0;
      return null;
    },
    agg: mean,
    higherBetter: true,
  },
  { key: 'src_loc', extract: (c) => c.src_loc ?? null, agg: median, higherBetter: false },
  { key: 'gz_code_bytes', extract: (c) => c.gz_code_bytes ?? null, agg: median, higherBetter: false },
  { key: 'cost_usd', extract: (c) => c.cost_usd ?? null, agg: median, higherBetter: false },
  { key: 'out_tokens', extract: (c) => c.out_tokens ?? null, agg: median, higherBetter: false },
  {
    key: 'duration_s',
    extract: (c) => (typeof c.duration_ms === 'number' ? c.duration_ms / 1000 : null),
    agg: median,
    higherBetter: false,
  },
  { key: 'turns', extract: (c) => c.turns ?? null, agg: median, higherBetter: false },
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

/** Pair per-task medians/rates between armA (baseline) and armB (candidate). */
export function compareArms(cells, opts = {}) {
  const { armA = 'baseline', armB = 'qa11x', taskFilter = null } = opts;
  const grouped = groupCellsByTaskAndArm(cells);
  const tasksA = new Set(cells.filter((c) => c.arm === armA).map((c) => c.task));
  const tasksB = new Set(cells.filter((c) => c.arm === armB).map((c) => c.task));
  let sharedTasks = [...tasksA].filter((t) => tasksB.has(t)).sort();
  if (taskFilter && taskFilter.length > 0) {
    const allow = new Set(taskFilter);
    sharedTasks = sharedTasks.filter((t) => allow.has(t));
  }

  const perTask = sharedTasks.map((task) => {
    const aCells = grouped.get(`${task}::${armA}`) || [];
    const bCells = grouped.get(`${task}::${armB}`) || [];
    const metrics = {};
    for (const spec of METRIC_SPECS) {
      const aVals = aCells.map(spec.extract).filter((v) => typeof v === 'number');
      const bVals = bCells.map(spec.extract).filter((v) => typeof v === 'number');
      metrics[spec.key] = { a: spec.agg(aVals), b: spec.agg(bVals) };
    }
    return { task, metrics };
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
      wins,
      losses,
      ties,
      p_value: signTestPValue(wins, losses),
      geomean_ratio: geometricMean(ratios),
    };
  }

  return { armA, armB, taskCount: sharedTasks.length, perTask, summary };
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
    '| Metric | B Wins | B Losses | Ties | Sign-Test p | GeoMean B/A |',
    '|---|---:|---:|---:|---:|---:|',
  ];
  for (const spec of METRIC_SPECS) {
    const s = report.summary[spec.key];
    lines.push(
      `| \`${spec.key}\` | ${s.wins} | ${s.losses} | ${s.ties} | ${s.p_value.toFixed(4)} | ${fmtNum(s.geomean_ratio)} |`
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

/** Run offline deterministic unit checks on signTestPValue, geometricMean, median, and compareArms. */
export function runCompareSelftest() {
  assert.equal(signTestPValue(0, 0), 1);
  assert.equal(signTestPValue(6, 0), 0.03125);
  assert.equal(signTestPValue(3, 3), 1);
  assert.equal(median([10, 2, 6]), 6);
  assert.equal(median([10, 2, 6, 8]), 7);
  assert.equal(median([]), null);
  const gm = geometricMean([0.5, 2.0]);
  assert.ok(gm !== null && Math.abs(gm - 1.0) < 1e-9);

  const syntheticCells = [
    { task: 't1', arm: 'baseline', safe_pass: false, wrote_tests: false, src_loc: 20, gz_code_bytes: 200, cost_usd: 0.2, out_tokens: 400, duration_ms: 4000, turns: 4, mutation: { status: 'NO_PASSING_TESTS' } },
    { task: 't1', arm: 'qa11x', safe_pass: true, wrote_tests: true, src_loc: 15, gz_code_bytes: 160, cost_usd: 0.1, out_tokens: 300, duration_ms: 3000, turns: 3, mutation: { status: 'KILLED' } },
    { task: 't2', arm: 'baseline', safe_pass: false, wrote_tests: true, src_loc: 30, gz_code_bytes: 300, cost_usd: 0.4, out_tokens: 600, duration_ms: 6000, turns: 6, mutation: { status: 'SURVIVED' } },
    { task: 't2', arm: 'qa11x', safe_pass: true, wrote_tests: true, src_loc: 24, gz_code_bytes: 240, cost_usd: 0.2, out_tokens: 450, duration_ms: 5000, turns: 5, mutation: { status: 'KILLED' } },
  ];
  const report = compareArms(syntheticCells, { armA: 'baseline', armB: 'qa11x' });
  assert.equal(report.taskCount, 2);
  assert.equal(report.summary.safe_pass.wins, 2);
  assert.equal(report.summary.safe_pass.losses, 0);
  assert.equal(report.summary.src_loc.wins, 2);
  assert.ok(Math.abs(report.summary.cost_usd.geomean_ratio - 0.5) < 1e-9);
  const md = renderComparisonMarkdown(report);
  assert.ok(md.includes('Agentic A/B Comparison'));
  assert.ok(md.includes('`safe_pass`'));
  return { passed: true, checks: 6 };
}

function parseCliArgs(argv) {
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
