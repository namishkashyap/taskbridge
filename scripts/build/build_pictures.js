/* The pictures of the app for the README and the brand guideline, taken from the real page with invented tasks.
   node scripts/build/build_pictures.js   Needs Chrome or Edge (CHROME=<path>) and Python.
   Writes brand/images/*.jpg (phone), docs/images/app-*.png and docs/images/banner.png. */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const root = path.join(__dirname, '..', '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'taskstring-'));
const chrome = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => fs.existsSync(p));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const PHONE = [375, 760, 1.2], BIG = [375, 760, 2];
const now = Date.now();
const at = (h) => String(Math.min(23, new Date().getHours() + h)).padStart(2, '0');      // best taken between 9 and 17
const TASKS = [
  ['Edit the product photos', { due: day(0), status: 'doing', startedAt: now - 35 * 6e4, mins: 60 }], ['Send the invoice to Meera', { due: day(-2), priority: 'high' }],
  ['Call the bank about the new card', { due: day(0), time: at(4) + ':30', mins: 15 }], ['Coffee with Arjun', { due: day(0), time: at(2) + ':00', mins: 60 }], ['Write the script for Thursday', { due: day(0), mins: 120 }], ['Water the plants', { due: day(0), repeat: '2d' }],
  ['Gym', { due: day(1), time: '07:00', repeat: '1w' }], ['Portfolio review with Arjun', { due: day(2), time: '16:00' }], ['Pay the rent', { due: day(3), priority: 'high', repeat: '1m' }],
  ['Train to Pune', { due: day(5), time: '09:10' }], ['Ideas for the new logo', {}], ['Back up the photos', { due: day(8) }], ['Dentist', { due: day(11), time: '11:30' }], ['Buy milk', { due: day(0), status: 'done', doneAt: now }]];

(async () => {
  const free = () => new Promise((r) => { const s = require('net').createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const PORT = await free(), CDP = await free(), TLS = await free();
  fs.writeFileSync(path.join(tmp, 'config.json'), JSON.stringify({ httpPort: PORT, httpsPort: TLS, discoveryPort: 0, openOnSignIn: 'never', digestEnabled: false }));
  const hub = spawn(process.platform === 'win32' ? 'py' : 'python3', [path.join(root, 'hub', 'server.py'), '--no-open'], { env: Object.assign({}, process.env, { TASKBRIDGE_DATA: tmp }), stdio: 'ignore' });
  const browser = spawn(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', `--remote-debugging-port=${CDP}`, `--user-data-dir=${path.join(tmp, 'chrome')}`, 'about:blank'], { stdio: 'ignore' });
  const until = async (url) => { for (let i = 0; i < 150; i++) { try { await fetch(url); return; } catch (e) { await wait(100); } } throw new Error('no answer from ' + url); };
  await Promise.all([until(`http://127.0.0.1:${PORT}/api/ping`), until(`http://127.0.0.1:${CDP}/json/version`)]);
  const key = JSON.parse(fs.readFileSync(path.join(tmp, 'config.json'), 'utf8')).syncKey;
  await fetch(`http://127.0.0.1:${PORT}/api/sync`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TaskBridge-Key': key }, body: JSON.stringify({ deviceId: 'sample', deviceName: 'Pixel', since: 0, epoch: '',
    changes: TASKS.map(([title, x], i) => Object.assign({ id: 's' + i, title, notes: '', due: null, time: null, priority: 'normal', status: 'todo', createdAt: now + i, updatedAt: now, startedAt: null, doneAt: null, deleted: false, repeat: null }, x)) }) });
  const t = await (await fetch(`http://127.0.0.1:${CDP}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl), calls = new Map(); let n = 0;
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) calls.get(d.id)(d.result || d.error); };
  const call = (method, params) => new Promise((r) => { calls.set(++n, r); ws.send(JSON.stringify({ id: n, method, params: params || {} })); });
  const js = async (expression) => { const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(expression + ': ' + r.exceptionDetails.exception.description); return r.result.value; };
  const size = ([width, height, deviceScaleFactor]) => call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: width < 700 });
  const look = (design, theme, view) => js(`Looks.set({mode:'one', one:'${theme}', design:'${design}'}); document.querySelector('[data-view=${view || 'today'}]').click(); scrollTo(0, 0); 1`);
  const shot = async (file) => {
    await wait(350);
    const jpg = file.endsWith('.jpg');
    fs.writeFileSync(path.join(root, file), Buffer.from((await call('Page.captureScreenshot', jpg ? { format: 'jpeg', quality: 88 } : {})).data, 'base64'));
  };
  await call('Runtime.enable'); await call('Page.enable'); await size(PHONE);
  await call('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  await js("localStorage.setItem('tb.meta', JSON.stringify({ dayTo: 1260 })); 1"); await call('Page.reload'); await wait(400);
  for (let i = 0; i < 100 && !(await js('document.querySelectorAll("[data-id]").length > 4')); i++) await wait(100);
  for (const [name, design, theme] of [['one', 'one', 'Thread'], ['string', 'string', 'Thread'], ['boxes', 'boxes', 'Thread'], ['day', 'day', 'Thread'], ['list', 'list', 'Thread'], ['classic', 'classic', 'Thread'], ['night', 'string', 'Night thread'],
    ['terminal', 'string', 'Terminal'], ['kite', 'string', 'Kite'], ['peony', 'string', 'Peony'], ['blueprint', 'string', 'Blueprint']]) { await look(design, theme); await shot(`brand/images/${name}.jpg`); }
  await look('string', 'Thread'); await js("document.getElementById('look-btn').click(); document.querySelector('#l-part [data-v=theme]').click(); 1"); await shot('brand/images/themes.jpg'); await js("document.getElementById('l-close').click(); 1");
  await size(BIG);
  await look('one', 'Thread'); await shot('docs/images/app-today.png');
  await look('one', 'Night thread'); await shot('docs/images/app-night.png');
  await look('one', 'Thread', 'month'); await shot('docs/images/app-calendar.png');
  await js("document.getElementById('settings-btn').click(); 1"); await shot('docs/images/app-settings.png');
  await js("document.querySelector('dialog[open]').close(); 1");
  // The banner takes docs/images/app-windows.png too: the Windows app with the same tasks, photographed by hand.
  await size([1280, 640, 2]); await call('Page.navigate', { url: 'file:///' + path.join(root, 'brand', 'banner.html').replace(/\\/g, '/').replace(/ /g, '%20') }); await wait(900);
  await shot('docs/images/banner.png');
  ws.close(); browser.kill();
  hub.kill(); await wait(600);
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
})().catch((e) => { console.error(e); process.exit(1); });
