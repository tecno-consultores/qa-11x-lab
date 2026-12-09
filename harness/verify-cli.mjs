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
    assert.ok(
      hasFileNamed(fakeHome, 'qa-11x-spec-driven/SKILL.md'),
      'install-skill must install v3.18 skill #13 qa-11x-spec-driven/SKILL.md inside HOME'
    );
    assert.ok(
      hasFileNamed(fakeHome, 'qa-11x-spec-driven/references/spec-template-and-matrix.md'),
      'install-skill must install qa-11x-spec-driven/references/spec-template-and-matrix.md'
    );
    return 'installSkillDry=OK, antigravity=INSTALLED(13skills+spec-driven)';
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
    // CLI #13 uninstall --scope project (dry-run then apply on opsDir after init-agents)
    const unProjDry = runCli(['uninstall', '--scope', 'project', '--dir', opsDir, '--dry-run', '--json']);
    assert.equal(unProjDry.status, 0, `uninstall project dry-run exited ${unProjDry.status}: ${unProjDry.stderr}`);
    const unProjDryJson = parseJsonStdout(unProjDry, 'uninstall project dry-run');
    assert.equal(unProjDryJson.dry_run, true, 'uninstall dry_run must be true');
    assert.ok(unProjDryJson.removed_count >= 1, 'uninstall project dry-run must plan >= 1 removal');

    const unProjApply = runCli(['uninstall', '--scope', 'project', '--dir', opsDir, '--json']);
    assert.equal(unProjApply.status, 0, `uninstall project apply exited ${unProjApply.status}: ${unProjApply.stderr}`);
    const unProjApplyJson = parseJsonStdout(unProjApply, 'uninstall project apply');
    assert.ok(unProjApplyJson.removed_count >= 1, 'uninstall project apply must remove >= 1 block');

    // CLI #13 uninstall --scope global after install-skill in isolated fakeHome
    const instRes = runCli(
      ['install-skill', '--target', 'antigravity', '--lang', 'en'],
      { cwd: sandboxDir, env: { HOME: fakeHome } }
    );
    assert.equal(instRes.status, 0, `install-skill --lang en failed: ${instRes.stderr}`);
    assert.ok(hasFileNamed(fakeHome, 'qa-11x-architect/SKILL.md'), 'Expected SKILL.md installed before uninstall');
    assert.ok(
      hasFileNamed(fakeHome, 'qa-11x-spec-driven/SKILL.md'),
      'Expected qa-11x-spec-driven/SKILL.md installed before uninstall'
    );

    const unGlobal = runCli(
      ['uninstall', '--scope', 'global', '--json'],
      { cwd: sandboxDir, env: { HOME: fakeHome } }
    );
    assert.equal(unGlobal.status, 0, `uninstall global exited ${unGlobal.status}: ${unGlobal.stderr}`);
    const unGlobalJson = parseJsonStdout(unGlobal, 'uninstall global');
    assert.ok(unGlobalJson.removed_count >= 1, 'uninstall global must remove installed skills');
    assert.equal(
      hasFileNamed(fakeHome, 'qa-11x-architect/SKILL.md'),
      false,
      'uninstall global must remove qa-11x-architect/SKILL.md'
    );
    assert.equal(
      hasFileNamed(fakeHome, 'qa-11x-spec-driven/SKILL.md'),
      false,
      'uninstall global must remove qa-11x-spec-driven/SKILL.md'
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

    return 'uninstall(project+global)=OK, scorecard(--share/--badge)=OK, langEn=OK';
  } finally {
    fs.rmSync(fakeHome, { recursive: true, force: true });
  }
}

