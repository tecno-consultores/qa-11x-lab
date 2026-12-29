// SPDX-License-Identifier: MIT
// Copyright (C) 2026 QA Testing Blueprints Contributors
// Manifest schema checks and qa-11x-lab Rule Zero / Enterprise governance preflight assertions.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { readJsonFile } from './clientAndHelpers.mjs';

export const VALID_EXPECTED_KINDS = new Set([
  'ecosystem',
  'ecosystem-e2e-golden',
  'ai-evals',
  'vibe-rescue',
  'compliant-reference',
  'security-and-tms',
  'ci-docker-boundaries-sarif',
  'polyglot-security-and-parity',
  'compliant-polyglot-reference',
  'non-http-tools',
  'v329-security-supplychain',
  'v329-l14-evolution',
  'v329-frontend-i18n-dst',
]);

export function validateExpectedManifest(expected, expectedPath) {
  assert.ok(
    expected && typeof expected === 'object' && !Array.isArray(expected),
    `Invalid manifest object: ${expectedPath}`
  );
  assert.ok(
    VALID_EXPECTED_KINDS.has(expected.kind),
    `Unknown expected.kind '${String(expected.kind)}' in ${expectedPath} (allowed: ${[...VALID_EXPECTED_KINDS].join(', ')})`
  );
  if (expected.subprojects !== undefined) {
    assert.ok(
      expected.subprojects && typeof expected.subprojects === 'object' && !Array.isArray(expected.subprojects),
      `Invalid subprojects map in ${expectedPath}`
    );
    for (const [slug, spec] of Object.entries(expected.subprojects)) {
      assert.ok(
        spec && typeof spec === 'object' && !Array.isArray(spec),
        `Invalid subproject '${slug}' in ${expectedPath}`
      );
      assert.equal(
        'certify' in spec,
        false,
        `[${slug}] Misnamed key 'certify' in ${expectedPath}; use 'certify_expectations'`
      );
      if (expected.kind === 'compliant-polyglot-reference') {
        assert.equal(
          'expected_passed_checks' in spec,
          false,
          `[${slug}] Misplaced 'expected_passed_checks' in compliant-polyglot-reference (${expectedPath}); use 'required_passed_checks'`
        );
      }
      if (spec.certify_expectations && typeof spec.certify_expectations === 'object') {
        assert.equal(
          'required_passed_checks' in spec.certify_expectations,
          false,
          `[${slug}] Misplaced 'required_passed_checks' inside certify_expectations (${expectedPath}); use 'expected_passed_checks'`
        );
      }
    }
  }
}

export function assertPinnedImageDefaults(content, label) {
  const digestRe = /@sha256:[0-9a-f]{64}\b/;
  for (const varName of ['QA_NODE_IMAGE', 'QA_PYTHON_IMAGE', 'QA_GRAPHIFY_IMAGE']) {
    const lineRe = new RegExp(`^${varName}\\s*(?:\\?=|=).*$`, 'm');
    const match = content.match(lineRe);
    assert.ok(match, `REQ-002: Missing ${varName} default in ${label}`);
    assert.ok(
      digestRe.test(match[0]),
      `REQ-002: ${varName} in ${label} must be pinned by @sha256:<64-hex> digest (got '${match[0]}')`
    );
  }
}

export function assertExecutableShebangScripts(labRoot, relDir) {
  const absDir = path.join(labRoot, relDir);
  if (!fs.existsSync(absDir)) return;
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    if (!entry.isFile() || entry.isSymbolicLink()) continue;
    const full = path.join(absDir, entry.name);
    const firstBytes = fs.readFileSync(full, 'utf8').slice(0, 2);
    if (firstBytes !== '#!') continue;
    const mode = fs.statSync(full).mode;
    assert.ok(
      (mode & 0o111) !== 0,
      `REQ-002 (QA-GIT-MODE-01): Shebang script '${relDir}/${entry.name}' must be executable (+x / 100755)`
    );
  }
}

