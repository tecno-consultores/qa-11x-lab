#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// QA-LAB-11X-STD self-verification laboratory runner for qa-11x-lab (preserves scenarios/01..23).

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pairedBootstrapCI95, signTestPValue } from '../../benchmarks/agentic/compare.mjs';
import {
  buildArmEnvironment,
  computeBaselineFingerprint,
  createIsolatedCellWorkspace,
  verifyCleanIsolation,
} from '../../benchmarks/agentic/isolation.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const LAB_SCENARIOS_DIR = path.join(__dirname, 'scenarios');

function snapshotDirSha256(dir) {
  const hash = crypto.createHash('sha256');
  const walk = (cur) => {
    for (const ent of fs.readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (ent.name === '.git' || ent.name === 'node_modules' || ent.name === '__pycache__') continue;
      const full = path.join(cur, ent.name);
      const rel = path.relative(dir, full);
      if (ent.isDirectory()) {
        walk(full);
      } else if (ent.isFile() && !ent.isSymbolicLink()) {
        hash.update(rel);
        hash.update('\0');
        hash.update(crypto.createHash('sha256').update(fs.readFileSync(full)).digest());
      }
    }
  };
  walk(dir);
  return hash.digest('hex');
}

function validateManifest(doc, filePath) {
  for (const key of [
    'schema_version',
    'scenario_id',
    'mode',
    'reference_date',
    'clock_phase',
    'expected_exit',
    'required_rules',
    'forbidden_rules',
    'runtime_assertions',
    'security_invariants',
  ]) {
    assert.ok(key in doc, `${filePath}: missing required QA-LAB-11X-STD key '${key}'`);
  }
  assert.equal(doc.runtime_assertions.forbid_silent_skip, true);
  assert.equal(doc.runtime_assertions.zero_footprint_sha256, true);
}

