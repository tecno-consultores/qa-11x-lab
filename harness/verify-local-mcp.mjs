#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 QA Testing Blueprints Contributors
// Local stdio MCP E2E verifier for qa-11x-lab against the local build of @sinfallas/mcp-qa-11x.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CliUsageError,
  assertGitZeroFootprint,
  callToolExpectOk,
  callToolRaw,
  loadMcpSdkClient,
  parseCliArgs,
  readJsonFile,
  verifySubprojectsInspect,
} from './local-mcp/clientAndHelpers.mjs';
import { verifyEcosystemScenario } from './local-mcp/ecosystemAssertions.mjs';
import { runGovernancePreflight, validateExpectedManifest } from './local-mcp/governancePreflight.mjs';
import {
  verifyCompliantPolyglotReferenceScenario,
  verifyPolyglotSecurityAndParityScenario,
} from './local-mcp/polyglotVerifiers.mjs';
import {
  verifyAiEvalsScenario,
  verifyCiDockerBoundariesSarifScenario,
  verifyCompliantReferenceScenario,
  verifySecurityAndTmsScenario,
  verifyV329FrontendI18nDstScenario,
  verifyV329L14EvolutionScenario,
  verifyV329SecurityScenario,
  verifyVibeRescueScenario,
} from './local-mcp/scenarioVerifiers.mjs';
import { runMutationChecks } from './verify-mutations.mjs';
import { runResourcesAndToolsetsChecks } from './verify-resources-and-toolsets.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LAB_ROOT = process.env.QA11X_LAB_DIR
  ? path.resolve(process.env.QA11X_LAB_DIR)
  : path.resolve(__dirname, '..');

async function runScenarioCheck(
  client,
  toolSet,
  scenarioName,
  sandboxDir,
  withGraphs,
  precomputedGraphs = false
) {
  const scenarioDir = path.join(sandboxDir, scenarioName);
  const expectedPath = path.join(LAB_ROOT, 'scenarios', scenarioName, 'expected-findings.json');
  assert.ok(fs.existsSync(scenarioDir), `Sandbox scenario missing: ${scenarioDir}. Run 'make sandbox' first.`);
  assert.ok(fs.existsSync(expectedPath), `Expected findings manifest missing: ${expectedPath}`);
  assert.ok(
    !fs.existsSync(path.join(scenarioDir, 'expected-findings.json')),
    `Sandbox '${scenarioDir}' must not expose expected-findings.json inside client workspace`
  );

  const expected = readJsonFile(expectedPath);
  validateExpectedManifest(expected, expectedPath);
  const repoDirs = await verifySubprojectsInspect(client, scenarioDir, expected);

  if (expected.kind === 'ecosystem') {
    return verifyEcosystemScenario(
      client,
      toolSet,
      scenarioDir,
      expected,
      withGraphs,
      repoDirs,
      precomputedGraphs
    );
  }
  if (expected.kind === 'ai-evals') {
    return verifyAiEvalsScenario(client, toolSet, scenarioDir, expected, repoDirs);
  }
  if (expected.kind === 'vibe-rescue') {
    return verifyVibeRescueScenario(client, toolSet, scenarioDir, expected, repoDirs);
  }
  if (expected.kind === 'compliant-reference') {
    return verifyCompliantReferenceScenario(client, toolSet, scenarioDir, expected, repoDirs);
  }
  if (expected.kind === 'ecosystem-e2e-golden') {
    const ecoExp = expected.ecosystem_expectations ?? {};
    if (ecoExp.must_omit_manifest_json) {
      assert.equal(
        fs.existsSync(path.join(scenarioDir, 'manifest.json')),
        false,
        `REQ-001 (R1): ${scenarioDir} must deliberately omit manifest.json`
      );
    }
    for (const rel of ecoExp.required_files ?? []) {
      assert.ok(
        fs.existsSync(path.join(scenarioDir, rel)),
        `REQ-001: ${scenarioDir} missing required ecosystem artifact '${rel}'`
      );
    }
    return verifyCompliantReferenceScenario(client, toolSet, scenarioDir, expected, repoDirs);
  }
  if (expected.kind === 'security-and-tms') {
    return verifySecurityAndTmsScenario(client, toolSet, scenarioDir, expected, repoDirs);
  }
  if (expected.kind === 'ci-docker-boundaries-sarif') {
    return verifyCiDockerBoundariesSarifScenario(client, toolSet, scenarioDir, expected, repoDirs);
  }
  if (expected.kind === 'polyglot-security-and-parity') {
    return verifyPolyglotSecurityAndParityScenario(client, toolSet, scenarioDir, expected, repoDirs);
  }
  if (expected.kind === 'compliant-polyglot-reference') {
    return verifyCompliantPolyglotReferenceScenario(client, toolSet, scenarioDir, expected, repoDirs);
  }
  if (expected.kind === 'non-http-tools') {
    assertGitZeroFootprint(repoDirs);
    return {
      status: 'PASS',
      detail: `subprojects=${repoDirs.length}, inspect_project_config=OK, zeroFootprint=OK`,
    };
  }
  if (expected.kind === 'v329-security-supplychain') {
    return verifyV329SecurityScenario(client, toolSet, scenarioDir, expected, repoDirs);
  }
  if (expected.kind === 'v329-l14-evolution') {
    return verifyV329L14EvolutionScenario(client, toolSet, scenarioDir, expected, repoDirs);
  }
  if (expected.kind === 'v329-frontend-i18n-dst') {
    return verifyV329FrontendI18nDstScenario(client, toolSet, scenarioDir, expected, repoDirs);
  }

  throw new Error(`Unknown expected.kind '${String(expected.kind)}' in ${expectedPath}`);
}

