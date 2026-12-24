#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// REQ-003 / E2E-02 (Node): Adversarial fail-closed mutants for R3 (diagnose-session + UI), R4 (bench), and Website sync-leaderboard.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const UPSTREAM_DIR = process.env.QA11X_UPSTREAM_DIR || '/upstream';
const UI_REPO = process.env.UI_REPO_DIR || '/ui';
const BENCH_REPO = process.env.BENCH_REPO_DIR || '/bench';
const WEBSITE_WORK = process.env.WEBSITE_WORK_DIR || '/run/website-work';
const BUS_DIR = process.env.BUS_DIR || '/run/bus';
const MUTANTS_DIR = process.env.MUTANTS_DIR || '/run/mutants';

fs.mkdirSync(MUTANTS_DIR, { recursive: true });

// 1. R3: diagnose-session path traversal (--export-dir ../escape) must fail closed
const cliEntry = path.join(UPSTREAM_DIR, 'mcp-server', 'dist', 'index.js');
const travRes = spawnSync(
  process.execPath,
  [
    cliEntry,
    'diagnose-session',
    '--transcript',
    'fixtures/session-transcript.jsonl',
    '--export-dir',
    '../escape-dir',
    '--json',
  ],
  { cwd: path.join('/run', 'golden-work'), encoding: 'utf8', env: { ...process.env, HOME: '/tmp' } }
);
assert.notEqual(travRes.status, 0, 'E2E-02 (R3): diagnose-session accepted path traversal --export-dir');

// 2. R3 + R6: qa-11x-ui live MCP stdio over degraded workspace (tampered attestation + broken case.json + rejected SARIF)
const degWs = path.join(MUTANTS_DIR, 'r3-r6-degraded-ws');
fs.rmSync(degWs, { recursive: true, force: true });
fs.mkdirSync(path.join(degWs, '.agents', '.cache', 'forensics'), { recursive: true });
fs.mkdirSync(path.join(degWs, '.agents', 'artifacts'), { recursive: true });

const badAtt = JSON.parse(fs.readFileSync(path.join(BUS_DIR, 'pr_verdict_attestation.json'), 'utf8'));
badAtt.verdict = 'BLOQUEADO';
fs.writeFileSync(path.join(degWs, '.agents', 'artifacts', 'pr_verdict_attestation.json'), JSON.stringify(badAtt));
// Broken forensics JSON (duplicate key / invalid envelope)
fs.writeFileSync(
  path.join(degWs, '.agents', '.cache', 'forensics', 'case.json'),
  '{"schema_version":"1.0.0","schema_version":"1.0.0","report":{}}'
);
// R6 SARIF with status="rejected" suppression -> UI must still count CRITICAL=1
const rejSarif = JSON.parse(fs.readFileSync(path.join(BUS_DIR, 'qa-11x-audit.sarif'), 'utf8'));
rejSarif.runs[0].results[0].suppressions = [{ kind: 'inSource', status: 'rejected', justification: 'nope' }];
fs.writeFileSync(path.join(degWs, '.agents', 'artifacts', 'qa-11x-audit.sarif'), JSON.stringify(rejSarif));

const sdkBase = path.join(UI_REPO, 'node_modules', '@modelcontextprotocol', 'sdk', 'dist', 'esm', 'client');
const [{ Client }, { StdioClientTransport }] = await Promise.all([
  import(pathToFileURL(path.join(sdkBase, 'index.js')).href),
  import(pathToFileURL(path.join(sdkBase, 'stdio.js')).href),
]);
const uiTransport = new StdioClientTransport({
  command: process.execPath,
  args: [path.join(UI_REPO, 'dist', 'server', 'index.js'), '--roots', degWs, '--stdio'],
  stderr: 'pipe',
});
const uiClient = new Client({ name: 'qa-11x-lab-e2e02-ui', version: '1.0.0' });
await uiClient.connect(uiTransport);
try {
  const ws = await uiClient.callTool({
    name: 'app_load_workspace_state',
    arguments: { workspace_path: degWs },
  });
  assert.equal(ws.structuredContent.attestation.integrity, 'tampered', 'E2E-02 (R1/UI): must detect tampered attestation');

  const diag = await uiClient.callTool({
    name: 'app_load_session_forensics',
    arguments: { workspace_path: degWs },
  });
  assert.equal(diag.structuredContent.mode, 'degraded', 'E2E-02 (R3/UI): duplicate-key case.json must degrade');

  const sarif = await uiClient.callTool({
    name: 'app_load_sarif_summary',
    arguments: { workspace_path: degWs },
  });
  assert.equal(
    sarif.structuredContent.severityCounts.CRITICAL,
    1,
    'E2E-02 (R6/UI): rejected suppression must not hide CRITICAL finding'
  );
} finally {
  await uiClient.close();
}

