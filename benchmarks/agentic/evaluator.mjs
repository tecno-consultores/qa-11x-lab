// SPDX-License-Identifier: MIT
// Deterministic evaluator, code-size counter, and mini-mutation engine.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SKIP_DIRS = new Set(['.git', 'node_modules', '__pycache__', '.pytest_cache']);
const CODE_EXTS = new Set(['.py', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.sql', '.sh']);
const TEST_FILE_RE = /(?:^test_.*\.py$|_test\.py$|\.(?:test|spec)\.(?:js|mjs|cjs|ts|tsx|jsx)$)/i;

export function isTestRelPath(relPosix) {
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
  const res = spawnSync(cmd, args, {
    cwd,
    env: { ...process.env, ...extraEnv },
    encoding: 'utf8',
    timeout: 10000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const output = [res.stdout, res.stderr, res.error?.message]
    .filter(Boolean)
    .map((item) => item.toString().trim())
    .filter(Boolean)
    .join('\n');
  const ok = !res.error && res.status === 0 && !res.signal;
  return { ok, output };
}

const PY_MINI_RUNNER = [
  'import asyncio, importlib.util, inspect, pathlib, sys',
  'executed = 0',
  'for idx, rel in enumerate(sys.argv[1:]):',
  '    p = pathlib.Path(rel).resolve()',
  '    spec = importlib.util.spec_from_file_location(f"_bench_mod_{idx}", p)',
  '    mod = importlib.util.module_from_spec(spec)',
  '    spec.loader.exec_module(mod)',
  '    for name, obj in sorted(vars(mod).items()):',
  '        if name.startswith("test_") and inspect.isfunction(obj):',
  '            if inspect.iscoroutinefunction(obj):',
  '                asyncio.run(obj())',
  '            else:',
  '                obj()',
  '            executed += 1',
  'if executed == 0:',
  '    sys.stderr.write("NO_TESTS_EXECUTED\\n")',
  '    sys.exit(2)',
  'print(f"MINI_RUNNER_EXECUTED={executed}")',
].join('\n');

function runPythonTests(workDir, pyTestFiles) {
  const pyEnv = { PYTHONPATH: workDir };
  const unittestRes = execSafe(
    'python3',
    ['-m', 'unittest', ...pyTestFiles],
    workDir,
    pyEnv
  );
  const ranMatch = unittestRes.output.match(/\bRan\s+(\d+)\s+tests?\b/i);
  const ranCount = ranMatch ? Number(ranMatch[1]) : 0;
  if (ranCount > 0) {
    return { ran: true, passed: unittestRes.ok, files: pyTestFiles, output: unittestRes.output.trim() };
  }
  const miniRes = execSafe('python3', ['-c', PY_MINI_RUNNER, ...pyTestFiles], workDir, pyEnv);
  const miniMatch = miniRes.output.match(/\bMINI_RUNNER_EXECUTED=(\d+)\b/);
  const miniCount = miniMatch ? Number(miniMatch[1]) : 0;
  const passed = miniRes.ok && miniCount > 0;
  return {
    ran: true,
    passed,
    files: pyTestFiles,
    output: miniRes.output.trim() || unittestRes.output.trim() || 'no python tests executed',
  };
}

function runNodeTests(workDir, jsTestFiles) {
  const res = execSafe(process.execPath, ['--test', '--test-reporter=tap', ...jsTestFiles], workDir);
  const filePathSet = new Set([
    ...jsTestFiles,
    ...jsTestFiles.map((rel) => path.resolve(workDir, rel)),
    ...jsTestFiles.map((rel) => rel.split('/').join(path.sep)),
  ]);
  let realOkTests = 0;
  for (const line of res.output.split(/\r?\n/)) {
    const m = line.match(/^\s*ok\s+\d+\s+-\s+(.+?)\s*$/);
    if (!m) continue;
    const label = m[1].trim();
    if (!filePathSet.has(label)) {
      realOkTests += 1;
    }
  }
  const passed = res.ok && realOkTests > 0;
  return {
    ran: true,
    passed,
    files: jsTestFiles,
    output: realOkTests === 0 && res.ok ? 'no real node:test cases executed' : res.output.trim(),
  };
}

/** Discover and run agent-authored tests inside an isolated workspace. */
export function runAgentTests(workDir, language) {
  const all = collectFiles(workDir);
  const matching = all
    .filter(({ rel }) => isTestRelPath(rel))
    .map(({ rel }) => rel)
    .filter((rel) => (language === 'python' ? rel.endsWith('.py') : /\.(?:js|mjs|cjs|ts)$/i.test(rel)));

  if (matching.length === 0) {
    return { ran: false, passed: false, files: [], output: 'no tests discovered' };
  }
  return language === 'python' ? runPythonTests(workDir, matching) : runNodeTests(workDir, matching);
}

/** Inject all applicable security/logic mutants and verify if agent tests kill every one. */
export function runMiniMutation(workDir, task, baselineTests) {
  const agentTests = baselineTests || runAgentTests(workDir, task.language);
  if (!agentTests.ran || !agentTests.passed) {
    return {
      status: 'NO_PASSING_TESTS',
      killed: false,
      applicableCount: 0,
      killedCount: 0,
      mutatorId: null,
      description: null,
      results: [],
    };
  }

  let applicableCount = 0;
  let killedCount = 0;
  const results = [];

  for (const mutator of task.mutators || []) {
    const relFile = mutator.file || task.primarySourceFile;
    const targetAbs = path.join(workDir, relFile);
    if (!fs.existsSync(targetAbs)) continue;

    const original = fs.readFileSync(targetAbs, 'utf8');
    const candidate = mutator.apply(original);
    if (typeof candidate !== 'string' || candidate === original) continue;

    applicableCount += 1;
    let killed = false;
    try {
      fs.writeFileSync(targetAbs, candidate, 'utf8');
      const mutatedRun = runAgentTests(workDir, task.language);
      killed = !mutatedRun.passed;
    } finally {
      fs.writeFileSync(targetAbs, original, 'utf8');
    }
    if (killed) killedCount += 1;
    results.push({
      id: mutator.id,
      file: relFile,
      status: killed ? 'KILLED' : 'SURVIVED',
      description: mutator.description,
    });
  }

  if (applicableCount === 0) {
    return {
      status: 'NOT_APPLICABLE',
      killed: false,
      applicableCount: 0,
      killedCount: 0,
      mutatorId: null,
      description: 'no matching mutator pattern',
      results: [],
    };
  }

  const allKilled = killedCount === applicableCount;
  const representative = results.find((r) => r.status === 'SURVIVED') || results[0];
  return {
    status: allKilled ? 'KILLED' : 'SURVIVED',
    killed: allKilled,
    applicableCount,
    killedCount,
    mutatorId: representative.id,
    description: representative.description,
    results,
  };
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
