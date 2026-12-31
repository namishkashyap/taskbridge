/*
 * Task String app - the same code runs on your PC and your phone.
 * Offline-first: every device keeps its own copy (localStorage) and syncs with
 * the hub on your PC whenever it can reach it over Wi-Fi / LAN.
 */
(() => {
  'use strict';
  const P = window.TaskParser;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const svg = (body, filled) => `<svg viewBox="0 0 24 24" aria-hidden="true" ${filled
    ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'}>${body}</svg>`;
  const ICON = {
    mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/>'),
    stop: svg('<rect x="7" y="7" width="10" height="10" rx="2"/>', true),
    add: svg('<path d="M12 19V5"/><path d="M5 12l7-7 7 7"/>'),
    settings: svg('<path d="M4 6h9"/><path d="M17 6h3"/><circle cx="15" cy="6" r="2"/><path d="M4 12h3"/><path d="M11 12h9"/><circle cx="9" cy="12" r="2"/><path d="M4 18h11"/><path d="M19 18h1"/><circle cx="17" cy="18" r="2"/>'),
    check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    play: svg('<path d="M8 5.8v12.4a.8.8 0 0 0 1.2.7l10-6.2a.8.8 0 0 0 0-1.4l-10-6.2A.8.8 0 0 0 8 5.8z"/>', true),
    pause: svg('<rect x="7" y="5" width="3.5" height="14" rx="1"/><rect x="13.5" y="5" width="3.5" height="14" rx="1"/>', true),
    speaker: svg('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6"/><path d="M18 6.5a8 8 0 0 1 0 11"/>'),
    close: svg('<path d="M6 6l12 12"/><path d="M18 6L6 18"/>'),
    empty: svg('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>'),
  };

  // ---------------------------------------------------------------- colours of the wall
  // String Wall opens this page with its own colours (#wall=...). They stay until the next time it does.
  (function wearWall() {
    const names = ['--bg', '--card', '--text', '--muted', '--line', '--accent', '--accent-ink', '--accent-soft'];
    try {
      const sent = new URLSearchParams(location.hash.slice(1)).get('wall');
      if (sent !== null) {
        localStorage.setItem('tb.wall', sent);
        history.replaceState(null, '', location.pathname + location.search);
      }
      const c = (localStorage.getItem('tb.wall') || '').split(',');
      if (c.length !== names.length || !c.every((x) => /^[0-9a-f]{6}$/i.test(x))) return;
      const root = document.documentElement;
      names.forEach((n, i) => root.style.setProperty(n, '#' + c[i]));
      root.style.setProperty('--today', '#' + c[5]);
      root.style.setProperty('--bar', '#' + c[0] + 'E0'); root.style.setProperty('--bar-strong', '#' + c[0] + 'EB');
      root.style.setProperty('--check-ring', '#' + c[3]); root.style.setProperty('--accent-faint', '#' + c[5] + '66');
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(c[1].slice(i, i + 2), 16));
      root.dataset.wall = r * 0.3 + g * 0.59 + b * 0.11 < 128 ? 'dark' : 'light';
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.content = '#' + c[0]; });
    } catch (e) { /* no storage: the usual colours */ }
  })();

  // ---------------------------------------------------------------- state
  const isLocalPC = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  // Inside the Android app the page is served by the app itself, and networking, voice and speech go
  // through window.TaskBridgeAndroid (the app pins your PC's certificate). See android/README.md.
  const NATIVE = window.TaskBridgeAndroid || null;
  const nativeWaiting = new Map();
  const nativeEvents = {};
  let nativeSeq = 0;
  function nativeCall(method, ...args) {
    return new Promise((resolve) => {
      const id = 'n' + (++nativeSeq);
      nativeWaiting.set(id, resolve);
      try { NATIVE[method](id, ...args); } catch (e) { nativeWaiting.delete(id); resolve({ error: 'bridge', message: e.message }); }
    });
  }
  window.__tbNative = {
    done(id, result) { const cb = nativeWaiting.get(id); if (cb) { nativeWaiting.delete(id); cb(result || {}); } },
    event(name, data) { if (nativeEvents[name]) nativeEvents[name](data || {}); },
    back() { const d = document.querySelector('dialog[open]'); if (d) { d.close(''); return true; } return false; },
  };
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  function randomId() {
    const b = new Uint8Array(16);
    crypto.getRandomValues(b); // works on plain http too (randomUUID does not)
    return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  }
  function guessDeviceName() {
    const ua = navigator.userAgent;
    if (/iPhone/.test(ua)) return 'iPhone';
    if (/iPad/.test(ua)) return 'iPad';
    if (/Android/.test(ua)) return 'Android phone';
    if (/Windows/.test(ua)) return 'Windows PC';
    if (/Macintosh/.test(ua)) return 'Mac';
    if (/Linux/.test(ua)) return 'Linux PC';
    return 'This device';
  }
  const normKey = (k) => (k || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const prettyKey = (k) => (normKey(k).match(/.{1,4}/g) || []).join('-');

  let meta, tasks, dirty;
  function loadState() {
    const read = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
    meta = Object.assign({
      deviceId: '', deviceName: '', key: '', server: '', lastSeq: 0, epoch: '', clockOffset: 0,
      lastSyncAt: 0, voiceLang: '', view: 'today', pairDismissed: false,
    }, read('tb.meta', {}));
    if (!meta.deviceId) meta.deviceId = randomId();
    if (!meta.deviceName) meta.deviceName = guessDeviceName();
    tasks = new Map(read('tb.tasks', []).filter((t) => t && t.id).map((t) => [t.id, t]));
    dirty = new Set(read('tb.dirty', []));
  }
  function saveMeta() { try { localStorage.setItem('tb.meta', JSON.stringify(meta)); } catch (e) { /* full: persist() reports it */ } }
  function persist() {
    try {
      localStorage.setItem('tb.tasks', JSON.stringify(Array.from(tasks.values())));
      localStorage.setItem('tb.dirty', JSON.stringify(Array.from(dirty)));
      localStorage.setItem('tb.meta', JSON.stringify(meta));
    } catch (e) {
      toast('Could not save on this device: ' + e.message);
    }
    if (NATIVE) snapshotSoon();
  }

  // The Android app's widget and morning notification read a copy of the tasks.
  let snapTimer = null;
  function snapshotSoon() {
    clearTimeout(snapTimer);
    snapTimer = setTimeout(() => {
      try { NATIVE.saveSnapshot(JSON.stringify(Array.from(tasks.values()).filter((t) => !t.deleted || dirty.has(t.id))), meta.server || '', meta.key || ''); } catch (e) { /* old app */ }
    }, 600);
  }

  const now = () => Date.now() + (meta.clockOffset || 0);
  const todayStr = () => P.ymd(new Date());
  const active = () => Array.from(tasks.values()).filter((t) => !t.deleted);
  const newer = (a, b) => a.updatedAt > b.updatedAt || (a.updatedAt === b.updatedAt && (a.device || '') > (b.device || ''));

  // ---------------------------------------------------------------- task operations
  function save(base, patch) {
    const prev = tasks.get(base.id);
    // An edit always beats the version it was made from, even if clocks differ a little.
    const ts = Math.max(Math.round(now()), prev ? prev.updatedAt + 1 : 0);
    const next = Object.assign({}, prev || base, patch, { updatedAt: ts, device: meta.deviceId });
    tasks.set(next.id, next);
    dirty.add(next.id);
    if (prev && next.repeat && next.due && !next.deleted) carryOn(prev, next, ts);
    persist();
    render();
    syncSoon();
    return next;
  }

  // A finished repeating task brings the next one; taken back, that one goes again. Its id follows from the series and
  // the day, so finishing the same task on two devices makes one new task and not two.
  function carryOn(prev, t, ts) {
    if ((prev.status === 'done') === (t.status === 'done')) return;
    const due = P.repeatAfter(t.repeat, t.due, todayStr() > t.due ? todayStr() : t.due);
    const has = (d) => tasks.get(t.id.split('~')[0] + '~' + d.replace(/-/g, ''));
    const put = (x) => { tasks.set(x.id, x); dirty.add(x.id); };
    if (t.status !== 'done') {
      const gone = prev.doneAt ? P.ymd(new Date(prev.doneAt)) : todayStr();
      const was = P.repeatAfter(t.repeat, t.due, gone > t.due ? gone : t.due), next = was && has(was);
      if (next && next.status === 'todo' && !next.deleted) put(Object.assign({}, next, { deleted: true, updatedAt: Math.max(ts, next.updatedAt + 1), device: meta.deviceId }));
      return;
    }
    if (!due) return;
    const old = has(due);
    if (old && !old.deleted) return;
    put({ id: t.id.split('~')[0] + '~' + due.replace(/-/g, ''), title: t.title, notes: t.notes || '', due, time: t.time, priority: t.priority, repeat: t.repeat,
      status: 'todo', startedAt: null, doneAt: null, createdAt: ts, updatedAt: Math.max(ts, old ? old.updatedAt + 1 : 0), deleted: false, device: meta.deviceId });
  }

  function createTask(fields) {
    const t = Object.assign({
      id: randomId(), title: '', notes: '', due: null, time: null, repeat: null, priority: 'normal', status: 'todo',
      startedAt: null, doneAt: null, createdAt: Math.round(now()), updatedAt: 0, deleted: false,
    }, fields);
    if (t.status === 'doing') t.startedAt = t.createdAt;
    return save(t, {});
  }

  function setStatus(id, status) {
    const t = tasks.get(id);
    if (!t) return;
    const patch = { status };
    if (status === 'doing') { if (t.status !== 'doing') patch.startedAt = Math.round(now()); patch.doneAt = null; }
    if (status === 'done') patch.doneAt = Math.round(now());
    if (status === 'todo') patch.doneAt = null;
    save(t, patch);
  }

  function removeTask(id, silent) {
    const t = tasks.get(id);
    if (!t) return;
    save(t, { deleted: true });
    if (!silent) toast(`Deleted “${t.title}”${t.repeat && t.status !== 'done' ? '. It will not come back' : ''}`, 6000, { label: 'Undo', fn: () => save(tasks.get(id), { deleted: false }) });
  }

  // ---------------------------------------------------------------- views
  const prioRank = (t) => (t.priority === 'high' ? 0 : 1);
  const byWhen = (a, b) => (a.due || '9999').localeCompare(b.due || '9999')
    || (a.time || '99:99').localeCompare(b.time || '99:99')
    || prioRank(a) - prioRank(b) || (a.createdAt || 0) - (b.createdAt || 0);

  function todayGroups() {
    const td = todayStr();
    const in7 = P.ymd(P.addDays(new Date(), 7));
    const list = active();
    const open = list.filter((t) => t.status !== 'done');
    const waiting = open.filter((t) => t.status !== 'doing');
    return [
      { title: 'In progress', cls: 'g-doing', items: open.filter((t) => t.status === 'doing').sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0)) },
      { title: 'Overdue', cls: 'g-overdue', items: waiting.filter((t) => t.due && t.due < td).sort(byWhen) },
      { title: 'Today', cls: 'g-today', items: waiting.filter((t) => t.due === td).sort(byWhen) },
      { title: 'Pending · no date', cls: 'g-pending', items: waiting.filter((t) => !t.due).sort(byWhen) },
      { title: 'Next 7 days', cls: 'g-soon', items: waiting.filter((t) => t.due > td && t.due <= in7).sort(byWhen) },
      { title: 'Done today', cls: 'g-done', items: list.filter((t) => t.status === 'done' && t.doneAt && P.ymd(new Date(t.doneAt)) === td).sort((a, b) => b.doneAt - a.doneAt) },
    ];
  }

  function allGroups() {
    const td = todayStr();
    const open = active().filter((t) => t.status !== 'done');
    const groups = [
      { title: 'In progress', cls: 'g-doing', items: open.filter((t) => t.status === 'doing').sort(byWhen) },
      { title: 'Overdue', cls: 'g-overdue', items: open.filter((t) => t.status !== 'doing' && t.due && t.due < td).sort(byWhen) },
    ];
    const byDate = new Map();
    open.filter((t) => t.status !== 'doing' && t.due && t.due >= td).sort(byWhen).forEach((t) => {
      if (!byDate.has(t.due)) byDate.set(t.due, []);
      byDate.get(t.due).push(t);
    });
    byDate.forEach((items, due) => groups.push({ title: P.formatDay(due), cls: due === td ? 'g-today' : '', items }));
    groups.push({ title: 'No date', cls: 'g-pending', items: open.filter((t) => t.status !== 'doing' && !t.due).sort(byWhen) });
    return groups;
  }

  function doneGroups() {
    const done = active().filter((t) => t.status === 'done').sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 300);
    return [{ title: 'Completed', cls: 'g-done', items: done }];
  }

  function sinceText(ms) {
    if (!ms) return '';
    const d = new Date(ms);
    const day = P.ymd(d);
    if (day === todayStr()) return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    return P.formatDay(day).toLowerCase().replace(/^(mon|tue|wed|thu|fri|sat|sun)/, (m) => m[0].toUpperCase() + m.slice(1));
  }

  function whenText(t) {
    if (!t.due && !t.time) return '';
    return [t.due ? P.formatDay(t.due) : '', t.time ? P.formatTime(t.time) : ''].filter(Boolean).join(' · ');
  }

  function taskHtml(t) {
    const td = todayStr();
    const overdue = t.status !== 'done' && t.due && t.due < td;
    const chips = [];
    if (t.status === 'doing') chips.push(`<span class="chip doing">In progress · since ${esc(sinceText(t.startedAt))}</span>`);
    if (t.due || t.time) chips.push(`<span class="chip${overdue ? ' overdue' : ''}${t.due === td ? ' today' : ''}">${esc(whenText(t))}</span>`);
    if (t.repeat && t.status !== 'done') chips.push(`<span class="chip">${esc(P.repeatText(t.repeat, t.due))}</span>`);
    if (t.priority === 'high') chips.push('<span class="chip high">High priority</span>');
    if (t.notes) chips.push('<span class="chip">Notes</span>');
    if (t.status === 'done' && t.doneAt) chips.push(`<span class="chip">Done ${esc(sinceText(t.doneAt))}</span>`);
    let action = '';
    if (t.status === 'todo') action = `<button class="act start" data-act="start" type="button" aria-label="Start “${esc(t.title)}”">${ICON.play}<span>Start</span></button>`;
    if (t.status === 'doing') action = `<button class="act pause" data-act="pause" type="button" aria-label="Pause “${esc(t.title)}”">${ICON.pause}<span>Pause</span></button>`;
    const done = t.status === 'done';
    return `<li class="task s-${t.status}${t.priority === 'high' ? ' is-high' : ''}${overdue ? ' is-overdue' : ''}" data-id="${esc(t.id)}">
      <button class="check" data-act="toggle" type="button" role="checkbox" aria-checked="${done}" aria-label="${done ? 'Mark not done' : 'Mark done'}: ${esc(t.title)}">${ICON.check}</button>
      <button class="body" data-act="edit" type="button"><span class="title">${esc(t.title)}</span>${chips.length ? `<span class="meta">${chips.join('')}</span>` : ''}</button>
      ${action}
    </li>`;
  }

  function emptyHtml(view) {
    const msg = {
      today: 'Nothing planned yet. Type below, or tap the mic and say something like <b>“Call the bank tomorrow at 11”</b>.',
      all: 'No open tasks. Nice!',
      done: 'Finished tasks show up here.',
    }[view];
    return `<div class="empty">${ICON.empty}<p>${msg}</p></div>`;
  }

  // ---------------------------------------------------------------- rendering
  function counts() {
    const td = todayStr();
    const open = active().filter((t) => t.status !== 'done');
    // Same split as the lists, the PC's brief and the phone notification: a task in progress
    // counts as "in progress" only, not also as due today / overdue / pending.
    const waiting = open.filter((t) => t.status !== 'doing');
    return {
      today: waiting.filter((t) => t.due === td).length,
      doing: open.filter((t) => t.status === 'doing').length,
      overdue: waiting.filter((t) => t.due && t.due < td).length,
      pending: waiting.filter((t) => !t.due).length,
      startedToday: active().filter((t) => t.startedAt && P.ymd(new Date(t.startedAt)) === td).length,
    };
  }

  function greeting() {
    const h = new Date().getHours();
    return h < 5 ? 'Working late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  }

  function plural(n, word) { return `${n} ${word}${n === 1 ? '' : 's'}`; }

  function nextUp() {
    const td = todayStr();
    const hm = new Date().toTimeString().slice(0, 5);
    const open = active().filter((t) => t.status === 'todo');
    return open.filter((t) => t.due === td && t.time && t.time >= hm).sort(byWhen)[0]
      || open.filter((t) => t.due && t.due < td).sort(byWhen)[0]
      || open.filter((t) => t.due === td).sort(byWhen)[0]
      || open.filter((t) => !t.due).sort(byWhen)[0];
  }

  function briefSentence(long) {
    const c = counts();
    if (!c.today && !c.doing && !c.overdue && !c.pending) return "You're all clear. Add what you want to get done today.";
    const parts = [];
    parts.push(c.today ? `${plural(c.today, 'task')} due today` : 'nothing due today');
    if (c.doing) parts.push(`${c.doing} in progress`);
    if (c.overdue) parts.push(`${c.overdue} overdue`);
    if (c.pending) parts.push(`${c.pending} pending with no date`);
    let s = 'You have ' + parts.slice(0, -1).join(', ') + (parts.length > 1 ? ' and ' : '') + parts[parts.length - 1] + '.';
    const n = nextUp();
    if (n) s += ` Next up: ${n.title}${n.time && n.due === todayStr() ? ' at ' + P.formatTime(n.time) : ''}.`;
    if (long) {
      const td = todayStr();
      const list = active().filter((t) => t.status !== 'done' && (t.due === td || t.status === 'doing')).sort(byWhen).slice(0, 6);
      if (list.length) s += ' Your list: ' + list.map((t) => t.title).join('; ') + '.';
    }
    return s;
  }

  function renderHero() {
    const c = counts();
    const h = new Date().getHours();
    $('#hero').classList.toggle('morning', h >= 5 && h < 12);
    $('#hello').textContent = greeting();
    $('#today-date').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    $('#summary').textContent = briefSentence(false);
    const tile = (n, label, cls, full) => `<div class="stat ${cls}${n ? ' has' : ''}" title="${n} ${full}"><b>${n}</b><span>${label}</span></div>`;
    $('#stats').innerHTML = tile(c.today, 'Today', 'st-today', 'due today') + tile(c.doing, 'Doing', 'st-doing', 'in progress')
      + tile(c.overdue, 'Overdue', 'st-overdue', 'overdue') + tile(c.pending, 'No date', 'st-pending', 'with no date');
  }

  function renderList() {
    $$('.tabs [role=tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === meta.view)));
    const groups = meta.view === 'all' ? allGroups() : meta.view === 'done' ? doneGroups() : todayGroups();
    const html = groups.filter((g) => g.items.length).map((g) => `
      <section class="group ${g.cls}">
        <h2 class="group-title">${esc(g.title)} <span class="count">${g.items.length}</span></h2>
        <ul class="tasks">${g.items.map(taskHtml).join('')}</ul>
      </section>`).join('');
    const hasOpen = groups.some((g) => g.items.length && g.cls !== 'g-done');
    $('#list').innerHTML = (meta.view === 'today' && !hasOpen ? emptyHtml('today') : '') + (html || (meta.view !== 'today' ? emptyHtml(meta.view) : ''));
  }

  let syncState = 'idle';
  let lastError = '';
  function ago(ms) {
    if (!ms) return 'never';
    const s = Math.round((Date.now() - ms) / 1000);
    if (s < 45) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    return new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  function renderPill() {
    const n = dirty.size;
    const map = {
      idle: ['busy', 'Starting…'],
      syncing: ['busy', 'Syncing…'],
      ok: ['ok', n ? `${n} to sync` : 'Synced ' + ago(meta.lastSyncAt)],
      offline: ['off', n ? `Offline · ${n} saved here` : 'Offline · saved here'],
      badkey: ['bad', 'Pair again'],
      unpaired: ['idle', 'This device only'],
    };
    const [cls, text] = map[syncState] || map.idle;
    const pill = $('#sync-pill');
    pill.className = 'pill ' + cls;
    $('.pill-text', pill).textContent = text;
    pill.title = syncDetail();
  }
  function syncDetail() {
    if (syncState === 'ok') return `Synced with your PC ${ago(meta.lastSyncAt)}.`;
    if (syncState === 'offline') return `${lastError || "Can't reach your PC"}. Everything is saved on this device and will sync automatically when it's on the same Wi-Fi/network as your PC.`;
    if (syncState === 'badkey') return 'Your PC did not accept this pairing code. Enter the current code from the PC (Settings → Connect phone).';
    if (syncState === 'unpaired') return 'Not connected to a PC yet - tasks are only on this device.';
    return 'Connecting to your PC…';
  }

  // ---------------------------------------------------------------- finding each other (phone <-> PC)
  // Android app: PCs found on this Wi-Fi (Nearby.java looks for them while this page asks it to).
  let pcs = [];
  let otherPcs = false;      // the paired PC is gone, but another (or a reinstalled) one answers
  let nearbyOn = false;
  let blockedPc = '';        // found, but its firewall doesn't let this phone in
  const num = (n) => `<span class="match-no">${esc(n)}</span>`;
  const NEAR_PHONE = {
    found: () => 'Getting ready…',
    available: (p) => `Is this your PC? Its screen shows the number ${num(p.number)} too.`,
    waiting: (p) => `Now press <b>Connect</b> on the PC. It shows the number ${num(p.number)}.`,
    approved: (p) => `The PC is ready. Its screen shows the number ${num(p.number)}.`,
    declined: () => 'Somebody pressed “Not now” on the PC.',
    blocked: () => 'Found, but Windows Firewall on it keeps this phone out. On the PC, open Task String and press “Let my phone in”.',
  };
  function renderPcs() {
    $('#pair-auto-msg').textContent = pcs.length
      ? (pcs.length === 1 ? 'Found your PC on this Wi-Fi.' : 'Found these PCs on this Wi-Fi.')
      : 'Looking for your PC… Keep Task String running on it, and join the same Wi-Fi with this phone.';
    $('#pc-list').innerHTML = pcs.map((p) => {
      const button = p.want ? '' : { available: 'Connect', approved: 'Connect', declined: 'Try again' }[p.state] || '';
      return `<li class="near"><p class="who"><b>${esc(p.name)}</b><span>${(NEAR_PHONE[p.state] || NEAR_PHONE.found)(p)}</span></p>`
        + (button ? `<button class="btn primary" type="button" data-pc="${esc(p.id)}">${button}</button>` : '') + '</li>';
    }).join('');
  }
  $('#pc-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pc]');
    if (!b) return;
    b.disabled = true;
    NATIVE.nearbyConnect(b.dataset.pc);
  });
  nativeEvents.nearby = (r) => {
    pcs = r.pcs || [];
    renderPcs();
    if (blockedPc && pcs.some((p) => p.name === blockedPc && p.state !== 'blocked')) { blockedPc = ''; sync(); } // the firewall lets us in now
  };
  function lookForPcs(on) {
    if (!NATIVE || !NATIVE.nearby || on === nearbyOn) return;
    nearbyOn = on;
    pcs = [];
    renderPcs();
    NATIVE.nearby(on);
  }

  // The paired PC doesn't answer. Often it only got a new address from the router: look for it.
  let lastRefind = 0;
  async function refind() {
    if (!NATIVE || !NATIVE.refind || Date.now() - lastRefind < 20000) return;
    lastRefind = Date.now();
    const r = await nativeCall('refind');
    blockedPc = r.found && r.blocked ? r.name : '';
    otherPcs = !r.found && r.others > 0;
    if (r.server && syncState !== 'ok') {
      meta.server = r.server;
      persist();
      sync();
    }
    render();
  }

  // PC: phones that were found, who is connected, and whether the firewall lets phones in.
  let near = { phones: [], devices: [], firewall: 'unknown' };
  let nearShown = '';
  let fwBusy = false;
  const NEAR_PC = {
    available: (p) => `This phone is on your Wi-Fi. Its screen shows the number ${num(p.code)}.`,
    waiting: (p) => `This phone wants to connect. Its screen shows the number ${num(p.code)}.`,
    approved: (p) => `Now tap <b>Connect</b> on the phone. It shows the number ${num(p.code)}.`,
    connected: () => 'Connected. Your tasks now stay in sync on both.',
  };
  async function pollNearby() {
    if (!isLocalPC || meta.server || document.hidden) return;
    try {
      const r = await fetchT('/api/nearby', {}, 3000);
      if (!r.ok) return;
      near = await r.json();
      renderNearby();
    } catch (e) { // Task String isn't running on this PC: nobody can connect now
      near = Object.assign({}, near, { phones: [], devices: near.devices.map((d) => Object.assign({}, d, { online: false })) });
      renderNearby();
    }
  }
  function renderNearby() {
    const shut = near.firewall === 'missing' || near.firewall === 'blocked';
    const rows = near.phones.map((p) => `<li class="near"><p class="who"><b>${esc(p.name)}</b><span>${NEAR_PC[p.state](p)}</span></p>`
      + (p.state === 'available' || p.state === 'waiting'
        ? `<button class="btn primary" type="button" data-yes="${esc(p.id)}">Connect</button><button class="btn" type="button" data-no="${esc(p.id)}">Not now</button>` : '')
      + '</li>');
    if (shut) {
      rows.push(`<li class="near"><p class="who"><b>Windows is keeping your phone out</b><span>Windows Firewall needs one permission before your phone can reach this PC. Only devices on the same network get in.</span></p>
        <button class="btn primary" type="button" data-fw ${fwBusy ? 'disabled' : ''}>Let my phone in</button></li>`);
    }
    const html = rows.length ? `<ul class="near-list">${rows.join('')}</ul>` : '';
    if (html !== nearShown) {
      nearShown = html;
      $('#nearby-card').innerHTML = html;
      $('#nearby-card').hidden = !html;
    }
    const when = (s) => { const d = new Date(s * 1000); return (P.ymd(d) === todayStr() ? 'at ' : 'on ' + P.formatDay(P.ymd(d)) + ' at ')
      + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
    const el = $('#devices');
    el.hidden = false;
    el.innerHTML = near.devices.length
      ? near.devices.slice(0, 3).map((d) => `<span class="dot ${d.online ? 'ok' : ''}"></span>${esc(d.name)} · ${d.online ? 'connected' : 'last synced ' + esc(when(d.lastSeen))}`).join('<br>')
      : 'No phone connected yet. Open the TaskBridge app on your phone (same Wi-Fi) and it shows up here.';
  }
  $('#nearby-card').addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const post = (url, body, ms) => fetchT(url, { method: 'POST', body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', 'X-TaskBridge-Key': meta.key } }, ms);
    b.disabled = true;
    try {
      if ('fw' in b.dataset) {
        fwBusy = true;
        const r = await (await post('/api/firewall', {}, 60000)).json();
        toast(r.firewall === 'ok' ? 'Done. Your phone can reach this PC now.' : 'Windows did not add the permission. Press the button again and choose Yes.', 8000);
      } else {
        await post('/api/nearby/answer', { id: b.dataset.yes || b.dataset.no, accept: 'yes' in b.dataset }, 5000);
      }
    } catch (err) { toast('Task String on this PC did not answer. Try again.'); }
    fwBusy = false;
    nearShown = '';
    pollNearby();
  });

  function renderPairCard() {
    const card = $('#pair-card');
    const need = !isLocalPC && (syncState === 'badkey' || (!meta.key && !meta.pairDismissed) || ((otherPcs || blockedPc) && syncState === 'offline'));
    card.hidden = !need;
    const auto = !!(NATIVE && NATIVE.nearby);
    $('#pair-auto').hidden = !auto;
    const manual = $('#pair-manual');
    if (auto && manual.classList.contains('only')) { manual.classList.remove('only'); manual.open = false; }
    lookForPcs(need && auto);
    $('#pair-host').hidden = !NATIVE;
    if (need) {
      $('#pair-msg').textContent = syncState === 'badkey'
        ? 'Your PC did not accept the saved pairing code (maybe it was changed). Enter the code shown on your PC.'
        : NATIVE
          ? 'Type the PC address and pairing code from Task String → Settings → Connect your phone on the PC. Or scan the QR code there with this phone\'s camera.'
          : 'Enter the pairing code shown on your PC (Task String → Settings → Connect phone).';
      if (NATIVE && meta.server && !$('#pair-host').value) {
        try { $('#pair-host').value = new URL(meta.server).hostname; } catch (e) { /* ignore */ }
      }
    }
  }

  function render() {
    renderHero();
    renderList();
    renderPill();
    renderPairCard();
  }

  // ---------------------------------------------------------------- toast
  let toastTimer = null;
  function toast(msg, ms, action) {
    const el = $('#toast');
    el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
    if (action) $('button', el).onclick = () => { action.fn(); hideToast(); };
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, ms || 4000);
  }
  function hideToast() {
    const el = $('#toast');
    el.classList.remove('show');
    setTimeout(() => { if (!el.classList.contains('show')) el.hidden = true; }, 250);
  }

  // ---------------------------------------------------------------- sync
  const base = () => (meta.server || (NATIVE ? '' : location.origin)).replace(/\/+$/, '');

  async function nativeFetch(url, opts, ms) {
    let timer;
    const late = new Promise((_, reject) => {
      timer = setTimeout(() => { const e = new Error('timeout'); e.name = 'AbortError'; reject(e); }, ms + 2000);
    });
    try {
      const r = await Promise.race([nativeCall('http', (opts.method || 'GET').toUpperCase(), url,
        JSON.stringify(opts.headers || {}), opts.body || '', ms), late]);
      if (r.error) {
        const e = new Error(r.error);
        if (r.error === 'timeout') e.name = 'AbortError';
        e.userMessage = r.message;
        throw e;
      }
      return { ok: r.status >= 200 && r.status < 300, status: r.status,
        json: async () => JSON.parse(r.body || 'null'), text: async () => r.body || '' };
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchT(url, opts, ms) {
    if (NATIVE) return nativeFetch(url, opts || {}, ms || 6000);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms || 6000);
    try {
      return await fetch(url, Object.assign({ cache: 'no-store' }, opts || {}, { signal: ctl.signal }));
    } finally {
      clearTimeout(timer);
    }
  }

  let pairInfo = null;
  async function autoPairLocal() {
    if (!isLocalPC || meta.server) return false;
    try {
      const r = await fetchT('/api/pairinfo', {}, 3000);
      if (!r.ok) return false;
      pairInfo = await r.json();
      if (normKey(pairInfo.key) !== normKey(meta.key)) {
        meta.key = prettyKey(pairInfo.key);
        persist();
        return true;
      }
    } catch (e) { /* hub not running: work offline */ }
    return false;
  }

  function applyRemote(list) {
    let changed = false;
    for (const t of list) {
      if (!t || !t.id) continue;
      const cur = tasks.get(t.id);
      if (!cur || newer(t, cur)) {
        tasks.set(t.id, t);
        dirty.delete(t.id);
        changed = true;
      }
    }
    return changed;
  }

  let syncing = false;
  let syncAgain = false;
  let syncTimer = null;
  function syncSoon() { clearTimeout(syncTimer); syncTimer = setTimeout(sync, 400); }

  // After a failed sync, retry soon (3 s, then 10 s) before falling back to the 30 s rhythm:
  // right after unlocking, a phone's Wi-Fi often needs a few seconds to reconnect.
  let failStreak = 0, lastFailAt = 0, retryTimer = null;
  function retrySoon() {
    if (Date.now() - lastFailAt > 60000) failStreak = 0;
    lastFailAt = Date.now();
    failStreak++;
    clearTimeout(retryTimer);
    if (failStreak <= 2) retryTimer = setTimeout(() => { if (!document.hidden) sync(); }, failStreak === 1 ? 3000 : 10000);
  }

  async function sync() {
    if (!meta.key || (NATIVE && !meta.server)) { syncState = 'unpaired'; renderPill(); renderPairCard(); return; }
    if (syncing) { syncAgain = true; return; }
    syncing = true;
    if (syncState !== 'ok') { syncState = 'syncing'; renderPill(); }
    const changes = Array.from(dirty).map((id) => tasks.get(id)).filter(Boolean);
    const sent = new Map(changes.map((t) => [t.id, t.updatedAt]));
    const t0 = Date.now();
    try {
      const r = await fetchT(base() + '/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-TaskBridge-Key': meta.key },
        // The PC shows which phones are connected. (Its own page doesn't count as one.)
        body: JSON.stringify({ deviceId: meta.deviceId, deviceName: isLocalPC ? undefined : meta.deviceName, epoch: meta.epoch, since: meta.lastSeq, changes }),
      }, 8000);
      if (r.status === 401) {
        if (await autoPairLocal()) syncAgain = true;
        else { syncState = 'badkey'; lastError = 'Pairing code not accepted'; }
        return;
      }
      if (!r.ok) throw new Error('Your PC answered with an error (' + r.status + ')');
      const data = await r.json();
      const t1 = Date.now();
      if (typeof data.serverTime === 'number' && t1 - t0 < 3000) meta.clockOffset = Math.round(data.serverTime - (t0 + t1) / 2);
      const epochChanged = !!meta.epoch && data.epoch !== meta.epoch;
      const changed = applyRemote(data.tasks || []);
      sent.forEach((v, id) => { const cur = tasks.get(id); if (cur && cur.updatedAt === v) dirty.delete(id); });
      if (epochChanged) {
        // The PC's data was reset or replaced: send it everything this device knows.
        tasks.forEach((t, id) => dirty.add(id));
        syncAgain = true;
      }
      meta.epoch = data.epoch;
      meta.lastSeq = data.seq;
      meta.lastSyncAt = Date.now();
      syncState = 'ok';
      lastError = '';
      failStreak = 0;
      blockedPc = '';
      otherPcs = false;
      if (changed || sent.size || epochChanged) persist(); else saveMeta();
      if (changed) render();
      if (NATIVE && Date.now() - nativeCfgAt > 3600e3) {
        nativeCfgAt = Date.now();
        serverConfig().then(nativeBriefConfig).catch(() => { nativeCfgAt = 0; });
      }
    } catch (e) {
      syncState = 'offline';
      retrySoon();
      if (e.message === 'untrusted') otherPcs = true; // e.g. Task String was installed anew on the PC
      refind();
      lastError = blockedPc ? `Windows Firewall on ${blockedPc} keeps this phone out. Open Task String on the PC and press “Let my phone in”.` : e.userMessage || (e.name === 'AbortError' ? 'Your PC did not answer in time' : (/error \(/.test(e.message) ? e.message : "Can't reach your PC"));
    } finally {
      syncing = false;
      renderPill();
      renderPairCard();
      if (syncAgain) { syncAgain = false; setTimeout(sync, 300); }
    }
  }

  // ---------------------------------------------------------------- composer + voice
  const input = $('#new-task');
  const preview = $('#preview');
  if (window.matchMedia('(max-width: 560px)').matches) input.placeholder = 'Type a task or tap the mic…';
  const PLACEHOLDER = input.placeholder;

  function updatePreview() { const v = input.value.trim(); showPreview(preview, v ? P.parseTask(v, new Date()) : null); }
  function showPreview(preview, p, always) {
    if (!p) { preview.innerHTML = ''; preview.classList.remove('on'); return; }
    const chips = [];
    if (p.due || p.time) chips.push(`<span class="chip today">${esc(whenText(p))}</span>`);
    if (p.repeat) chips.push(`<span class="chip">${esc(P.repeatText(p.repeat, p.due))}</span>`);
    if (p.priority === 'high') chips.push('<span class="chip high">High priority</span>');
    if (p.status === 'doing') chips.push('<span class="chip doing">Starts now</span>');
    preview.innerHTML = chips.length || always ? `<span class="pv-title">${esc(p.title)}</span>${chips.join('')}` : '';
    preview.classList.toggle('on', chips.length > 0 || !!always);
  }

  function addFromText(text) { addTask(P.parseTask(text, new Date())); }
  function addTask(p) {
    const t = createTask({ title: p.title.slice(0, 500), notes: (p.notes || '').slice(0, 5000), due: p.due, time: p.time, repeat: p.repeat || null, priority: p.priority, status: p.status });
    input.value = '';
    updatePreview();
    if (meta.view === 'done') { meta.view = 'today'; persist(); render(); }
    const when = whenText(t);
    const again = P.repeatText(t.repeat, t.due);
    toast(`Added “${t.title}”${when ? ' · ' + when : ''}${again ? ' · ' + again : ''}`, 5000, { label: 'Undo', fn: () => removeTask(t.id, true) });
  }

  $('#composer').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = input.value.trim();
    if (v) addFromText(v);
    else input.focus();
  });
  input.addEventListener('input', updatePreview);

  let rec = null;
  let listening = false;
  function renderMic() {
    const b = $('#mic');
    b.innerHTML = listening ? ICON.stop : ICON.mic;
    b.classList.toggle('listening', listening);
    b.setAttribute('aria-label', listening ? 'Stop listening' : 'Add a task by voice');
    input.placeholder = listening ? 'Listening… say your task' : PLACEHOLDER;
  }
  function voiceHelp(code) {
    const kb = ' Tip: tap the text box and use the microphone key on your phone keyboard; it works everywhere.';
    return ({
      unsupported: "This browser doesn't have built-in voice input." + kb,
      insecure: 'The mic button needs the secure (https) address of the app.' + kb,
      'not-allowed': 'Microphone access is blocked for this app. Allow it in the browser/site settings and try again.',
      'service-not-allowed': 'Voice input is turned off in this browser.' + kb,
      network: "Voice recognition in this browser needs internet. You're offline." + kb,
      'no-speech': "I didn't hear anything. Tap the mic and try again.",
      'audio-capture': 'No microphone was found.',
      'language-not-supported': 'That voice language is not available here. Change it in Settings.',
    })[code] || ('Voice input stopped (' + code + ').');
  }
  // Voice notes: the app hears them itself, without internet (voice.js). Other languages, and phones that are too
  // old for it, use the phone's own voice typing.
  const vDlg = $('#voice-dialog');
  let ear = null, asking = false;
  $('#v-meter').innerHTML = '<i></i>'.repeat(25);
  const bars = [...$('#v-meter').children];
  const levels = bars.map(() => 0);
  let shared = null; // what another app gave us, while the same sheet asks about it
  const heardTask = () => (shared ? VoiceNote.fromShare($('#v-text').value, shared.link, P.parseTask, new Date())
    : VoiceNote.toTask($('#v-text').value, P.parseTask, new Date()));
  function voiceStage(stage) { // listening, reading, heard
    vDlg.dataset.stage = stage;
    $('#v-title').textContent = stage === 'listening' ? 'Listening' : stage === 'reading' ? 'One moment' : 'New task';
    $('#v-live').hidden = stage === 'heard' || !$('#v-live').textContent;
    $('#v-hint').hidden = stage !== 'listening' || !$('#v-live').hidden;
    $('#v-meter').hidden = stage !== 'listening';
    $('#v-meter').style.display = stage === 'listening' ? '' : 'none';
    $('#v-edit').hidden = stage !== 'heard';
    $('#v-again').hidden = stage !== 'heard' || !!shared;
    $('#v-label').textContent = shared ? 'What was shared' : 'What I heard';
    $('#v-ok').textContent = stage === 'heard' ? 'Add task' : 'Done';
    $('#v-ok').disabled = stage === 'reading';
    if (stage !== 'heard') showPreview($('#v-preview'), null);
  }
  async function hearNote() {
    if (ear || asking) return;
    asking = true;
    const mic = await nativeCall('mic');
    asking = false;
    if (!mic.ok) { toast(mic.message || voiceHelp('not-allowed'), 9000); return; }
    const live = $('#v-live');
    live.textContent = '';
    voiceStage('listening');
    if (!vDlg.open) vDlg.showModal();
    $('#v-ok').focus();
    ear = VoiceNote.listen(meta.voiceLang, {
      text(all, sure) {
        live.textContent = sure;
        const rest = document.createElement('span');
        rest.textContent = all.slice(sure.length);
        live.append(rest);
        if (vDlg.dataset.stage === 'listening') voiceStage('listening');
      },
      level(v) { levels.push(v); levels.shift(); bars.forEach((b, i) => { b.style.transform = `scaleY(${Math.max(0.08, levels[i])})`; }); },
      behind() { $('#v-hint').textContent = 'Keep talking. The words appear when you are done.'; $('#v-hint').hidden = false; },
      done(text) {
        ear = null;
        $('#v-text').value = text;
        voiceStage('heard');
        showPreview($('#v-preview'), heardTask());
      },
      fail(code, why) {
        ear = null;
        vDlg.close();
        toast(code === 'engine' || code === 'mic' ? `Voice did not start${why ? ' (' + why + ')' : ''}. Try again, or use the microphone key on your keyboard.` : voiceHelp(code), 8000);
      },
    });
  }
  $('#v-ok').addEventListener('click', () => {
    if (vDlg.dataset.stage === 'listening') { if (ear) { voiceStage('reading'); ear.finish(); } return; }
    if (vDlg.dataset.stage !== 'heard' || !$('#v-text').value.trim()) return;
    const task = heardTask();
    vDlg.close();
    addTask(task);
  });
  $('#v-again').addEventListener('click', hearNote);
  $('#v-close').addEventListener('click', () => vDlg.close());
  $('#v-text').addEventListener('input', () => showPreview($('#v-preview'), $('#v-text').value.trim() ? heardTask() : null, !!shared));
  vDlg.addEventListener('close', () => { if (ear) { ear.cancel(); ear = null; } shared = null; });

  // Something shared from another app: look at it first, then add it. One at a time, and never over an open window.
  const shares = [];
  function nextShare() {
    if (!shares.length || document.querySelector('dialog[open]')) return;
    const s = shares.shift(), text = String(s.text || '').trim(), about = String(s.subject || '').trim();
    if (!text && !about) { nextShare(); return; }
    shared = { link: !!text && !VoiceNote.words(text) };
    $('#v-text').value = (about && !text.includes(about) ? about + '\n' + text : text).trim().slice(0, 5000);
    voiceStage('heard');
    showPreview($('#v-preview'), heardTask(), true);
    vDlg.showModal();
    $('#v-ok').focus();
  }
  $$('dialog').forEach((d) => d.addEventListener('close', () => setTimeout(nextShare, 0)));
  document.addEventListener('visibilitychange', () => { if (document.hidden && ear && vDlg.dataset.stage === 'listening') { voiceStage('reading'); ear.finish(); } });

  async function nativeVoice() {
    if (nativeInfo.voice && VoiceNote.can(meta.voiceLang)) { hearNote(); return; }
    if (listening) return;
    listening = true;
    renderMic();
    const r = await nativeCall('voice', meta.voiceLang || '');
    listening = false;
    renderMic();
    if (r.text) addFromText(r.text);
    else if (r.message) toast(r.message, 8000);
  }
  function startVoice() {
    if (NATIVE) { nativeVoice(); return; }
    if (listening && rec) { rec.stop(); return; }
    if (!SR) { toast(voiceHelp('unsupported'), 9000); input.focus(); return; }
    if (!window.isSecureContext) { toast(voiceHelp('insecure'), 9000); input.focus(); return; }
    rec = new SR();
    rec.lang = meta.voiceLang || navigator.language || 'en-US';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    let finalText = '';
    let interimText = '';
    let error = null;
    rec.onstart = () => { listening = true; renderMic(); };
    rec.onresult = (e) => {
      finalText = ''; interimText = '';
      for (let i = 0; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript;
        else interimText += e.results[i][0].transcript;
      }
      input.value = (finalText + ' ' + interimText).trim();
      updatePreview();
    };
    rec.onerror = (e) => { error = e.error; };
    rec.onend = () => {
      listening = false;
      renderMic();
      const text = (finalText || interimText).trim();
      if (text) addFromText(text);
      else if (error && error !== 'aborted') toast(voiceHelp(error), 8000);
    };
    try { rec.start(); } catch (err) { listening = false; renderMic(); toast(voiceHelp('unsupported'), 8000); }
  }
  $('#mic').addEventListener('click', startVoice);

  // read the day aloud
  $('#read-day').addEventListener('click', () => {
    if (NATIVE) { NATIVE.speak(greeting() + '. ' + briefSentence(true), meta.voiceLang || ''); return; }
    if (!('speechSynthesis' in window)) { toast("This browser can't read aloud."); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(greeting() + '. ' + briefSentence(true));
    if (meta.voiceLang) u.lang = meta.voiceLang;
    speechSynthesis.speak(u);
  });

  // ---------------------------------------------------------------- list interactions
  $('#list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    const li = e.target.closest('.task');
    if (!btn || !li) return;
    const id = li.dataset.id;
    const t = tasks.get(id);
    if (!t) return;
    const act = btn.dataset.act;
    if (act === 'toggle') {
      if (t.status === 'done') setStatus(id, 'todo');
      else {
        setStatus(id, 'done');
        toast(`Done: “${t.title}”`, 4000, { label: 'Undo', fn: () => setStatus(id, t.status) });
      }
    } else if (act === 'start') setStatus(id, 'doing');
    else if (act === 'pause') setStatus(id, 'todo');
    else if (act === 'edit') openEdit(id);
  });

  $$('.tabs [role=tab]').forEach((b) => b.addEventListener('click', () => {
    meta.view = b.dataset.view;
    persist();
    renderList();
  }));

  // ---------------------------------------------------------------- edit dialog
  const editDlg = $('#edit-dialog');
  let editingId = null;
  function setSeg(sel, v) { $$(sel + ' button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v))); }
  function getSeg(sel) { const b = $(sel + ' button[aria-pressed="true"]'); return b ? b.dataset.v : null; }
  $$('.seg').forEach((seg) => seg.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) setSeg('#' + seg.id, b.dataset.v);
  }));
  function openEdit(id) {
    const t = tasks.get(id);
    if (!t) return;
    editingId = id;
    $('#e-title').value = t.title;
    $('#e-notes').value = t.notes || '';
    $('#e-due').value = t.due || '';
    $('#e-time').value = t.time || '';
    const rep = (t.repeat || '').replace(/^(\d+[my])\d+$/, '$1');
    const usual = [['', 'Never'], ['1d', 'Every day'], ['w12345', 'Every weekday'], ['1w', 'Every week'], ['2w', 'Every 2 weeks'], ['1m', 'Every month'], ['1y', 'Every year']];
    if (!usual.some(([v]) => v === rep)) usual.push([rep, P.repeatText(t.repeat, t.due)]);
    $('#e-repeat').innerHTML = usual.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
    $('#e-repeat').value = rep;
    showLinks();
    setSeg('#e-priority', t.priority);
    setSeg('#e-status', t.status);
    editDlg.returnValue = '';
    editDlg.showModal();
  }
  // Links in the notes can be opened from here.
  function showLinks() {
    const links = [...new Set($('#e-notes').value.match(/https?:\/\/[^\s<>"]+/g) || [])].slice(0, 3).map((u) => u.replace(/[).,;!?]+$/, ''));
    $('#e-links').hidden = !links.length;
    $('#e-links').innerHTML = links.map((u) => {
      let host = u;
      try { host = new URL(u).hostname.replace(/^www\./, ''); } catch (e) { /* shown as it is */ }
      return `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">Open ${esc(host)}</a>`;
    }).join('');
  }
  $('#e-notes').addEventListener('input', showLinks);
  editDlg.addEventListener('close', () => {
    const t = tasks.get(editingId);
    if (editDlg.returnValue !== 'save' || !t) return;
    const title = $('#e-title').value.replace(/\s+/g, ' ').trim();
    if (!title) return;
    const status = getSeg('#e-status') || t.status;
    const patch = {
      title, notes: $('#e-notes').value.trim(), due: $('#e-due').value || null, time: $('#e-time').value || null,
      priority: getSeg('#e-priority') || 'normal', status, repeat: $('#e-repeat').value || null,
    };
    if (patch.repeat) {
      if (!patch.due) patch.due = todayStr();
      if (patch.repeat === (t.repeat || '').replace(/^(\d+[my])\d+$/, '$1') && patch.due === t.due) patch.repeat = t.repeat; // still on the 31st
      else if (/[my]$/.test(patch.repeat)) patch.repeat += +patch.due.slice(8);
    }
    if (status !== t.status) {
      if (status === 'doing') { patch.startedAt = Math.round(now()); patch.doneAt = null; }
      if (status === 'done') patch.doneAt = Math.round(now());
      if (status === 'todo') patch.doneAt = null;
    }
    save(t, patch);
  });
  $('#e-delete').addEventListener('click', () => {
    editDlg.close('');
    removeTask(editingId);
  });

  // ---------------------------------------------------------------- settings dialog
  const setDlg = $('#settings-dialog');
  const LANGS = [['', 'Same as this device'], ['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['en-IN', 'English (India)'],
    ['hi-IN', 'Hindi'], ['pa-IN', 'Punjabi'], ['ur-PK', 'Urdu'], ['bn-IN', 'Bengali'], ['ta-IN', 'Tamil'], ['te-IN', 'Telugu'],
    ['mr-IN', 'Marathi'], ['gu-IN', 'Gujarati'], ['es-ES', 'Spanish'], ['fr-FR', 'French'], ['de-DE', 'German'],
    ['pt-BR', 'Portuguese (Brazil)'], ['ar-SA', 'Arabic'], ['zh-CN', 'Chinese'], ['ja-JP', 'Japanese']];
  $('#s-lang').innerHTML = LANGS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');

  function renderQR(url) {
    try {
      const qr = window.qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      $('#qr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    } catch (e) {
      $('#qr').textContent = url;
    }
  }

  async function fillConnectBlock() {
    const block = $('#connect-block');
    block.hidden = !isLocalPC;
    if (!isLocalPC) return;
    await autoPairLocal();
    if (!pairInfo) {
      $('#qr').innerHTML = '<p class="muted small">Start the Task String hub on this PC to connect a phone.</p>';
      return;
    }
    $('#s-key-show').textContent = pairInfo.key;
    const sel = $('#s-ip');
    const addrs = pairInfo.addresses || [];
    sel.innerHTML = addrs.map((a, i) => `<option value="${i}">${esc(a.ip)}</option>`).join('') || '<option>no network</option>';
    const show = () => { const a = addrs[+sel.value || 0]; if (a) renderQR(a.setupUrl); };
    sel.onchange = show;
    if (addrs.length) show();
    else $('#qr').innerHTML = '<p class="muted small">This PC is not on a Wi-Fi/LAN network right now.</p>';
    $('#s-https-note').textContent = pairInfo.https
      ? `Secure mode is on. Your phone will use https://${addrs[0] ? addrs[0].ip : 'this-pc'}:${pairInfo.httpsPort}`
      : 'Secure (https) mode is off, so the phone will use basic mode: no offline start and no mic button (keyboard mic still works).';
  }

  async function serverConfig(method, body) {
    const r = await fetchT(base() + '/api/config', {
      method: method || 'GET',
      headers: { 'Content-Type': 'application/json', 'X-TaskBridge-Key': meta.key },
      body: body ? JSON.stringify(body) : undefined,
    }, 5000);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  const CFG_FIELDS = ['digestTime', 'openOnSignIn', 'digestEnabled', 'openDashboardAtDigest', 'ntfyUrl', 'remindTimedTasks'];
  async function fillBriefBlock() {
    const block = $('#brief-block');
    const fields = CFG_FIELDS.map((k) => $('#c-' + k));
    try {
      const c = await serverConfig();
      fields.forEach((el) => {
        const k = el.id.slice(2);
        if (el.type === 'checkbox') el.checked = !!c[k];
        else el.value = c[k] == null ? '' : c[k];
        el.disabled = false;
      });
      $('#c-test').disabled = false;
      $('#brief-note').textContent = 'Saved on your PC. The brief goes out once a day at this time (if the PC is on).';
      nativeBriefConfig(c);
      block.classList.remove('disabled');
    } catch (e) {
      fields.forEach((el) => { el.disabled = true; });
      $('#c-test').disabled = true;
      $('#brief-note').textContent = 'Connect to your PC to change these.';
      block.classList.add('disabled');
    }
    if (!$('#c-ntfyUrl').value) $('#c-ntfyUrl').placeholder = 'https://ntfy.sh/taskbridge-' + randomId().slice(0, 10);
  }

  let nativeCfgAt = 0;
  let nativeInfo = {};
  function nativeBriefConfig(c) {
    if (NATIVE && c) NATIVE.setBrief(!!c.digestEnabled, c.digestTime || '10:00');
  }

  function fillSyncBlock() {
    $('#s-sync-status').innerHTML = `<span class="dot ${$('#sync-pill').className.split(' ')[1] || ''}"></span> ${esc(syncDetail())}`
      + (dirty.size ? ` <b>${dirty.size} change${dirty.size === 1 ? '' : 's'} waiting.</b>` : '');
    $('#s-key').value = meta.key ? prettyKey(meta.key) : '';
    $('#s-server').value = meta.server || '';
    $('#s-server').placeholder = NATIVE ? 'e.g. https://192.168.1.20:8766' : 'Automatic (' + location.host + ')';
  }

  async function openSettings() {
    $('#s-name').value = meta.deviceName;
    $('#s-lang').value = meta.voiceLang || '';
    $('#n-brief-row').hidden = !NATIVE;
    $('#n-remind-row').hidden = !NATIVE || !NATIVE.setRemind;
    if (NATIVE) $('#n-remind').checked = nativeInfo.remind !== false;
    if (NATIVE) $('#n-brief').checked = nativeInfo.localBrief !== false;
    $('#s-voice-note').textContent = NATIVE
      ? (nativeInfo.voice ? 'English, Spanish, Italian and Portuguese are understood on this phone itself, without internet. Other languages use your phone’s own voice typing. ' : "Voice uses your phone's speech recognition. ") + 'Dates and times are understood in English.'
      : !SR
      ? 'This browser has no built-in voice input. Use the microphone key on your keyboard instead.'
      : !window.isSecureContext
        ? 'The mic button needs the secure (https) address. The keyboard microphone works anyway.'
        : 'Voice works best online (Chrome uses Google speech, Safari uses Apple speech). Dates and times are understood in English.';
    fillSyncBlock();
    setDlg.showModal();
    fillConnectBlock();
    fillBriefBlock();
  }

  $('#settings-btn').innerHTML = ICON.settings;
  $('#settings-btn').addEventListener('click', openSettings);
  $$('.close').forEach((b) => { b.innerHTML = ICON.close; });
  $('#s-close').addEventListener('click', () => setDlg.close());
  setDlg.addEventListener('click', (e) => { if (e.target === setDlg) setDlg.close(); });
  editDlg.addEventListener('click', (e) => { if (e.target === editDlg) editDlg.close(''); });

  $('#s-name').addEventListener('change', (e) => { meta.deviceName = e.target.value.trim() || nativeInfo.deviceName || guessDeviceName(); persist(); tellDevice(); });
  $('#s-lang').addEventListener('change', (e) => { meta.voiceLang = e.target.value; persist(); });
  $('#s-key').addEventListener('change', (e) => {
    const k = normKey(e.target.value);
    meta.key = k ? prettyKey(k) : '';
    if (!k && NATIVE && NATIVE.forget) NATIVE.forget();
    meta.pairDismissed = false;
    persist();
    updateManifestLink();
    sync().then(fillSyncBlock);
  });
  $('#s-server').addEventListener('change', (e) => {
    let v = e.target.value.trim().replace(/\/+$/, '');
    if (v && !/^https?:\/\//i.test(v)) v = 'https://' + v;
    meta.server = v;
    persist();
    sync().then(() => { fillSyncBlock(); fillBriefBlock(); });
  });
  $('#s-sync-now').addEventListener('click', () => sync().then(fillSyncBlock));
  $('#s-resync').addEventListener('click', () => { meta.lastSeq = 0; persist(); sync().then(() => { fillSyncBlock(); toast('Downloaded everything from your PC.'); }); });
  $('#n-brief').addEventListener('change', (e) => { NATIVE.setLocalBrief(e.target.checked); nativeInfo.localBrief = e.target.checked; });
  $('#n-remind').addEventListener('change', (e) => { NATIVE.setRemind(e.target.checked); nativeInfo.remind = e.target.checked; });
  $('#s-export').addEventListener('click', () => {
    if (NATIVE) { NATIVE.share('taskbridge-' + todayStr() + '.json', JSON.stringify(active(), null, 2)); return; }
    const blob = new Blob([JSON.stringify(active(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'taskbridge-' + todayStr() + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });

  CFG_FIELDS.forEach((k) => $('#c-' + k).addEventListener('change', async () => {
    const body = {};
    CFG_FIELDS.forEach((f) => { const el = $('#c-' + f); body[f] = el.type === 'checkbox' ? el.checked : el.value; });
    try {
      const saved = await serverConfig('POST', body);
      nativeBriefConfig(saved); // the Android app re-schedules its morning notification right away
      $('#c-saved').textContent = 'Saved on your PC ✓';
      setTimeout(() => { $('#c-saved').textContent = ''; }, 2500);
    } catch (e) {
      $('#c-saved').textContent = "Couldn't save - is your PC reachable?";
    }
  }));
  $('#c-test').addEventListener('click', async () => {
    try {
      const r = await fetchT(base() + '/api/test-brief', { method: 'POST', headers: { 'X-TaskBridge-Key': meta.key, 'Content-Type': 'application/json' }, body: '{}' }, 15000);
      const d = await r.json();
      toast(d.ok ? 'Test brief sent - check the ntfy app on your phone.' : 'Could not send: ' + d.info, 7000);
    } catch (e) {
      toast("Couldn't reach your PC.");
    }
  });

  // ---------------------------------------------------------------- pairing (phone)
  function applyPairing(r) {
    meta.server = r.server;
    meta.key = prettyKey(r.key);
    meta.pairDismissed = false;
    meta.lastSeq = 0;       // maybe a different PC than before: exchange everything
    otherPcs = false;
    tellDevice();
    persist();
    syncState = 'syncing';
    render();
    sync().then(() => { if (syncState === 'ok') toast('Connected to ' + (r.name || 'your PC') + ' ✓'); });
  }
  // Android writes the page's storage a little late. After a quick close the app may know more than the page:
  // that it is connected, the PC's new address (found in the background), newer tasks.
  function recover(saved) {
    if (!saved) return;
    if (saved.key && saved.server) {
      if (!meta.key) { meta.key = prettyKey(saved.key); meta.lastSeq = 0; meta.pairDismissed = false; }
      if (normKey(meta.key) === normKey(saved.key)) meta.server = saved.server;
    }
    (saved.tasks || []).forEach((t) => {
      const mine = tasks.get(t.id);
      if (t.id && (!mine || newer(t, mine))) { tasks.set(t.id, t); dirty.add(t.id); }
    });
  }
  nativeEvents.paired = (r) => { if (r.ok) applyPairing(r); else toast(r.message || "Couldn't pair with your PC.", 10000); };
  // "Done" on a reminder: the app has already saved it, take it over.
  nativeEvents.changed = () => {
    if (!NATIVE.changes) return;
    try { recover({ tasks: JSON.parse(NATIVE.changes() || '[]') }); } catch (e) { return; }
    persist();
    render();
  };
  nativeEvents.share = (s) => { shares.push(s); nextShare(); };
  nativeEvents.task = (r) => { if (!document.querySelector('dialog[open]')) openEdit(r.id); };
  nativeEvents.resume = () => { nativeEvents.changed(); nativeCfgAt = 0; render(); sync(); }; // also re-read the brief time from the PC
  nativeEvents.voice = () => { if (!document.querySelector('dialog[open]')) nativeVoice(); };
  nativeEvents.add = () => { if (!document.querySelector('dialog[open]')) input.focus(); };

  $('#pair-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const k = normKey($('#pair-input').value);
    if (k.length < 8) { toast('That code looks too short. It looks like ABCD-EFGH-JKMN.'); return; }
    if (NATIVE) {
      const host = $('#pair-host').value.trim();
      if (!host) { toast("Enter your PC's address too. It's shown on the PC under Settings → Connect your phone.", 8000); $('#pair-host').focus(); return; }
      toast('Connecting…', 15000);
      const r = await nativeCall('pair', host, prettyKey(k));
      if (r.ok) { hideToast(); applyPairing(r); } else toast(r.message || "Couldn't connect to your PC.", 10000);
      return;
    }
    meta.key = prettyKey(k);
    meta.pairDismissed = false;
    persist();
    updateManifestLink();
    syncState = 'syncing';
    render();
    sync().then(() => { if (syncState === 'ok') toast('Connected to your PC ✓'); });
  });
  $('#pair-skip').addEventListener('click', () => { meta.pairDismissed = true; otherPcs = false; persist(); tellDevice(); renderPairCard(); });
  function tellDevice() { if (NATIVE && NATIVE.setDevice) NATIVE.setDevice(meta.deviceId, meta.deviceName, !!meta.pairDismissed && !meta.key); }

  $('#sync-pill').addEventListener('click', () => {
    if (syncState === 'unpaired' || syncState === 'badkey') {
      if (isLocalPC) { openSettings(); return; }
      meta.pairDismissed = false;
      tellDevice();
      renderPairCard();
      $('#pair-card').scrollIntoView({ block: 'center' });
      if (!NATIVE) $('#pair-input').focus();
      return;
    }
    sync().then(() => toast(syncDetail(), 7000));
  });

  function readPairFromUrl() {
    const q = new URLSearchParams(location.search);
    const h = new URLSearchParams(location.hash.slice(1));
    const k = q.get('pair') || h.get('pair') || h.get('key');
    if (k) {
      meta.key = prettyKey(k);
      meta.pairDismissed = false;
      persist();
    }
    if (q.get('add')) setTimeout(() => input.focus(), 300);
    if (k || q.get('add')) history.replaceState(null, '', location.pathname);
  }

  function updateManifestLink() {
    // Lets an installed home-screen app (iPhone keeps separate storage) start already paired.
    if (meta.key && !meta.server) $('#manifest-link').href = '/manifest.webmanifest?pair=' + encodeURIComponent(normKey(meta.key));
  }

  // ---------------------------------------------------------------- start
  loadState();
  readPairFromUrl();
  updateManifestLink();
  $('#mic').innerHTML = ICON.mic;
  $('#add').innerHTML = ICON.add;
  $('#read-day').innerHTML = ICON.speaker + '<span>Read my day</span>';

  if (!NATIVE && 'serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
  if (NATIVE) {
    document.documentElement.classList.add('in-app');
    try { nativeInfo = JSON.parse(NATIVE.hello() || '{}'); } catch (e) { nativeInfo = {}; }
    if (nativeInfo.deviceName && meta.deviceName === 'Android phone') meta.deviceName = nativeInfo.deviceName;
    recover(nativeInfo.saved);
    tellDevice();
    if (nativeInfo.pending) setTimeout(() => nativeEvents.paired(nativeInfo.pending), 0);
    if (nativeInfo.say) setTimeout(nativeVoice, 300);
    if (nativeInfo.add) setTimeout(() => input.focus(), 300);
    if (nativeInfo.share) setTimeout(() => nativeEvents.share(nativeInfo.share), 0);
    if (nativeInfo.task) setTimeout(() => nativeEvents.task({ id: nativeInfo.task }), 0);
  }
  persist();
  render();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  (async () => {
    if (isLocalPC) await autoPairLocal();
    sync();
  })();

  // The PC's own page checks its hub every 3 s, a phone every 8 s (only while it is on screen).
  setInterval(() => { if (!document.hidden && syncState !== 'offline') sync(); }, isLocalPC ? 3000 : 8000);
  setInterval(() => { if (!document.hidden && syncState === 'offline') sync(); }, isLocalPC ? 5000 : 30000);
  if (isLocalPC) { pollNearby(); setInterval(pollNearby, 2000); }
  setInterval(() => { renderHero(); renderPill(); }, 60000);
  window.addEventListener('online', () => sync());
  window.addEventListener('focus', () => sync());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); sync(); } });
  window.addEventListener('storage', (e) => {
    if (e.key && e.key.indexOf('tb.') === 0) { loadState(); render(); }
  });
})();