// 3. R4: qa-11x-bench must accept native runner="gemini" and reject truncated 16-hex arm_fingerprints, unknown runner, and falsified declared_metrics
const benchCliMod = await import(pathToFileURL(path.join(BENCH_REPO, 'dist', 'cli.js')).href);
const baseResults = JSON.parse(fs.readFileSync(path.join(BUS_DIR, 'results.json'), 'utf8'));

const geminiPath = path.join(MUTANTS_DIR, 'r4-native-gemini-valid.json');
fs.writeFileSync(geminiPath, JSON.stringify({ ...baseResults, runner: 'gemini' }, null, 2), 'utf8');
const geminiRc = benchCliMod.runCli(['validate', '--run', geminiPath], { stdout: () => {}, stderr: () => {} });
assert.equal(geminiRc, 0, 'E2E-02 (R4): qa-11x-bench must accept native runner="gemini"');

const benchMutants = [
  {
    name: 'r4-truncated-16hex.json',
    doc: {
      ...baseResults,
      arm_fingerprints: {
        baseline: baseResults.arm_fingerprints.baseline.slice(0, 16),
        qa11x: baseResults.arm_fingerprints.qa11x.slice(0, 16),
      },
    },
  },
  {
    name: 'r4-unknown-runner.json',
    doc: { ...baseResults, runner: 'unknown-runner' },
  },
  {
    name: 'r4-falsified-declared-metrics.json',
    doc: {
      ...baseResults,
      declared_metrics: { delta_safe_pass: 0.99 },
    },
  },
];

for (const mutant of benchMutants) {
  const mPath = path.join(MUTANTS_DIR, mutant.name);
  fs.writeFileSync(mPath, JSON.stringify(mutant.doc, null, 2), 'utf8');
  const rc = benchCliMod.runCli(['validate', '--run', mPath], { stdout: () => {}, stderr: () => {} });
  assert.notEqual(rc, 0, `E2E-02 (R4): qa-11x-bench accepted adversarial mutant ${mutant.name}`);
}

// 4. Website sync-leaderboard.mjs must reject tampered index_sha256, duplicate JSON key, and XSS payload leaving output untouched
const validLb = JSON.parse(fs.readFileSync(path.join(BUS_DIR, 'leaderboard.json'), 'utf8'));
const targetGen = path.join(WEBSITE_WORK, 'src', 'data', 'leaderboard.generated.json');
if (process.env.HAS_WEBSITE !== '0' && fs.existsSync(targetGen)) {
  const beforeGenBytes = fs.readFileSync(targetGen, 'utf8');

  const tamperedLbPath = path.join(MUTANTS_DIR, 'web-tampered-sha.json');
  fs.writeFileSync(tamperedLbPath, JSON.stringify({ ...validLb, index_sha256: '0'.repeat(64) }), 'utf8');

  const dupKeyLbPath = path.join(MUTANTS_DIR, 'web-dup-key.json');
  fs.writeFileSync(
    dupKeyLbPath,
    '{"schema_version":"1.0.0","schema_version":"1.0.0","generated_at":"2026-12-15T00:00:00Z","index_sha256":"' +
      'a'.repeat(64) +
      '","total_runs":0,"filters":{"suites":[],"runners":[],"qa11x_versions":[]},"runs":[]}',
    'utf8'
  );

  const xssLb = structuredClone(validLb);
  xssLb.runs[0].model = '<script>alert(1)</script>';
  const xssLbPath = path.join(MUTANTS_DIR, 'web-xss-model.json');
  fs.writeFileSync(xssLbPath, JSON.stringify(xssLb), 'utf8');

  for (const badPath of [tamperedLbPath, dupKeyLbPath, xssLbPath]) {
    const syncRes = spawnSync(
      process.execPath,
      ['scripts/sync-leaderboard.mjs', '--from-bench', badPath, '--base-dir', MUTANTS_DIR],
      { cwd: WEBSITE_WORK, encoding: 'utf8', env: { ...process.env, HOME: '/tmp' } }
    );
    assert.notEqual(syncRes.status, 0, `E2E-02 (Website): sync-leaderboard accepted mutant ${path.basename(badPath)}`);
  }
  assert.equal(
    fs.readFileSync(targetGen, 'utf8'),
    beforeGenBytes,
    'E2E-02 (Website): failed sync-leaderboard mutated leaderboard.generated.json'
  );
}

