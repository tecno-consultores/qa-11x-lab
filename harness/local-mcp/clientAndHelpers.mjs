// SPDX-License-Identifier: MIT
// Copyright (C) 2026 QA Testing Blueprints Contributors
// Shared CLI argument parsing, stdio MCP client loader, and assertion helpers for verify-local-mcp.mjs.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class CliUsageError extends Error {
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

export function parseCliArgs(argv, labRoot) {
  const resolvedLabRoot =
    labRoot ??
    (process.env.QA11X_LAB_DIR
      ? path.resolve(process.env.QA11X_LAB_DIR)
      : path.resolve(__dirname, '..', '..'));

  const opts = {
    upstreamDir:
      process.env.QA11X_UPSTREAM_DIR ??
      path.resolve(resolvedLabRoot, '..', 'qa-testing-blueprints'),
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

export async function loadMcpSdkClient(upstreamMcpDir) {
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

export function readJsonFile(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

export function extractToolPayload(toolName, response) {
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

export async function callToolExpectOk(client, name, args) {
  const response = await client.callTool({ name, arguments: args });
  assert.ok(
    !response.isError,
    `Tool '${name}' returned isError=true: ${JSON.stringify(response)}`
  );
  return extractToolPayload(name, response);
}

export async function callToolRaw(client, name, args) {
  const response = await client.callTool({ name, arguments: args });
  const payload = extractToolPayload(name, response);
  return { isError: Boolean(response.isError), payload };
}

export function assertGitZeroFootprint(repoDirs) {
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

export function assertSortedSetEquals(actual, expected, label) {
  const normActual = [...new Set(actual)].sort();
  const normExpected = [...new Set(expected)].sort();
  assert.deepEqual(
    normActual,
    normExpected,
    `${label}: expected stacks [${normExpected.join(', ')}], got [${normActual.join(', ')}]`
  );
}

export function assertExactFindingMatches(actual, expected, fields, label) {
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

export async function verifySubprojectsInspect(client, scenarioDir, expected) {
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
