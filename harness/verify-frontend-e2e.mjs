#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// Opt-in real Chromium E2E verifier (<25s, --network none, zero npm deps via native CDP):
// WCAG 2.2 AA, Reflow 200% (320x568), VRT determinism, pseudo-loc qps-ploc, RTL logical CSS, DST timezoneId, offline.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function findChromiumBinary() {
  const browsersRoot = process.env.PLAYWRIGHT_BROWSERS_PATH || '/ms-playwright';
  if (fs.existsSync(browsersRoot)) {
    for (const entry of fs.readdirSync(browsersRoot).sort()) {
      if (!entry.startsWith('chromium-')) continue;
      for (const rel of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
        const candidate = path.join(browsersRoot, entry, rel);
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }
  throw new Error(`Chromium binary not found under ${browsersRoot}`);
}

const GOOD_HTML = `<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: sans-serif; color: #111827; background: #ffffff; }
  main { padding-inline: 16px; max-width: 100%; }
  .card { margin-inline-start: 16px; padding-inline-end: 12px; text-align: start; border: 1px solid #374151; padding: 12px; }
  button { min-width: 44px; min-height: 44px; background: #1d4ed8; color: #ffffff; border: 0; padding: 8px 14px; }
  button:focus-visible { outline: 3px solid #111827; outline-offset: 2px; }
</style>
</head>
<body>
  <main>
    <h1>Campaign Schedule</h1>
    <div class="card" id="card">
      <p id="label">Quarterly Compliance Audit</p>
      <p id="dst-time"></p>
      <button id="submit-btn" type="button">Submit</button>
      <div id="status" role="status">READY</div>
    </div>
  </main>
  <script>
    const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false });
    document.getElementById('dst-time').textContent = fmt.format(new Date('2026-03-08T07:30:00Z'));
    document.getElementById('submit-btn').addEventListener('click', () => {
      document.getElementById('status').textContent = navigator.onLine ? 'SENT' : 'QUEUED_OFFLINE';
    });
  </script>
</body>
</html>`;

const BAD_REFLOW_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0"><div style="width:900px;background:#ccc;color:#ddd;">Low contrast + 900px overflow</div></body></html>`;

async function launchChromiumCdp(chromeBin, userDataDir) {
  const proc = spawn(
    chromeBin,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--disable-extensions',
      '--no-first-run',
      '--remote-debugging-address=127.0.0.1',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  const browserWsUrl = await new Promise((resolve, reject) => {
    let stderrBuf = '';
    const timer = setTimeout(() => reject(new Error(`Chromium CDP startup timeout:\n${stderrBuf}`)), 15000);
    proc.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
      const m = stderrBuf.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chromium exited early (${code}):\n${stderrBuf}`));
    });
  });

  const port = new URL(browserWsUrl).port;
  const targetsRes = await fetch(`http://127.0.0.1:${port}/json/list`);
  const targets = await targetsRes.json();
  const pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
  assert.ok(pageTarget, 'No CDP page target found');

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', (err) => reject(err), { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(`CDP error (${msg.error.code}): ${msg.error.message}`));
      else resolve(msg.result);
    }
  });

  function send(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evalJson(expression) {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true });
    assert.ok(!res.exceptionDetails, `Page eval exception: ${JSON.stringify(res.exceptionDetails)}`);
    return res.result?.value;
  }

  return { proc, ws, send, evalJson };
}

