#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Deterministic quality-gate grader for qa-11x-reverse-specs v2.0 deliverables (00..05-*.md).

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_LAB_ROOT = process.env.QA11X_LAB_DIR
  ? path.resolve(process.env.QA11X_LAB_DIR)
  : path.resolve(__dirname, '..');

const REQUIRED_STATIC_FILES = [
  '00-resumen-ecosistema.md',
  '02-modelo-de-datos-y-estados.md',
  '03-flujos-funcionales-e2e.md',
  '04-integracion-y-contratos.md',
  '05-inconsistencias-y-mejoras.md',
];

const FILE_LINE_CITATION_RE =
  /(?:^|[\s`(\["'])([A-Za-z0-9_./-]+\.(?:py|ts|tsx|js|jsx|mjs|cjs|vue|svelte|php|cs|java|kt|go|rs|dart|sql|ya?ml|json|sh|md):L?\d+)\b/;
const FORBIDDEN_AUDIT_HEADING_RE =
  /^#{1,4}\s+.*(?:STIG|OWASP|CVE|Trivy|Semgrep|Vulnerabilidad|Security\s+Audit)/im;
const RAW_SECRET_RE = /(?:FAKE_TEST_ONLY_|postgresql:\/\/[^:\s\]]+:[^@\s\]]+@|mysql:\/\/[^:\s\]]+:[^@\s\]]+@)/i;

function readUtf8(filePath) {
  return fs.readFileSync(filePath, 'utf8');
}

function writeUtf8(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function normalizeRouteToken(rawRoute) {
  return String(rawRoute ?? '')
    .replace(/<[^>]+>|\{[^}]+\}|:[A-Za-z_][A-Za-z0-9_]*/g, '{param}')
    .replace(/\/{2,}/g, '/')
    .replace(/\/+$/, '');
}

function analyzeMarkdownQuality(relFile, text) {
  const lines = text.split(/\r?\n/);
  let inFence = false;
  let openMermaid = false;
  let currentMermaidLines = [];
  const mermaidBlockContents = [];
  let substantiveLines = 0;
  let inferredLines = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      if (!inFence) {
        inFence = true;
        if (/^```mermaid\b/i.test(trimmed)) {
          openMermaid = true;
          currentMermaidLines = [];
        }
      } else {
        if (openMermaid) {
          mermaidBlockContents.push(currentMermaidLines.join('\n'));
          currentMermaidLines = [];
        }
        inFence = false;
        openMermaid = false;
      }
      continue;
    }
    if (inFence) {
      if (openMermaid) {
        currentMermaidLines.push(line);
      }
      continue;
    }
    if (
      trimmed.length === 0 ||
      trimmed.startsWith('#') ||
      /^\|?[\s:-]+\|[\s|:-]*$/.test(trimmed)
    ) {
      continue;
    }
    substantiveLines += 1;
    if (trimmed.includes('[INFERRED]')) {
      inferredLines += 1;
    }
  }

  return {
    relFile,
    unbalancedFence: inFence || openMermaid,
    mermaidBlocks: mermaidBlockContents.length,
    mermaidBlockContents,
    inferredRatio: substantiveLines > 0 ? inferredLines / substantiveLines : 0,
    hasCitation: FILE_LINE_CITATION_RE.test(text),
    hasForbiddenAuditHeading: FORBIDDEN_AUDIT_HEADING_RE.test(text),
    hasRawSecret: RAW_SECRET_RE.test(text),
  };
}

function collectRequiredTokenChecks(expected, analysisDir) {
  const eco = expected.ecosystem_expectations ?? {};
  const tokens = [];
  for (const b of eco.broken_consumer_calls ?? []) {
    tokens.push(normalizeRouteToken(b.normalized_path));
  }
  for (const o of eco.orphan_provider_endpoints ?? []) {
    tokens.push(normalizeRouteToken(o.normalized_path));
  }
  for (const envItem of eco.env_config_drift ?? []) {
    if (envItem.key) tokens.push(envItem.key);
  }
  for (const p of eco.payload_schema_drift ?? []) {
    if (p.consumer_model) tokens.push(p.consumer_model);
    if (p.provider_model) tokens.push(p.provider_model);
    if (p.field_name) tokens.push(p.field_name.split(' ')[0]);
  }
  for (const e of eco.expected_enums ?? []) {
    if (e.name) tokens.push(e.name);
  }
  for (const m of eco.expected_models ?? []) {
    if (m.name) tokens.push(m.name);
  }

  const invPath = path.join(analysisDir, 'ecosystem-inventory.json');
  if (fs.existsSync(invPath)) {
    const inv = JSON.parse(readUtf8(invPath));
    for (const proj of inv.projects ?? []) {
      if (proj.slug) tokens.push(proj.slug);
    }
    for (const flow of inv.functional_flows ?? []) {
      if (flow.id) tokens.push(flow.id);
    }
  }
  return [...new Set(tokens.filter((t) => typeof t === 'string' && t.length > 0))];
}

