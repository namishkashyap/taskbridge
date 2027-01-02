// End-to-end test: a real hub plus two browsers (a PC and a phone) that sync through it.
//
//   npm install          (once - installs Playwright)
//   npx playwright install chromium   (once, if Chromium is not already installed)
//   npm run test:e2e
//
// The hub runs from this checkout with a throw-away data folder and free ports, so it never
// touches your real tasks. The "phone" opens the app at 127.0.0.2 (a loopback address that the
// hub does NOT treat as "this PC"), so it has to pair with the code like a real phone does.
// Needs Linux or Windows (macOS does not answer on 127.0.0.2 unless you add that alias).

const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const assert = require('assert');

let chromium;
let devices;
try {
  ({ chromium, devices } = require('playwright'));
} catch (e) {
  console.error('Playwright is not installed. Run "npm install" first (see docs/development.md).');
  process.exit(2);
}

const ROOT = path.resolve(__dirname, '..', '..');
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

async function waitForHub(url, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.status === 200 || r.status === 401) return;
    } catch (e) { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('hub did not start at ' + url);
}

const step = (msg) => console.log('  ok  ' + msg);
const pill = (page) => page.textContent('#sync-pill .pill-text');
const titles = (page) => page.$$eval('#list [data-id] .title', (els) => els.map((e) => e.textContent));

async function addTask(page, text) {
  await page.fill('#new-task', text);
  await page.press('#new-task', 'Enter');
}

async function syncNow(page) {
  // The app syncs on its own (after each change, every 30 s, on focus); this just makes the test fast.
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
}

async function settled(page) {
  // Wait until this device has nothing left to send and its last sync succeeded.
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('tb.dirty') || '[]').length === 0 &&
    /^Synced/.test(document.querySelector('#sync-pill .pill-text').textContent), null, { timeout: 15000 });
}

async function main() {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'taskbridge-e2e-'));
  const httpPort = await freePort();
  const httpsPort = await freePort();
  fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({
    httpPort, httpsPort, openOnSignIn: 'never', digestEnabled: false, remindTimedTasks: false,
  }));

  const hub = spawn(PY, [path.join(ROOT, 'hub', 'server.py'), '--no-open'], {
    env: Object.assign({}, process.env, { TASKBRIDGE_DATA: data, DISPLAY: '' }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let hubLog = '';
  hub.stdout.on('data', (d) => { hubLog += d; });
  hub.stderr.on('data', (d) => { hubLog += d; });

  const errors = [];
  const watch = (page, name) => {
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  };

  let browser;
  try {
    await waitForHub(`http://127.0.0.1:${httpPort}/api/ping`, 30000);
    const key = JSON.parse(fs.readFileSync(path.join(data, 'config.json'), 'utf8')).syncKey;
    assert.ok(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(key), 'hub created a pairing code: ' + key);
    step('hub started on a free port with a fresh data folder');

    browser = await chromium.launch({ args: ['--no-proxy-server'] });
    const pcUrl = `http://localhost:${httpPort}/`;
    const phoneUrl = `http://127.0.0.2:${httpPort}/`;

    // ---- PC: pairs by itself because it is the same computer as the hub
    const pcCtx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const pc = await pcCtx.newPage(); watch(pc, 'PC');
    await pc.goto(pcUrl);
    await pc.waitForFunction(() => /Synced/.test(document.querySelector('#sync-pill .pill-text').textContent),
      null, { timeout: 10000 });
    step('PC paired automatically: "' + (await pill(pc)) + '"');

    await addTask(pc, 'Call bank tomorrow at 11am');
    await addTask(pc, 'Write report starting now');
    await pc.waitForSelector('#list [data-id]:has-text("Write report")');
    await settled(pc);
    const meta = await pc.textContent('#list [data-id]:has-text("Call bank") .meta');
    assert.ok(/11/.test(meta), 'natural-language time was understood: ' + meta);
    step('PC added two tasks (parsed: "' + meta.trim() + '")');

    // ---- Phone: wrong code first - must not see anything
    const badCtx = await browser.newContext(devices['Pixel 7']);
    const bad = await badCtx.newPage(); watch(bad, 'bad phone');
    await bad.goto(phoneUrl + '#pair=AAAA-BBBB-CCCC');
    await bad.waitForFunction(() => /Pair again/.test(document.querySelector('#sync-pill .pill-text').textContent),
      null, { timeout: 10000 });
    assert.deepStrictEqual(await titles(bad), [], 'a wrong pairing code gets no tasks');
    step('wrong pairing code is refused and sees no tasks');
    await badCtx.close();

    // ---- Phone: the right code (what the QR code on the PC contains)
    const phoneCtx = await browser.newContext(devices['Pixel 7']);
    const phone = await phoneCtx.newPage(); watch(phone, 'phone');
    await phone.goto(phoneUrl + '#pair=' + key);
    await settled(phone);
    await phone.waitForSelector('#list [data-id]:has-text("Call bank")', { timeout: 10000 });
    assert.ok((await titles(phone)).includes('Write report'));
    step('phone paired with the code and received the PC\'s tasks');

    // Phone -> PC
    await addTask(phone, 'Buy groceries');
    await settled(phone);
    await syncNow(pc);
    await pc.waitForSelector('#list [data-id]:has-text("Buy groceries")', { timeout: 10000 });
    step('task added on the phone shows up on the PC');

    // Done on the PC -> phone
    await pc.click('#list [data-id]:has-text("Buy groceries") .check');
    await settled(pc);
    await syncNow(phone);
    await phone.waitForFunction(() => {
      const el = [...document.querySelectorAll('#list [data-id]')].find((t) => /Buy groceries/.test(t.textContent));
      return el && el.classList.contains('s-done');
    }, null, { timeout: 10000 });
    step('ticking a task done on the PC ticks it on the phone');

    // Offline on the phone: keeps working, then catches up
    await phoneCtx.setOffline(true);
    await addTask(phone, 'Pay rent on Monday');
    await syncNow(phone);
    await phone.waitForFunction(() => /Offline/.test(document.querySelector('#sync-pill .pill-text').textContent),
      null, { timeout: 10000 });
    step('phone keeps working offline: "' + (await pill(phone)) + '"');
    await phoneCtx.setOffline(false);
    await syncNow(phone);
    await settled(phone);
    await syncNow(pc);
    await pc.waitForSelector('#list [data-id]:has-text("Pay rent")', { timeout: 10000 });
    step('offline change reached the PC once the phone was back on Wi-Fi');

    // Hub's copy matches
    const r = await fetch(`http://127.0.0.1:${httpPort}/api/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-TaskBridge-Key': key },
      body: JSON.stringify({ deviceId: 'e2e-check', since: 0, changes: [] }),
    });
    const hubTasks = (await r.json()).tasks.filter((t) => !t.deleted).map((t) => t.title).sort();
    assert.deepStrictEqual(hubTasks, ['Buy groceries', 'Call bank', 'Pay rent', 'Write report']);
    step('hub holds exactly the 4 tasks both devices show');

    assert.deepStrictEqual(errors, [], 'no JavaScript errors');
    console.log('\nEnd-to-end test passed.');
  } catch (e) {
    console.error('\nEnd-to-end test FAILED:', e && e.stack ? e.stack : e);
    console.error('\n--- hub output ---\n' + hubLog);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    hub.kill();
    await new Promise((r) => setTimeout(r, 300));
    fs.rmSync(data, { recursive: true, force: true });
  }
}

main();