function checkPolyglotAuditAndCertify() {
  const secTrapDir = path.join(sandboxDir, '12-polyglot-security-parity-and-debt', 'polyglot-sec-traps');
  const djangoDir = path.join(sandboxDir, '12-polyglot-security-parity-and-debt', 'django-drf-parity');
  const rustCleanDir = path.join(sandboxDir, '13-compliant-polyglot-stacks', 'rust-service');
  const goCleanDir = path.join(sandboxDir, '13-compliant-polyglot-stacks', 'go-service');

  const trapAudit = runCli(['audit', '--dir', secTrapDir, '--mode', 'security', '--json']);
  const trapJson = parseJsonStdout(trapAudit, 'audit(12/polyglot-sec-traps)');
  assert.equal(trapJson.security?.passed, false, 'polyglot-sec-traps must fail security audit');
  const trapRules = new Set((trapJson.security?.findings ?? []).map((f) => f.rule_id));
  for (const r of ['SEC-03', 'SEC-04', 'QA-DOCKER-LOCK-01', 'QA-IGNORE-EXPIRED']) {
    assert.ok(trapRules.has(r), `CLI audit(12/polyglot-sec-traps) missing '${r}'`);
  }

  const rustAudit = runCli(['audit', '--dir', rustCleanDir, '--mode', 'security', '--json']);
  assert.equal(rustAudit.status, 0, `audit(13/rust-service) exited ${rustAudit.status}: ${rustAudit.stdout}`);
  const rustJson = parseJsonStdout(rustAudit, 'audit(13/rust-service)');
  assert.equal(rustJson.security?.passed, true, 'compliant rust-service must pass security audit');

  const goCert = runCli(['certify', '--dir', goCleanDir, '--offline', '--json']);
  assert.equal(goCert.status, 0, `certify(13/go-service) exited ${goCert.status}: ${goCert.stdout}`);
  const goCertJson = parseJsonStdout(goCert, 'certify(13/go-service)');
  assert.equal(goCertJson.certify?.gate_passed, true, 'compliant go-service must pass certify');

  const djangoCert = runCli(['certify', '--dir', djangoDir, '--offline', '--json']);
  assert.notEqual(djangoCert.status, 0, 'django-drf-parity without migration must fail certify');
  const djangoCertJson = parseJsonStdout(djangoCert, 'certify(12/django-drf-parity)');
  assert.equal(djangoCertJson.certify?.gate_passed, false, 'django-drf-parity must return gate_passed=false');

  return `polyglotTrap=${trapRules.size}rules, rustClean=PASS, goCert=PASS, djangoOrm=BLOCKED`;
}

function checkV316WebAiAndGitignore() {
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
  const gitignoreTrapDir = path.join(
    sandboxDir,
    '15-v316-ai-traces-security-and-parity',
    'gitignore-test-trap'
  );
  const flaskCleanDir = path.join(sandboxDir, '16-compliant-v316-web-and-ai', 'flask-ai-service');
  const nuxtCleanDir = path.join(sandboxDir, '16-compliant-v316-web-and-ai', 'nuxt-nitro-app');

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

  const secFlask = runCli(['audit', '--dir', flaskAiTrapDir, '--mode', 'security', '--json']);
  const secFlaskJson = parseJsonStdout(secFlask, 'audit(15/flask-ai)');
  assert.equal(secFlaskJson.security?.passed, false, '15/flask-ai must fail security audit');
  const flaskRules = new Set((secFlaskJson.security?.findings ?? []).map((f) => f.rule_id));
  for (const r of ['SEC-03', 'SEC-07']) {
    assert.ok(flaskRules.has(r), `CLI audit(15/flask-ai) missing '${r}'`);
  }

  const giCert = runCli(['certify', '--dir', gitignoreTrapDir, '--offline', '--json']);
  assert.notEqual(giCert.status, 0, '15/gitignore-test-trap must fail certify with non-zero exit');
  const giCertJson = parseJsonStdout(giCert, 'certify(15/gitignore-test-trap)');
  assert.equal(giCertJson.certify?.gate_passed, false, '15/gitignore-test-trap gate_passed must be false');
  assert.equal(
    giCertJson.certify?.check_statuses?.zero_ignored_tests,
    'FAILED',
    `Expected zero_ignored_tests=FAILED, got ${giCertJson.certify?.check_statuses?.zero_ignored_tests}`
  );

  const flaskCleanCert = runCli(['certify', '--dir', flaskCleanDir, '--offline', '--json']);
  assert.equal(
    flaskCleanCert.status,
    0,
    `certify(16/flask-ai-service) exited ${flaskCleanCert.status}: ${flaskCleanCert.stdout}`
  );
  const flaskCleanJson = parseJsonStdout(flaskCleanCert, 'certify(16/flask-ai-service)');
  assert.equal(flaskCleanJson.certify?.gate_passed, true, '16/flask-ai-service must pass certify');

  const nuxtCleanCert = runCli(['certify', '--dir', nuxtCleanDir, '--offline', '--json']);
  assert.equal(
    nuxtCleanCert.status,
    0,
    `certify(16/nuxt-nitro-app) exited ${nuxtCleanCert.status}: ${nuxtCleanCert.stdout}`
  );
  const nuxtCleanJson = parseJsonStdout(nuxtCleanCert, 'certify(16/nuxt-nitro-app)');
  assert.equal(nuxtCleanJson.certify?.gate_passed, true, '16/nuxt-nitro-app must pass certify');

  return 'qs(flask+ai,nuxtVibe)=OK, sec(SEC-03/07)=BLOCKED, gitignoreTrap=BLOCKED, clean(flask,nuxt)=PASS';
}