function printSummaryTable(results) {
  const nameWidth = Math.max(10, ...results.map((r) => r.scenario.length)) + 2;
  const statusWidth = 10;
  const divider = '-'.repeat(nameWidth + statusWidth + 68);
  process.stdout.write(`\n${divider}\n`);
  process.stdout.write(`${'SCENARIO'.padEnd(nameWidth)}${'STATUS'.padEnd(statusWidth)}DETAILS\n`);
  process.stdout.write(`${divider}\n`);
  for (const row of results) {
    process.stdout.write(`${row.scenario.padEnd(nameWidth)}${row.status.padEnd(statusWidth)}${row.detail}\n`);
  }
  process.stdout.write(`${divider}\n`);
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2), LAB_ROOT);
  runGovernancePreflight(LAB_ROOT);
  const upstreamMcpDir = path.join(opts.upstreamDir, 'mcp-server');
  const distIndexJs = path.join(upstreamMcpDir, 'dist', 'index.js');

  if (!fs.existsSync(distIndexJs)) {
    process.stderr.write(
      `ERROR: Local MCP build not found at '${distIndexJs}'.\n` +
        'Build qa-testing-blueprints/mcp-server inside ephemeral non-root Docker first:\n' +
        '  docker run --rm --restart=no --network none -u "$(id -u):$(id -g)" -e HOME=/tmp \\\n' +
        '    -v "${QA11X_UPSTREAM_DIR:-../qa-testing-blueprints}/mcp-server:/work" \\\n' +
        '    -w /work sinfallas/base-node-ionic:26 pnpm run build\n'
    );
    process.exit(1);
  }

  if (!fs.existsSync(opts.sandboxDir)) {
    process.stderr.write(
      `ERROR: Sandbox directory '${opts.sandboxDir}' does not exist. Run './harness/spawn-sandbox.sh' or 'make sandbox' first.\n`
    );
    process.exit(1);
  }

  const { Client, StdioClientTransport, source } = await loadMcpSdkClient(upstreamMcpDir);
  process.stdout.write(
    `[qa-11x-lab] Connecting stdio MCP client (${source}) -> ${distIndexJs}\n` +
      `[qa-11x-lab] Sandbox: ${opts.sandboxDir} | buildGraphs: ${opts.withGraphs} | precomputedGraphs: ${opts.precomputedGraphs} | withMutations: ${opts.withMutations} | withResources: ${opts.withResources}\n`
  );

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [distIndexJs],
    cwd: opts.sandboxDir,
    env: {
      ...process.env,
      QA11X_WORKSPACE_ROOTS: opts.sandboxDir,
      QA_BLUEPRINTS_LOCAL_PATH: opts.upstreamDir,
      QA11X_REFERENCE_DATE: process.env.QA11X_REFERENCE_DATE ?? '2026-12-15',
    },
    stderr: 'pipe',
  });

  const serverStderr = [];
  if (transport.stderr) {
    transport.stderr.on('data', (chunk) => serverStderr.push(chunk.toString('utf8')));
  }

  const client = new Client(
    { name: 'qa-11x-lab-verifier', version: '0.2.0' },
    { capabilities: {} }
  );

  await client.connect(transport);
  const results = [];

  try {
    const listed = await client.listTools();
    const toolNames = listed.tools.map((t) => t.name).sort();
    const toolSet = new Set(toolNames);
    process.stdout.write(
      `[qa-11x-lab] Tools registered (${toolNames.length}): ${toolNames.join(', ')}\n`
    );
    assert.ok(toolSet.has('inspect_project_config'), 'inspect_project_config tool must be registered');

    if (!opts.mutationsOnly && !opts.resourcesOnly) {
      const scenariosDir = path.join(LAB_ROOT, 'scenarios');
      const scenarioList = opts.scenario
        ? [opts.scenario]
        : fs
            .readdirSync(scenariosDir, { withFileTypes: true })
            .filter((d) => d.isDirectory())
            .map((d) => d.name)
            .sort();

      for (const scenarioName of scenarioList) {
        try {
          const outcome = await runScenarioCheck(
            client,
            toolSet,
            scenarioName,
            opts.sandboxDir,
            opts.withGraphs,
            opts.precomputedGraphs
          );
          results.push({ scenario: scenarioName, ...outcome });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          results.push({ scenario: scenarioName, status: 'FAIL', detail: msg });
        }
      }
    }

    if (opts.withResources) {
      const resourceRows = await runResourcesAndToolsetsChecks({
        client,
        Client,
        StdioClientTransport,
        distIndexJs,
        upstreamDir: opts.upstreamDir,
        sandboxDir: opts.sandboxDir,
        assertGitZeroFootprint,
      });
      results.push(...resourceRows);
    }

    if (opts.withMutations) {
      const mutationRows = await runMutationChecks({
        client,
        toolSet,
        sandboxDir: opts.sandboxDir,
        callToolExpectOk,
        callToolRaw,
        assertGitZeroFootprint,
      });
      results.push(...mutationRows);
    }
  } finally {
    await client.close();
  }

  printSummaryTable(results);

  const failures = results.filter((r) => r.status !== 'PASS');
  if (failures.length > 0) {
    if (serverStderr.length > 0) {
      process.stderr.write(`\n[MCP stderr]\n${serverStderr.join('')}\n`);
    }
    process.exit(1);
  }
}

main().catch((err) => {
  if (err instanceof CliUsageError) {
    process.stderr.write(`ERROR: ${err.message}\n`);
    process.exit(2);
  }
  process.stderr.write(`FATAL: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`);
  process.exit(1);
});
