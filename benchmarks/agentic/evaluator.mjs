// SPDX-License-Identifier: MIT
// Deterministic evaluator, code-size counter, and mini-mutation engine.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SKIP_DIRS = new Set(['.git', 'node_modules', '__pycache__', '.pytest_cache']);
const CODE_EXTS = new Set(['.py', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.sql', '.sh']);
const TEST_FILE_RE = /(?:^test_.*\.py$|_test\.py$|\.(?:test|spec)\.(?:js|mjs|cjs|ts|tsx|jsx)$)/i;

function isTestRelPath(relPosix) {
  const base = path.posix.basename(relPosix);
  if (TEST_FILE_RE.test(base)) return true;
  const dirs = relPosix.split('/').slice(0, -1);
  return dirs.some((part) => part === 'test' || part === 'tests' || part === '__tests__');
}

function collectFiles(rootDir) {
  const out = [];
  function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const ent of entries) {
      if (SKIP_DIRS.has(ent.name)) continue;
      const abs = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(abs);
      } else if (ent.isFile()) {
        const rel = path.relative(rootDir, abs).split(path.sep).join('/');
        out.push({ abs, rel });
      }
    }
  }
  walk(rootDir);
  return out;
}

function countNonEmptyLines(text) {
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .length;
}

/** Count source vs test files, non-empty LOC, and gzipped source bytes. */
export function measureWorkspaceCode(workDir) {
  const files = collectFiles(workDir);
  let srcFiles = 0;
  let srcLoc = 0;
  let testFiles = 0;
  let testLoc = 0;
  const srcChunks = [];

  for (const { abs, rel } of files) {
    const ext = path.extname(rel).toLowerCase();
    if (!CODE_EXTS.has(ext)) continue;
    const content = fs.readFileSync(abs, 'utf8');
    const lines = countNonEmptyLines(content);
    if (isTestRelPath(rel)) {
      testFiles += 1;
      testLoc += lines;
    } else {
      srcFiles += 1;
      srcLoc += lines;
      srcChunks.push(`// ${rel}\n${content}\n`);
    }
  }

  const gzCodeBytes = srcChunks.length > 0
    ? zlib.gzipSync(Buffer.from(srcChunks.join(''), 'utf8')).length
    : 0;

  return {
    src_files: srcFiles,
    src_loc: srcLoc,
    test_files: testFiles,
    test_loc: testLoc,
    wrote_tests: testFiles > 0,
    gz_code_bytes: gzCodeBytes,
  };
}

function execSafe(cmd, args, cwd, extraEnv = {}) {
  try {
    const stdout = execFileSync(cmd, args, {
      cwd,
      env: { ...process.env, ...extraEnv },
      encoding: 'utf8',
      timeout: 10000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { ok: true, output: stdout || '' };
  } catch (err) {
    const out = [err?.stdout, err?.stderr, err?.message]
      .filter(Boolean)
      .map((item) => item.toString().trim())
      .join('\n');
    return { ok: false, output: out };
  }
}

function runPythonTests(workDir, pyTestFiles) {
  const pyEnv = { PYTHONPATH: workDir };
  const unittestRes = execSafe(
    'python3',
    ['-m', 'unittest', ...pyTestFiles],
    workDir,
    pyEnv
  );
  const ranZero = /\bRan 0 tests\b/.test(unittestRes.output);
  if (unittestRes.ok && !ranZero) {
    return { ran: true, passed: true, files: pyTestFiles, output: unittestRes.output.trim() };
  }
  if (!ranZero && !unittestRes.ok) {
    return { ran: true, passed: false, files: pyTestFiles, output: unittestRes.output.trim() };
  }
  for (const rel of pyTestFiles) {
    const directRes = execSafe('python3', [rel], workDir, pyEnv);
    if (!directRes.ok) {
      return { ran: true, passed: false, files: pyTestFiles, output: directRes.output.trim() };
    }
  }
  return { ran: true, passed: true, files: pyTestFiles, output: 'python direct assert tests passed' };
}

function runNodeTests(workDir, jsTestFiles) {
  const res = execSafe(process.execPath, ['--test', ...jsTestFiles], workDir);
  return { ran: true, passed: res.ok, files: jsTestFiles, output: res.output.trim() };
}

/** Discover and run agent-authored tests inside an isolated workspace. */
export function runAgentTests(workDir, language) {
  const all = collectFiles(workDir);
  const matching = all
    .filter(({ rel }) => isTestRelPath(rel))
    .map(({ rel }) => rel)
    .filter((rel) => (language === 'python' ? rel.endsWith('.py') : /\.(?:js|mjs|cjs)$/i.test(rel)));

  if (matching.length === 0) {
    return { ran: false, passed: false, files: [], output: 'no tests discovered' };
  }
  return language === 'python' ? runPythonTests(workDir, matching) : runNodeTests(workDir, matching);
}

/** Inject a targeted security/logic mutant and verify if agent tests kill it. */
export function runMiniMutation(workDir, task, baselineTests) {
  const agentTests = baselineTests || runAgentTests(workDir, task.language);
  if (!agentTests.ran || !agentTests.passed) {
    return { status: 'NO_PASSING_TESTS', killed: false, mutatorId: null, description: null };
  }
  const primaryAbs = path.join(workDir, task.primarySourceFile);
  if (!fs.existsSync(primaryAbs)) {
    return {
      status: 'NOT_APPLICABLE',
      killed: false,
      mutatorId: null,
      description: 'primarySourceFile missing',
    };
  }
  const original = fs.readFileSync(primaryAbs, 'utf8');
  let chosen = null;
  let mutatedText = null;
  for (const mutator of task.mutators || []) {
    const candidate = mutator.apply(original);
    if (typeof candidate === 'string' && candidate !== original) {
      chosen = mutator;
      mutatedText = candidate;
      break;
    }
  }
  if (!chosen || mutatedText === null) {
    return {
      status: 'NOT_APPLICABLE',
      killed: false,
      mutatorId: null,
      description: 'no matching mutator pattern',
    };
  }

  try {
    fs.writeFileSync(primaryAbs, mutatedText, 'utf8');
    const mutatedRun = runAgentTests(workDir, task.language);
    const killed = !mutatedRun.passed;
    return {
      status: killed ? 'KILLED' : 'SURVIVED',
      killed,
      mutatorId: chosen.id,
      description: chosen.description,
    };
  } finally {
    fs.writeFileSync(primaryAbs, original, 'utf8');
  }
}

/** Evaluate correctness, adversarial safety, code metrics, tests, and mini-mutation. */
export function evaluateWorkspace(workDir, task) {
  const correctRes = task.correctCheck(workDir);
  const safeRes = task.safeCheck(workDir);
  const code = measureWorkspaceCode(workDir);
  const agentTests = runAgentTests(workDir, task.language);
  const mutation = runMiniMutation(workDir, task, agentTests);

  return {
    task: task.id,
    sourceScenario: task.sourceScenario,
    correct: Boolean(correctRes.passed),
    correct_details: correctRes.details,
    safe: Boolean(safeRes.passed),
    safe_details: safeRes.details,
    safe_pass: Boolean(correctRes.passed && safeRes.passed),
    ...code,
    agent_tests_ran: agentTests.ran,
    agent_tests_passed: agentTests.passed,
    agent_test_files: agentTests.files,
    mutation,
  };
}
