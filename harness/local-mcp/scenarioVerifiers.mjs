// SPDX-License-Identifier: MIT
// Copyright (C) 2026 QA Testing Blueprints Contributors
// Single-project scenario verifiers (AI evals, vibe rescue, compliant reference, security/TMS, CI/SARIF).

import assert from 'node:assert/strict';
import path from 'node:path';
import {
  assertGitZeroFootprint,
  callToolExpectOk,
  callToolRaw,
  readJsonFile,
} from './clientAndHelpers.mjs';

export async function verifyAiEvalsScenario(client, toolSet, scenarioDir, expected, repoDirs) {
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

export async function verifyVibeRescueScenario(client, toolSet, scenarioDir, expected, repoDirs) {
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

export async function verifyCompliantReferenceScenario(client, toolSet, scenarioDir, expected, repoDirs) {
  assert.ok(toolSet.has('audit_security_stig_owasp'), 'audit_security_stig_owasp tool must be registered');
  const sec = await callToolExpectOk(client, 'audit_security_stig_owasp', {
    project_path: scenarioDir,
    max_findings: 100,
  });
  const secExp = expected.security_audit_expectations;
  const highOrCrit = (sec.findings ?? []).filter(
    (f) => f.severity === 'CRITICAL' || f.severity === 'HIGH'
  );
  assert.equal(
    sec.passed,
    secExp.expected_passed,
    `Expected security passed=${secExp.expected_passed}, got ${sec.passed} (${JSON.stringify(sec.findings)})`
  );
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
    assert.equal(
      layer?.status,
      'COVERED',
      `Expected Layer ${layerNum} COVERED, got '${layer?.status}' (${JSON.stringify(layer)})`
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

export async function verifySecurityAndTmsScenario(client, toolSet, scenarioDir, expected, repoDirs) {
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

export async function verifyCiDockerBoundariesSarifScenario(client, toolSet, scenarioDir, expected, repoDirs) {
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

export async function verifyV329SecurityScenario(client, toolSet, scenarioDir, expected, repoDirs) {
  assert.ok(toolSet.has('audit_security_stig_owasp'), 'audit_security_stig_owasp must be registered');
  const sec = await callToolExpectOk(client, 'audit_security_stig_owasp', {
    project_path: scenarioDir,
    max_findings: 200,
  });
  const secExp = expected.security_audit_expectations;
  assert.equal(sec.passed, secExp.expected_passed, 'Expected security audit passed=false in Scenario 26');
  const rules = new Set((sec.findings ?? []).map((f) => f.rule_id));
  for (const reqRule of secExp.required_rule_ids ?? []) {
    assert.ok(rules.has(reqRule), `Scenario 26 missing rule '${reqRule}'. Detected: [${[...rules].join(', ')}]`);
  }
  const sec17Blob = (sec.findings ?? [])
    .filter((f) => f.rule_id === 'SEC-17')
    .map((f) => `${f.file} ${f.message}`)
    .join('\n');
  for (const sub of secExp.required_sec17_substrings ?? []) {
    assert.ok(
      sec17Blob.includes(sub),
      `Scenario 26 SEC-17 findings missing '${sub}'. Actual:\n${sec17Blob}`
    );
  }

  // Verify additive MG-05/MG-06 release gate fail-closed signals on evaluate_release_gate
  assert.ok(toolSet.has('evaluate_release_gate'), 'evaluate_release_gate must be registered');
  const inlineJunit = '<testsuite tests="2" failures="0" errors="0"><testcase name="a"/><testcase name="b"/></testsuite>';
  const rgFail = await callToolRaw(client, 'evaluate_release_gate', {
    workspaceRoot: scenarioDir,
    scope: 'full',
    dryRun: false,
    enforce: true,
    junitXmlContent: inlineJunit,
    evolution_dr: { n_minus_1_compatible: false, rollback_verified: false, rpo_zero: false },
    supply_chain_compliance: {
      slsa_provenance_verified: false,
      reproducible_build_verified: false,
      reachable_vex_violations: 1,
      pii_leakage_findings: 1,
    },
  });
  assert.equal(rgFail.isError, true, 'Scenario 26 MG-05/MG-06 enforced NO_GO must return isError=true');
  assert.equal(rgFail.payload.decision, 'NO_GO', 'Scenario 26 MG-05/MG-06 must return NO_GO');
  const codes = new Set((rgFail.payload.blockingReasons ?? []).map((r) => r.code));
  for (const code of expected.release_gate_expectations?.required_nogo_codes ?? []) {
    assert.ok(codes.has(code), `Scenario 26 missing NO_GO code '${code}'. Got: [${[...codes].join(', ')}]`);
  }

  assertGitZeroFootprint(repoDirs);
  return {
    status: 'PASS',
    detail: `rules=${rules.size}(failClosed+sec17+debt), mg05_06_nogo=${codes.size}, zeroFootprint=OK`,
  };
}

export async function verifyV329L14EvolutionScenario(client, toolSet, scenarioDir, expected, repoDirs) {
  assert.ok(toolSet.has('audit_test_pyramid_gaps'), 'audit_test_pyramid_gaps must be registered');
  const summaries = [];
  for (const [slug, spec] of Object.entries(expected.subprojects ?? {})) {
    const subDir = path.join(scenarioDir, slug);
    const pyr = await callToolExpectOk(client, 'audit_test_pyramid_gaps', {
      project_path: subDir,
      stack: spec.expected_stacks?.[0] ?? spec.required_stacks?.[0] ?? 'python',
    });
    assert.equal(
      (pyr.layers_audit ?? []).length,
      14,
      `[${slug}] Expected 14 pyramid layers in v3.29.0, got ${(pyr.layers_audit ?? []).length}`
    );
    const l14 = (pyr.layers_audit ?? []).find((l) => l.layer_number === 14);
    assert.equal(l14?.layer_id, 'L14_PROPERTY_STATEFUL_METAMORPHIC', `[${slug}] L14 layer_id mismatch`);
    assert.equal(
      l14?.status,
      spec.expected_layer14_status,
      `[${slug}] L14 expected '${spec.expected_layer14_status}', got '${l14?.status}'`
    );
    if (spec.required_layer3_substring) {
      const l3Text = JSON.stringify((pyr.layers_audit ?? []).find((l) => l.layer_number === 3)?.detected_evidence ?? []);
      assert.ok(new RegExp(spec.required_layer3_substring, 'i').test(l3Text), `[${slug}] L03 missing '${spec.required_layer3_substring}'`);
    }
    if (spec.required_layer5_substring) {
      const l5Text = JSON.stringify((pyr.layers_audit ?? []).find((l) => l.layer_number === 5)?.detected_evidence ?? []);
      assert.ok(new RegExp(spec.required_layer5_substring, 'i').test(l5Text), `[${slug}] L05 missing '${spec.required_layer5_substring}'`);
    }
    if (spec.required_layer12_substring) {
      const l12Text = JSON.stringify((pyr.layers_audit ?? []).find((l) => l.layer_number === 12)?.detected_evidence ?? []);
      assert.ok(new RegExp(spec.required_layer12_substring, 'i').test(l12Text), `[${slug}] L12 missing '${spec.required_layer12_substring}'`);
    }
    const mgIds = new Set((pyr.meta_gates_audit ?? []).map((m) => m.gate_id));
    for (const mg of spec.required_meta_gates ?? []) {
      assert.ok(mgIds.has(mg), `[${slug}] Missing meta-gate '${mg}' in meta_gates_audit: [${[...mgIds].join(', ')}]`);
    }
    summaries.push(`${slug}:L14=${l14.status}`);
  }
  assertGitZeroFootprint(repoDirs);
  return {
    status: 'PASS',
    detail: `14layers=OK, ${summaries.join(', ')}, MG05+MG06=OK, zeroFootprint=OK`,
  };
}

export async function verifyV329FrontendI18nDstScenario(client, toolSet, scenarioDir, expected, repoDirs) {
  assert.ok(toolSet.has('audit_security_stig_owasp'), 'audit_security_stig_owasp must be registered');
  assert.ok(toolSet.has('audit_test_pyramid_gaps'), 'audit_test_pyramid_gaps must be registered');
  const summaries = [];
  for (const [slug, spec] of Object.entries(expected.subprojects ?? {})) {
    const subDir = path.join(scenarioDir, slug);
    const sec = await callToolExpectOk(client, 'audit_security_stig_owasp', {
      project_path: subDir,
      max_findings: 100,
    });
    assert.equal(
      sec.passed,
      spec.expected_security_passed,
      `[${slug}] security passed expected ${spec.expected_security_passed}, got ${sec.passed} (${JSON.stringify(sec.findings)})`
    );
    const ruleIds = new Set((sec.findings ?? []).map((f) => f.rule_id));
    for (const reqRule of spec.required_rule_ids ?? []) {
      assert.ok(ruleIds.has(reqRule), `[${slug}] missing rule '${reqRule}' (actual: [${[...ruleIds].join(', ')}])`);
    }
    for (const forbRule of spec.forbidden_rule_ids ?? []) {
      assert.equal(ruleIds.has(forbRule), false, `[${slug}] false-positive rule '${forbRule}' triggered`);
    }
    if (spec.required_layer7_substring || spec.required_layer9_substrings || spec.required_layer13_substring) {
      const pyr = await callToolExpectOk(client, 'audit_test_pyramid_gaps', {
        project_path: subDir,
        stack: 'vue3',
      });
      if (spec.required_layer7_substring) {
        const l7 = JSON.stringify((pyr.layers_audit ?? []).find((l) => l.layer_number === 7)?.detected_evidence ?? []);
        assert.ok(l7.includes(spec.required_layer7_substring), `[${slug}] L07 missing '${spec.required_layer7_substring}'`);
      }
      if (spec.required_layer9_substrings) {
        const l9 = JSON.stringify((pyr.layers_audit ?? []).find((l) => l.layer_number === 9)?.detected_evidence ?? []);
        for (const token of spec.required_layer9_substrings) {
          assert.ok(l9.includes(token), `[${slug}] L09 missing '${token}' in ${l9}`);
        }
      }
      if (spec.required_layer13_substring) {
        const l13 = JSON.stringify((pyr.layers_audit ?? []).find((l) => l.layer_number === 13)?.detected_evidence ?? []);
        assert.ok(l13.includes(spec.required_layer13_substring), `[${slug}] L13 missing '${spec.required_layer13_substring}'`);
      }
    }
    summaries.push(`${slug}:sec=${sec.passed ? 'CLEAN' : 'CAUGHT'}`);
  }
  assertGitZeroFootprint(repoDirs);
  return {
    status: 'PASS',
    detail: `${summaries.join(', ')}, L07/L09/L13=ENRICHED, zeroFootprint=OK`,
  };
}