export function assertValidLabCalmArchitecture(labRoot) {
  const calmPath = path.join(labRoot, 'architecture', 'qa-11x-lab.calm.json');
  assert.ok(fs.existsSync(calmPath), `REQ-004: Missing FINOS CALM model at ${calmPath}`);
  const calm = readJsonFile(calmPath);
  assert.ok(Array.isArray(calm.nodes) && calm.nodes.length >= 3, 'REQ-004: CALM model requires >= 3 nodes');
  assert.ok(
    Array.isArray(calm.relationships) && calm.relationships.length >= 2,
    'REQ-004: CALM model requires >= 2 relationships'
  );
  const nodeIds = new Set(calm.nodes.map((n) => n['unique-id']).filter(Boolean));
  assert.equal(nodeIds.size, calm.nodes.length, 'REQ-004: CALM node unique-ids must be unique and non-empty');
  const connected = new Set();
  for (const rel of calm.relationships) {
    const conn = rel?.['relationship-type']?.connects;
    const src = conn?.source?.node;
    const dst = conn?.destination?.node;
    assert.ok(nodeIds.has(src), `REQ-004: Dangling CALM source node '${src}'`);
    assert.ok(nodeIds.has(dst), `REQ-004: Dangling CALM destination node '${dst}'`);
    connected.add(src);
    connected.add(dst);
  }
  for (const id of nodeIds) {
    assert.ok(connected.has(id), `REQ-004: Disconnected CALM node '${id}'`);
  }
  const controls = calm.controls && typeof calm.controls === 'object' ? Object.entries(calm.controls) : [];
  assert.ok(controls.length >= 1, 'REQ-004: CALM model requires >= 1 active control');
  for (const [cid, ctrl] of controls) {
    assert.notEqual(ctrl?.enabled, false, `REQ-004: CALM control '${cid}' must not be disabled`);
    assert.ok(
      Array.isArray(ctrl?.requirements) && ctrl.requirements.length > 0,
      `REQ-004: CALM control '${cid}' requires requirements[]`
    );
  }
}

export function assertBilingualGovernanceDocs(labRoot) {
  const pairs = [
    ['README.md', 'README.es.md'],
    ['CHANGELOG.md', 'CHANGELOG.es.md'],
    ['TESTING.md', 'TESTING.es.md'],
    ['SECURITY.md', 'SECURITY.es.md'],
    ['ROADMAP.md', 'ROADMAP.es.md'],
  ];
  const hostPathRe = /(?:\/home\/[A-Za-z0-9._-]+\/|\/Users\/[A-Za-z0-9._-]+\/)/;
  for (const [enFile, esFile] of pairs) {
    for (const rel of [enFile, esFile]) {
      const full = path.join(labRoot, rel);
      assert.ok(fs.existsSync(full), `REQ-005: Missing bilingual governance doc '${rel}'`);
      const body = fs.readFileSync(full, 'utf8');
      assert.equal(
        body.includes('github.com/sinfallas/qa-11x-'),
        false,
        `REQ-005: Legacy sinfallas/qa-11x-* repository URL found in '${rel}'`
      );
      assert.equal(
        hostPathRe.test(body),
        false,
        `REQ-005: Hardcoded host user-home path leaked in '${rel}'`
      );
    }
  }
  for (const readmeRel of ['README.md', 'README.es.md']) {
    const body = fs.readFileSync(path.join(labRoot, readmeRel), 'utf8');
    assert.ok(
      body.includes('tecno-consultores/qa-11x-ecosystem'),
      `REQ-005: '${readmeRel}' must include the unified 10-repo tecno-consultores/* Ecosystem block`
    );
  }
}

