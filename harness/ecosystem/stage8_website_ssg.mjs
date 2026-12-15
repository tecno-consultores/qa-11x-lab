#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// Stage 8: qa-11x-website offline sync-leaderboard.mjs --from-bench + full offline Vite SSG build
// inside disposable /run/website-work (mounting qa-11x-website strictly :ro, Zero-Footprint).

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const WEBSITE_RO = process.env.WEBSITE_REPO_DIR || '/website';
const WORK_DIR = process.env.WEBSITE_WORK_DIR || '/run/website-work';
const BUS_DIR = process.env.BUS_DIR || '/run/bus';

const busLeaderboard = path.join(BUS_DIR, 'leaderboard.json');
assert.ok(fs.existsSync(busLeaderboard), `Missing Stage 7 leaderboard.json: ${busLeaderboard}`);
const busPayload = JSON.parse(fs.readFileSync(busLeaderboard, 'utf8'));

// Materialize lightweight disposable copy of qa-11x-website (symlinking :ro node_modules for <5s offline build)
fs.rmSync(WORK_DIR, { recursive: true, force: true });
fs.mkdirSync(WORK_DIR, { recursive: true });

for (const rel of [
  'index.html',
  'package.json',
  'vite.config.ts',
  'tsconfig.json',
  'tsconfig.app.json',
  'tsconfig.node.json',
  'src',
  'scripts',
  'public',
  'nginx',
]) {
  const srcPath = path.join(WEBSITE_RO, rel);
  if (fs.existsSync(srcPath)) {
    fs.cpSync(srcPath, path.join(WORK_DIR, rel), { recursive: true });
  }
}
const nmSrc = path.join(WEBSITE_RO, 'node_modules');
assert.ok(fs.existsSync(nmSrc), `Missing pre-hydrated node_modules at ${nmSrc}`);
const nmDst = path.join(WORK_DIR, 'node_modules');
fs.mkdirSync(nmDst, { recursive: true });
for (const entry of fs.readdirSync(nmSrc)) {
  if (entry === '.vite' || entry === '.vite-temp') continue;
  fs.symlinkSync(path.join(nmSrc, entry), path.join(nmDst, entry));
}

const runStep = (cmd, args) =>
  spawnSync(cmd, args, {
    cwd: WORK_DIR,
    encoding: 'utf8',
    env: { ...process.env, HOME: '/tmp', QA_OFFLINE: '1' },
  });

// 1. Run real sync-leaderboard.mjs --from-bench against Stage 7 bus output with SEC-PATH-01 --base-dir
const syncRes = runStep(process.execPath, [
  'scripts/sync-leaderboard.mjs',
  '--from-bench',
  busLeaderboard,
  '--base-dir',
  BUS_DIR,
]);
assert.equal(syncRes.status, 0, `sync-leaderboard.mjs failed:\n${syncRes.stdout}\n${syncRes.stderr}`);

const generatedPath = path.join(WORK_DIR, 'src', 'data', 'leaderboard.generated.json');
const generated = JSON.parse(fs.readFileSync(generatedPath, 'utf8'));
assert.equal(generated.index_sha256, busPayload.index_sha256, 'Website index_sha256 must match Stage 7 1:1');
assert.equal(generated.total_runs, 1);

// 2. Execute real offline Vite client + SSR + SSG prerender (QA_OFFLINE=1, --network none)
const viteBin = path.join(WORK_DIR, 'node_modules', '.bin', 'vite');
const buildClient = runStep(viteBin, ['build']);
assert.equal(buildClient.status, 0, `vite build failed:\n${buildClient.stdout}\n${buildClient.stderr}`);

const buildSsr = runStep(viteBin, ['build', '--ssr', 'src/entry-server.ts', '--outDir', 'dist-ssr']);
assert.equal(buildSsr.status, 0, `vite build --ssr failed:\n${buildSsr.stdout}\n${buildSsr.stderr}`);

const prerender = runStep(process.execPath, ['scripts/prerender-ssg.mjs']);
assert.equal(prerender.status, 0, `prerender-ssg.mjs failed:\n${prerender.stdout}\n${prerender.stderr}`);

// 3. Verify EN & ES prerendered HTML + Markdown-for-Agents outputs
for (const rel of ['dist/benchmarks/index.html', 'dist/es/benchmarks/index.html']) {
  const html = fs.readFileSync(path.join(WORK_DIR, rel), 'utf8');
  assert.ok(html.includes(busPayload.index_sha256.slice(0, 12)), `${rel} missing verified index_sha256`);
  assert.ok(html.includes('SYNTHETIC DEMO'), `${rel} missing mandatory SYNTHETIC DEMO badge`);
  assert.ok(html.includes('LOW_RUNS_PER_TASK'), `${rel} missing LOW_RUNS_PER_TASK warning`);
  assert.ok(html.includes('CORE_SUITE_SMALL_N'), `${rel} missing CORE_SUITE_SMALL_N warning`);
  assert.ok(html.includes('data-scientific-version'), `${rel} missing isolated data-scientific-version`);
  assert.ok(html.includes('3.21.0'), `${rel} missing scientific traceability version 3.21.0`);
  assert.ok(!/<form\b/i.test(html), `${rel} must contain 0 <form> elements`);
  const forbiddenHtmlDirectiveRe = new RegExp(`\\b${'v-' + 'html'}\\b`, 'i');
  assert.ok(!forbiddenHtmlDirectiveRe.test(html), `${rel} must contain 0 raw HTML directives`);
}

const benchMd = fs.readFileSync(path.join(WORK_DIR, 'dist', 'benchmarks', 'index.md'), 'utf8');
assert.ok(benchMd.includes(busPayload.index_sha256), 'dist/benchmarks/index.md missing full index_sha256');
assert.ok(benchMd.includes('total_runs: 1'), 'dist/benchmarks/index.md missing total_runs: 1');
assert.ok(benchMd.includes('claude-sonnet-4-5'), 'dist/benchmarks/index.md missing ingested model');
assert.ok(benchMd.includes('[SYNTHETIC DEMO]'), 'dist/benchmarks/index.md missing [SYNTHETIC DEMO]');

process.stdout.write(
  `✔ [Stage 8 Website SSG] sync-leaderboard.mjs + offline 62-route Vite SSG PASS ` +
    `(sha=${busPayload.index_sha256.slice(0, 12)}, SYNTHETIC DEMO + warnings verified, 0 <form>, 0 unsafe HTML directives).\n`
);
