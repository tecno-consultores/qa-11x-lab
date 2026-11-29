#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// CLI E2E verification suite for @sinfallas/mcp-qa-11x inside ephemeral non-root Docker.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LAB_ROOT = process.env.QA11X_LAB_DIR
  ? path.resolve(process.env.QA11X_LAB_DIR)
  : path.resolve(__dirname, '..');

const upstreamDir =
  process.env.QA11X_UPSTREAM_DIR ?? path.resolve(LAB_ROOT, '..', 'qa-testing-blueprints');
const sandboxDir = process.env.QA11X_SANDBOX_DIR ?? '/tmp/qa-11x-sandbox';
const distIndexJs = path.join(upstreamDir, 'mcp-server', 'dist', 'index.js');

function runCli(args, { cwd = sandboxDir, env = {} } = {}) {
  return spawnSync(process.execPath, [distIndexJs, ...args], {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      HOME: '/tmp',
      QA11X_WORKSPACE_ROOTS: sandboxDir,
      QA_BLUEPRINTS_LOCAL_PATH: upstreamDir,
      ...env,
    },
  });
}

function assertGitZeroFootprint(repoDir) {
  const out = execFileSync(
    'git',
    ['-c', 'safe.directory=*', '-C', repoDir, 'status', '--porcelain'],
    { encoding: 'utf8' }
  ).trim();
  assert.equal(out, '', `Expected clean git status in '${repoDir}', got:\n${out}`);
}

function parseJsonStdout(res, label) {
  try {
    return JSON.parse(res.stdout);
  } catch (err) {
    throw new Error(
      `${label} failed JSON.parse (status=${res.status}): ${err instanceof Error ? err.message : String(err)}\nstdout=${res.stdout}\nstderr=${res.stderr}`
    );
  }
}

function checkHelpAndVersion() {
  const helpEn = runCli(['--help']);
  assert.equal(helpEn.status, 0, `--help exited ${helpEn.status}: ${helpEn.stderr}`);
  for (const cmd of ['quickstart', 'doctor', 'certify', 'audit']) {
    assert.ok(helpEn.stdout.includes(cmd), `--help missing '${cmd}'`);
  }

  const helpEs = runCli(['--help', '--lang', 'es']);
  assert.equal(helpEs.status, 0, `--help --lang es exited ${helpEs.status}`);
  assert.ok(/Opciones|Comandos|Directorio/i.test(helpEs.stdout), '--help --lang es expected Spanish text');

  const ver = runCli(['--version']);
  assert.equal(ver.status, 0, `--version exited ${ver.status}`);
  assert.match(ver.stdout.trim(), /\d+\.\d+\.\d+/, `Expected semver in '${ver.stdout.trim()}'`);
  return `version=${ver.stdout.trim()}, help=EN+ES`;
}

function checkCompletionAndMcpConfig() {
  for (const shell of ['bash', 'zsh', 'fish']) {
    const res = runCli(['completion', shell]);
    assert.equal(res.status, 0, `completion ${shell} exited ${res.status}: ${res.stderr}`);
    assert.ok(res.stdout.trim().length > 20, `completion ${shell} produced empty output`);
  }

  const cfg = runCli(['mcp-config', '--client', 'antigravity', '--json']);
  assert.equal(cfg.status, 0, `mcp-config exited ${cfg.status}: ${cfg.stderr}`);
  const parsed = parseJsonStdout(cfg, 'mcp-config');
  assert.ok(parsed && typeof parsed === 'object', 'mcp-config must return JSON object');
  assert.ok(cfg.stdout.includes('qa-11x'), 'mcp-config output must reference qa-11x');
  return 'shells=bash+zsh+fish, mcpConfig=OK';
}

