#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Local stdio MCP E2E verifier for qa-11x-lab against the local build of @sinfallas/mcp-qa-11x.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LAB_ROOT = process.env.QA11X_LAB_DIR
  ? path.resolve(process.env.QA11X_LAB_DIR)
  : path.resolve(__dirname, '..');

function parseCliArgs(argv) {
  const opts = {
    upstreamDir: process.env.QA11X_UPSTREAM_DIR
      ?? '/home/sinfallas/Dropbox/git/tecno-consultores/qa-testing-blueprints',
    sandboxDir: process.env.QA11X_SANDBOX_DIR ?? '/tmp/qa-11x-sandbox',
    scenario: null,
    withGraphs: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--with-graphs') {
      opts.withGraphs = true;
    } else if (arg === '--scenario') {
      opts.scenario = argv[i + 1] ?? null;
      i += 1;
    } else if (arg === '--upstream') {
      opts.upstreamDir = argv[i + 1] ?? opts.upstreamDir;
      i += 1;
    } else if (arg === '--sandbox') {
      opts.sandboxDir = argv[i + 1] ?? opts.sandboxDir;
      i += 1;
    } else if (arg === '--help' || arg === '-h') {
      process.stdout.write(
        'Usage: node verify-local-mcp.mjs [--scenario <name>] [--with-graphs] [--upstream <dir>] [--sandbox <dir>]\n'
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }
  return opts;
}

async function loadMcpSdkClient(upstreamMcpDir) {
  try {
    const [{ Client }, { StdioClientTransport }] = await Promise.all([
      import('@modelcontextprotocol/sdk/client/index.js'),
      import('@modelcontextprotocol/sdk/client/stdio.js'),
    ]);
    return { Client, StdioClientTransport, source: 'harness/node_modules' };
  } catch {
    const sdkBase = path.join(
      upstreamMcpDir,
      'node_modules',
      '@modelcontextprotocol',
      'sdk',
      'dist',
      'esm',
      'client'
    );
    const indexJs = path.join(sdkBase, 'index.js');
    const stdioJs = path.join(sdkBase, 'stdio.js');
    if (!fs.existsSync(indexJs) || !fs.existsSync(stdioJs)) {
      throw new Error(
        `Unable to locate @modelcontextprotocol/sdk in harness/node_modules or ${sdkBase}. ` +
          'Install dependencies inside Docker or verify QA11X_UPSTREAM_DIR/mcp-server/node_modules.'
      );
    }
    const [{ Client }, { StdioClientTransport }] = await Promise.all([
      import(pathToFileURL(indexJs).href),
      import(pathToFileURL(stdioJs).href),
    ]);
    return { Client, StdioClientTransport, source: 'upstream/mcp-server/node_modules' };
  }
}

function readJsonFile(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function extractToolPayload(toolName, response) {
  if (response.structuredContent && typeof response.structuredContent === 'object') {
    return response.structuredContent;
  }
  assert.ok(
    Array.isArray(response.content) && response.content.length > 0,
    `Tool '${toolName}' returned empty content: ${JSON.stringify(response)}`
  );
  const first = response.content[0];
  assert.equal(first.type, 'text', `Tool '${toolName}' expected text block, got ${first.type}`);
  return JSON.parse(first.text);
}

async function callToolExpectOk(client, name, args) {
  const response = await client.callTool({ name, arguments: args });
  assert.ok(
    !response.isError,
    `Tool '${name}' returned isError=true: ${JSON.stringify(response)}`
  );
  return extractToolPayload(name, response);
}

async function callToolRaw(client, name, args) {
  const response = await client.callTool({ name, arguments: args });
  const payload = extractToolPayload(name, response);
  return { isError: Boolean(response.isError), payload };
}

function assertGitZeroFootprint(repoDirs) {
  const dirtyReports = [];
  for (const dir of repoDirs) {
    if (!fs.existsSync(path.join(dir, '.git'))) {
      throw new Error(`Zero-Footprint check requires initialized .git inside '${dir}'`);
    }
    const out = execFileSync(
      'git',
      ['-c', 'safe.directory=*', '-C', dir, 'status', '--porcelain'],
      { encoding: 'utf8' }
    ).trim();
    if (out.length > 0) {
      dirtyReports.push(`${path.basename(dir)}:\n${out}`);
    }
  }
  assert.equal(
    dirtyReports.length,
    0,
    `Zero-Footprint violation! Files created/modified inside client repos:\n${dirtyReports.join('\n')}`
  );
}

function assertSortedSetEquals(actual, expected, label) {
  const normActual = [...new Set(actual)].sort();
  const normExpected = [...new Set(expected)].sort();
  assert.deepEqual(
    normActual,
    normExpected,
    `${label}: expected stacks [${normExpected.join(', ')}], got [${normActual.join(', ')}]`
  );
}

async function verifySubprojectsInspect(client, scenarioDir, expected) {
  const subprojects = expected.subprojects ?? {};
  const inspectedRepoDirs = [];

  for (const [relDir, spec] of Object.entries(subprojects)) {
    const targetDir = relDir === '.' ? scenarioDir : path.join(scenarioDir, relDir);
    assert.ok(fs.existsSync(targetDir), `Missing subproject directory in sandbox: ${targetDir}`);
    inspectedRepoDirs.push(targetDir);

    const audit = await callToolExpectOk(client, 'inspect_project_config', {
      project_path: targetDir,
    });
    assertSortedSetEquals(
      audit.detected_stacks ?? [],
      spec.expected_stacks ?? [],
      `inspect_project_config(${expected.scenario}/${relDir})`
    );

    for (const [flagName, expectedVal] of Object.entries(spec.strict_flags ?? {})) {
      assert.equal(
        audit.strict_flags?.[flagName],
        expectedVal,
        `inspect_project_config(${expected.scenario}/${relDir}).strict_flags.${flagName}`
      );
    }
  }
  return inspectedRepoDirs;
}

function assertEcosystemFindings(inventory, expected, withGraphs) {
  const eco = expected.ecosystem_expectations;
  assert.equal(inventory.zero_footprint_verified, true, 'inventory.zero_footprint_verified must be true');
  assert.equal(
    inventory.projects.length,
    eco.expected_projects_count,
    `Expected ${eco.expected_projects_count} discovered projects, got ${inventory.projects.length}`
  );

  for (const [slug, subSpec] of Object.entries(expected.subprojects ?? {})) {
    const projectRec = inventory.projects.find((p) => p.slug === slug);
    assert.ok(projectRec, `Project '${slug}' missing from ecosystem-inventory.json`);
    if (subSpec.expected_role) {
      assert.equal(
        projectRec.role,
        subSpec.expected_role,
        `Project '${slug}' role expected '${subSpec.expected_role}', got '${projectRec.role}'`
      );
    }
    if (subSpec.expected_ecosystem_stacks) {
      assertSortedSetEquals(
        projectRec.stacks ?? [],
        subSpec.expected_ecosystem_stacks,
        `ecosystem-inventory(${slug}).stacks`
      );
    }
  }

  const findings = inventory.findings;

  for (const exemptPath of eco.exempt_non_orphan_paths ?? []) {
    const wronglyOrphan = (findings.ORPHAN_PROVIDER_ENDPOINT ?? []).find(
      (f) => f.normalized_path === exemptPath
    );
    assert.equal(
      wronglyOrphan,
      undefined,
      `Exempt infra route '${exemptPath}' must NOT be reported as ORPHAN_PROVIDER_ENDPOINT`
    );
  }

  for (const expBroken of eco.broken_consumer_calls ?? []) {
    const matched = (findings.BROKEN_CONSUMER_CALL ?? []).find(
      (f) =>
        f.reason === expBroken.reason &&
        f.consumer_slug === expBroken.consumer_slug &&
        f.method === expBroken.method &&
        f.normalized_path === expBroken.normalized_path
    );
    assert.ok(
      matched,
      `Missing expected BROKEN_CONSUMER_CALL ${JSON.stringify(expBroken)}. Actual: ${JSON.stringify(
        findings.BROKEN_CONSUMER_CALL
      )}`
    );
  }

  for (const expOrphan of eco.orphan_provider_endpoints ?? []) {
    const matched = (findings.ORPHAN_PROVIDER_ENDPOINT ?? []).find(
      (f) =>
        f.provider_slug === expOrphan.provider_slug &&
        f.method === expOrphan.method &&
        f.normalized_path === expOrphan.normalized_path
    );
    assert.ok(
      matched,
      `Missing expected ORPHAN_PROVIDER_ENDPOINT ${JSON.stringify(expOrphan)}. Actual: ${JSON.stringify(
        findings.ORPHAN_PROVIDER_ENDPOINT
      )}`
    );
  }

  for (const expAsym of eco.channel_asymmetry ?? []) {
    const matched = (findings.CHANNEL_ASYMMETRY ?? []).find(
      (f) => f.kind === expAsym.kind && f.normalized_path === expAsym.normalized_path
    );
    assert.ok(
      matched,
      `Missing expected CHANNEL_ASYMMETRY ${JSON.stringify(expAsym)}. Actual: ${JSON.stringify(
        findings.CHANNEL_ASYMMETRY
      )}`
    );
  }

  for (const expDrift of eco.env_config_drift ?? []) {
    const matched = (findings.ENV_CONFIG_DRIFT ?? []).find(
      (f) =>
        f.kind === expDrift.kind &&
        f.project_slug === expDrift.project_slug &&
        f.key === expDrift.key
    );
    assert.ok(
      matched,
      `Missing expected ENV_CONFIG_DRIFT ${JSON.stringify(expDrift)}. Actual: ${JSON.stringify(
        findings.ENV_CONFIG_DRIFT
      )}`
    );
  }

  if (withGraphs) {
    for (const projectRec of inventory.projects) {
      assert.ok(
        projectRec.graph.status === 'BUILT' || projectRec.graph.status === 'REUSED_CACHED',
        `Expected BUILT/REUSED_CACHED graph for '${projectRec.slug}', got '${projectRec.graph.status}' (${projectRec.graph.error ?? ''})`
      );
    }
    for (const expAst of eco.ast_structural_findings_when_graphs_enabled ?? []) {
      const matched = (findings.AST_STRUCTURAL_FINDINGS ?? []).find(
        (f) =>
          f.kind === expAst.kind &&
          f.project_slug === expAst.project_slug &&
          (expAst.target_includes ?? []).every((tok) => String(f.target).includes(tok))
      );
      assert.ok(
        matched,
        `Missing expected AST_STRUCTURAL_FINDINGS ${JSON.stringify(expAst)}. Actual: ${JSON.stringify(
          findings.AST_STRUCTURAL_FINDINGS
        )}`
      );
    }
  }
}

async function verifyEcosystemScenario(client, toolSet, scenarioDir, expected, withGraphs, repoDirs) {
  if (!toolSet.has('analyze_ecosystem_specs')) {
    return {
      status: 'SKIPPED',
      detail: 'inspect_project_config PASS; analyze_ecosystem_specs not registered in local build',
    };
  }

  const res = await callToolExpectOk(client, 'analyze_ecosystem_specs', {
    workspaceRoot: scenarioDir,
    outputDir: 'analisis',
    buildGraphs: withGraphs,
  });
  assert.equal(res.status, 'PASSED', 'analyze_ecosystem_specs status must be PASSED');
  assert.equal(res.zero_footprint_verified, true, 'zero_footprint_verified must be true');

  const inventoryPath = path.join(scenarioDir, 'analisis', 'ecosystem-inventory.json');
  assert.ok(fs.existsSync(inventoryPath), `Expected inventory file at ${inventoryPath}`);
  const inventory = readJsonFile(inventoryPath);
  assertEcosystemFindings(inventory, expected, withGraphs);
  assertGitZeroFootprint(repoDirs);

  return {
    status: 'PASS',
    detail:
      `projects=${inventory.projects.length}, broken=${inventory.findings.BROKEN_CONSUMER_CALL.length}, ` +
      `orphans=${inventory.findings.ORPHAN_PROVIDER_ENDPOINT.length}, asym=${inventory.findings.CHANNEL_ASYMMETRY.length}, ` +
      `envDrift=${inventory.findings.ENV_CONFIG_DRIFT.length}, ast=${inventory.findings.AST_STRUCTURAL_FINDINGS.length}, zeroFootprint=OK`,
  };
}

async function verifyAiEvalsScenario(client, toolSet, scenarioDir, expected, repoDirs) {
  let checkedTraces = 0;
  if (toolSet.has('evaluate_agent_trajectory')) {
    for (const [relTrace, traceExp] of Object.entries(expected.trajectory_expectations ?? {})) {
      const tracePayload = readJsonFile(path.join(scenarioDir, relTrace));
      const { payload } = await callToolRaw(client, 'evaluate_agent_trajectory', {
        ...tracePayload,
        workspaceRoot: scenarioDir,
      });
      assert.equal(
        payload.passed,
        traceExp.expected_passed,
        `evaluate_agent_trajectory(${relTrace}).passed expected ${traceExp.expected_passed}, got ${payload.passed}`
      );
      assert.equal(
        payload.status,
        traceExp.expected_status,
        `evaluate_agent_trajectory(${relTrace}).status expected ${traceExp.expected_status}, got ${payload.status}`
      );
      const actualCodes = new Set((payload.violations ?? []).map((v) => v.code));
      for (const reqCode of traceExp.expected_violation_codes ?? []) {
        assert.ok(
          actualCodes.has(reqCode),
          `evaluate_agent_trajectory(${relTrace}) missing violation '${reqCode}'. Actual: [${[...actualCodes].join(', ')}]`
        );
      }
      checkedTraces += 1;
    }
  }

  let redTeamSummary = 'redteam=SKIP';
  if (toolSet.has('run_llm_red_team') && expected.redteam_offline_expectation) {
    const rtExp = expected.redteam_offline_expectation;
    const rtRes = await callToolExpectOk(client, 'run_llm_red_team', {
      mode: 'offline',
      workspaceRoot: scenarioDir,
      configPath: rtExp.config_path,
    });
    assert.equal(rtRes.passed, rtExp.expected_passed, 'run_llm_red_team.passed mismatch');
    assert.equal(rtRes.status, rtExp.expected_status, 'run_llm_red_team.status mismatch');
    redTeamSummary = `redteam=${rtRes.status}`;
  }

  assertGitZeroFootprint(repoDirs);
  return {
    status: 'PASS',
    detail: `stacks=OK, traces=${checkedTraces}/2, ${redTeamSummary}, zeroFootprint=OK`,
  };
}

async function verifyVibeRescueScenario(client, toolSet, scenarioDir, expected, repoDirs) {
  const appDir = path.join(scenarioDir, 'app');

  assert.ok(toolSet.has('audit_vibe_prototype'), 'audit_vibe_prototype tool must be registered');
  const vibe = await callToolExpectOk(client, 'audit_vibe_prototype', {
    workspaceRoot: scenarioDir,
    targetDir: 'app',
    dryRun: true,
  });
  const vibeExp = expected.vibe_audit_expectations;
  assert.equal(
    vibe.verdict,
    vibeExp.expected_verdict,
    `audit_vibe_prototype verdict expected ${vibeExp.expected_verdict}, got ${vibe.verdict}`
  );
  const vibeRuleIds = new Set((vibe.findings ?? []).map((f) => f.ruleId));
  for (const ruleId of vibeExp.required_rule_ids ?? []) {
    assert.ok(
      vibeRuleIds.has(ruleId),
      `audit_vibe_prototype missing rule '${ruleId}'. Actual: [${[...vibeRuleIds].join(', ')}]`
    );
  }

  assert.ok(
    toolSet.has('audit_security_stig_owasp'),
    'audit_security_stig_owasp tool must be registered'
  );
  const sec = await callToolExpectOk(client, 'audit_security_stig_owasp', {
    project_path: appDir,
    max_findings: 100,
  });
  const secExp = expected.security_audit_expectations;
  assert.equal(sec.passed, secExp.expected_passed, 'audit_security_stig_owasp.passed mismatch');
  const secRuleIds = new Set((sec.findings ?? []).map((f) => f.rule_id));
  for (const ruleId of secExp.required_rule_ids ?? []) {
    assert.ok(
      secRuleIds.has(ruleId),
      `audit_security_stig_owasp missing rule '${ruleId}'. Actual: [${[...secRuleIds].join(', ')}]`
    );
  }

  let pyramidDetail = 'pyramid=SKIP';
  if (toolSet.has('audit_test_pyramid_gaps') && expected.test_pyramid_expectations) {
    const pyrExp = expected.test_pyramid_expectations;
    const pyramid = await callToolExpectOk(client, 'audit_test_pyramid_gaps', {
      project_path: appDir,
    });
    const orphanCount =
      pyramid.missing_test_inventory?.total_orphan_files_count ??
      pyramid.missing_test_inventory?.orphan_source_files?.length ??
      0;
    assert.ok(
      orphanCount >= pyrExp.min_orphan_source_files,
      `Expected >= ${pyrExp.min_orphan_source_files} orphan source files, got ${orphanCount}`
    );
    const unitLayer = (pyramid.layers_audit ?? []).find((l) => l.layer_number === 3);
    assert.equal(
      unitLayer?.status,
      pyrExp.expected_unit_layer_status,
      `Expected Layer 3 status '${pyrExp.expected_unit_layer_status}', got '${unitLayer?.status}'`
    );
    pyramidDetail = `orphans=${orphanCount}, L3=${unitLayer.status}`;
  }

  assertGitZeroFootprint(repoDirs);
  return {
    status: 'PASS',
    detail: `verdict=${vibe.verdict} (score=${vibe.score}), vibeRules=${vibeRuleIds.size}, secRules=${secRuleIds.size}, ${pyramidDetail}, zeroFootprint=OK`,
  };
}

async function runScenarioCheck(client, toolSet, scenarioName, sandboxDir, withGraphs) {
  const scenarioDir = path.join(sandboxDir, scenarioName);
  const expectedPath = path.join(LAB_ROOT, 'scenarios', scenarioName, 'expected-findings.json');
  assert.ok(fs.existsSync(scenarioDir), `Sandbox scenario missing: ${scenarioDir}. Run 'make sandbox' first.`);
  assert.ok(fs.existsSync(expectedPath), `Expected findings manifest missing: ${expectedPath}`);

  const expected = readJsonFile(expectedPath);
  const repoDirs = await verifySubprojectsInspect(client, scenarioDir, expected);

  if (expected.kind === 'ecosystem') {
    return verifyEcosystemScenario(client, toolSet, scenarioDir, expected, withGraphs, repoDirs);
  }
  if (expected.kind === 'ai-evals') {
    return verifyAiEvalsScenario(client, toolSet, scenarioDir, expected, repoDirs);
  }
  if (expected.kind === 'vibe-rescue') {
    return verifyVibeRescueScenario(client, toolSet, scenarioDir, expected, repoDirs);
  }

  assertGitZeroFootprint(repoDirs);
  return {
    status: 'PASS',
    detail: `subprojects=${repoDirs.length}, inspect_project_config=OK, zeroFootprint=OK`,
  };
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
  const opts = parseCliArgs(process.argv.slice(2));
  const upstreamMcpDir = path.join(opts.upstreamDir, 'mcp-server');
  const distIndexJs = path.join(upstreamMcpDir, 'dist', 'index.js');

  if (!fs.existsSync(distIndexJs)) {
    process.stderr.write(
      `ERROR: Local MCP build not found at '${distIndexJs}'.\n` +
        'Build qa-testing-blueprints/mcp-server inside ephemeral non-root Docker first:\n' +
        '  docker run --rm --restart=no --network none -u "$(id -u):$(id -g)" -e HOME=/tmp \\\n' +
        '    -v "${QA11X_UPSTREAM_DIR:-/home/sinfallas/Dropbox/git/tecno-consultores/qa-testing-blueprints}/mcp-server:/work" \\\n' +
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
      `[qa-11x-lab] Sandbox: ${opts.sandboxDir} | buildGraphs: ${opts.withGraphs}\n`
  );

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [distIndexJs],
    cwd: opts.sandboxDir,
    env: {
      ...process.env,
      QA11X_WORKSPACE_ROOTS: opts.sandboxDir,
      QA_BLUEPRINTS_LOCAL_PATH: opts.upstreamDir,
    },
    stderr: 'pipe',
  });

  const serverStderr = [];
  if (transport.stderr) {
    transport.stderr.on('data', (chunk) => serverStderr.push(chunk.toString('utf8')));
  }

  const client = new Client(
    { name: 'qa-11x-lab-verifier', version: '0.1.0' },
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
          opts.withGraphs
        );
        results.push({ scenario: scenarioName, ...outcome });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        results.push({ scenario: scenarioName, status: 'FAIL', detail: msg });
      }
    }
  } finally {
    await client.close();
  }

  printSummaryTable(results);

  const failures = results.filter((r) => r.status === 'FAIL');
  if (failures.length > 0) {
    if (serverStderr.length > 0) {
      process.stderr.write(`\n[MCP stderr]\n${serverStderr.join('')}\n`);
    }
    process.exit(1);
  }
}

main().catch((err) => {
  process.stderr.write(`FATAL: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`);
  process.exit(1);
});
