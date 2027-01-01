// End-to-end test of the Android app's page: the bundled app running "inside the app", against a real hub.
//
//   npm run test:e2e:android
//
// No phone or emulator is needed. Chromium loads the page from https://appassets.androidplatform.net/ with
// the same Content-Security-Policy the app sends (read from android/src/.../Assets.java), and
// window.TaskBridgeAndroid is a stand-in for the Java bridge that does what the app does: it downloads the
// PC's certificate authority over http, checks its fingerprint, then talks to the hub over https trusting
// only that certificate. The page itself must not make a single network request.

const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const https = require('https');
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
const WEB = path.join(ROOT, 'web');
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const APP_ORIGIN = 'https://appassets.androidplatform.net';
const ASSETS_JAVA = path.join(ROOT, 'android', 'src', 'app', 'taskbridge', 'android', 'Assets.java');
const NOT_BUNDLED = new Set(['sw.js', 'phone.html', 'phone.js']); // build_android.py leaves these out

const step = (msg) => console.log('  ok  ' + msg);
const pill = (page) => page.textContent('#sync-pill .pill-text');
const titles = (page) => page.$$eval('#list .task .title', (els) => els.map((e) => e.textContent));

function appCsp() {
  // The CSP string in Assets.java, joined from its "..." + "..." pieces.
  const src = fs.readFileSync(ASSETS_JAVA, 'utf8');
  const m = src.match(/String CSP = ([\s\S]*?);\n/);
  return [...m[1].matchAll(/"([^"]*)"/g)].map((x) => x[1]).join('');
}

function twoFreePorts() {
  // The app's typed-address pairing assumes the http port is the https port minus one (8765 / 8766).
  const tryPort = (p) => new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => resolve(false));
    s.listen(p, '127.0.0.1', () => s.close(() => resolve(true)));
  });
  return (async () => {
    for (let i = 0; i < 50; i++) {
      const p = 20000 + Math.floor(Math.random() * 40000);
      if (await tryPort(p) && await tryPort(p + 1)) return [p, p + 1];
    }
    throw new Error('no free port pair');
  })();
}

async function waitForHub(url, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.status === 200) return;
    } catch (e) { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('hub did not start at ' + url);
}

// ---------------------------------------------------------------- what the Java side does (Net.java)

function isHomeNetworkHost(h) {
  h = (h || '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.local')) return true;
  const p = h.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  return p[0] === 10 || p[0] === 127 || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 168) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127);
}

