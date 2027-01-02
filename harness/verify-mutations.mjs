// SPDX-License-Identifier: MIT
// Copyright (C) 2026 QA Testing Blueprints Contributors
// Mutating, governance, and architecture MCP verification suite for disposable sandboxes.

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function resolveInside(baseDir, maybeRel) {
  return path.isAbsolute(maybeRel) ? maybeRel : path.join(baseDir, maybeRel);
}

function readUtf8(filePath) {
  return fs.readFileSync(filePath, 'utf8');
}

function writeUtf8(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function assertToolRegistered(toolSet, toolName) {
  assert.ok(toolSet.has(toolName), `Required MCP tool '${toolName}' is not registered`);
}

function gitDiffForFile(repoDir, relFile) {
  return execFileSync(
    'git',
    ['-c', 'safe.directory=*', '-C', repoDir, 'diff', '--', relFile],
    { encoding: 'utf8' }
  ).trim();
}

function gitCommitNoVerify(repoDir, message) {
  execFileSync(
    'git',
    [
      '-c',
      'safe.directory=*',
      '-c',
      'user.email=lab@qa11x.local',
      '-c',
      'user.name=QA11X Lab',
      '-c',
      'commit.gpgsign=false',
      '-c',
      'tag.gpgsign=false',
      '-c',
      'core.hooksPath=/dev/null',
      '-C',
      repoDir,
      'commit',
      '-q',
      '--no-verify',
      '-m',
      message,
    ],
    { encoding: 'utf8' }
  );
}

async function withEphemeralCopy(ctx, checkId, relPaths, fn) {
  const tmpRoot = path.join(ctx.sandboxDir, `.mut-tmp-${checkId}`);
  fs.rmSync(tmpRoot, { recursive: true, force: true });
  fs.mkdirSync(tmpRoot, { recursive: true });
  try {
    const copies = {};
    for (const relPath of relPaths) {
      const src = path.join(ctx.sandboxDir, relPath);
      assert.ok(fs.existsSync(src), `Missing sandbox source for ephemeral copy: ${src}`);
      const dst = path.join(tmpRoot, relPath);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.cpSync(src, dst, { recursive: true });
      copies[relPath] = dst;
    }
    return await fn(copies, tmpRoot);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

async function checkFetchBundle(ctx) {
  assertToolRegistered(ctx.toolSet, 'fetch_blueprint_bundle');
  const stacks = [
    'ai-evals',
    'bash-scripts',
    'c-cpp',
    'dotnet',
    'fastapi',
    'flutter',
    'go',
    'iac',
    'java',
    'linux-kernel',
    'mobile-appium',
    'node-backend',
    'php',
    'python',
    'react-frontend',
    'rust',
    'vibe-rescue',
    'vue3',
  ];
  let totalFilesSum = 0;
  for (const stack of stacks) {
    const res = await ctx.callToolExpectOk(ctx.client, 'fetch_blueprint_bundle', {
      stack,
      include_common_and_agents: true,
      include_content: false,
    });
    assert.ok(res.total_files > 0, `fetch_blueprint_bundle(${stack}) expected total_files > 0`);
    assert.equal(
      res.content_omitted_for_token_economy,
      true,
      `fetch_blueprint_bundle(${stack}) must omit content by default`
    );
    assert.ok(
      Array.isArray(res.files) && res.files.length === res.total_files,
      `fetch_blueprint_bundle(${stack}) files length mismatch`
    );
    for (const item of res.files) {
      assert.equal(
        item.sha256_verified,
        true,
        `fetch_blueprint_bundle(${stack}) unverified sha256 for '${item.path}'`
      );
    }
    totalFilesSum += res.total_files;
  }

  const pyWithContent = await ctx.callToolExpectOk(ctx.client, 'fetch_blueprint_bundle', {
    stack: 'python',
    include_common_and_agents: false,
    include_content: true,
  });
  assert.ok(pyWithContent.total_files > 0, 'fetch_blueprint_bundle(python, content=true) expected total_files > 0');
  assert.notEqual(
    pyWithContent.content_omitted_for_token_economy,
    true,
    'fetch_blueprint_bundle(python, content=true) must not omit content'
  );
  assert.ok(
    (pyWithContent.files ?? []).every(
      (item) => item.sha256_verified === true && typeof item.content === 'string' && item.content.length > 0
    ),
    'fetch_blueprint_bundle(python, content=true) must return non-empty verified content for all files'
  );

  return `stacks=${stacks.length}/18, files=${totalFilesSum}, contentStack=python(${pyWithContent.total_files}), sha256=OK`;
}

async function checkBootstrapMerge(ctx) {
  assertToolRegistered(ctx.toolSet, 'bootstrap_or_merge_11x');
  return withEphemeralCopy(
    ctx,
    'bootstrap-merge',
    [
      '04-python-cli-and-bash/py-core-lib',
      '02-ecosystem-node-react-rn/api-node',
      '11-ecosystem-go-rust-modern-web/api-go',
      '11-ecosystem-go-rust-modern-web/api-rust',
    ],
    async (copies) => {
      const pyDir = copies['04-python-cli-and-bash/py-core-lib'];
      const apiNodeDir = copies['02-ecosystem-node-react-rn/api-node'];
      const goDir = copies['11-ecosystem-go-rust-modern-web/api-go'];
      const rustDir = copies['11-ecosystem-go-rust-modern-web/api-rust'];

      const dryRes = await ctx.callToolExpectOk(ctx.client, 'bootstrap_or_merge_11x', {
        project_path: pyDir,
        stack: 'python',
        dry_run: true,
        create_backup: true,
      });
      assert.equal(dryRes.dry_run, true, 'bootstrap_or_merge_11x dry_run must return true');
      assert.ok((dryRes.summary?.total_files ?? 0) > 0, 'dry_run summary.total_files must be > 0');
      ctx.assertGitZeroFootprint([pyDir]);

      const pyRes = await ctx.callToolExpectOk(ctx.client, 'bootstrap_or_merge_11x', {
        project_path: pyDir,
        stack: 'python',
        dry_run: false,
        create_backup: true,
      });
      assert.equal(pyRes.dry_run, false, 'bootstrap_or_merge_11x apply must return dry_run=false');
      assert.ok((pyRes.applied_changes ?? []).length > 0, 'py-core-lib applied_changes must be non-empty');
      assert.ok(
        readUtf8(path.join(pyDir, 'AGENTS.md')).includes('QA_11X_MCP_CONNECTOR_START'),
        'py-core-lib AGENTS.md must contain QA_11X_MCP_CONNECTOR_START'
      );
      assert.ok(
        readUtf8(path.join(pyDir, 'pyproject.toml')).includes('name = "py-core-lib"'),
        'py-core-lib pyproject.toml must preserve project name'
      );
      assert.equal(gitDiffForFile(pyDir, 'src/calculator.py'), '', 'py-core-lib source must stay untouched');
      // B-001 / LAB2-P01: mutmut_gates.py (script .py no-shebang) NO debe recibir +x (0o111 == 0)
      const mutmutGatesPath = path.join(pyDir, 'mutmut_gates.py');
      assert.ok(fs.existsSync(mutmutGatesPath), `Expected bootstrapped python mutmut_gates.py at ${mutmutGatesPath}`);
      assert.equal(
        fs.statSync(mutmutGatesPath).mode & 0o111,
        0,
        'mutmut_gates.py must not have executable permission bits set (mode & 0o111 === 0)'
      );
      // Brownfield second pass on py-core-lib with pre-seeded tox.ini (no mutmut_gates.py pre-seed)
      const toxPath = path.join(pyDir, 'tox.ini');
      fs.writeFileSync(toxPath, '[tox]\nenvlist = py315\n', 'utf8');
      await ctx.callToolExpectOk(ctx.client, 'bootstrap_or_merge_11x', {
        project_path: pyDir,
        stack: 'python',
        dry_run: false,
        create_backup: true,
      });
      assert.equal(
        readUtf8(toxPath).includes('# --- Añadido por QA 11X Blueprints ---'),
        false,
        'Brownfield tox.ini must never be corrupted with gitignore/npmrc merge markers'
      );

      // Brownfield double-pass on api-node with tsconfig.json + vitest.config.ts pre-seeded
      const tsConfigPath = path.join(apiNodeDir, 'tsconfig.json');
      if (!fs.existsSync(tsConfigPath)) {
        fs.writeFileSync(tsConfigPath, JSON.stringify({ compilerOptions: { strict: true, target: 'ES2022' } }, null, 2), 'utf8');
      }
      const nodeRes = await ctx.callToolExpectOk(ctx.client, 'bootstrap_or_merge_11x', {
        project_path: apiNodeDir,
        stack: 'node-backend',
        dry_run: false,
        create_backup: true,
      });
      assert.equal(nodeRes.dry_run, false, 'api-node bootstrap must return dry_run=false');
      assert.ok(
        readUtf8(path.join(apiNodeDir, 'AGENTS.md')).includes('QA_11X_MCP_CONNECTOR_START'),
        'api-node AGENTS.md must contain QA_11X_MCP_CONNECTOR_START'
      );
      const pkg = readUtf8(path.join(apiNodeDir, 'package.json'));
      for (const dep of ['"express"', '"zod"', '"@sentry/node"']) {
        assert.ok(pkg.includes(dep), `api-node package.json must preserve ${dep}`);
      }
      const vitestCfgPath = path.join(apiNodeDir, 'vitest.config.ts');
      assert.ok(fs.existsSync(vitestCfgPath), `Expected bootstrapped node-backend vitest.config.ts at ${vitestCfgPath}`);
      assert.ok(
        readUtf8(vitestCfgPath).includes('include:'),
        'bootstrapped node-backend vitest.config.ts must define explicit Vitest 4 coverage.include'
      );
      // Second brownfield pass: tsconfig.json must remain valid JSON and vitest.config.ts must stay clean
      await ctx.callToolExpectOk(ctx.client, 'bootstrap_or_merge_11x', {
        project_path: apiNodeDir,
        stack: 'node-backend',
        dry_run: false,
        create_backup: true,
      });
      const parsedTsConfig = JSON.parse(readUtf8(tsConfigPath));
      assert.equal(typeof parsedTsConfig, 'object', 'api-node tsconfig.json must remain valid JSON after double brownfield pass');
      assert.equal(
        readUtf8(tsConfigPath).includes('# --- Añadido por QA 11X Blueprints ---'),
        false,
        'api-node tsconfig.json must not contain # --- Añadido... corruption markers'
      );
      assert.equal(
        readUtf8(vitestCfgPath).includes('# --- Añadido por QA 11X Blueprints ---'),
        false,
        'api-node vitest.config.ts must not contain # --- Añadido... corruption markers'
      );
      assert.equal(gitDiffForFile(apiNodeDir, 'src/server.ts'), '', 'api-node src/server.ts must stay untouched');

      const canonicalGitignoreEntries = [
        'graphify-out/',
        '.agents/ACTIVE_TASK.md',
        '.agents/.qa-evidence.json',
        '.agents/.qa-11x-version',
        '.agents/.cache/',
        '.agents/backups/',
        '.agents/proposals/',
        '.agents/artifacts/',
        '.agents/tmp/',
        '.agents/mcp_config.json',
        '*.11x-backup',
        '*.11x-incoming',
        '.agents/**/*.bak',
      ];

      // Brownfield double-pass on api-go with pre-seeded .golangci.yml + canonical .gitignore verification (B-011)
      const golangciPath = path.join(goDir, '.golangci.yml');
      fs.writeFileSync(golangciPath, 'version: "2"\nlinters:\n  default: standard\n', 'utf8');
      const goRes = await ctx.callToolExpectOk(ctx.client, 'bootstrap_or_merge_11x', {
        project_path: goDir,
        stack: 'go',
        dry_run: false,
        create_backup: true,
      });
      await ctx.callToolExpectOk(ctx.client, 'bootstrap_or_merge_11x', {
        project_path: goDir,
        stack: 'go',
        dry_run: false,
        create_backup: true,
      });
      assert.ok((goRes.applied_changes ?? []).length > 0, 'api-go applied_changes must be non-empty');
      assert.ok(
        readUtf8(path.join(goDir, 'go.mod')).includes('module acme.local/telemetry'),
        'api-go go.mod must stay intact'
      );
      assert.equal(
        readUtf8(golangciPath).includes('# --- Añadido por QA 11X Blueprints ---'),
        false,
        'api-go .golangci.yml must not be corrupted on brownfield pass'
      );
      const goGitignore = readUtf8(path.join(goDir, '.gitignore'));
      for (const entry of canonicalGitignoreEntries) {
        assert.ok(goGitignore.includes(entry), `api-go .gitignore missing canonical entry '${entry}'`);
      }
      assert.equal(gitDiffForFile(goDir, 'cmd/server/main.go'), '', 'api-go source must stay untouched');

      // Brownfield double-pass on api-rust with pre-seeded deny.toml + canonical .gitignore verification (B-011)
      const denyTomlPath = path.join(rustDir, 'deny.toml');
      fs.writeFileSync(denyTomlPath, '[advisories]\nignore = []\n', 'utf8');
      const rustRes = await ctx.callToolExpectOk(ctx.client, 'bootstrap_or_merge_11x', {
        project_path: rustDir,
        stack: 'rust',
        dry_run: false,
        create_backup: true,
      });
      await ctx.callToolExpectOk(ctx.client, 'bootstrap_or_merge_11x', {
        project_path: rustDir,
        stack: 'rust',
        dry_run: false,
        create_backup: true,
      });
      assert.ok((rustRes.applied_changes ?? []).length > 0, 'api-rust applied_changes must be non-empty');
      assert.ok(
        readUtf8(path.join(rustDir, 'Cargo.toml')).includes('name = "billing-rs"'),
        'api-rust Cargo.toml must stay intact'
      );
      assert.equal(
        readUtf8(denyTomlPath).includes('# --- Añadido por QA 11X Blueprints ---'),
        false,
        'api-rust deny.toml must not be corrupted on brownfield pass'
      );
      const rustGitignore = readUtf8(path.join(rustDir, '.gitignore'));
      for (const entry of canonicalGitignoreEntries) {
        assert.ok(rustGitignore.includes(entry), `api-rust .gitignore missing canonical entry '${entry}'`);
      }
      assert.equal(gitDiffForFile(rustDir, 'src/main.rs'), '', 'api-rust source must stay untouched');

      // LAB-P09 / R-005: ephemeral /tmp symlink escape guard on bootstrap_or_merge_11x (.gitignore apply + AGENTS.md dry_run)
      const symTarget = path.join(ctx.sandboxDir, '.mut-tmp-symlink-outside-target');
      const symWs = path.join(ctx.sandboxDir, '.mut-tmp-symlink-ws');
      const symAgentsWs = path.join(ctx.sandboxDir, '.mut-tmp-symlink-agents-ws');
      fs.rmSync(symTarget, { recursive: true, force: true });
      fs.rmSync(symWs, { recursive: true, force: true });
      fs.rmSync(symAgentsWs, { recursive: true, force: true });
      fs.mkdirSync(symTarget, { recursive: true });
      fs.mkdirSync(symWs, { recursive: true });
      fs.mkdirSync(symAgentsWs, { recursive: true });
      try {
        fs.writeFileSync(path.join(symTarget, 'secret.txt'), 'outside\n', 'utf8');
        fs.symlinkSync(path.join(symTarget, 'secret.txt'), path.join(symWs, '.gitignore'));
        const symRes = await ctx.client.callTool({
          name: 'bootstrap_or_merge_11x',
          arguments: {
            project_path: symWs,
            stack: 'python',
            dry_run: false,
            create_backup: false,
          },
        });
        assert.equal(
          readUtf8(path.join(symTarget, 'secret.txt')),
          'outside\n',
          'Symlink target outside workspace must never be overwritten by bootstrap_or_merge_11x'
        );
        assert.ok(
          symRes.isError === true || JSON.stringify(symRes).toLowerCase().includes('symlink'),
          `Expected fail-closed symlink rejection on .gitignore, got: ${JSON.stringify(symRes).slice(0, 240)}`
        );

        // R-005 probe 2: AGENTS.md symlink escape must fail closed even during dry_run=true
        fs.symlinkSync(path.join(symTarget, 'secret.txt'), path.join(symAgentsWs, 'AGENTS.md'));
        const symAgentsRes = await ctx.client.callTool({
          name: 'bootstrap_or_merge_11x',
          arguments: {
            project_path: symAgentsWs,
            stack: 'python',
            dry_run: true,
            create_backup: false,
          },
        });
        assert.equal(
          readUtf8(path.join(symTarget, 'secret.txt')),
          'outside\n',
          'Symlink target outside workspace must stay untouched on AGENTS.md dry_run probe'
        );
        assert.equal(
          symAgentsRes.isError,
          true,
          `Expected isError=true on AGENTS.md symlink escape (dry_run=true), got: ${JSON.stringify(symAgentsRes).slice(0, 240)}`
        );
      } finally {
        fs.rmSync(symTarget, { recursive: true, force: true });
        fs.rmSync(symWs, { recursive: true, force: true });
        fs.rmSync(symAgentsWs, { recursive: true, force: true });
      }

      return `pyChanges=${pyRes.applied_changes.length}(mutmutNoExec=OK), nodeDoublePass=OK, goChanges=${goRes.applied_changes.length}(13gitignore=OK), rustChanges=${rustRes.applied_changes.length}(13gitignore=OK), symlinkGuard=OK`;
    }
  );
}

async function checkInitAgentsAndCalm(ctx) {
  assertToolRegistered(ctx.toolSet, 'init_or_append_agents_md');
  assertToolRegistered(ctx.toolSet, 'validate_calm_architecture');
  return withEphemeralCopy(ctx, 'init-agents-calm', ['04-python-cli-and-bash/ops-scripts'], async (copies) => {
    const opsDir = copies['04-python-cli-and-bash/ops-scripts'];

    const dryRes = await ctx.callToolExpectOk(ctx.client, 'init_or_append_agents_md', {
      project_path: opsDir,
      dry_run: true,
      lang: 'es',
      tier: 'standard',
      governance_docs: ['CHANGELOG.md', 'architecture/calm.json'],
    });
    assert.equal(dryRes.action, 'dry_run', 'init_or_append_agents_md dry_run must return action=dry_run');
    ctx.assertGitZeroFootprint([opsDir]);

    const applyRes = await ctx.callToolExpectOk(ctx.client, 'init_or_append_agents_md', {
      project_path: opsDir,
      dry_run: false,
      lang: 'es',
      tier: 'standard',
      governance_docs: ['CHANGELOG.md', 'architecture/calm.json'],
    });
    assert.equal(applyRes.action, 'created', 'init_or_append_agents_md apply must return action=created');
    assert.equal(applyRes.effective_tier, 'standard', 'effective_tier must be standard');
    assert.equal(applyRes.tier_confirmed_by_user, true, 'tier_confirmed_by_user must be true');

    for (const rel of ['AGENTS.md', '.qa-11x.json', 'CHANGELOG.md', 'architecture/ops-scripts.calm.json']) {
      assert.ok(fs.existsSync(path.join(opsDir, rel)), `Expected generated governance file '${rel}'`);
    }
    const qaCfg = JSON.parse(readUtf8(path.join(opsDir, '.qa-11x.json')));
    assert.equal(qaCfg.tier, 'standard', '.qa-11x.json tier must be standard');
    assert.equal(qaCfg.tierConfirmedByUser, true, '.qa-11x.json tierConfirmedByUser must be true');

    const agentsPath = path.join(opsDir, 'AGENTS.md');
    const agentsBefore = readUtf8(agentsPath);
    const idemRes = await ctx.callToolExpectOk(ctx.client, 'init_or_append_agents_md', {
      project_path: opsDir,
      dry_run: false,
      lang: 'es',
    });
    assert.ok(
      ['unchanged', 'updated_block'].includes(idemRes.action),
      `Idempotent re-run must return action=unchanged|updated_block, got ${idemRes.action}`
    );
    assert.equal(
      readUtf8(agentsPath),
      agentsBefore,
      'Idempotent re-run must preserve exact AGENTS.md content'
    );

    const calmOk = await ctx.callToolExpectOk(ctx.client, 'validate_calm_architecture', {
      workspaceRoot: opsDir,
      architecturePath: 'architecture/ops-scripts.calm.json',
      profile: 'generic',
    });
    assert.equal(calmOk.valid, true, `Generated CALM model must be valid: ${JSON.stringify(calmOk.violations)}`);
    assert.equal((calmOk.violations ?? []).length, 0, 'Nominal CALM validation must report 0 violations');
    assert.ok((calmOk.nodeCount ?? 0) >= 1, 'Nominal CALM validation must report nodeCount >= 1');

    const calmBad = await ctx.callToolRaw(ctx.client, 'validate_calm_architecture', {
      workspaceRoot: opsDir,
      architecturePath: '../escape.json',
      profile: 'generic',
    });
    assert.equal(calmBad.isError, true, 'Path traversal CALM path must return isError=true');
    const calmBadBlocked =
      calmBad.payload.valid === false || calmBad.payload.ok === false;
    assert.equal(
      calmBadBlocked,
      true,
      `Path traversal CALM path must return valid=false or ok=false, got ${JSON.stringify(calmBad.payload)}`
    );
    const hasTraversalCode =
      (calmBad.payload.violations ?? []).some((v) => v.code === 'PATH_TRAVERSAL') ||
      /SEC-PATH-01|PATH_TRAVERSAL/.test(String(calmBad.payload.summary ?? ''));
    assert.ok(
      hasTraversalCode,
      `Expected PATH_TRAVERSAL or [SEC-PATH-01] block, got ${JSON.stringify(calmBad.payload)}`
    );

    return `tier=${qaCfg.tier}, calmNodes=${calmOk.nodeCount}, traversalBlocked=OK`;
  });
}

async function checkReconcileGovernance(ctx) {
  assertToolRegistered(ctx.toolSet, 'reconcile_agents_governance');
  return withEphemeralCopy(ctx, 'reconcile-governance', ['04-python-cli-and-bash/py-core-lib'], async (copies) => {
    const pyDir = copies['04-python-cli-and-bash/py-core-lib'];
    const seededRule = path.join(pyDir, '.agents', 'rules', 'mandatory_qa_pyramid_and_doc_sync.md');
    const shadowSkill = path.join(pyDir, '.agents', 'skills', 'qa-11x-architect', 'SKILL.md');

    writeUtf8(
      seededRule,
      [
        '# Canonical Rule',
        '',
        '## Mandatory Directive: QA 11X Pyramid',
        'Run all tests inside Docker.',
        '',
        '## Custom Calculator Domain Invariant',
        'Never round subtotal below zero.',
        '',
      ].join('\n')
    );
    writeUtf8(shadowSkill, '# shadow skill\n');

    const dryRes = await ctx.callToolExpectOk(ctx.client, 'reconcile_agents_governance', {
      project_path: pyDir,
      dry_run: true,
    });
    assert.equal(dryRes.dry_run, true, 'reconcile_agents_governance dry_run must return true');
    assert.ok(
      (dryRes.removed_duplicate_sections_count ?? 0) >= 1,
      'dry_run must detect >= 1 duplicate promoted section'
    );
    assert.ok(fs.existsSync(shadowSkill), 'dry_run must NOT delete shadow skill');

    const applyRes = await ctx.callToolExpectOk(ctx.client, 'reconcile_agents_governance', {
      project_path: pyDir,
      dry_run: false,
    });
    assert.equal(applyRes.dry_run, false, 'reconcile_agents_governance apply must return dry_run=false');
    assert.ok(
      (applyRes.removed_duplicate_sections_count ?? 0) >= 1,
      'apply must remove >= 1 duplicate promoted section'
    );
    assert.ok(applyRes.backup_dir, 'apply must return backup_dir');
    assert.ok(
      fs.existsSync(resolveInside(pyDir, applyRes.backup_dir)),
      `backup_dir missing on disk: ${applyRes.backup_dir}`
    );
    assert.equal(fs.existsSync(shadowSkill), false, 'apply must prune shadow skill');
    assert.ok(applyRes.domain_rules_file, 'apply must extract domain_rules_file');
    const domainText = readUtf8(resolveInside(pyDir, applyRes.domain_rules_file));
    assert.ok(
      domainText.includes('Never round subtotal below zero.'),
      'domain_rules_file must preserve custom domain invariant'
    );

    return `removed=${applyRes.removed_duplicate_sections_count}, domainRules=OK`;
  });
}

async function checkVibeRemediation(ctx) {
  assertToolRegistered(ctx.toolSet, 'audit_vibe_prototype');
  return withEphemeralCopy(ctx, 'vibe-remediation', ['06-vibe-dirty-prototype'], async (copies) => {
    const vibeDir = copies['06-vibe-dirty-prototype'];
    const appDir = path.join(vibeDir, 'app');

    const res = await ctx.callToolExpectOk(ctx.client, 'audit_vibe_prototype', {
      workspaceRoot: vibeDir,
      targetDir: 'app',
      dryRun: false,
      remediationSubdir: 'qa11x-rescue',
    });
    assert.equal(res.dryRun, false, 'audit_vibe_prototype dryRun must be false');
    assert.equal(res.verdict, 'RESCUE_REQUIRED', `Expected RESCUE_REQUIRED, got ${res.verdict}`);
    assert.ok(
      Array.isArray(res.writtenFiles) && res.writtenFiles.length >= 3,
      `Expected >= 3 writtenFiles, got ${JSON.stringify(res.writtenFiles)}`
    );

    for (const emitted of res.writtenFiles) {
      const candApp = resolveInside(appDir, emitted);
      const fullPath = fs.existsSync(candApp) ? candApp : resolveInside(vibeDir, emitted);
      assert.ok(fs.existsSync(fullPath), `Emitted remediation file missing: ${fullPath}`);
      const text = readUtf8(fullPath);
      assert.ok(text.trim().length > 0, `Emitted remediation file is empty: ${fullPath}`);
      assert.equal(
        text.includes('FAKE_TEST_ONLY_SUPABASE_SERVICE_ROLE_0000000000'),
        false,
        `Emitted remediation file '${fullPath}' leaked raw secret`
      );
    }

    const idemRes = await ctx.callToolExpectOk(ctx.client, 'audit_vibe_prototype', {
      workspaceRoot: vibeDir,
      targetDir: 'app',
      dryRun: false,
      remediationSubdir: 'qa11x-rescue',
    });
    assert.equal((idemRes.writtenFiles ?? []).length, 0, 'Idempotent re-run must write 0 new files');
    assert.ok(
      (idemRes.skippedExistingFiles ?? []).length >= 3,
      `Expected >= 3 skippedExistingFiles on re-run, got ${JSON.stringify(idemRes.skippedExistingFiles)}`
    );

    return `written=${res.writtenFiles.length}, skippedOnRerun=${idemRes.skippedExistingFiles.length}`;
  });
}

async function checkFlightRecorder(ctx) {
  assertToolRegistered(ctx.toolSet, 'session_flight_recorder');
  return withEphemeralCopy(ctx, 'flight-recorder', ['04-python-cli-and-bash/ops-scripts'], async (copies) => {
    const opsDir = copies['04-python-cli-and-bash/ops-scripts'];

    const saveRes = await ctx.callToolExpectOk(ctx.client, 'session_flight_recorder', {
      project_path: opsDir,
      action: 'save',
      task_id: 'LAB-MUT-01',
      active_step: 'M1',
      intent_140chars: 'Validate atomic flight recorder save/recover/clear',
      planned_steps: ['M1', 'M2'],
      completed_steps: [],
      spec_path: 'docs/specs/features/ops-rotation.spec.md',
    });
    assert.equal(saveRes.status, 'PASSED', 'flight recorder save must pass');
    assert.equal(saveRes.checkpoint?.task_id, 'LAB-MUT-01', 'saved checkpoint task_id mismatch');
    assert.equal(
      saveRes.checkpoint?.spec_path,
      'docs/specs/features/ops-rotation.spec.md',
      'saved checkpoint must anchor spec_path'
    );
    assert.ok(
      fs.existsSync(path.join(opsDir, '.agents', '.cache', 'session_checkpoint.json')),
      'session_checkpoint.json missing on disk'
    );
    const activeTaskPath = path.join(opsDir, '.agents', 'ACTIVE_TASK.md');
    assert.ok(fs.existsSync(activeTaskPath), 'ACTIVE_TASK.md missing on disk');
    const activeTaskMd = readUtf8(activeTaskPath);
    assert.ok(
      activeTaskMd.includes('docs/specs/features/ops-rotation.spec.md'),
      `ACTIVE_TASK.md must project anchored spec_path, got:\n${activeTaskMd}`
    );

    // Subsequent save without spec_path must preserve prior spec_path
    const savePreserveRes = await ctx.callToolExpectOk(ctx.client, 'session_flight_recorder', {
      project_path: opsDir,
      action: 'save',
      task_id: 'LAB-MUT-01',
      active_step: 'M2',
      intent_140chars: 'Validate spec_path preservation across saves',
      planned_steps: ['M2'],
      completed_steps: ['M1'],
    });
    assert.equal(
      savePreserveRes.checkpoint?.spec_path,
      'docs/specs/features/ops-rotation.spec.md',
      'subsequent save without spec_path must preserve existing spec_path'
    );

    // Traversal spec_path must be rejected
    const badSpecRes = await ctx.callToolRaw(ctx.client, 'session_flight_recorder', {
      project_path: opsDir,
      action: 'save',
      task_id: 'LAB-MUT-01',
      active_step: 'M2',
      intent_140chars: 'Reject traversal spec_path',
      spec_path: '../../etc/passwd.md',
    });
    assert.ok(
      badSpecRes.isError || badSpecRes.payload?.status === 'FAILED',
      `Expected traversal spec_path rejection, got ${JSON.stringify(badSpecRes.payload)}`
    );

    const recRes = await ctx.callToolExpectOk(ctx.client, 'session_flight_recorder', {
      project_path: opsDir,
      action: 'recover',
    });
    assert.equal(recRes.status, 'PASSED', 'flight recorder recover must pass');
    assert.equal(recRes.checkpoint?.task_id, 'LAB-MUT-01', 'recovered task_id mismatch');
    assert.equal(recRes.checkpoint?.active_step, 'M2', 'recovered active_step mismatch');
    assert.equal(
      recRes.checkpoint?.spec_path,
      'docs/specs/features/ops-rotation.spec.md',
      'recovered spec_path mismatch'
    );
    assert.equal(recRes.git_live?.git_available, true, 'recover git_live.git_available must be true');

    const clrRes = await ctx.callToolExpectOk(ctx.client, 'session_flight_recorder', {
      project_path: opsDir,
      action: 'clear',
      reason: 'Mutation suite verified',
    });
    assert.equal(clrRes.status, 'PASSED', 'flight recorder clear must pass');
    assert.equal(
      clrRes.checkpoint?.status,
      'CERTIFIED_CLEAN',
      `Expected CERTIFIED_CLEAN, got ${clrRes.checkpoint?.status}`
    );
    assert.equal(
      clrRes.checkpoint?.spec_path,
      undefined,
      `clear must strip spec_path, got ${clrRes.checkpoint?.spec_path}`
    );
    if (typeof clrRes.memory_handoff_hint === 'string') {
      assert.ok(
        clrRes.memory_handoff_hint.length <= 500,
        `memory_handoff_hint exceeded 500 chars (${clrRes.memory_handoff_hint.length})`
      );
      assert.equal(
        /sk_live_|ghp_|BEGIN PRIVATE KEY/.test(clrRes.memory_handoff_hint),
        false,
        'memory_handoff_hint leaked raw secret pattern (SEC-06)'
      );
    }

    return `backend=${saveRes.backend}, specPath=ANCHORED+CLEARED, handoffHint<=500, status=${clrRes.checkpoint.status}`;
  });
}

async function checkEvolutionProposal(ctx) {
  assertToolRegistered(ctx.toolSet, 'propose_skill_evolution_pr');
  return withEphemeralCopy(ctx, 'evolution-proposal', ['04-python-cli-and-bash/py-core-lib'], async (copies) => {
    const pyDir = copies['04-python-cli-and-bash/py-core-lib'];

    const propDry = await ctx.callToolExpectOk(ctx.client, 'propose_skill_evolution_pr', {
      project_path: pyDir,
      target_blueprint_file: '.agents/skills/qa-11x-architect/SKILL.md',
      improvement_title: 'Clarify offline sandbox verification pattern',
      empirical_rationale: 'Observed offline mutation testing pattern across disposable polyrepo sandboxes.',
      proposed_content_or_snippet: 'Document offline mutation verification against disposable sandboxes.',
      dry_run: true,
      prefer_offline_fallback: true,
    });
    assert.equal(
      fs.existsSync(resolveInside(pyDir, propDry.local_proposal_file)),
      false,
      'dry_run=true must not write local_proposal_file to disk'
    );

    const propRes = await ctx.callToolExpectOk(ctx.client, 'propose_skill_evolution_pr', {
      project_path: pyDir,
      target_blueprint_file: '.agents/skills/qa-11x-architect/SKILL.md',
      improvement_title: 'Clarify offline sandbox verification pattern',
      empirical_rationale: 'Observed offline mutation testing pattern across disposable polyrepo sandboxes.',
      proposed_content_or_snippet: 'Document offline mutation verification against disposable sandboxes.',
      dry_run: false,
      prefer_offline_fallback: true,
    });
    assert.equal(
      propRes.status,
      'PROPOSAL_FILE_AND_URL_GENERATED',
      `Unexpected proposal status: ${propRes.status}`
    );
    assert.equal(propRes.primary_channel, 'email', 'primary_channel must be email');
    assert.equal(propRes.support_email, 'soporte@tecnoconsultores.net', 'support_email mismatch');
    assert.ok(
      (propRes.prefilled_mailto_url ?? '').length <= 2000,
      'prefilled_mailto_url exceeds 2000 chars'
    );
    assert.ok(
      fs.existsSync(resolveInside(pyDir, propRes.local_proposal_file)),
      `local_proposal_file missing: ${propRes.local_proposal_file}`
    );

    return 'proposal=OK(dry+apply)';
  });
}

async function checkBlastRadiusAndClean(ctx) {
  assertToolRegistered(ctx.toolSet, 'inspect_ast_blast_radius');
  assertToolRegistered(ctx.toolSet, 'clean_workspace_11x');
  return withEphemeralCopy(ctx, 'blast-radius-clean', ['04-python-cli-and-bash/py-core-lib'], async (copies) => {
    const pyDir = copies['04-python-cli-and-bash/py-core-lib'];

    writeUtf8(
      path.join(pyDir, 'graphify-out', 'graph.json'),
      JSON.stringify({
        directed: true,
        nodes: [
          { id: 'src_calculator', label: 'weighted_average', source_file: 'src/calculator.py' },
          {
            id: 'tests_test_calculator',
            label: 'test_weighted_average_valid_and_invalid',
            source_file: 'tests/test_calculator.unit.py',
          },
        ],
        links: [{ source: 'tests_test_calculator', target: 'src_calculator', relation: 'calls' }],
      })
    );

    const calcPath = path.join(pyDir, 'src', 'calculator.py');
    fs.appendFileSync(calcPath, '\n# mutation suite git signal check\n', 'utf8');
    execFileSync(
      'git',
      ['-c', 'safe.directory=*', '-C', pyDir, 'add', 'src/calculator.py'],
      { encoding: 'utf8' }
    );
    gitCommitNoVerify(pyDir, 'fix: tune weighted_average comment');

    const blast = await ctx.callToolExpectOk(ctx.client, 'inspect_ast_blast_radius', {
      project_path: pyDir,
      target_symbol: 'weighted_average',
      changed_since_ref: 'HEAD~1',
      include_git_signals: true,
    });
    assert.equal(blast.ast_graph_detected, true, 'ast_graph_detected must be true');
    assert.ok(
      (blast.dependent_files ?? []).some((f) => f.includes('test_calculator.unit.py')),
      `Expected dependent test_calculator.unit.py, got ${JSON.stringify(blast.dependent_files)}`
    );
    assert.equal(blast.diff_bundle?.base_ref, 'HEAD~1', 'diff_bundle.base_ref must be HEAD~1');
    assert.equal(blast.git_signals?.detected, true, 'git_signals.detected must be true');

    const pytestCacheFile = path.join(pyDir, '.pytest_cache', 'dummy');
    const mypyCacheFile = path.join(pyDir, '.mypy_cache', 'dummy');
    const angularCacheFile = path.join(pyDir, '.angular', 'cache.bin');
    const goCacheFile = path.join(pyDir, '.gocache', 'build.bin');
    const targetClassFile = path.join(pyDir, 'target', 'classes', 'Dummy.class');
    const jacocoReportFile = path.join(pyDir, 'target', 'site', 'jacoco', 'jacoco.xml');
    const junitFile = path.join(pyDir, 'junit.xml');
    const protectedState = path.join(pyDir, '.agents', '.cache', 'certify_state.json');
    writeUtf8(pytestCacheFile, 'cache\n');
    writeUtf8(mypyCacheFile, 'cache\n');
    writeUtf8(angularCacheFile, 'cache\n');
    writeUtf8(goCacheFile, 'cache\n');
    writeUtf8(targetClassFile, 'bytecode\n');
    writeUtf8(jacocoReportFile, '<report name="jacoco"/>\n');
    writeUtf8(junitFile, '<testsuite/>\n');
    writeUtf8(protectedState, '{"consecutive_failures":0}\n');

    const cleanDry = await ctx.callToolExpectOk(ctx.client, 'clean_workspace_11x', {
      project_path: pyDir,
      dry_run: true,
      deep_prune: false,
    });
    assert.equal((cleanDry.removed_targets ?? []).length, 0, 'clean dry_run must remove 0 targets');
    for (const tok of ['.pytest_cache', '.mypy_cache', '.angular', '.gocache']) {
      assert.ok(
        (cleanDry.found_targets ?? []).some((t) => t.includes(tok)),
        `clean dry_run missing L1 cache '${tok}' in found_targets`
      );
    }
    assert.ok(
      (cleanDry.preserved_reports ?? []).some((r) => r.includes('junit.xml')),
      `clean dry_run must preserve L2 report 'junit.xml' in preserved_reports: ${JSON.stringify(cleanDry.preserved_reports)}`
    );
    assert.ok(fs.existsSync(junitFile), 'clean dry_run must not delete junit.xml');
    assert.ok(fs.existsSync(jacocoReportFile), 'clean dry_run must not delete target/site/jacoco');

    const cleanL1 = await ctx.callToolExpectOk(ctx.client, 'clean_workspace_11x', {
      project_path: pyDir,
      dry_run: false,
      deep_prune: false,
    });
    for (const tok of ['.pytest_cache', '.mypy_cache', '.angular', '.gocache']) {
      assert.ok(
        (cleanL1.removed_targets ?? []).some((t) => t.includes(tok)),
        `clean L1 apply missing '${tok}' in removed_targets`
      );
    }
    assert.equal(fs.existsSync(path.join(pyDir, '.pytest_cache')), false, '.pytest_cache must be removed');
    assert.equal(fs.existsSync(path.join(pyDir, '.mypy_cache')), false, '.mypy_cache must be removed');
    assert.equal(fs.existsSync(path.join(pyDir, '.angular')), false, '.angular must be removed');
    assert.equal(fs.existsSync(path.join(pyDir, '.gocache')), false, '.gocache must be removed');
    assert.equal(fs.existsSync(targetClassFile), false, 'target/classes must be removed by L1 cleanup');
    assert.ok(fs.existsSync(jacocoReportFile), 'L2 report target/site/jacoco must be preserved by default');
    assert.ok(fs.existsSync(junitFile), 'L2 report junit.xml must be preserved by default');
    assert.ok(fs.existsSync(protectedState), 'protected certify_state.json must be preserved');

    const cleanL2 = await ctx.callToolExpectOk(ctx.client, 'clean_workspace_11x', {
      project_path: pyDir,
      dry_run: false,
      include_reports: true,
      deep_prune: false,
    });
    assert.ok(
      (cleanL2.removed_targets ?? []).some((t) => t.includes('junit.xml')),
      'clean with include_reports=true must remove junit.xml'
    );
    assert.equal(fs.existsSync(junitFile), false, 'junit.xml must be removed when include_reports=true');
    assert.equal(fs.existsSync(jacocoReportFile), false, 'target/site/jacoco must be removed when include_reports=true');
    assert.ok(fs.existsSync(protectedState), 'protected certify_state.json must still be preserved');

    return `blastDeps=${blast.dependent_files.length}, cleanedL1=${cleanL1.removed_targets.length}, cleanedL2=${cleanL2.removed_targets.length}`;
  });
}

async function checkRedGreenTddGate(ctx) {
  assertToolRegistered(ctx.toolSet, 'certify_11x_gate');
  return withEphemeralCopy(ctx, 'red-green-tdd', ['13-compliant-polyglot-stacks/go-service'], async (copies) => {
    const goDir = copies['13-compliant-polyglot-stacks/go-service'];
    const srcFile = path.join(goDir, 'internal', 'calc', 'calc.go');
    const origContent = readUtf8(srcFile);
    const evidencePath = path.join(goDir, '.agents', '.qa-evidence.json');

    // 1. Dirty code without RED->GREEN evidence must fail opt-in cryptographic TDD gate
    writeUtf8(srcFile, `${origContent}\n// dirty change before RED->GREEN\n`);
    const redMissing = await ctx.callToolExpectOk(ctx.client, 'certify_11x_gate', {
      project_path: goDir,
      require_lint_evidence: false,
      require_unit_evidence: false,
      require_red_green_evidence: true,
      strict: false,
    });
    assert.equal(redMissing.gate_passed, false, 'certify with require_red_green_evidence must fail without stamps');
    assert.equal(
      redMissing.check_statuses?.red_green_evidence_verified,
      'FAILED',
      `Expected red_green_evidence_verified=FAILED, got ${redMissing.check_statuses?.red_green_evidence_verified}`
    );

    // 2. Offline replay rejection: identical fingerprint for RED and GREEN must fail
    const headSha = execFileSync(
      'git',
      ['-c', 'safe.directory=*', '-C', goDir, 'rev-parse', '--verify', 'HEAD'],
      { encoding: 'utf8' }
    ).trim();
    const curBytes = fs.readFileSync(srcFile);
    const fileDigest = crypto.createHash('sha256').update(curBytes).digest('hex');
    const curFingerprint = crypto
      .createHash('sha256')
      .update(`HEAD:${headSha}\ninternal/calc/calc.go:${fileDigest}\n`)
      .digest('hex');

    writeUtf8(
      evidencePath,
      JSON.stringify(
        {
          version: 1,
          red_verified: {
            unit: {
              head_sha: headSha,
              fingerprint: curFingerprint,
              failed_count: 1,
              recorded_at: '2026-12-02T10:00:00.000Z',
            },
          },
          stages: {
            unit: {
              fingerprint: curFingerprint,
              recorded_at: '2026-12-02T10:05:00.000Z',
            },
          },
        },
        null,
        2
      )
    );

    const replayRejected = await ctx.callToolExpectOk(ctx.client, 'certify_11x_gate', {
      project_path: goDir,
      require_lint_evidence: false,
      require_unit_evidence: false,
      require_red_green_evidence: true,
      strict: false,
    });
    assert.equal(replayRejected.gate_passed, false, 'Identical RED/GREEN fingerprint replay must fail certify');
    assert.equal(
      replayRejected.check_statuses?.red_green_evidence_verified,
      'FAILED',
      `Expected replay red_green_evidence_verified=FAILED, got ${replayRejected.check_statuses?.red_green_evidence_verified}`
    );

    // 3. Valid HEAD-bound RED stamp (different fingerprint) + current GREEN stamp (later timestamp)
    const redFingerprint = crypto
      .createHash('sha256')
      .update(`HEAD:${headSha}\ninternal/calc/calc.go:${'0'.repeat(64)}\n`)
      .digest('hex');

    writeUtf8(
      evidencePath,
      JSON.stringify(
        {
          version: 1,
          red_verified: {
            unit: {
              head_sha: headSha,
              fingerprint: redFingerprint,
              failed_count: 1,
              recorded_at: '2026-12-02T10:00:00.000Z',
            },
          },
          stages: {
            unit: {
              fingerprint: curFingerprint,
              recorded_at: '2026-12-02T10:05:00.000Z',
            },
          },
        },
        null,
        2
      )
    );

    const redGreenOk = await ctx.callToolExpectOk(ctx.client, 'certify_11x_gate', {
      project_path: goDir,
      require_lint_evidence: false,
      require_unit_evidence: false,
      require_red_green_evidence: true,
      strict: false,
    });
    assert.equal(
      redGreenOk.check_statuses?.red_green_evidence_verified,
      'PASSED',
      `Expected red_green_evidence_verified=PASSED, got ${redGreenOk.check_statuses?.red_green_evidence_verified}; blockers=${JSON.stringify(
        redGreenOk.blockers
      )}`
    );
    assert.equal(
      redGreenOk.gate_passed,
      true,
      `Expected gate_passed=true with valid RED->GREEN evidence, blockers=${JSON.stringify(redGreenOk.blockers)}`
    );
    return 'missingRed=FAILED, replaySameFp=FAILED, validRedGreenTransition=PASSED';
  });
}

async function checkCertifyGate(ctx) {
  assertToolRegistered(ctx.toolSet, 'init_or_append_agents_md');
  assertToolRegistered(ctx.toolSet, 'certify_11x_gate');
  return withEphemeralCopy(ctx, 'certify-gate', ['04-python-cli-and-bash/ops-scripts'], async (copies) => {
    const opsDir = copies['04-python-cli-and-bash/ops-scripts'];

    await ctx.callToolExpectOk(ctx.client, 'init_or_append_agents_md', {
      project_path: opsDir,
      dry_run: false,
      lang: 'es',
      tier: 'standard',
      governance_docs: ['CHANGELOG.md'],
    });

    const preRes = await ctx.callToolExpectOk(ctx.client, 'certify_11x_gate', {
      project_path: opsDir,
      require_lint_evidence: false,
      require_unit_evidence: false,
      strict: false,
    });
    assert.equal(preRes.gate_passed, false, 'certify_11x_gate before docs must return gate_passed=false');
    assert.ok((preRes.blockers ?? []).length > 0, 'certify_11x_gate before docs must report blockers');
    assert.equal(
      preRes.check_statuses?.documentation_synced,
      'FAILED',
      `Expected documentation_synced=FAILED, got ${preRes.check_statuses?.documentation_synced}`
    );

    writeUtf8(path.join(opsDir, 'TESTING.md'), '# Testing\n\nAll checks run in ephemeral Docker.\n');
    writeUtf8(path.join(opsDir, 'SECURITY.md'), '# Security Policy\n\nZero hardcoded secrets.\n');
    writeUtf8(
      path.join(opsDir, 'graphify-out', 'graph.json'),
      JSON.stringify({
        directed: true,
        nodes: [
          { id: 'rotate_logs_sh', label: 'rotate_logs', source_file: 'rotate_logs.sh' },
        ],
        links: [],
      })
    );

    const postRes = await ctx.callToolExpectOk(ctx.client, 'certify_11x_gate', {
      project_path: opsDir,
      require_lint_evidence: false,
      require_unit_evidence: false,
      strict: false,
    });
    assert.equal(
      postRes.gate_passed,
      true,
      `certify_11x_gate after docs/graph must pass; blockers=${JSON.stringify(postRes.blockers)}`
    );
    assert.equal((postRes.blockers ?? []).length, 0, 'Expected 0 blockers after remediation');
    assert.equal(postRes.check_statuses?.documentation_synced, 'PASSED', 'documentation_synced must be PASSED');
    assert.equal(postRes.check_statuses?.zero_secrets_exposed, 'PASSED', 'zero_secrets_exposed must be PASSED');

    return `preBlockers=${preRes.blockers.length}, postPassed=true`;
  });
}

async function checkEphemeralQaFastpath(ctx) {
  assertToolRegistered(ctx.toolSet, 'run_ephemeral_qa');
  const opsDir = path.join(ctx.sandboxDir, '04-python-cli-and-bash', 'ops-scripts');
  const tmpRepo = path.join(ctx.sandboxDir, '.mut-tmp-ephemeral-qa-fastpath');
  fs.rmSync(tmpRepo, { recursive: true, force: true });

  try {
    writeUtf8(path.join(tmpRepo, 'README.md'), '# Fastpath Sandbox\n');
    execFileSync('git', ['-C', tmpRepo, 'init', '-q'], { encoding: 'utf8' });
    execFileSync('git', ['-c', 'safe.directory=*', '-C', tmpRepo, 'add', '-A'], { encoding: 'utf8' });
    gitCommitNoVerify(tmpRepo, 'init');
    fs.appendFileSync(path.join(tmpRepo, 'README.md'), '\nDocs-only change.\n', 'utf8');

    const skipped = await ctx.callToolExpectOk(ctx.client, 'run_ephemeral_qa', {
      project_path: tmpRepo,
      stage: 'unit',
      skip_if_docs_only: true,
    });
    assert.equal(skipped.status, 'SKIPPED', `Expected docs-only fast-path SKIPPED, got ${skipped.status}`);

    const traversal = await ctx.callToolRaw(ctx.client, 'run_ephemeral_qa', {
      project_path: `${opsDir}/../../outside-escape`,
      stage: 'lint',
    });
    assert.equal(traversal.isError, true, 'Traversal project_path must return isError=true');
    assert.ok(
      /SEC-PATH-01/.test(JSON.stringify(traversal.payload)),
      `Expected SEC-PATH-01 block, got ${JSON.stringify(traversal.payload)}`
    );

    const noMakefile = await ctx.callToolRaw(ctx.client, 'run_ephemeral_qa', {
      project_path: tmpRepo,
      stage: 'lint',
      skip_if_docs_only: false,
      timeout_seconds: 15,
    });
    assert.equal(noMakefile.payload.stage, 'lint', 'Expected structured stage=lint');
    assert.equal(noMakefile.payload.status, 'FAILED', `Expected status=FAILED, got ${noMakefile.payload.status}`);

    return 'docsFastPath=SKIPPED, traversalBlocked=OK, missingMakefile=FAILED';
  } finally {
    fs.rmSync(tmpRepo, { recursive: true, force: true });
  }
}

async function checkV318SddAndLivingRoadmap(ctx) {
  assertToolRegistered(ctx.toolSet, 'init_or_append_agents_md');
  assertToolRegistered(ctx.toolSet, 'certify_11x_gate');
  const tmpRepo = path.join(ctx.sandboxDir, '.mut-tmp-v318-sdd-lifecycle');
  fs.rmSync(tmpRepo, { recursive: true, force: true });

  const gitRun = (args) =>
    execFileSync('git', ['-c', 'safe.directory=*', '-C', tmpRepo, ...args], { encoding: 'utf8' });

  try {
    writeUtf8(path.join(tmpRepo, 'TESTING.md'), '# Testing\n\nDocker Rule Zero.\n');
    writeUtf8(path.join(tmpRepo, 'SECURITY.md'), '# Security\n\nZero hardcoded secrets.\n');
    writeUtf8(
      path.join(tmpRepo, 'graphify-out', 'graph.json'),
      JSON.stringify({
        directed: true,
        nodes: [{ id: 'orders', label: 'createOrder', source_file: 'src/routes/orders.ts' }],
        links: [],
      })
    );
    writeUtf8(
      path.join(tmpRepo, 'src', 'routes', 'orders.ts'),
      'export function createOrder(qty: number): number {\n  if (qty <= 0) throw new Error("INVALID_QTY");\n  return qty;\n}\n'
    );
    writeUtf8(
      path.join(tmpRepo, 'tests', 'orders.unit.ts'),
      'export const cases = ["REQ-001", "REQ-002"];\n'
    );
    execFileSync('git', ['-C', tmpRepo, 'init', '-q'], { encoding: 'utf8' });
    gitRun(['add', '-A']);
    gitCommitNoVerify(tmpRepo, 'init');

    // 1. Governance scaffold emits roadmapPolicy=living + Pattern A ROADMAP.md
    const initRes = await ctx.callToolExpectOk(ctx.client, 'init_or_append_agents_md', {
      project_path: tmpRepo,
      dry_run: false,
      lang: 'en',
      tier: 'standard',
      governance_docs: ['CHANGELOG.md', 'ROADMAP.md'],
    });
    assert.equal(initRes.action, 'created', 'init_or_append_agents_md must create governance files');
    const qaCfgPath = path.join(tmpRepo, '.qa-11x.json');
    const qaCfg = JSON.parse(readUtf8(qaCfgPath));
    assert.equal(qaCfg.roadmapPolicy, 'living', '.qa-11x.json must default roadmapPolicy=living');
    const roadmapMd = readUtf8(path.join(tmpRepo, 'ROADMAP.md'));
    assert.ok(
      roadmapMd.includes('Living Roadmap') && roadmapMd.includes('--graduate'),
      'ROADMAP.md template must document Pattern A Living Roadmap + --graduate'
    );
    gitRun(['add', '-A']);
    gitCommitNoVerify(tmpRepo, 'chore: scaffold governance');

    // 2. High-risk route edit without spec -> warning when requireFeatureSpecs=false, blocker when true
    const routeFile = path.join(tmpRepo, 'src', 'routes', 'orders.ts');
    const origRoute = readUtf8(routeFile);
    writeUtf8(routeFile, `${origRoute}// touched high-risk route\n`);

    const warnCert = await ctx.callToolExpectOk(ctx.client, 'certify_11x_gate', {
      project_path: tmpRepo,
      require_lint_evidence: false,
      require_unit_evidence: false,
      strict: false,
    });
    assert.equal(
      warnCert.gate_passed,
      true,
      `Expected gate_passed=true with SPEC-MISSING-01 warning, blockers=${JSON.stringify(warnCert.blockers)}`
    );
    assert.ok(
      (warnCert.warnings ?? []).some((w) => String(w).includes('[SPEC-MISSING-01]')),
      `Expected [SPEC-MISSING-01] warning, got ${JSON.stringify(warnCert.warnings)}`
    );

    qaCfg.requireFeatureSpecs = true;
    writeUtf8(qaCfgPath, `${JSON.stringify(qaCfg, null, 2)}\n`);
    const strictMissingCert = await ctx.callToolExpectOk(ctx.client, 'certify_11x_gate', {
      project_path: tmpRepo,
      require_lint_evidence: false,
      require_unit_evidence: false,
      strict: false,
    });
    assert.equal(
      strictMissingCert.gate_passed,
      false,
      'requireFeatureSpecs=true must block high-risk diff without active spec'
    );
    assert.ok(
      (strictMissingCert.blockers ?? []).some((b) => String(b).includes('[SPEC-MISSING-01]')),
      `Expected [SPEC-MISSING-01] blocker, got ${JSON.stringify(strictMissingCert.blockers)}`
    );

    // 3. DOCS_ONLY DRAFT backfill spec (no prod changes) -> passes with [DRAFT_PENDING_HUMAN_REVIEW] warning
    writeUtf8(routeFile, origRoute);
    const specFile = path.join(tmpRepo, 'docs', 'specs', 'features', 'orders.spec.md');
    const buildSpec = (status) =>
      [
        '# Feature Spec: Orders',
        '',
        `- **Status:** \`${status}\``,
        '- **Origin:** `BACKFILL_AS_BUILT`',
        '- **Scope:** `src/routes`',
        '',
        '## Requirements (EARS)',
        '',
        '- **REQ-001** [MUST]: The system SHALL accept positive integer order quantities.',
        '- **REQ-002** [MUST]: IF quantity is <= 0, THEN the system SHALL throw `INVALID_QTY`.',
        '',
        '## Conformance Matrix',
        '',
        '| Req ID | Priority | Status | Impl Ref | Test Ref | Notes |',
        '| :--- | :--- | :--- | :--- | :--- | :--- |',
        '| `REQ-001` | MUST | PASS | `src/routes/orders.ts:L1` | `tests/orders.unit.ts:L1` | Verified |',
        '| `REQ-002` | MUST | PASS | `src/routes/orders.ts:L2` | `tests/orders.unit.ts:L1` | Verified |',
        '',
      ].join('\n');
    writeUtf8(specFile, buildSpec('DRAFT'));

    const docsOnlyDraftCert = await ctx.callToolExpectOk(ctx.client, 'certify_11x_gate', {
      project_path: tmpRepo,
      require_lint_evidence: false,
      require_unit_evidence: false,
      strict: false,
    });
    assert.equal(
      docsOnlyDraftCert.gate_passed,
      true,
      `DOCS_ONLY DRAFT spec must pass with warning, blockers=${JSON.stringify(docsOnlyDraftCert.blockers)}`
    );
    assert.ok(
      (docsOnlyDraftCert.warnings ?? []).some((w) => String(w).includes('[DRAFT_PENDING_HUMAN_REVIEW]')),
      `Expected [DRAFT_PENDING_HUMAN_REVIEW] warning, got ${JSON.stringify(docsOnlyDraftCert.warnings)}`
    );

    // 4. Prod change alongside DRAFT spec -> blocks; promoting to APPROVED -> passes cleanly
    writeUtf8(routeFile, `${origRoute}// implemented with spec\n`);
    const prodDraftCert = await ctx.callToolExpectOk(ctx.client, 'certify_11x_gate', {
      project_path: tmpRepo,
      require_lint_evidence: false,
      require_unit_evidence: false,
      strict: false,
    });
    assert.equal(prodDraftCert.gate_passed, false, 'Prod change with DRAFT spec must fail certify');
    assert.ok(
      (prodDraftCert.blockers ?? []).some((b) => String(b).includes('Status: APPROVED')),
      `Expected DRAFT blocker mentioning Status: APPROVED, got ${JSON.stringify(prodDraftCert.blockers)}`
    );

    writeUtf8(specFile, buildSpec('APPROVED'));
    const approvedCert = await ctx.callToolExpectOk(ctx.client, 'certify_11x_gate', {
      project_path: tmpRepo,
      require_lint_evidence: false,
      require_unit_evidence: false,
      strict: false,
    });
    assert.equal(
      approvedCert.gate_passed,
      true,
      `APPROVED spec with valid citations must pass certify, blockers=${JSON.stringify(approvedCert.blockers)}`
    );
    assert.equal(approvedCert.check_statuses?.documentation_synced, 'PASSED');

    return 'livingInit=OK, specMissing(warn+strict)=OK, draft(docsOnly+prodBlock)=OK, approved=PASS';
  } finally {
    fs.rmSync(tmpRepo, { recursive: true, force: true });
  }
}

async function checkEngramCompanionMcp(ctx) {
  assertToolRegistered(ctx.toolSet, 'inspect_project_config');
  return withEphemeralCopy(ctx, 'engram-companion', ['04-python-cli-and-bash/ops-scripts'], async (copies, tmpRoot) => {
    const opsDir = copies['04-python-cli-and-bash/ops-scripts'];
    const mcpCfgPath = path.join(opsDir, '.mcp.json');
    writeUtf8(
      mcpCfgPath,
      JSON.stringify(
        {
          mcpServers: {
            engram: {
              command: 'engram',
              args: ['mcp', '--tools=agent'],
            },
          },
        },
        null,
        2
      )
    );
    const insp = await ctx.callToolExpectOk(ctx.client, 'inspect_project_config', {
      project_path: opsDir,
    });
    const companions = insp.companion_mcps ?? {};
    const categories = Array.isArray(companions.categories)
      ? companions.categories
      : Object.values(companions.by_category ?? {});
    const rawDump = JSON.stringify(companions);
    assert.ok(
      rawDump.includes('persistent_memory') || rawDump.includes('engram'),
      `Expected 6th Companion MCP category persistent_memory/engram in inspect_project_config: ${rawDump}`
    );
    assert.ok(tmpRoot.length > 0);
    return `companionEngram=DETECTED(categories=${categories.length}, nonBlocking=OK)`;
  });
}

async function checkSandboxZeroFootprint(ctx) {
  const originalRepos = [
    path.join(ctx.sandboxDir, '04-python-cli-and-bash', 'py-core-lib'),
    path.join(ctx.sandboxDir, '04-python-cli-and-bash', 'ops-scripts'),
    path.join(ctx.sandboxDir, '02-ecosystem-node-react-rn', 'api-node'),
    path.join(ctx.sandboxDir, '11-ecosystem-go-rust-modern-web', 'api-go'),
    path.join(ctx.sandboxDir, '11-ecosystem-go-rust-modern-web', 'api-rust'),
    path.join(ctx.sandboxDir, '06-vibe-dirty-prototype', 'app'),
    path.join(ctx.sandboxDir, '13-compliant-polyglot-stacks', 'go-service'),
  ];
  ctx.assertGitZeroFootprint(originalRepos);
  const leftovers = fs
    .readdirSync(ctx.sandboxDir)
    .filter((name) => name.startsWith('.mut-tmp-'));
  assert.deepEqual(leftovers, [], `Leftover ephemeral mutation dirs in sandbox: ${JSON.stringify(leftovers)}`);
  return `cleanRepos=${originalRepos.length}, leftoverTmp=0`;
}

export async function runMutationChecks(ctx) {
  const checks = [
    ['mut:fetch-bundle', checkFetchBundle],
    ['mut:bootstrap-merge', checkBootstrapMerge],
    ['mut:init-agents-and-calm', checkInitAgentsAndCalm],
    ['mut:certify-gate', checkCertifyGate],
    ['mut:ephemeral-qa-fastpath', checkEphemeralQaFastpath],
    ['mut:reconcile-governance', checkReconcileGovernance],
    ['mut:vibe-remediation', checkVibeRemediation],
    ['mut:flight-recorder', checkFlightRecorder],
    ['mut:evolution-proposal', checkEvolutionProposal],
    ['mut:blast-radius-and-clean', checkBlastRadiusAndClean],
    ['mut:red-green-tdd-gate', checkRedGreenTddGate],
    ['mut:v318-sdd-and-living-roadmap', checkV318SddAndLivingRoadmap],
    ['mut:engram-companion-mcp', checkEngramCompanionMcp],
    ['mut:sandbox-zero-footprint', checkSandboxZeroFootprint],
  ];

  const rows = [];
  for (const [label, fn] of checks) {
    try {
      const detail = await fn(ctx);
      rows.push({ scenario: label, status: 'PASS', detail });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      rows.push({ scenario: label, status: 'FAIL', detail: msg });
    }
  }
  return rows;
}
