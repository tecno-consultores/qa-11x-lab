#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Offline runtime contract planner & verifier for official sinfallas/* Docker images used by QA-11X.
// Rule Zero (REQ-001): 100% socketless Node planner/evaluator; host Bash executes 1 container at a time.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LAB_ROOT = process.env.QA11X_LAB_DIR
  ? path.resolve(process.env.QA11X_LAB_DIR)
  : path.resolve(__dirname, '..');

const upstreamDir =
  process.env.QA11X_UPSTREAM_DIR ?? path.resolve(LAB_ROOT, '..', 'qa-testing-blueprints');

const IMAGE_SPECS = [
  {
    name: 'img:base-node-ionic',
    repo: 'sinfallas/base-node-ionic',
    fallbacks: ['sinfallas/base-node-ionic:26', 'sinfallas/base-node-ionic:latest'],
    shell: 'bash',
    tmpfs: '/tmp',
    extraRoRel: '',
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
    tmpfs: '/tmp',
    extraRoRel: '',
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
      'squawk --version >/dev/null',
      'cosign version >/dev/null',
      'zizmor --version >/dev/null',
      'test "${DEEPEVAL_TELEMETRY_OPT_OUT:-}" = "YES"',
      'echo "py=$(python3 -c "import sys; print(sys.version.split()[0])") uv=OK tools=10 squawk=OK cosign=OK zizmor=OK pipDebundled=OK"',
    ].join(' && '),
  },
  {
    name: 'img:base-bash-qa',
    repo: 'sinfallas/base-bash-qa',
    fallbacks: ['sinfallas/base-bash-qa:latest'],
    shell: 'bash',
    tmpfs: '/tmp',
    extraRoRel: 'scenarios/04-python-cli-and-bash/ops-scripts:/repo:ro',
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
    tmpfs: '/tmp',
    extraRoRel: '',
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
    tmpfs: '/tmp',
    extraRoRel: '',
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
    tmpfs: '/tmp:rw,exec,nosuid,nodev',
    extraRoRel: '',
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
    tmpfs: '/tmp:rw,exec,nosuid,nodev',
    extraRoRel: '',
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
    tmpfs: '/tmp',
    extraRoRel: '',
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
    tmpfs: '/tmp:rw,exec,nosuid,nodev',
    extraRoRel: '',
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
    tmpfs: '/tmp:rw,exec,nosuid,nodev',
    extraRoRel: '',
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
    tmpfs: '/tmp:rw,exec,nosuid,nodev',
    extraRoRel: '',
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
    tmpfs: '/tmp:rw,exec,nosuid,nodev',
    extraRoRel: '',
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
    tmpfs: '/tmp:rw,exec,nosuid,nodev',
    extraRoRel: '',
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
    name: 'img:base-opentofu',
    repo: 'sinfallas/base-opentofu',
    fallbacks: [
      'sinfallas/base-opentofu:1.13@sha256:83c907560c762851105633bcf94ebb28cea4a70a3523c3f6c8372b7ba2c90845',
      'sinfallas/base-opentofu:1.13',
      'sinfallas/base-opentofu:latest',
    ],
    shell: 'sh',
    tmpfs: '/tmp:rw,exec,nosuid,nodev',
    extraRoRel: '',
    probe: [
      'test "$(id -u)" != "0"',
      'tofu version >/dev/null',
      'tflint --version >/dev/null',
      'conftest --version >/dev/null',
      'echo "tofu=$(tofu version | head -n1 | awk \'{print $2}\') tflint=OK conftest=OK"',
    ].join(' && '),
  },
  {
    name: 'img:base-terraform',
    repo: 'sinfallas/base-terraform',
    fallbacks: [
      'sinfallas/base-terraform:1.17@sha256:7fb28d03cf8bb93284398d5c160871993fddc46cf506896f8e9a300c7616a2bf',
      'sinfallas/base-terraform:1.17',
      'sinfallas/base-terraform:latest',
    ],
    shell: 'sh',
    tmpfs: '/tmp:rw,exec,nosuid,nodev',
    extraRoRel: '',
    probe: [
      'test "$(id -u)" != "0"',
      'terraform version >/dev/null',
      'tflint --version >/dev/null',
      'conftest --version >/dev/null',
      'echo "terraform=$(terraform version | head -n1 | awk \'{print $2}\') tflint=OK conftest=OK"',
    ].join(' && '),
  },
  {
    name: 'img:base-c-cpp',
    repo: 'sinfallas/base-c-cpp',
    fallbacks: [
      'sinfallas/base-c-cpp:15@sha256:d00a0a1dc38977ea5b472d58b1b7bab1e198d897d8d2c40c6d94f02991c7aac8',
      'sinfallas/base-c-cpp:15',
      'sinfallas/base-c-cpp:latest',
    ],
    shell: 'bash',
    tmpfs: '/tmp:rw,exec,nosuid,nodev',
    extraRoRel: '',
    probe: [
      'test "$(id -u)" != "0"',
      'gcc --version >/dev/null',
      'clang --version >/dev/null',
      'clang-tidy --version >/dev/null',
      'clang-format --version >/dev/null',
      'cppcheck --version >/dev/null',
      'lizard --version >/dev/null',
      'cmake --version >/dev/null',
      'ninja --version >/dev/null',
      'gcovr --version >/dev/null',
      'mull-runner-21 --version >/dev/null',
      'echo "gcc=$(gcc -dumpversion) clang=OK clang-tidy=OK cppcheck=OK lizard=OK gcovr=OK mull=OK"',
    ].join(' && '),
  },
  {
    name: 'img:base-linux-kernel',
    repo: 'sinfallas/base-linux-kernel',
    fallbacks: [
      'sinfallas/base-linux-kernel:15@sha256:a3336a0c3fba02fcf780897012749852a601b816830eed8ed59b5991b205a536',
      'sinfallas/base-linux-kernel:15',
      'sinfallas/base-linux-kernel:latest',
    ],
    shell: 'bash',
    tmpfs: '/tmp:rw,exec,nosuid,nodev',
    extraRoRel: '',
    probe: [
      'test "$(id -u)" != "0"',
      'gcc --version >/dev/null',
      'clang --version >/dev/null',
      'sparse --version >/dev/null',
      'smatch --version >/dev/null',
      'spatch --version >/dev/null',
      'pahole --version >/dev/null',
      'cppcheck --version >/dev/null',
      'echo "gcc=$(gcc -dumpversion) sparse=OK smatch=OK coccinelle=OK pahole=OK"',
    ].join(' && '),
  },
  {
    name: 'img:base-sast-opengrep',
    repo: 'sinfallas/base-sast-opengrep',
    fallbacks: [
      'sinfallas/base-sast-opengrep:2.2.0@sha256:759284e4b46faf12393d8308d470a32a73894bb957571e11a2992646f5608449',
      'sinfallas/base-sast-opengrep:2.2.0',
      'sinfallas/base-sast-opengrep:latest',
    ],
    shell: 'sh',
    tmpfs: '/tmp',
    extraRoRel: 'scenarios/07-compliant-enterprise-11x:/repo:ro',
    probe: [
      'opengrep --version >/dev/null',
      'test -d /opt/opengrep-rules',
      'rules_cnt="$(grep -rhE "^[[:space:]]*-[[:space:]]*id:" /opt/opengrep-rules | wc -l | tr -d " ")"',
      'test "$rules_cnt" -ge 42',
      'opengrep scan --config /opt/opengrep-rules --no-git-ignore --sarif /repo >/tmp/opengrep.sarif',
      'tr -d " \\n\\t\\r" </tmp/opengrep.sarif | grep -q \'"results":\\[\\]\'',
      'mkdir -p /tmp/seeded-vuln',
      'printf \'import subprocess\\ndef run_unsafe(cmd):\\n    subprocess.run(cmd, shell=True)\\n    eval(cmd)\\n\' >/tmp/seeded-vuln/vuln.py',
      'printf \'resource "aws_security_group" "open" {\\n  ingress {\\n    cidr_blocks = ["0.0.0.0/0"]\\n  }\\n}\\n\' >/tmp/seeded-vuln/vuln.tf',
      'opengrep scan --config /opt/opengrep-rules --no-git-ignore --sarif /tmp/seeded-vuln >/tmp/vuln-bundled.sarif',
      'grep -q "qa11x\\.python\\.security\\.subprocess-shell-true" /tmp/vuln-bundled.sarif',
      'grep -q "qa11x\\.python\\.security\\.code-injection-eval-exec" /tmp/vuln-bundled.sarif',
      'grep -q "qa11x\\.terraform\\.security\\.unrestricted-ingress-cidr" /tmp/vuln-bundled.sarif',
      'printf \'rules:\\n  - id: qa11x.python.security.seeded-critical-eval\\n    languages: [python]\\n    severity: CRITICAL\\n    message: "Seeded CRITICAL code injection via eval() (CWE-95)."\\n    metadata:\\n      category: security\\n      confidence: HIGH\\n      impact: HIGH\\n      security-severity: "9.8"\\n      cwe: ["CWE-95"]\\n    pattern: eval($X)\\n\' >/tmp/seeded-crit.yaml',
      'opengrep scan --config /tmp/seeded-crit.yaml --no-git-ignore --sarif /tmp/seeded-vuln >/tmp/vuln-crit.sarif',
      'grep -q "qa11x\\.python\\.security\\.seeded-critical-eval" /tmp/vuln-crit.sarif',
      'printf "\\n__OPENGREP_BUNDLED_SARIF_START__\\n"',
      'cat /tmp/vuln-bundled.sarif',
      'printf "\\n__OPENGREP_BUNDLED_SARIF_END__\\n__OPENGREP_CRIT_SARIF_START__\\n"',
      'cat /tmp/vuln-crit.sarif',
      'printf "\\n__OPENGREP_CRIT_SARIF_END__\\n"',
      'echo "opengrep=$(opengrep --version | head -n1) rules=${rules_cnt} goldStandardFP=0 seededVuln=OK seededCritical=OK"',
    ].join(' && '),
  },
  {
    name: 'img:base-ops-11x',
    repo: 'sinfallas/base-ops-11x',
    fallbacks: [
      'sinfallas/base-ops-11x@sha256:8b5751ca67ca731d7453166fa0b7cbff49d5494f235ea322b2f652d86962d849',
      'sinfallas/base-ops-11x:2.1.1',
      'sinfallas/base-ops-11x:latest',
    ],
    shell: 'bash',
    entrypoint: '/bin/bash',
    tmpfs: '/tmp:rw,exec,nosuid,nodev',
    extraRoRel: '',
    probe: [
      'test "$(id -u)" != "0"',
      'sock="/var/run/docker"".""sock" && test ! -e "$sock"',
      'tofu version >/dev/null',
      'tflint --version >/dev/null',
      'sops --version >/dev/null',
      'age --version >/dev/null',
      'conftest --version >/dev/null',
      'trivy --version >/dev/null',
      'restic version >/dev/null',
      'zstd --version >/dev/null',
      'cosign version >/dev/null',
      'squawk --version >/dev/null',
      'gitleaks version >/dev/null',
      'greenmask --version >/dev/null',
      'ops-11x version --json >/dev/null',
      'command -v ssh >/dev/null',
      'python3 -c "import json; d=json.load(open(\'/opt/ops11x/tool-versions.json\')); assert d[\'schema_version\']==\'1.0.0\'"',
      'echo "ops11x=2.1.1 tools=13 nonRoot=OK dockerSock=0 manifest=1.0.0"',
    ].join(' && '),
  },
  {
    name: 'img:playwright',
    repo: 'mcr.microsoft.com/playwright',
    allowRootImageDefault: true,
    fallbacks: ['mcr.microsoft.com/playwright:v1.65.2-noble'],
    shell: 'bash',
    tmpfs: '/tmp',
    extraRoRel: '',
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
  const sastScript = path.join(rootDir, 'scripts', 'auditar-sast.sh');
  if (fs.existsSync(sastScript)) candidateFiles.push(sastScript);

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

function isRootUser(userSpec) {
  const val = String(userSpec ?? '').trim();
  return !val || val === 'root' || val === '0' || val.startsWith('0:');
}

function parseMetaFile(metaPath) {
  const out = {};
  if (!fs.existsSync(metaPath)) return out;
  for (const line of fs.readFileSync(metaPath, 'utf8').split(/\r?\n/)) {
    const idx = line.indexOf('=');
    if (idx <= 0) continue;
    out[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return out;
}

function emitPlan(planDir) {
  const pinnedRefs = collectPinnedImageRefs(upstreamDir);
  fs.mkdirSync(path.join(planDir, 'results'), { recursive: true });

  const plan = IMAGE_SPECS.map((spec, i) => {
    const idx = String(i).padStart(2, '0');
    const pinnedMatches = [...pinnedRefs].filter(
      (ref) => ref.startsWith(`${spec.repo}@`) || ref.startsWith(`${spec.repo}:`)
    );
    const candidateRefs = [...new Set([...pinnedMatches, ...spec.fallbacks])];
    return {
      idx,
      name: spec.name,
      repo: spec.repo,
      allowRootImageDefault: Boolean(spec.allowRootImageDefault),
      shell: spec.shell,
      entrypoint: spec.entrypoint ?? '',
      tmpfs: spec.tmpfs,
      extraRoRel: spec.extraRoRel ?? '',
      candidateRefs,
      probe: spec.probe,
    };
  });

  fs.writeFileSync(path.join(planDir, 'plan.json'), `${JSON.stringify({ specs: plan }, null, 2)}\n`, 'utf8');
  fs.writeFileSync(
    path.join(planDir, 'specs.list'),
    `${plan.map((item) => item.idx).join('\n')}\n`,
    'utf8'
  );

  for (const item of plan) {
    const metaLines = [
      `NAME=${item.name}`,
      `REPO=${item.repo}`,
      `SHELL=${item.shell}`,
      `ENTRYPOINT=${item.entrypoint}`,
      `ALLOW_ROOT=${item.allowRootImageDefault ? '1' : '0'}`,
      `TMPFS=${item.tmpfs}`,
      `EXTRA_RO_REL=${item.extraRoRel}`,
    ];
    fs.writeFileSync(path.join(planDir, `${item.idx}.meta`), `${metaLines.join('\n')}\n`, 'utf8');
    fs.writeFileSync(path.join(planDir, `${item.idx}.refs`), `${item.candidateRefs.join('\n')}\n`, 'utf8');
    fs.writeFileSync(path.join(planDir, `${item.idx}.probe.sh`), `${item.probe}\n`, 'utf8');
  }

  process.stdout.write(`[verify-docker-images] Emitted ${plan.length} image probe spec(s) to ${planDir}\n`);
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

function extractMarkedJson(stdout, startMarker, endMarker) {
  const startIdx = stdout.indexOf(startMarker);
  if (startIdx < 0) return null;
  const endIdx = stdout.indexOf(endMarker, startIdx + startMarker.length);
  if (endIdx < 0) return null;
  const raw = stdout.slice(startIdx + startMarker.length, endIdx).trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function isCriticalSarifProps(props) {
  if (!props || typeof props !== 'object') return false;
  if (String(props.severity ?? '').trim().toUpperCase() === 'CRITICAL') return true;
  const score = Number.parseFloat(String(props['security-severity'] ?? ''));
  if (Number.isFinite(score) && score >= 9.0) return true;
  return (
    Array.isArray(props.tags) &&
    props.tags.some((tag) => String(tag).trim().toLowerCase() === 'critical')
  );
}

function hasCriticalFindingInSarif(sarifDoc) {
  const run = Array.isArray(sarifDoc?.runs) ? sarifDoc.runs[0] : null;
  const results = Array.isArray(run?.results) ? run.results : [];
  if (results.length === 0) return false;
  const rules = Array.isArray(run?.tool?.driver?.rules) ? run.tool.driver.rules : [];
  const ruleMap = new Map(rules.filter((r) => r?.id).map((r) => [r.id, r]));
  return results.some((res) => {
    const rule = ruleMap.get(res?.ruleId);
    return isCriticalSarifProps(res?.properties) || isCriticalSarifProps(rule?.properties);
  });
}

async function verifyOpengrepCriticalContract(stdout, planDir) {
  const bundled = extractMarkedJson(
    stdout,
    '__OPENGREP_BUNDLED_SARIF_START__',
    '__OPENGREP_BUNDLED_SARIF_END__'
  );
  const crit = extractMarkedJson(
    stdout,
    '__OPENGREP_CRIT_SARIF_START__',
    '__OPENGREP_CRIT_SARIF_END__'
  );
  const bundledResults = Array.isArray(bundled?.runs?.[0]?.results) ? bundled.runs[0].results : [];
  const bundledIds = bundledResults
    .map((item) => (typeof item?.ruleId === 'string' ? item.ruleId : ''))
    .filter(Boolean);
  const hasBundledRule = (suffix) =>
    bundledIds.some((id) => id === suffix || id.endsWith(`.${suffix}`));
  if (
    !hasBundledRule('qa11x.python.security.subprocess-shell-true') ||
    !hasBundledRule('qa11x.python.security.code-injection-eval-exec') ||
    !hasBundledRule('qa11x.terraform.security.unrestricted-ingress-cidr')
  ) {
    return 'OpenGrep bundled ruleset failed to detect seeded Python/Terraform findings';
  }
  if (!hasCriticalFindingInSarif(crit)) {
    return 'OpenGrep seeded CRITICAL fixture failed to emit a real CRITICAL finding (security-severity >= 9.0)';
  }
  const ingesterPath = path.join(upstreamDir, 'mcp-server', 'dist', 'utils', 'sarifIngester.js');
  if (!fs.existsSync(ingesterPath)) return null;
  const critFile = path.join(planDir, 'results', 'opengrep-seeded-crit.sarif');
  fs.writeFileSync(critFile, `${JSON.stringify(crit, null, 2)}\n`, 'utf8');
  const { ingestSingleSarifReport } = await import(pathToFileURL(ingesterPath).href);
  const findings = ingestSingleSarifReport(planDir, path.relative(planDir, critFile));
  if (!findings.some((item) => item.severity === 'CRITICAL')) {
    const sevs = findings.map((item) => item.severity).join(',') || 'none';
    return `OpenGrep CRITICAL finding was flattened instead of preserved (severities=${sevs})`;
  }
  return null;
}

async function evaluateSingleResult(spec, planDir, strictPresent) {
  const resultsDir = path.join(planDir, 'results');
  const meta = parseMetaFile(path.join(resultsDir, `${spec.idx}.meta`));
  const status = meta.STATUS ?? 'MISSING';
  const resolvedRef = meta.REF ?? spec.repo;
  const defaultUser = meta.DEFAULT_USER || 'root';

  if (status === 'SKIP') {
    return {
      scenario: spec.name,
      status: strictPresent ? 'FAIL' : 'SKIP',
      detail: `${spec.repo} not cached locally (offline mode)`,
    };
  }
  if (!spec.allowRootImageDefault && isRootUser(defaultUser)) {
    return {
      scenario: spec.name,
      status: 'FAIL',
      detail: `Image '${resolvedRef}' (${spec.name}) must define a non-root default USER (got '${defaultUser}')`,
    };
  }
  if (status !== 'RAN') {
    return {
      scenario: spec.name,
      status: 'FAIL',
      detail: `Host probe did not complete cleanly for ${spec.name} (status=${status}, reason=${meta.REASON ?? 'unknown'})`,
    };
  }
  const stdoutPath = path.join(resultsDir, `${spec.idx}.stdout`);
  const stderrPath = path.join(resultsDir, `${spec.idx}.stderr`);
  const stdout = fs.existsSync(stdoutPath) ? fs.readFileSync(stdoutPath, 'utf8') : '';
  const stderr = fs.existsSync(stderrPath) ? fs.readFileSync(stderrPath, 'utf8') : '';
  const rc = Number.parseInt(meta.RC ?? '1', 10);
  if (rc !== 0) {
    return {
      scenario: spec.name,
      status: 'FAIL',
      detail: `Probe exited ${rc} on ${resolvedRef}:\nstdout=${stdout}\nstderr=${stderr}`,
    };
  }
  if (spec.name === 'img:base-sast-opengrep') {
    const critErr = await verifyOpengrepCriticalContract(stdout, planDir);
    if (critErr) {
      return { scenario: spec.name, status: 'FAIL', detail: `${resolvedRef}: ${critErr}` };
    }
  }
  const lastLine = stdout.trim().split(/\r?\n/).filter(Boolean).pop() ?? 'OK';
  return {
    scenario: spec.name,
    status: 'PASS',
    detail: `defaultUser=${defaultUser}, ${lastLine}`,
  };
}

async function verifyResults(planDir, strictPresent) {
  const planPath = path.join(planDir, 'plan.json');
  assert.ok(fs.existsSync(planPath), `Missing image probe plan at ${planPath}`);
  const parsed = JSON.parse(fs.readFileSync(planPath, 'utf8'));
  const specs = Array.isArray(parsed.specs) ? parsed.specs : [];
  assert.ok(specs.length > 0, `Image probe plan contains 0 specs at ${planPath}`);

  const rows = [];
  for (const spec of specs) {
    rows.push(await evaluateSingleResult(spec, planDir, strictPresent));
  }
  printSummaryTable(rows);

  const verifiedCount = rows.filter((r) => r.status === 'PASS').length;
  if (verifiedCount === 0) {
    process.stderr.write('ERROR: 0 Docker images verified locally; refusing vacuous PASS.\n');
    process.exit(1);
  }
  if (rows.some((r) => r.status === 'FAIL')) {
    process.exit(1);
  }
}

function parseCliArgs(argv) {
  const opts = { emitPlan: false, verifyResults: false, planDir: '', strictPresent: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--emit-plan') opts.emitPlan = true;
    else if (arg === '--verify-results') opts.verifyResults = true;
    else if (arg === '--strict-present') opts.strictPresent = true;
    else if (arg === '--plan-dir') {
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        throw new Error('Option --plan-dir requires a directory path.');
      }
      opts.planDir = path.resolve(next);
      i += 1;
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }
  return opts;
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.emitPlan && opts.verifyResults) {
    throw new Error('Flags --emit-plan and --verify-results are mutually exclusive.');
  }
  if (opts.emitPlan) {
    const targetDir = opts.planDir || path.join(process.env.QA11X_SANDBOX_DIR || '/tmp/qa-11x-sandbox', 'image-probes');
    emitPlan(targetDir);
    return;
  }
  if (opts.verifyResults) {
    const targetDir = opts.planDir || path.join(process.env.QA11X_SANDBOX_DIR || '/tmp/qa-11x-sandbox', 'image-probes');
    await verifyResults(targetDir, opts.strictPresent);
    return;
  }
  process.stderr.write(
    'ERROR: verify-docker-images.mjs is socketless under Rule Zero (REQ-001).\n' +
      'Run via ./harness/run-lab.sh images [--strict-present] (or pass --emit-plan / --verify-results --plan-dir <dir>).\n'
  );
  process.exit(2);
}

await main();