function checkV317FastifyVitest4AndHelp() {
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

  const s17 = path.join(sandboxDir, '17-v317-fastify-vitest4-and-db-types');
  const s18 = path.join(sandboxDir, '18-compliant-v317-fastify-and-vitest4');
  const fastifyTrapDir = path.join(s17, 'fastify-parity-and-vibe');
  const vitest4TrapDir = path.join(s17, 'vitest4-coverage-trap');
  const pwDriftDir = path.join(s17, 'playwright-pin-drift');
  const fastifyCleanDir = path.join(s18, 'fastify-vitest4-service');
  const vueCleanDir = path.join(s18, 'vue3-vitest4-playwright165');

  const pyrTrap = runCli(['audit', '--dir', vitest4TrapDir, '--mode', 'pyramid', '--json']);
  const pyrTrapJson = parseJsonStdout(pyrTrap, 'audit(17/vitest4-coverage-trap)');
  const l3 = (pyrTrapJson.pyramid?.layers_audit ?? []).find((l) => l.layer_number === 3);
  assert.equal(l3?.status, 'PARTIAL', `17/vitest4-coverage-trap L3 expected PARTIAL, got ${l3?.status}`);
  const l3Missing = (l3?.missing_requirements ?? []).join('\n');
  assert.ok(
    l3Missing.includes('coverage.include') && l3Missing.includes('coverage.all'),
    `17/vitest4-coverage-trap L3 missing Vitest 4 hints: ${l3Missing}`
  );

  const pwSec = runCli(['audit', '--dir', pwDriftDir, '--mode', 'security', '--json']);
  const pwSecJson = parseJsonStdout(pwSec, 'audit(17/playwright-pin-drift)');
  assert.equal(pwSecJson.security?.passed, false, '17/playwright-pin-drift must fail security audit');
  assert.ok(
    (pwSecJson.security?.findings ?? []).some((f) => f.rule_id === 'QA-PLAYWRIGHT-PIN-01'),
    '17/playwright-pin-drift must report QA-PLAYWRIGHT-PIN-01'
  );

  const fastifyCertFail = runCli(['certify', '--dir', fastifyTrapDir, '--offline', '--json']);
  assert.notEqual(fastifyCertFail.status, 0, '17/fastify-parity-and-vibe must fail certify');
  const fastifyCertFailJson = parseJsonStdout(fastifyCertFail, 'certify(17/fastify-parity-and-vibe)');
  assert.equal(
    fastifyCertFailJson.certify?.check_statuses?.zero_orphan_api_endpoints,
    'FAILED',
    '17/fastify-parity-and-vibe must fail zero_orphan_api_endpoints'
  );

  const fastifyCleanCert = runCli(['certify', '--dir', fastifyCleanDir, '--offline', '--json']);
  assert.equal(
    fastifyCleanCert.status,
    0,
    `certify(18/fastify-vitest4-service) exited ${fastifyCleanCert.status}: ${fastifyCleanCert.stdout}`
  );
  assert.equal(
    parseJsonStdout(fastifyCleanCert, 'certify(18/fastify-vitest4-service)').certify?.gate_passed,
    true,
    '18/fastify-vitest4-service must pass certify'
  );

  const vueCleanCert = runCli(['certify', '--dir', vueCleanDir, '--offline', '--json']);
  assert.equal(
    vueCleanCert.status,
    0,
    `certify(18/vue3-vitest4-playwright165) exited ${vueCleanCert.status}: ${vueCleanCert.stdout}`
  );
  assert.equal(
    parseJsonStdout(vueCleanCert, 'certify(18/vue3-vitest4-playwright165)').certify?.gate_passed,
    true,
    '18/vue3-vitest4-playwright165 must pass certify'
  );

  return 'helpExamples=EN+ES, vitest4L3=PARTIAL, pwDrift=BLOCKED, fastifyTrap=BLOCKED, clean(fastify,vue3)=PASS';
}