function checkDoctorAndAudit() {
  const dir07 = path.join(sandboxDir, '07-compliant-enterprise-11x');
  const dir08 = path.join(sandboxDir, '08-security-stig-rls-and-tms');

  const doc = runCli(['doctor', '--dir', dir07, '--offline', '--json']);
  const docJson = parseJsonStdout(doc, 'doctor');
  assert.ok(docJson && typeof docJson === 'object', 'doctor --json must return object');

  const audit07 = runCli(['audit', '--dir', dir07, '--mode', 'security', '--json']);
  assert.equal(audit07.status, 0, `audit(07) exited ${audit07.status}: ${audit07.stdout}`);
  const a07 = parseJsonStdout(audit07, 'audit(07)');
  assert.equal(a07.security?.passed, true, `audit(07) expected security.passed=true: ${audit07.stdout}`);

  const audit08 = runCli(['audit', '--dir', dir08, '--mode', 'security', '--json']);
  const a08 = parseJsonStdout(audit08, 'audit(08)');
  assert.equal(a08.security?.passed, false, 'audit(08) expected security.passed=false');
  const rules08 = new Set((a08.security?.findings ?? []).map((f) => f.rule_id));
  for (const req of ['SEC-01', 'SEC-13', 'SEC-14']) {
    assert.ok(rules08.has(req), `audit(08) missing rule '${req}'`);
  }

  const sarif08 = runCli(['audit', '--dir', dir08, '--mode', 'security', '--sarif']);
  const sarif = parseJsonStdout(sarif08, 'audit(08 --sarif)');
  assert.equal(sarif.version, '2.1.0', `Expected SARIF 2.1.0, got ${sarif.version}`);
  assert.ok(Array.isArray(sarif.runs) && sarif.runs.length >= 1, 'Expected SARIF runs array');
  return `doctor=OK, audit07=PASS, audit08=${rules08.size}rules+SARIF`;
}

function checkCertifyPassAndFail() {
  const dir07 = path.join(sandboxDir, '07-compliant-enterprise-11x');
  const dir08 = path.join(sandboxDir, '08-security-stig-rls-and-tms');

  const res07 = runCli(['certify', '--dir', dir07, '--offline', '--json']);
  assert.equal(res07.status, 0, `certify(07) exited ${res07.status}: ${res07.stdout}\n${res07.stderr}`);
  const c07 = parseJsonStdout(res07, 'certify(07)');
  assert.equal(c07.certify?.gate_passed, true, `certify(07) expected gate_passed=true: ${res07.stdout}`);

  const res08 = runCli(['certify', '--dir', dir08, '--offline', '--json']);
  assert.notEqual(res08.status, 0, 'certify(08) must return non-zero exit code');
  const c08 = parseJsonStdout(res08, 'certify(08)');
  assert.equal(c08.certify?.gate_passed, false, 'certify(08) expected gate_passed=false');
  return 'certify07=exit0(PASS), certify08=nonZero(BLOCKED)';
}

function checkBlastRadiusAndTms() {
  const dir07 = path.join(sandboxDir, '07-compliant-enterprise-11x');
  const dir08 = path.join(sandboxDir, '08-security-stig-rls-and-tms');

  const blast = runCli(['blast-radius', '--dir', dir07, '--symbol', 'write_audit_log', '--json']);
  assert.equal(blast.status, 0, `blast-radius exited ${blast.status}: ${blast.stderr}`);
  const blastJson = parseJsonStdout(blast, 'blast-radius');
  assert.ok(blastJson && typeof blastJson === 'object', 'blast-radius must return JSON');

  const tms = runCli(
    ['tms-sync', '--mode', 'inventory', '--target-dir', 'tests', '--required-keys', 'QA11X-101,QA11X-999', '--json'],
    { cwd: dir08 }
  );
  const tmsRawText = tms.stdout.trim() || tms.stderr.trim();
  const tmsJson = JSON.parse(tmsRawText);
  assert.equal(tmsJson.status, 'GAPS_DETECTED', `Expected GAPS_DETECTED, got ${tmsJson.status}`);
  assert.ok(
    (tmsJson.inventory?.uncoveredRequirements ?? []).includes('QA11X-999'),
    'tms-sync must report QA11X-999 as uncovered'
  );
  return 'blastRadius=OK, tmsSync=GAPS_DETECTED';
}

function checkQuickstartAndGovernance() {
  const opsDir = path.join(sandboxDir, '04-python-cli-and-bash', 'ops-scripts');
  const pyDir = path.join(sandboxDir, '04-python-cli-and-bash', 'py-core-lib');
  const dir07 = path.join(sandboxDir, '07-compliant-enterprise-11x');

  const qsDry = runCli(['quickstart', '--dir', opsDir, '--tier', 'standard', '--lang', 'es', '--dry-run', '--json']);
  assert.equal(qsDry.status, 0, `quickstart --dry-run exited ${qsDry.status}: ${qsDry.stderr}\n${qsDry.stdout}`);
  parseJsonStdout(qsDry, 'quickstart --dry-run');
  assertGitZeroFootprint(opsDir);

  const initRes = runCli(['init-agents', '--dir', opsDir, '--tier', 'standard', '--lang', 'es']);
  assert.equal(initRes.status, 0, `init-agents exited ${initRes.status}: ${initRes.stderr}`);
  assert.ok(fs.existsSync(path.join(opsDir, 'AGENTS.md')), 'init-agents must write AGENTS.md');
  assert.ok(fs.existsSync(path.join(opsDir, '.qa-11x.json')), 'init-agents must write .qa-11x.json');

  const recDry = runCli(['reconcile-agents', '--dir', pyDir, '--dry-run', '--json']);
  assert.equal(recDry.status, 0, `reconcile-agents exited ${recDry.status}: ${recDry.stderr}`);
  parseJsonStdout(recDry, 'reconcile-agents --dry-run');
  assertGitZeroFootprint(pyDir);

  const upgDry = runCli(['upgrade', '--dir', dir07, '--offline', '--dry-run', '--json']);
  assert.equal(upgDry.status, 0, `upgrade exited ${upgDry.status}: ${upgDry.stderr}\n${upgDry.stdout}`);
  parseJsonStdout(upgDry, 'upgrade --dry-run');
  assertGitZeroFootprint(dir07);

  return 'quickstartDry=OK, initAgents=OK, reconcileDry=OK, upgradeDry=OK';
}