function makeNative() {
  const state = { pem: null, calls: [], snapshots: [], briefs: [], spoken: [], shared: [] };

  function request(method, url, headers, body, timeoutMs, pem) {
    return new Promise((resolve) => {
      const u = new URL(url);
      if (!isHomeNetworkHost(u.hostname)) { resolve({ error: 'blocked', message: 'not a home-network address' }); return; }
      const ca = pem || state.pem;
      if (!ca) { resolve({ error: 'untrusted', message: 'not paired' }); return; }
      // Like HttpURLConnection.setFixedLengthStreamingMode in Net.java: a Content-Length, never chunked.
      if (body) headers = Object.assign({}, headers, { 'Content-Length': Buffer.byteLength(body) });
      const req = https.request({
        hostname: u.hostname, port: u.port, path: u.pathname + u.search, method, headers, ca, agent: false,
        timeout: Math.max(1000, Math.min(timeoutMs || 6000, 30000)),
      }, (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (d) => { text += d; });
        res.on('end', () => resolve({ status: res.statusCode, body: text }));
      });
      req.on('timeout', () => { req.destroy(); resolve({ error: 'timeout', message: 'Your PC did not answer in time.' }); });
      req.on('error', (e) => resolve({ error: /certificate|self.signed|CERT/i.test(e.message) ? 'untrusted' : 'network', message: e.message }));
      if (body) req.write(body);
      req.end();
    });
  }

  async function pair(host, httpsPort, httpPort, key, fp, name) {
    if (!isHomeNetworkHost(host)) return { ok: false, error: 'blocked', message: 'not a home-network address' };
    let pem;
    try {
      const r = await fetch(`http://${host}:${httpPort}/ca.crt`);
      pem = await r.text();
      const der = new crypto.X509Certificate(pem).raw;
      const got = crypto.createHash('sha256').update(der).digest('hex');
      if (fp && fp.toLowerCase() !== got) return { ok: false, error: 'mismatch', message: "certificate didn't match the QR code" };
    } catch (e) {
      return { ok: false, error: 'network', message: "Can't reach your PC at " + host };
    }
    const server = `https://${host}:${httpsPort}`;
    const r = await request('GET', server + '/api/ping', { 'X-TaskBridge-Key': key }, null, 8000, pem);
    if (r.error) return Object.assign({ ok: false }, r);
    const ping = JSON.parse(r.body);
    if (!ping.paired) return { ok: false, error: 'badkey', message: "Your PC didn't accept that pairing code." };
    state.pem = pem;
    return { ok: true, server, key, name: name || ping.name };
  }

  // What Nearby.java and PairSession.java do (tested for real by tests/nearby_live.py), for one known PC.
  const sha = (t) => crypto.createHash('sha256').update(t).digest();
  async function nearby(on) {
    state.looking = on;
    state.want = false;
    if (!on || !state.pc || state.busy) return;
    state.busy = true;
    const { httpsPort, httpPort } = state.pc;
    const pem = await (await fetch(`http://127.0.0.1:${httpPort}/ca.crt`)).text();
    const fp = sha(new crypto.X509Certificate(pem).raw).toString('hex');
    const post = async (what, body) => JSON.parse((await request('POST', `https://127.0.0.1:${httpsPort}/api/pair/${what}`,
      { 'Content-Type': 'application/json' }, JSON.stringify(body), 5000, pem)).body);
    const device = state.device;
    const nonce = crypto.randomBytes(16).toString('hex');
    const r = await post('request', { device, name: 'Pixel 8', commit: sha(`tb-commit|${nonce}|${fp}|${device}`).toString('hex') });
    await post('reveal', { id: r.id, secret: r.secret, nonce });
    const number = String(sha(`tb-number|${fp}|${nonce}|${r.nonce}|${device}`).readBigUInt64BE() % 10000n).padStart(4, '0');
    while (state.looking) {
      const a = await post('poll', { id: r.id, secret: r.secret, want: state.want });
      if (a.state === 'connected') {
        state.pem = pem;
        state.looking = false;
        state.emit('paired', { ok: true, server: `https://127.0.0.1:${httpsPort}`, key: a.key, name: 'MY-PC' });
        break;
      }
      state.emit('nearby', { pcs: [{ id: fp.slice(0, 16), name: 'MY-PC', state: a.state, number, want: state.want }] });
      await new Promise((ok) => setTimeout(ok, 300));
    }
    state.busy = false;
  }

  function pairTyped(input, key) {
    let s = input.trim().replace(/^[a-zA-Z]+:\/\//, '').split('/')[0];
    let httpsPort = 8766;
    const i = s.lastIndexOf(':');
    if (i > 0) { httpsPort = Number(s.slice(i + 1)) || 8766; s = s.slice(0, i); }
    return pair(s, httpsPort, httpsPort - 1, key, null, null);
  }

  function pairFromLink(link) {
    const u = new URL(link);
    const q = u.searchParams;
    if (u.protocol !== 'taskbridge:' || !/^[0-9a-f]{64}$/i.test(q.get('fp') || '')) return { ok: false, message: 'bad link' };
    return pair(q.get('host'), Number(q.get('port')), Number(q.get('http')), q.get('key'), q.get('fp'), q.get('name'));
  }

  // Calls from the page (exposed to it as window.__mock(method, args)).
  async function handle(method, args) {
    state.calls.push(method);
    switch (method) {
      case 'http': return request(args[0], args[1], JSON.parse(args[2] || '{}'), args[3], args[4]);
      case 'pair': return pairTyped(args[0], args[1]);
      case 'nearby': nearby(args[0]).catch((e) => { state.error = e; }); return null;
      case 'nearbyConnect': state.want = true; return null;
      case 'refind': return state.refind || { found: false, others: 0 };
      case 'setDevice': state.device = args[0]; state.deviceName = args[1]; return null;
      case 'voice': return { text: 'Call mom tomorrow at 5pm' };
      case 'saveSnapshot': state.snapshots.push({ tasks: JSON.parse(args[0]), server: args[1], key: args[2] }); return null;
      case 'setBrief': state.briefs.push({ enabled: args[0], time: args[1] }); return null;
      case 'setLocalBrief': state.briefs.push({ local: args[0] }); return null;
      case 'speak': state.spoken.push(args[0]); return null;
      case 'share': state.shared.push(args[0]); return null;
      default: throw new Error('unknown bridge method ' + method);
    }
  }
  return { state, handle, pairFromLink };
}