function checkV318SddAndLivingRoadmap() {
  const s19 = path.join(sandboxDir, '19-v318-sdd-conformance-and-living-roadmap');
  const s20 = path.join(sandboxDir, '20-compliant-v318-sdd-and-living-roadmap');
  const draftTrapDir = path.join(s19, 'sdd-draft-backfill-trap');
  const driftTrapDir = path.join(s19, 'sdd-approved-drift-trap');
  const livingTrapDir = path.join(s19, 'living-roadmap-ungraduated-trap');
  const cumWarnDir = path.join(s19, 'cumulative-roadmap-warnings-trap');
  const approvedCleanDir = path.join(s20, 'sdd-approved-service');
  const legacyCleanDir = path.join(s20, 'legacy-roadmap-and-custom-specs');

  const pyrDraft = runCli(['audit', '--dir', draftTrapDir, '--mode', 'pyramid', '--json']);
  const pyrDraftJson = parseJsonStdout(pyrDraft, 'audit(19/sdd-draft-backfill-trap)');
  const specCov = pyrDraftJson.pyramid?.spec_coverage;
  assert.equal(specCov?.draft_specs_count, 1, `Expected draft_specs_count=1, got ${JSON.stringify(specCov)}`);
  assert.equal(specCov?.backfill_draft_count, 1, `Expected backfill_draft_count=1, got ${JSON.stringify(specCov)}`);
  assert.ok(
    (specCov?.unspecced_modules ?? []).includes('src/billing'),
    `Expected src/billing in unspecced_modules, got ${JSON.stringify(specCov)}`
  );

  const driftCert = runCli(['certify', '--dir', driftTrapDir, '--offline', '--json']);
  assert.notEqual(driftCert.status, 0, '19/sdd-approved-drift-trap must fail certify');
  const driftJson = parseJsonStdout(driftCert, 'certify(19/sdd-approved-drift-trap)');
  assert.equal(driftJson.certify?.gate_passed, false, '19/sdd-approved-drift-trap gate_passed must be false');
  assert.equal(driftJson.certify?.check_statuses?.documentation_synced, 'FAILED');

  const livingCert = runCli(['certify', '--dir', livingTrapDir, '--offline', '--json']);
  assert.notEqual(livingCert.status, 0, '19/living-roadmap-ungraduated-trap must fail certify');
  const livingJson = parseJsonStdout(livingCert, 'certify(19/living-roadmap-ungraduated-trap)');
  assert.ok(
    (livingJson.certify?.blockers ?? []).some((b) => String(b).includes('[ROADMAP-GRADUATE-01]')),
    `Expected [ROADMAP-GRADUATE-01] blocker, got ${JSON.stringify(livingJson.certify?.blockers)}`
  );

  const cumCert = runCli(['certify', '--dir', cumWarnDir, '--offline', '--json']);
  assert.equal(cumCert.status, 0, `19/cumulative-roadmap-warnings-trap must exit 0: ${cumCert.stdout}`);
  const cumJson = parseJsonStdout(cumCert, 'certify(19/cumulative-roadmap-warnings-trap)');
  assert.equal(cumJson.certify?.gate_passed, true, 'cumulative roadmap must pass certify');
  assert.ok(
    (cumJson.certify?.warnings ?? []).some((w) => String(w).includes('[ROADMAP-GRADUATE-01]')),
    `Expected [ROADMAP-GRADUATE-01] warning, got ${JSON.stringify(cumJson.certify?.warnings)}`
  );

  const approvedCert = runCli(['certify', '--dir', approvedCleanDir, '--offline', '--json']);
  assert.equal(approvedCert.status, 0, `20/sdd-approved-service failed certify: ${approvedCert.stdout}`);
  const approvedJson = parseJsonStdout(approvedCert, 'certify(20/sdd-approved-service)');
  assert.equal(approvedJson.certify?.gate_passed, true, '20/sdd-approved-service must pass');
  assert.equal((approvedJson.certify?.warnings ?? []).length, 0, '20/sdd-approved-service must emit 0 warnings');

  const legacyCert = runCli(['certify', '--dir', legacyCleanDir, '--offline', '--json']);
  assert.equal(legacyCert.status, 0, `20/legacy-roadmap-and-custom-specs failed certify: ${legacyCert.stdout}`);
  const legacyJson = parseJsonStdout(legacyCert, 'certify(20/legacy-roadmap-and-custom-specs)');
  assert.equal(legacyJson.certify?.gate_passed, true, '20/legacy-roadmap-and-custom-specs must pass');
  assert.equal((legacyJson.certify?.warnings ?? []).length, 0, '20/legacy-roadmap-and-custom-specs must emit 0 warnings');

  return 'specCoverage=OK, drift=BLOCKED, living=BLOCKED, cumulative=WARN+PASS, clean(approved,legacy)=PASS';
}

