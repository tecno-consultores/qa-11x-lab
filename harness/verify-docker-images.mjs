#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Offline runtime contract verifier for official sinfallas/* Docker images used by QA-11X.
// Rule Zero: Runs 1 ephemeral non-root offline container at a time, never pulls from network.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LAB_ROOT = process.env.QA11X_LAB_DIR
  ? path.resolve(process.env.QA11X_LAB_DIR)
  : path.resolve(__dirname, '..');

const upstreamDir =
  process.env.QA11X_UPSTREAM_DIR ?? path.resolve(LAB_ROOT, '..', 'qa-testing-blueprints');
const labHostDir = process.env.QA11X_LAB_HOST_DIR ?? LAB_ROOT;
const strictPresent = process.argv.includes('--strict-present');
const uidGid = `${process.getuid?.() ?? 1000}:${process.getgid?.() ?? 1000}`;

const IMAGE_SPECS = [
  {
    name: 'img:base-node-ionic',
    repo: 'sinfallas/base-node-ionic',
    fallbacks: ['sinfallas/base-node-ionic:26', 'sinfallas/base-node-ionic:latest'],
    shell: 'bash',
    extraDockerArgs: () => ['--read-only', '--tmpfs', '/tmp'],
    probe: [
      'node -v',
      'pnpm -v',
      '(calm --version || calm --help) >/dev/null',
      'promptfoo --version >/dev/null',
      'npm --version >/dev/null',
      'test "${PROMPTFOO_DISABLE_TELEMETRY:-}" = "1"',
      'test "${DO_NOT_TRACK:-}" = "1"',
      'set +e; block_out="$(npm install left-pad 2>&1)"; rc=$?; set -e',
      'test "$rc" -ne 0',
      'printf "%s" "$block_out" | grep -qi "BLOQUEO"',
      'echo "node=$(node -v) calm=OK promptfoo=OK npmShield=BLOCKED"',
    ].join(' && '),
  },
  {
    name: 'img:base-python-uv',
    repo: 'sinfallas/base-python-uv',
    fallbacks: ['sinfallas/base-python-uv:3.15', 'sinfallas/base-python-uv:3.13', 'sinfallas/base-python-uv:latest'],
    shell: 'bash',
    extraDockerArgs: () => ['--read-only', '--tmpfs', '/tmp'],
    probe: [
      'python3 --version',
      'uv --version >/dev/null',
      'ruff --version >/dev/null',
      'pytest --version >/dev/null',
      'mypy --version >/dev/null',
      'bandit --version >/dev/null',
      'radon --version >/dev/null',
      'pip-audit --version >/dev/null',
      'python3 -m pip --version >/dev/null',
      'test "${DEEPEVAL_TELEMETRY_OPT_OUT:-}" = "YES"',
      'echo "py=$(python3 -c "import sys; print(sys.version.split()[0])") uv=OK tools=7 pipDebundled=OK"',
    ].join(' && '),
  },
  {
    name: 'img:base-bash-qa',
    repo: 'sinfallas/base-bash-qa',
    fallbacks: ['sinfallas/base-bash-qa:latest'],
    shell: 'bash',
    extraDockerArgs: () => [
      '--read-only',
      '--tmpfs',
      '/tmp',
      '-v',
      `${path.join(labHostDir, 'scenarios', '04-python-cli-and-bash', 'ops-scripts')}:/repo:ro`,
    ],
    probe: [
      'bats --version >/dev/null',
      'shellcheck --version >/dev/null',
      'shfmt --version >/dev/null',
      'kcov --version >/dev/null',
      'jq --version >/dev/null',
      'for d in bats-support bats-assert bats-file bats-mock; do test -d "/opt/bats-libs/${d}"; done',
      'shellcheck /repo/rotate_logs.sh',
      'echo "bats=OK shellcheck=OK shfmt=OK kcov=OK batsLibs=4"',
    ].join(' && '),
  },
  {
    name: 'img:basephpcomposer',
    repo: 'sinfallas/basephpcomposer',
    fallbacks: ['sinfallas/basephpcomposer:8.5', 'sinfallas/basephpcomposer:8.4', 'sinfallas/basephpcomposer:latest'],
    shell: 'bash',
    extraDockerArgs: () => ['--read-only', '--tmpfs', '/tmp'],
    probe: [
      'php -v >/dev/null',
      'mods="$(php -m)"',
      'for ext in pcov pdo_pgsql pgsql redis bcmath intl zip; do printf "%s\\n" "$mods" | grep -qi "^${ext}$"; done',
      'composer --version >/dev/null',
      'phpstan --version >/dev/null',
      'phpunit --version >/dev/null',
      'echo "php=$(php -r "echo PHP_VERSION;") exts=7 composer=OK phpstan=OK phpunit=OK"',
    ].join(' && '),
  },
  {
    name: 'img:base-mobile-appium',
    repo: 'sinfallas/base-mobile-appium',
    fallbacks: ['sinfallas/base-mobile-appium:26', 'sinfallas/base-mobile-appium:latest'],
    shell: 'bash',
    extraDockerArgs: () => ['--read-only', '--tmpfs', '/tmp'],
    probe: [
      'set +e; block_out="$(npm install left-pad 2>&1)"; rc=$?; set -e',
      'test "$rc" -ne 0',
      'printf "%s" "$block_out" | grep -qi "BLOQUEO"',
      'drivers_json="$(appium driver list --installed --json)"',
      'printf "%s" "$drivers_json" | grep -q "uiautomator2"',
      'printf "%s" "$drivers_json" | grep -q "xcuitest"',
      'installed_drivers="$(printf "%s" "$drivers_json" | node -e "const d=JSON.parse(require(\'fs\').readFileSync(0,\'utf8\')); console.log(Object.keys(d).sort().join(\',\'));")"',
      'command -v wdio >/dev/null && command -v tsc >/dev/null && command -v adb >/dev/null && command -v java >/dev/null',
      'node -e "JSON.parse(require(\'fs\').readFileSync(\'/opt/qa11x/sbom.cdx.json\',\'utf8\'))"',
      'echo "npmShield=BLOCKED appiumDrivers=${installed_drivers} tools=OK sbom=VALID"',
    ].join(' && '),
  },
  {
    name: 'img:base-python-poetry',
    repo: 'sinfallas/base-python-poetry',
    fallbacks: ['sinfallas/base-python-poetry:3.15', 'sinfallas/base-python-poetry:latest'],
    shell: 'bash',
    extraDockerArgs: () => ['--read-only', '--tmpfs', '/tmp:rw,exec,nosuid,nodev'],
    probe: [
      'python3 --version >/dev/null',
      'poetry --version >/dev/null',
      'pip --version >/dev/null',
      'echo "py=$(python3 -c "import sys; print(sys.version.split()[0])") poetry=OK pip=OK"',
    ].join(' && '),
  },
  {
    name: 'img:karatelabs',
    repo: 'sinfallas/karatelabs',
    fallbacks: ['sinfallas/karatelabs:2.1.4', 'sinfallas/karatelabs:latest'],
    shell: 'bash',
    extraDockerArgs: () => ['--read-only', '--tmpfs', '/tmp:rw,exec,nosuid,nodev'],
    probe: [
      'java -version >/dev/null 2>&1',
      'mvn --version >/dev/null',
      'if test -d /opt/m2/repository; then m2="opt"; else m2="legacy"; fi',
      'echo "java=OK mvn=OK m2Cache=${m2}"',
    ].join(' && '),
  },
  {
    name: 'img:remote-graphify',
    repo: 'sinfallas/remote-graphify',
    fallbacks: ['sinfallas/remote-graphify:latest'],
    shell: 'sh',
    extraDockerArgs: () => ['--read-only', '--tmpfs', '/tmp'],
    probe: [
      'graphify --help >/dev/null',
      'graphifyy --help >/dev/null',
      'graphify-mcp --help >/dev/null',
      'echo "graphify=OK graphifyy=OK graphifyMcp=OK"',
    ].join(' && '),
  },
  {
    name: 'img:base-dotnet',
    repo: 'sinfallas/base-dotnet',
    fallbacks: ['sinfallas/base-dotnet:11', 'sinfallas/base-dotnet:10', 'sinfallas/base-dotnet:latest'],
    shell: 'sh',
    extraDockerArgs: () => ['--read-only', '--tmpfs', '/tmp:rw,exec,nosuid,nodev'],
    probe: [
      'dotnet --version >/dev/null',
      'dotnet format --version >/dev/null',
      'dotnet ef --version >/dev/null',
      'dotnet stryker --help >/dev/null',
      'dotnet CycloneDX --help >/dev/null',
      'echo "dotnet=$(dotnet --version) format=OK ef=OK stryker=OK sbom=OK"',
    ].join(' && '),
  },
  {
    name: 'img:base-java',
    repo: 'sinfallas/base-java',
    fallbacks: ['sinfallas/base-java:25', 'sinfallas/base-java:21', 'sinfallas/base-java:latest'],
    shell: 'sh',
    extraDockerArgs: () => ['--read-only', '--tmpfs', '/tmp:rw,exec,nosuid,nodev'],
    probe: [
      'java -version >/dev/null 2>&1',
      'mvn -v >/dev/null',
      'GRADLE_USER_HOME=/tmp/gradle gradle --version >/dev/null',
      'spotbugs -version >/dev/null',
      'echo "java=OK mvn=OK gradle=OK spotbugs=OK"',
    ].join(' && '),
  },
  {
    name: 'img:base-go',
    repo: 'sinfallas/base-go',
    fallbacks: ['sinfallas/base-go:1.27', 'sinfallas/base-go:1.26', 'sinfallas/base-go:latest'],
    shell: 'sh',
    extraDockerArgs: () => ['--read-only', '--tmpfs', '/tmp:rw,exec,nosuid,nodev'],
    probe: [
      'go version >/dev/null',
      'golangci-lint --version >/dev/null',
      'govulncheck -version >/dev/null',
      'gremlins --version >/dev/null',
      'sqlc version >/dev/null',
      'goose -version >/dev/null',
      'migrate -version >/dev/null',
      'cyclonedx-gomod version >/dev/null',
      'echo "go=$(go version | awk \'{print $3}\') lint=OK vuln=OK gremlins=OK sqlc=OK"',
    ].join(' && '),
  },
  {
    name: 'img:base-flutter',
    repo: 'sinfallas/base-flutter',
    fallbacks: ['sinfallas/base-flutter:3.50', 'sinfallas/base-flutter:stable', 'sinfallas/base-flutter:latest'],
    shell: 'sh',
    extraDockerArgs: () => ['--read-only', '--tmpfs', '/tmp:rw,exec,nosuid,nodev'],
    probe: [
      'flutter --version --suppress-analytics >/dev/null',
      'dart --version >/dev/null 2>&1',
      'lcov --version >/dev/null',
      'command -v mutation_test >/dev/null',
      'echo "flutter=OK dart=OK lcov=OK mutationTest=OK"',
    ].join(' && '),
  },
  {
    name: 'img:base-rust',
    repo: 'sinfallas/base-rust',
    fallbacks: ['sinfallas/base-rust:stable', 'sinfallas/base-rust:latest'],
    shell: 'sh',
    extraDockerArgs: () => ['--read-only', '--tmpfs', '/tmp:rw,exec,nosuid,nodev'],
    probe: [
      'rustc --version >/dev/null',
      'cargo --version >/dev/null',
      'cargo clippy --version >/dev/null',
      'cargo fmt --version >/dev/null',
      'cargo llvm-cov --version >/dev/null',
      'cargo mutants --version >/dev/null',
      'cargo deny --version >/dev/null',
      'cargo_deny_ver="$(cargo deny --version | awk \'{print $2}\')"',
      'cargo cyclonedx --version >/dev/null',
      'sccache --version >/dev/null',
      'echo "rustc=$(rustc --version | awk \'{print $2}\') clippy=OK llvmCov=OK mutants=OK cargoDeny=${cargo_deny_ver}"',
    ].join(' && '),
  },
  {
    name: 'img:playwright',
    repo: 'mcr.microsoft.com/playwright',
    allowRootImageDefault: true,
    fallbacks: ['mcr.microsoft.com/playwright:v1.65.2-noble'],
    shell: 'bash',
    extraDockerArgs: () => ['--read-only', '--tmpfs', '/tmp'],
    probe: [
      'node -v >/dev/null',
      'test -d /ms-playwright',
      'ls /ms-playwright/chromium-*/chrome-linux*/chrome >/dev/null',
      'echo "node=$(node -v) browsersDir=/ms-playwright chromiumGlob=OK"',
    ].join(' && '),
  },
];

