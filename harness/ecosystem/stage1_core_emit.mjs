#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// Stage 1 (Node): Emit real QA-11X core artifacts from sandboxed 23-ecosystem-e2e-golden:
//   - diagnose-session CLI -> .agents/.cache/forensics/case.json (schema_version: "1.0.0", R3)
//   - buildSarifLog() -> .agents/artifacts/qa-11x-audit.sarif (SARIF 2.1.0, R6, partialFingerprints)
//   - qa-11x audit --json verification (clean enterprise consumer, no manifest.json)

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const UPSTREAM_DIR = process.env.QA11X_UPSTREAM_DIR || '/upstream';
const GOLDEN_DIR = process.env.GOLDEN_WORK_DIR || '/run/golden-work';
const BUS_DIR = process.env.BUS_DIR || '/run/bus';

const cliEntry = path.join(UPSTREAM_DIR, 'mcp-server', 'dist', 'index.js');
const sarifModPath = path.join(UPSTREAM_DIR, 'mcp-server', 'dist', 'utils', 'sarifFormatter.js');

assert.ok(fs.existsSync(cliEntry), `Missing upstream CLI build: ${cliEntry}`);
assert.ok(fs.existsSync(sarifModPath), `Missing upstream sarifFormatter: ${sarifModPath}`);
assert.ok(
  !fs.existsSync(path.join(GOLDEN_DIR, 'manifest.json')),
  'REQ-001 (R1): 23-ecosystem-e2e-golden must omit manifest.json'
);

const runCli = (args) =>
  spawnSync(process.execPath, [cliEntry, ...args], {
    cwd: GOLDEN_DIR,
    encoding: 'utf8',
    env: {
      ...process.env,
      HOME: '/tmp',
      QA_BLUEPRINTS_LOCAL_PATH: UPSTREAM_DIR,
      QA11X_WORKSPACE_ROOTS: GOLDEN_DIR,
    },
  });

// 1. Run `qa-11x audit --dir . --mode security --json` over golden consumer workspace (read-only audit sanity)
const auditRes = runCli(['audit', '--dir', GOLDEN_DIR, '--mode', 'security', '--json']);
assert.equal(auditRes.status, 0, `qa-11x audit --json failed: ${auditRes.stdout}\n${auditRes.stderr}`);
const auditJson = JSON.parse(auditRes.stdout);
assert.equal(auditJson.security?.passed, true, 'Golden consumer security audit must pass with 0 HIGH/CRIT');

// 2. Run `qa-11x diagnose-session` emitting R3 envelope into .agents/.cache/forensics/case.json
const diagRes = runCli([
  'diagnose-session',
  '--transcript',
  'fixtures/session-transcript.jsonl',
  '--export-dir',
  '.agents/.cache/forensics',
  '--redact',
  'evidence',
  '--json',
]);
assert.equal(diagRes.status, 0, `diagnose-session failed: ${diagRes.stderr}`);
const diagPayload = JSON.parse(diagRes.stdout);
assert.equal(diagPayload.schema_version, '1.0.0', 'R3: diagnose-session requires schema_version 1.0.0');
assert.ok(diagPayload.report && typeof diagPayload.report === 'object', 'R3: report object required');

const casePath = path.join(GOLDEN_DIR, '.agents', '.cache', 'forensics', 'case.json');
assert.ok(fs.existsSync(casePath), `R3: expected ${casePath}`);
const caseDoc = JSON.parse(fs.readFileSync(casePath, 'utf8'));
assert.equal(caseDoc.schema_version, '1.0.0', 'R3: case.json schema_version must be 1.0.0');
assert.ok(caseDoc.report && typeof caseDoc.report === 'object', 'R3: case.json must contain report');

// 3. Emit canonical SARIF 2.1.0 via upstream buildSarifLog() exercising all 4 R6 severities + VEX + accepted suppression
const { buildSarifLog } = await import(pathToFileURL(sarifModPath).href);
const sarifDoc = buildSarifLog([
  {
    ruleId: 'SEC-01',
    severity: 'CRITICAL',
    message: 'Synthetic critical R6 fixture for cross-repo precedence validation.',
    file: 'src/billing.py',
    line: 10,
    remediation: 'Use parameterized query binding.',
  },
  {
    ruleId: 'SEC-06',
    severity: 'HIGH',
    message: 'Synthetic high R6 fixture verified across all 4 SARIF consumers.',
    file: 'src/billing.py',
    line: 18,
    remediation: 'Apply strict output encoding.',
  },
  {
    ruleId: 'QA-COV-01',
    severity: 'MEDIUM',
    message: 'Synthetic medium R6 fixture with accepted suppression.',
    file: 'src/billing.py',
    line: 22,
    remediation: 'Document risk acceptance.',
  },
  {
    ruleId: 'QA-STYLE-01',
    severity: 'LOW',
    message: 'Synthetic low R6 fixture.',
    file: 'src/billing.py',
    line: 24,
    remediation: 'Refine typing metadata.',
  },
  {
    ruleId: 'CVE-2026-99999',
    severity: 'HIGH',
    message: 'Synthetic OpenVEX not_affected CVE fixture.',
    file: 'sbom.cyclonedx.json',
    line: 1,
    remediation: 'Verified not_affected in .openvex.json.',
  },
]);

// Mark the MEDIUM finding as formally accepted so R6 suppression semantics are tested end-to-end
const results = sarifDoc.runs[0].results;
results[2].suppressions = [
  {
    kind: 'inSource',
    status: 'accepted',
    justification: 'Documented low-impact synthetic waiver for E2E-01.',
  },
];
assert.equal(sarifDoc.version, '2.1.0', 'R6: SARIF version must be 2.1.0');
for (const entry of results) {
  assert.match(
    entry.partialFingerprints?.primaryLocationLineHash ?? '',
    /^[0-9a-f]{64}$/,
    'R6: partialFingerprints.primaryLocationLineHash must be 64-hex SHA-256'
  );
}

const artifactsDir = path.join(GOLDEN_DIR, '.agents', 'artifacts');
fs.mkdirSync(artifactsDir, { recursive: true });
const sarifJson = `${JSON.stringify(sarifDoc, null, 2)}\n`;
fs.writeFileSync(path.join(artifactsDir, 'qa-11x-audit.sarif'), sarifJson, 'utf8');
fs.writeFileSync(path.join(BUS_DIR, 'qa-11x-audit.sarif'), sarifJson, 'utf8');
fs.copyFileSync(casePath, path.join(BUS_DIR, 'forensics-case.json'));

process.stdout.write(
  `✔ [Stage 1 Node] diagnose-session (v${caseDoc.schema_version}) + SARIF 2.1.0 (${results.length} results, partialFingerprints=OK) emitted.\n`
);