function checkZeroFootprint(sandboxScenarioDir, slugs) {
  const violations = [];
  for (const slug of slugs) {
    const subDir = path.join(sandboxScenarioDir, slug);
    if (!fs.existsSync(path.join(subDir, '.git'))) continue;
    const status = execFileSync(
      'git',
      ['-c', 'safe.directory=*', '-C', subDir, 'status', '--porcelain'],
      { encoding: 'utf8' }
    ).trim();
    if (status.length > 0) {
      violations.push({
        code: 'ZERO_FOOTPRINT_VIOLATION',
        file: slug,
        message: `Sibling repo '${slug}' is dirty:\n${status}`,
      });
    }
  }
  return violations;
}

export function evaluateReverseSpecsBundle({
  scenarioName,
  analysisDir,
  sandboxScenarioDir = null,
  labRoot = DEFAULT_LAB_ROOT,
}) {
  const violations = [];
  const expectedPath = path.join(labRoot, 'scenarios', scenarioName, 'expected-findings.json');
  assert.ok(fs.existsSync(expectedPath), `Missing expected-findings.json for '${scenarioName}'`);
  const expected = JSON.parse(readUtf8(expectedPath));
  const slugs = Object.keys(expected.subprojects ?? {});

  const requiredFiles = [
    ...REQUIRED_STATIC_FILES,
    ...slugs.map((slug) => `01-specs-${slug}.md`),
  ];

  if (fs.existsSync(analysisDir)) {
    for (const entry of fs.readdirSync(analysisDir)) {
      if (entry.endsWith('.es.md')) {
        violations.push({
          code: 'DUPLICATE_ES_MIRROR',
          file: entry,
          message: `Duplicate language mirror '${entry}' violates single-language deliverable rule.`,
        });
      }
    }
  }

  const loadedTexts = new Map();
  const loadedQualities = new Map();
  for (const rel of requiredFiles) {
    const abs = path.join(analysisDir, rel);
    if (!fs.existsSync(abs)) {
      violations.push({
        code: 'MISSING_DELIVERABLE',
        file: rel,
        message: `Required deliverable '${rel}' is missing.`,
      });
      continue;
    }
    const text = readUtf8(abs);
    loadedTexts.set(rel, text);

    const q = analyzeMarkdownQuality(rel, text);
    loadedQualities.set(rel, q);
    if (q.unbalancedFence) {
      violations.push({
        code: 'UNBALANCED_MERMAID',
        file: rel,
        message: `Unbalanced fenced code/Mermaid block in '${rel}'.`,
      });
    }
    if (!q.hasCitation) {
      violations.push({
        code: 'MISSING_FILE_LINE_CITATION',
        file: rel,
        message: `Deliverable '${rel}' lacks file:line citations.`,
      });
    }
    if (q.inferredRatio > 0.2) {
      violations.push({
        code: 'INFERRED_RATIO_EXCEEDED',
        file: rel,
        message: `[INFERRED] ratio ${(q.inferredRatio * 100).toFixed(1)}% exceeds 20% limit in '${rel}'.`,
      });
    }
    if (q.hasForbiddenAuditHeading) {
      violations.push({
        code: 'FORBIDDEN_VULNERABILITY_AUDIT',
        file: rel,
        message: `Deliverable '${rel}' contains forbidden vulnerability/STIG/OWASP audit heading.`,
      });
    }
    if (q.hasRawSecret) {
      violations.push({
        code: 'SECRET_LEAK',
        file: rel,
        message: `Deliverable '${rel}' exposes raw unredacted credential/secret pattern.`,
      });
    }
  }

  const diagramChecks = [
    ['00-resumen-ecosistema.md', /\bflowchart\b/],
    ['02-modelo-de-datos-y-estados.md', /\berDiagram\b/],
    ['02-modelo-de-datos-y-estados.md', /\bstateDiagram-v2\b/],
    ['03-flujos-funcionales-e2e.md', /\bsequenceDiagram\b/],
  ];
  for (const [rel, pattern] of diagramChecks) {
    const quality = loadedQualities.get(rel);
    if (quality && !quality.mermaidBlockContents.some((blk) => pattern.test(blk))) {
      violations.push({
        code: 'MISSING_MERMAID_DIAGRAM',
        file: rel,
        message: `Expected Mermaid diagram ${pattern} inside a fenced mermaid block in '${rel}'.`,
      });
    }
  }

  const combinedText = [...loadedTexts.values()].join('\n');
  for (const token of collectRequiredTokenChecks(expected, analysisDir)) {
    if (!combinedText.includes(token)) {
      violations.push({
        code: 'GROUND_TRUTH_OMISSION',
        file: 'bundle',
        message: `Required ground-truth token '${token}' omitted across deliverables.`,
      });
    }
  }

  if (sandboxScenarioDir) {
    violations.push(...checkZeroFootprint(sandboxScenarioDir, slugs));
  }

  return {
    passed: violations.length === 0,
    summary: `files=${loadedTexts.size}/${requiredFiles.length}, violations=${violations.length}`,
    violations,
  };
}

