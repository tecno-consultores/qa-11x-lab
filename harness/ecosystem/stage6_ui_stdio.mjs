#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// Stage 6: Live MCP stdio verification of qa-11x-ui over read-only sandboxed golden workspace (R1, R3, R6, SEP-1865).

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const UI_REPO = process.env.UI_REPO_DIR || '/ui';
const GOLDEN_RO = process.env.GOLDEN_RO_DIR || '/golden-ro';
const SERVER_ENTRY = path.join(UI_REPO, 'dist', 'server', 'index.js');

assert.ok(fs.existsSync(SERVER_ENTRY), `Missing qa-11x-ui server build: ${SERVER_ENTRY}`);

const sdkBase = path.join(UI_REPO, 'node_modules', '@modelcontextprotocol', 'sdk', 'dist', 'esm', 'client');
const [{ Client }, { StdioClientTransport }] = await Promise.all([
  import(pathToFileURL(path.join(sdkBase, 'index.js')).href),
  import(pathToFileURL(path.join(sdkBase, 'stdio.js')).href),
]);

function hashTree(baseDir) {
  const entries = [];
  const walk = (dir) => {
    const items = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const item of items) {
      if (item.name === '.git') continue;
      const full = path.join(dir, item.name);
      const rel = path.relative(baseDir, full).replaceAll(path.sep, '/');
      if (item.isDirectory()) {
        entries.push(`D:${rel}`);
        walk(full);
      } else if (item.isFile()) {
        const digest = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
        entries.push(`F:${rel}:${digest}`);
      }
    }
  };
  walk(baseDir);
  return crypto.createHash('sha256').update(entries.join('\n')).digest('hex');
}

const beforeHash = hashTree(GOLDEN_RO);
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [SERVER_ENTRY, '--roots', GOLDEN_RO, '--stdio'],
  stderr: 'pipe',
});
const client = new Client({ name: 'qa-11x-lab-e2e01-ui', version: '0.3.0' });
await client.connect(transport);

try {
  // 1. SEP-1865: Strictly 1 model-visible tool + 5 app-only loaders
  const { tools } = await client.listTools();
  const modelVisible = tools.filter((t) => {
    const vis = t._meta?.ui?.visibility;
    return !Array.isArray(vis) || !vis.includes('app');
  });
  assert.deepEqual(
    modelVisible.map((t) => t.name),
    ['open_qa11x_studio'],
    'SEP-1865: strictly 1 model-visible tool permitted'
  );
  const appOnly = tools
    .filter((t) => Array.isArray(t._meta?.ui?.visibility) && t._meta.ui.visibility.includes('app'))
    .map((t) => t.name)
    .sort((a, b) => a.localeCompare(b));
  assert.deepEqual(appOnly, [
    'app_list_workspaces',
    'app_load_ast_graph',
    'app_load_sarif_summary',
    'app_load_session_forensics',
    'app_load_workspace_state',
  ]);

  // 2. Studio HTML bundle < 2 MiB + explicit empty _meta.ui.csp
  const res = await client.readResource({ uri: 'ui://qa-11x/studio.html' });
  const first = res.contents[0];
  assert.equal(first?.mimeType, 'text/html;profile=mcp-app');
  assert.deepEqual(first?._meta?.ui?.csp, {
    connectDomains: [],
    resourceDomains: [],
    frameDomains: [],
  });
  const bundleBytes = Buffer.byteLength(first?.text ?? '', 'utf8');
  assert.ok(bundleBytes < 2 * 1024 * 1024, `UI bundle exceeded 2 MiB: ${bundleBytes}`);

  // 3. Read-only workspace state: R1 valid attestation (manifest_sha256: null) + ci_gate_result 1.0.0
  const ws = await client.callTool({
    name: 'app_load_workspace_state',
    arguments: { workspace_path: GOLDEN_RO },
  });
  assert.equal(ws.structuredContent.mode, 'nominal');
  assert.equal(ws.structuredContent.attestation.manifest_sha256, null);
  assert.equal(ws.structuredContent.attestation.integrity, 'valid');
  assert.equal(ws.structuredContent.ciGateResult.schema_version, '1.0.0');
  assert.equal(ws.structuredContent.ciGateResult.verdict, 'PASS');
  const expectedMut = JSON.parse(
    fs.readFileSync(path.join(GOLDEN_RO, '.agents', '.cache', 'mutation_summary.json'), 'utf8')
  );
  assert.equal(ws.structuredContent.mutationSummary.mode, expectedMut.mutation_mode);
  assert.equal(ws.structuredContent.mutationSummary.msiPct, expectedMut.mutation_msi_pct);
  assert.ok(
    typeof expectedMut.mutation_msi_pct === 'number' && expectedMut.mutation_msi_pct >= 80,
    `Expected real Stage 1 mutation MSI >= 80, got ${expectedMut.mutation_msi_pct}`
  );
  assert.equal(ws.structuredContent.cosignSidecar.present, true);
  assert.equal(ws.structuredContent.cosignSidecar.validBundle, true);

  // 4. R3 forensics reader: .agents/.cache/forensics/case.json (schema_version 1.0.0)
  const diag = await client.callTool({
    name: 'app_load_session_forensics',
    arguments: { workspace_path: GOLDEN_RO },
  });
  assert.equal(diag.structuredContent.mode, 'nominal');
  assert.equal(diag.structuredContent.sourceFile, '.agents/.cache/forensics/case.json');
  assert.equal(diag.structuredContent.schemaVersion, '1.0.0');

  // 5. R6 SARIF reader: 4-level severity parity + accepted suppression
  const sarif = await client.callTool({
    name: 'app_load_sarif_summary',
    arguments: { workspace_path: GOLDEN_RO },
  });
  assert.equal(sarif.structuredContent.mode, 'nominal');
  assert.equal(sarif.structuredContent.severityCounts.CRITICAL, 1);
  assert.equal(sarif.structuredContent.severityCounts.HIGH, 2);
  assert.equal(sarif.structuredContent.severityCounts.LOW, 1);
  assert.equal(sarif.structuredContent.suppressionsCount, 1);
  assert.equal(sarif.structuredContent.baseline.present, true);
  assert.equal(sarif.structuredContent.baseline.baselinedCount, 1);
  assert.equal(sarif.structuredContent.baseline.expiredCount, 0);
  assert.equal(sarif.structuredContent.baseline.forbiddenCount, 0);

  // 6. AST graph reader
  const ast = await client.callTool({
    name: 'app_load_ast_graph',
    arguments: { workspace_path: GOLDEN_RO },
  });
  assert.equal(ast.structuredContent.mode, 'nominal');
  assert.ok(ast.structuredContent.totalNodes >= 3);

  assert.equal(hashTree(GOLDEN_RO), beforeHash, 'qa-11x-ui must preserve Zero-Footprint (:ro)');
  process.stdout.write(
    `✔ [Stage 6 UI MCP stdio] 1 model tool + 5 app_* loaders, bundle=${(bundleBytes / 1024).toFixed(1)} kB, R1/R3/R6=OK, Zero-Footprint=OK.\n`
  );
} finally {
  await client.close();
}