// Runs in the page before app.js: the same methods the Java Bridge class has.
function bridgeScript(hello) {
  return `(() => {
    const call = (m, a) => window.__mock(m, a);
    const answer = (id) => (r) => window.__tbNative.done(id, r);
    window.TaskBridgeAndroid = {
      hello: () => ${JSON.stringify(JSON.stringify(hello))},
      http: (id, method, url, headers, body, ms) => { call('http', [method, url, headers, body, ms]).then(answer(id)); },
      pair: (id, host, key) => { call('pair', [host, key]).then(answer(id)); },
      nearby: (on) => { call('nearby', [on]); },
      nearbyConnect: (hub) => { call('nearbyConnect', [hub]); },
      refind: (id) => { call('refind', []).then(answer(id)); },
      forget: () => { call('forget', []); },
      setDevice: (id, name, alone) => { call('setDevice', [id, name, alone]); },
      voice: (id, lang) => { call('voice', [lang]).then(answer(id)); },
      speak: (text, lang) => { call('speak', [text, lang]); },
      saveSnapshot: (json, server, key) => { call('saveSnapshot', [json, server, key]); },
      setBrief: (on, time) => { call('setBrief', [on, time]); },
      setLocalBrief: (on) => { call('setLocalBrief', [on]); },
      share: (name, text) => { call('share', [name, text]); },
    };
  })();`;
}

async function openApp(browser, native, hello, problems, label) {
  const ctx = await browser.newContext(devices['Pixel 7']);
  const csp = appCsp();
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== APP_ORIGIN) {
      problems.push(`${label}: the page tried to load ${u.href}`);
      return route.abort();
    }
    const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.join(WEB, rel);
    if (rel.includes('..') || NOT_BUNDLED.has(rel) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
    const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
      '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/json' }[path.extname(rel)];
    const headers = { 'Content-Type': type || 'application/octet-stream', 'Cache-Control': 'no-cache' };
    if (type === 'text/html') headers['Content-Security-Policy'] = csp;
    return route.fulfill({ status: 200, headers, body: fs.readFileSync(file) });
  });
  await ctx.exposeFunction('__mock', (m, a) => native.handle(m, a));
  await ctx.addInitScript(bridgeScript(hello));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`${label}: ${e.message}`));
  page.on('console', (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) problems.push(`${label}: ${m.text()}`); });
  native.state.emit = (name, data) => page.evaluate(([n, d]) => window.__tbNative.event(n, d), [name, data]).catch(() => {});
  await page.goto(APP_ORIGIN + '/index.html');
  return { ctx, page };
}

async function settled(page) {
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('tb.dirty') || '[]').length === 0 &&
    /^Synced/.test(document.querySelector('#sync-pill .pill-text').textContent), null, { timeout: 15000 });
}

