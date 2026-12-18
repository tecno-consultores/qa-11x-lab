// SPDX-License-Identifier: MIT
// Copyright (C) 2026 QA Testing Blueprints Contributors
// Ecosystem reverse-spec inventory, artifact, skeleton, and Graphify assertion helpers.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertExactFindingMatches,
  assertGitZeroFootprint,
  assertSortedSetEquals,
  callToolExpectOk,
  readJsonFile,
} from './clientAndHelpers.mjs';

const EXPECTED_FINDING_CATEGORIES = [
  'BROKEN_CONSUMER_CALL',
  'ORPHAN_PROVIDER_ENDPOINT',
  'CHANNEL_ASYMMETRY',
  'ENV_CONFIG_DRIFT',
  'AST_STRUCTURAL_FINDINGS',
  'SPEC_VS_CODE_DRIFT',
  'PAYLOAD_SCHEMA_DRIFT',
  'UNHANDLED_PAGINATION_OR_ERROR_CONTRACT',
];

function requireProject(bySlug, slug, label) {
  const proj = bySlug.get(slug);
  assert.ok(proj, `Project '${slug}' missing for ${label}`);
  return proj;
}

export function assertDeepV2Findings(inventory, eco) {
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
  assert.ok(
    inventory.findings_total_counts && typeof inventory.findings_total_counts === 'object',
    'inventory.findings_total_counts must be present'
  );
  for (const cat of EXPECTED_FINDING_CATEGORIES) {
    const totalCount = inventory.findings_total_counts[cat];
    assert.equal(typeof totalCount, 'number', `inventory.findings_total_counts.${cat} must be a number`);
    const listLen = (inventory.findings[cat] ?? []).length;
    assert.ok(
      totalCount >= listLen,
      `findings_total_counts.${cat} (${totalCount}) must be >= findings.${cat}.length (${listLen})`
    );
  }
  assert.ok(Array.isArray(inventory.truncated_categories), 'inventory.truncated_categories must be an array');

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

export function assertDeepV2Artifacts(inventory, eco, withGraphs) {
  const bySlug = new Map((inventory.projects ?? []).map((p) => [p.slug, p]));

  for (const expEnum of eco.expected_enums ?? []) {
    const proj = requireProject(bySlug, expEnum.project_slug, 'expected_enums');
    const found = (proj.enums ?? []).find((e) => e.name === expEnum.name);
    assert.ok(found, `Missing enum '${expEnum.name}' in '${expEnum.project_slug}'. Actual: ${JSON.stringify(proj.enums)}`);
    for (const val of expEnum.values_includes ?? []) {
      assert.ok((found.values ?? []).includes(val), `Enum '${expEnum.name}' missing value '${val}'. Actual: ${JSON.stringify(found.values)}`);
    }
  }

  for (const expRel of eco.expected_model_relations ?? []) {
    const proj = requireProject(bySlug, expRel.project_slug, 'expected_model_relations');
    const model = (proj.models ?? []).find((m) => m.name === expRel.model_name);
    assert.ok(model, `Missing model '${expRel.model_name}' in '${expRel.project_slug}'`);
    const rel = (model.relations ?? []).find((r) => r.kind === expRel.kind && r.target === expRel.target);
    assert.ok(rel, `Missing relation ${expRel.kind} -> ${expRel.target} on '${expRel.model_name}'. Actual: ${JSON.stringify(model.relations)}`);
  }

  for (const expMeta of eco.expected_endpoint_metadata ?? []) {
    const proj = requireProject(bySlug, expMeta.project_slug, 'expected_endpoint_metadata');
    const ep = (proj.endpoints ?? []).find(
      (e) => e.source_kind === 'code' && e.method === expMeta.method && e.normalized_path === expMeta.normalized_path
    );
    assert.ok(ep, `Missing code endpoint ${expMeta.method} ${expMeta.normalized_path} in '${expMeta.project_slug}'`);
    if (expMeta.handler_name !== undefined) {
      assert.equal(ep.handler_name, expMeta.handler_name, `Endpoint ${expMeta.method} ${expMeta.normalized_path} handler_name mismatch`);
    }
    for (const qp of expMeta.query_params_includes ?? []) {
      assert.ok((ep.query_params ?? []).includes(qp), `Endpoint ${expMeta.method} ${expMeta.normalized_path} missing query_param '${qp}'. Actual: ${JSON.stringify(ep.query_params)}`);
    }
    if (expMeta.auth_required !== undefined) {
      assert.equal(ep.access_policy?.auth_required, expMeta.auth_required, `Endpoint ${expMeta.method} ${expMeta.normalized_path} auth_required mismatch`);
    }
    for (const code of expMeta.status_codes_includes ?? []) {
      assert.ok((ep.status_codes ?? []).includes(code), `Endpoint ${expMeta.method} ${expMeta.normalized_path} missing status_code ${code}. Actual: ${JSON.stringify(ep.status_codes)}`);
    }
  }

  for (const expModel of eco.expected_models ?? []) {
    const proj = requireProject(bySlug, expModel.project_slug, 'expected_models');
    const found = (proj.models ?? []).find((m) => m.name === expModel.name);
    assert.ok(found, `Missing model '${expModel.name}' in '${expModel.project_slug}'. Actual: ${JSON.stringify(proj.models)}`);
    if (expModel.min_fields !== undefined) {
      const fieldsCount = (found.fields ?? []).length;
      assert.ok(fieldsCount >= expModel.min_fields, `Model '${expModel.name}' in '${expModel.project_slug}' expected >= ${expModel.min_fields} fields, got ${fieldsCount}`);
    }
  }

  for (const expView of eco.expected_ui_views ?? []) {
    const proj = requireProject(bySlug, expView.project_slug, 'expected_ui_views');
    const found = (proj.ui_views ?? []).find(
      (v) => v.name === expView.name && v.kind === expView.kind && v.file === expView.file
    );
    assert.ok(found, `Missing UI view ${JSON.stringify(expView)} in '${expView.project_slug}'. Actual: ${JSON.stringify(proj.ui_views)}`);
  }

  for (const expRt of eco.expected_realtime_channels ?? []) {
    const proj = requireProject(bySlug, expRt.project_slug, 'expected_realtime_channels');
    const matched = (proj.realtime_channels ?? []).find(
      (c) => c.protocol === expRt.protocol && c.channel_or_path === expRt.channel_or_path
    );
    assert.ok(matched, `Missing realtime_channel ${expRt.protocol} '${expRt.channel_or_path}' in '${expRt.project_slug}'. Actual: ${JSON.stringify(proj.realtime_channels)}`);
  }

  for (const expJob of eco.expected_async_jobs ?? []) {
    const proj = requireProject(bySlug, expJob.project_slug, 'expected_async_jobs');
    const matched = (proj.async_jobs ?? []).find((j) => j.runtime === expJob.runtime);
    assert.ok(matched, `Missing async_job runtime '${expJob.runtime}' in '${expJob.project_slug}'. Actual: ${JSON.stringify(proj.async_jobs)}`);
  }

  for (const expExt of eco.expected_external_integrations ?? []) {
    const proj = requireProject(bySlug, expExt.project_slug, 'expected_external_integrations');
    const matched = (proj.external_integrations ?? []).find(
      (x) => x.provider_name === expExt.provider_name && x.kind === expExt.kind
    );
    assert.ok(matched, `Missing external_integration ${expExt.provider_name} (${expExt.kind}) in '${expExt.project_slug}'. Actual: ${JSON.stringify(proj.external_integrations)}`);
  }

  if (eco.expected_improvement_ids !== undefined) {
    const actualImpIds = new Set((inventory.improvement_opportunities ?? []).map((i) => i.id));
    for (const impId of eco.expected_improvement_ids) {
      assert.ok(actualImpIds.has(impId), `Missing improvement opportunity '${impId}'. Actual: [${[...actualImpIds].join(', ')}]`);
    }
  }

  if (eco.min_functional_flows !== undefined) {
    const flowsCount = (inventory.functional_flows ?? []).length;
    assert.ok(flowsCount >= eco.min_functional_flows, `Expected >= ${eco.min_functional_flows} functional_flows, got ${flowsCount}`);
  }

  if (withGraphs) {
    for (const expFlow of eco.expected_ui_traced_flows_when_graphs_enabled ?? []) {
      const matched = (inventory.functional_flows ?? []).find(
        (f) => f.consumer_slug === expFlow.consumer_slug && f.ui_entry === expFlow.ui_entry && f.provider_slug === expFlow.provider_slug
      );
      assert.ok(matched, `Missing UI-traced flow ${JSON.stringify(expFlow)} when graphs enabled. Actual: ${JSON.stringify(inventory.functional_flows)}`);
    }
  }
}

export function assertV21Artifacts(scenarioDir, res, inventory, eco) {
  const expectedSchema = eco.expected_schema_version ?? '2.1.0';
  assert.equal(res.schema_version, expectedSchema, `Expected tool result schema_version '${expectedSchema}', got '${res.schema_version}'`);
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
    const rec = (inventory.openapi_contracts ?? []).find((c) => c.project_slug === expContract.project_slug);
    assert.ok(rec, `Missing openapi_contracts record for '${expContract.project_slug}'. Actual: ${JSON.stringify(inventory.openapi_contracts)}`);
    assert.equal(
      rec.status,
      expContract.status,
      `OpenAPI contract status for '${expContract.project_slug}' expected '${expContract.status}', got '${rec.status}'`
    );
    if (expContract.api_docs_status !== undefined) {
      assert.equal(rec.api_docs_status, expContract.api_docs_status, `api_docs_status mismatch for '${expContract.project_slug}'`);
    }
    if (expContract.status === 'GENERATED') {
      assert.ok(rec.output_rel_path, `Generated OpenAPI record for '${expContract.project_slug}' missing output_rel_path`);
      const yamlAbs = path.join(scenarioDir, rec.output_rel_path);
      assert.ok(fs.existsSync(yamlAbs), `Generated OpenAPI YAML missing on disk: ${yamlAbs}`);
      const yamlText = fs.readFileSync(yamlAbs, 'utf8');
      assert.ok(/^openapi:\s*['"]?3\.1\.0['"]?/m.test(yamlText), `Generated OpenAPI '${rec.output_rel_path}' must declare openapi: 3.1.0`);
    }
  }

  for (const expShared of eco.expected_shared_integrations ?? []) {
    const matched = (inventory.shared_integration_edges ?? []).find(
      (s) =>
        s.kind === expShared.kind &&
        String(s.resource_name).toLowerCase() === String(expShared.resource_name).toLowerCase() &&
        (expShared.projects_includes ?? []).every((p) => (s.projects ?? []).includes(p))
    );
    assert.ok(matched, `Missing expected shared_integration_edges ${JSON.stringify(expShared)}. Actual: ${JSON.stringify(inventory.shared_integration_edges)}`);
  }
}

export function assertSkeletonsGenerated(scenarioDir, res, inventory, eco) {
  const expectedSchema = eco?.expected_schema_version ?? '2.1.0';
  assert.equal(res.schema_version, expectedSchema, `Expected tool result schema_version '${expectedSchema}', got '${res.schema_version}'`);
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
    assert.ok(reportedSet.has(relPath), `Missing expected skeleton '${relPath}' in res.skeleton_files: ${JSON.stringify(res.skeleton_files)}`);
    const fullPath = path.join(scenarioDir, relPath);
    assert.ok(fs.existsSync(fullPath), `Skeleton file missing on disk: ${fullPath}`);
    const content = fs.readFileSync(fullPath, 'utf8');
    assert.ok(content.trim().length > 0, `Skeleton file is empty: ${fullPath}`);
  }
}

export function assertEcosystemFindings(inventory, expected, withGraphs) {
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
      assert.equal(projectRec.role, subSpec.expected_role, `Project '${slug}' role expected '${subSpec.expected_role}', got '${projectRec.role}'`);
    }
    if (subSpec.expected_ecosystem_stacks) {
      assertSortedSetEquals(projectRec.stacks ?? [], subSpec.expected_ecosystem_stacks, `ecosystem-inventory(${slug}).stacks`);
    }
  }

  const findings = inventory.findings;
  for (const exemptPath of eco.exempt_non_orphan_paths ?? []) {
    const wronglyOrphan = (findings.ORPHAN_PROVIDER_ENDPOINT ?? []).find((f) => f.normalized_path === exemptPath);
    assert.equal(wronglyOrphan, undefined, `Exempt infra route '${exemptPath}' must NOT be reported as ORPHAN_PROVIDER_ENDPOINT`);
  }

  assertExactFindingMatches(
    findings.BROKEN_CONSUMER_CALL ?? [],
    eco.broken_consumer_calls ?? [],
    ['reason', 'consumer_slug', 'method', 'normalized_path'],
    'BROKEN_CONSUMER_CALL'
  );
  assertExactFindingMatches(
    findings.ORPHAN_PROVIDER_ENDPOINT ?? [],
    eco.orphan_provider_endpoints ?? [],
    ['provider_slug', 'method', 'normalized_path'],
    'ORPHAN_PROVIDER_ENDPOINT'
  );

  const actualAsym = findings.CHANNEL_ASYMMETRY ?? [];
  const expectedAsym = eco.channel_asymmetry ?? [];
  if (expectedAsym.length === 0) {
    assert.equal(actualAsym.length, 0, `Expected zero CHANNEL_ASYMMETRY findings, got ${actualAsym.length}: ${JSON.stringify(actualAsym)}`);
  } else {
    for (const expAsym of expectedAsym) {
      const matched = actualAsym.find((f) => f.kind === expAsym.kind && f.normalized_path === expAsym.normalized_path);
      assert.ok(matched, `Missing expected CHANNEL_ASYMMETRY ${JSON.stringify(expAsym)}. Actual: ${JSON.stringify(actualAsym)}`);
      for (const reqWebCall of expAsym.web_calls_includes ?? []) {
        assert.ok((matched.web_calls ?? []).includes(reqWebCall), `CHANNEL_ASYMMETRY(${expAsym.normalized_path}) missing web_calls entry '${reqWebCall}'. Actual: ${JSON.stringify(matched.web_calls)}`);
      }
      for (const reqMobCall of expAsym.mobile_calls_includes ?? []) {
        assert.ok((matched.mobile_calls ?? []).includes(reqMobCall), `CHANNEL_ASYMMETRY(${expAsym.normalized_path}) missing mobile_calls entry '${reqMobCall}'. Actual: ${JSON.stringify(matched.mobile_calls)}`);
      }
    }
    const unexpectedAsym = actualAsym.filter(
      (actual) => !expectedAsym.some((exp) => actual.kind === exp.kind && actual.normalized_path === exp.normalized_path)
    );
    assert.equal(unexpectedAsym.length, 0, `Unexpected spurious CHANNEL_ASYMMETRY findings: ${JSON.stringify(unexpectedAsym)}`);
    assert.equal(
      actualAsym.length,
      expectedAsym.length,
      `CHANNEL_ASYMMETRY exact cardinality mismatch: expected ${expectedAsym.length}, got ${actualAsym.length}: ${JSON.stringify(actualAsym)}`
    );
  }

  const actualDrift = findings.ENV_CONFIG_DRIFT ?? [];
  const expectedDrift = eco.env_config_drift ?? [];
  if (expectedDrift.length === 0) {
    assert.equal(actualDrift.length, 0, `Expected zero ENV_CONFIG_DRIFT findings, got ${actualDrift.length}: ${JSON.stringify(actualDrift)}`);
  } else {
    for (const expDrift of expectedDrift) {
      const matched = actualDrift.find(
        (f) => f.kind === expDrift.kind && f.project_slug === expDrift.project_slug && f.key === expDrift.key
      );
      assert.ok(matched, `Missing expected ENV_CONFIG_DRIFT ${JSON.stringify(expDrift)}. Actual: ${JSON.stringify(actualDrift)}`);
    }
    const unexpectedDrift = actualDrift.filter(
      (actual) =>
        !expectedDrift.some(
          (exp) => actual.kind === exp.kind && actual.project_slug === exp.project_slug && actual.key === exp.key
        )
    );
    assert.equal(unexpectedDrift.length, 0, `Unexpected spurious ENV_CONFIG_DRIFT findings: ${JSON.stringify(unexpectedDrift)}`);
  }

  for (const redactedSpec of eco.redacted_env_keys ?? []) {
    const projectRec = inventory.projects.find((p) => p.slug === redactedSpec.project_slug);
    assert.ok(projectRec, `Project '${redactedSpec.project_slug}' missing for redacted_env_keys check`);
    const envEntry = (projectRec.env_vars ?? []).find((e) => e.key === redactedSpec.key && e.source === 'env_file');
    assert.ok(envEntry, `Expected env_file entry for '${redactedSpec.project_slug}.${redactedSpec.key}'`);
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
      assert.ok(matched, `Missing expected AST_STRUCTURAL_FINDINGS ${JSON.stringify(expAst)}. Actual: ${JSON.stringify(findings.AST_STRUCTURAL_FINDINGS)}`);
    }
  }
}

export async function verifyEcosystemScenario(
  client,
  toolSet,
  scenarioDir,
  expected,
  withGraphs,
  repoDirs,
  precomputedGraphs = false
) {
  assert.ok(!fs.existsSync(path.join(scenarioDir, '.git')), `Polyrepo umbrella directory '${scenarioDir}' must NOT contain a .git directory`);
  assert.ok(toolSet.has('analyze_ecosystem_specs'), 'analyze_ecosystem_specs tool must be registered');

  if (withGraphs && precomputedGraphs) {
    // REQ-001: Verify host-orchestrated Graphify caches exist prior to socketless MCP execution.
    for (const relDir of Object.keys(expected.subprojects ?? {})) {
      if (relDir === '.') continue;
      const cachedGraph = path.join(scenarioDir, 'analisis', '.graphs', relDir, 'graph.json');
      assert.ok(fs.existsSync(cachedGraph), `REQ-001: Missing host-precomputed Graphify cache at '${cachedGraph}'`);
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
