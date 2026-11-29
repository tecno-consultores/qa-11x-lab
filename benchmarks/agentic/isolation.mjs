// SPDX-License-Identifier: MIT
// Isolation primitives for opt-in agentic A/B benchmarking in qa-11x-lab.

import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const LEAKAGE_MARKERS = Object.freeze([
  '.git',
  'AGENTS.md',
  'CLAUDE.md',
  'GEMINI.md',
  '.qa-11x.json',
  '.cursor',
]);

function assertSafeRelPath(relPath) {
  if (!relPath || path.isAbsolute(relPath)) {
    throw new Error(`Unsafe benchmark file path: ${relPath}`);
  }
  const parts = relPath.split(/[\\/]/);
  if (parts.includes('..') || parts.includes('')) {
    throw new Error(`Invalid relative benchmark path: ${relPath}`);
  }
}

/** Seed a map of relative file paths into a workspace directory. */
export function seedWorkspaceFiles(workDir, filesMap) {
  for (const [relPath, content] of Object.entries(filesMap || {})) {
    assertSafeRelPath(relPath);
    const abs = path.join(workDir, relPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }
}

/** Create isolated work/ and home/ directories under a fresh temp run folder. */
export function createIsolatedCellWorkspace(opts) {
  const { runId, taskId, arm, rep = 0, baseTmpDir, starterFiles } = opts;
  const tmpRoot = path.resolve(baseTmpDir || os.tmpdir());
  const cellRoot = path.join(tmpRoot, `qa-11x-bench-${runId}`, `${taskId}__${arm}__r${rep}`);
  const workDir = path.join(cellRoot, 'work');
  const cellHome = path.join(cellRoot, 'home');
  fs.mkdirSync(workDir, { recursive: true });
  fs.mkdirSync(cellHome, { recursive: true });
  if (starterFiles) {
    seedWorkspaceFiles(workDir, starterFiles);
  }
  return { cellRoot, workDir, cellHome };
}

/** Verify no ancestor directory from workDir up to / leaks repo or agent config files. */
export function verifyCleanIsolation(workDir) {
  const violations = [];
  let current = path.resolve(workDir);
  while (true) {
    for (const marker of LEAKAGE_MARKERS) {
      const candidate = path.join(current, marker);
      if (fs.existsSync(candidate)) {
        violations.push(candidate);
      }
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return { clean: violations.length === 0, violations };
}

function computeTargetFingerprint(targetDir) {
  if (!targetDir || !fs.existsSync(targetDir)) {
    return 'external-provided';
  }
  const candidates = [
    path.join(targetDir, '.claude-plugin', 'plugin.json'),
    path.join(targetDir, '.agents', 'skills', 'qa-11x-architect', 'SKILL.md'),
  ];
  const hash = crypto.createHash('sha256');
  let found = 0;
  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      hash.update(filePath);
      hash.update(fs.readFileSync(filePath));
      found += 1;
    }
  }
  return found > 0 ? hash.digest('hex').slice(0, 16) : 'external-provided';
}

function buildBaselineEnv(cellHome) {
  const claudeDir = path.join(cellHome, '.claude');
  const codexDir = path.join(cellHome, '.codex');
  fs.mkdirSync(claudeDir, { recursive: true });
  fs.mkdirSync(codexDir, { recursive: true });
  return {
    ...process.env,
    HOME: cellHome,
    CLAUDE_CONFIG_DIR: claudeDir,
    CODEX_HOME: codexDir,
    XDG_CONFIG_HOME: path.join(cellHome, '.config'),
  };
}

/** Build isolated environment, MCP config, and SHA-256 fingerprint for a benchmark arm. */
export function buildArmEnvironment(opts) {
  const { arm, cellHome, upstreamDir, candidateDir, workDir } = opts;
  const baseEnv = buildBaselineEnv(cellHome);
  if (arm === 'baseline') {
    return { env: baseEnv, pluginDir: null, mcpConfigPath: null, fingerprint: 'baseline-none' };
  }
  const targetRaw = arm === 'qa11x-candidate' ? (candidateDir || upstreamDir) : upstreamDir;
  const targetDir = targetRaw ? path.resolve(targetRaw) : null;
  const mcpConfigPath = path.join(cellHome, 'mcp-config.json');
  const mcpServerEntry = targetDir
    ? path.join(targetDir, 'mcp-server', 'dist', 'index.js')
    : null;
  const mcpConfig = mcpServerEntry
    ? { mcpServers: { 'qa-11x': { command: 'node', args: [mcpServerEntry, '--stdio'] } } }
    : { mcpServers: {} };
  fs.writeFileSync(mcpConfigPath, JSON.stringify(mcpConfig, null, 2), 'utf8');
  return {
    env: {
      ...baseEnv,
      QA11X_BENCH_ARM: arm,
      QA11X_BENCH_WORKDIR: workDir || '',
      QA11X_MCP_CONFIG: mcpConfigPath,
    },
    pluginDir: targetDir,
    mcpConfigPath,
    fingerprint: computeTargetFingerprint(targetDir),
  };
}

function killProcessGroup(pid) {
  if (!pid) return;
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // Process already exited.
    }
  }
}

/** Execute a command in its own process group, killing the full tree on timeout. */
export function runWithProcessGroupTimeout(cmd, args, opts = {}) {
  const { cwd, env, timeoutMs = 30000, input } = opts;
  const start = Date.now();
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd,
      env: env || process.env,
      detached: process.platform !== 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    const timer = setTimeout(() => {
      timedOut = true;
      killProcessGroup(child.pid);
    }, timeoutMs);

    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        stdout,
        stderr: `${stderr}\n${err.message}`.trim(),
        exitCode: 1,
        timedOut,
        durationMs: Date.now() - start,
      });
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        stdout,
        stderr,
        exitCode: typeof code === 'number' ? code : 1,
        timedOut,
        durationMs: Date.now() - start,
      });
    });

    if (input !== undefined) {
      child.stdin.write(input);
    }
    child.stdin.end();
  });
}

/** Recursively delete a directory only if it resides strictly inside os.tmpdir(). */
export function removeDirSafe(dirPath) {
  if (!dirPath) return false;
  const resolvedTmp = fs.realpathSync(os.tmpdir());
  const resolvedTarget = path.resolve(dirPath);
  const rel = path.relative(resolvedTmp, resolvedTarget);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Refusing to delete path outside tmpdir: ${resolvedTarget}`);
  }
  fs.rmSync(resolvedTarget, { recursive: true, force: true });
  return true;
}