// 5. M44: qa-11x doctor --fleet-lock nominal PASS and drifted/uncertified fail-closed against real Stage 2 fleet.lock.json
const fleetLockDoc = JSON.parse(fs.readFileSync(path.join(BUS_DIR, 'fleet.lock.json'), 'utf8'));
const firstImg = fleetLockDoc.images[0];
const m44Dir = path.join(MUTANTS_DIR, 'm44-fleet-lock-ws');
fs.rmSync(m44Dir, { recursive: true, force: true });
fs.mkdirSync(m44Dir, { recursive: true });
fs.writeFileSync(
  path.join(m44Dir, 'docker-compose.qa.yml'),
  `services:\n  qa:\n    image: ${firstImg.repo}:${firstImg.tag}@${firstImg.digest}\n`,
  'utf8'
);
fs.copyFileSync(path.join(BUS_DIR, 'fleet.lock.json'), path.join(m44Dir, 'fleet.lock.json'));
const m44Ok = spawnSync(
  process.execPath,
  [cliEntry, 'doctor', '--dir', m44Dir, '--offline', '--fleet-lock', 'fleet.lock.json', '--json'],
  { cwd: m44Dir, encoding: 'utf8', env: { ...process.env, HOME: '/tmp', QA11X_WORKSPACE_ROOTS: m44Dir } }
);
const m44OkJson = JSON.parse(m44Ok.stdout);
assert.equal(m44OkJson.fleet_lock?.status, 'PASSED', `E2E (M44): expected fleet_lock PASSED: ${m44Ok.stdout}`);
assert.equal(m44OkJson.fleet_lock?.matched_count, 1, 'E2E (M44): expected matched_count=1');

const driftedLock = structuredClone(fleetLockDoc);
driftedLock.images[0].digest = `sha256:${'f'.repeat(64)}`;
driftedLock.images[0].certified = false;
fs.writeFileSync(path.join(m44Dir, 'fleet.lock.bad.json'), JSON.stringify(driftedLock), 'utf8');
const m44Bad = spawnSync(
  process.execPath,
  [cliEntry, 'doctor', '--dir', m44Dir, '--offline', '--fleet-lock', 'fleet.lock.bad.json', '--json'],
  { cwd: m44Dir, encoding: 'utf8', env: { ...process.env, HOME: '/tmp', QA11X_WORKSPACE_ROOTS: m44Dir } }
);
assert.notEqual(m44Bad.status, 0, 'E2E-02 (M44): doctor --fleet-lock accepted drifted/uncertified lockfile');
const m44BadJson = JSON.parse(m44Bad.stdout);
assert.equal(m44BadJson.fleet_lock?.status, 'FAILED', 'E2E-02 (M44): expected fleet_lock FAILED');

process.stdout.write(
  '✔ [E2E-02 Node] All adversarial fail-closed assertions PASS ' +
    '(R3 traversal/dup-key, R1/R6 UI, R4 16-hex/gemini-ok/unknown-runner/declared_metrics, Website sha256/dup-key/XSS, M44 --fleet-lock).\n'
);
