/* The app in a real browser: every design and a theme of each kind at phone and PC width, the calendar, and two devices.
   Needs Chrome or Edge (CHROME=<path>) and Python. Uses its own hub and data.   node tests/page.test.js */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const root = path.join(__dirname, '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'taskstring-'));
let PORT, CDP;      // free ones, so that a page left open by an earlier run does not join in
const SHOTS = process.env.SHOTS;
const chrome = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => fs.existsSync(p));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let good = 0, bad = 0;
const ok = (v, what) => { if (v) good++; else { bad++; console.log('FAIL', what); } };
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

async function open(url, width, before) {
  const t = await (await fetch(`http://127.0.0.1:${CDP}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl), calls = new Map(), errors = [];
  await new Promise((r) => { ws.onopen = r; });
  let n = 0;
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) calls.get(d.id)(d.result || d.error);
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception ? d.params.exceptionDetails.exception.description : d.params.exceptionDetails.text);
  };
  const call = (method, params) => new Promise((r) => { calls.set(++n, r); ws.send(JSON.stringify({ id: n, method, params: params || {} })); });
  const page = {
    errors, call,
    size: (w, h = 800) => call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 }),
    js: async (code) => { const r = await call('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(code.slice(0, 80) + ': ' + r.exceptionDetails.exception.description); return r.result.value; },
    until: async (code, ms) => { for (const end = Date.now() + (ms || 5000); Date.now() < end; await wait(50)) if (await page.js(code)) return true; return false; },
    shot: async (name) => { if (SHOTS) fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from((await call('Page.captureScreenshot')).data, 'base64')); },
  };
  await call('Runtime.enable'); await call('Page.enable'); await page.size(width);
  if (before) await call('Page.addScriptToEvaluateOnNewDocument', { source: before });
  await call('Page.navigate', { url });
  await page.until('document.readyState === "complete" && !!document.querySelector("#head > *")');
  return page;
}

// Nothing sticks out sideways, no text is cut off or lies under its neighbour, and everything to tap is big enough.
const LAYOUT = `(() => {
  const out = [], W = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > W) out.push('wider than the screen: ' + document.documentElement.scrollWidth);
  document.querySelectorAll('.topbar *, #head *, #list *, .dock *, dialog[open] *').forEach((e) => {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (!r.width || s.visibility === 'hidden' || e.closest('.sr-only, svg, .pick.slide, .pic, .cord')) return;
    if (r.right > W + 1 || r.left < -1) out.push('sticks out: ' + e.className);
    if (e.tagName === 'BUTTON' && !e.closest('.group-title, .preview') && (r.height < 32 || r.width < 32)) out.push('small button: ' + e.className + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
    if (e.children.length === 0 && e.textContent.trim() && e.scrollWidth > e.clientWidth + 2 && s.display !== 'inline' && s.textOverflow !== 'ellipsis' && !/INPUT|TEXTAREA|SELECT|OPTION/.test(e.tagName)) out.push('cut off: ' + e.className + ' ' + e.textContent.slice(0, 30));
  });
  return [...new Set(out)];
})()`;

(async () => {
  const free = () => new Promise((r) => { const s = require('net').createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  PORT = await free(); CDP = await free(); const TLS = await free();
  fs.writeFileSync(path.join(tmp, 'config.json'), JSON.stringify({ httpPort: PORT, httpsPort: TLS }));
  const hub = spawn(process.platform === 'win32' ? 'py' : 'python3', [path.join(root, 'hub', 'server.py'), '--no-open'], { env: Object.assign({}, process.env, { TASKBRIDGE_DATA: tmp }), stdio: 'ignore' });
  const browser = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', `--remote-debugging-port=${CDP}`, `--user-data-dir=${path.join(tmp, 'chrome')}`, 'about:blank'], { stdio: 'ignore' });
  const until = async (url) => { for (let i = 0; i < 150; i++) { try { await fetch(url); return; } catch (e) { await wait(100); } } throw new Error('no answer from ' + url); };
  let phone;
  try {
    await Promise.all([until(`http://127.0.0.1:${PORT}/api/ping`), until(`http://127.0.0.1:${CDP}/json/version`)]);
    const key = JSON.parse(fs.readFileSync(path.join(tmp, 'config.json'), 'utf8')).syncKey;
    const post = async (p, b) => (await fetch(`http://127.0.0.1:${PORT}${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TaskBridge-Key': key }, body: JSON.stringify(b) })).json();
    const now = Date.now(), T = (id, title, x) => Object.assign({ id, title, notes: '', due: null, time: null, priority: 'normal', status: 'todo', createdAt: now, updatedAt: now, startedAt: null, doneAt: null, deleted: false, repeat: null }, x);
    await post('/api/sync', { deviceId: 'seed-device', deviceName: 'Seed', since: 0, epoch: '', changes: [
      T('a', 'Send the invoice', { due: day(-2), priority: 'high' }), T('b', 'Edit the photos', { due: day(0), status: 'doing', startedAt: now - 3e6 }),
      T('c', 'Dinner with the whole team at the new place near the railway station', { due: day(0), time: '20:00', notes: 'x' }), T('d', 'Water the plants', { due: day(0), repeat: '2d' }),
      T('e', 'Supercalifragilisticexpialidocious-and-a-very-long-word-without-spaces'), T('f', 'Milk', { due: day(0), status: 'done', doneAt: now }), T('g', 'Train', { due: day(1), time: '09:00' })] });

    const pc = await open(`http://127.0.0.1:${PORT}/`, 1280);
    ok(await pc.until('document.querySelectorAll("#list [data-id]").length > 4'), 'tasks are shown');
    const names = await pc.js('Looks.GROUPS.map(([g]) => Looks.THEMES.filter((t) => t.group === g)).flatMap((l) => [l[0].name, l[l.length - 1].name])');
    const designs = await pc.js('Looks.DESIGNS.map((d) => d[0])');
    ok(designs.length === 6, 'six designs');
    for (const [width, height] of [[640, 360], [880, 380]]) { // a phone on its side
      await pc.size(width, height);
      const low = await pc.js('(() => { const t = document.querySelector(".dock .tabs").getBoundingClientRect(), i = document.getElementById("new-task").getBoundingClientRect(); return [t.width > 200, t.left > i.right, i.width > 120, t.bottom <= innerHeight, innerHeight - document.querySelector(".dock").getBoundingClientRect().top < 100]; })()');
      ok(low.every(Boolean), `${width}x${height}: tabs beside the box ${low}`);
      for (const d of designs) { await pc.js(`Looks.set({design:'${d}'}); document.querySelector('[data-view=today]').click(); 1`); const wrong = await pc.js(LAYOUT); ok(!wrong.length, `${width}x${height} ${d}: ${wrong.join('; ')}`); }
      ok(await pc.js('document.getElementById("new-task").placeholder').then((t) => t.startsWith(width < 720 ? 'Type' : 'Add')), width + ': hint fits');
      await pc.shot('side-' + width);
    }
    for (const width of [320, 375, 1280]) {
      await pc.size(width);
      for (const d of designs) for (const view of ['today', 'month', 'all', 'done']) {
        const theme = names[(designs.indexOf(d) * 4 + ['today', 'month', 'all', 'done'].indexOf(view) + width) % names.length];
        await pc.js(`Looks.set({mode:'one', one:${JSON.stringify(theme)}, design:'${d}'}); document.querySelector('[data-view=${view}]').click(); 1`);
        const wrong = await pc.js(LAYOUT);
        ok(!wrong.length, `${width} ${d} ${view} ${theme}: ${wrong.join('; ')}`);
      }
      if (width === 375) for (const t of names) {
        await pc.js(`Looks.set({one:${JSON.stringify(t)}, design:'string'}); document.querySelector('[data-view=today]').click(); 1`);
        const wrong = await pc.js(LAYOUT);
        ok(!wrong.length, `theme ${t}: ${wrong.join('; ')}`);
        await pc.shot('theme-' + t);
      }
      await pc.js("Looks.set({mode:'auto'}); document.getElementById('look-btn').click(); 1");
      for (const part of ['design', 'theme', 'detail']) {
        await pc.js(`document.querySelector('#l-part [data-v=${part}]').click(); 1`);
        const wrong = await pc.js(LAYOUT);
        ok(!wrong.length, `${width} look sheet ${part}: ${wrong.join('; ')}`);
      }
      await pc.js("document.getElementById('l-close').click(); document.getElementById('sync-pill').click(); 1");
      const wrong = await pc.js(LAYOUT);
      ok(!wrong.length, `${width} devices sheet: ${wrong.join('; ')}`);
      await pc.js("document.getElementById('d-close').click(); 1");
    }
    // the editor of the look
    await pc.js("document.getElementById('look-btn').click(); document.querySelector('[data-design-is=boxes]').click(); document.querySelector('#l-part [data-v=detail]').click(); document.querySelector('[data-pick=tick] [data-v=Heart]').click(); document.querySelector('[data-pick=size] [data-v=\"112\"]').click(); document.getElementById('l-close').click(); 1");
    ok(await pc.js("document.documentElement.dataset.design === 'boxes' && document.documentElement.dataset.tick === 'Heart' && getComputedStyle(document.documentElement).fontSize === '17.92px'"), 'design, mark and size are worn');
    await pc.call('Page.reload'); await wait(300);
    ok(await pc.until("document.documentElement.dataset.tick === 'Heart' && document.querySelector('#head > *')"), 'the look stays after a reload');
    await pc.js("document.getElementById('look-btn').click(); document.querySelector('#l-part [data-v=detail]').click(); document.querySelector('[data-as-theme]').click(); document.querySelector('#l-part [data-v=theme]').click(); document.querySelector('[data-pick=mode] [data-v=own]').click(); 1");
    const before = await pc.js("getComputedStyle(document.body).backgroundColor");
    await pc.js("(() => { const r = document.querySelector('[data-range=hue]'); r.value = 220; r.dispatchEvent(new Event('input', { bubbles: true })); })()");
    ok(await pc.js("getComputedStyle(document.body).backgroundColor") !== before && await pc.js("Looks.chosen.mode === 'own' && document.documentElement.dataset.tick !== 'Heart'"), 'own colours');
    await pc.js("document.getElementById('l-close').click(); Looks.set({mode:'wall', design:'string'}); 1");

    // the calendar: a tapped day is where the next task goes
    const say = (t) => `(() => { const i = document.getElementById('new-task'); i.value = ${JSON.stringify(t)}; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('composer').requestSubmit(); })()`;
    const stored = async (title) => (await post('/api/sync', { deviceId: 'seed-device', since: 0, epoch: '', changes: [] })).tasks.find((t) => t.title === title && !t.deleted);
    await pc.js("document.querySelector('[data-view=month]').click(); 1");
    if (!await pc.js(`!!document.querySelector('.cell[data-day="${day(3)}"]')`)) await pc.js("document.querySelector('[data-month=\"1\"]').click(); 1");
    await pc.js(`document.querySelector('.cell[data-day="${day(3)}"]').click(); 1`);
    ok(await pc.js("!!document.querySelector('#preview [data-slot]')"), 'says where the next task goes');
    await pc.js(say('From the calendar')); await wait(700);
    ok((await stored('From the calendar') || {}).due === day(3), 'goes to the tapped day');
    await pc.js(say('Own day tomorrow')); await wait(700);
    ok((await stored('Own day') || {}).due === day(1), 'words win over the tapped day');
    ok(await pc.js(`document.querySelectorAll('.cell[data-day="${day(4)}"] .pips i').length > 0 || document.querySelectorAll('.cell[data-day="${day(2)}"] .pips i').length > 0`), 'a repeating task is on its later days');
    await pc.js("Looks.set({design:'day'}); document.querySelector('[data-view=today]').click(); document.querySelector('[data-hour]').click(); 1");
    const hour = await pc.js("document.querySelector('[data-hour]').dataset.hour");
    await pc.js(say('By the hour')); await wait(700);
    const h = await stored('By the hour') || {};
    ok(h.due === day(0) && h.time === hour, 'goes to the tapped hour ' + hour + ': ' + h.due + ' ' + h.time);
    ok(await pc.js("!document.querySelector('#preview [data-slot]')"), 'the hour is used once');
    await pc.js("document.querySelector('[data-all-today]').click(); 1"); await wait(700);
    ok((await stored('Send the invoice')).due === day(0), 'all overdue tasks to today');
    await pc.js("document.querySelector('#toast button').click(); 1"); await wait(700);
    ok((await stored('Send the invoice')).due === day(-2), 'and back');
    await pc.js("document.querySelector('[data-view=all]').click(); [...document.querySelectorAll('.task .body')].find((b) => /^Train/.test(b.textContent)).click(); document.querySelector('#e-quick [data-days=\"7\"]').click(); document.querySelector('#edit-form .sheet-foot .primary').click(); 1"); await wait(700);
    ok((await stored('Train')).due === day(7), 'in a week');

    // One string: the day on one line, its free time, one task, and a time for a task that has none
    ok(await pc.js("(() => { localStorage.setItem('tb.look', JSON.stringify({ design: 'string' })); return 1; })()"), 'a look from before');
    await pc.call('Page.reload'); await wait(300); await pc.until("document.querySelector('#head > *')");
    ok(await pc.js("Looks.chosen.design") === 'one', 'the new design is seen once');
    await pc.js("Looks.set({ design: 'string' }); 1"); await pc.call('Page.reload'); await wait(300); await pc.until("document.querySelector('#head > *')");
    ok(await pc.js("Looks.chosen.design") === 'string', 'and a choice after that stays');
    await pc.js("Looks.set({ design: 'one' }); document.querySelector('#settings-btn').click(); const set = (id, v) => { const e = document.querySelector(id); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }; set('#h-from', '00:00'); set('#h-to', '23:59'); document.querySelector('#s-close').click(); document.querySelector('[data-view=today]').click(); 1");
    await pc.js(say('Draw the cover for 2 hours')); await wait(700);
    const cover = await stored('Draw the cover') || {};
    ok(cover.mins === 120 && !cover.time, 'the length comes from the words');
    const inNew = (t) => `[...document.querySelectorAll('#list [data-id]')].find((l) => l.querySelector('.title').textContent === ${JSON.stringify(t)})`;
    ok(await pc.js(`!!${inNew('Draw the cover')}.querySelector('[data-act=find]')`), 'a task without a time can find one');
    await pc.js(`${inNew('Draw the cover')}.querySelector('[data-act=find]').click(); 1`);
    ok(await pc.js("document.querySelector('#f-mins [aria-pressed=true]').textContent === '2 h' && document.querySelectorAll('#f-list input').length === 3"), 'its length and three places');
    for (const w of [320, 375, 1280]) { await pc.size(w); const wrong = await pc.js(LAYOUT); ok(!wrong.length, `${w} find a time: ${wrong.join('; ')}`); }
    await pc.js("document.querySelectorAll('#f-list input')[1].click(); document.querySelector('#f-ok').click(); 1"); await wait(700);
    const put = await stored('Draw the cover');
    ok(put.due === day(1) && /^\d\d:\d\d$/.test(put.time) && put.mins === 120, 'goes to the chosen place: ' + put.due + ' ' + put.time);
    await pc.js(`${inNew('Edit the photos')}.querySelector('[data-act=focus]').click(); 1`);
    ok(await pc.js("document.querySelector('#task-dialog').open && /so far/.test(document.querySelector('.t-big').textContent)"), 'one task says how long it has been going');
    for (const w of [320, 375, 1280]) { await pc.size(w); const wrong = await pc.js(LAYOUT); ok(!wrong.length, `${w} one task: ${wrong.join('; ')}`); }
    await pc.js("document.querySelector('[data-t=pause]').click(); 1"); await wait(700);
    ok((await stored('Edit the photos')).status === 'todo' && await pc.js("document.querySelector('#t-body [data-t=start]') !== null"), 'pause');
    await pc.js("document.querySelector('#t-edit').click(); document.querySelector('#e-mins').value = '45'; document.querySelector('#edit-form .sheet-foot .primary').click(); 1"); await wait(700);
    ok((await stored('Edit the photos')).mins === 45, 'the length in the edit window');
    await pc.js("document.querySelector('[data-view=month]').click(); 1");
    ok(await pc.js("document.querySelectorAll('.week-wave').length >= 4 && /free/.test(document.querySelector('.day-title').textContent)"), 'the month has its waves and the day its free time');

    // the app on the phone: its settings, page by page, with a stand-in for the Android part
    const app = await open(`http://127.0.0.3:${PORT}/?app`, 375, `(() => {
      const done = (id, r) => setTimeout(() => window.__tbNative.done(id, r), 5);
      let u = { state: 'available', current: '1.9.0', version: '1.9.1', size: 35e6, channel: 'stable', auto: true, notes: 'Test', checkedAt: Date.now() };
      window.asked = [];
      window.TaskBridgeAndroid = { hello: () => JSON.stringify({ app: 'android', deviceName: 'Pixel', voice: true, saved: { server: location.origin, key: '${key}', tasks: [] } }),
        http: (id, method, url, h, body) => fetch(url, { method, headers: JSON.parse(h), body: body || undefined }).then(async (r) => done(id, { status: r.status, body: await r.text() }), () => done(id, { error: 'network' })),
        updates: (id, ask) => { const a = JSON.parse(ask); window.asked.push(a); Object.assign(u, 'auto' in a ? { auto: a.auto } : {}, a.channel ? { channel: a.channel } : {}, a.do === 'install' ? { state: 'downloading', progress: 40 } : {}); done(id, u); },
        setBrief() {}, setLocalBrief() {}, setRemind() {}, setDevice() {}, saveSnapshot() {}, setLook() {}, sentSeen() {}, nearby() {}, speak(t) { window.spoken = t; }, changes: () => '[]', forget() {}, share() {}, refind: (id) => done(id, {}) };
    })()`);
    ok(await app.until("document.querySelectorAll('.task').length > 3", 8000), 'the app has the tasks');
    ok(await app.until("asked.some((a) => a.do === 'look') && /1.9.1 is ready/.test(document.getElementById('toast').textContent)", 5000), 'opening the app looks for a new version and offers it');
    await app.js("Looks.set({ mode: 'one', one: 'Thread' }); document.getElementById('settings-btn').click(); 1");
    ok(await app.until("!document.getElementById('o-updates').hidden && /Brief at/.test(document.getElementById('h-brief').textContent)", 5000), 'the list says how things are');
    await wait(300); await app.shot('set-home');
    for (const p of ['sync', 'brief', 'voice', 'device', 'updates']) {
      await app.js(`document.querySelector('[data-open="${p}"]').click(); 1`); await wait(300);
      const wrong = await app.js(LAYOUT); ok(!wrong.length, 'settings ' + p + ': ' + wrong.join('; '));
      await app.shot('set-' + p);
      if (p === 'voice') ok(await app.js("document.getElementById('v-who').textContent === 'Built-in voice AI' && /English/.test(document.getElementById('s-voice-note').textContent)"), 'the built-in voice is used');
      if (p === 'updates') {
        ok(await app.js("document.getElementById('u-go').textContent === 'Update now'"), 'a new version can be had');
        await app.js("document.querySelector('[name=u-channel][value=beta]').click(); 1"); await wait(100);
        ok(await app.js("asked.some((a) => a.channel === 'beta')"), 'beta is chosen');
        await app.js("document.getElementById('u-go').click(); 1"); await wait(100);
        ok(await app.js("/Downloading 1.9.1/.test(document.getElementById('u-title').textContent) && !document.getElementById('u-bar-row').hidden"), 'the download is shown');
      }
      ok(await app.js("__tbNative.back() && document.getElementById('settings-dialog').open"), 'back goes to the list');
    }
    ok(await app.js("__tbNative.back() && !document.getElementById('settings-dialog').open && !__tbNative.back()"), 'and then closes it');
    await app.js("document.querySelector('.task .body').click(); 1"); await wait(300);
    { const wrong = await app.js(LAYOUT); ok(!wrong.length, 'a task: ' + wrong.join('; ')); } await app.shot('edit-phone');
    await app.js("document.getElementById('edit-dialog').close(''); document.getElementById('look-btn').click(); 1"); await wait(300); await app.shot('look-phone');
    await app.js("document.querySelector('#l-part [data-v=detail]').click(); 1"); await wait(200); await app.shot('look-detail'); await app.js("document.getElementById('look-dialog').close(); 1");
    ok(!app.errors.length, 'no errors in the app: ' + app.errors[0]);
    await app.call('Page.close');
    await pc.call('Page.bringToFront');
    await pc.js("document.getElementById('settings-btn').click(); 1"); await wait(500); await pc.shot('set-home-pc');
    await pc.js("document.querySelector('[data-open=connect]').click(); 1"); await wait(300);
    { const wrong = await pc.js(LAYOUT); ok(!wrong.length, 'connect: ' + wrong.join('; ')); } await pc.shot('set-connect-pc');
    await pc.js("document.getElementById('settings-dialog').close(); 1");

    // two devices: the second one reaches the hub through another name, so it is not "this PC"
    phone = await open(`http://127.0.0.2:${PORT}/#pair=${key}`, 375);
    const reached = await phone.until("document.querySelectorAll('.task').length > 3", 8000);
    ok(reached, 'the phone has the tasks');
    if (reached) {
      await wait(1500);
      let t0 = Date.now();
      await pc.js(say('At once please'));
      ok(await phone.until("document.body.textContent.includes('At once please')", 4000), 'a new task reaches the phone');
      const took = Date.now() - t0; ok(took < 1500, 'at once: ' + took + ' ms');
      // a number for each device, and a part for the tasks it added
      await phone.js(say('Written on the phone')); await wait(900);
      for (const [p, mine] of [[pc, 'At once please'], [phone, 'Written on the phone']]) {
        await p.call('Page.bringToFront');
        ok(await p.until("(document.querySelector('[data-view=all]').click(), !document.getElementById('by').hidden)", 5000), 'by date or by device');
        await p.js("document.querySelector('#by [data-v=\"1\"]').click(); 1");
        await p.until("document.querySelectorAll('#list .group').length >= 3", 8000);
        const parts = await p.js("[...document.querySelectorAll('#list .group')].map((g) => [g.querySelector('.group-title span').textContent, g.textContent])");
        ok(parts.length >= 3 && parts[0][1].includes(mine) && parts.slice(0, -1).every(([t]) => / · \d{4}$/.test(t)) && parts[parts.length - 1][0] === 'Other tasks', 'this device first, then the others: ' + parts.map((x) => x[0]).join(', '));
        ok(parts.slice(1).every(([, t]) => !t.includes(mine)), 'each task once');
        const wrong = await p.js(LAYOUT); ok(!wrong.length, 'by device: ' + wrong.join('; '));
        await p.shot('by-device-' + (p === pc ? 'pc' : 'phone'));
        await p.js("document.getElementById('sync-pill').click(); 1");
        ok(await p.js("[...document.querySelectorAll('#d-list .code')].filter((c) => /^ID \\d{4}$/.test(c.textContent)).length >= 2"), 'the numbers are in the list of devices');
        const low = await p.js(LAYOUT); ok(!low.length, 'devices: ' + low.join('; '));
        await p.shot('devices-' + (p === pc ? 'pc' : 'phone'));
        await p.js("document.getElementById('d-close').click(); document.querySelector('#by [data-v=\"\"]').click(); document.querySelector('[data-view=today]').click(); 1");
      }
      await post('/api/look', { look: { name: 'Kite', colors: ['CFE3F7', 'FFFFFF', 'D93A2B', 'FFE08A', '14202E', 'C22F22'], kit: { tick: 'Star' } } });
      ok(await phone.until("document.documentElement.dataset.tick === 'Star' && getComputedStyle(document.body).backgroundColor === 'rgb(207, 227, 247)'", 4000), 'the phone wears what the wall wears');
      await phone.js("document.getElementById('sync-pill').click(); document.getElementById('d-text').value = 'See https://example.com/a?b=1.'; document.getElementById('d-go').click(); 1");
      await pc.call('Page.bringToFront'); // a hidden page does not listen
      ok(await pc.until("document.querySelector('#inbox a') && document.querySelector('#inbox a').href === 'https://example.com/a?b=1'", 4000), 'a link reaches the PC');
      await pc.js("document.querySelector('#inbox [data-do=task]').click(); 1"); await wait(900);
      ok(await pc.js("document.getElementById('inbox').hidden") && !!(await stored('See')) || !!(await post('/api/sync', { deviceId: 'seed-device', since: 0, epoch: '', changes: [] })).tasks.find((t) => /example\.com/.test(t.notes + t.title)), 'and becomes a task');
      await phone.js("document.getElementById('look-btn').click(); document.querySelector('#l-part [data-v=theme]').click(); document.querySelector('[data-pick=mode] [data-v=one]').click(); document.querySelector('[data-to-wall]').click(); 1"); await wait(500);
      ok((await post('/api/sync', { deviceId: 'seed-device', since: 0, epoch: '', changes: [] })).wish.name === await phone.js('Looks.current().name'), 'the wall hears of the wanted theme');

      // the PC is updated while the app is open: the app finds out by itself
      await phone.call('Page.bringToFront');
      await phone.js("Looks.set({mode:'wall'}); 1");
      await phone.call('Page.addScriptToEvaluateOnNewDocument', { source: "window.oldPc = true; window.asked = 0; const f = window.fetch, n = Date.now; window.fetch = (u, o) => String(u).includes('/api/live') && (window.asked++, window.oldPc) ? Promise.resolve(new Response('{}', { status: 404 })) : f(u, o); Date.now = () => n.call(Date) + (window.later || 0);" });
      await phone.call('Page.reload');
      ok(await phone.until('window.asked > 0 && document.querySelectorAll(".task").length > 3', 8000), 'works with an older PC');
      await post('/api/look', { look: { name: 'Mint', colors: ['CFF7E3', 'FFFFFF', 'D93A2B', 'FFE08A', '14202E', 'C22F22'], kit: {} } });
      await wait(9000);
      ok(await phone.js('window.asked === 1'), 'and does not keep asking it');
      await phone.js('window.oldPc = false; window.later = 61000; 1');
      ok(await phone.until("getComputedStyle(document.body).backgroundColor === 'rgb(207, 247, 227)'", 12000), 'an updated PC is noticed without opening the app again');
    }
    ok(!pc.errors.length && !(phone && phone.errors.length), 'no errors in the page: ' + pc.errors.concat(phone ? phone.errors : []).join(' | '));
  } catch (e) { bad++; console.log('FAIL', e.stack); } finally {
    try { const v = await (await fetch(`http://127.0.0.1:${CDP}/json/version`)).json(), ws = new WebSocket(v.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; }); ws.send('{"id":1,"method":"Browser.close"}'); await wait(800); } catch (e) { browser.kill(); }
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(hub.pid), '/t', '/f'], { stdio: 'ignore' }); else hub.kill();
    await wait(800);
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { console.log('left behind: ' + tmp); }
  }
  console.log(`page: ${good} checks OK, ${bad} failed`);
  process.exit(bad ? 1 : 0);
})();