export function runGovernancePreflight(labRoot) {
  const agentsPath = path.join(labRoot, 'AGENTS.md');
  assert.ok(fs.existsSync(agentsPath), `Missing AGENTS.md at ${agentsPath}`);
  const agentsBytes = Buffer.byteLength(fs.readFileSync(agentsPath));
  assert.ok(agentsBytes <= 8192, `REQ-004: AGENTS.md exceeds 8192 B cognitive budget (${agentsBytes} B)`);

  // REQ-001: Zero docker.sock mounts or socket helpers inside harness/run-lab.sh & verify-docker-images.mjs
  const runLabTxt = fs.readFileSync(path.join(labRoot, 'harness', 'run-lab.sh'), 'utf8');
  assert.equal(
    runLabTxt.includes('run_docker_node_with_sock'),
    false,
    'REQ-001: run_docker_node_with_sock must be completely removed from harness/run-lab.sh'
  );
  assert.equal(
    runLabTxt.includes('/var/run/docker.sock'),
    false,
    'REQ-001: /var/run/docker.sock must not appear in harness/run-lab.sh'
  );
  const verifyImagesTxt = fs.readFileSync(path.join(labRoot, 'harness', 'verify-docker-images.mjs'), 'utf8');
  assert.equal(
    verifyImagesTxt.includes("spawnSync('docker'"),
    false,
    'REQ-001: harness/verify-docker-images.mjs must remain socketless (zero docker CLI calls inside Node)'
  );

  // REQ-002 / v0.3.0 REQ-005: Immutable @sha256: pinned defaults and QA-GIT-MODE-01 executable scripts
  assertPinnedImageDefaults(runLabTxt, 'harness/run-lab.sh');
  assertPinnedImageDefaults(fs.readFileSync(path.join(labRoot, 'Makefile'), 'utf8'), 'Makefile');
  assertExecutableShebangScripts(labRoot, 'harness');
  assertExecutableShebangScripts(labRoot, path.join('harness', 'ecosystem'));
  assertExecutableShebangScripts(labRoot, path.join('harness', 'local-mcp'));
  assertExecutableShebangScripts(labRoot, path.join('benchmarks', 'agentic'));
  const ecoScriptTxt = fs.readFileSync(path.join(labRoot, 'harness', 'ecosystem', 'run-ecosystem.sh'), 'utf8');
  assert.equal(
    ecoScriptTxt.includes('/var/run/docker.sock'),
    false,
    'v0.3.0 REQ-005: /var/run/docker.sock must not appear in harness/ecosystem/run-ecosystem.sh'
  );

  // REQ-004: Enterprise .qa-11x.json v3 and valid FINOS CALM architecture
  const cfg = readJsonFile(path.join(labRoot, '.qa-11x.json'));
  assert.equal(cfg.schemaVersion, 3, `REQ-004: .qa-11x.json must declare schemaVersion=3 (got ${cfg.schemaVersion})`);
  assert.equal(cfg.tier, 'enterprise', `REQ-004: .qa-11x.json must declare tier='enterprise' (got ${cfg.tier})`);
  assert.equal(cfg.tierConfirmedByUser, true, 'REQ-004: .qa-11x.json must set tierConfirmedByUser=true');
  assert.equal(cfg.ruleZeroEphemeralDocker, true, 'REQ-004: .qa-11x.json must set ruleZeroEphemeralDocker=true');
  assert.equal(cfg.roadmapPolicy, 'living', `REQ-004: .qa-11x.json must set roadmapPolicy='living' (got ${cfg.roadmapPolicy})`);
  const allowedGovStates = new Set(['enabled', 'declined', 'legacy_preserved']);
  assert.ok(cfg.governanceDocs && typeof cfg.governanceDocs === 'object', 'REQ-004: missing governanceDocs map');
  for (const [docKey, docVal] of Object.entries(cfg.governanceDocs)) {
    assert.ok(
      allowedGovStates.has(docVal),
      `REQ-004: governanceDocs['${docKey}'] has invalid enum value '${docVal}'`
    );
  }
  assert.equal(cfg.governanceDocs['ROADMAP.md'], 'enabled', "REQ-004: governanceDocs['ROADMAP.md'] must be 'enabled'");
  assert.equal(
    cfg.governanceDocs['architecture/calm.json'],
    'enabled',
    "REQ-004: governanceDocs['architecture/calm.json'] must be 'enabled'"
  );
  assert.ok(Array.isArray(cfg.stacks) && cfg.stacks.length > 0, '.qa-11x.json stacks must be a non-empty array');
  assert.equal(
    cfg.stacks.includes('php') || cfg.stacks.includes('mobile-appium'),
    false,
    `.qa-11x.json contains stale stacks: ${JSON.stringify(cfg.stacks)}`
  );
  assertValidLabCalmArchitecture(labRoot);

  // REQ-005: EN canonical + 1:1 ES mirrors and unified 10-repo tecno-consultores/* block
  assertBilingualGovernanceDocs(labRoot);

  // REQ-006: Zero untracked/ignored drift inside immutable scenarios/01..22
  if (fs.existsSync(path.join(labRoot, '.git'))) {
    const ignored = execFileSync(
      'git',
      ['-c', 'safe.directory=*', '-C', labRoot, 'ls-files', '--others', '--ignored', '--exclude-standard', 'scenarios/'],
      { encoding: 'utf8' }
    ).trim();
    assert.equal(ignored.length, 0, `REQ-006: Ignored untracked files detected under scenarios/:\n${ignored}`);
  }
}