function collectPinnedImageRefs(rootDir) {
  const found = new Set();
  if (!fs.existsSync(rootDir)) return found;
  const re = /\b((?:sinfallas|mcr\.microsoft\.com)\/[a-z0-9._-]+(?::[a-z0-9._-]+)?@sha256:[0-9a-f]{64})/gi;
  const candidateFiles = [];
  const rootMakefile = path.join(rootDir, 'Makefile');
  if (fs.existsSync(rootMakefile)) candidateFiles.push(rootMakefile);

  const rootEntries = fs
    .readdirSync(rootDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.isSymbolicLink() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort();
  for (const dirName of rootEntries) {
    const composePath = path.join(rootDir, dirName, 'docker-compose.qa.yml');
    if (fs.existsSync(composePath)) candidateFiles.push(composePath);
  }

  const mcpSrcDir = path.join(rootDir, 'mcp-server', 'src');
  const stackRegistry = path.join(mcpSrcDir, 'utils', 'stackRegistry.ts');
  if (fs.existsSync(mcpSrcDir)) {
    assert.ok(
      fs.existsSync(stackRegistry),
      `Expected stackRegistry.ts at ${stackRegistry} for pinned Docker digest discovery`
    );
    candidateFiles.push(stackRegistry);
  }

  const ephemeralDir = path.join(rootDir, 'mcp-server', 'src', 'tools', 'ephemeral-runner');
  if (fs.existsSync(ephemeralDir)) {
    const runnerFiles = fs
      .readdirSync(ephemeralDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.isSymbolicLink() && /\.(?:ts|mjs|js)$/i.test(e.name))
      .map((e) => path.join(ephemeralDir, e.name))
      .sort();
    candidateFiles.push(...runnerFiles);
  }

  for (const full of candidateFiles) {
    const txt = fs.readFileSync(full, 'utf8');
    for (const m of txt.matchAll(re)) {
      found.add(m[1]);
    }
  }
  return found;
}

function listLocalDockerImages() {
  const res = spawnSync(
    'docker',
    ['images', '--no-trunc', '--format', '{{.Repository}}|{{.Tag}}|{{.Digest}}|{{.ID}}'],
    { encoding: 'utf8' }
  );
  assert.equal(res.status, 0, `docker images failed: ${res.stderr}`);
  const rows = [];
  for (const line of res.stdout.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [repo, tag, digest, id] = line.split('|');
    rows.push({ repo, tag, digest, id });
  }
  return rows;
}

function resolveLocalImageRef(spec, pinnedRefs, localRows) {
  const pinnedMatches = [...pinnedRefs].filter((ref) => ref.startsWith(`${spec.repo}@`) || ref.startsWith(`${spec.repo}:`));
  for (const ref of [...pinnedMatches, ...spec.fallbacks]) {
    const inspect = spawnSync('docker', ['image', 'inspect', '--format', '{{.Config.User}}', ref], {
      encoding: 'utf8',
    });
    if (inspect.status === 0) {
      return { ref, defaultUser: inspect.stdout.trim() || 'root' };
    }
  }
  const byRepo = localRows.find((r) => r.repo === spec.repo);
  if (byRepo) {
    const ref =
      byRepo.digest && byRepo.digest.startsWith('sha256:')
        ? `${byRepo.repo}@${byRepo.digest}`
        : byRepo.id;
    const inspect = spawnSync('docker', ['image', 'inspect', '--format', '{{.Config.User}}', ref], {
      encoding: 'utf8',
    });
    if (inspect.status === 0) {
      return { ref, defaultUser: inspect.stdout.trim() || 'root' };
    }
  }
  return null;
}

function runImageProbe(spec, resolved) {
  if (!spec.allowRootImageDefault) {
    assert.ok(
      resolved.defaultUser &&
        resolved.defaultUser !== 'root' &&
        resolved.defaultUser !== '0' &&
        !resolved.defaultUser.startsWith('0:'),
      `Image '${resolved.ref}' (${spec.name}) must define a non-root default USER (got '${resolved.defaultUser}')`
    );
  }
  const args = [
    'run',
    '--rm',
    '--restart=no',
    '--network',
    'none',
    '--security-opt=no-new-privileges:true',
    '--cap-drop=ALL',
    '-u',
    uidGid,
    '-e',
    'HOME=/tmp',
    ...spec.extraDockerArgs(),
    resolved.ref,
    spec.shell,
    '-c',
    spec.probe,
  ];
  const res = spawnSync('docker', args, { encoding: 'utf8', timeout: 60_000 });
  if (res.status !== 0) {
    throw new Error(
      `Probe exited ${res.status} on ${resolved.ref}:\nstdout=${res.stdout}\nstderr=${res.stderr}`
    );
  }
  const lastLine = res.stdout.trim().split(/\r?\n/).filter(Boolean).pop() ?? 'OK';
  return `defaultUser=${resolved.defaultUser}, ${lastLine}`;
}

function printSummaryTable(rows) {
  const nameWidth = Math.max(10, ...rows.map((r) => r.scenario.length)) + 2;
  const statusWidth = 10;
  const divider = '-'.repeat(nameWidth + statusWidth + 72);
  process.stdout.write(`\n${divider}\n`);
  process.stdout.write(`${'IMAGE CHECK'.padEnd(nameWidth)}${'STATUS'.padEnd(statusWidth)}DETAILS\n`);
  process.stdout.write(`${divider}\n`);
  for (const row of rows) {
    process.stdout.write(`${row.scenario.padEnd(nameWidth)}${row.status.padEnd(statusWidth)}${row.detail}\n`);
  }
  process.stdout.write(`${divider}\n`);
}

function main() {
  const pinnedRefs = collectPinnedImageRefs(upstreamDir);
  const localRows = listLocalDockerImages();
  const results = [];

  for (const spec of IMAGE_SPECS) {
    const resolved = resolveLocalImageRef(spec, pinnedRefs, localRows);
    if (!resolved) {
      results.push({
        scenario: spec.name,
        status: strictPresent ? 'FAIL' : 'SKIP',
        detail: `${spec.repo} not cached locally (offline mode)`,
      });
      continue;
    }
    try {
      const detail = runImageProbe(spec, resolved);
      results.push({ scenario: spec.name, status: 'PASS', detail });
    } catch (err) {
      results.push({
        scenario: spec.name,
        status: 'FAIL',
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  printSummaryTable(results);
  const verifiedCount = results.filter((r) => r.status === 'PASS').length;
  if (verifiedCount === 0) {
    process.stderr.write('ERROR: 0 Docker images verified locally; refusing vacuous PASS.\n');
    process.exit(1);
  }
  if (results.some((r) => r.status === 'FAIL')) {
    process.exit(1);
  }
}

main();
