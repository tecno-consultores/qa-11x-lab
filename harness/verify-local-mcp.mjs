#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Local stdio MCP E2E verifier for qa-11x-lab against the local build of @sinfallas/mcp-qa-11x.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runMutationChecks } from './verify-mutations.mjs';
import { runResourcesAndToolsetsChecks } from './verify-resources-and-toolsets.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LAB_ROOT = process.env.QA11X_LAB_DIR
  ? path.resolve(process.env.QA11X_LAB_DIR)
  : path.resolve(__dirname, '..');

class CliUsageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CliUsageError';
  }
}

const SAFE_SCENARIO_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function requireFlagValue(argv, index, flag) {
  const val = argv[index + 1];
  if (val === undefined || val === '' || val.startsWith('-')) {
    throw new CliUsageError(`Option '${flag}' requires a non-empty value.`);
  }
  return val;
}

function parseCliArgs(argv) {
  const opts = {
    upstreamDir: process.env.QA11X_UPSTREAM_DIR
      ?? path.resolve(LAB_ROOT, '..', 'qa-testing-blueprints'),
    sandboxDir: process.env.QA11X_SANDBOX_DIR ?? '/tmp/qa-11x-sandbox',
    scenario: null,
    withGraphs: false,
    precomputedGraphs: false,
    withMutations: false,
    mutationsOnly: false,
    withResources: false,
    resourcesOnly: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--with-graphs') {
      opts.withGraphs = true;
    } else if (arg === '--precomputed-graphs') {
      opts.precomputedGraphs = true;
    } else if (arg === '--with-mutations') {
      opts.withMutations = true;
    } else if (arg === '--mutations-only') {
      opts.mutationsOnly = true;
      opts.withMutations = true;
    } else if (arg === '--with-resources') {
      opts.withResources = true;
    } else if (arg === '--resources-only') {
      opts.resourcesOnly = true;
      opts.withResources = true;
    } else if (arg === '--all') {
      opts.withMutations = true;
      opts.withResources = true;
    } else if (arg === '--scenario') {
      const scenario = requireFlagValue(argv, i, '--scenario');
      if (
        scenario === '.' ||
        scenario === '..' ||
        scenario.includes('..') ||
        !SAFE_SCENARIO_RE.test(scenario)
      ) {
        throw new CliUsageError(`Invalid --scenario name: '${scenario}'`);
      }
      opts.scenario = scenario;
      i += 1;
    } else if (arg === '--upstream') {
      opts.upstreamDir = requireFlagValue(argv, i, '--upstream');
      i += 1;
    } else if (arg === '--sandbox') {
      opts.sandboxDir = requireFlagValue(argv, i, '--sandbox');
      i += 1;
    } else if (arg === '--help' || arg === '-h') {
      process.stdout.write(
        'Usage: node verify-local-mcp.mjs [--scenario <name>] [--with-graphs] [--precomputed-graphs] [--with-mutations] [--mutations-only] [--with-resources] [--resources-only] [--all] [--upstream <dir>] [--sandbox <dir>]\n'
      );
      process.exit(0);
    } else {
      throw new CliUsageError(`Unknown CLI argument: ${arg}`);
    }
  }
  if (opts.scenario && (opts.withMutations || opts.withResources)) {
    throw new CliUsageError(
      '--scenario cannot be combined with --with-mutations, --mutations-only, --with-resources, --resources-only, or --all.'
    );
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

function assertExactFindingMatches(actual, expected, fields, label) {
  assert.equal(
    actual.length,
    expected.length,
    `Expected exactly ${expected.length} ${label} finding(s), got ${actual.length}: ${JSON.stringify(actual)}`
  );
  for (const expItem of expected) {
    const matched = actual.find((a) => fields.every((f) => a[f] === expItem[f]));
    assert.ok(
      matched,
      `Missing expected ${label} ${JSON.stringify(expItem)}. Actual: ${JSON.stringify(actual)}`
    );
  }
}

function assertDeepV2Findings(inventory, eco) {
  const expectedSchema = eco.expected_schema_version ?? '2.1.0';
  assert.equal(
    inventory.schema_version,
    expectedSchema,
    `Expected inventory schema_version '${expectedSchema}', got '${inventory.schema_version}'`
  );
  assert.equal(
    inventory.detail_level,
    'deep',
    `Expected inventory detail_level 'deep', got '${inventory.detail_level}'`
  );

  const expectedCategories = [
    'BROKEN_CONSUMER_CALL',
    'ORPHAN_PROVIDER_ENDPOINT',
    'CHANNEL_ASYMMETRY',
    'ENV_CONFIG_DRIFT',
    'AST_STRUCTURAL_FINDINGS',
    'SPEC_VS_CODE_DRIFT',
    'PAYLOAD_SCHEMA_DRIFT',
    'UNHANDLED_PAGINATION_OR_ERROR_CONTRACT',
  ];
  assert.ok(
    inventory.findings_total_counts && typeof inventory.findings_total_counts === 'object',
    'inventory.findings_total_counts must be present'
  );
  for (const cat of expectedCategories) {
    const totalCount = inventory.findings_total_counts[cat];
    assert.equal(
      typeof totalCount,
      'number',
      `inventory.findings_total_counts.${cat} must be a number`
    );
    const listLen = (inventory.findings[cat] ?? []).length;
    assert.ok(
      totalCount >= listLen,
      `findings_total_counts.${cat} (${totalCount}) must be >= findings.${cat}.length (${listLen})`
    );
  }
  assert.ok(
    Array.isArray(inventory.truncated_categories),
    'inventory.truncated_categories must be an array'
  );

  if (eco.spec_vs_code_drift !== undefined) {
    assertExactFindingMatches(
      inventory.findings.SPEC_VS_CODE_DRIFT ?? [],
      eco.spec_vs_code_drift,
      ['kind', 'project_slug', 'method', 'normalized_path'],
      'SPEC_VS_CODE_DRIFT'
    );
  }
  if (eco.payload_schema_drift !== undefined) {
    assertExactFindingMatches(
      inventory.findings.PAYLOAD_SCHEMA_DRIFT ?? [],
      eco.payload_schema_drift,
      ['kind', 'consumer_slug', 'provider_slug', 'consumer_model', 'provider_model', 'field_name'],
      'PAYLOAD_SCHEMA_DRIFT'
    );
  }
  if (eco.unhandled_contracts !== undefined) {
    assertExactFindingMatches(
      inventory.findings.UNHANDLED_PAGINATION_OR_ERROR_CONTRACT ?? [],
      eco.unhandled_contracts,
      ['kind', 'consumer_slug', 'provider_slug', 'method', 'normalized_path'],
      'UNHANDLED_PAGINATION_OR_ERROR_CONTRACT'
    );
  }
}

function assertDeepV2Artifacts(inventory, eco, withGraphs) {
  const bySlug = new Map((inventory.projects ?? []).map((p) => [p.slug, p]));

  for (const expEnum of eco.expected_enums ?? []) {
    const proj = bySlug.get(expEnum.project_slug);
    assert.ok(proj, `Project '${expEnum.project_slug}' missing for expected_enums`);
    const found = (proj.enums ?? []).find((e) => e.name === expEnum.name);
    assert.ok(
      found,
      `Missing enum '${expEnum.name}' in '${expEnum.project_slug}'. Actual: ${JSON.stringify(proj.enums)}`
    );
    for (const val of expEnum.values_includes ?? []) {
      assert.ok(
        (found.values ?? []).includes(val),
        `Enum '${expEnum.name}' missing value '${val}'. Actual: ${JSON.stringify(found.values)}`
      );
    }
  }

  for (const expRel of eco.expected_model_relations ?? []) {
    const proj = bySlug.get(expRel.project_slug);
    assert.ok(proj, `Project '${expRel.project_slug}' missing for expected_model_relations`);
    const model = (proj.models ?? []).find((m) => m.name === expRel.model_name);
    assert.ok(model, `Missing model '${expRel.model_name}' in '${expRel.project_slug}'`);
    const rel = (model.relations ?? []).find(
      (r) => r.kind === expRel.kind && r.target === expRel.target
    );
    assert.ok(
      rel,
      `Missing relation ${expRel.kind} -> ${expRel.target} on '${expRel.model_name}'. Actual: ${JSON.stringify(
        model.relations
      )}`
    );
  }

  for (const expMeta of eco.expected_endpoint_metadata ?? []) {
    const proj = bySlug.get(expMeta.project_slug);
    assert.ok(proj, `Project '${expMeta.project_slug}' missing for expected_endpoint_metadata`);
    const ep = (proj.endpoints ?? []).find(
      (e) =>
        e.source_kind === 'code' &&
        e.method === expMeta.method &&
        e.normalized_path === expMeta.normalized_path
    );
    assert.ok(
      ep,
      `Missing code endpoint ${expMeta.method} ${expMeta.normalized_path} in '${expMeta.project_slug}'`
    );
    if (expMeta.handler_name !== undefined) {
      assert.equal(
        ep.handler_name,
        expMeta.handler_name,
        `Endpoint ${expMeta.method} ${expMeta.normalized_path} handler_name mismatch`
      );
    }
    for (const qp of expMeta.query_params_includes ?? []) {
      assert.ok(
        (ep.query_params ?? []).includes(qp),
        `Endpoint ${expMeta.method} ${expMeta.normalized_path} missing query_param '${qp}'. Actual: ${JSON.stringify(
          ep.query_params
        )}`
      );
    }
    if (expMeta.auth_required !== undefined) {
      assert.equal(
        ep.access_policy?.auth_required,
        expMeta.auth_required,
        `Endpoint ${expMeta.method} ${expMeta.normalized_path} auth_required mismatch`
      );
    }
    for (const code of expMeta.status_codes_includes ?? []) {
      assert.ok(
        (ep.status_codes ?? []).includes(code),
        `Endpoint ${expMeta.method} ${expMeta.normalized_path} missing status_code ${code}. Actual: ${JSON.stringify(
          ep.status_codes
        )}`
      );
    }
  }

  for (const expModel of eco.expected_models ?? []) {
    const proj = bySlug.get(expModel.project_slug);
    assert.ok(proj, `Project '${expModel.project_slug}' missing for expected_models`);
    const found = (proj.models ?? []).find((m) => m.name === expModel.name);
    assert.ok(
      found,
      `Missing model '${expModel.name}' in '${expModel.project_slug}'. Actual: ${JSON.stringify(proj.models)}`
    );
    if (expModel.min_fields !== undefined) {
      const fieldsCount = (found.fields ?? []).length;
      assert.ok(
        fieldsCount >= expModel.min_fields,
        `Model '${expModel.name}' in '${expModel.project_slug}' expected >= ${expModel.min_fields} fields, got ${fieldsCount}`
      );
    }
  }

  for (const expView of eco.expected_ui_views ?? []) {
    const proj = bySlug.get(expView.project_slug);
    assert.ok(proj, `Project '${expView.project_slug}' missing for expected_ui_views`);
    const found = (proj.ui_views ?? []).find(
      (v) => v.name === expView.name && v.kind === expView.kind && v.file === expView.file
    );
    assert.ok(
      found,
      `Missing UI view ${JSON.stringify(expView)} in '${expView.project_slug}'. Actual: ${JSON.stringify(
        proj.ui_views
      )}`
    );
  }

  for (const expRt of eco.expected_realtime_channels ?? []) {
    const proj = bySlug.get(expRt.project_slug);
    assert.ok(proj, `Project '${expRt.project_slug}' missing for expected_realtime_channels`);
    const matched = (proj.realtime_channels ?? []).find(
      (c) => c.protocol === expRt.protocol && c.channel_or_path === expRt.channel_or_path
    );
    assert.ok(
      matched,
      `Missing realtime_channel ${expRt.protocol} '${expRt.channel_or_path}' in '${expRt.project_slug}'. Actual: ${JSON.stringify(
        proj.realtime_channels
      )}`
    );
  }

  for (const expJob of eco.expected_async_jobs ?? []) {
    const proj = bySlug.get(expJob.project_slug);
    assert.ok(proj, `Project '${expJob.project_slug}' missing for expected_async_jobs`);
    const matched = (proj.async_jobs ?? []).find((j) => j.runtime === expJob.runtime);
    assert.ok(
      matched,
      `Missing async_job runtime '${expJob.runtime}' in '${expJob.project_slug}'. Actual: ${JSON.stringify(
        proj.async_jobs
      )}`
    );
  }

  for (const expExt of eco.expected_external_integrations ?? []) {
    const proj = bySlug.get(expExt.project_slug);
    assert.ok(proj, `Project '${expExt.project_slug}' missing for expected_external_integrations`);
    const matched = (proj.external_integrations ?? []).find(
      (x) => x.provider_name === expExt.provider_name && x.kind === expExt.kind
    );
    assert.ok(
      matched,
      `Missing external_integration ${expExt.provider_name} (${expExt.kind}) in '${expExt.project_slug}'. Actual: ${JSON.stringify(
        proj.external_integrations
      )}`
    );
  }

  if (eco.expected_improvement_ids !== undefined) {
    const actualImpIds = new Set((inventory.improvement_opportunities ?? []).map((i) => i.id));
    for (const impId of eco.expected_improvement_ids) {
      assert.ok(
        actualImpIds.has(impId),
        `Missing improvement opportunity '${impId}'. Actual: [${[...actualImpIds].join(', ')}]`
      );
    }
  }

  if (eco.min_functional_flows !== undefined) {
    const flowsCount = (inventory.functional_flows ?? []).length;
    assert.ok(
      flowsCount >= eco.min_functional_flows,
      `Expected >= ${eco.min_functional_flows} functional_flows, got ${flowsCount}`
    );
  }

  if (withGraphs) {
    for (const expFlow of eco.expected_ui_traced_flows_when_graphs_enabled ?? []) {
      const matched = (inventory.functional_flows ?? []).find(
        (f) =>
          f.consumer_slug === expFlow.consumer_slug &&
          f.ui_entry === expFlow.ui_entry &&
          f.provider_slug === expFlow.provider_slug
      );
      assert.ok(
        matched,
        `Missing UI-traced flow ${JSON.stringify(expFlow)} when graphs enabled. Actual: ${JSON.stringify(
          inventory.functional_flows
        )}`
      );
    }
  }
}

function assertV21Artifacts(scenarioDir, res, inventory, eco) {
  const expectedSchema = eco.expected_schema_version ?? '2.1.0';
  assert.equal(
    res.schema_version,
    expectedSchema,
    `Expected tool result schema_version '${expectedSchema}', got '${res.schema_version}'`
  );
  assert.ok(res.impact_graph_path, 'analyze_ecosystem_specs v2.1 must return impact_graph_path');
  assert.ok(res.impact_explorer_path, 'analyze_ecosystem_specs v2.1 must return impact_explorer_path');

  const impactGraphAbs = path.join(scenarioDir, res.impact_graph_path);
  assert.ok(fs.existsSync(impactGraphAbs), `Impact graph missing on disk: ${impactGraphAbs}`);
  const impactDoc = readJsonFile(impactGraphAbs);
  assert.equal(impactDoc.schema_version, expectedSchema, 'impact graph schema_version mismatch');
  assert.ok(Array.isArray(impactDoc.nodes) && impactDoc.nodes.length > 0, 'impact graph must have nodes');

  const impactHtmlAbs = path.join(scenarioDir, res.impact_explorer_path);
  assert.ok(fs.existsSync(impactHtmlAbs), `Impact explorer HTML missing on disk: ${impactHtmlAbs}`);
  const htmlContent = fs.readFileSync(impactHtmlAbs, 'utf8');
  assert.ok(/<!doctype html/i.test(htmlContent), 'impact-explorer.html must be an HTML document');
  assert.ok(htmlContent.includes('<svg'), 'impact-explorer.html must embed interactive SVG');

  for (const expContract of eco.expected_openapi_contracts ?? []) {
    const rec = (inventory.openapi_contracts ?? []).find(
      (c) => c.project_slug === expContract.project_slug
    );
    assert.ok(
      rec,
      `Missing openapi_contracts record for '${expContract.project_slug}'. Actual: ${JSON.stringify(
        inventory.openapi_contracts
      )}`
    );
    assert.equal(
      rec.status,
      expContract.status,
      `OpenAPI contract status for '${expContract.project_slug}' expected '${expContract.status}', got '${rec.status}'`
    );
    if (expContract.api_docs_status !== undefined) {
      assert.equal(
        rec.api_docs_status,
        expContract.api_docs_status,
        `api_docs_status mismatch for '${expContract.project_slug}'`
      );
    }
    if (expContract.status === 'GENERATED') {
      assert.ok(rec.output_rel_path, `Generated OpenAPI record for '${expContract.project_slug}' missing output_rel_path`);
      const yamlAbs = path.join(scenarioDir, rec.output_rel_path);
      assert.ok(fs.existsSync(yamlAbs), `Generated OpenAPI YAML missing on disk: ${yamlAbs}`);
      const yamlText = fs.readFileSync(yamlAbs, 'utf8');
      assert.ok(
        /^openapi:\s*['"]?3\.1\.0['"]?/m.test(yamlText),
        `Generated OpenAPI '${rec.output_rel_path}' must declare openapi: 3.1.0`
      );
    }
  }

  for (const expShared of eco.expected_shared_integrations ?? []) {
    const matched = (inventory.shared_integration_edges ?? []).find(
      (s) =>
        s.kind === expShared.kind &&
        String(s.resource_name).toLowerCase() === String(expShared.resource_name).toLowerCase() &&
        (expShared.projects_includes ?? []).every((p) => (s.projects ?? []).includes(p))
    );
    assert.ok(
      matched,
      `Missing expected shared_integration_edges ${JSON.stringify(expShared)}. Actual: ${JSON.stringify(
        inventory.shared_integration_edges
      )}`
    );
  }
}

function assertSkeletonsGenerated(scenarioDir, res, inventory, eco) {
  const expectedSchema = eco?.expected_schema_version ?? '2.1.0';
  assert.equal(
    res.schema_version,
    expectedSchema,
    `Expected tool result schema_version '${expectedSchema}', got '${res.schema_version}'`
  );
  assert.equal(res.detail_level, 'deep', `Expected tool result detail_level 'deep', got '${res.detail_level}'`);
  assert.ok(Array.isArray(res.skeleton_files), 'analyze_ecosystem_specs result.skeleton_files must be an array');

  const expectedSkeletons = [
    'analisis/.skeletons/00-resumen-ecosistema.skeleton.md',
    ...(inventory.projects ?? []).map((p) => `analisis/.skeletons/01-specs-${p.slug}.skeleton.md`),
    'analisis/.skeletons/02-modelo-de-datos-y-estados.skeleton.md',
    'analisis/.skeletons/03-flujos-funcionales-e2e.skeleton.md',
    'analisis/.skeletons/04-integracion-y-contratos.skeleton.md',
    'analisis/.skeletons/05-inconsistencias-y-mejoras.skeleton.md',
  ];

  const reportedSet = new Set(res.skeleton_files);
  for (const relPath of expectedSkeletons) {
    assert.ok(
      reportedSet.has(relPath),
      `Missing expected skeleton '${relPath}' in res.skeleton_files: ${JSON.stringify(res.skeleton_files)}`
    );
    const fullPath = path.join(scenarioDir, relPath);
    assert.ok(fs.existsSync(fullPath), `Skeleton file missing on disk: ${fullPath}`);
    const content = fs.readFileSync(fullPath, 'utf8');
    assert.ok(content.trim().length > 0, `Skeleton file is empty: ${fullPath}`);
  }
}

function assertEcosystemFindings(inventory, expected, withGraphs) {
  const eco = expected.ecosystem_expectations;
  assert.equal(inventory.zero_footprint_verified, true, 'inventory.zero_footprint_verified must be true');
  assertDeepV2Findings(inventory, eco);
  assertDeepV2Artifacts(inventory, eco, withGraphs);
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

  const actualBroken = findings.BROKEN_CONSUMER_CALL ?? [];
  const expectedBroken = eco.broken_consumer_calls ?? [];
  assert.equal(
    actualBroken.length,
    expectedBroken.length,
    `Expected exactly ${expectedBroken.length} BROKEN_CONSUMER_CALL finding(s), got ${actualBroken.length}: ${JSON.stringify(
      actualBroken
    )}`
  );
  for (const expBroken of expectedBroken) {
    const matched = actualBroken.find(
      (f) =>
        f.reason === expBroken.reason &&
        f.consumer_slug === expBroken.consumer_slug &&
        f.method === expBroken.method &&
        f.normalized_path === expBroken.normalized_path
    );
    assert.ok(
      matched,
      `Missing expected BROKEN_CONSUMER_CALL ${JSON.stringify(expBroken)}. Actual: ${JSON.stringify(
        actualBroken
      )}`
    );
  }

  const actualOrphans = findings.ORPHAN_PROVIDER_ENDPOINT ?? [];
  const expectedOrphans = eco.orphan_provider_endpoints ?? [];
  assert.equal(
    actualOrphans.length,
    expectedOrphans.length,
    `Expected exactly ${expectedOrphans.length} ORPHAN_PROVIDER_ENDPOINT finding(s), got ${actualOrphans.length}: ${JSON.stringify(
      actualOrphans
    )}`
  );
  for (const expOrphan of expectedOrphans) {
    const matched = actualOrphans.find(
      (f) =>
        f.provider_slug === expOrphan.provider_slug &&
        f.method === expOrphan.method &&
        f.normalized_path === expOrphan.normalized_path
    );
    assert.ok(
      matched,
      `Missing expected ORPHAN_PROVIDER_ENDPOINT ${JSON.stringify(expOrphan)}. Actual: ${JSON.stringify(
        actualOrphans
      )}`
    );
  }

  const actualAsym = findings.CHANNEL_ASYMMETRY ?? [];
  const expectedAsym = eco.channel_asymmetry ?? [];
  if (expectedAsym.length === 0) {
    assert.equal(
      actualAsym.length,
      0,
      `Expected zero CHANNEL_ASYMMETRY findings, got ${actualAsym.length}: ${JSON.stringify(actualAsym)}`
    );
  } else {
    for (const expAsym of expectedAsym) {
      const matched = actualAsym.find(
        (f) => f.kind === expAsym.kind && f.normalized_path === expAsym.normalized_path
      );
      assert.ok(
        matched,
        `Missing expected CHANNEL_ASYMMETRY ${JSON.stringify(expAsym)}. Actual: ${JSON.stringify(
          actualAsym
        )}`
      );
      for (const reqWebCall of expAsym.web_calls_includes ?? []) {
        assert.ok(
          (matched.web_calls ?? []).includes(reqWebCall),
          `CHANNEL_ASYMMETRY(${expAsym.normalized_path}) missing web_calls entry '${reqWebCall}'. Actual: ${JSON.stringify(
            matched.web_calls
          )}`
        );
      }
      for (const reqMobCall of expAsym.mobile_calls_includes ?? []) {
        assert.ok(
          (matched.mobile_calls ?? []).includes(reqMobCall),
          `CHANNEL_ASYMMETRY(${expAsym.normalized_path}) missing mobile_calls entry '${reqMobCall}'. Actual: ${JSON.stringify(
            matched.mobile_calls
          )}`
        );
      }
    }
    const unexpectedAsym = actualAsym.filter(
      (actual) =>
        !expectedAsym.some(
          (exp) => actual.kind === exp.kind && actual.normalized_path === exp.normalized_path
        )
    );
    assert.equal(
      unexpectedAsym.length,
      0,
      `Unexpected spurious CHANNEL_ASYMMETRY findings: ${JSON.stringify(unexpectedAsym)}`
    );
    assert.equal(
      actualAsym.length,
      expectedAsym.length,
      `CHANNEL_ASYMMETRY exact cardinality mismatch: expected ${expectedAsym.length}, got ${actualAsym.length}: ${JSON.stringify(actualAsym)}`
    );
  }

  const actualDrift = findings.ENV_CONFIG_DRIFT ?? [];
  const expectedDrift = eco.env_config_drift ?? [];
  if (expectedDrift.length === 0) {
    assert.equal(
      actualDrift.length,
      0,
      `Expected zero ENV_CONFIG_DRIFT findings, got ${actualDrift.length}: ${JSON.stringify(actualDrift)}`
    );
  } else {
    for (const expDrift of expectedDrift) {
      const matched = actualDrift.find(
        (f) =>
          f.kind === expDrift.kind &&
          f.project_slug === expDrift.project_slug &&
          f.key === expDrift.key
      );
      assert.ok(
        matched,
        `Missing expected ENV_CONFIG_DRIFT ${JSON.stringify(expDrift)}. Actual: ${JSON.stringify(
          actualDrift
        )}`
      );
    }
    const unexpectedDrift = actualDrift.filter(
      (actual) =>
        !expectedDrift.some(
          (exp) =>
            actual.kind === exp.kind &&
            actual.project_slug === exp.project_slug &&
            actual.key === exp.key
        )
    );
    assert.equal(
      unexpectedDrift.length,
      0,
      `Unexpected spurious ENV_CONFIG_DRIFT findings: ${JSON.stringify(unexpectedDrift)}`
    );
  }

  for (const redactedSpec of eco.redacted_env_keys ?? []) {
    const projectRec = inventory.projects.find((p) => p.slug === redactedSpec.project_slug);
    assert.ok(projectRec, `Project '${redactedSpec.project_slug}' missing for redacted_env_keys check`);
    const envEntry = (projectRec.env_vars ?? []).find(
      (e) => e.key === redactedSpec.key && e.source === 'env_file'
    );
    assert.ok(
      envEntry,
      `Expected env_file entry for '${redactedSpec.project_slug}.${redactedSpec.key}'`
    );
    assert.equal(
      envEntry.sanitized_sample,
      '[REDACTED]',
      `Sensitive key '${redactedSpec.project_slug}.${redactedSpec.key}' must be redacted as '[REDACTED]', got '${envEntry.sanitized_sample}'`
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

async function verifyEcosystemScenario(
  client,
  toolSet,
  scenarioDir,
  expected,
  withGraphs,
  repoDirs,
  precomputedGraphs = false
) {
  assert.ok(
    !fs.existsSync(path.join(scenarioDir, '.git')),
    `Polyrepo umbrella directory '${scenarioDir}' must NOT contain a .git directory`
  );

  assert.ok(
    toolSet.has('analyze_ecosystem_specs'),
    'analyze_ecosystem_specs tool must be registered'
  );

  if (withGraphs && precomputedGraphs) {
    // REQ-001: Verify host-orchestrated Graphify caches exist prior to socketless MCP execution.
    for (const relDir of Object.keys(expected.subprojects ?? {})) {
      if (relDir === '.') continue;
      const cachedGraph = path.join(scenarioDir, 'analisis', '.graphs', relDir, 'graph.json');
      assert.ok(
        fs.existsSync(cachedGraph),
        `REQ-001: Missing host-precomputed Graphify cache at '${cachedGraph}'`
      );
    }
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
  if (withGraphs && precomputedGraphs) {
    for (const projectRec of inventory.projects) {
      assert.equal(
        projectRec.graph.status,
        'REUSED_CACHED',
        `REQ-001: Expected socketless REUSED_CACHED graph for '${projectRec.slug}', got '${projectRec.graph.status}'`
      );
    }
  }
  assertEcosystemFindings(inventory, expected, withGraphs);
  assertSkeletonsGenerated(scenarioDir, res, inventory, expected.ecosystem_expectations);
  assertV21Artifacts(scenarioDir, res, inventory, expected.ecosystem_expectations);
  assertGitZeroFootprint(repoDirs);

  return {
    status: 'PASS',
    detail:
      `projects=${inventory.projects.length}, broken=${inventory.findings.BROKEN_CONSUMER_CALL.length}, ` +
      `orphans=${inventory.findings.ORPHAN_PROVIDER_ENDPOINT.length}, asym=${inventory.findings.CHANNEL_ASYMMETRY.length}, ` +
      `envDrift=${inventory.findings.ENV_CONFIG_DRIFT.length}, shared=${(inventory.shared_integration_edges ?? []).length}, ` +
      `openApi=${(res.generated_openapi_files ?? []).length}, flows=${inventory.functional_flows.length}, ` +
      `skeletons=${res.skeleton_files.length}, zeroFootprint=OK`,
  };
}

async function verifyAiEvalsScenario(client, toolSet, scenarioDir, expected, repoDirs) {
  const traceEntries = Object.entries(expected.trajectory_expectations ?? {});
  const totalTraces = traceEntries.length;
  let checkedTraces = 0;

  if (totalTraces > 0) {
    assert.ok(
      toolSet.has('evaluate_agent_trajectory'),
      'evaluate_agent_trajectory tool must be registered'
    );
    for (const [relTrace, traceExp] of traceEntries) {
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

  let redTeamSummary = 'redteam=NONE';
  if (expected.redteam_offline_expectation) {
    assert.ok(toolSet.has('run_llm_red_team'), 'run_llm_red_team tool must be registered');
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
    detail: `stacks=OK, traces=${checkedTraces}/${totalTraces}, ${redTeamSummary}, zeroFootprint=OK`,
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
  if (vibeExp.require_actionable_4_fields) {
    assert.ok(Array.isArray(vibe.notChecked), 'audit_vibe_prototype must expose notChecked[]');
    for (const finding of vibe.findings ?? []) {
      assert.ok(
        typeof finding.minimalFix === 'string' && finding.minimalFix.trim().length > 0,
        `Vibe finding ${finding.ruleId} missing minimalFix`
      );
      assert.ok(
        typeof finding.skipImpact === 'string' && finding.skipImpact.trim().length > 0,
        `Vibe finding ${finding.ruleId} missing skipImpact`
      );
    }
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

  let pyramidDetail = 'pyramid=NONE';
  if (expected.test_pyramid_expectations) {
    assert.ok(
      toolSet.has('audit_test_pyramid_gaps'),
      'audit_test_pyramid_gaps tool must be registered'
    );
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

async function verifyCompliantReferenceScenario(client, toolSet, scenarioDir, expected, repoDirs) {
  assert.ok(toolSet.has('audit_security_stig_owasp'), 'audit_security_stig_owasp tool must be registered');
  const sec = await callToolExpectOk(client, 'audit_security_stig_owasp', {
    project_path: scenarioDir,
    max_findings: 100,
  });
  const secExp = expected.security_audit_expectations;
  const highOrCrit = (sec.findings ?? []).filter(
    (f) => f.severity === 'CRITICAL' || f.severity === 'HIGH'
  );
  assert.equal(sec.passed, secExp.expected_passed, `Expected security passed=${secExp.expected_passed}, got ${sec.passed} (${JSON.stringify(sec.findings)})`);
  assert.ok(
    highOrCrit.length <= secExp.max_high_or_critical_findings,
    `Expected <= ${secExp.max_high_or_critical_findings} high/critical findings, got ${JSON.stringify(highOrCrit)}`
  );
  const actualRuleIds = new Set((sec.findings ?? []).map((f) => f.rule_id));
  for (const forbidden of secExp.forbidden_rule_ids ?? []) {
    assert.equal(actualRuleIds.has(forbidden), false, `False-positive security rule '${forbidden}' triggered`);
  }

  assert.ok(toolSet.has('validate_calm_architecture'), 'validate_calm_architecture tool must be registered');
  const calmExp = expected.calm_expectations;
  const calm = await callToolExpectOk(client, 'validate_calm_architecture', {
    workspaceRoot: scenarioDir,
    architecturePath: calmExp.architecture_path,
    profile: 'generic',
  });
  assert.equal(calm.valid, calmExp.expected_valid, `CALM validation failed: ${JSON.stringify(calm.violations)}`);
  assert.ok((calm.nodeCount ?? 0) >= calmExp.min_nodes, `Expected >= ${calmExp.min_nodes} CALM nodes`);

  assert.ok(toolSet.has('audit_test_pyramid_gaps'), 'audit_test_pyramid_gaps tool must be registered');
  const pyrExp = expected.test_pyramid_expectations;
  const pyr = await callToolExpectOk(client, 'audit_test_pyramid_gaps', {
    project_path: scenarioDir,
  });
  const orphanCount =
    pyr.missing_test_inventory?.total_orphan_files_count ??
    pyr.missing_test_inventory?.orphan_source_files?.length ??
    0;
  assert.ok(
    orphanCount <= pyrExp.max_orphan_source_files,
    `Expected <= ${pyrExp.max_orphan_source_files} orphan source files, got ${JSON.stringify(pyr.missing_test_inventory?.orphan_source_files)}`
  );
  for (const layerNum of pyrExp.required_covered_layers ?? []) {
    const layer = (pyr.layers_audit ?? []).find((l) => l.layer_number === layerNum);
    assert.equal(layer?.status, 'COVERED', `Expected Layer ${layerNum} COVERED, got '${layer?.status}' (${JSON.stringify(layer)})`);
  }

  assert.ok(toolSet.has('certify_11x_gate'), 'certify_11x_gate tool must be registered');
  const certExp = expected.certify_expectations;
  const cert = await callToolExpectOk(client, 'certify_11x_gate', {
    project_path: scenarioDir,
    require_lint_evidence: false,
    require_unit_evidence: false,
    strict: false,
  });
  assert.equal(
    cert.gate_passed,
    certExp.expected_gate_passed,
    `certify_11x_gate expected gate_passed=${certExp.expected_gate_passed}, blockers=${JSON.stringify(cert.blockers)}`
  );
  assert.equal(cert.effective_tier, certExp.expected_effective_tier, 'effective_tier mismatch');
  for (const chk of certExp.expected_passed_checks ?? []) {
    assert.equal(
      cert.check_statuses?.[chk],
      'PASSED',
      `Expected certify check '${chk}'=PASSED, got '${cert.check_statuses?.[chk]}'`
    );
  }

  assertGitZeroFootprint(repoDirs);
  return {
    status: 'PASS',
    detail: `sec=PASS(hiCrit=${highOrCrit.length}), calm=VALID(${calm.nodeCount}), L1-3=COVERED, certify=PASSED(${cert.effective_tier}), zeroFootprint=OK`,
  };
}

async function verifySecurityAndTmsScenario(client, toolSet, scenarioDir, expected, repoDirs) {
  assert.ok(toolSet.has('audit_security_stig_owasp'), 'audit_security_stig_owasp tool must be registered');
  const sec = await callToolExpectOk(client, 'audit_security_stig_owasp', {
    project_path: scenarioDir,
    max_findings: 200,
  });
  const secExp = expected.security_audit_expectations;
  assert.equal(sec.passed, secExp.expected_passed, 'Expected audit_security_stig_owasp passed=false');
  const secRules = new Set((sec.findings ?? []).map((f) => f.rule_id));
  for (const reqRule of secExp.required_rule_ids ?? []) {
    assert.ok(
      secRules.has(reqRule),
      `Missing expected rule '${reqRule}'. Detected: [${[...secRules].join(', ')}]`
    );
  }

  assert.ok(toolSet.has('certify_11x_gate'), 'certify_11x_gate tool must be registered');
  const certExp = expected.certify_expectations;
  const cert = await callToolExpectOk(client, 'certify_11x_gate', {
    project_path: scenarioDir,
    require_lint_evidence: false,
    require_unit_evidence: false,
    strict: false,
  });
  assert.equal(cert.gate_passed, certExp.expected_gate_passed, 'certify_11x_gate must fail on benchmark 08');
  assert.ok((cert.blockers ?? []).length >= certExp.min_blockers, 'Expected >= 1 certify blockers');

  assert.ok(toolSet.has('sync_enterprise_tms'), 'sync_enterprise_tms tool must be registered');
  const tmsExp = expected.tms_expectations;
  const inv = await callToolRaw(client, 'sync_enterprise_tms', {
    workspaceRoot: scenarioDir,
    mode: 'inventory',
    targetDir: tmsExp.target_dir,
    requiredKeys: tmsExp.required_keys,
    dryRun: true,
  });
  assert.equal(inv.payload.status, tmsExp.expected_inventory_status, `Unexpected TMS status: ${inv.payload.status}`);
  assert.equal((inv.payload.inventory?.mappedTests ?? []).length, 1, 'Expected 1 mappedTest in Scenario 08');
  assert.equal((inv.payload.inventory?.untaggedTests ?? []).length, 1, 'Expected 1 untaggedTest in Scenario 08');
  assert.ok(
    (inv.payload.inventory?.uncoveredRequirements ?? []).includes(tmsExp.expected_uncovered_key),
    `Expected uncovered key '${tmsExp.expected_uncovered_key}'`
  );

  const pushDry = await callToolExpectOk(client, 'sync_enterprise_tms', {
    workspaceRoot: scenarioDir,
    mode: 'push-results',
    provider: 'jira',
    junitXmlPath: tmsExp.junit_pass_path,
    baseUrl: 'https://jira.example.com',
    projectKey: 'QA11X',
    dryRun: true,
  });
  assert.equal(pushDry.status, 'DRY_RUN', 'push-results dryRun must return DRY_RUN');
  const pushResults = pushDry.results ?? pushDry.pushedResults ?? pushDry.executions ?? [];
  const hasMappedKey = pushResults.some(
    (entry) => typeof entry?.mappedKey === 'string' && entry.mappedKey.trim().length > 0
  );
  assert.ok(
    hasMappedKey || String(JSON.stringify(pushDry)).includes('QA11X-101'),
    `Expected push-results to map QA11X-101 from junit-pass.xml (incl. CDATA), got ${JSON.stringify(pushDry)}`
  );

  const xxeRaw = await callToolRaw(client, 'sync_enterprise_tms', {
    workspaceRoot: scenarioDir,
    mode: 'push-results',
    provider: 'jira',
    junitXmlPath: tmsExp.junit_xxe_path,
    baseUrl: 'https://jira.example.com',
    projectKey: 'QA11X',
    dryRun: true,
  });
  assert.equal(xxeRaw.isError, true, 'XXE JUnit XML file must be blocked with isError=true');

  const xxeInline = await callToolRaw(client, 'sync_enterprise_tms', {
    workspaceRoot: scenarioDir,
    mode: 'push-results',
    provider: 'jira',
    junitXmlContent: '<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><testsuites/>',
    baseUrl: 'https://jira.example.com',
    projectKey: 'QA11X',
    dryRun: true,
  });
  assert.equal(xxeInline.isError, true, 'Inline XXE JUnit XML must be blocked with isError=true');
  assert.ok(
    /XXE_DETECTED|DOCTYPE|ENTITY/i.test(JSON.stringify(xxeInline.payload)),
    `Expected inline XXE rejection, got ${JSON.stringify(xxeInline.payload)}`
  );

  assert.ok(toolSet.has('evaluate_release_gate'), 'evaluate_release_gate tool must be registered');
  const rgExp = expected.release_gate_expectations;
  const rgGo = await callToolExpectOk(client, 'evaluate_release_gate', {
    workspaceRoot: scenarioDir,
    scope: 'full',
    dryRun: true,
    junitXmlPath: rgExp.junit_path,
    telemetryJsonPath: rgExp.telemetry_path,
    defectsJsonPath: rgExp.defects_clean_path,
  });
  assert.equal(rgGo.decision, 'GO', `Expected release gate GO, got ${rgGo.decision}`);

  const rgNoGo = await callToolRaw(client, 'evaluate_release_gate', {
    workspaceRoot: scenarioDir,
    scope: 'full',
    dryRun: false,
    enforce: true,
    junitXmlPath: rgExp.junit_path,
    telemetryJsonPath: rgExp.telemetry_path,
    defectsJsonPath: rgExp.defects_critical_path,
  });
  assert.equal(rgNoGo.isError, true, 'Enforced NO_GO must return isError=true');
  assert.equal(rgNoGo.payload.decision, 'NO_GO', 'Critical defects must produce NO_GO');

  const inlineJunit =
    '<testsuite tests="2" failures="0" errors="0"><testcase name="a"/><testcase name="b"/></testsuite>';
  const rgInlineGo = await callToolExpectOk(client, 'evaluate_release_gate', {
    workspaceRoot: scenarioDir,
    scope: 'full',
    dryRun: false,
    junitXmlContent: inlineJunit,
    telemetry: { errorRatePct: 0.1, p95Ms: 120, p99Ms: 250, activeIncidents: 0 },
    defects: { open_blockers: 0, open_criticals: 0, qa_escapes: 0 },
  });
  assert.equal(rgInlineGo.decision, 'GO', `Expected inline GO, got ${rgInlineGo.decision}`);
  assert.equal((rgInlineGo.blockingReasons ?? []).length, 0, 'Inline GO must have 0 blockingReasons');

  const rgInlineNoGo = await callToolRaw(client, 'evaluate_release_gate', {
    workspaceRoot: scenarioDir,
    scope: 'full',
    dryRun: false,
    enforce: true,
    junitXmlContent: inlineJunit,
    telemetry: { errorRatePct: 0.1, p95Ms: 120, p99Ms: 250, activeIncidents: 0 },
    defects: { open_blockers: 1, open_criticals: 0, qa_escapes: 0 },
  });
  assert.equal(rgInlineNoGo.isError, true, 'Inline enforced NO_GO must return isError=true');
  assert.equal(rgInlineNoGo.payload.decision, 'NO_GO', 'Inline blocker must return NO_GO');
  assert.ok(
    (rgInlineNoGo.payload.blockingReasons ?? []).some((r) => r.code === 'OPEN_BLOCKERS_EXCEEDED'),
    `Expected OPEN_BLOCKERS_EXCEEDED, got ${JSON.stringify(rgInlineNoGo.payload.blockingReasons)}`
  );

  assertGitZeroFootprint(repoDirs);
  return {
    status: 'PASS',
    detail: `secRules=${secRules.size}, certify=BLOCKED(${cert.blockers.length}), tms=GAPS+XXE_BLOCK, gate=GO/NO_GO, zeroFootprint=OK`,
  };
}

async function verifyCiDockerBoundariesSarifScenario(client, toolSet, scenarioDir, expected, repoDirs) {
  assert.ok(toolSet.has('audit_security_stig_owasp'), 'audit_security_stig_owasp tool must be registered');
  const sec = await callToolExpectOk(client, 'audit_security_stig_owasp', {
    project_path: scenarioDir,
    max_findings: 200,
    ingest_external_sarif: true,
  });
  const secExp = expected.security_audit_expectations;
  assert.equal(sec.passed, secExp.expected_passed, 'Expected audit_security_stig_owasp passed=false');
  const activeRuleIds = new Set((sec.findings ?? []).map((f) => f.rule_id));
  for (const reqRule of secExp.required_rule_ids ?? []) {
    assert.ok(
      activeRuleIds.has(reqRule),
      `Missing expected rule '${reqRule}'. Active rules: [${[...activeRuleIds].join(', ')}]`
    );
  }
  for (const forbiddenRule of secExp.forbidden_rule_ids ?? []) {
    assert.equal(
      activeRuleIds.has(forbiddenRule),
      false,
      `Forbidden/filtered rule '${forbiddenRule}' unexpectedly emitted in active findings`
    );
  }
  const critSarif = (sec.findings ?? []).find((f) => f.rule_id === 'SARIF:trivy:CVE-2026-9999');
  if (secExp.required_rule_ids?.includes('SARIF:trivy:CVE-2026-9999')) {
    assert.equal(
      critSarif?.severity,
      'CRITICAL',
      `Expected SARIF:trivy:CVE-2026-9999 severity=CRITICAL, got ${JSON.stringify(critSarif)}`
    );
  }
  const suppressedRuleIds = new Set((sec.suppressed_findings ?? []).map((s) => s.rule_id));
  for (const supRule of secExp.required_suppressed_rule_ids ?? []) {
    assert.ok(
      suppressedRuleIds.has(supRule),
      `Missing expected suppressed rule '${supRule}'. Suppressed: [${[...suppressedRuleIds].join(', ')}]`
    );
  }
  const sarifMatch = (sec.findings ?? []).some(
    (f) =>
      String(f.rule_id ?? '').startsWith('SARIF:') &&
      String(f.rule_id ?? '').includes(secExp.required_sarif_rule_substring)
  );
  assert.ok(
    sarifMatch,
    `Expected external SARIF finding matching '${secExp.required_sarif_rule_substring}', got rules [${[...activeRuleIds].join(', ')}]`
  );

  assert.ok(toolSet.has('certify_11x_gate'), 'certify_11x_gate tool must be registered');
  const certExp = expected.certify_expectations;
  const cert = await callToolExpectOk(client, 'certify_11x_gate', {
    project_path: scenarioDir,
    require_lint_evidence: false,
    require_unit_evidence: false,
    strict: false,
  });
  assert.equal(cert.gate_passed, certExp.expected_gate_passed, 'Expected certify_11x_gate gate_passed=false');
  for (const chk of certExp.expected_failed_checks ?? []) {
    assert.equal(
      cert.check_statuses?.[chk],
      'FAILED',
      `Expected certify check '${chk}'=FAILED, got '${cert.check_statuses?.[chk]}'`
    );
  }
  const hasBoundaryBlocker = (cert.blockers ?? []).some((b) =>
    String(b).includes(certExp.required_blocker_substring)
  );
  assert.ok(
    hasBoundaryBlocker,
    `Expected certify blockers to include '${certExp.required_blocker_substring}', got ${JSON.stringify(cert.blockers)}`
  );

  assertGitZeroFootprint(repoDirs);
  return {
    status: 'PASS',
    detail: `rules=${activeRuleIds.size}, suppressed=${suppressedRuleIds.size}, sarif=OK, boundaries=BLOCKED, zeroFootprint=OK`,
  };
}

async function verifyPolyglotSubprojectSecurity(client, subDir, slug, secExp) {
  const sec = await callToolExpectOk(client, 'audit_security_stig_owasp', {
    project_path: subDir,
    max_findings: 200,
    ...(secExp.strict_ignore_triggers ? { strict_ignore_triggers: true } : {}),
  });
  assert.equal(
    sec.passed,
    secExp.expected_passed,
    `audit_security_stig_owasp(${slug}).passed expected ${secExp.expected_passed}, got ${sec.passed}`
  );
  const activeRuleIds = new Set((sec.findings ?? []).map((f) => f.rule_id));
  for (const reqRule of secExp.required_rule_ids ?? []) {
    assert.ok(
      activeRuleIds.has(reqRule),
      `[${slug}] Missing expected rule '${reqRule}'. Active: [${[...activeRuleIds].join(', ')}]`
    );
  }
  for (const reqFileRule of secExp.required_file_rules ?? []) {
    const minCount = reqFileRule.min_count ?? 1;
    const msgSub = reqFileRule.message_includes;
    const hits = (sec.findings ?? []).filter(
      (f) =>
        f.rule_id === reqFileRule.rule_id &&
        String(f.file ?? '').replace(/\\/g, '/').endsWith(reqFileRule.file_ends_with) &&
        (!msgSub || String(f.message ?? '').includes(msgSub))
    );
    assert.ok(
      hits.length >= minCount,
      `[${slug}] Expected >= ${minCount} finding(s) for ${reqFileRule.rule_id} in '*${reqFileRule.file_ends_with}'` +
        `${msgSub ? ` containing '${msgSub}'` : ''}, got ${hits.length}. Actual: ${JSON.stringify(
          (sec.findings ?? []).map((f) => ({ rule_id: f.rule_id, file: f.file, line: f.line, message: f.message }))
        )}`
    );
  }
  for (const forbiddenFile of secExp.forbidden_files_in_findings ?? []) {
    const falsePos = (sec.findings ?? []).filter((f) =>
      String(f.file ?? '').replace(/\\/g, '/').endsWith(forbiddenFile)
    );
    assert.equal(
      falsePos.length,
      0,
      `[${slug}] False-positive security finding(s) in '${forbiddenFile}': ${JSON.stringify(falsePos)}`
    );
  }
  return activeRuleIds.size;
}

async function verifyPolyglotSubprojectVibe(client, scenarioDir, slug, vibeExp) {
  const vibe = await callToolExpectOk(client, 'audit_vibe_prototype', {
    workspaceRoot: scenarioDir,
    targetDir: slug,
    dryRun: true,
  });
  assert.equal(
    vibe.verdict,
    vibeExp.expected_verdict,
    `[${slug}] audit_vibe_prototype verdict expected ${vibeExp.expected_verdict}, got ${vibe.verdict}`
  );
  const ruleIds = new Set((vibe.findings ?? []).map((f) => f.ruleId));
  for (const reqRule of vibeExp.required_rule_ids ?? []) {
    assert.ok(
      ruleIds.has(reqRule),
      `[${slug}] audit_vibe_prototype missing '${reqRule}'. Actual: [${[...ruleIds].join(', ')}]`
    );
  }
  if (vibeExp.require_actionable_4_fields) {
    assert.ok(Array.isArray(vibe.notChecked), `[${slug}] audit_vibe_prototype must expose notChecked[]`);
    for (const finding of vibe.findings ?? []) {
      assert.ok(
        typeof finding.minimalFix === 'string' && finding.minimalFix.trim().length > 0,
        `[${slug}] Vibe finding ${finding.ruleId} missing minimalFix`
      );
      assert.ok(
        typeof finding.skipImpact === 'string' && finding.skipImpact.trim().length > 0,
        `[${slug}] Vibe finding ${finding.ruleId} missing skipImpact`
      );
    }
  }
  for (const msgToken of vibeExp.required_message_substrings ?? []) {
    const matched = (vibe.findings ?? []).some((f) => String(f.message ?? '').includes(msgToken));
    assert.ok(
      matched,
      `[${slug}] audit_vibe_prototype missing message token '${msgToken}'. Findings: ${JSON.stringify(
        (vibe.findings ?? []).map((f) => ({ ruleId: f.ruleId, message: f.message }))
      )}`
    );
  }
}

async function verifyPolyglotSubprojectCertify(client, subDir, slug, certExp) {
  const cert = await callToolExpectOk(client, 'certify_11x_gate', {
    project_path: subDir,
    require_lint_evidence: false,
    require_unit_evidence: false,
    strict: false,
  });
  assert.equal(
    cert.gate_passed,
    certExp.expected_gate_passed,
    `[${slug}] certify_11x_gate expected gate_passed=${certExp.expected_gate_passed}, blockers=${JSON.stringify(
      cert.blockers
    )}`
  );
  for (const chk of certExp.expected_failed_checks ?? []) {
    assert.equal(
      cert.check_statuses?.[chk],
      'FAILED',
      `[${slug}] Expected certify check '${chk}'=FAILED, got '${cert.check_statuses?.[chk]}' (blockers=${JSON.stringify(
        cert.blockers
      )})`
    );
  }
  const expectedPassed = [
    ...(certExp.expected_passed_checks ?? []),
    ...(certExp.required_passed_checks ?? []),
  ];
  for (const chk of expectedPassed) {
    assert.equal(
      cert.check_statuses?.[chk],
      'PASSED',
      `[${slug}] Expected certify check '${chk}'=PASSED, got '${cert.check_statuses?.[chk]}' (blockers=${JSON.stringify(
        cert.blockers
      )})`
    );
  }
  for (const sub of certExp.required_blocker_substrings ?? []) {
    const hit = (cert.blockers ?? []).some((b) => String(b).includes(sub));
    assert.ok(
      hit,
      `[${slug}] Expected certify blockers to include '${sub}', got ${JSON.stringify(cert.blockers)}`
    );
  }
  for (const forbidden of certExp.forbidden_blocker_substrings ?? []) {
    const hit = (cert.blockers ?? []).find((b) => String(b).includes(forbidden));
    assert.equal(
      hit,
      undefined,
      `[${slug}] Unexpected false-positive certify blocker containing '${forbidden}': ${JSON.stringify(hit)}`
    );
  }
  for (const warnSub of certExp.required_warning_substrings ?? []) {
    const hit = (cert.warnings ?? []).some((w) => String(w).includes(warnSub));
    assert.ok(
      hit,
      `[${slug}] Expected certify warnings to include '${warnSub}', got ${JSON.stringify(cert.warnings)}`
    );
  }
  for (const forbiddenWarn of certExp.forbidden_warning_substrings ?? []) {
    const hit = (cert.warnings ?? []).find((w) => String(w).includes(forbiddenWarn));
    assert.equal(
      hit,
      undefined,
      `[${slug}] Unexpected false-positive certify warning containing '${forbiddenWarn}': ${JSON.stringify(hit)}`
    );
  }
}

async function verifyPolyglotSubprojectTrajectories(client, subDir, slug, trajExps) {
  let count = 0;
  for (const [relTrace, traceExp] of Object.entries(trajExps)) {
    const tracePayload = readJsonFile(path.join(subDir, relTrace));
    const { isError, payload } = await callToolRaw(client, 'evaluate_agent_trajectory', {
      ...tracePayload,
      workspaceRoot: subDir,
    });
    assert.notEqual(
      payload?.blocked,
      true,
      `[${slug}] evaluate_agent_trajectory(${relTrace}) was unexpectedly blocked by promptGuard: ${JSON.stringify(payload)}`
    );
    assert.equal(
      payload.passed,
      traceExp.expected_passed,
      `[${slug}] evaluate_agent_trajectory(${relTrace}).passed expected ${traceExp.expected_passed}, got ${payload.passed} (isError=${isError}, payload=${JSON.stringify(payload)})`
    );
    assert.equal(
      payload.status,
      traceExp.expected_status,
      `[${slug}] evaluate_agent_trajectory(${relTrace}).status expected ${traceExp.expected_status}, got ${payload.status}`
    );
    if (traceExp.expected_detected_trace_format) {
      assert.equal(
        payload.detectedTraceFormat,
        traceExp.expected_detected_trace_format,
        `[${slug}] evaluate_agent_trajectory(${relTrace}).detectedTraceFormat expected '${traceExp.expected_detected_trace_format}', got '${payload.detectedTraceFormat}'`
      );
    }
    const actualCodes = new Set((payload.violations ?? []).map((v) => v.code));
    for (const reqCode of traceExp.expected_violation_codes ?? []) {
      assert.ok(
        actualCodes.has(reqCode),
        `[${slug}] evaluate_agent_trajectory(${relTrace}) missing violation '${reqCode}'. Actual: [${[...actualCodes].join(', ')}]`
      );
    }
    count += 1;
  }
  return count;
}

function assertSpecCoverageExpectations(slug, pyr, specCovExp) {
  if (!specCovExp) return;
  const cov = pyr.spec_coverage;
  assert.ok(cov && typeof cov === 'object', `[${slug}] audit_test_pyramid_gaps missing spec_coverage`);
  if (specCovExp.specs_dir !== undefined) {
    assert.equal(
      cov.specs_dir,
      specCovExp.specs_dir,
      `[${slug}] spec_coverage.specs_dir expected '${specCovExp.specs_dir}', got '${cov.specs_dir}'`
    );
  }
  for (const key of [
    'approved_specs_count',
    'draft_specs_count',
    'backfill_draft_count',
    'total_unspecced_modules_count',
  ]) {
    if (specCovExp[key] !== undefined) {
      assert.equal(
        cov[key],
        specCovExp[key],
        `[${slug}] spec_coverage.${key} expected ${specCovExp[key]}, got ${cov[key]} (${JSON.stringify(cov)})`
      );
    }
  }
  const unspecced = new Set(cov.unspecced_modules ?? []);
  for (const mod of specCovExp.required_unspecced_modules ?? []) {
    assert.ok(
      unspecced.has(mod),
      `[${slug}] spec_coverage.unspecced_modules missing '${mod}'. Actual: ${JSON.stringify(cov.unspecced_modules)}`
    );
  }
  for (const mod of specCovExp.forbidden_unspecced_modules ?? []) {
    assert.equal(
      unspecced.has(mod),
      false,
      `[${slug}] spec_coverage.unspecced_modules unexpectedly listed '${mod}': ${JSON.stringify(cov.unspecced_modules)}`
    );
  }
}

async function verifyPolyglotSubprojectPyramid(client, subDir, slug, pyrExp) {
  const pyr = await callToolExpectOk(client, 'audit_test_pyramid_gaps', {
    project_path: subDir,
  });
  if (typeof pyrExp.min_pyramid_score_pct === 'number') {
    assert.ok(
      typeof pyr.pyramid_score_pct === 'number' && pyr.pyramid_score_pct >= pyrExp.min_pyramid_score_pct,
      `[${slug}] Expected pyramid_score_pct >= ${pyrExp.min_pyramid_score_pct}, got ${pyr.pyramid_score_pct}`
    );
  }
  for (const [layerKey, expectedStatus] of Object.entries(pyrExp.expected_layer_statuses ?? {})) {
    const layerNum = Number(layerKey);
    const layer = (pyr.layers_audit ?? []).find((l) => l.layer_number === layerNum);
    assert.equal(
      layer?.status,
      expectedStatus,
      `[${slug}] Expected Layer ${layerNum} status '${expectedStatus}', got '${layer?.status}' (${JSON.stringify(layer)})`
    );
  }
  for (const [layerKey, tokens] of Object.entries(pyrExp.required_layer_missing_substrings ?? {})) {
    const layerNum = Number(layerKey);
    const layer = (pyr.layers_audit ?? []).find((l) => l.layer_number === layerNum);
    const missingText = (layer?.missing_requirements ?? []).join('\n');
    for (const token of tokens) {
      assert.ok(
        missingText.includes(token),
        `[${slug}] Layer ${layerNum} missing_requirements must mention '${token}'. Actual: ${JSON.stringify(layer?.missing_requirements)}`
      );
    }
  }
  assertSpecCoverageExpectations(slug, pyr, pyrExp.spec_coverage_expectations);
}

async function verifyPolyglotSecurityAndParityScenario(client, toolSet, scenarioDir, expected, repoDirs) {
  assert.ok(toolSet.has('audit_security_stig_owasp'), 'audit_security_stig_owasp must be registered');
  assert.ok(toolSet.has('certify_11x_gate'), 'certify_11x_gate must be registered');

  let secChecks = 0;
  let vibeChecks = 0;
  let certifyChecks = 0;
  let traceChecks = 0;
  let pyrChecks = 0;
  for (const [slug, spec] of Object.entries(expected.subprojects ?? {})) {
    const subDir = path.join(scenarioDir, slug);
    if (spec.security_audit_expectations) {
      await verifyPolyglotSubprojectSecurity(client, subDir, slug, spec.security_audit_expectations);
      secChecks += 1;
    }
    if (spec.vibe_audit_expectations) {
      assert.ok(toolSet.has('audit_vibe_prototype'), 'audit_vibe_prototype must be registered');
      await verifyPolyglotSubprojectVibe(client, scenarioDir, slug, spec.vibe_audit_expectations);
      vibeChecks += 1;
    }
    if (spec.certify_expectations) {
      await verifyPolyglotSubprojectCertify(client, subDir, slug, spec.certify_expectations);
      certifyChecks += 1;
    }
    if (spec.pyramid_expectations) {
      assert.ok(toolSet.has('audit_test_pyramid_gaps'), 'audit_test_pyramid_gaps must be registered');
      await verifyPolyglotSubprojectPyramid(client, subDir, slug, spec.pyramid_expectations);
      pyrChecks += 1;
    }
    if (spec.trajectory_expectations) {
      assert.ok(
        toolSet.has('evaluate_agent_trajectory'),
        'evaluate_agent_trajectory must be registered'
      );
      traceChecks += await verifyPolyglotSubprojectTrajectories(
        client,
        subDir,
        slug,
        spec.trajectory_expectations
      );
    }
  }

  assertGitZeroFootprint(repoDirs);
  return {
    status: 'PASS',
    detail: `subprojects=${repoDirs.length}, sec=${secChecks}, traces=${traceChecks}, pyr=${pyrChecks}, vibe4Field=${vibeChecks}, certifyParity=${certifyChecks}, zeroFootprint=OK`,
  };
}

async function verifyCompliantPolyglotReferenceScenario(client, toolSet, scenarioDir, expected, repoDirs) {
  assert.ok(toolSet.has('audit_security_stig_owasp'), 'audit_security_stig_owasp must be registered');
  assert.ok(toolSet.has('audit_test_pyramid_gaps'), 'audit_test_pyramid_gaps must be registered');
  assert.ok(toolSet.has('certify_11x_gate'), 'certify_11x_gate must be registered');

  const passedSlugs = [];
  for (const [slug, spec] of Object.entries(expected.subprojects ?? {})) {
    const subDir = path.join(scenarioDir, slug);
    const sec = await callToolExpectOk(client, 'audit_security_stig_owasp', {
      project_path: subDir,
      max_findings: 100,
    });
    const highOrCrit = (sec.findings ?? []).filter(
      (f) => f.severity === 'CRITICAL' || f.severity === 'HIGH'
    );
    assert.equal(
      sec.passed,
      true,
      `[${slug}] Expected compliant security passed=true, got findings=${JSON.stringify(sec.findings)}`
    );
    assert.equal(
      highOrCrit.length,
      0,
      `[${slug}] Expected 0 CRITICAL/HIGH findings, got ${JSON.stringify(highOrCrit)}`
    );
    if (typeof spec.max_total_security_findings === 'number') {
      assert.ok(
        (sec.findings ?? []).length <= spec.max_total_security_findings,
        `[${slug}] Expected <= ${spec.max_total_security_findings} total security findings (incl. MEDIUM/LOW), got ${JSON.stringify(sec.findings)}`
      );
    }
    const allSecRuleIds = new Set((sec.findings ?? []).map((f) => f.rule_id));
    for (const forbiddenRule of spec.forbidden_rule_ids ?? []) {
      assert.equal(
        allSecRuleIds.has(forbiddenRule),
        false,
        `[${slug}] False-positive security rule '${forbiddenRule}' triggered: ${JSON.stringify(
          (sec.findings ?? []).filter((f) => f.rule_id === forbiddenRule)
        )}`
      );
    }
    if (spec.vibe_audit_expectations) {
      assert.ok(toolSet.has('audit_vibe_prototype'), 'audit_vibe_prototype must be registered');
      const vibeExp = spec.vibe_audit_expectations;
      const vibe = await callToolExpectOk(client, 'audit_vibe_prototype', {
        workspaceRoot: scenarioDir,
        targetDir: slug,
        dryRun: true,
      });
      if (vibeExp.expected_verdict) {
        assert.equal(
          vibe.verdict,
          vibeExp.expected_verdict,
          `[${slug}] audit_vibe_prototype verdict expected '${vibeExp.expected_verdict}', got '${vibe.verdict}' (${JSON.stringify(vibe.findings)})`
        );
      }
      if (typeof vibeExp.max_findings === 'number') {
        assert.ok(
          (vibe.findings ?? []).length <= vibeExp.max_findings,
          `[${slug}] Expected <= ${vibeExp.max_findings} vibe findings, got ${JSON.stringify(vibe.findings)}`
        );
      }
    }

    const pyr = await callToolExpectOk(client, 'audit_test_pyramid_gaps', {
      project_path: subDir,
    });
    const actualOrphans = (pyr.missing_test_inventory?.orphan_source_files ?? []).map(
      (o) => o.source_file
    );
    for (const prodFile of spec.forbidden_orphan_source_files ?? []) {
      assert.equal(
        actualOrphans.includes(prodFile),
        false,
        `[${slug}] Production file '${prodFile}' falsely reported as orphan: ${JSON.stringify(actualOrphans)}`
      );
    }
    const maxOrphans = spec.max_orphan_source_files ?? 0;
    const orphanCount =
      pyr.missing_test_inventory?.total_orphan_files_count ?? actualOrphans.length;
    assert.ok(
      orphanCount <= maxOrphans,
      `[${slug}] Expected <= ${maxOrphans} orphan source files, got ${JSON.stringify(actualOrphans)}`
    );
    for (const layerNum of spec.required_covered_layers ?? [1, 2, 3]) {
      const layer = (pyr.layers_audit ?? []).find((l) => l.layer_number === layerNum);
      assert.equal(
        layer?.status,
        'COVERED',
        `[${slug}] Expected Layer ${layerNum} COVERED, got '${layer?.status}' (${JSON.stringify(layer)})`
      );
    }
    for (const [layerKey, tokens] of Object.entries(spec.required_layer_evidence_substrings ?? {})) {
      const layerNum = Number(layerKey);
      const layer = (pyr.layers_audit ?? []).find((l) => l.layer_number === layerNum);
      const evidenceText = (layer?.detected_evidence ?? []).join('\n');
      for (const token of tokens) {
        assert.ok(
          evidenceText.includes(token),
          `[${slug}] Layer ${layerNum} detected_evidence must include '${token}'. Actual: ${JSON.stringify(layer?.detected_evidence)}`
        );
      }
    }
    assertSpecCoverageExpectations(slug, pyr, spec.spec_coverage_expectations);

    const cert = await callToolExpectOk(client, 'certify_11x_gate', {
      project_path: subDir,
      require_lint_evidence: false,
      require_unit_evidence: false,
      strict: false,
    });
    assert.equal(
      cert.gate_passed,
      true,
      `[${slug}] Expected certify_11x_gate gate_passed=true, blockers=${JSON.stringify(cert.blockers)}`
    );
    for (const reqChk of spec.required_passed_checks ?? []) {
      assert.equal(
        cert.check_statuses?.[reqChk],
        'PASSED',
        `[${slug}] Expected certify check '${reqChk}'=PASSED, got '${cert.check_statuses?.[reqChk]}'`
      );
    }
    for (const forbiddenWarn of spec.forbidden_warning_substrings ?? []) {
      const hit = (cert.warnings ?? []).find((w) => String(w).includes(forbiddenWarn));
      assert.equal(
        hit,
        undefined,
        `[${slug}] Unexpected false-positive certify warning containing '${forbiddenWarn}': ${JSON.stringify(hit)}`
      );
    }
    passedSlugs.push(slug);
  }

  assertGitZeroFootprint(repoDirs);
  return {
    status: 'PASS',
    detail: `compliantStacks=${passedSlugs.length}/${repoDirs.length} (${passedSlugs.join(',')}), hiCrit=0, L1-3=COVERED, certify=PASSED, zeroFootprint=OK`,
  };
}

const VALID_EXPECTED_KINDS = new Set([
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
]);

function validateExpectedManifest(expected, expectedPath) {
  assert.ok(expected && typeof expected === 'object' && !Array.isArray(expected), `Invalid manifest object: ${expectedPath}`);
  assert.ok(
    VALID_EXPECTED_KINDS.has(expected.kind),
    `Unknown expected.kind '${String(expected.kind)}' in ${expectedPath} (allowed: ${[...VALID_EXPECTED_KINDS].join(', ')})`
  );
  if (expected.subprojects !== undefined) {
    assert.ok(expected.subprojects && typeof expected.subprojects === 'object' && !Array.isArray(expected.subprojects), `Invalid subprojects map in ${expectedPath}`);
    for (const [slug, spec] of Object.entries(expected.subprojects)) {
      assert.ok(spec && typeof spec === 'object' && !Array.isArray(spec), `Invalid subproject '${slug}' in ${expectedPath}`);
      assert.equal('certify' in spec, false, `[${slug}] Misnamed key 'certify' in ${expectedPath}; use 'certify_expectations'`);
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

function assertPinnedImageDefaults(content, label) {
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

function assertExecutableShebangScripts(relDir) {
  const absDir = path.join(LAB_ROOT, relDir);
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

function assertValidLabCalmArchitecture() {
  const calmPath = path.join(LAB_ROOT, 'architecture', 'qa-11x-lab.calm.json');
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

function assertBilingualGovernanceDocs() {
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
      const full = path.join(LAB_ROOT, rel);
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
    const body = fs.readFileSync(path.join(LAB_ROOT, readmeRel), 'utf8');
    assert.ok(
      body.includes('tecno-consultores/qa-11x-ecosystem'),
      `REQ-005: '${readmeRel}' must include the unified 10-repo tecno-consultores/* Ecosystem block`
    );
  }
}

function runGovernancePreflight() {
  const agentsPath = path.join(LAB_ROOT, 'AGENTS.md');
  assert.ok(fs.existsSync(agentsPath), `Missing AGENTS.md at ${agentsPath}`);
  const agentsBytes = Buffer.byteLength(fs.readFileSync(agentsPath));
  assert.ok(agentsBytes <= 8192, `REQ-004: AGENTS.md exceeds 8192 B cognitive budget (${agentsBytes} B)`);

  // REQ-001: Zero docker.sock mounts or socket helpers inside harness/run-lab.sh & verify-docker-images.mjs
  const runLabTxt = fs.readFileSync(path.join(LAB_ROOT, 'harness', 'run-lab.sh'), 'utf8');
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
  const verifyImagesTxt = fs.readFileSync(path.join(LAB_ROOT, 'harness', 'verify-docker-images.mjs'), 'utf8');
  assert.equal(
    verifyImagesTxt.includes("spawnSync('docker'"),
    false,
    'REQ-001: harness/verify-docker-images.mjs must remain socketless (zero docker CLI calls inside Node)'
  );

  // REQ-002 / v0.3.0 REQ-005: Immutable @sha256: pinned defaults and QA-GIT-MODE-01 executable scripts
  assertPinnedImageDefaults(runLabTxt, 'harness/run-lab.sh');
  assertPinnedImageDefaults(fs.readFileSync(path.join(LAB_ROOT, 'Makefile'), 'utf8'), 'Makefile');
  assertExecutableShebangScripts('harness');
  assertExecutableShebangScripts(path.join('harness', 'ecosystem'));
  assertExecutableShebangScripts(path.join('benchmarks', 'agentic'));
  const ecoScriptTxt = fs.readFileSync(path.join(LAB_ROOT, 'harness', 'ecosystem', 'run-ecosystem.sh'), 'utf8');
  assert.equal(
    ecoScriptTxt.includes('/var/run/docker.sock'),
    false,
    'v0.3.0 REQ-005: /var/run/docker.sock must not appear in harness/ecosystem/run-ecosystem.sh'
  );

  // REQ-004: Enterprise .qa-11x.json v3 and valid FINOS CALM architecture
  const cfg = readJsonFile(path.join(LAB_ROOT, '.qa-11x.json'));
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
  assert.equal(cfg.stacks.includes('php') || cfg.stacks.includes('mobile-appium'), false, `.qa-11x.json contains stale stacks: ${JSON.stringify(cfg.stacks)}`);
  assertValidLabCalmArchitecture();

  // REQ-005: EN canonical + 1:1 ES mirrors and unified 10-repo tecno-consultores/* block
  assertBilingualGovernanceDocs();

  // REQ-006: Zero untracked/ignored drift inside immutable scenarios/01..22
  if (fs.existsSync(path.join(LAB_ROOT, '.git'))) {
    const ignored = execFileSync(
      'git',
      ['-c', 'safe.directory=*', '-C', LAB_ROOT, 'ls-files', '--others', '--ignored', '--exclude-standard', 'scenarios/'],
      { encoding: 'utf8' }
    ).trim();
    assert.equal(ignored.length, 0, `REQ-006: Ignored untracked files detected under scenarios/:\n${ignored}`);
  }
}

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
  const opts = parseCliArgs(process.argv.slice(2));
  runGovernancePreflight();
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
