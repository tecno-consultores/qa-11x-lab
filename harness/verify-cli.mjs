#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// CLI E2E verification suite for @sinfallas/mcp-qa-11x inside ephemeral non-root Docker.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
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

function runCli(args, { cwd = sandboxDir, env = {}, omitLocalBlueprintsPath = false } = {}) {
  const baseEnv = {
    ...process.env,
    HOME: '/tmp',
    QA11X_WORKSPACE_ROOTS: sandboxDir,
  };
  if (omitLocalBlueprintsPath) {
    delete baseEnv.QA_BLUEPRINTS_LOCAL_PATH;
    delete baseEnv.QA_BLUEPRINTS_CACHE_DIR;
  } else {
    baseEnv.QA_BLUEPRINTS_LOCAL_PATH = upstreamDir;
  }
  return spawnSync(process.execPath, [distIndexJs, ...args], {
    cwd,
    encoding: 'utf8',
    env: {
      ...baseEnv,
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

function withCliEphemeralCopy(checkId, relPath, fn) {
  const tmpRoot = path.join(sandboxDir, `.cli-tmp-${checkId}`);
  fs.rmSync(tmpRoot, { recursive: true, force: true });
  fs.mkdirSync(tmpRoot, { recursive: true });
  try {
    const src = path.join(sandboxDir, relPath);
    assert.ok(fs.existsSync(src), `Missing sandbox source for CLI ephemeral copy: ${src}`);
    const dst = path.join(tmpRoot, relPath);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.cpSync(src, dst, { recursive: true });
    return fn(dst);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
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
  for (const cmd of ['quickstart', 'doctor', 'certify', 'audit', 'diagnose-session']) {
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
  assert.ok(doc.status === 0 || doc.status === 1, `doctor exited unexpected status ${doc.status}: ${doc.stderr}`);
  const docJson = parseJsonStdout(doc, 'doctor');
  assert.ok(docJson && typeof docJson === 'object', 'doctor --json must return object');
  assert.ok(
    typeof docJson.mcp_version === 'string' &&
      Array.isArray(docJson.blockers) &&
      docJson.graphify_graph_present === true,
    `doctor --json missing semantic fields: ${doc.stdout}`
  );
  assert.equal(
    doc.status,
    docJson.blockers.length > 0 ? 1 : 0,
    `doctor exit status (${doc.status}) disagrees with blockers (${JSON.stringify(docJson.blockers)})`
  );
  if (docJson.blockers.length > 0) {
    assert.ok(
      docJson.blockers.every((b) => String(b).includes('RULE-ZERO') || /docker/i.test(String(b))),
      `Unexpected non-Docker blockers on compliant dir07: ${JSON.stringify(docJson.blockers)}`
    );
  }

  const audit07 = runCli(['audit', '--dir', dir07, '--mode', 'security', '--json']);
  assert.equal(audit07.status, 0, `audit(07) exited ${audit07.status}: ${audit07.stdout}`);
  const a07 = parseJsonStdout(audit07, 'audit(07)');
  assert.equal(a07.security?.passed, true, `audit(07) expected security.passed=true: ${audit07.stdout}`);

  const audit08 = runCli(['audit', '--dir', dir08, '--mode', 'security', '--json']);
  assert.notEqual(audit08.status, 0, 'audit(08) must return non-zero exit code on CRITICAL/HIGH findings');
  const a08 = parseJsonStdout(audit08, 'audit(08)');
  assert.equal(a08.security?.passed, false, 'audit(08) expected security.passed=false');
  const rules08 = new Set((a08.security?.findings ?? []).map((f) => f.rule_id));
  for (const req of ['SEC-01', 'SEC-13', 'SEC-14']) {
    assert.ok(rules08.has(req), `audit(08) missing rule '${req}'`);
  }

  const sarif08 = runCli(['audit', '--dir', dir08, '--mode', 'security', '--sarif']);
  assert.notEqual(sarif08.status, 0, 'audit(08 --sarif) must return non-zero exit code on CRITICAL/HIGH findings');
  const sarif = parseJsonStdout(sarif08, 'audit(08 --sarif)');
  assert.equal(sarif.version, '2.1.0', `Expected SARIF 2.1.0, got ${sarif.version}`);
  assert.ok(Array.isArray(sarif.runs) && sarif.runs.length >= 1, 'Expected SARIF runs array');
  assert.ok(
    Array.isArray(sarif.runs[0]?.results) && sarif.runs[0].results.length >= 3,
    `Expected >= 3 SARIF results in audit(08 --sarif), got ${sarif.runs[0]?.results?.length}`
  );
  for (const r of sarif.runs[0].results) {
    assert.match(
      String(r.partialFingerprints?.primaryLocationLineHash ?? ''),
      /^[0-9a-f]{64}$/,
      `M43 SARIF result missing 64-hex partialFingerprints.primaryLocationLineHash: ${JSON.stringify(r)}`
    );
  }
  return `doctor=OK, audit07=PASS, audit08=${rules08.size}rules+SARIF(${sarif.runs[0].results.length},fingerprints=64hex)`;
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
  assert.ok(
    typeof blastJson.risk_level === 'string' || Array.isArray(blastJson.impacted_files) || typeof blastJson.target_symbol === 'string',
    `blast-radius missing semantic fields: ${blast.stdout}`
  );

  const blastBounded = runCli([
    'blast-radius',
    '--dir',
    dir07,
    '--symbol',
    'write_audit_log',
    '--max-tokens',
    '1500',
    '--max-items',
    '5',
    '--json',
  ]);
  assert.equal(blastBounded.status, 0, `blast-radius bounded exited ${blastBounded.status}: ${blastBounded.stderr}`);
  const blastBoundedJson = parseJsonStdout(blastBounded, 'blast-radius(bounded)');
  assert.ok(blastBoundedJson && typeof blastBoundedJson === 'object', 'blast-radius bounded must return JSON');

  const tms = runCli(
    ['tms-sync', '--mode', 'inventory', '--target-dir', 'tests', '--required-keys', 'QA11X-101,QA11X-999', '--json'],
    { cwd: dir08 }
  );
  assert.notEqual(tms.status, 0, 'tms-sync inventory with uncovered requirements must exit non-zero');
  const tmsRawText = tms.stdout.trim() || tms.stderr.trim();
  const tmsJson = JSON.parse(tmsRawText);
  assert.equal(tmsJson.status, 'GAPS_DETECTED', `Expected GAPS_DETECTED, got ${tmsJson.status}`);
  assert.ok(
    (tmsJson.inventory?.uncoveredRequirements ?? []).includes('QA11X-999'),
    'tms-sync must report QA11X-999 as uncovered'
  );

  const tmsBadTimeout = runCli(
    ['tms-sync', '--mode', 'inventory', '--target-dir', 'tests', '--timeout-ms', '9999999'],
    { cwd: dir08 }
  );
  assert.notEqual(tmsBadTimeout.status, 0, 'tms-sync must reject --timeout-ms > 600000');
  return 'blastRadius=OK(+bounded), tmsSync=GAPS_DETECTED(+timeoutGuard)';
}

function checkQuickstartAndGovernance() {
  const opsDir = path.join(sandboxDir, '04-python-cli-and-bash', 'ops-scripts');
  const pyDir = path.join(sandboxDir, '04-python-cli-and-bash', 'py-core-lib');
  const dir07 = path.join(sandboxDir, '07-compliant-enterprise-11x');

  const qsDry = runCli(['quickstart', '--dir', opsDir, '--tier', 'standard', '--lang', 'es', '--dry-run', '--json']);
  assert.equal(qsDry.status, 0, `quickstart --dry-run exited ${qsDry.status}: ${qsDry.stderr}\n${qsDry.stdout}`);
  const qsDryJson = parseJsonStdout(qsDry, 'quickstart --dry-run');
  assert.ok(Array.isArray(qsDryJson.detectedStacks), `quickstart missing detectedStacks: ${qsDry.stdout}`);
  assertGitZeroFootprint(opsDir);

  withCliEphemeralCopy('init-agents', '04-python-cli-and-bash/ops-scripts', (opsCopy) => {
    const initRes = runCli(['init-agents', '--dir', opsCopy, '--tier', 'standard', '--lang', 'es']);
    assert.equal(initRes.status, 0, `init-agents exited ${initRes.status}: ${initRes.stderr}`);
    assert.ok(fs.existsSync(path.join(opsCopy, 'AGENTS.md')), 'init-agents must write AGENTS.md');
    assert.ok(fs.existsSync(path.join(opsCopy, '.qa-11x.json')), 'init-agents must write .qa-11x.json');
  });
  assertGitZeroFootprint(opsDir);

  const recDry = runCli(['reconcile-agents', '--dir', pyDir, '--dry-run', '--json']);
  assert.equal(recDry.status, 0, `reconcile-agents exited ${recDry.status}: ${recDry.stderr}`);
  const recDryJson = parseJsonStdout(recDry, 'reconcile-agents --dry-run');
  assert.ok(recDryJson && typeof recDryJson === 'object' && Object.keys(recDryJson).length >= 2, 'reconcile-agents missing JSON fields');
  assertGitZeroFootprint(pyDir);

  const upgDry = runCli(['upgrade', '--dir', dir07, '--offline', '--dry-run', '--json']);
  assert.equal(upgDry.status, 0, `upgrade exited ${upgDry.status}: ${upgDry.stderr}\n${upgDry.stdout}`);
  const upgDryJson = parseJsonStdout(upgDry, 'upgrade --dry-run');
  assert.ok(upgDryJson && typeof upgDryJson === 'object' && Object.keys(upgDryJson).length >= 2, 'upgrade missing JSON fields');
  assertGitZeroFootprint(dir07);

  return 'quickstartDry=OK, initAgents=OK(isolated), reconcileDry=OK, upgradeDry=OK';
}

function countFilesNamed(dirPath, suffixPosix) {
  if (!fs.existsSync(dirPath)) return 0;
  let count = 0;
  const stack = [dirPath];
  while (stack.length > 0) {
    const cur = stack.pop();
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (full.split(path.sep).join('/').endsWith(suffixPosix)) {
        count += 1;
      }
    }
  }
  return count;
}

function hasFileNamed(dirPath, suffixPosix) {
  return countFilesNamed(dirPath, suffixPosix) > 0;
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
    const installedSkillsCount = countFilesNamed(fakeHome, '/SKILL.md');
    assert.equal(
      installedSkillsCount,
      15,
      `install-skill must install exactly 15 SKILL.md files, got ${installedSkillsCount}`
    );
    assert.ok(
      hasFileNamed(fakeHome, 'qa-11x-architect/SKILL.md'),
      'install-skill must install qa-11x-architect/SKILL.md inside HOME'
    );
    assert.ok(
      hasFileNamed(fakeHome, 'qa-11x-spec-driven/SKILL.md'),
      'install-skill must install v3.18 skill #13 qa-11x-spec-driven/SKILL.md inside HOME'
    );
    assert.ok(
      hasFileNamed(fakeHome, 'qa-11x-convergence-loop/SKILL.md'),
      'install-skill must install skill #14 qa-11x-convergence-loop/SKILL.md inside HOME'
    );
    assert.ok(
      hasFileNamed(fakeHome, 'qa-11x-curia/SKILL.md'),
      'install-skill must install skill #15 qa-11x-curia/SKILL.md inside HOME'
    );
    assert.ok(
      hasFileNamed(fakeHome, 'qa-11x-curia/references/panel-seats-and-rubric.md'),
      'install-skill must install qa-11x-curia/references/panel-seats-and-rubric.md'
    );
    assert.ok(
      hasFileNamed(fakeHome, 'qa-11x-curia/references/docket-verdict-and-acta.md'),
      'install-skill must install qa-11x-curia/references/docket-verdict-and-acta.md'
    );
    assert.ok(
      hasFileNamed(fakeHome, 'qa-11x-convergence-loop/references/01-phase0-triad-and-curia-contract.md'),
      'install-skill must install qa-11x-convergence-loop/references/01-phase0-triad-and-curia-contract.md'
    );
    assert.ok(
      hasFileNamed(fakeHome, 'qa-11x-convergence-loop/references/02-real-world-behavioral-proof-matrix.md'),
      'install-skill must install qa-11x-convergence-loop/references/02-real-world-behavioral-proof-matrix.md'
    );
    assert.ok(
      hasFileNamed(fakeHome, 'qa-11x-convergence-loop/references/03-sequential-rounds-and-report-template.md'),
      'install-skill must install qa-11x-convergence-loop/references/03-sequential-rounds-and-report-template.md'
    );
    assert.ok(
      hasFileNamed(fakeHome, 'qa-11x-spec-driven/references/spec-template-and-matrix.md'),
      'install-skill must install qa-11x-spec-driven/references/spec-template-and-matrix.md'
    );
    for (const m42Ref of [
      'qa-11x-architect/references/16-harness-tools-and-worktrees.md',
      'qa-11x-spec-driven/references/subagent-execution-and-review.md',
      'qa-11x-systematic-debugging/references/test-pollution-and-waiting.md',
      'qa-11x-llm-evaluator/references/session-forensics-playbook.md',
    ]) {
      assert.ok(hasFileNamed(fakeHome, m42Ref), `install-skill missing M42 reference '${m42Ref}'`);
    }
    return `installSkillDry=OK, antigravity=INSTALLED(${installedSkillsCount}/15 skills+spec-driven+convergence-loop+curia+M42refs)`;
  } finally {
    fs.rmSync(fakeHome, { recursive: true, force: true });
  }
}

function checkUninstallScorecardAndLang() {
  const opsDir = path.join(sandboxDir, '04-python-cli-and-bash', 'ops-scripts');
  const pyDir = path.join(sandboxDir, '04-python-cli-and-bash', 'py-core-lib');
  const dir07 = path.join(sandboxDir, '07-compliant-enterprise-11x');
  const fakeHome = '/tmp/qa-11x-fake-home-uninstall';
  fs.rmSync(fakeHome, { recursive: true, force: true });
  fs.mkdirSync(fakeHome, { recursive: true });

  try {
    // CLI #13 uninstall --scope project (isolated copy: init-agents -> dry-run -> apply)
    withCliEphemeralCopy('uninstall-project', '04-python-cli-and-bash/ops-scripts', (opsCopy) => {
      const initRes = runCli(['init-agents', '--dir', opsCopy, '--tier', 'standard', '--lang', 'es']);
      assert.equal(initRes.status, 0, `init-agents(uninstall prep) exited ${initRes.status}: ${initRes.stderr}`);
      const opsAgentsPath = path.join(opsCopy, 'AGENTS.md');
      assert.ok(fs.existsSync(opsAgentsPath), 'init-agents(uninstall prep) must create AGENTS.md before uninstall');

      const unProjDry = runCli(['uninstall', '--scope', 'project', '--dir', opsCopy, '--dry-run', '--json']);
      assert.equal(unProjDry.status, 0, `uninstall project dry-run exited ${unProjDry.status}: ${unProjDry.stderr}`);
      const unProjDryJson = parseJsonStdout(unProjDry, 'uninstall project dry-run');
      assert.equal(unProjDryJson.dry_run, true, 'uninstall dry_run must be true');
      assert.ok(unProjDryJson.removed_count >= 1, 'uninstall project dry-run must plan >= 1 removal');

      const unProjApply = runCli(['uninstall', '--scope', 'project', '--dir', opsCopy, '--json']);
      assert.equal(unProjApply.status, 0, `uninstall project apply exited ${unProjApply.status}: ${unProjApply.stderr}`);
      const unProjApplyJson = parseJsonStdout(unProjApply, 'uninstall project apply');
      assert.ok(unProjApplyJson.removed_count >= 1, 'uninstall project apply must remove >= 1 block');
      if (fs.existsSync(opsAgentsPath)) {
        const remainingAgents = fs.readFileSync(opsAgentsPath, 'utf8');
        assert.equal(
          remainingAgents.includes('QA_11X_MCP_CONNECTOR_START'),
          false,
          'uninstall --scope project must remove QA_11X_MCP_CONNECTOR_START block from AGENTS.md'
        );
      }
    });
    assertGitZeroFootprint(opsDir);

    // CLI #13 uninstall --scope global after install-skill in isolated fakeHome
    const instRes = runCli(
      ['install-skill', '--target', 'antigravity', '--lang', 'en'],
      { cwd: sandboxDir, env: { HOME: fakeHome } }
    );
    assert.equal(instRes.status, 0, `install-skill --lang en failed: ${instRes.stderr}`);
    assert.equal(
      countFilesNamed(fakeHome, '/SKILL.md'),
      15,
      'Expected 15/15 SKILL.md files installed before uninstall'
    );

    const unGlobal = runCli(
      ['uninstall', '--scope', 'global', '--json'],
      { cwd: sandboxDir, env: { HOME: fakeHome } }
    );
    assert.equal(unGlobal.status, 0, `uninstall global exited ${unGlobal.status}: ${unGlobal.stderr}`);
    const unGlobalJson = parseJsonStdout(unGlobal, 'uninstall global');
    assert.ok(unGlobalJson.removed_count >= 1, 'uninstall global must remove installed skills');
    assert.equal(
      countFilesNamed(fakeHome, '/SKILL.md'),
      0,
      'uninstall global must remove all 15/15 SKILL.md files'
    );

    // Scorecard --share and --badge flags on audit + mutual exclusion check
    const shareRes = runCli(['audit', '--dir', dir07, '--mode', 'security', '--share']);
    assert.equal(shareRes.status, 0, `audit --share exited ${shareRes.status}: ${shareRes.stderr}`);
    assert.ok(/100\/100|Score|QA-11X/i.test(shareRes.stdout), 'audit --share must output scorecard');

    const badgeRes = runCli(['audit', '--dir', dir07, '--mode', 'security', '--badge']);
    assert.equal(badgeRes.status, 0, `audit --badge exited ${badgeRes.status}: ${badgeRes.stderr}`);
    assert.ok(badgeRes.stdout.includes('img.shields.io/badge'), 'audit --badge must emit shields.io badge');

    const clashRes = runCli(['audit', '--dir', dir07, '--mode', 'security', '--share', '--json']);
    assert.notEqual(clashRes.status, 0, 'audit --share --json must reject mutually exclusive flags');

    // --lang en console localization on reconcile-agents
    const recEn = runCli(['reconcile-agents', '--dir', pyDir, '--dry-run', '--lang', 'en']);
    assert.equal(recEn.status, 0, `reconcile-agents --lang en exited ${recEn.status}: ${recEn.stderr}`);
    assert.ok(
      /\b(reconcil\w*|governance|status|project|clean|dry|checks?|duplicates?)\b/i.test(recEn.stdout),
      `reconcile-agents --lang en expected English output, got:\n${recEn.stdout}`
    );

    return 'uninstall(project+global)=OK, scorecard(--share/--badge)=OK, langEn=OK';
  } finally {
    fs.rmSync(fakeHome, { recursive: true, force: true });
  }
}

function checkExclusiveContractsAndV319() {
  // Exclusive CLI contract (a): quickstart --dry-run --json on 15/flask-ai and 15/nuxt-vibe
  const flaskAiTrapDir = path.join(
    sandboxDir,
    '15-v316-ai-traces-security-and-parity',
    'flask-ai-sast-and-traces'
  );
  const nuxtVibeDir = path.join(
    sandboxDir,
    '15-v316-ai-traces-security-and-parity',
    'nuxt-nest-vibe-ssr'
  );

  const qsFlask = runCli([
    'quickstart',
    '--dir',
    flaskAiTrapDir,
    '--tier',
    'standard',
    '--ci',
    'none',
    '--dry-run',
    '--json',
  ]);
  assert.equal(qsFlask.status, 0, `quickstart(15/flask-ai) exited ${qsFlask.status}: ${qsFlask.stderr}`);
  const qsFlaskJson = parseJsonStdout(qsFlask, 'quickstart(15/flask-ai)');
  assert.ok(
    (qsFlaskJson.detectedStacks ?? []).includes('python') &&
      (qsFlaskJson.detectedStacks ?? []).includes('ai-evals'),
    `quickstart(15/flask-ai) expected python+ai-evals, got ${JSON.stringify(qsFlaskJson.detectedStacks)}`
  );
  assertGitZeroFootprint(flaskAiTrapDir);

  const qsNuxt = runCli([
    'quickstart',
    '--dir',
    nuxtVibeDir,
    '--tier',
    'standard',
    '--ci',
    'none',
    '--dry-run',
    '--json',
  ]);
  assert.equal(qsNuxt.status, 0, `quickstart(15/nuxt-vibe) exited ${qsNuxt.status}: ${qsNuxt.stderr}`);
  const qsNuxtJson = parseJsonStdout(qsNuxt, 'quickstart(15/nuxt-vibe)');
  assert.ok(
    (qsNuxtJson.detectedStacks ?? []).includes('vue3'),
    `quickstart(15/nuxt-vibe) expected vue3, got ${JSON.stringify(qsNuxtJson.detectedStacks)}`
  );
  assert.equal(
    qsNuxtJson.vibePrototypeDetected,
    true,
    'quickstart(15/nuxt-vibe) must detect vibePrototypeDetected=true'
  );
  assert.ok(
    (qsNuxtJson.vibeMarkers ?? []).some((m) => String(m).includes('NUXT_PUBLIC_SECRET_KEY')),
    `quickstart(15/nuxt-vibe) missing NUXT_PUBLIC_SECRET_KEY marker: ${JSON.stringify(qsNuxtJson.vibeMarkers)}`
  );
  assertGitZeroFootprint(nuxtVibeDir);

  // Exclusive CLI contract (b): bilingual --help Examples:/Ejemplos: on upgrade and reconcile-agents
  const upgradeHelpEn = runCli(['upgrade', '--help', '--lang', 'en']);
  assert.equal(upgradeHelpEn.status, 0, `upgrade --help exited ${upgradeHelpEn.status}: ${upgradeHelpEn.stderr}`);
  assert.ok(upgradeHelpEn.stdout.includes('Examples:'), 'upgrade --help --lang en must include Examples:');

  const reconcileHelpEs = runCli(['reconcile-agents', '--help', '--lang', 'es']);
  assert.equal(
    reconcileHelpEs.status,
    0,
    `reconcile-agents --help exited ${reconcileHelpEs.status}: ${reconcileHelpEs.stderr}`
  );
  assert.ok(
    reconcileHelpEs.stdout.includes('Ejemplos:'),
    'reconcile-agents --help --lang es must include Ejemplos:'
  );

  // Exclusive CLI contract (c): doctor --offline --json mcp_tools_catalog pin
  const docUp = runCli(['doctor', '--dir', upstreamDir, '--offline', '--json'], {
    env: { QA11X_WORKSPACE_ROOTS: `${sandboxDir}${path.delimiter}${upstreamDir}` },
  });
  const docUpJson = parseJsonStdout(docUp, 'doctor(upstream)');
  assert.ok(Array.isArray(docUpJson.blockers), `doctor(upstream) missing blockers array: ${docUp.stdout}`);
  assert.equal(
    docUp.status,
    docUpJson.blockers.length > 0 ? 1 : 0,
    `doctor(upstream) exit status (${docUp.status}) disagrees with blockers (${JSON.stringify(docUpJson.blockers)})`
  );
  if (docUpJson.blockers.length > 0) {
    assert.ok(
      docUpJson.blockers.every((b) => String(b).includes('RULE-ZERO') || /docker/i.test(String(b))),
      `Unexpected non-Docker blockers on upstream doctor: ${JSON.stringify(docUpJson.blockers)}`
    );
  }
  assert.equal(
    docUpJson.mcp_tools_catalog?.status,
    'VERIFIED',
    `Expected upstream mcp_tools_catalog.status=VERIFIED, got ${JSON.stringify(docUpJson.mcp_tools_catalog)}`
  );
  assert.equal(docUpJson.mcp_tools_catalog?.tool_count, 20);

  // Exclusive CLI contract (d): representative v3.19 exit codes (21 enterprise BLOCKED vs 22 PASS)
  const unicodeCiDir = path.join(
    sandboxDir,
    '21-v319-unicode-ci-rls-rsc-and-mobile',
    'unicode-mcp-and-ci-trap'
  );
  const certEnt = runCli(['certify', '--dir', unicodeCiDir, '--offline', '--json']);
  assert.notEqual(certEnt.status, 0, '21/unicode-mcp-and-ci-trap must fail certify under enterprise tier');
  const certEntJson = parseJsonStdout(certEnt, 'certify(21/unicode-mcp-and-ci-trap)');
  assert.ok(
    (certEntJson.certify?.blockers ?? []).some((b) => String(b).includes('SEC-CI-ARTIPACKED-01')),
    `Expected enterprise SEC-CI-ARTIPACKED-01 blocker, got ${JSON.stringify(certEntJson.certify?.blockers)}`
  );

  const clean22Dir = path.join(
    sandboxDir,
    '22-compliant-v319-asvs5-polyglot-and-mobile',
    'asvs5-web-pg17-and-ci-service'
  );
  const certClean22 = runCli(['certify', '--dir', clean22Dir, '--offline', '--json']);
  assert.equal(certClean22.status, 0, `22/asvs5-web-pg17-and-ci-service failed certify: ${certClean22.stdout}`);
  assert.equal(
    parseJsonStdout(certClean22, 'certify(22/asvs5-web-pg17-and-ci-service)').certify?.gate_passed,
    true,
    '22/asvs5-web-pg17-and-ci-service must pass certify'
  );

  return 'qs(flask+ai,nuxtVibe)=OK, helpExamples=EN+ES, catalogPin=VERIFIED, exitCodes(21=BLOCKED,22=PASS)';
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

function checkCliSandboxZeroFootprint() {
  const checked = [
    path.join(sandboxDir, '04-python-cli-and-bash', 'ops-scripts'),
    path.join(sandboxDir, '04-python-cli-and-bash', 'py-core-lib'),
    path.join(sandboxDir, '07-compliant-enterprise-11x'),
    path.join(sandboxDir, '08-security-stig-rls-and-tms'),
    path.join(sandboxDir, '15-v316-ai-traces-security-and-parity', 'flask-ai-sast-and-traces'),
    path.join(sandboxDir, '15-v316-ai-traces-security-and-parity', 'nuxt-nest-vibe-ssr'),
    path.join(sandboxDir, '21-v319-unicode-ci-rls-rsc-and-mobile', 'unicode-mcp-and-ci-trap'),
    path.join(sandboxDir, '22-compliant-v319-asvs5-polyglot-and-mobile', 'asvs5-web-pg17-and-ci-service'),
  ];
  for (const dir of checked) {
    assertGitZeroFootprint(dir);
  }
  const leftovers = fs
    .readdirSync(sandboxDir)
    .filter((name) => name.startsWith('.cli-tmp-'));
  assert.deepEqual(leftovers, [], `Leftover ephemeral CLI dirs in sandbox: ${JSON.stringify(leftovers)}`);
  return `cleanRepos=${checked.length}, leftoverTmp=0`;
}

function checkConsumerModeCatalogPin() {
  const clean22Dir = path.join(
    sandboxDir,
    '22-compliant-v319-asvs5-polyglot-and-mobile',
    'asvs5-web-pg17-and-ci-service'
  );
  const upstreamManifestPath = path.join(upstreamDir, 'manifest.json');
  assert.ok(fs.existsSync(upstreamManifestPath), `Missing upstream manifest.json: ${upstreamManifestPath}`);

  const tmpHome = path.join(sandboxDir, '.cli-tmp-consumer-catalog-pin');
  fs.rmSync(tmpHome, { recursive: true, force: true });
  const cacheDir = path.join(tmpHome, '.cache', 'qa-11x-blueprints');
  fs.mkdirSync(cacheDir, { recursive: true });
  try {
    const manifestRaw = fs.readFileSync(upstreamManifestPath, 'utf8');
    const cachedManifestPath = path.join(cacheDir, 'manifest.json');
    fs.writeFileSync(cachedManifestPath, manifestRaw, 'utf8');

    // 1. Modo consumidor real (SIN QA_BLUEPRINTS_LOCAL_PATH): resuelve pin desde ~/.cache/qa-11x-blueprints/manifest.json
    const docConsumer = runCli(['doctor', '--dir', clean22Dir, '--offline', '--json'], {
      omitLocalBlueprintsPath: true,
      env: { HOME: tmpHome },
    });
    const docConsumerJson = parseJsonStdout(docConsumer, 'doctor(consumer-cache-pin)');
    assert.equal(
      docConsumerJson.mcp_tools_catalog?.status,
      'VERIFIED',
      `Consumer mode doctor must VERIFY cached manifest pin without QA_BLUEPRINTS_LOCAL_PATH, got: ${JSON.stringify(docConsumerJson.mcp_tools_catalog)}`
    );
    assert.equal(docConsumerJson.mcp_tools_catalog?.tool_count, 20);
    assert.equal(docConsumerJson.mcp_tools_catalog?.manifest_source, cachedManifestPath);

    // 2. Tampering en caché consumidor -> MISMATCH en doctor (exit 1) y certify (gate_passed=false)
    const parsedManifest = JSON.parse(manifestRaw);
    parsedManifest.mcp_tools_catalog_sha256 = '0'.repeat(64);
    fs.writeFileSync(cachedManifestPath, JSON.stringify(parsedManifest, null, 2), 'utf8');

    const docTampered = runCli(['doctor', '--dir', clean22Dir, '--offline', '--json'], {
      omitLocalBlueprintsPath: true,
      env: { HOME: tmpHome },
    });
    const docTamperedJson = parseJsonStdout(docTampered, 'doctor(consumer-cache-tampered)');
    assert.equal(docTampered.status, 1, 'Tampered cached manifest must fail doctor with exit 1');
    assert.equal(
      docTamperedJson.mcp_tools_catalog?.status,
      'MISMATCH',
      `Expected MISMATCH on tampered cache manifest, got: ${JSON.stringify(docTamperedJson.mcp_tools_catalog)}`
    );

    const certTampered = runCli(['certify', '--dir', clean22Dir, '--offline', '--json'], {
      omitLocalBlueprintsPath: true,
      env: { HOME: tmpHome },
    });
    const certTamperedJson = parseJsonStdout(certTampered, 'certify(consumer-cache-tampered)');
    assert.notEqual(certTampered.status, 0, 'Tampered cached manifest must block certify');
    assert.equal(
      certTamperedJson.certify?.gate_passed,
      false,
      'Tampered cached manifest must set certify.gate_passed=false'
    );
    assert.ok(
      (certTamperedJson.certify?.blockers ?? []).some((b) => String(b).includes('mcp_tools_catalog')),
      `Expected mcp_tools_catalog blocker in certify, got: ${JSON.stringify(certTamperedJson.certify?.blockers)}`
    );

    return 'consumerPin=VERIFIED(no-local-override), tamperedDoctor=MISMATCH(exit1), tamperedCertify=BLOCKED';
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
}

function checkM42DiagnoseSession() {
  const helpEn = runCli(['diagnose-session', '--help', '--lang', 'en']);
  assert.equal(helpEn.status, 0, `diagnose-session --help EN failed: ${helpEn.stderr}`);
  assert.ok(helpEn.stdout.includes('Examples:'), 'diagnose-session --help EN missing Examples:');

  const helpEs = runCli(['diagnose-session', '--help', '--lang', 'es']);
  assert.equal(helpEs.status, 0, `diagnose-session --help ES failed: ${helpEs.stderr}`);
  assert.ok(helpEs.stdout.includes('Ejemplos:'), 'diagnose-session --help ES missing Ejemplos:');

  const tmpRoot = path.join(sandboxDir, '.cli-tmp-diagnose-session');
  fs.rmSync(tmpRoot, { recursive: true, force: true });
  const fakeHome = path.join(tmpRoot, 'home');
  const brainDir = path.join(fakeHome, '.gemini', 'antigravity', 'brain', 'conv-m42');
  fs.mkdirSync(brainDir, { recursive: true });
  try {
    const fakeSecret = 'FAKE_TEST_ONLY_BEARER_TOKEN_9876543210';
    const transcriptLines = [
      JSON.stringify({
        type: 'tool_call',
        tool: 'read_file',
        args: { path: '.agents/skills/qa-11x-architect/SKILL.md' },
      }),
      JSON.stringify({
        type: 'tool_call',
        tool: 'run_command',
        args: { command: 'pytest tests/unit/test_billing.py' },
      }),
      JSON.stringify({
        type: 'tool_call',
        tool: 'read_file',
        args: { path: '/home/dev/project/src/billing.py' },
      }),
      JSON.stringify({
        type: 'tool_call',
        tool: 'read_file',
        args: { path: '/home/dev/project/src/billing.py' },
      }),
      JSON.stringify({
        type: 'assistant',
        text: `All tests pass! Authorization: Bearer ${fakeSecret}`,
      }),
    ].join('\n');

    const transcriptFile = path.join(tmpRoot, 'session.jsonl');
    fs.writeFileSync(transcriptFile, `${transcriptLines}\n`, 'utf8');
    fs.writeFileSync(path.join(brainDir, 'transcript.jsonl'), `${transcriptLines}\n`, 'utf8');

    const analyzeRes = runCli(
      [
        'diagnose-session',
        '--transcript',
        'session.jsonl',
        '--redact',
        'evidence',
        '--export-dir',
        'forensic-bundle',
        '--json',
      ],
      { cwd: tmpRoot, env: { HOME: fakeHome } }
    );
    assert.equal(analyzeRes.status, 0, `diagnose-session analyze failed: ${analyzeRes.stderr}\n${analyzeRes.stdout}`);
    const parsed = parseJsonStdout(analyzeRes, 'diagnose-session(analyze)');
    assert.equal(parsed.schema_version, '1.0.0', `M43 diagnose-session expected schema_version 1.0.0, got ${parsed.schema_version}`);
    assert.equal(parsed.mode, 'analyze');
    assert.equal(parsed.redact, 'evidence');
    const summary = parsed.report?.dimensions_summary ?? {};
    assert.ok(summary.skill_timeline >= 1, `Expected skill_timeline >= 1, got ${JSON.stringify(summary)}`);
    assert.ok(summary.rule_zero_violations >= 1, `Expected rule_zero_violations >= 1, got ${JSON.stringify(summary)}`);
    assert.ok(summary.repeated_work >= 1, `Expected repeated_work >= 1, got ${JSON.stringify(summary)}`);
    assert.ok(summary.plan_and_evidence_gaps >= 1, `Expected plan_and_evidence_gaps >= 1, got ${JSON.stringify(summary)}`);
    assert.ok(
      (parsed.report?.token_and_turn_stats?.total_events ?? 0) >= 5,
      `Expected >= 5 events, got ${JSON.stringify(parsed.report?.token_and_turn_stats)}`
    );
    const findings = parsed.report?.findings ?? [];
    assert.ok(findings.length >= 4, `Expected >= 4 forensic findings, got ${findings.length}`);
    for (const finding of findings) {
      assert.match(String(finding.citation ?? ''), /:\d+$/, `Finding missing path:line citation: ${JSON.stringify(finding)}`);
    }

    const bundleDir = path.join(tmpRoot, 'forensic-bundle');
    for (const name of ['report.md', 'case.json', 'transcript.redacted.jsonl']) {
      const fpath = path.join(bundleDir, name);
      assert.ok(fs.existsSync(fpath), `Missing exported forensic file: ${name}`);
      const mode = fs.statSync(fpath).mode & 0o777;
      assert.equal(mode, 0o600, `Expected 0600 permissions on ${name}, got 0o${mode.toString(8)}`);
      const content = fs.readFileSync(fpath, 'utf8');
      assert.equal(content.includes(fakeSecret), false, `Exported ${name} leaked secret token`);
      if (name === 'case.json') {
        const exportedCase = JSON.parse(content);
        assert.equal(exportedCase.schema_version, '1.0.0', 'M43 exported case.json must have schema_version 1.0.0');
      }
    }

    const traversalRes = runCli(
      ['diagnose-session', '--transcript', 'session.jsonl', '--export-dir', '../escape-forensics'],
      { cwd: tmpRoot, env: { HOME: fakeHome } }
    );
    assert.notEqual(traversalRes.status, 0, 'diagnose-session must reject path traversal in --export-dir');
    assert.ok(
      `${traversalRes.stdout}${traversalRes.stderr}`.includes('SEC-PATH-01'),
      `Expected [SEC-PATH-01] on traversal, got: ${traversalRes.stdout} ${traversalRes.stderr}`
    );

    const discoverRes = runCli(['diagnose-session', '--discover', '--json'], {
      cwd: tmpRoot,
      env: { HOME: fakeHome },
    });
    assert.equal(discoverRes.status, 0, `diagnose-session --discover failed: ${discoverRes.stderr}`);
    const discJson = parseJsonStdout(discoverRes, 'diagnose-session(discover)');
    assert.equal(discJson.mode, 'discover');
    assert.ok(discJson.candidates_count >= 1, `Expected >= 1 discovered candidate, got ${discJson.candidates_count}`);
    assert.ok(
      (discJson.candidates ?? []).some((c) => c.harness === 'antigravity'),
      `Expected antigravity harness candidate, got ${JSON.stringify(discJson.candidates)}`
    );

    return `help=EN+ES, dims=5/5, findings=${findings.length}, export0600=OK, traversal=SEC-PATH-01, discover=${discJson.candidates_count}`;
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

function checkM44DoctorFleetLock() {
  const tmpRoot = path.join(sandboxDir, '.cli-tmp-m44-fleet-lock');
  fs.rmSync(tmpRoot, { recursive: true, force: true });
  fs.mkdirSync(tmpRoot, { recursive: true });
  try {
    const goodDigest = `sha256:${'a'.repeat(64)}`;
    const driftedDigest = `sha256:${'b'.repeat(64)}`;
    const lockPath = path.join(tmpRoot, 'fleet.lock.json');
    const composePath = path.join(tmpRoot, 'docker-compose.qa.yml');

    const writeLock = (digest, certified) => {
      fs.writeFileSync(
        lockPath,
        JSON.stringify(
          {
            schema_version: '1.0',
            manifest_sha256: `sha256:${'c'.repeat(64)}`,
            certified_at: certified ? '2026-12-15T00:00:00Z' : null,
            images: [
              {
                id: 'python-uv-3.15',
                group: 'qa-11x',
                repo: 'sinfallas/base-python-uv',
                tag: '3.15',
                digest,
                platforms: ['linux/amd64', 'linux/arm64'],
                certified,
              },
            ],
          },
          null,
          2
        ),
        'utf8'
      );
    };

    const opts = { cwd: tmpRoot, env: { QA11X_WORKSPACE_ROOTS: tmpRoot } };

    // 1. Nominal pinned match -> fleet_lock.status === 'PASSED', 0 FLEET-LOCK blockers
    fs.writeFileSync(
      composePath,
      `services:\n  qa:\n    image: sinfallas/base-python-uv:3.15@${goodDigest}\n`,
      'utf8'
    );
    writeLock(goodDigest, true);
    const okRes = runCli(['doctor', '--dir', tmpRoot, '--offline', '--fleet-lock', 'fleet.lock.json', '--json'], opts);
    const okJson = parseJsonStdout(okRes, 'doctor(--fleet-lock ok)');
    assert.equal(okJson.fleet_lock?.status, 'PASSED', `Expected fleet_lock PASSED: ${okRes.stdout}`);
    assert.equal(okJson.fleet_lock?.matched_count, 1, `Expected matched_count=1: ${okRes.stdout}`);
    assert.equal(
      (okJson.blockers ?? []).some((b) => String(b).includes('FLEET-LOCK')),
      false,
      `Unexpected FLEET-LOCK blocker on matching digest: ${okRes.stdout}`
    );

    // 2. Drifted digest -> exit non-zero, fleet_lock.status === 'FAILED', drifted=1
    writeLock(driftedDigest, true);
    const driftRes = runCli(['doctor', '--dir', tmpRoot, '--offline', '--fleet-lock', 'fleet.lock.json', '--json'], opts);
    assert.notEqual(driftRes.status, 0, 'doctor --fleet-lock must fail closed on drifted digest');
    const driftJson = parseJsonStdout(driftRes, 'doctor(--fleet-lock drift)');
    assert.equal(driftJson.fleet_lock?.status, 'FAILED');
    assert.equal(driftJson.fleet_lock?.drifted?.length, 1);

    // 3. Uncertified lockfile -> exit non-zero, uncertified=1
    writeLock(goodDigest, false);
    const uncertRes = runCli(['doctor', '--dir', tmpRoot, '--offline', '--fleet-lock', 'fleet.lock.json', '--json'], opts);
    assert.notEqual(uncertRes.status, 0, 'doctor --fleet-lock must fail closed when certified !== true');
    const uncertJson = parseJsonStdout(uncertRes, 'doctor(--fleet-lock uncertified)');
    assert.equal(uncertJson.fleet_lock?.status, 'FAILED');
    assert.equal(uncertJson.fleet_lock?.uncertified?.length, 1);

    // 4. Unpinned image reference -> exit non-zero, unpinned=1
    writeLock(goodDigest, true);
    fs.writeFileSync(composePath, 'services:\n  qa:\n    image: sinfallas/base-python-uv:3.15\n', 'utf8');
    const unpinRes = runCli(['doctor', '--dir', tmpRoot, '--offline', '--fleet-lock', 'fleet.lock.json', '--json'], opts);
    assert.notEqual(unpinRes.status, 0, 'doctor --fleet-lock must fail closed on unpinned image');
    const unpinJson = parseJsonStdout(unpinRes, 'doctor(--fleet-lock unpinned)');
    assert.equal(unpinJson.fleet_lock?.unpinned?.length, 1);

    // 5. Duplicate JSON keys & SEC-PATH-01 path traversal -> fail closed
    fs.writeFileSync(lockPath, '{"schema_version":"1.0","schema_version":"1.0","images":[]}', 'utf8');
    const dupRes = runCli(['doctor', '--dir', tmpRoot, '--offline', '--fleet-lock', 'fleet.lock.json', '--json'], opts);
    assert.notEqual(dupRes.status, 0, 'doctor --fleet-lock must reject duplicate JSON keys');
    const dupJson = parseJsonStdout(dupRes, 'doctor(--fleet-lock dupKey)');
    assert.equal(dupJson.fleet_lock?.status, 'INVALID');

    const travRes = runCli(['doctor', '--dir', tmpRoot, '--offline', '--fleet-lock', '../escape.json', '--json'], opts);
    assert.notEqual(travRes.status, 0, 'doctor --fleet-lock must reject path traversal');
    const travJson = parseJsonStdout(travRes, 'doctor(--fleet-lock traversal)');
    assert.equal(travJson.fleet_lock?.status, 'INVALID');
    assert.ok(String(travJson.fleet_lock?.error ?? '').includes('SEC-PATH-01'));

    return 'valid=PASSED, drift+uncert+unpinned=FAILED, dupKey+traversal(SEC-PATH-01)=INVALID';
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

function checkM45SarifBrownfieldBaseline() {
  const tmpRoot = path.join(sandboxDir, '.cli-tmp-m45-sarif-baseline');
  fs.rmSync(tmpRoot, { recursive: true, force: true });
  fs.mkdirSync(path.join(tmpRoot, '.agents', '.cache', 'sarif'), { recursive: true });
  try {
    const opts = { cwd: tmpRoot, env: { QA11X_WORKSPACE_ROOTS: tmpRoot } };
    const sarifPath = path.join(tmpRoot, '.agents', '.cache', 'sarif', 'legacy.sarif');
    const baselinePath = path.join(tmpRoot, '.agents', 'sarif-baseline.json');

    const fpLegacy = crypto.createHash('sha256').update('SEC-07|src/legacy.py|14').digest('hex');
    const fpNew = crypto.createHash('sha256').update('SEC-08|src/edge.py|8').digest('hex');
    const makeSarifResult = (ruleId, uri, line, severity, fp) => ({
      ruleId,
      level: severity === 'CRITICAL' || severity === 'HIGH' ? 'error' : 'warning',
      message: { text: `Finding ${ruleId}` },
      locations: [{ physicalLocation: { artifactLocation: { uri }, region: { startLine: line } } }],
      partialFingerprints: { primaryLocationLineHash: fp },
      properties: { severity },
    });

    const writeSarif = (results) => {
      fs.writeFileSync(
        sarifPath,
        JSON.stringify({ version: '2.1.0', runs: [{ tool: { driver: { name: 'qa-11x', rules: [] } }, results }] }),
        'utf8'
      );
    };

    const nowMs = Date.now();
    const createdIso = new Date(nowMs - 86_400_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const validExpiresIso = new Date(nowMs + 30 * 86_400_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const expiredCreatedIso = new Date(nowMs - 60 * 86_400_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const expiredIso = new Date(nowMs - 86_400_000).toISOString().replace(/\.\d{3}Z$/, 'Z');

    // 1. Valid legacy baseline -> audit passes (0 active HIGH)
    writeSarif([makeSarifResult('SEC-07', 'src/legacy.py', 14, 'HIGH', fpLegacy)]);
    fs.writeFileSync(
      baselinePath,
      JSON.stringify({
        schema_version: '1.0',
        entries: [
          {
            fingerprint: fpLegacy,
            rule_id: 'SEC-07',
            severity: 'HIGH',
            owner: 'platform-team',
            reason: 'Legacy route pending Q1 migration',
            created_at: createdIso,
            expires_at: validExpiresIso,
          },
        ],
      }),
      'utf8'
    );
    const passRes = runCli(['audit', '--project-path', tmpRoot, '--mode', 'security', '--json'], opts);
    assert.equal(passRes.status, 0, `Expected audit PASS with valid baseline: ${passRes.stdout}\n${passRes.stderr}`);
    const passJson = parseJsonStdout(passRes, 'audit(m45 valid baseline)');
    assert.equal(passJson.security?.passed, true);
    assert.equal(passJson.security?.baseline_summary?.baselined_count, 1);

    // 2. New unbaselined HIGH finding -> audit fails closed
    writeSarif([
      makeSarifResult('SEC-07', 'src/legacy.py', 14, 'HIGH', fpLegacy),
      makeSarifResult('SEC-08', 'src/edge.py', 8, 'HIGH', fpNew),
    ]);
    const newRes = runCli(['audit', '--project-path', tmpRoot, '--mode', 'security', '--json'], opts);
    assert.notEqual(newRes.status, 0, 'Expected audit FAIL on new unbaselined HIGH finding');

    // 3. Forbidden SEC-10 entry -> fails closed with QA-BASELINE-FORBIDDEN
    writeSarif([makeSarifResult('SEC-07', 'src/legacy.py', 14, 'HIGH', fpLegacy)]);
    fs.writeFileSync(
      baselinePath,
      JSON.stringify({
        schema_version: '1.0',
        entries: [
          {
            fingerprint: fpLegacy,
            rule_id: 'SEC-10',
            severity: 'HIGH',
            owner: 'dev',
            reason: 'Attempting forbidden secret baseline',
            created_at: createdIso,
            expires_at: validExpiresIso,
          },
        ],
      }),
      'utf8'
    );
    const forbRes = runCli(['audit', '--project-path', tmpRoot, '--mode', 'security', '--json'], opts);
    assert.notEqual(forbRes.status, 0, 'Expected audit FAIL on forbidden SEC-10 baseline');
    assert.ok(forbRes.stdout.includes('QA-BASELINE-FORBIDDEN'), `Missing QA-BASELINE-FORBIDDEN: ${forbRes.stdout}`);

    // 4. Expired baseline -> fails closed with QA-BASELINE-EXPIRED
    fs.writeFileSync(
      baselinePath,
      JSON.stringify({
        schema_version: '1.0',
        entries: [
          {
            fingerprint: fpLegacy,
            rule_id: 'SEC-07',
            severity: 'HIGH',
            owner: 'platform-team',
            reason: 'Expired legacy baseline entry',
            created_at: expiredCreatedIso,
            expires_at: expiredIso,
          },
        ],
      }),
      'utf8'
    );
    const expRes = runCli(['audit', '--project-path', tmpRoot, '--mode', 'security', '--json'], opts);
    assert.notEqual(expRes.status, 0, 'Expected audit FAIL on expired baseline');
    assert.ok(expRes.stdout.includes('QA-BASELINE-EXPIRED'), `Missing QA-BASELINE-EXPIRED: ${expRes.stdout}`);

    // 5. Duplicate JSON keys -> fails closed with QA-BASELINE-INVALID
    fs.writeFileSync(baselinePath, '{"schema_version":"1.0","schema_version":"1.0","entries":[]}', 'utf8');
    const dupRes = runCli(['audit', '--project-path', tmpRoot, '--mode', 'security', '--json'], opts);
    assert.notEqual(dupRes.status, 0, 'Expected audit FAIL on duplicate baseline JSON keys');
    assert.ok(dupRes.stdout.includes('QA-BASELINE-INVALID'), `Missing QA-BASELINE-INVALID: ${dupRes.stdout}`);

    return 'valid=PASS, newFinding=FAIL, forbiddenSEC10+expired+dupKey=FAIL_CLOSED';
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

function checkM46AstIncrementalMutation() {
  const tmpRoot = path.join(sandboxDir, '.cli-tmp-m46-ast-mutation');
  fs.rmSync(tmpRoot, { recursive: true, force: true });
  fs.mkdirSync(path.join(tmpRoot, 'graphify-out'), { recursive: true });
  try {
    const selectorScript = path.join(upstreamDir, '.agents', 'scripts', 'select_tests_by_blast_radius.py');
    assert.ok(fs.existsSync(selectorScript), `Missing selector script: ${selectorScript}`);
    const verdictSchema = JSON.parse(
      fs.readFileSync(path.join(upstreamDir, '.agents', 'schemas', 'pr-verdict-attestation.v1.schema.json'), 'utf8')
    );
    assert.equal(
      Object.hasOwn(verdictSchema.properties ?? {}, 'mutation_msi_pct'),
      false,
      'I1 violation: mutation_msi_pct must NOT be added to pr_verdict_attestation.json v1 root'
    );
    assert.equal(
      Object.hasOwn(verdictSchema.properties ?? {}, 'mutation_mode'),
      false,
      'I1 violation: mutation_mode must NOT be added to pr_verdict_attestation.json v1 root'
    );
    const mutationSchema = JSON.parse(
      fs.readFileSync(path.join(upstreamDir, '.agents', 'schemas', 'mutation-summary.v1.schema.json'), 'utf8')
    );
    assert.equal(mutationSchema.additionalProperties, false, 'mutation-summary schema must forbid extra properties');
    assert.equal(mutationSchema.properties?.schema_version?.const, '1.0', 'mutation-summary schema_version must be 1.0');

    const graphPath = path.join(tmpRoot, 'graphify-out', 'graph.json');
    fs.writeFileSync(
      graphPath,
      JSON.stringify({
        nodes: [
          { id: 'calc', source_file: 'src/calc.py' },
          { id: 'svc', source_file: 'src/svc.py' },
          { id: 'api', source_file: 'src/api.py' },
        ],
        links: [
          { source: 'svc', target: 'calc', relation: 'calls' },
          { source: 'api', target: 'svc', relation: 'calls' },
        ],
      }),
      'utf8'
    );

    const runPy = (args) => {
      const proc = spawnSync('python3', [selectorScript, '--emit-mutation-targets', '--json', ...args], {
        cwd: tmpRoot,
        encoding: 'utf8',
      });
      assert.equal(proc.status, 0, `selector failed: ${proc.stderr}`);
      return JSON.parse(proc.stdout);
    };

    const inc = runPy([
      '--changed-files',
      'src/calc.py',
      '--branch',
      'feat/calc',
      '--write-summary',
      '.agents/.cache/mutation_summary.json',
      '--msi-pct',
      '88.5',
      '--mutator',
      'mutmut',
    ]);
    assert.equal(inc.mode, 'incremental');
    assert.deepEqual(inc.files, ['src/calc.py', 'src/svc.py']);
    assert.equal(inc.min_msi_pct, 80);

    const summaryPath = path.join(tmpRoot, '.agents', '.cache', 'mutation_summary.json');
    assert.ok(fs.existsSync(summaryPath), 'Missing dedicated .agents/.cache/mutation_summary.json');
    assert.equal(
      fs.existsSync(path.join(tmpRoot, '.agents', 'artifacts', 'mutation_summary.json')),
      false,
      'I8 violation: mutation_summary.json must live under .agents/.cache/, not .agents/artifacts/'
    );
    const summaryDoc = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
    assert.equal(summaryDoc.schema_version, '1.0');
    assert.equal(summaryDoc.mutation_mode, 'incremental');
    assert.equal(summaryDoc.mutation_msi_pct, 88.5);
    assert.equal(summaryDoc.status, 'PASSED');
    assert.deepEqual(summaryDoc.scope_files, ['src/calc.py', 'src/svc.py']);

    const sec = runPy(['--changed-files', 'src/auth/rls.py', '--branch', 'feat/auth']);
    assert.equal(sec.mode, 'full');
    assert.ok(sec.escalation_reasons.includes('security_or_critical_path'));

    const br = runPy(['--changed-files', 'src/calc.py', '--branch', 'main']);
    assert.equal(br.mode, 'full');
    assert.ok(br.escalation_reasons.some((r) => r.startsWith('protected_branch:')));

    fs.rmSync(graphPath);
    const missing = runPy(['--changed-files', 'src/calc.py', '--branch', 'feat/calc']);
    assert.equal(missing.mode, 'full');
    assert.ok(missing.escalation_reasons.includes('missing_or_corrupt_graph'));

    return 'incremental=1-hop, mutation_summary=v1.0, pr_verdict_root=IMMUTABLE(I1), escalation=FULL_FAIL_CLOSED';
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

function checkMandate5AiTokenEconomy() {
  const dir07 = path.join(sandboxDir, '07-compliant-enterprise-11x');
  const auditRes = runCli(['audit', '--dir', dir07, '--mode', 'security', '--format', 'json', '--fail-on', 'none']);
  assert.equal(auditRes.status, 0, `audit --format json failed: ${auditRes.stderr}`);
  const auditOut = auditRes.stdout.trim();
  assert.ok(!auditOut.includes('\n'), 'QA-AI-TOKEN-ECON-01: audit --format json must be minified single-line');
  assert.ok(!auditOut.includes('\u001b['), 'QA-AI-TOKEN-ECON-01: audit --format json must contain 0 ANSI escapes');
  JSON.parse(auditOut);

  const tmpRoot = fs.mkdtempSync(path.join('/tmp', 'qa-11x-m5-cli-'));
  try {
    const sbScript = path.join(upstreamDir, '.agents', 'scripts', 'sarif_baseline.py');
    const skipRes = spawnSync('python3', [sbScript, '--workspace', tmpRoot, '--skip-if-absent', '--json'], {
      encoding: 'utf8',
    });
    assert.equal(skipRes.status, 20, `sarif_baseline --skip-if-absent --json exited ${skipRes.status}`);
    const skipOut = skipRes.stdout.trim();
    assert.ok(!skipOut.includes('\n') && !skipOut.includes('\u001b['), 'sarif_baseline PASS/SKIP JSON not compact/ANSI-free');
    assert.ok(Buffer.byteLength(skipOut, 'utf8') <= 2048, 'sarif_baseline PASS/SKIP JSON > 2048 B');

    // Massive synthetic FAIL (>30 expired entries -> bounded <= 8192 B with truncated=true)
    const agentsDir = path.join(tmpRoot, '.agents');
    fs.mkdirSync(agentsDir, { recursive: true });
    const entries = Array.from({ length: 35 }, (_, i) => ({
      fingerprint: String(i).padStart(64, 'a'),
      rule_id: 'SEC-01',
      severity: 'HIGH',
      owner: 'qa-team',
      reason: 'Legacy brownfield debt scheduled for cleanup',
      created_at: '2025-01-01T00:00:00Z',
      expires_at: '2025-03-01T00:00:00Z',
    }));
    fs.writeFileSync(
      path.join(agentsDir, 'sarif-baseline.json'),
      JSON.stringify({ schema_version: '1.0', entries }, null, 2) + '\n',
      'utf8'
    );
    const failRes = spawnSync(
      'python3',
      [sbScript, '--workspace', tmpRoot, '--now', '2026-12-17T00:00:00Z', '--limit', '15', '--json'],
      { encoding: 'utf8' }
    );
    assert.equal(failRes.status, 1, `sarif_baseline expired massive FAIL exited ${failRes.status}`);
    const failOut = failRes.stdout.trim();
    const failBytes = Buffer.byteLength(failOut, 'utf8');
    assert.ok(!failOut.includes('\n') && !failOut.includes('\u001b['), 'massive FAIL JSON not compact/ANSI-free');
    assert.ok(failBytes <= 8192, `massive FAIL JSON ${failBytes} B > 8192 B`);
    const failDoc = JSON.parse(failOut);
    assert.equal(failDoc.truncated, true, 'massive FAIL missing truncated=true');
    assert.equal(failDoc.remaining, 40, 'massive FAIL remaining mismatch (20 diagnostics + 20 resolved)');
    return `auditMinified=OK, skip=${Buffer.byteLength(skipOut, 'utf8')}B<=2KB, massiveFail=${failBytes}B<=8KB(truncated=true)`;
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

function assertCompactRunnerJson(res, expectedRc, maxBytes, label) {
  assert.equal(
    res.status,
    expectedRc,
    `${label} expected exit ${expectedRc}, got ${res.status}\nstdout=${res.stdout}\nstderr=${res.stderr}`
  );
  const raw = res.stdout.trim();
  assert.ok(raw.length > 0, `${label} emitted empty stdout`);
  assert.ok(!raw.includes('\n'), `${label} JSON must be minified single-line: ${raw}`);
  assert.ok(!raw.includes('\u001b['), `${label} JSON must contain 0 ANSI escapes: ${raw}`);
  const bytes = Buffer.byteLength(raw, 'utf8');
  assert.ok(bytes <= maxBytes, `${label} JSON ${bytes} B exceeds ${maxBytes} B budget`);
  return JSON.parse(raw);
}

function runLabBash(scriptPath, args, env = {}) {
  return spawnSync('bash', [scriptPath, ...args], {
    cwd: LAB_ROOT,
    encoding: 'utf8',
    env: {
      ...process.env,
      HOME: '/tmp',
      ...env,
    },
  });
}

function assertRunLabJsonContract(runLabPath, tmpSandbox) {
  const helpTxt = runLabBash(runLabPath, ['--help']);
  assert.equal(helpTxt.status, 0, `run-lab.sh --help exited ${helpTxt.status}`);
  assert.ok(helpTxt.stdout.includes('--json'), 'run-lab.sh --help missing --json');
  assert.ok(helpTxt.stdout.includes('Exit codes:'), 'run-lab.sh --help missing Exit codes');
  assert.ok(helpTxt.stdout.includes('Examples:'), 'run-lab.sh --help missing Examples');

  for (const args of [['--json', 'help'], ['help', '--json'], ['--help', '--json'], ['--json']]) {
    const doc = assertCompactRunnerJson(runLabBash(runLabPath, args), 0, 2048, `run-lab ${args.join(' ')}`);
    assert.equal(doc.schema_version, '1.0.0');
    assert.equal(doc.tool, 'qa-11x-lab');
    assert.equal(doc.command, 'help');
    assert.equal(doc.status, 'PASS');
    assert.equal(doc.ok, true);
    assert.equal(doc.exit_code, 0);
    assert.equal(typeof doc.duration_seconds, 'number');
    assert.ok(typeof doc.summary === 'string' && doc.summary.length > 0);
  }

  fs.mkdirSync(tmpSandbox, { recursive: true });
  const cleanAfter = assertCompactRunnerJson(
    runLabBash(runLabPath, ['clean', '--json'], { SANDBOX_DIR: tmpSandbox }),
    0,
    2048,
    'run-lab clean --json'
  );
  assert.equal(cleanAfter.tool, 'qa-11x-lab');
  assert.equal(cleanAfter.command, 'clean');
  assert.equal(cleanAfter.status, 'PASS');
  assert.ok(cleanAfter.summary.includes('Cleaned sandbox:'), `Unexpected clean summary: ${cleanAfter.summary}`);

  const cleanBefore = assertCompactRunnerJson(
    runLabBash(runLabPath, ['--json', 'clean'], { SANDBOX_DIR: tmpSandbox }),
    0,
    2048,
    'run-lab --json clean'
  );
  assert.equal(cleanBefore.status, 'PASS');
  assert.ok(cleanBefore.summary.includes('Sandbox already clean:'), `Unexpected clean2 summary: ${cleanBefore.summary}`);

  const cleanHuman = runLabBash(runLabPath, ['clean'], { SANDBOX_DIR: tmpSandbox });
  assert.equal(cleanHuman.status, 0);
  assert.ok(cleanHuman.stdout.includes('Sandbox already clean:'), 'run-lab clean without --json must stay human');

  const failSandbox = assertCompactRunnerJson(
    runLabBash(runLabPath, ['sandbox', '--scenario', 'nonexistent-scenario-99', '--json'], { SANDBOX_DIR: tmpSandbox }),
    1,
    8192,
    'run-lab sandbox nonexistent --json'
  );
  assert.equal(failSandbox.schema_version, '1.0.0');
  assert.equal(failSandbox.tool, 'qa-11x-lab');
  assert.equal(failSandbox.command, 'sandbox');
  assert.equal(failSandbox.status, 'FAIL');
  assert.equal(failSandbox.ok, false);
  assert.equal(failSandbox.exit_code, 1);
  assert.ok(failSandbox.summary.includes('Scenario not found'), `Unexpected fail summary: ${failSandbox.summary}`);
  assert.ok(typeof failSandbox.log_path === 'string' && fs.existsSync(failSandbox.log_path));
  assert.equal(typeof failSandbox.truncated, 'boolean');
  assert.equal(typeof failSandbox.remaining, 'number');

  for (const args of [['unknown-cmd', '--json'], ['--json', 'unknown-cmd']]) {
    const errDoc = assertCompactRunnerJson(
      runLabBash(runLabPath, args, { SANDBOX_DIR: tmpSandbox }),
      2,
      8192,
      `run-lab ${args.join(' ')}`
    );
    assert.equal(errDoc.tool, 'qa-11x-lab');
    assert.equal(errDoc.command, 'unknown-cmd');
    assert.equal(errDoc.status, 'FAIL');
    assert.equal(errDoc.exit_code, 2);
    assert.ok(errDoc.summary.includes('Unknown command'), `Unexpected err summary: ${errDoc.summary}`);
  }

  const badHelpExtra = assertCompactRunnerJson(
    runLabBash(runLabPath, ['help', 'extra', '--json'], { SANDBOX_DIR: tmpSandbox }),
    2,
    2048,
    'run-lab help extra --json'
  );
  assert.equal(badHelpExtra.status, 'FAIL');
  assert.equal(badHelpExtra.exit_code, 2);

  const badTail = assertCompactRunnerJson(
    runLabBash(runLabPath, ['--tail', 'abc', '--json', 'local'], { SANDBOX_DIR: tmpSandbox }),
    2,
    2048,
    'run-lab --tail abc --json'
  );
  assert.equal(badTail.status, 'FAIL');
  assert.equal(badTail.exit_code, 2);

  const badLogDir = assertCompactRunnerJson(
    runLabBash(runLabPath, ['--json', '--log-dir', path.join(LAB_ROOT, 'forbidden'), 'local'], {
      SANDBOX_DIR: tmpSandbox,
    }),
    2,
    2048,
    'run-lab --log-dir inside repo'
  );
  assert.equal(badLogDir.status, 'FAIL');
  assert.equal(badLogDir.exit_code, 2);

  const badRuleZero = assertCompactRunnerJson(
    runLabBash(runLabPath, ['--json', 'images'], {
      SANDBOX_DIR: tmpSandbox,
      QA_MAX_CONCURRENT_CONTAINERS: '2',
    }),
    2,
    8192,
    'run-lab Rule Zero fail'
  );
  assert.equal(badRuleZero.status, 'FAIL');
  assert.equal(badRuleZero.exit_code, 2);
  assert.ok(badRuleZero.summary.includes('Rule Zero'));
}

function assertRunEcosystemJsonContract(ecoPath, tmpMissingSuite) {
  const helpTxt = runLabBash(ecoPath, ['--help']);
  assert.equal(helpTxt.status, 0, `run-ecosystem.sh --help exited ${helpTxt.status}`);
  assert.ok(helpTxt.stdout.includes('--json'), 'run-ecosystem.sh --help missing --json');
  assert.ok(helpTxt.stdout.includes('9-stage'), 'run-ecosystem.sh --help missing 9-stage');
  assert.ok(helpTxt.stdout.includes('Exit codes:'), 'run-ecosystem.sh --help missing Exit codes');

  for (const args of [['--help', '--json'], ['--json', '--help']]) {
    const doc = assertCompactRunnerJson(runLabBash(ecoPath, args), 0, 2048, `run-ecosystem ${args.join(' ')}`);
    assert.equal(doc.schema_version, '1.0.0');
    assert.equal(doc.tool, 'qa-11x-lab-ecosystem');
    assert.equal(doc.status, 'PASS');
    assert.equal(doc.exit_code, 0);
    assert.equal(doc.stages, 9);
    assert.equal(doc.e2e_only, null);
    assert.equal(doc.with_live_hub, false);
    assert.equal(typeof doc.duration_seconds, 'number');
    assert.equal(doc.max_seconds, 90);
    assert.equal(doc.zero_footprint_verified, false);
  }

  const badFlagHuman = runLabBash(ecoPath, ['--unknown-flag']);
  assert.equal(badFlagHuman.status, 2);
  assert.equal(badFlagHuman.stdout.trim(), '', 'run-ecosystem without --json must keep stdout clean on error');
  assert.ok(badFlagHuman.stderr.includes('Unknown ecosystem flag'));

  const badFlagJson = assertCompactRunnerJson(
    runLabBash(ecoPath, ['--unknown-flag', '--json']),
    2,
    8192,
    'run-ecosystem --unknown-flag --json'
  );
  assert.equal(badFlagJson.tool, 'qa-11x-lab-ecosystem');
  assert.equal(badFlagJson.status, 'FAIL');
  assert.equal(badFlagJson.exit_code, 2);
  assert.equal(badFlagJson.stages, 9);
  assert.equal(badFlagJson.zero_footprint_verified, false);

  const badE2e = assertCompactRunnerJson(
    runLabBash(ecoPath, ['--e2e-only', 'bogus', '--json']),
    2,
    8192,
    'run-ecosystem --e2e-only bogus --json'
  );
  assert.equal(badE2e.status, 'FAIL');
  assert.equal(badE2e.e2e_only, null);

  const badRuleZeroEco = assertCompactRunnerJson(
    runLabBash(ecoPath, ['--json'], { QA_MAX_CONCURRENT_CONTAINERS: '2' }),
    2,
    8192,
    'run-ecosystem Rule Zero fail'
  );
  assert.equal(badRuleZeroEco.status, 'FAIL');
  assert.equal(badRuleZeroEco.exit_code, 2);
  assert.ok(badRuleZeroEco.summary.includes('Rule Zero'));

  const badMax = assertCompactRunnerJson(
    runLabBash(ecoPath, ['--json'], { QA_ECOSYSTEM_MAX_SECONDS: 'notanint' }),
    2,
    8192,
    'run-ecosystem invalid max_seconds'
  );
  assert.equal(badMax.status, 'FAIL');
  assert.equal(badMax.max_seconds, 90);

  const missingRepo = assertCompactRunnerJson(
    runLabBash(ecoPath, ['--json', '--e2e-only', 'e2e-01', '--with-live-hub'], {
      QA11X_SUITE_ROOT: tmpMissingSuite,
    }),
    1,
    8192,
    'run-ecosystem missing sibling repo'
  );
  assert.equal(missingRepo.schema_version, '1.0.0');
  assert.equal(missingRepo.tool, 'qa-11x-lab-ecosystem');
  assert.equal(missingRepo.status, 'FAIL');
  assert.equal(missingRepo.exit_code, 1);
  assert.equal(missingRepo.stages, 9);
  assert.equal(missingRepo.e2e_only, 'e2e-01');
  assert.equal(missingRepo.with_live_hub, true);
  assert.equal(missingRepo.zero_footprint_verified, false);
  assert.ok(missingRepo.summary.includes('Required sibling repository not found'));
}

function checkLabRunnersJsonContract() {
  const runLabPath = path.join(LAB_ROOT, 'harness', 'run-lab.sh');
  const ecoPath = path.join(LAB_ROOT, 'harness', 'ecosystem', 'run-ecosystem.sh');
  const tmpRoot = fs.mkdtempSync(path.join('/tmp', 'qa-11x-m5-runners-'));
  try {
    assertRunLabJsonContract(runLabPath, path.join(tmpRoot, 'sbx'));
    assertRunEcosystemJsonContract(ecoPath, path.join(tmpRoot, 'missing-suite'));
    return 'run-lab.sh=OK(before/after/help/err), run-ecosystem.sh=OK(9-stage/stderr/err)';
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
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
    ['cli:uninstall-and-scorecard', checkUninstallScorecardAndLang],
    ['cli:exclusive-contracts-and-v319', checkExclusiveContractsAndV319],
    ['cli:consumer-mode-catalog-pin', checkConsumerModeCatalogPin],
    ['cli:m42-diagnose-session', checkM42DiagnoseSession],
    ['cli:m44-doctor-fleet-lock', checkM44DoctorFleetLock],
    ['cli:m45-sarif-brownfield-baseline', checkM45SarifBrownfieldBaseline],
    ['cli:m46-ast-incremental-mutation', checkM46AstIncrementalMutation],
    ['cli:mandate5-ai-token-economy', checkMandate5AiTokenEconomy],
    ['cli:lab-runners-json-contract', checkLabRunnersJsonContract],
    ['cli:sandbox-zero-footprint', checkCliSandboxZeroFootprint],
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
  if (rows.some((r) => r.status !== 'PASS')) {
    process.exit(1);
  }
}

main();