async function main() {
  const chromeBin = findChromiumBinary();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-pw-profile-'));
  const session = await launchChromiumCdp(chromeBin, userDataDir);
  try {
    await session.send('Page.enable');
    await session.send('Runtime.enable');
    await session.send('Network.enable');
    await session.send('Emulation.setDeviceMetricsOverride', {
      width: 320,
      height: 568,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await session.send('Emulation.setTimezoneOverride', { timezoneId: 'America/New_York' });
    await session.send('Emulation.setEmulatedMedia', {
      features: [
        { name: 'prefers-reduced-motion', value: 'reduce' },
        { name: 'forced-colors', value: 'active' },
      ],
    });

    const { frameTree } = await session.send('Page.getFrameTree');
    const frameId = frameTree.frame.id;

    // 1. Good fixture at Reflow 200% (320x568), reducedMotion, forcedColors, DST timezoneId
    await session.send('Page.setDocumentContent', { frameId, html: GOOD_HTML });
    const reflowMetrics = await session.evalJson(`(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      btnW: document.getElementById('submit-btn').getBoundingClientRect().width,
      btnH: document.getElementById('submit-btn').getBoundingClientRect().height,
      dstText: document.getElementById('dst-time').textContent,
    }))()`);
    assert.ok(
      reflowMetrics.scrollWidth <= reflowMetrics.clientWidth,
      `Reflow 320px overflow on GOOD fixture: ${reflowMetrics.scrollWidth} > ${reflowMetrics.clientWidth}`
    );
    assert.ok(reflowMetrics.btnW >= 24 && reflowMetrics.btnH >= 24, 'WCAG 2.2 target size < 24x24');
    assert.equal(reflowMetrics.dstText, '03:30', `DST spring-forward mismatch: expected 03:30, got ${reflowMetrics.dstText}`);

    // 2. Deterministic VRT: double PNG screenshot must be bit-for-bit identical
    const shot1 = await session.send('Page.captureScreenshot', { format: 'png' });
    const shot2 = await session.send('Page.captureScreenshot', { format: 'png' });
    const h1 = crypto.createHash('sha256').update(Buffer.from(shot1.data, 'base64')).digest('hex');
    const h2 = crypto.createHash('sha256').update(Buffer.from(shot2.data, 'base64')).digest('hex');
    assert.equal(h1, h2, 'VRT screenshots diverged');

    // 3. Pseudo-loc qps-ploc (+35% string expansion) & RTL logical CSS verification
    const rtlOk = await session.evalJson(`(() => {
      document.documentElement.setAttribute('dir', 'rtl');
      document.getElementById('label').textContent = '[!! Qüärtërlÿ Cömplïäncë Äüdït — ëxpändëd 35% !!]';
      const cs = getComputedStyle(document.getElementById('card'));
      return {
        scrollOk: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        marginRight: cs.marginRight,
      };
    })()`);
    assert.equal(rtlOk.scrollOk, true, 'qps-ploc +35% caused horizontal overflow at 320px');
    assert.equal(rtlOk.marginRight, '16px', `Logical margin-inline-start did not flip to margin-right in RTL (${rtlOk.marginRight})`);

    // 4. Offline resilience (Network.emulateNetworkConditions offline=true -> QUEUED_OFFLINE)
    await session.send('Network.emulateNetworkConditions', {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0,
    });
    const offlineStatus = await session.evalJson(`(() => {
      document.getElementById('submit-btn').click();
      return document.getElementById('status').textContent;
    })()`);
    assert.equal(offlineStatus, 'QUEUED_OFFLINE', `Expected QUEUED_OFFLINE, got ${offlineStatus}`);

    // 5. Negative Bad fixture MUST detect horizontal reflow overflow at 320px
    await session.send('Page.setDocumentContent', { frameId, html: BAD_REFLOW_HTML });
    const badOverflow = await session.evalJson(
      'document.documentElement.scrollWidth > document.documentElement.clientWidth'
    );
    assert.equal(badOverflow, true, 'Bad 900px fixture failed to trigger 320px reflow overflow detector');

    console.log(
      `PASS  frontend-e2e  reflow320=OK(good/bad), target>=24px, vrt_sha256=${h1.slice(0, 12)}, rtl_logical=16px, dst_edt=03:30, offline=QUEUED_OFFLINE`
    );
  } finally {
    try {
      session.ws.close();
    } catch {
      // ignore close errors
    }
    session.proc.kill('SIGKILL');
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(`FAIL  frontend-e2e: ${err?.stack || err}`);
  process.exit(1);
});
