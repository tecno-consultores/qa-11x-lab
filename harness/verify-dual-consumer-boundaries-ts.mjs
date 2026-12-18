#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// H-02 Dual-Consumer boundaries.json TypeScript parity companion for verify-dual-consumer-parity.py.
// Runs compiled mcp-server/dist/index.js certify against the exact fixtures emitted by Python
// inside a sequential Rule Zero QA_NODE_IMAGE container (QA_MAX_CONCURRENT_CONTAINERS=1).

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const UPSTREAM_DIR = path.resolve(process.env.QA11X_UPSTREAM_DIR || '/upstream');
const CLI_ENTRY = path.join(UPSTREAM_DIR, 'mcp-server', 'dist', 'index.js');

function parseFixturesDir(argv) {
  const idx = argv.indexOf('--fixtures-dir');
  if (idx === -1 || idx + 1 >= argv.length || !argv[idx + 1]) {
    throw new Error('Usage: verify-dual-consumer-boundaries-ts.mjs --fixtures-dir <dir>');
  }
  return path.resolve(argv[idx + 1]);
}

function runCertifyCase(fixturesDir, relDir) {
  const caseDir = path.join(fixturesDir, relDir);
  return spawnSync(
    process.execPath,
    [
      CLI_ENTRY,
      'certify',
      '--dir',
      caseDir,
      '--offline',
      '--no-require-lint-evidence',
      '--no-require-unit-evidence',
      '--json',
    ],
    {
      cwd: fixturesDir,
      encoding: 'utf8',
      env: {
        ...process.env,
        HOME: '/tmp',
        QA_BLUEPRINTS_LOCAL_PATH: UPSTREAM_DIR,
        QA11X_WORKSPACE_ROOTS: fixturesDir,
      },
    }
  );
}

function evaluateCase(fixturesDir, item) {
  const proc = runCertifyCase(fixturesDir, item.rel_dir);
  const raw = (proc.stdout || '').trim();
  const parsed = raw.startsWith('{') ? JSON.parse(raw) : {};
  const certify = parsed.certify && typeof parsed.certify === 'object' ? parsed.certify : {};
  const astStatus = String(certify.check_statuses?.ast_topology_clean ?? 'MISSING');
  const gatePassed = certify.gate_passed === true;
  const tsPassed = proc.status === 0 && gatePassed && astStatus === 'PASSED';
  const expectedOk = item.expect_ok === true;
  const matchesExp = expectedOk
    ? tsPassed
    : proc.status !== 0 && certify.gate_passed === false && astStatus === 'FAILED';
  const parityOk = tsPassed === (item.python_passed === true);
  const ok = matchesExp && parityOk;
  const label = `bounds-ts:${item.name}`.padEnd(24);
  process.stdout.write(
    `${ok ? 'PASS' : 'FAIL'}  ${label} rc=${proc.status} ast=${astStatus} parity=${parityOk}\n`
  );
  if (ok) {
    return null;
  }
  return `${label.trim()}: rc=${proc.status} ast=${astStatus} parity=${parityOk} ${raw} ${(proc.stderr || '').trim()}`;
}

function main() {
  const fixturesDir = parseFixturesDir(process.argv.slice(2));
  if (!fs.existsSync(CLI_ENTRY)) {
    throw new Error(`Missing compiled upstream MCP CLI: ${CLI_ENTRY}`);
  }
  const outcomesPath = path.join(fixturesDir, 'python-outcomes.json');
  if (!fs.existsSync(outcomesPath)) {
    throw new Error(`Missing Python boundary outcomes manifest: ${outcomesPath}`);
  }

  try {
    const manifest = JSON.parse(fs.readFileSync(outcomesPath, 'utf8'));
    const cases = Array.isArray(manifest.cases) ? manifest.cases : [];
    if (cases.length !== 3) {
      throw new Error(`Expected 3 H-02 boundary cases, got ${cases.length}`);
    }
    const failures = [];
    for (const item of cases) {
      const err = evaluateCase(fixturesDir, item);
      if (err) {
        failures.push(err);
      }
    }
    if (failures.length > 0) {
      process.stderr.write(`${failures.join('\n')}\n`);
      process.exitCode = 1;
      return;
    }
    process.stdout.write(
      `\nPASS  dual-consumer-ts-boundaries  checks=${cases.length}/${cases.length} (Python<->TS parity 100%)\n`
    );
  } finally {
    fs.rmSync(fixturesDir, { recursive: true, force: true });
  }
}

main();