function buildSyntheticCompliantBundle(targetDir) {
  const ecoExpected = JSON.parse(
    readUtf8(path.join(DEFAULT_LAB_ROOT, 'scenarios', '01-ecosystem-python-vue-ionic', 'expected-findings.json'))
  ).ecosystem_expectations;
  const gtLines = [
    ...(ecoExpected.broken_consumer_calls ?? []).map((b) => `- broken: ${normalizeRouteToken(b.normalized_path)} (web/routes.ts:L12)`),
    ...(ecoExpected.orphan_provider_endpoints ?? []).map((o) => `- orphan: ${normalizeRouteToken(o.normalized_path)} (app/main.py:L25)`),
    ...(ecoExpected.env_config_drift ?? []).map((e) => `- env: ${e.key} (.env.example:L1)`),
    ...(ecoExpected.payload_schema_drift ?? []).map((p) => `- dto: ${p.consumer_model} vs ${p.provider_model} ${p.field_name.split(' ')[0]} (types.ts:L4)`),
    ...(ecoExpected.expected_enums ?? []).map((e) => `- enum: ${e.name} (models.py:L8)`),
    ...(ecoExpected.expected_models ?? []).map((m) => `- model: ${m.name} (models.py:L15)`),
  ].join('\n');

  writeUtf8(
    path.join(targetDir, '00-resumen-ecosistema.md'),
    `# Resumen\n\nAnálisis funcional sin auditoría de seguridad.\n\n\`\`\`mermaid\nflowchart LR\n  web --> api\n\`\`\`\n\nVer \`app/main.py:L1\`.\n`
  );
  for (const slug of ['api-fastapi', 'web-vue3', 'mobile-ionic']) {
    writeUtf8(
      path.join(targetDir, `01-specs-${slug}.md`),
      `# Specs ${slug}\n\nContrato verificado en \`src/index.ts:L10\`.\n[INFERRED] Flujo auxiliar documentado.\nDetalle confirmado.\nDetalle confirmado.\nDetalle confirmado.\nDetalle confirmado.\n`
    );
  }
  writeUtf8(
    path.join(targetDir, '02-modelo-de-datos-y-estados.md'),
    `# Modelos\n\n\`\`\`mermaid\nerDiagram\n  CUSTOMER ||--o{ ORDER : places\n\`\`\`\n\n\`\`\`mermaid\nstateDiagram-v2\n  [*] --> PENDING\n\`\`\`\n\nVer \`models.py:L10\`.\n${gtLines}\n`
  );
  writeUtf8(
    path.join(targetDir, '03-flujos-funcionales-e2e.md'),
    `# Flujos\n\n\`\`\`mermaid\nsequenceDiagram\n  Web->>API: POST /api/v1/orders\n\`\`\`\n\nTrazado en \`orders.py:L30\`.\n`
  );
  writeUtf8(
    path.join(targetDir, '04-integracion-y-contratos.md'),
    '# Integración\n\nContrato HTTP confirmado en `client.ts:L14`.\n'
  );
  writeUtf8(
    path.join(targetDir, '05-inconsistencias-y-mejoras.md'),
    `# Inconsistencias\n\nSolo alcance funcional.\n\n${gtLines}\n`
  );
}