function hasFileNamed(dirPath, suffixPosix) {
  if (!fs.existsSync(dirPath)) return false;
  const stack = [dirPath];
  while (stack.length > 0) {
    const cur = stack.pop();
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (full.split(path.sep).join('/').endsWith(suffixPosix)) {
        return true;
      }
    }
  }
  return false;
}

function checkInstallSkill() {
  const fakeHome = '/tmp/qa-11x-fake-home';
  fs.rmSync(fakeHome, { recursive: true, force: true });
  fs.mkdirSync(fakeHome, { recursive: true });

  try {
    const dryRes = runCli(
      ['install-skill', '--target', 'antigravity', '--lang', 'es', '--dry-run'],
      { cwd: sandboxDir, env: { HOME: fakeHome } }
    );
    assert.equal(dryRes.status, 0, `install-skill --dry-run exited ${dryRes.status}: ${dryRes.stderr}`);
    assert.equal(
      hasFileNamed(fakeHome, 'qa-11x-architect/SKILL.md'),
      false,
      'install-skill --dry-run must not write SKILL.md to disk'
    );

    const applyRes = runCli(
      ['install-skill', '--target', 'antigravity', '--lang', 'es'],
      { cwd: sandboxDir, env: { HOME: fakeHome } }
    );
    assert.equal(applyRes.status, 0, `install-skill apply exited ${applyRes.status}: ${applyRes.stderr}\n${applyRes.stdout}`);
    assert.ok(
      hasFileNamed(fakeHome, 'qa-11x-architect/SKILL.md'),
      'install-skill must install qa-11x-architect/SKILL.md inside HOME'
    );
    return 'installSkillDry=OK, antigravity=INSTALLED';
  } finally {
    fs.rmSync(fakeHome, { recursive: true, force: true });
  }
}

function printSummaryTable(rows) {
  const nameWidth = Math.max(10, ...rows.map((r) => r.scenario.length)) + 2;
  const statusWidth = 10;
  const divider = '-'.repeat(nameWidth + statusWidth + 68);
  process.stdout.write(`\n${divider}\n`);
  process.stdout.write(`${'CLI CHECK'.padEnd(nameWidth)}${'STATUS'.padEnd(statusWidth)}DETAILS\n`);
  process.stdout.write(`${divider}\n`);
  for (const row of rows) {
    process.stdout.write(`${row.scenario.padEnd(nameWidth)}${row.status.padEnd(statusWidth)}${row.detail}\n`);
  }
  process.stdout.write(`${divider}\n`);
}

function main() {
  assert.ok(fs.existsSync(distIndexJs), `Missing local MCP build: ${distIndexJs}`);
  assert.ok(fs.existsSync(sandboxDir), `Missing sandbox dir: ${sandboxDir}`);

  const checks = [
    ['cli:help-and-version', checkHelpAndVersion],
    ['cli:completion-and-mcp-config', checkCompletionAndMcpConfig],
    ['cli:doctor-and-audit', checkDoctorAndAudit],
    ['cli:certify-pass-and-fail', checkCertifyPassAndFail],
    ['cli:blast-radius-and-tms', checkBlastRadiusAndTms],
    ['cli:quickstart-and-governance', checkQuickstartAndGovernance],
    ['cli:install-skill', checkInstallSkill],
  ];

  const rows = [];
  for (const [name, fn] of checks) {
    try {
      const detail = fn();
      rows.push({ scenario: name, status: 'PASS', detail });
    } catch (err) {
      rows.push({ scenario: name, status: 'FAIL', detail: err instanceof Error ? err.message : String(err) });
    }
  }

  printSummaryTable(rows);
  if (rows.some((r) => r.status === 'FAIL')) {
    process.exit(1);
  }
}

main();
