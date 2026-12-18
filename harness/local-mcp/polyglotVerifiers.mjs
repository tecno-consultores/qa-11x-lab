// SPDX-License-Identifier: MIT
// Copyright (C) 2026 QA Testing Blueprints Contributors
// Polyglot multi-subproject security, vibe, certify, pyramid, trajectory, and compliant-reference verifiers.

import assert from 'node:assert/strict';
import path from 'node:path';
import {
  assertGitZeroFootprint,
  callToolExpectOk,
  callToolRaw,
  readJsonFile,
} from './clientAndHelpers.mjs';

export async function verifyPolyglotSubprojectSecurity(client, subDir, slug, secExp) {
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

export async function verifyPolyglotSubprojectVibe(client, scenarioDir, slug, vibeExp) {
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

export async function verifyPolyglotSubprojectCertify(client, subDir, slug, certExp) {
  const cert = await callToolExpectOk(client, 'certify_11x_gate', {
    project_path: subDir,
    require_lint_evidence: false,
    require_unit_evidence: false,
    strict: false,
  });
  assert.equal(
    cert.gate_passed,
    certExp.expected_gate_passed,
    `[${slug}] certify_11x_gate expected gate_passed=${certExp.expected_gate_passed}, blockers=${JSON.stringify(cert.blockers)}`
  );
  for (const chk of certExp.expected_failed_checks ?? []) {
    assert.equal(
      cert.check_statuses?.[chk],
      'FAILED',
      `[${slug}] Expected certify check '${chk}'=FAILED, got '${cert.check_statuses?.[chk]}' (blockers=${JSON.stringify(cert.blockers)})`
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
      `[${slug}] Expected certify check '${chk}'=PASSED, got '${cert.check_statuses?.[chk]}' (blockers=${JSON.stringify(cert.blockers)})`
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

export async function verifyPolyglotSubprojectTrajectories(client, subDir, slug, trajExps) {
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

export function assertSpecCoverageExpectations(slug, pyr, specCovExp) {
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

export async function verifyPolyglotSubprojectPyramid(client, subDir, slug, pyrExp) {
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

export async function verifyPolyglotSecurityAndParityScenario(client, toolSet, scenarioDir, expected, repoDirs) {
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

export async function verifyCompliantPolyglotReferenceScenario(client, toolSet, scenarioDir, expected, repoDirs) {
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