async function hubTitles(httpPort, key) {
  const r = await fetch(`http://127.0.0.1:${httpPort}/api/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-TaskBridge-Key': key },
    body: JSON.stringify({ deviceId: 'e2e-check', since: 0, changes: [] }),
  });
  return (await r.json()).tasks.filter((t) => !t.deleted).map((t) => t.title).sort();
}

async function main() {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'taskbridge-android-e2e-'));
  const [httpPort, httpsPort] = await twoFreePorts();
  fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({
    httpPort, httpsPort, openOnSignIn: 'never', digestEnabled: true, digestTime: '09:15', remindTimedTasks: false,
  }));
  const hub = spawn(PY, [path.join(ROOT, 'hub', 'server.py'), '--no-open'], {
    env: Object.assign({}, process.env, { TASKBRIDGE_DATA: data, DISPLAY: '' }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let hubLog = '';
  hub.stdout.on('data', (d) => { hubLog += d; });
  hub.stderr.on('data', (d) => { hubLog += d; });

  const problems = [];
  let browser;
  try {
    await waitForHub(`http://127.0.0.1:${httpPort}/api/ping`, 30000);
    const key = JSON.parse(fs.readFileSync(path.join(data, 'config.json'), 'utf8')).syncKey;
    let pairInfo;
    for (let i = 0; i < 100; i++) { // https starts once the certificate is ready
      pairInfo = await (await fetch(`http://localhost:${httpPort}/api/pairinfo`)).json();
      if (pairInfo.https) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    assert.ok(pairInfo.https && /^[0-9a-f]{64}$/.test(pairInfo.caFingerprint), 'https is on: ' + JSON.stringify(pairInfo));
    // The setup page shows one link per network address of the PC; the test talks to it on 127.0.0.1.
    const androidUrl = pairInfo.addresses.length ? pairInfo.addresses[0].androidUrl
      : 'taskbridge://pair?' + new URLSearchParams({ host: '127.0.0.1', port: httpsPort, http: httpPort, key, fp: pairInfo.caFingerprint, name: pairInfo.name });
    assert.ok(/^taskbridge:\/\/pair\?/.test(androidUrl), 'PC offers an app pairing link: ' + androidUrl);
    step('hub started (pairing link for the app: ' + androidUrl.replace(/key=[^&]+/, 'key=…') + ')');

    browser = await chromium.launch({ args: ['--no-proxy-server'] });

    // ---- 1. First start: not paired, works on its own
    const native = makeNative();
    const { ctx, page } = await openApp(browser, native, { app: 'android', version: '1.2.0', deviceName: 'Pixel 8', localBrief: true }, problems, 'app');
    await page.waitForFunction(() => document.documentElement.classList.contains('in-app') ||
      document.body.classList.contains('in-app'), null, { timeout: 10000 });
    await page.waitForSelector('#pair-card:not([hidden])');
    assert.ok(/Looking for your PC/.test(await page.textContent('#pair-auto-msg')) && native.state.looking, 'the app looks for the PC by itself');
    assert.ok(!(await page.isVisible('#pair-host')), 'nothing to type in unless you want to');
    await page.click('#pair-manual summary');
    assert.ok(await page.isVisible('#pair-host'), 'the app asks for the PC address as well as the code');
    await page.fill('#new-task', 'Water the plants today');
    await page.press('#new-task', 'Enter');
    await page.waitForSelector('.task:has-text("Water the plants")');
    step('app opens on its own, unpaired, and tasks can be added offline');

    // ---- 2. Wrong code, then the right one, typed in
    await page.fill('#pair-host', `127.0.0.1:${httpsPort}`);
    await page.fill('#pair-input', 'AAAA-BBBB-CCCC');
    await page.click('#pair-form button[type=submit]');
    await page.waitForFunction(() => /didn.t accept/i.test(document.body.textContent), null, { timeout: 10000 });
    assert.strictEqual(native.state.pem, null, 'nothing is trusted after a wrong code');
    step('a wrong pairing code is refused');
    await page.fill('#pair-input', key);
    await page.click('#pair-form button[type=submit]');
    await settled(page);
    assert.deepStrictEqual(await hubTitles(httpPort, key), ['Water the plants'], 'offline task reached the PC');
    step('paired by typing the address + code; the offline task synced to the PC: "' + (await pill(page)) + '"');

    // ---- 3. Voice
    await page.click('#mic');
    await page.waitForSelector('.task:has-text("Call mom")');
    await settled(page);
    const meta = await page.textContent('.task:has-text("Call mom") .meta');
    assert.ok(/5/.test(meta), 'voice task got its time: ' + meta);
    step('voice input (the phone\'s speech recognizer) added "Call mom" (' + meta.trim() + ')');

    // ---- 4. What the app keeps for the widget and the morning notification
    await page.waitForTimeout(900); // snapshot is debounced
    const snap = native.state.snapshots[native.state.snapshots.length - 1];
    assert.deepStrictEqual(snap.tasks.map((t) => t.title).sort(), ['Call mom', 'Water the plants']);
    assert.strictEqual(snap.server, `https://127.0.0.1:${httpsPort}`);
    assert.ok(native.state.briefs.some((b) => b.enabled === true && b.time === '09:15'), 'brief time from the PC: ' +
      JSON.stringify(native.state.briefs));
    step('widget/notification snapshot saved; morning brief set to the PC\'s time (09:15)');

    // ---- 5. Read my day, back button, settings
    await page.click('#read-day');
    await page.waitForFunction(() => true);
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(native.state.spoken.length === 1 && /Good (morning|afternoon|evening)/.test(native.state.spoken[0]), 'spoken: ' + native.state.spoken);
    await page.click('#settings-btn');
    await page.waitForSelector('#settings-dialog[open]');
    await page.click('[data-open="brief"]');
    assert.ok(await page.isVisible('#n-brief-row'), 'phone notification toggle shown in the app');
    await page.uncheck('#n-brief');
    assert.ok(native.state.briefs.some((b) => b.local === false));
    // Changing the brief time in the app re-schedules the phone's notification at once.
    await page.waitForSelector('#c-digestTime:not([disabled])');
    await page.$eval('#c-digestTime', (el) => { el.value = '07:30'; el.dispatchEvent(new Event('change')); });
    await page.waitForFunction(() => /Saved on your PC/.test(document.querySelector('#c-saved').textContent), null, { timeout: 10000 });
    assert.ok(native.state.briefs.some((b) => b.time === '07:30'), 'new brief time reached the app: ' + JSON.stringify(native.state.briefs));
    assert.strictEqual(await page.evaluate(() => window.__tbNative.back()), true, 'back goes to the list of settings');
    assert.strictEqual(await page.evaluate(() => window.__tbNative.back()), true, 'back closes the open dialog');
    assert.ok(!(await page.isVisible('#settings-dialog[open]')));
    assert.strictEqual(await page.evaluate(() => window.__tbNative.back()), false, 'back with nothing open leaves the app');
    step('read-aloud, notification toggle, brief time change (applied to the phone at once) and the back button work');

    // ---- 6. Changes from the PC arrive when the app comes back to the front
    const pcCtx = await browser.newContext();
    const pc = await pcCtx.newPage();
    pc.on('pageerror', (e) => problems.push('PC: ' + e.message));
    await pc.goto(`http://localhost:${httpPort}/`);
    await pc.waitForSelector('.task:has-text("Call mom")', { timeout: 10000 });
    await pc.fill('#new-task', 'Book dentist on Friday');
    await pc.press('#new-task', 'Enter');
    await settled(pc);
    const cfg = await fetch(`http://127.0.0.1:${httpPort}/api/config`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TaskBridge-Key': key },
      body: JSON.stringify({ digestTime: '08:05' }),
    });
    assert.strictEqual(cfg.status, 200, 'brief time changed on the PC');
    await page.evaluate(() => window.__tbNative.event('resume', {}));
    await page.waitForSelector('.task:has-text("Book dentist")', { timeout: 10000 });
    for (let i = 0; i < 50 && !native.state.briefs.some((b) => b.time === '08:05'); i++) await new Promise((r) => setTimeout(r, 100));
    assert.ok(native.state.briefs.some((b) => b.time === '08:05'), 'brief time from the PC applied on resume: ' + JSON.stringify(native.state.briefs));
    step('task added and brief time changed on the PC both reach the app on resume');

    // A task due today that is in progress counts as "in progress" only: the tiles match the lists
    // (and the PC's brief and the phone notification).
    await pc.fill('#new-task', 'Write report today');
    await pc.press('#new-task', 'Enter');
    await pc.waitForSelector('.task:has-text("Write report")');
    await pc.click('.task:has-text("Write report") [data-act="start"]');
    await settled(pc);
    await page.evaluate(() => window.__tbNative.event('resume', {}));
    await page.waitForSelector('.g-doing .task:has-text("Write report")', { timeout: 10000 });
    const tiles = await page.evaluate(() => {
      const n = (sel) => Number((document.querySelector(sel + ' b') || {}).textContent);
      const listed = (cls) => document.querySelectorAll('#today-list .' + cls + ' .task, .' + cls + ' .task').length;
      return { today: n('.st-today'), doing: n('.st-doing'), todayListed: listed('g-today'), doingListed: listed('g-doing') };
    });
    assert.strictEqual(tiles.today, tiles.todayListed, 'Today tile matches the Today list: ' + JSON.stringify(tiles));
    assert.strictEqual(tiles.doing, tiles.doingListed, 'Doing tile matches the In progress list: ' + JSON.stringify(tiles));
    step(`the Today card's counts match the lists (${tiles.today} today, ${tiles.doing} in progress)`);
    await pcCtx.close();
    await ctx.close();

    // ---- 7. Pairing by the link on the PC's setup page (QR code / "Open in the app")
    const linkNative = makeNative();
    const linked = await linkNative.pairFromLink(androidUrl.replace(/host=[^&]+/, 'host=127.0.0.1'));
    assert.ok(linked.ok, 'link pairing: ' + JSON.stringify(linked));
    const tampered = await makeNative().pairFromLink(androidUrl.replace(/host=[^&]+/, 'host=127.0.0.1')
      .replace(/fp=([0-9a-f])/, (m, c) => 'fp=' + (c === '0' ? '1' : '0')));
    assert.ok(!tampered.ok && tampered.error === 'mismatch', 'a wrong fingerprint is refused: ' + JSON.stringify(tampered));
    const second = await openApp(browser, linkNative, { app: 'android', version: '1.2.0', deviceName: 'Pixel 8', localBrief: true, pending: linked },
      problems, 'linked app');
    await settled(second.page);
    await second.page.waitForSelector('.task:has-text("Book dentist")', { timeout: 10000 });
    assert.deepStrictEqual((await titles(second.page)).sort(), ['Book dentist', 'Call mom', 'Water the plants', 'Write report']);
    await second.page.waitForTimeout(100);
    step('pairing link from the PC works (and a link with the wrong certificate fingerprint is refused)');
    await second.ctx.close();

    // ---- Finding each other: nothing typed, Connect pressed on both
    const auto = makeNative();
    auto.state.pc = { httpPort, httpsPort };
    const pc2 = await (await browser.newContext()).newPage();
    pc2.on('pageerror', (e) => problems.push('PC: ' + e.message));
    await pc2.goto(`http://localhost:${httpPort}/`);
    const third = await openApp(browser, auto, { app: 'android', version: '1.2.0', deviceName: 'Pixel 8', localBrief: true }, problems, 'auto app');
    await third.page.waitForSelector('#pc-list .near:has-text("MY-PC") button:has-text("Connect")', { timeout: 10000 });
    await pc2.waitForSelector('#nearby-card .near:has-text("Pixel 8") button:has-text("Connect")', { timeout: 10000 });
    const numbers = [await third.page.textContent('#pc-list .match-no'), await pc2.textContent('#nearby-card .match-no')];
    assert.ok(/^\d{4}$/.test(numbers[0]) && numbers[0] === numbers[1], 'same number on both: ' + numbers);
    if (process.env.SHOTS) {
      await third.page.screenshot({ path: process.env.SHOTS + '/phone-found.png' });
      await pc2.screenshot({ path: process.env.SHOTS + '/pc-found.png' });
    }
    await third.page.click('#pc-list button');
    await third.page.waitForSelector('#pc-list :text("Now press")');
    await pc2.waitForSelector('#nearby-card :text("wants to connect")', { timeout: 10000 });
    assert.strictEqual(auto.state.pem, null, 'not connected until the PC agrees');
    await pc2.click('#nearby-card [data-yes]');
    await settled(third.page);
    assert.ok(await third.page.isHidden('#pair-card'), 'the card goes away once connected');
    await third.page.waitForSelector('.task:has-text("Book dentist")', { timeout: 10000 });
    await pc2.waitForFunction(() => /Pixel 8 · connected/.test(document.querySelector('#devices').textContent), null, { timeout: 10000 });
    step('phone and PC found each other and connected with one press each (number ' + numbers[0] + ' on both); the PC shows "Pixel 8 · connected"');

    // ---- The PC got a new address: the app finds it again by itself
    await third.page.evaluate(() => { const m = JSON.parse(localStorage.getItem('tb.meta')); m.server = 'https://127.0.0.1:9'; localStorage.setItem('tb.meta', JSON.stringify(m)); });
    auto.state.refind = { found: true, others: 0, name: 'MY-PC', blocked: false, server: `https://127.0.0.1:${httpsPort}` };
    await third.page.reload();
    await settled(third.page);
    step('after the PC\'s address changed, the app found it again by itself');
    await third.ctx.close();

    // ---- Closed right after connecting: Android lost the page's storage, the app itself still knows
    const saved = { server: `https://127.0.0.1:${httpsPort}`, key, tasks: [{ id: 'abcdef12', title: 'Typed just before closing', notes: '',
      due: null, time: null, priority: 'normal', status: 'todo', startedAt: null, doneAt: null, createdAt: Date.now(), updatedAt: Date.now(), deleted: false, device: 'x' }] };
    const fourth = await openApp(browser, auto, { app: 'android', version: '1.2.0', deviceName: 'Pixel 8', localBrief: true, saved }, problems, 'reopened app');
    await settled(fourth.page);
    assert.ok(await fourth.page.isHidden('#pair-card'), 'still connected');
    await pc2.waitForSelector('.task:has-text("Typed just before closing")', { timeout: 10000 }).catch(async () => { await pc2.click('text=All tasks'); await pc2.waitForSelector('.task:has-text("Typed just before closing")'); });
    step('after losing the page\'s storage the app is still connected and no task is lost');
    await fourth.ctx.close();

    assert.deepStrictEqual(problems, [], 'no errors, CSP violations or network requests from the page');
    step('the page made no network requests of its own and broke no CSP rule');
    console.log('\nAndroid app end-to-end test passed.');
  } catch (e) {
    console.error('\nAndroid app end-to-end test FAILED:', e && e.stack ? e.stack : e);
    if (problems.length) console.error('\nProblems:\n  ' + problems.join('\n  '));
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
