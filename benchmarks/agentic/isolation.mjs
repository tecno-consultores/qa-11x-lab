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
  'CODEX.md',
  '.qa-11x.json',
  '.cursor',
  '.claude',
  '.codex',
  '.agents',
  '.gemini',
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
  const rawTmpRoot = path.resolve(baseTmpDir || os.tmpdir());
  const tmpRoot = fs.existsSync(rawTmpRoot) ? fs.realpathSync(rawTmpRoot) : rawTmpRoot;
  const cellRoot = path.join(tmpRoot, `qa-11x-bench-${runId}`, `${taskId}__${arm}__r${rep}`);
  const workDir = path.join(cellRoot, 'work');
  const cellHome = path.join(cellRoot, 'home');
  fs.mkdirSync(path.join(tmpRoot, `qa-11x-bench-${runId}`), { recursive: true, mode: 0o700 });
  fs.mkdirSync(cellRoot, { recursive: true, mode: 0o700 });
  fs.mkdirSync(workDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(cellHome, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(path.join(tmpRoot, `qa-11x-bench-${runId}`), 0o700);
    fs.chmodSync(cellRoot, 0o700);
    fs.chmodSync(cellHome, 0o700);
  } catch {
    // Non-POSIX filesystems may ignore chmod
  }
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

export const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
export const BASELINE_FINGERPRINT_SEED = 'baseline:v1';

/** Return full 64-character lowercase hex SHA-256 digest of a string or Buffer. */
export function sha256Hex(content) {
  return crypto.createHash('sha256').update(content).digest('hex');
}

/** Return true iff value is a valid 64-character lowercase hex SHA-256 digest. */
export function isSha256Hex(value) {
  return typeof value === 'string' && SHA256_HEX_RE.test(value);
}

/** Deterministic 64-hex SHA-256 fingerprint for the baseline arm (REQ-003, R4). */
export function computeBaselineFingerprint() {
  return sha256Hex(BASELINE_FINGERPRINT_SEED);
}

function computeTargetFingerprint(targetDir) {
  const fallbackDescriptor = `external-provided:v1:${targetDir || 'none'}`;
  if (!targetDir || !fs.existsSync(targetDir)) {
    return sha256Hex(fallbackDescriptor);
  }
  const relCandidates = [
    'manifest.json',
    'mcp-server/dist/index.js',
    '.claude-plugin/plugin.json',
    '.agents/skills/qa-11x-architect/SKILL.md',
  ];
  const hash = crypto.createHash('sha256');
  hash.update('arm-target:v1\0');
  let found = 0;
  for (const rel of relCandidates) {
    const filePath = path.join(targetDir, rel);
    if (fs.existsSync(filePath)) {
      hash.update(rel);
      hash.update('\0');
      hash.update(fs.readFileSync(filePath));
      found += 1;
    }
  }
  return found > 0 ? hash.digest('hex') : sha256Hex(fallbackDescriptor);
}

const BASELINE_ENV_ALLOWLIST = Object.freeze([
  'PATH',
  'LANG',
  'LC_ALL',
  'LC_CTYPE',
  'TZ',
  'TERM',
  'TMPDIR',
  'TMP',
  'TEMP',
  'NODE_ENV',
  'NO_COLOR',
  'CI',
  'USER',
  'LOGNAME',
  'SHELL',
  'SSL_CERT_FILE',
  'SSL_CERT_DIR',
  'NODE_EXTRA_CA_CERTS',
]);

const MAX_CAPTURE_BYTES = 8 * 1024 * 1024;

function buildBaselineEnv(cellHome, extraAllowlist = []) {
  const claudeDir = path.join(cellHome, '.claude');
  const codexDir = path.join(cellHome, '.codex');
  const geminiDir = path.join(cellHome, '.gemini');
  fs.mkdirSync(claudeDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(codexDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(geminiDir, { recursive: true, mode: 0o700 });
  const allowed = new Set([...BASELINE_ENV_ALLOWLIST, ...extraAllowlist]);
  const sanitized = {};
  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(process.env, key) && process.env[key] !== undefined) {
      sanitized[key] = process.env[key];
    }
  }
  return {
    ...sanitized,
    HOME: cellHome,
    CLAUDE_CONFIG_DIR: claudeDir,
    CODEX_HOME: codexDir,
    GEMINI_CLI_HOME: cellHome,
    XDG_CONFIG_HOME: path.join(cellHome, '.config'),
  };
}

/** Build isolated environment, MCP config, Codex config.toml, Gemini settings.json, and SHA-256 fingerprint for a benchmark arm. */
export function buildArmEnvironment(opts) {
  const { arm, cellHome, upstreamDir, candidateDir, workDir } = opts;
  const baseEnv = buildBaselineEnv(cellHome);
  const geminiSettingsCandidate = path.join(cellHome, '.gemini', 'settings.json');
  if (arm === 'baseline') {
    if (fs.existsSync(geminiSettingsCandidate)) {
      throw new Error(
        `Anti-placebo baseline leak detected: unexpected ${geminiSettingsCandidate} in baseline arm.`
      );
    }
    return {
      env: baseEnv,
      pluginDir: null,
      mcpConfigPath: null,
      codexConfigPath: null,
      geminiSettingsPath: null,
      mcpServerEntry: null,
      fingerprint: computeBaselineFingerprint(),
    };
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

  let codexConfigPath = null;
  let geminiSettingsPath = null;
  if (mcpServerEntry) {
    codexConfigPath = path.join(cellHome, '.codex', 'config.toml');
    const codexToml = [
      '# Auto-generated by qa-11x-lab agentic benchmark isolation',
      '[mcp_servers.qa-11x]',
      'command = "node"',
      `args = [${JSON.stringify(mcpServerEntry)}, "--stdio"]`,
      '',
    ].join('\n');
    fs.writeFileSync(codexConfigPath, codexToml, 'utf8');

    geminiSettingsPath = geminiSettingsCandidate;
    fs.writeFileSync(geminiSettingsPath, `${JSON.stringify(mcpConfig, null, 2)}\n`, 'utf8');
  }

  return {
    env: {
      ...baseEnv,
      QA11X_BENCH_ARM: arm,
      QA11X_BENCH_WORKDIR: workDir || '',
      QA11X_MCP_CONFIG: mcpConfigPath,
    },
    pluginDir: targetDir,
    mcpConfigPath,
    codexConfigPath,
    geminiSettingsPath,
    mcpServerEntry,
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

    child.stdout.on('data', (chunk) => {
      if (stdout.length < MAX_CAPTURE_BYTES) {
        stdout += chunk.toString('utf8').slice(0, MAX_CAPTURE_BYTES - stdout.length);
      }
    });
    child.stderr.on('data', (chunk) => {
      if (stderr.length < MAX_CAPTURE_BYTES) {
        stderr += chunk.toString('utf8').slice(0, MAX_CAPTURE_BYTES - stderr.length);
      }
    });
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

    child.stdin.on('error', () => {});
    if (input !== undefined) {
      child.stdin.write(input);
    }
    child.stdin.end();
  });
}

/** Recursively delete a directory only if it resides strictly inside os.tmpdir() with zero symlink escape. */
export function removeDirSafe(dirPath) {
  if (!dirPath) return false;
  const rawTmp = path.resolve(os.tmpdir());
  const resolvedTmp = fs.realpathSync(rawTmp);
  const resolvedInput = path.resolve(dirPath);
  let rel = path.relative(resolvedTmp, resolvedInput);
  let resolvedTarget = resolvedInput;
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    const rawRel = path.relative(rawTmp, resolvedInput);
    if (!rawRel || rawRel.startsWith('..') || path.isAbsolute(rawRel)) {
      throw new Error(`Refusing to delete path outside tmpdir: ${resolvedInput}`);
    }
    rel = rawRel;
    resolvedTarget = path.join(resolvedTmp, rawRel);
  }
  const segments = rel.split(path.sep).filter(Boolean);
  let cur = resolvedTmp;
  for (const seg of segments) {
    cur = path.join(cur, seg);
    let st;
    try {
      st = fs.lstatSync(cur);
    } catch {
      break;
    }
    if (st.isSymbolicLink()) {
      throw new Error(`Refusing to delete symlink path inside tmpdir: ${cur}`);
    }
  }
  if (fs.existsSync(resolvedTarget)) {
    const realTarget = fs.realpathSync(resolvedTarget);
    const realRel = path.relative(resolvedTmp, realTarget);
    if (!realRel || realRel.startsWith('..') || path.isAbsolute(realRel)) {
      throw new Error(`Refusing to delete realpath outside tmpdir: ${realTarget}`);
    }
  }
  fs.rmSync(resolvedTarget, { recursive: true, force: true });
  return true;
}