function runSelfTest(sandboxDir) {
  const baseTmp = path.join(sandboxDir, '.reverse-specs-selftest');
  fs.rmSync(baseTmp, { recursive: true, force: true });

  try {
    const validDir = path.join(baseTmp, 'valid');
    buildSyntheticCompliantBundle(validDir);
    const passRes = evaluateReverseSpecsBundle({
      scenarioName: '01-ecosystem-python-vue-ionic',
      analysisDir: validDir,
    });
    assert.equal(passRes.passed, true, `Self-test valid bundle failed: ${JSON.stringify(passRes.violations)}`);

    const missingDir = path.join(baseTmp, 'missing');
    buildSyntheticCompliantBundle(missingDir);
    fs.rmSync(path.join(missingDir, '04-integracion-y-contratos.md'));
    const missingRes = evaluateReverseSpecsBundle({
      scenarioName: '01-ecosystem-python-vue-ionic',
      analysisDir: missingDir,
    });
    assert.ok(missingRes.violations.some((v) => v.code === 'MISSING_DELIVERABLE'));

    const mermaidDir = path.join(baseTmp, 'bad-mermaid');
    buildSyntheticCompliantBundle(mermaidDir);
    fs.appendFileSync(path.join(mermaidDir, '00-resumen-ecosistema.md'), '\n```mermaid\nflowchart LR\n', 'utf8');
    const mermaidRes = evaluateReverseSpecsBundle({
      scenarioName: '01-ecosystem-python-vue-ionic',
      analysisDir: mermaidDir,
    });
    assert.ok(mermaidRes.violations.some((v) => v.code === 'UNBALANCED_MERMAID'));

    const secDir = path.join(baseTmp, 'bad-audit');
    buildSyntheticCompliantBundle(secDir);
    fs.appendFileSync(path.join(secDir, '05-inconsistencias-y-mejoras.md'), '\n## Auditoría OWASP / CVE\n', 'utf8');
    const secRes = evaluateReverseSpecsBundle({
      scenarioName: '01-ecosystem-python-vue-ionic',
      analysisDir: secDir,
    });
    assert.ok(secRes.violations.some((v) => v.code === 'FORBIDDEN_VULNERABILITY_AUDIT'));

    const inferredDir = path.join(baseTmp, 'bad-inferred');
    buildSyntheticCompliantBundle(inferredDir);
    writeUtf8(
      path.join(inferredDir, '04-integracion-y-contratos.md'),
      '# Integración\n\n[INFERRED] Uno (`client.ts:L1`).\n[INFERRED] Dos.\n'
    );
    const infRes = evaluateReverseSpecsBundle({
      scenarioName: '01-ecosystem-python-vue-ionic',
      analysisDir: inferredDir,
    });
    assert.ok(infRes.violations.some((v) => v.code === 'INFERRED_RATIO_EXCEEDED'));

    assert.equal(normalizeRouteToken('/orders/:id'), '/orders/{param}');
    assert.notEqual(normalizeRouteToken('/orders/:id'), normalizeRouteToken('/orders'));
    assert.equal(normalizeRouteToken('/api//v1/<int:id>/'), '/api/v1/{param}');

    const dupMirrorDir = path.join(baseTmp, 'dup-mirror');
    buildSyntheticCompliantBundle(dupMirrorDir);
    writeUtf8(path.join(dupMirrorDir, '00-resumen-ecosistema.es.md'), '# Mirror\n');
    const dupMirrorRes = evaluateReverseSpecsBundle({
      scenarioName: '01-ecosystem-python-vue-ionic',
      analysisDir: dupMirrorDir,
    });
    assert.ok(dupMirrorRes.violations.some((v) => v.code === 'DUPLICATE_ES_MIRROR'));

    const badCiteDir = path.join(baseTmp, 'bad-citation');
    buildSyntheticCompliantBundle(badCiteDir);
    writeUtf8(
      path.join(badCiteDir, '04-integracion-y-contratos.md'),
      '# Integración\n\nEndpoint local en 127.0.0.1:8000 sin cita real de archivo.\n'
    );
    const badCiteRes = evaluateReverseSpecsBundle({
      scenarioName: '01-ecosystem-python-vue-ionic',
      analysisDir: badCiteDir,
    });
    assert.ok(badCiteRes.violations.some((v) => v.code === 'MISSING_FILE_LINE_CITATION'));

    const secretDir = path.join(baseTmp, 'bad-secret');
    buildSyntheticCompliantBundle(secretDir);
    fs.appendFileSync(
      path.join(secretDir, '04-integracion-y-contratos.md'),
      '\nToken filtrado: FAKE_TEST_ONLY_LEAKED_123\n',
      'utf8'
    );
    const secretRes = evaluateReverseSpecsBundle({
      scenarioName: '01-ecosystem-python-vue-ionic',
      analysisDir: secretDir,
    });
    assert.ok(secretRes.violations.some((v) => v.code === 'SECRET_LEAK'));

    const crossFenceDir = path.join(baseTmp, 'cross-fence-mermaid');
    buildSyntheticCompliantBundle(crossFenceDir);
    writeUtf8(
      path.join(crossFenceDir, '00-resumen-ecosistema.md'),
      '# Resumen\n\n```mermaid\ngraph TD\n  A --> B\n```\n\nProsa fuera del bloque mencionando flowchart (`app/main.py:L1`).\n'
    );
    const crossFenceRes = evaluateReverseSpecsBundle({
      scenarioName: '01-ecosystem-python-vue-ionic',
      analysisDir: crossFenceDir,
    });
    assert.ok(crossFenceRes.violations.some((v) => v.code === 'MISSING_MERMAID_DIAGRAM'));

    const omitGtDir = path.join(baseTmp, 'omit-ground-truth');
    buildSyntheticCompliantBundle(omitGtDir);
    writeUtf8(
      path.join(omitGtDir, '02-modelo-de-datos-y-estados.md'),
      '# Modelos\n\n```mermaid\nerDiagram\n  A ||--o{ B : rel\n```\n\n```mermaid\nstateDiagram-v2\n  [*] --> OK\n```\n\nVer `models.py:L10`.\n'
    );
    writeUtf8(
      path.join(omitGtDir, '05-inconsistencias-y-mejoras.md'),
      '# Inconsistencias\n\nSin tokens reales (`app/main.py:L1`).\n'
    );
    const omitGtRes = evaluateReverseSpecsBundle({
      scenarioName: '01-ecosystem-python-vue-ionic',
      analysisDir: omitGtDir,
    });
    assert.ok(omitGtRes.violations.some((v) => v.code === 'GROUND_TRUTH_OMISSION'));

    const dirtySandboxDir = path.join(baseTmp, 'dirty-sandbox');
    const dirtyRepoDir = path.join(dirtySandboxDir, 'api-fastapi');
    fs.mkdirSync(dirtyRepoDir, { recursive: true });
    execFileSync('git', ['init', '-q'], { cwd: dirtyRepoDir });
    execFileSync('git', ['config', 'user.email', 'lab@example.test'], { cwd: dirtyRepoDir });
    execFileSync('git', ['config', 'user.name', 'Lab Tester'], { cwd: dirtyRepoDir });
    writeUtf8(path.join(dirtyRepoDir, 'README.md'), '# init\n');
    execFileSync('git', ['add', 'README.md'], { cwd: dirtyRepoDir });
    execFileSync('git', ['commit', '-q', '-m', 'init'], { cwd: dirtyRepoDir });
    writeUtf8(path.join(dirtyRepoDir, 'dirty.tmp'), 'mutated\n');
    const footprintRes = evaluateReverseSpecsBundle({
      scenarioName: '01-ecosystem-python-vue-ionic',
      analysisDir: validDir,
      sandboxScenarioDir: dirtySandboxDir,
    });
    assert.ok(footprintRes.violations.some((v) => v.code === 'ZERO_FOOTPRINT_VIOLATION'));

    process.stdout.write(
      `PASS  reverse-specs-selftest  ${passRes.summary}, negativeMutantsCaught=10/10\n`
    );
  } finally {
    fs.rmSync(baseTmp, { recursive: true, force: true });
  }
}

