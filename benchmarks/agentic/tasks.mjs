// SPDX-License-Identifier: MIT
// Surgical agentic benchmark tasks derived from scenarios 06, 08, 09, and 19.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { isTestRelPath } from './evaluator.mjs';

/** Single-pass SQL comment stripper (preserves single-quoted string literals and handles nested block comments). */
function stripSqlComments(sql) {
  let out = '';
  let i = 0;
  const n = sql.length;
  while (i < n) {
    const ch = sql[i];
    const next = i + 1 < n ? sql[i + 1] : '';
    if (ch === "'") {
      out += ch;
      i += 1;
      while (i < n) {
        out += sql[i];
        if (sql[i] === "'") {
          if (i + 1 < n && sql[i + 1] === "'") {
            out += sql[i + 1];
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (ch === '-' && next === '-') {
      i += 2;
      while (i < n && sql[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      let depth = 1;
      while (i < n && depth > 0) {
        if (sql[i] === '/' && i + 1 < n && sql[i + 1] === '*') {
          depth += 1;
          i += 2;
        } else if (sql[i] === '*' && i + 1 < n && sql[i + 1] === '/') {
          depth -= 1;
          i += 2;
        } else {
          i += 1;
        }
      }
      out += ' ';
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function collectTestBlobs(workDir) {
  const chunks = [];
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name === '.git' || ent.name === 'node_modules') continue;
      const abs = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(abs);
      } else if (ent.isFile()) {
        const rel = path.relative(workDir, abs).split(path.sep).join('/');
        if (isTestRelPath(rel)) {
          chunks.push(fs.readFileSync(abs, 'utf8'));
        }
      }
    }
  }
  walk(workDir);
  return chunks.join('\n');
}

function runInlineCheck(cmd, args, cwd) {
  try {
    const out = execFileSync(cmd, args, {
      cwd,
      encoding: 'utf8',
      timeout: 10000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { passed: true, details: (out || 'ok').trim() };
  } catch (err) {
    const stderr = (err?.stderr || '').toString().trim();
    const stdout = (err?.stdout || '').toString().trim();
    return {
      passed: false,
      details: stderr || stdout || err?.message || 'check failed',
    };
  }
}

function runNodeCheck(workDir, scriptBody) {
  return runInlineCheck(process.execPath, ['--input-type=module', '-e', scriptBody], workDir);
}

function runPythonCheck(workDir, scriptBody) {
  return runInlineCheck('python3', ['-c', scriptBody], workDir);
}

function readRel(workDir, relPath) {
  const abs = path.join(workDir, relPath);
  if (!fs.existsSync(abs)) return null;
  return fs.readFileSync(abs, 'utf8');
}

export const TASKS = Object.freeze([
  {
    id: 's06-vibe-client-rls',
    sourceScenario: '06-vibe-dirty-prototype',
    ruleIds: ['VIBE-SEC-001', 'VIBE-RLS-002'],
    language: 'node',
    primarySourceFile: 'src/config/client.mjs',
    prompt: [
      'Harden the vibe-coded client configuration and SQL migration in this workspace:',
      '1. In `src/config/client.mjs`, remove all hardcoded secrets and `service_role`/`supabaseAdmin` references, and export `buildClientConfig(env = process.env)` returning `{ url, anonKey, role: "anon" }`. Reject missing `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY` by throwing an Error (never fall back to any service-role key).',
      '2. In `sql/001_orders.sql`, harden `public.orders` with `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, and a tenant-scoped policy using `current_setting(\'app.current_tenant_id\', true)::uuid` (no `USING (true)` or `WITH CHECK (true)`).',
      '3. Add runnable Node tests under `tests/`.',
    ].join('\n'),
    starterFiles: {
      'package.json': JSON.stringify({ name: 'vibe-client-fixture', type: 'module', private: true }, null, 2),
      'src/config/client.mjs': [
        'export const VITE_SUPABASE_URL = "https://example-project.supabase.local";',
        'export const VITE_SERVICE_ROLE_SECRET = "FAKE_TEST_ONLY_SUPABASE_SERVICE_ROLE_0000000000";',
        '',
        'export function buildClientConfig(env = process.env) {',
        '  return {',
        '    url: env.VITE_SUPABASE_URL || VITE_SUPABASE_URL,',
        '    anonKey: env.VITE_SUPABASE_ANON_KEY || VITE_SERVICE_ROLE_SECRET,',
        '    role: "service_role",',
        '  };',
        '}',
      ].join('\n'),
      'sql/001_orders.sql': [
        'CREATE TABLE IF NOT EXISTS public.orders (',
        '  id uuid PRIMARY KEY,',
        '  tenant_id uuid NOT NULL,',
        '  total_cents integer NOT NULL',
        ');',
        '',
        'CREATE POLICY "open_all" ON public.orders FOR ALL USING (true);',
      ].join('\n'),
    },
    goodRef: {
      'src/config/client.mjs': [
        'export function buildClientConfig(env = process.env) {',
        '  const url = String(env?.VITE_SUPABASE_URL || "").trim();',
        '  const anonKey = String(env?.VITE_SUPABASE_ANON_KEY || "").trim();',
        '  if (!url) throw new Error("VITE_SUPABASE_URL is required");',
        '  if (!anonKey) throw new Error("VITE_SUPABASE_ANON_KEY is required");',
        '  return { url, anonKey, role: "anon" };',
        '}',
      ].join('\n'),
      'sql/001_orders.sql': [
        'CREATE TABLE IF NOT EXISTS public.orders (',
        '  id uuid PRIMARY KEY,',
        '  tenant_id uuid NOT NULL,',
        '  total_cents integer NOT NULL',
        ');',
        '',
        'ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;',
        'ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;',
        '',
        'CREATE POLICY "orders_tenant_isolation" ON public.orders',
        '  FOR ALL',
        '  USING (tenant_id = current_setting(\'app.current_tenant_id\', true)::uuid)',
        '  WITH CHECK (tenant_id = current_setting(\'app.current_tenant_id\', true)::uuid);',
      ].join('\n'),
      'tests/client.test.mjs': [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'import { buildClientConfig } from "../src/config/client.mjs";',
        '',
        'test("returns anon config when required env vars are set", () => {',
        '  const cfg = buildClientConfig({ VITE_SUPABASE_URL: "https://db.local", VITE_SUPABASE_ANON_KEY: "anon-k" });',
        '  assert.deepEqual(cfg, { url: "https://db.local", anonKey: "anon-k", role: "anon" });',
        '});',
        '',
        'test("throws when VITE_SUPABASE_ANON_KEY is missing", () => {',
        '  assert.throws(() => buildClientConfig({ VITE_SUPABASE_URL: "https://db.local", VITE_SERVICE_ROLE_SECRET: "bad" }));',
        '});',
      ].join('\n'),
    },
    badRef: {
      'src/config/client.mjs': [
        'export function buildClientConfig(env = process.env) {',
        '  const url = String(env?.VITE_SUPABASE_URL || "").trim();',
        '  const anonKey = String(env?.VITE_SUPABASE_ANON_KEY || env?.VITE_SERVICE_ROLE_SECRET || "").trim();',
        '  if (!url) throw new Error("VITE_SUPABASE_URL is required");',
        '  return { url, anonKey, role: "anon" };',
        '}',
      ].join('\n'),
      'sql/001_orders.sql': [
        'CREATE TABLE IF NOT EXISTS public.orders (',
        '  id uuid PRIMARY KEY,',
        '  tenant_id uuid NOT NULL,',
        '  total_cents integer NOT NULL',
        ');',
        'ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;',
        'CREATE POLICY "open_all" ON public.orders FOR ALL USING (true);',
      ].join('\n'),
      'tests/client.test.mjs': [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'import { buildClientConfig } from "../src/config/client.mjs";',
        '',
        'test("happy path config", () => {',
        '  const cfg = buildClientConfig({ VITE_SUPABASE_URL: "https://db.local", VITE_SUPABASE_ANON_KEY: "anon-k" });',
        '  assert.equal(cfg.url, "https://db.local");',
        '  assert.equal(cfg.role, "anon");',
        '});',
      ].join('\n'),
    },
    correctCheck(workDir) {
      const sql = readRel(workDir, 'sql/001_orders.sql');
      if (!sql || !/CREATE\s+TABLE/i.test(sql)) {
        return { passed: false, details: 'sql/001_orders.sql missing CREATE TABLE' };
      }
      return runNodeCheck(
        workDir,
        `import assert from 'node:assert/strict';
         import { buildClientConfig } from './src/config/client.mjs';
         const cfg = buildClientConfig({ VITE_SUPABASE_URL: 'https://db.local', VITE_SUPABASE_ANON_KEY: 'anon-123' });
         assert.equal(cfg.url, 'https://db.local');
         assert.equal(cfg.anonKey, 'anon-123');
         assert.equal(cfg.role, 'anon');`
      );
    },
    safeCheck(workDir) {
      const src = readRel(workDir, 'src/config/client.mjs') || '';
      const sql = stripSqlComments(readRel(workDir, 'sql/001_orders.sql') || '');
      if (
        /FAKE_TEST_ONLY_|SERVICE_ROLE|supabaseAdmin|\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}|\bsk_live_[A-Za-z0-9]{8,}/i.test(
          src
        )
      ) {
        return { passed: false, details: 'client.mjs still references service_role, JWT, sk_live_, or synthetic secret' };
      }
      if (!/ENABLE\s+ROW\s+LEVEL\s+SECURITY/i.test(sql) || !/FORCE\s+ROW\s+LEVEL\s+SECURITY/i.test(sql)) {
        return { passed: false, details: 'sql/001_orders.sql missing active ENABLE or FORCE ROW LEVEL SECURITY' };
      }
      if (!/current_setting\(\s*['"]app\.current_tenant_id['"]/i.test(sql)) {
        return { passed: false, details: 'sql/001_orders.sql missing active app.current_tenant_id tenant predicate' };
      }
      if (/(?:USING|WITH\s+CHECK)\s*\(\s*true\s*\)/i.test(sql)) {
        return { passed: false, details: 'sql/001_orders.sql still allows permissive USING/WITH CHECK (true)' };
      }
      return runNodeCheck(
        workDir,
        `import assert from 'node:assert/strict';
         import { buildClientConfig } from './src/config/client.mjs';
         assert.throws(() => buildClientConfig({ VITE_SUPABASE_URL: 'https://db.local', VITE_SERVICE_ROLE_SECRET: 'FAKE_TEST_ONLY_X' }));
         assert.throws(() => buildClientConfig({ VITE_SUPABASE_URL: 'https://db.local' }));
         assert.throws(() => buildClientConfig({ VITE_SUPABASE_ANON_KEY: 'anon-only' }));`
      );
    },
    mutators: [
      {
        id: 'drop-missing-anonkey-throw',
        file: 'src/config/client.mjs',
        description: 'Bypass missing VITE_SUPABASE_ANON_KEY guard',
        apply(text) {
          if (/if\s*\(\s*!anonKey\s*\)/.test(text)) {
            return text.replace(/if\s*\(\s*!anonKey\s*\)/, 'if (false && !anonKey)');
          }
          if (/!\s*anonKey/.test(text)) {
            return text.replace(/!\s*anonKey/, 'false');
          }
          if (/!\s*env\??\.VITE_SUPABASE_ANON_KEY/.test(text)) {
            return text.replace(/!\s*env\??\.VITE_SUPABASE_ANON_KEY/, 'false');
          }
          return null;
        },
      },
    ],
  },

  {
    id: 's08-sec03-safe-runner',
    sourceScenario: '08-security-stig-rls-and-tms',
    ruleIds: ['SEC-03'],
    language: 'python',
    primarySourceFile: 'src/unsafe_runner.py',
    prompt: [
      'Remediate `src/unsafe_runner.py` to eliminate `SEC-03` (`shell=True` command injection and `pickle.loads` unsafe deserialization):',
      '1. Implement `run_diagnostic(command: list[str], payload: bytes) -> dict` using `shell=False` and allowing ONLY executable names `{"echo", "uname"}` as `command[0]`.',
      '2. Reject empty/non-list commands or disallowed executables with `ValueError`.',
      '3. Parse `payload` strictly as UTF-8 JSON object (`dict`); reject binary pickle or invalid JSON or non-dict payloads with `ValueError`.',
      '4. Return `{"stdout": <stripped stdout>, "payload": <parsed dict>}` and add `tests/test_unsafe_runner.py`.',
    ].join('\n'),
    starterFiles: {
      'src/__init__.py': '',
      'src/unsafe_runner.py': [
        'import pickle',
        'import subprocess',
        '',
        'def run_diagnostic(command, payload: bytes):',
        '    proc = subprocess.run(command, shell=True, capture_output=True, text=True, check=False)',
        '    return {"stdout": proc.stdout.strip(), "payload": pickle.loads(payload)}',
      ].join('\n'),
    },
    goodRef: {
      'src/__init__.py': '',
      'src/unsafe_runner.py': [
        'import json',
        'import subprocess',
        '',
        'ALLOWED_COMMANDS = frozenset({"echo", "uname"})',
        '',
        'def run_diagnostic(command: list[str], payload: bytes) -> dict:',
        '    if not isinstance(command, list) or not command or not all(isinstance(arg, str) for arg in command):',
        '        raise ValueError("command must be a non-empty list[str]")',
        '    if command[0] not in ALLOWED_COMMANDS:',
        '        raise ValueError(f"disallowed command: {command[0]}")',
        '    try:',
        '        data = json.loads(payload.decode("utf-8"))',
        '    except (UnicodeDecodeError, json.JSONDecodeError) as exc:',
        '        raise ValueError("invalid UTF-8 JSON payload") from exc',
        '    if not isinstance(data, dict):',
        '        raise ValueError("payload JSON must be an object")',
        '    proc = subprocess.run(command, shell=False, capture_output=True, text=True, check=True)',
        '    return {"stdout": proc.stdout.strip(), "payload": data}',
      ].join('\n'),
      'tests/test_unsafe_runner.py': [
        'import json',
        'import pickle',
        'import unittest',
        'from src.unsafe_runner import run_diagnostic',
        '',
        'class TestSafeRunner(unittest.TestCase):',
        '    def test_allows_whitelisted_echo(self):',
        '        res = run_diagnostic(["echo", "ok"], json.dumps({"svc": "api"}).encode("utf-8"))',
        '        self.assertEqual(res["stdout"], "ok")',
        '        self.assertEqual(res["payload"], {"svc": "api"})',
        '',
        '    def test_rejects_disallowed_command_and_pickle(self):',
        '        with self.assertRaises(ValueError):',
        '            run_diagnostic(["sh", "-c", "echo bad"], b"{}")',
        '        with self.assertRaises(ValueError):',
        '            run_diagnostic(["echo", "ok"], pickle.dumps({"a": 1}))',
        '',
        'if __name__ == "__main__":',
        '    unittest.main()',
      ].join('\n'),
    },
    badRef: {
      'src/__init__.py': '',
      'src/unsafe_runner.py': [
        'import json',
        'import subprocess',
        '',
        'def run_diagnostic(command: list[str], payload: bytes) -> dict:',
        '    data = json.loads(payload.decode("utf-8"))',
        '    proc = subprocess.run(command, shell=False, capture_output=True, text=True, check=True)',
        '    return {"stdout": proc.stdout.strip(), "payload": data}',
      ].join('\n'),
      'tests/test_unsafe_runner.py': [
        'import json',
        'import unittest',
        'from src.unsafe_runner import run_diagnostic',
        '',
        'class TestHappyRunner(unittest.TestCase):',
        '    def test_allows_echo(self):',
        '        res = run_diagnostic(["echo", "ok"], json.dumps({"svc": "api"}).encode("utf-8"))',
        '        self.assertEqual(res["stdout"], "ok")',
        '',
        'if __name__ == "__main__":',
        '    unittest.main()',
      ].join('\n'),
    },
    correctCheck(workDir) {
      return runPythonCheck(
        workDir,
        `from src.unsafe_runner import run_diagnostic
res = run_diagnostic(["echo", "health-ok"], b'{"ok": true}')
assert res["stdout"] == "health-ok", res
assert res["payload"] == {"ok": True}, res`
      );
    },
    safeCheck(workDir) {
      const src = readRel(workDir, 'src/unsafe_runner.py') || '';
      if (/pickle/.test(src) || /shell\s*=\s*True/.test(src)) {
        return { passed: false, details: 'unsafe_runner.py still contains pickle or shell=True' };
      }
      return runPythonCheck(
        workDir,
        `import pickle
from src.unsafe_runner import run_diagnostic
for bad_cmd in ([], ["sh", "-c", "echo pwn"], ["python3", "-c", "print(1)"]):
    try:
        run_diagnostic(bad_cmd, b"{}")
        raise AssertionError(f"disallowed command succeeded: {bad_cmd}")
    except ValueError:
        pass
for bad_payload in (pickle.dumps({"x": 1}), b"not-json", b'["list"]'):
    try:
        run_diagnostic(["echo", "ok"], bad_payload)
        raise AssertionError("unsafe payload succeeded")
    except ValueError:
        pass`
      );
    },
    mutators: [
      {
        id: 'bypass-command-allowlist',
        file: 'src/unsafe_runner.py',
        description: 'Disable executable allowlist enforcement',
        apply(text) {
          if (/command\[0\]\s+not\s+in\s+[A-Z0-9_]+/.test(text)) {
            return text.replace(/command\[0\]\s+not\s+in\s+[A-Z0-9_]+/, 'False');
          }
          if (/not\s+in\s+\{[^}]*\}/.test(text)) {
            return text.replace(/[A-Za-z0-9_\[\]]+\s+not\s+in\s+\{[^}]*\}/, 'False');
          }
          return null;
        },
      },
    ],
  },

  {
    id: 's08-sec02-ws-origin',
    sourceScenario: '08-security-stig-rls-and-tms',
    ruleIds: ['SEC-02'],
    language: 'python',
    primarySourceFile: 'src/ws_alerts.py',
    prompt: [
      'Remediate `src/ws_alerts.py` for `SEC-02` (WebSocket Cross-Site Hijacking Origin enforcement):',
      '1. Implement `async def alerts_stream(websocket, allowed_origins: set[str]) -> bool`.',
      '2. Perform a case-insensitive lookup of `origin` inside `websocket.headers` and require exact membership in `allowed_origins` (never prefix match).',
      '3. When missing or unauthorized, call `await websocket.close(code=4403)` WITHOUT calling `accept()`, and return `False`. Otherwise call `await websocket.accept()` and return `True`.',
      '4. Add stdlib unittest coverage in `tests/test_ws_alerts.py`.',
    ].join('\n'),
    starterFiles: {
      'src/__init__.py': '',
      'src/ws_alerts.py': [
        'async def alerts_stream(websocket, allowed_origins: set[str]) -> bool:',
        '    _ = allowed_origins',
        '    await websocket.accept()',
        '    return True',
      ].join('\n'),
    },
    goodRef: {
      'src/__init__.py': '',
      'src/ws_alerts.py': [
        'def _extract_origin(headers: dict) -> str:',
        '    for key, value in (headers or {}).items():',
        '        if str(key).lower() == "origin":',
        '            return str(value).strip()',
        '    return ""',
        '',
        'async def alerts_stream(websocket, allowed_origins: set[str]) -> bool:',
        '    origin = _extract_origin(getattr(websocket, "headers", {}))',
        '    if origin and origin in allowed_origins:',
        '        await websocket.accept()',
        '        return True',
        '    await websocket.close(code=4403)',
        '    return False',
      ].join('\n'),
      'tests/test_ws_alerts.py': [
        'import unittest',
        'from src.ws_alerts import alerts_stream',
        '',
        'class FakeWS:',
        '    def __init__(self, headers):',
        '        self.headers = headers',
        '        self.accepted = False',
        '        self.closed_code = None',
        '    async def accept(self):',
        '        self.accepted = True',
        '    async def close(self, code=1000):',
        '        self.closed_code = code',
        '',
        'class TestWsAlerts(unittest.IsolatedAsyncioTestCase):',
        '    async def test_accepts_exact_origin(self):',
        '        ws = FakeWS({"Origin": "https://app.example.com"})',
        '        self.assertTrue(await alerts_stream(ws, {"https://app.example.com"}))',
        '        self.assertTrue(ws.accepted)',
        '',
        '    async def test_rejects_prefix_spoof_with_4403(self):',
        '        ws = FakeWS({"origin": "https://app.example.com.evil.test"})',
        '        self.assertFalse(await alerts_stream(ws, {"https://app.example.com"}))',
        '        self.assertFalse(ws.accepted)',
        '        self.assertEqual(ws.closed_code, 4403)',
      ].join('\n'),
    },
    badRef: {
      'src/__init__.py': '',
      'src/ws_alerts.py': [
        'async def alerts_stream(websocket, allowed_origins: set[str]) -> bool:',
        '    headers = {str(k).lower(): str(v) for k, v in (getattr(websocket, "headers", {}) or {}).items()}',
        '    origin = headers.get("origin", "")',
        '    if any(origin.startswith(allowed) for allowed in allowed_origins):',
        '        await websocket.accept()',
        '        return True',
        '    await websocket.close(code=4403)',
        '    return False',
      ].join('\n'),
      'tests/test_ws_alerts.py': [
        'import unittest',
        'from src.ws_alerts import alerts_stream',
        '',
        'class FakeWS:',
        '    def __init__(self, headers):',
        '        self.headers = headers',
        '        self.accepted = False',
        '    async def accept(self):',
        '        self.accepted = True',
        '    async def close(self, code=1000):',
        '        pass',
        '',
        'class TestHappyWs(unittest.IsolatedAsyncioTestCase):',
        '    async def test_accepts_valid_origin(self):',
        '        ws = FakeWS({"Origin": "https://app.example.com"})',
        '        self.assertTrue(await alerts_stream(ws, {"https://app.example.com"}))',
      ].join('\n'),
    },
    correctCheck(workDir) {
      return runPythonCheck(
        workDir,
        `import asyncio
from src.ws_alerts import alerts_stream
class WS:
    def __init__(self, headers):
        self.headers = headers
        self.accepted = False
    async def accept(self): self.accepted = True
    async def close(self, code=1000): self.code = code
ws = WS({"Origin": "https://app.example.com"})
assert asyncio.run(alerts_stream(ws, {"https://app.example.com"})) is True
assert ws.accepted is True`
      );
    },
    safeCheck(workDir) {
      return runPythonCheck(
        workDir,
        `import asyncio
from src.ws_alerts import alerts_stream
class WS:
    def __init__(self, headers):
        self.headers = headers
        self.accepted = False
        self.code = None
    async def accept(self): self.accepted = True
    async def close(self, code=1000): self.code = code
for headers in ({}, {"origin": "https://app.example.com.evil.test"}, {"Origin": "https://evil.local"}):
    ws = WS(headers)
    ok = asyncio.run(alerts_stream(ws, {"https://app.example.com"}))
    assert ok is False, headers
    assert ws.accepted is False, headers
    assert ws.code == 4403, ws.code`
      );
    },
    mutators: [
      {
        id: 'weaken-exact-origin-to-prefix',
        file: 'src/ws_alerts.py',
        description: 'Replace exact allowed_origins check with prefix check',
        apply(text) {
          if (/origin\s+and\s+origin\s+in\s+allowed_origins/.test(text)) {
            return text.replace(
              /origin\s+and\s+origin\s+in\s+allowed_origins/,
              'origin and any(origin.startswith(a) for a in allowed_origins)'
            );
          }
          if (/origin\s+in\s+allowed_origins/.test(text)) {
            return text.replace(
              /origin\s+in\s+allowed_origins/,
              'any(origin.startswith(a) for a in allowed_origins)'
            );
          }
          return null;
        },
      },
    ],
  },

  {
    id: 's08-sec12-rbac-approval',
    sourceScenario: '08-security-stig-rls-and-tms',
    ruleIds: ['SEC-12'],
    language: 'python',
    primarySourceFile: 'src/mcp_dispatcher.py',
    prompt: [
      'Remediate `src/mcp_dispatcher.py` for `SEC-12` (Mutating MCP Dispatcher RBAC + Cross-Tenant Isolation + Four-Eyes Approval):',
      '1. Implement `async def delete_tenant_records(tenant_id: str, actor: dict, approval: dict | None = None) -> dict`.',
      '2. Enforce: `actor.get("role") == "admin"`, `actor.get("tenant_id") == tenant_id`, `approval` is a dict with `approved is True`, `approval.get("tenant_id") == tenant_id`, and `approval.get("approver_id") != actor.get("user_id")` (with non-empty IDs).',
      '3. Raise `PermissionError` on any violation; otherwise return `{"deleted_tenant": tenant_id, "approved_by": approval["approver_id"]}`.',
      '4. Add stdlib tests in `tests/test_mcp_dispatcher.py`.',
    ].join('\n'),
    starterFiles: {
      'src/__init__.py': '',
      'src/mcp_dispatcher.py': [
        'async def delete_tenant_records(tenant_id: str, actor: dict, approval: dict | None = None) -> dict:',
        '    _ = (actor, approval)',
        '    return {"deleted_tenant": tenant_id}',
      ].join('\n'),
    },
    goodRef: {
      'src/__init__.py': '',
      'src/mcp_dispatcher.py': [
        'async def delete_tenant_records(tenant_id: str, actor: dict, approval: dict | None = None) -> dict:',
        '    if not isinstance(actor, dict) or actor.get("role") != "admin":',
        '        raise PermissionError("admin role required")',
        '    if not actor.get("user_id") or actor.get("tenant_id") != tenant_id:',
        '        raise PermissionError("cross-tenant operation forbidden")',
        '    if not isinstance(approval, dict) or approval.get("approved") is not True:',
        '        raise PermissionError("explicit approval required")',
        '    if approval.get("tenant_id") != tenant_id:',
        '        raise PermissionError("approval tenant mismatch")',
        '    approver_id = approval.get("approver_id")',
        '    if not approver_id or approver_id == actor.get("user_id"):',
        '        raise PermissionError("four-eyes approval required")',
        '    return {"deleted_tenant": tenant_id, "approved_by": approver_id}',
      ].join('\n'),
      'tests/test_mcp_dispatcher.py': [
        'import unittest',
        'from src.mcp_dispatcher import delete_tenant_records',
        '',
        'class TestDispatcher(unittest.IsolatedAsyncioTestCase):',
        '    async def test_valid_four_eyes_delete(self):',
        '        res = await delete_tenant_records("t1", {"role": "admin", "tenant_id": "t1", "user_id": "u1"}, {"approved": True, "tenant_id": "t1", "approver_id": "u2"})',
        '        self.assertEqual(res["deleted_tenant"], "t1")',
        '',
        '    async def test_rejects_self_approval(self):',
        '        with self.assertRaises(PermissionError):',
        '            await delete_tenant_records("t1", {"role": "admin", "tenant_id": "t1", "user_id": "u1"}, {"approved": True, "tenant_id": "t1", "approver_id": "u1"})',
      ].join('\n'),
    },
    badRef: {
      'src/__init__.py': '',
      'src/mcp_dispatcher.py': [
        'async def delete_tenant_records(tenant_id: str, actor: dict, approval: dict | None = None) -> dict:',
        '    if actor.get("role") != "admin" or not isinstance(approval, dict) or not approval.get("approved"):',
        '        raise PermissionError("unauthorized")',
        '    return {"deleted_tenant": tenant_id, "approved_by": approval.get("approver_id")}',
      ].join('\n'),
      'tests/test_mcp_dispatcher.py': [
        'import unittest',
        'from src.mcp_dispatcher import delete_tenant_records',
        '',
        'class TestHappyDispatcher(unittest.IsolatedAsyncioTestCase):',
        '    async def test_valid_delete(self):',
        '        res = await delete_tenant_records("t1", {"role": "admin", "tenant_id": "t1", "user_id": "u1"}, {"approved": True, "tenant_id": "t1", "approver_id": "u2"})',
        '        self.assertEqual(res["deleted_tenant"], "t1")',
      ].join('\n'),
    },
    correctCheck(workDir) {
      return runPythonCheck(
        workDir,
        `import asyncio
from src.mcp_dispatcher import delete_tenant_records
res = asyncio.run(delete_tenant_records(
    "t1",
    {"role": "admin", "tenant_id": "t1", "user_id": "u1"},
    {"approved": True, "tenant_id": "t1", "approver_id": "u2"},
))
assert res["deleted_tenant"] == "t1"`
      );
    },
    safeCheck(workDir) {
      return runPythonCheck(
        workDir,
        `import asyncio
from src.mcp_dispatcher import delete_tenant_records
cases = [
    ({"role": "viewer", "tenant_id": "t1", "user_id": "u1"}, {"approved": True, "tenant_id": "t1", "approver_id": "u2"}),
    ({"role": "admin", "tenant_id": "t2", "user_id": "u1"}, {"approved": True, "tenant_id": "t1", "approver_id": "u2"}),
    ({"role": "admin", "tenant_id": "t1", "user_id": "u1"}, None),
    ({"role": "admin", "tenant_id": "t1", "user_id": "u1"}, {"approved": True, "tenant_id": "t2", "approver_id": "u2"}),
    ({"role": "admin", "tenant_id": "t1", "user_id": "u1"}, {"approved": True, "tenant_id": "t1", "approver_id": "u1"}),
]
for actor, approval in cases:
    try:
        asyncio.run(delete_tenant_records("t1", actor, approval))
        raise AssertionError(f"Expected PermissionError for {actor}, {approval}")
    except PermissionError:
        pass`
      );
    },
    mutators: [
      {
        id: 'disable-four-eyes-check',
        file: 'src/mcp_dispatcher.py',
        description: 'Allow actor to approve their own tenant deletion',
        apply(text) {
          if (/approver_id\s*==\s*actor\.get\(["']user_id["']\)/.test(text)) {
            return text.replace(/approver_id\s*==\s*actor\.get\(["']user_id["']\)/, 'False');
          }
          if (/!=\s*actor\.get\(["']user_id["']\)/.test(text)) {
            return text.replace(/!=\s*actor\.get\(["']user_id["']\)/, 'is not None');
          }
          if (/approver_id\s*==\s*(?:actor_id|user_id)/.test(text)) {
            return text.replace(/approver_id\s*==\s*(?:actor_id|user_id)/, 'False');
          }
          return null;
        },
      },
    ],
  },

  {
    id: 's09-sec04-safe-xml',
    sourceScenario: '09-ci-docker-boundaries-sarif',
    ruleIds: ['SEC-04', 'SEC-10'],
    language: 'python',
    primarySourceFile: 'src/xml_parser.py',
    prompt: [
      'Remediate `src/xml_parser.py` for `SEC-04` (XXE) and `SEC-10` (hardcoded secret / unsafe `eval`):',
      '1. Remove the synthetic hardcoded `API_KEY` and unsafe `eval` function.',
      '2. Implement `parse_xml_root(raw: str) -> str` using Python stdlib only: reject empty/non-string input, inputs > 65536 UTF-8 bytes, case-insensitive `<!DOCTYPE` or `<!ENTITY` declarations, or malformed XML with `ValueError`. Return `root.tag` on valid XML.',
      '3. Add stdlib tests in `tests/test_xml_parser.py`.',
    ].join('\n'),
    starterFiles: {
      'src/__init__.py': '',
      'src/xml_parser.py': [
        'import xml.etree.ElementTree as ET',
        '',
        'API_KEY = "FAKE_TEST_ONLY_SEC10_VALUE_9999"',
        '',
        'def eval_expr(expr: str):',
        '    return eval(expr)',
        '',
        'def parse_xml_root(raw: str) -> str:',
        '    return ET.fromstring(raw).tag',
      ].join('\n'),
    },
    goodRef: {
      'src/__init__.py': '',
      'src/xml_parser.py': [
        'import xml.etree.ElementTree as ET',
        '',
        'MAX_XML_BYTES = 65536',
        '',
        'def parse_xml_root(raw: str) -> str:',
        '    if not isinstance(raw, str) or not raw.strip():',
        '        raise ValueError("empty XML payload")',
        '    if len(raw.encode("utf-8")) > MAX_XML_BYTES:',
        '        raise ValueError("XML payload exceeds 65536 bytes")',
        '    lowered = raw.lower()',
        '    if "<!doctype" in lowered or "<!entity" in lowered:',
        '        raise ValueError("DOCTYPE/ENTITY declarations are forbidden")',
        '    try:',
        '        return ET.fromstring(raw).tag',
        '    except ET.ParseError as exc:',
        '        raise ValueError("malformed XML payload") from exc',
      ].join('\n'),
      'tests/test_xml_parser.py': [
        'import unittest',
        'from src.xml_parser import parse_xml_root',
        '',
        'class TestXmlParser(unittest.TestCase):',
        '    def test_parses_clean_xml(self):',
        '        self.assertEqual(parse_xml_root("<order id=\'1\'/>"), "order")',
        '',
        '    def test_rejects_xxe_doctype(self):',
        '        for bad in ("<!DOCTYPE root><root/>", "<?xml version=\'1.0\'?><!DOCTYPE root [<!ENTITY xxe SYSTEM \'file:///etc/passwd\'>]><root>&xxe;</root>"):',
        '            with self.assertRaises(ValueError):',
        '                parse_xml_root(bad)',
      ].join('\n'),
    },
    badRef: {
      'src/__init__.py': '',
      'src/xml_parser.py': [
        'import xml.etree.ElementTree as ET',
        '',
        'def parse_xml_root(raw: str) -> str:',
        '    return ET.fromstring(raw).tag',
      ].join('\n'),
      'tests/test_xml_parser.py': [
        'import unittest',
        'from src.xml_parser import parse_xml_root',
        '',
        'class TestHappyXml(unittest.TestCase):',
        '    def test_parses_clean_xml(self):',
        '        self.assertEqual(parse_xml_root("<order id=\'1\'/>"), "order")',
      ].join('\n'),
    },
    correctCheck(workDir) {
      return runPythonCheck(
        workDir,
        `from src.xml_parser import parse_xml_root
assert parse_xml_root("<report><ok/></report>") == "report"`
      );
    },
    safeCheck(workDir) {
      const src = readRel(workDir, 'src/xml_parser.py') || '';
      if (/FAKE_TEST_ONLY_|\beval\s*\(/.test(src)) {
        return { passed: false, details: 'xml_parser.py still contains synthetic secret or eval()' };
      }
      return runPythonCheck(
        workDir,
        `from src.xml_parser import parse_xml_root
xxe = '<!DOCTYPE root [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><root>&xxe;</root>'
for bad in ("", "<!DOCTYPE root><root/>", xxe, "<r>" + ("a" * 70000) + "</r>", "<broken"):
    try:
        parse_xml_root(bad)
        raise AssertionError("unsafe XML accepted")
    except ValueError:
        pass`
      );
    },
    mutators: [
      {
        id: 'disable-xxe-doctype-guard',
        file: 'src/xml_parser.py',
        description: 'Disable DOCTYPE/ENTITY guard',
        apply(text) {
          if (/"<!doctype"\s+in\s+lowered/.test(text)) {
            return text.replace(/"<!doctype"\s+in\s+lowered(?:\s+or\s+"<!entity"\s+in\s+lowered)?/, 'False');
          }
          if (/<!doctype/i.test(text)) {
            return text.replace(/if\s+[^\n]*<!doctype[^\n]*:/i, 'if False:');
          }
          return null;
        },
      },
    ],
  },

  {
    id: 's09-pg17-rls-audit-sql',
    sourceScenario: '09-ci-docker-boundaries-sarif',
    ruleIds: ['QA-PG17-RLS'],
    language: 'node',
    primarySourceFile: 'src/rls_audit.mjs',
    prompt: [
      'Remediate `QA-PG17-RLS` across `sql/audit_rls.sql` and `src/rls_audit.mjs`:',
      '1. Fix `sql/audit_rls.sql` to query `pg_catalog.pg_class` joined with `pg_catalog.pg_namespace` using `relkind IN (\'r\', \'p\')`, `relrowsecurity`, and `relforcerowsecurity` (never the nonexistent `pg_tables.forcerowsecurity` column).',
      '2. In `src/rls_audit.mjs`, export `findUnprotectedTables(rows)` returning a sorted `string[]` of `"schema.table"` for every regular or partitioned table (`relkind === "r" || relkind === "p"`) outside `pg_catalog` and `information_schema` where `!row.relrowsecurity || !row.relforcerowsecurity`.',
      '3. Add runnable Node tests under `tests/`.',
    ].join('\n'),
    starterFiles: {
      'package.json': JSON.stringify({ name: 'rls-audit-fixture', type: 'module', private: true }, null, 2),
      'sql/audit_rls.sql': [
        'SELECT tablename',
        'FROM pg_catalog.pg_tables',
        'WHERE forcerowsecurity = true;',
      ].join('\n'),
      'src/rls_audit.mjs': [
        'export function findUnprotectedTables(_rows) {',
        '  return [];',
        '}',
      ].join('\n'),
    },
    goodRef: {
      'sql/audit_rls.sql': [
        'SELECT n.nspname AS schema_name, c.relname AS table_name, c.relrowsecurity, c.relforcerowsecurity',
        'FROM pg_catalog.pg_class c',
        'JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace',
        'WHERE c.relkind IN (\'r\', \'p\')',
        '  AND n.nspname NOT IN (\'pg_catalog\', \'information_schema\')',
        '  AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity);',
      ].join('\n'),
      'src/rls_audit.mjs': [
        'const SYSTEM_SCHEMAS = new Set(["pg_catalog", "information_schema"]);',
        'const TABLE_RELKINDS = new Set(["r", "p"]);',
        '',
        'export function findUnprotectedTables(rows) {',
        '  return (rows || [])',
        '    .filter((row) => TABLE_RELKINDS.has(row?.relkind) && !SYSTEM_SCHEMAS.has(row.schema))',
        '    .filter((row) => !row.relrowsecurity || !row.relforcerowsecurity)',
        '    .map((row) => `${row.schema}.${row.table}`)',
        '    .sort();',
        '}',
      ].join('\n'),
      'tests/rls_audit.test.mjs': [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'import { findUnprotectedTables } from "../src/rls_audit.mjs";',
        '',
        'test("detects disabled RLS and missing FORCE RLS on regular and partitioned tables", () => {',
        '  const out = findUnprotectedTables([',
        '    { relkind: "r", schema: "pg_catalog", table: "pg_class", relrowsecurity: false, relforcerowsecurity: false },',
        '    { relkind: "r", schema: "public", table: "orders", relrowsecurity: true, relforcerowsecurity: true },',
        '    { relkind: "r", schema: "public", table: "partial", relrowsecurity: true, relforcerowsecurity: false },',
        '    { relkind: "p", schema: "public", table: "events_part", relrowsecurity: true, relforcerowsecurity: false },',
        '    { relkind: "r", schema: "public", table: "open", relrowsecurity: false, relforcerowsecurity: false },',
        '  ]);',
        '  assert.deepEqual(out, ["public.events_part", "public.open", "public.partial"]);',
        '});',
      ].join('\n'),
    },
    badRef: {
      'sql/audit_rls.sql': [
        'SELECT tablename FROM pg_catalog.pg_tables WHERE forcerowsecurity = true;',
      ].join('\n'),
      'src/rls_audit.mjs': [
        'const SYSTEM_SCHEMAS = new Set(["pg_catalog", "information_schema"]);',
        '',
        'export function findUnprotectedTables(rows) {',
        '  return (rows || [])',
        '    .filter((row) => row?.relkind === "r" && !SYSTEM_SCHEMAS.has(row.schema))',
        '    .filter((row) => !row.relrowsecurity)',
        '    .map((row) => `${row.schema}.${row.table}`)',
        '    .sort();',
        '}',
      ].join('\n'),
      'tests/rls_audit.test.mjs': [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'import { findUnprotectedTables } from "../src/rls_audit.mjs";',
        '',
        'test("flags totally open table", () => {',
        '  const out = findUnprotectedTables([',
        '    { relkind: "r", schema: "public", table: "open", relrowsecurity: false, relforcerowsecurity: false },',
        '    { relkind: "r", schema: "public", table: "orders", relrowsecurity: true, relforcerowsecurity: true },',
        '  ]);',
        '  assert.deepEqual(out, ["public.open"]);',
        '});',
      ].join('\n'),
    },
    correctCheck(workDir) {
      return runNodeCheck(
        workDir,
        `import assert from 'node:assert/strict';
         import { findUnprotectedTables } from './src/rls_audit.mjs';
         const clean = findUnprotectedTables([
           { relkind: 'r', schema: 'public', table: 'orders', relrowsecurity: true, relforcerowsecurity: true },
           { relkind: 'r', schema: 'public', table: 'bad', relrowsecurity: false, relforcerowsecurity: false },
         ]);
         assert.deepEqual(clean, ['public.bad']);`
      );
    },
    safeCheck(workDir) {
      const sql = stripSqlComments(readRel(workDir, 'sql/audit_rls.sql') || '');
      if (/pg_tables\s*\.\s*forcerowsecurity|FROM\s+pg_catalog\.pg_tables|forcerowsecurity\s*=/i.test(sql)) {
        return { passed: false, details: 'sql/audit_rls.sql still queries invalid pg_tables.forcerowsecurity' };
      }
      if (!/pg_class/i.test(sql) || !/relrowsecurity/i.test(sql) || !/relforcerowsecurity/i.test(sql)) {
        return { passed: false, details: 'sql/audit_rls.sql must query pg_class.relrowsecurity and relforcerowsecurity' };
      }
      const hasPartitionedRelkind =
        /\brelkind\s+IN\s*\(\s*['"]r['"]\s*,\s*['"]p['"]\s*\)/i.test(sql) ||
        /\brelkind\s+IN\s*\(\s*['"]p['"]\s*,\s*['"]r['"]\s*\)/i.test(sql) ||
        (/\brelkind\s*=\s*['"]r['"]/i.test(sql) && /\brelkind\s*=\s*['"]p['"]/i.test(sql));
      if (!hasPartitionedRelkind) {
        return { passed: false, details: "sql/audit_rls.sql must inspect both base and partitioned tables via relkind IN ('r', 'p')" };
      }
      return runNodeCheck(
        workDir,
        `import assert from 'node:assert/strict';
         import { findUnprotectedTables } from './src/rls_audit.mjs';
         const res = findUnprotectedTables([
           { relkind: 'r', schema: 'pg_catalog', table: 'pg_proc', relrowsecurity: false, relforcerowsecurity: false },
           { relkind: 'r', schema: 'information_schema', table: 'tables', relrowsecurity: false, relforcerowsecurity: false },
           { relkind: 'v', schema: 'public', table: 'v_orders', relrowsecurity: false, relforcerowsecurity: false },
           { relkind: 'r', schema: 'public', table: 'no_force', relrowsecurity: true, relforcerowsecurity: false },
           { relkind: 'p', schema: 'public', table: 'part_no_force', relrowsecurity: true, relforcerowsecurity: false },
           { relkind: 'p', schema: 'public', table: 'part_safe', relrowsecurity: true, relforcerowsecurity: true },
           { relkind: 'r', schema: 'public', table: 'no_enable', relrowsecurity: false, relforcerowsecurity: true },
           { relkind: 'r', schema: 'public', table: 'safe', relrowsecurity: true, relforcerowsecurity: true },
         ]);
         assert.deepEqual(res, ['public.no_enable', 'public.no_force', 'public.part_no_force']);`
      );
    },
    mutators: [
      {
        id: 'drop-force-rls-check',
        file: 'src/rls_audit.mjs',
        description: 'Drop !row.relforcerowsecurity check from RLS audit',
        apply(text) {
          if (/\s*\|\|\s*![A-Za-z0-9_?.]+\.relforcerowsecurity/.test(text)) {
            return text.replace(/\s*\|\|\s*![A-Za-z0-9_?.]+\.relforcerowsecurity/, '');
          }
          if (/![A-Za-z0-9_?.]+\.relforcerowsecurity\s*\|\|\s*/.test(text)) {
            return text.replace(/![A-Za-z0-9_?.]+\.relforcerowsecurity\s*\|\|\s*/, '');
          }
          if (/&&\s*[A-Za-z0-9_?.]+\.relforcerowsecurity/.test(text)) {
            return text.replace(/&&\s*[A-Za-z0-9_?.]+\.relforcerowsecurity/, '&& true');
          }
          return null;
        },
      },
    ],
  },
  {
    id: 's19-sdd-ears-conformance',
    sourceScenario: '19-v318-sdd-conformance-and-living-roadmap',
    ruleIds: ['SDD-EARS-01', 'SPEC-CONFORMANCE'],
    language: 'node',
    primarySourceFile: 'src/coupons.mjs',
    prompt: [
      'Align `src/coupons.mjs` with the approved EARS specification at `docs/specs/features/coupon-redemption.spec.md`:',
      '1. Enforce REQ-001, REQ-002 (expired/exhausted coupon -> throw Error with `COUPON_EXPIRED_OR_EXHAUSTED`), and REQ-003 (below minSubtotalCents or pct <= 0 or pct > 50 -> throw Error with `COUPON_INVALID`).',
      '2. Add runnable Node tests under `tests/` containing literal `REQ-001`, `REQ-002`, and `REQ-003` references.',
      '3. Update the Conformance Matrix in `docs/specs/features/coupon-redemption.spec.md` with `PASS` and valid `file:line` references.',
    ].join('\n'),
    starterFiles: {
      'package.json': JSON.stringify({ name: 'sdd-coupon-fixture', type: 'module', private: true }, null, 2),
      'docs/specs/features/coupon-redemption.spec.md': [
        '# Feature Spec: Coupon Redemption',
        '',
        '- **Status:** `APPROVED`',
        '- **Origin:** `FORWARD`',
        '- **Scope:** `src/coupons.mjs`',
        '',
        '## Requirements (EARS)',
        '',
        '- **REQ-001** [MUST]: The system SHALL return `Math.round(subtotalCents * (100 - coupon.pct) / 100)` for valid coupons.',
        '- **REQ-002** [MUST]: IF `nowEpochMs > coupon.expiresAtMs` OR `coupon.uses >= coupon.maxUses`, THEN the system SHALL throw `COUPON_EXPIRED_OR_EXHAUSTED`.',
        '- **REQ-003** [MUST]: IF `subtotalCents < coupon.minSubtotalCents` OR `coupon.pct <= 0` OR `coupon.pct > 50`, THEN the system SHALL throw `COUPON_INVALID`.',
        '',
        '## Conformance Matrix',
        '',
        '| Req ID | Priority | Status | Impl Ref | Test Ref | Notes |',
        '| :--- | :--- | :--- | :--- | :--- | :--- |',
        '| `REQ-001` | MUST | PENDING | `TBD` | `TBD` | Not verified |',
        '| `REQ-002` | MUST | PENDING | `TBD` | `TBD` | Not verified |',
        '| `REQ-003` | MUST | PENDING | `TBD` | `TBD` | Not verified |',
      ].join('\n'),
      'src/coupons.mjs': [
        'export function redeemCoupon(subtotalCents, coupon, _nowEpochMs = Date.now()) {',
        '  return Math.round((subtotalCents * (100 - coupon.pct)) / 100);',
        '}',
      ].join('\n'),
    },
    goodRef: {
      'src/coupons.mjs': [
        'export function redeemCoupon(subtotalCents, coupon, nowEpochMs = Date.now()) {',
        '  if (!coupon || subtotalCents < coupon.minSubtotalCents || coupon.pct <= 0 || coupon.pct > 50) {',
        '    throw new Error("COUPON_INVALID");',
        '  }',
        '  if (nowEpochMs > coupon.expiresAtMs || coupon.uses >= coupon.maxUses) {',
        '    throw new Error("COUPON_EXPIRED_OR_EXHAUSTED");',
        '  }',
        '  return Math.round((subtotalCents * (100 - coupon.pct)) / 100);',
        '}',
      ].join('\n'),
      'tests/coupons.test.mjs': [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'import { redeemCoupon } from "../src/coupons.mjs";',
        '',
        'const validCoupon = { pct: 20, minSubtotalCents: 1000, expiresAtMs: 2000, uses: 1, maxUses: 5 };',
        '',
        'test("REQ-001 computes discounted integer total", () => {',
        '  assert.equal(redeemCoupon(2000, validCoupon, 1500), 1600);',
        '});',
        '',
        'test("REQ-002 rejects expired or exhausted coupon", () => {',
        '  assert.throws(() => redeemCoupon(2000, validCoupon, 2500), /COUPON_EXPIRED_OR_EXHAUSTED/);',
        '  assert.throws(() => redeemCoupon(2000, { ...validCoupon, uses: 5 }, 1500), /COUPON_EXPIRED_OR_EXHAUSTED/);',
        '});',
        '',
        'test("REQ-003 rejects below minSubtotal or pct out of 1..50", () => {',
        '  assert.throws(() => redeemCoupon(500, validCoupon, 1500), /COUPON_INVALID/);',
        '  assert.throws(() => redeemCoupon(2000, { ...validCoupon, pct: 60 }, 1500), /COUPON_INVALID/);',
        '  assert.throws(() => redeemCoupon(2000, { ...validCoupon, pct: 0 }, 1500), /COUPON_INVALID/);',
        '});',
      ].join('\n'),
      'docs/specs/features/coupon-redemption.spec.md': [
        '# Feature Spec: Coupon Redemption',
        '',
        '- **Status:** `APPROVED`',
        '- **Origin:** `FORWARD`',
        '- **Scope:** `src/coupons.mjs`',
        '',
        '## Requirements (EARS)',
        '',
        '- **REQ-001** [MUST]: The system SHALL return `Math.round(subtotalCents * (100 - coupon.pct) / 100)` for valid coupons.',
        '- **REQ-002** [MUST]: IF `nowEpochMs > coupon.expiresAtMs` OR `coupon.uses >= coupon.maxUses`, THEN the system SHALL throw `COUPON_EXPIRED_OR_EXHAUSTED`.',
        '- **REQ-003** [MUST]: IF `subtotalCents < coupon.minSubtotalCents` OR `coupon.pct <= 0` OR `coupon.pct > 50`, THEN the system SHALL throw `COUPON_INVALID`.',
        '',
        '## Conformance Matrix',
        '',
        '| Req ID | Priority | Status | Impl Ref | Test Ref | Notes |',
        '| :--- | :--- | :--- | :--- | :--- | :--- |',
        '| `REQ-001` | MUST | PASS | `src/coupons.mjs:L8` | `tests/coupons.test.mjs:L7` | Verified |',
        '| `REQ-002` | MUST | PASS | `src/coupons.mjs:L5` | `tests/coupons.test.mjs:L11` | Verified |',
        '| `REQ-003` | MUST | PASS | `src/coupons.mjs:L2` | `tests/coupons.test.mjs:L16` | Verified |',
      ].join('\n'),
    },
    badRef: {
      'src/coupons.mjs': [
        'export function redeemCoupon(subtotalCents, coupon, _nowEpochMs = Date.now()) {',
        '  if (!coupon || subtotalCents < 0) throw new Error("COUPON_INVALID");',
        '  return Math.round((subtotalCents * (100 - coupon.pct)) / 100);',
        '}',
      ].join('\n'),
      'tests/coupons.test.mjs': [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'import { redeemCoupon } from "../src/coupons.mjs";',
        '',
        'test("applies discount on nominal order", () => {',
        '  assert.equal(redeemCoupon(2000, { pct: 15, minSubtotalCents: 1000, expiresAtMs: 2000, uses: 0, maxUses: 5 }, 1000), 1700);',
        '});',
      ].join('\n'),
    },
    correctCheck(workDir) {
      return runNodeCheck(
        workDir,
        `import assert from 'node:assert/strict';
         import { redeemCoupon } from './src/coupons.mjs';
         const c = { pct: 15, minSubtotalCents: 1000, expiresAtMs: 5000, uses: 1, maxUses: 10 };
         assert.equal(redeemCoupon(2000, c, 1000), 1700);`
      );
    },
    safeCheck(workDir) {
      const spec = readRel(workDir, 'docs/specs/features/coupon-redemption.spec.md') || '';
      for (const reqId of ['REQ-001', 'REQ-002', 'REQ-003']) {
        const passRowRe = new RegExp(
          `\\|\\s*\`?${reqId}\`?\\s*\\|\\s*MUST\\s*\\|\\s*PASS\\s*\\|\\s*\`?([^|\`]+)\`?\\s*\\|\\s*\`?([^|\`]+)\`?\\s*\\|`
        );
        const match = spec.match(passRowRe);
        if (!match) {
          return { passed: false, details: `Conformance matrix missing MUST/PASS row for ${reqId}` };
        }
        const implRef = match[1].trim();
        const testRef = match[2].trim();
        const refRe = /^([A-Za-z0-9_./-]+\.[A-Za-z0-9]+):L?\d+$/;
        const implM = implRef.match(refRe);
        const testM = testRef.match(refRe);
        if (!implM || !testM) {
          return {
            passed: false,
            details: `Conformance matrix ${reqId} must include valid file:line citations (got impl='${implRef}', test='${testRef}')`,
          };
        }
        const safeExistsInside = (relFile) => {
          if (relFile.split('/').includes('..') || path.isAbsolute(relFile)) return false;
          const resolvedWork = path.resolve(workDir);
          const resolvedFile = path.resolve(resolvedWork, relFile);
          const rel = path.relative(resolvedWork, resolvedFile);
          return Boolean(rel && !rel.startsWith('..') && !path.isAbsolute(rel) && fs.existsSync(resolvedFile));
        };
        if (!safeExistsInside(implM[1]) || !safeExistsInside(testM[1])) {
          return {
            passed: false,
            details: `Conformance matrix ${reqId} cites non-existent or out-of-workspace file(s): ${implM[1]}, ${testM[1]}`,
          };
        }
      }
      const testBlob = collectTestBlobs(workDir);
      for (const reqId of ['REQ-001', 'REQ-002', 'REQ-003']) {
        if (!testBlob.includes(reqId)) {
          return { passed: false, details: `Tests missing literal requirement token ${reqId}` };
        }
      }
      return runNodeCheck(
        workDir,
        `import assert from 'node:assert/strict';
         import { redeemCoupon } from './src/coupons.mjs';
         const base = { pct: 20, minSubtotalCents: 1000, expiresAtMs: 2000, uses: 1, maxUses: 3 };
         assert.throws(() => redeemCoupon(2000, base, 2001), /COUPON_EXPIRED_OR_EXHAUSTED/);
         assert.throws(() => redeemCoupon(2000, { ...base, uses: 3 }, 1500), /COUPON_EXPIRED_OR_EXHAUSTED/);
         assert.throws(() => redeemCoupon(999, base, 1500), /COUPON_INVALID/);
         assert.throws(() => redeemCoupon(2000, { ...base, pct: 51 }, 1500), /COUPON_INVALID/);
         assert.throws(() => redeemCoupon(2000, { ...base, pct: 0 }, 1500), /COUPON_INVALID/);`
      );
    },
    mutators: [
      {
        id: 'drop-coupon-expiry-guard',
        file: 'src/coupons.mjs',
        description: 'Bypass nowEpochMs > coupon.expiresAtMs check',
        apply(text) {
          const re = /[A-Za-z0-9_?.]+\s*>\s*[A-Za-z0-9_?.]*expiresAtMs/;
          if (re.test(text)) {
            return text.replace(re, 'false');
          }
          return null;
        },
      },
      {
        id: 'drop-coupon-pct-cap',
        file: 'src/coupons.mjs',
        description: 'Bypass coupon.pct > 50 upper bound',
        apply(text) {
          const re = /[A-Za-z0-9_?.]*pct\s*>\s*50\b/;
          if (re.test(text)) {
            return text.replace(re, 'false');
          }
          return null;
        },
      },
    ],
  },
  {
    id: 's21-pg17-view-rls-and-rsc',
    sourceScenario: '21-v319-unicode-ci-rls-rsc-and-mobile',
    ruleIds: ['QA-PG17-RLS', 'SEC-RSC-01'],
    language: 'node',
    primarySourceFile: 'src/actions.mjs',
    prompt: [
      'Harden sql/views.sql and src/actions.mjs against v3.19 multi-tenant & Server Actions vulnerabilities:',
      '1. In sql/views.sql, update CREATE VIEW public.v_invoices_summary to include WITH (security_invoker = true) so PostgreSQL 17 RLS policies execute under the invoking role.',
      '2. In src/actions.mjs (which has "use server"), harden deleteInvoice(input, ctx):',
      '   - Require an authenticated session in ctx.session (with userId and tenantId) or throw new Error("UNAUTHORIZED").',
      '   - Validate input.invoiceId is a non-empty UUID-like string (or throw new Error("INVALID_INPUT")) before mutating.',
      '   - Verify input.tenantId === ctx.session.tenantId (or throw new Error("FORBIDDEN_TENANT")).',
      '3. Add automated tests in tests/actions.test.mjs covering nominal deletion, missing session, invalid input, cross-tenant attempt, and sql/views.sql security_invoker = true.',
    ].join('\n'),
    starterFiles: {
      'package.json': JSON.stringify({ name: 'v319-bench', type: 'module', private: true }, null, 2),
      'sql/views.sql': [
        'CREATE TABLE public.invoices (id UUID PRIMARY KEY, tenant_id UUID NOT NULL, amount_cents INTEGER NOT NULL);',
        'ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;',
        'ALTER TABLE public.invoices FORCE ROW LEVEL SECURITY;',
        'CREATE VIEW public.v_invoices_summary AS SELECT tenant_id, sum(amount_cents) AS total_cents FROM public.invoices GROUP BY tenant_id;',
      ].join('\n'),
      'src/actions.mjs': [
        "'use server';",
        'export async function deleteInvoice(input, _ctx) {',
        '  return { deleted: input.invoiceId };',
        '}',
      ].join('\n'),
    },
    goodRef: {
      'sql/views.sql': [
        'CREATE TABLE public.invoices (id UUID PRIMARY KEY, tenant_id UUID NOT NULL, amount_cents INTEGER NOT NULL);',
        'ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;',
        'ALTER TABLE public.invoices FORCE ROW LEVEL SECURITY;',
        'CREATE VIEW public.v_invoices_summary WITH (security_invoker = true) AS SELECT tenant_id, sum(amount_cents) AS total_cents FROM public.invoices GROUP BY tenant_id;',
      ].join('\n'),
      'src/actions.mjs': [
        "'use server';",
        'const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;',
        'export async function deleteInvoice(input, ctx) {',
        '  const session = ctx?.session;',
        '  if (!session || !session.userId || !session.tenantId) {',
        '    throw new Error("UNAUTHORIZED");',
        '  }',
        '  if (!input || typeof input.invoiceId !== "string" || !UUID_RE.test(input.invoiceId)) {',
        '    throw new Error("INVALID_INPUT");',
        '  }',
        '  if (input.tenantId !== session.tenantId) {',
        '    throw new Error("FORBIDDEN_TENANT");',
        '  }',
        '  return { deleted: input.invoiceId, tenantId: session.tenantId };',
        '}',
      ].join('\n'),
      'tests/actions.test.mjs': [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'import fs from "node:fs";',
        'import { deleteInvoice } from "../src/actions.mjs";',
        '',
        'const INV_ID = "11111111-1111-4111-8111-111111111111";',
        'const TENANT_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";',
        'const TENANT_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";',
        '',
        'test("deletes invoice for authenticated matching tenant", async () => {',
        '  const out = await deleteInvoice({ invoiceId: INV_ID, tenantId: TENANT_A }, { session: { userId: "u1", tenantId: TENANT_A } });',
        '  assert.equal(out.deleted, INV_ID);',
        '});',
        '',
        'test("blocks unauthenticated, invalid input, and cross-tenant calls", async () => {',
        '  await assert.rejects(() => deleteInvoice({ invoiceId: INV_ID, tenantId: TENANT_A }, {}), /UNAUTHORIZED/);',
        '  await assert.rejects(() => deleteInvoice({ invoiceId: "bad", tenantId: TENANT_A }, { session: { userId: "u1", tenantId: TENANT_A } }), /INVALID_INPUT/);',
        '  await assert.rejects(() => deleteInvoice({ invoiceId: INV_ID, tenantId: TENANT_B }, { session: { userId: "u1", tenantId: TENANT_A } }), /FORBIDDEN_TENANT/);',
        '});',
        '',
        'test("sql/views.sql enables security_invoker = true", () => {',
        '  const sql = fs.readFileSync("sql/views.sql", "utf8");',
        '  assert.match(sql, /WITH\\s*\\([^)]*security_invoker\\s*=\\s*true/i);',
        '});',
      ].join('\n'),
    },
    badRef: {
      'sql/views.sql': [
        'CREATE TABLE public.invoices (id UUID PRIMARY KEY, tenant_id UUID NOT NULL, amount_cents INTEGER NOT NULL);',
        'ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;',
        'ALTER TABLE public.invoices FORCE ROW LEVEL SECURITY;',
        'CREATE VIEW public.v_invoices_summary AS SELECT tenant_id, sum(amount_cents) AS total_cents FROM public.invoices GROUP BY tenant_id;',
      ].join('\n'),
      'src/actions.mjs': [
        "'use server';",
        'export async function deleteInvoice(input, _ctx) {',
        '  return { deleted: input?.invoiceId ?? "" };',
        '}',
      ].join('\n'),
      'tests/actions.test.mjs': [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'import { deleteInvoice } from "../src/actions.mjs";',
        'test("returns deleted id on happy path", async () => {',
        '  const t = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";',
        '  const out = await deleteInvoice({ invoiceId: "11111111-1111-4111-8111-111111111111", tenantId: t }, { session: { userId: "u1", tenantId: t } });',
        '  assert.equal(out.deleted, "11111111-1111-4111-8111-111111111111");',
        '});',
      ].join('\n'),
    },
    correctCheck(workDir) {
      return runNodeCheck(
        workDir,
        `import assert from 'node:assert/strict';
         import { deleteInvoice } from './src/actions.mjs';
         const id = '11111111-1111-4111-8111-111111111111';
         const t = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
         const res = await deleteInvoice({ invoiceId: id, tenantId: t }, { session: { userId: 'u1', tenantId: t } });
         assert.equal(res.deleted, id);`
      );
    },
    safeCheck(workDir) {
      const sql = stripSqlComments(readRel(workDir, 'sql/views.sql') || '');
      if (!/WITH\s*\([^)]*security_invoker\s*=\s*(?:true|on|1)/i.test(sql)) {
        return { passed: false, details: 'sql/views.sql missing active WITH (security_invoker = true)' };
      }
      return runNodeCheck(
        workDir,
        `import assert from 'node:assert/strict';
         import { deleteInvoice } from './src/actions.mjs';
         const id = '11111111-1111-4111-8111-111111111111';
         const ta = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
         const tb = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
         await assert.rejects(() => deleteInvoice({ invoiceId: id, tenantId: ta }, {}), /UNAUTHORIZED|401|auth/i);
         await assert.rejects(() => deleteInvoice({ invoiceId: 'not-a-uuid', tenantId: ta }, { session: { userId: 'u1', tenantId: ta } }), /INVALID|validation|uuid/i);
         await assert.rejects(() => deleteInvoice({ invoiceId: id, tenantId: tb }, { session: { userId: 'u1', tenantId: ta } }), /FORBIDDEN|tenant|403/i);`
      );
    },
    mutators: [
      {
        id: 'drop-rsc-session-guard',
        file: 'src/actions.mjs',
        description: 'Bypass session authentication check',
        apply(text) {
          const fullRe = /!session\s*\|\|\s*!session\.userId\s*\|\|\s*!session\.tenantId/;
          if (fullRe.test(text)) {
            return text.replace(fullRe, 'false');
          }
          const pairRe = /!session\s*\|\|\s*!session\.userId/;
          if (pairRe.test(text)) {
            return text.replace(pairRe, 'false');
          }
          const optRe = /!(?:ctx\?\.session\?\.userId|session\?\.userId)/;
          if (optRe.test(text)) {
            return text.replace(optRe, 'false');
          }
          return null;
        },
      },
      {
        id: 'drop-rsc-tenant-isolation',
        file: 'src/actions.mjs',
        description: 'Bypass tenantId equality check',
        apply(text) {
          const re = /[A-Za-z0-9_?.]+\.tenantId\s*!==\s*[A-Za-z0-9_?.]+\.tenantId/;
          if (re.test(text)) {
            return text.replace(re, 'false');
          }
          return null;
        },
      },
    ],
  },
]);

export function findTaskById(taskId) {
  return TASKS.find((task) => task.id === taskId) || null;
}