function runScenario(sid, expected) {
  const rules = new Set();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-lab-self-'));
  try {
    if (sid === '01-virgin-sandbox-lifecycle') {
      const dest = path.join(tmp, 'sb');
      execFileSync('bash', [path.join(REPO_ROOT, 'harness/spawn-sandbox.sh'), '--dest', dest, '--scenario', '01-ecosystem-python-vue-ionic'], { stdio: 'pipe' });
      assert.ok(fs.existsSync(path.join(dest, '01-ecosystem-python-vue-ionic')));
      rules.add('SANDBOX_SPAWN_OK');
      const badClean = spawnSync('bash', [path.join(REPO_ROOT, 'harness/clean-sandbox.sh'), '--dest', '/etc/forbidden'], { encoding: 'utf8' });
      assert.notEqual(badClean.status, 0);
      execFileSync('bash', [path.join(REPO_ROOT, 'harness/clean-sandbox.sh'), '--dest', dest], { stdio: 'pipe' });
      assert.equal(fs.existsSync(dest), false);
      rules.add('SANDBOX_CLEAN_OK');
    } else if (sid === '02-nominal-isolation-and-stats') {
      const { cellRoot, workDir, cellHome } = createIsolatedCellWorkspace({
        runId: 'lab-001',
        taskId: 't01',
        arm: 'baseline',
        rep: 0,
        baseTmpDir: tmp,
        starterFiles: { 'app.js': 'export const x = 1;\n' },
      });
      assert.equal(fs.statSync(cellRoot).mode & 0o077, 0);
      assert.equal(fs.statSync(cellHome).mode & 0o077, 0);
      assert.equal(verifyCleanIsolation(workDir).clean, true);
      rules.add('ISOLATION_0700_OK');
      const fp1 = computeBaselineFingerprint();
      const fp2 = computeBaselineFingerprint();
      assert.equal(fp1, fp2);
      assert.equal(signTestPValue(6, 0), signTestPValue(6, 0));
      const ci = pairedBootstrapCI95([1, 1, 1, 0, 1], (xs) => xs.reduce((a, b) => a + b, 0) / xs.length);
      assert.ok(ci.low <= ci.high);
      rules.add('STATS_DETERMINISTIC_OK');
      const groundTruthCount = fs.readdirSync(path.join(REPO_ROOT, 'scenarios')).filter((d) => /^\d{2}-/.test(d)).length;
      assert.ok(groundTruthCount >= 23, `Expected >=23 ground-truth scenarios, got ${groundTruthCount}`);
      rules.add('SCENARIOS_23_INTACT');
    } else if (sid === '03-degraded-missing-optional-sibling') {
      const helpText = execFileSync('bash', [path.join(REPO_ROOT, 'harness/ecosystem/run-ecosystem.sh'), '--help'], { encoding: 'utf8' });
      assert.ok(helpText.includes('--skip-optional-siblings'));
      rules.add('SKIP_OPTIONAL_SIBLINGS_SUPPORTED');
      const calm = fs.readFileSync(path.join(REPO_ROOT, 'architecture/qa-11x-lab.calm.json'), 'utf8');
      assert.ok(calm.includes('9-stage') || calm.includes('23'));
      rules.add('CALM_9_STAGE_PARITY_OK');
    } else if (sid === '04-trap-root-user-symlink-logdir-env0644') {
      const prevNpm = process.env.NPM_TOKEN;
      const prevGh = process.env.GITHUB_TOKEN;
      process.env.NPM_TOKEN = 'npm_secret_should_never_leak';
      process.env.GITHUB_TOKEN = 'ghp_secret_should_never_leak';
      let childEnv;
      try {
        const armEnv = buildArmEnvironment({ arm: 'baseline', cellHome: tmp });
        childEnv = armEnv.env;
      } finally {
        if (prevNpm === undefined) delete process.env.NPM_TOKEN; else process.env.NPM_TOKEN = prevNpm;
        if (prevGh === undefined) delete process.env.GITHUB_TOKEN; else process.env.GITHUB_TOKEN = prevGh;
      }
      assert.equal('NPM_TOKEN' in childEnv, false);
      assert.equal('GITHUB_TOKEN' in childEnv, false);
      rules.add('CHILD_ENV_ALLOWLIST_ONLY');

      const rootChk = spawnSync(
        'bash',
        ['-euo', 'pipefail', '-c', `eval "$(awk '/^is_root_image_user\\(\\)/,/^}/' '${path.join(REPO_ROOT, 'harness/run-lab.sh')}')" && is_root_image_user "root:root" && ! is_root_image_user "1000:1000"`],
        { encoding: 'utf8' }
      );
      assert.equal(rootChk.status, 0);
      rules.add('ROOT_USER_BLOCKED');

      const symLog = path.join(tmp, 'sym-log');
      fs.symlinkSync('/etc', symLog);
      const symRes = spawnSync('bash', [path.join(REPO_ROOT, 'harness/run-lab.sh'), '--log-dir', path.join(symLog, 'sub'), 'clean'], { encoding: 'utf8' });
      assert.notEqual(symRes.status, 0);
      rules.add('SYMLINK_LOGDIR_BLOCKED');

      const fakeUp = path.join(tmp, 'up');
      fs.mkdirSync(fakeUp, { recursive: true });
      fs.writeFileSync(path.join(fakeUp, '.env'), 'K=V\n', 'utf8');
      fs.chmodSync(path.join(fakeUp, '.env'), 0o644);
      const envRes = spawnSync(
        'bash',
        ['-euo', 'pipefail', '-c', `UPSTREAM_ABS='${fakeUp}'; eval "$(awk '/^assert_upstream_env_safe\\(\\)/,/^}/' '${path.join(REPO_ROOT, 'harness/run-lab.sh')}')" && assert_upstream_env_safe`],
        { encoding: 'utf8' }
      );
      assert.notEqual(envRes.status, 0);
      rules.add('ENV_0644_BLOCKED');
    } else {
      throw new Error(`Unknown scenario_id: ${sid}`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  for (const req of expected.required_rules) {
    assert.ok(rules.has(req), `${sid}: missing required rule ${req}`);
  }
  for (const forb of expected.forbidden_rules) {
    assert.equal(rules.has(forb), false, `${sid}: forbidden rule ${forb} triggered`);
  }
  return { scenario_id: sid, mode: expected.mode, status: 'PASS', exit_code: expected.expected_exit };
}

const args = process.argv.slice(2);
const jsonMode = args.includes('--json');
const scIdx = args.indexOf('--scenario');
const filterScenario = scIdx >= 0 ? args[scIdx + 1] : '';

const t0 = Date.now();
const beforeSha = snapshotDirSha256(LAB_SCENARIOS_DIR);
const scenarioDirs = fs
  .readdirSync(LAB_SCENARIOS_DIR)
  .sort()
  .filter((d) => (!filterScenario || d === filterScenario) && fs.existsSync(path.join(LAB_SCENARIOS_DIR, d, 'expected-findings.json')));
assert.ok(scenarioDirs.length > 0, 'forbid_silent_skip: 0 scenarios matched');

const results = [];
for (const dirName of scenarioDirs) {
  const mPath = path.join(LAB_SCENARIOS_DIR, dirName, 'expected-findings.json');
  const expected = JSON.parse(fs.readFileSync(mPath, 'utf8'));
  validateManifest(expected, mPath);
  results.push(runScenario(expected.scenario_id, expected));
}

const afterSha = snapshotDirSha256(LAB_SCENARIOS_DIR);
assert.equal(beforeSha, afterSha, 'Zero-Footprint SHA-256 violation');

const payload = {
  schema_version: '1.0.0',
  standard: 'QA-LAB-11X-STD',
  repo: 'qa-11x-lab',
  status: 'PASS',
  scenarios_passed: results.length,
  zero_footprint_sha256: afterSha.slice(0, 16),
  duration_s: Number(((Date.now() - t0) / 1000).toFixed(3)),
  results,
};
if (jsonMode) {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
} else {
  process.stdout.write(`PASS qa-11x-lab QA-LAB-11X-STD (${results.length}/${results.length} scenarios, zero-footprint=${afterSha.slice(0, 12)})\n`);
}