function parseCli(argv) {
  const opts = { selfTest: false, scenario: null, analysisDir: null, sandboxDir: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--self-test') {
      opts.selfTest = true;
    } else if (arg === '--scenario') {
      opts.scenario = argv[++i];
    } else if (arg === '--analysis-dir') {
      opts.analysisDir = argv[++i];
    } else if (arg === '--sandbox' || arg === '--sandbox-dir') {
      opts.sandboxDir = argv[++i];
    } else {
      throw new Error(`Unknown flag: ${arg}`);
    }
  }
  return opts;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(__filename)) {
  const opts = parseCli(process.argv.slice(2));
  if (opts.selfTest) {
    runSelfTest(opts.sandboxDir ?? process.env.QA11X_SANDBOX_DIR ?? '/tmp/qa-11x-sandbox');
  } else {
    assert.ok(opts.scenario && opts.analysisDir, 'Usage: --scenario <name> --analysis-dir <dir> [--sandbox-dir <dir>]');
    const res = evaluateReverseSpecsBundle({
      scenarioName: opts.scenario,
      analysisDir: opts.analysisDir,
      sandboxScenarioDir: opts.sandboxDir,
    });
    process.stdout.write(`${res.passed ? 'PASS' : 'FAIL'}  ${opts.scenario}  ${res.summary}\n`);
    if (!res.passed) {
      for (const v of res.violations) {
        process.stderr.write(`  - [${v.code}] ${v.file}: ${v.message}\n`);
      }
      process.exit(1);
    }
  }
}