function checkV319MultiStackSecurity() {
  const s21 = path.join(sandboxDir, '21-v319-unicode-ci-rls-rsc-and-mobile');
  const s22 = path.join(sandboxDir, '22-compliant-v319-asvs5-polyglot-and-mobile');
  const unicodeCiDir = path.join(s21, 'unicode-mcp-and-ci-trap');
  const pgRscVibeDir = path.join(s21, 'pg17-rsc-ssr-and-vibe-trap');
  const polyMobDir = path.join(s21, 'polyglot-actuator-go-and-mobile-trap');

  const secUniCi = runCli(['audit', '--dir', unicodeCiDir, '--mode', 'security', '--fail-on', 'none', '--json']);
  const secUniCiJson = parseJsonStdout(secUniCi, 'audit(21/unicode-mcp-and-ci-trap)');
  const uniRuleIds = new Set((secUniCiJson.security?.findings ?? []).map((f) => f.rule_id));
  for (const r of ['SEC-17', 'SEC-CI-INJECT-01', 'SEC-CI-PR-TARGET-01', 'SEC-CI-ARTIPACKED-01']) {
    assert.ok(uniRuleIds.has(r), `21/unicode-mcp-and-ci-trap missing ${r}; got [${[...uniRuleIds].join(',')}]`);
  }

  const certEnt = runCli(['certify', '--dir', unicodeCiDir, '--offline', '--json']);
  assert.notEqual(certEnt.status, 0, '21/unicode-mcp-and-ci-trap must fail certify under enterprise tier');
  const certEntJson = parseJsonStdout(certEnt, 'certify(21/unicode-mcp-and-ci-trap)');
  assert.ok(
    (certEntJson.certify?.blockers ?? []).some((b) => String(b).includes('SEC-CI-ARTIPACKED-01')),
    `Expected enterprise SEC-CI-ARTIPACKED-01 blocker, got ${JSON.stringify(certEntJson.certify?.blockers)}`
  );

  const vibeRes = runCli(['audit', '--dir', pgRscVibeDir, '--mode', 'vibe', '--fail-on', 'none', '--json']);
  const vibeJson = parseJsonStdout(vibeRes, 'audit(21/pg17-rsc-ssr-and-vibe-trap)');
  const vibeRuleIds = new Set((vibeJson.vibe?.findings ?? []).map((f) => f.ruleId));
  for (const r of ['VIBE-RLS-002', 'VIBE-TYPE-003', 'VIBE-SEC-001', 'VIBE-QA-005']) {
    assert.ok(vibeRuleIds.has(r), `21/pg17-rsc-ssr-and-vibe-trap missing ${r}; got [${[...vibeRuleIds].join(',')}]`);
  }

  const polyRes = runCli(['audit', '--dir', polyMobDir, '--mode', 'security', '--fail-on', 'none', '--json']);
  const polyJson = parseJsonStdout(polyRes, 'audit(21/polyglot-actuator-go-and-mobile-trap)');
  const polyRuleIds = new Set((polyJson.security?.findings ?? []).map((f) => f.rule_id));
  assert.ok(polyRuleIds.has('SEC-07'), '21/polyglot-actuator-go-and-mobile-trap missing SEC-07');
  assert.ok(polyRuleIds.has('SEC-MOB-01'), '21/polyglot-actuator-go-and-mobile-trap missing SEC-MOB-01');

  const docUp = runCli(['doctor', '--dir', upstreamDir, '--offline', '--json'], {
    env: { QA11X_WORKSPACE_ROOTS: `${sandboxDir}${path.delimiter}${upstreamDir}` },
  });
  const docUpJson = parseJsonStdout(docUp, 'doctor(upstream)');
  assert.equal(
    docUpJson.mcp_tools_catalog?.status,
    'VERIFIED',
    `Expected upstream mcp_tools_catalog.status=VERIFIED, got ${JSON.stringify(docUpJson.mcp_tools_catalog)}`
  );
  assert.equal(docUpJson.mcp_tools_catalog?.tool_count, 20);

  for (const cleanSlug of ['asvs5-web-pg17-and-ci-service', 'asvs5-java-and-mobile-service', 'asvs5-go-service']) {
    const cleanDir = path.join(s22, cleanSlug);
    const certClean = runCli(['certify', '--dir', cleanDir, '--offline', '--json']);
    assert.equal(certClean.status, 0, `22/${cleanSlug} failed certify: ${certClean.stdout}`);
    const certCleanJson = parseJsonStdout(certClean, `certify(22/${cleanSlug})`);
    assert.equal(certCleanJson.certify?.gate_passed, true, `22/${cleanSlug} must pass certify`);
  }

  return 'sec17+ci=OK, enterpriseArtipacked=BLOCKED, vibeV319=OK, polyglotSec07+Mob01=OK, catalogPin=VERIFIED, clean22(3/3)=PASS';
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
    ['cli:uninstall-and-scorecard', checkUninstallScorecardAndLang],
    ['cli:polyglot-audit-and-certify', checkPolyglotAuditAndCertify],
    ['cli:v316-web-ai-and-gitignore', checkV316WebAiAndGitignore],
    ['cli:v317-fastify-vitest4-and-help', checkV317FastifyVitest4AndHelp],
    ['cli:v318-sdd-and-living-roadmap', checkV318SddAndLivingRoadmap],
    ['cli:v319-multi-stack-security', checkV319MultiStackSecurity],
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
