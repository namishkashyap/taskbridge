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
    look: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17"/><path class="fill" d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/>'),
    today: svg('<rect class="fill" x="4" y="7" width="16" height="13" rx="3"/><path d="M8.5 2v5M15.5 2v5"/><path d="M8.5 13.5l2.5 2.5 4.5-5"/>'),
    month: svg('<rect class="fill" x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9.3 10v10M14.7 10v10"/>'),
    all: svg('<path d="M6 3v18"/><circle class="fill" cx="6" cy="7" r="2"/><circle class="fill" cx="6" cy="13" r="2"/><path d="M11 7h9M11 13h9M11 19h5"/>'),
    done: svg('<circle class="fill" cx="12" cy="12" r="8.5"/><path d="M8.2 12.3l2.6 2.6 5-5.4"/>'),
    left: svg('<path d="M14.5 6l-6 6 6 6"/>'), right: svg('<path d="M9.5 6l6 6-6 6"/>'),
    back: svg('<path d="M19 12H5"/><path d="M11 6l-6 6 6 6"/>'),
    bell: svg('<path d="M6 10a6 6 0 0 1 12 0c0 5 2 6.500 2 6.500H4S6 15 6 10z"/><path d="M10 20a2.200 2.200 0 0 0 4 0"/>'),
    clock: svg('<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>'),
    download: svg('<path d="M12 4v11"/><path d="M7.500 11L12 15.500 16.500 11"/><path d="M5 20h14"/>'),
    flag: svg('<path d="M6 21V4"/><path d="M6 5h12l-2.500 4L18 13H6"/>'),
    flask: svg('<path d="M9.500 3.500h5M10.500 3.500v6L5.500 18a1.700 1.700 0 0 0 1.500 2.500h10a1.700 1.700 0 0 0 1.500-2.500l-5-8.500v-6"/><path d="M8 15h8"/>'),
    globe: svg('<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17"/><path d="M12 3.500c5 5 5 12 0 17c-5-5-5-12 0-17z"/>'),
    key: svg('<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l2.500 2.500"/>'),
    pc: svg('<rect x="4" y="5" width="16" height="11" rx="2"/><path d="M2.500 19.500h19"/>'),
    phone: svg('<rect x="7" y="3" width="10" height="18" rx="2.500"/><path d="M11 18h2"/>'),
    qr: svg('<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2M20 14v2M14 20h2M19 20h1"/>'),
    send: svg('<path d="M20.500 3.500L10 14"/><path d="M20.500 3.500l-6.500 17-4-6.500-6.500-4z"/>'),
    spark: svg('<path d="M12 3.500l2 6.500 6.500 2-6.500 2-2 6.500-2-6.500L3.500 12l6.500-2z"/>'),
    sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400"/>'),
    sync: svg('<path d="M4.500 10a8 8 0 0 1 14-3l1.500 2"/><path d="M20 4.500V9h-4.500"/><path d="M19.500 14a8 8 0 0 1-14 3L4 15"/><path d="M4 19.500V15h4.500"/>'),
    tag: svg('<path d="M4 4.500h7.500l8 8-7 7-8-8z"/><path d="M8 8.500h.01"/>'),
    update: svg('<circle cx="12" cy="12" r="8.500"/><path d="M12 16V8M8.500 11.300L12 8l3.500 3.300"/>'),
    empty: svg('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>'),
  };

  // The mark to tick a task off with, in the shape of the theme.
  const RING = {
    Square: '<rect class="ring" x="3" y="3" width="18" height="18" rx="5"/>', Round: '<circle class="ring" cx="12" cy="12" r="9.5"/>',
    Hex: '<path class="ring" d="M12 2l8.7 5v10L12 22l-8.700-5V7z"/>',
    Heart: '<path class="ring" d="M12 21C5 16 2.500 12.500 2.500 8.700A5 5 0 0 1 12 6.500a5 5 0 0 1 9.500 2.200C21.500 12.500 19 16 12 21z"/>',
    Star: '<path class="ring" d="M12 1.800l3 6.500 7.100.8-5.300 4.800 1.500 7L12 17.400 5.700 20.900l1.500-7L1.900 9.100 9 8.300z"/>',
    Flower: '<path class="ring" d="M12 6.200a4 4 0 0 1 7 3.300 4 4 0 0 1-1.300 7.400 4 4 0 0 1-5.700 4 4 4 0 0 1-5.700-4A4 4 0 0 1 5 9.500a4 4 0 0 1 7-3.300z"/>',
  };
  function tick(shape, status) {
    if (shape === 'Code') return `<span class="tick-code">${status === 'done' ? '[x]' : status === 'doing' ? '[~]' : '[ ]'}</span>`;
    return `<svg class="tick" viewBox="0 0 24 24" aria-hidden="true">${RING[shape] || RING.Square}<circle class="half" cx="12" cy="12" r="4"/><path class="yes" d="M7.800 12.300l3 3 5.400-6"/></svg>`;
  }
  const L = window.Looks, F = window.FreeTime;
  const shape = () => document.documentElement.dataset.tick || 'Round';
  const design = () => L.chosen.design;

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
    back() { const d = document.querySelector('dialog[open]'); if (!d) return false; if (d.id === 'settings-dialog' && setPage !== 'home') showPage('home'); else d.close(''); return true; },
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
      lastSyncAt: 0, voiceLang: '', view: 'today', pairDismissed: false, ids: [], byDevice: false,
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
    put({ id: t.id.split('~')[0] + '~' + due.replace(/-/g, ''), title: t.title, notes: t.notes || '', due, time: t.time, priority: t.priority, repeat: t.repeat, mins: t.mins || null,
      status: 'todo', startedAt: null, doneAt: null, createdAt: ts, updatedAt: Math.max(ts, old ? old.updatedAt + 1 : 0), deleted: false, device: meta.deviceId });
  }

  function createTask(fields) {
    const t = Object.assign({
      id: randomId(), title: '', notes: '', due: null, time: null, repeat: null, mins: null, priority: 'normal', status: 'todo',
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
      { title: 'No date', cls: 'g-pending', items: waiting.filter((t) => !t.due).sort(byWhen) },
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

  /** A part for each device, by who added the task; this device comes first. A task written just now has not been to the PC yet. */
  const labelOf = (m) => `${m.name} · ${m.code}`;
  const addedBy = (t) => (typeof t.by === 'string' ? t.by : t.device === meta.deviceId ? me() : '');
  function deviceGroups() {
    const open = active().filter((t) => t.status !== 'done').sort(byWhen), known = new Set(meta.ids.map((m) => m.id));
    return meta.ids.slice().sort((a, b) => (b.id === me()) - (a.id === me())).map((m) => ({ title: labelOf(m), items: open.filter((t) => addedBy(t) === m.id) }))
      .concat({ title: 'Other tasks', items: open.filter((t) => !known.has(addedBy(t))) });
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

  function taskHtml(t, later) {
    const td = todayStr();
    const overdue = t.status !== 'done' && t.due && t.due < td;
    const chips = [];
    if (t.status === 'doing') chips.push(`<span class="chip doing">In progress since ${esc(sinceText(t.startedAt))}</span>`);
    const when = later ? (t.time ? P.formatTime(t.time) : '') : whenText(t);
    if (when) chips.push(`<span class="chip${overdue ? ' overdue' : ''}${t.due === td && t.status !== 'done' ? ' today' : ''}">${esc(when)}</span>`);
    if (t.repeat && t.status !== 'done') chips.push(`<span class="chip">${esc(P.repeatText(t.repeat, t.due))}</span>`);
    if (t.priority === 'high') chips.push('<span class="chip high">High priority</span>');
    if (t.mins && t.status !== 'done') chips.push(`<span class="chip">${F.spanText(t.mins)}</span>`);
    if (t.notes) chips.push('<span class="chip">Notes</span>');
    if (t.status === 'done' && t.doneAt) chips.push(`<span class="chip">Done ${esc(sinceText(t.doneAt))}</span>`);
    let action = '';
    if (t.status === 'todo' && !later) action = `<button class="act start" data-act="start" type="button" aria-label="Start “${esc(t.title)}”" title="Start">${ICON.play}</button>`;
    if (t.status === 'doing') action = `<button class="act pause" data-act="pause" type="button" aria-label="Pause “${esc(t.title)}”" title="Pause">${ICON.pause}</button>`;
    const done = t.status === 'done';
    return `<li class="task on-card s-${t.status}${t.priority === 'high' ? ' is-high' : ''}${overdue ? ' is-overdue' : ''}${later ? ' later' : ''}" data-id="${esc(t.id)}"><span class="cord" aria-hidden="true"></span>
      <button class="check" data-act="toggle" type="button" role="checkbox" aria-checked="${done}" aria-label="${done ? 'Mark not done' : 'Mark done'}: ${esc(t.title)}"${later ? ' disabled' : ''}>${tick(shape(), t.status)}</button>
      <div class="slab"><button class="body" data-act="${design() === 'one' && !done && !later ? 'focus' : 'edit'}" type="button"><span class="title">${esc(t.title)}</span>${chips.length ? `<span class="meta">${chips.join('')}</span>` : ''}</button>
      ${action}</div>
    </li>`;
  }
  function groupHtml(g) {
    const late = g.cls === 'g-overdue' ? '<button class="link-btn" type="button" data-all-today>Move all to today</button>' : '';
    return `<section class="group ${g.cls || ''}${design() === 'boxes' ? ' on-card' : ''}">
        <h2 class="group-title"><span>${esc(g.title)}</span><span class="count">${g.items.length}</span>${late}</h2>
        <ul class="tasks">${g.items.map((t) => taskHtml(t, g.later)).join('')}</ul>
      </section>`;
  }

  function emptyHtml(view) {
    const msg = {
      today: 'Nothing planned for today. Write below, or tap the microphone and say <b>“Call the bank tomorrow at 11”</b>.',
      all: 'No open tasks.',
      done: 'Finished tasks show up here.',
      month: 'Nothing on this day. Write a task below and it goes here.',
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

  const cords = '<span class="cord knot" aria-hidden="true"></span><span class="cord knot" aria-hidden="true"></span>';
  const readBtn = `<button class="round" data-read type="button" aria-label="Read my day aloud" title="Read my day aloud">${ICON.speaker}</button>`;
  let day = null;           // the day looked at in the calendar and in the Day design; null is today
  let monthAt = null;       // the month on screen, as the first of it
  let slot = null;          // a day or hour that was tapped: where the next task goes
  const dayShown = () => day || todayStr();
  const asDate = (ymd) => new Date(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10));
  const longDay = (ymd) => asDate(ymd).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  /** What is on each day from a to b: tasks, and the days a repeating task will come again. */
  function daysOf(a, b) {
    const out = new Map(), put = (d, t, later) => { if (d >= a && d <= b) { if (!out.has(d)) out.set(d, []); out.get(d).push({ t, later }); } };
    active().forEach((t) => {
      if (t.status === 'done') { if (t.due || t.doneAt) put(t.due || P.ymd(new Date(t.doneAt)), t, false); return; }
      if (!t.due) return;
      put(t.due, t, false);
      let d = t.due;
      for (let i = 0; t.repeat && i < 800; i++) { d = P.repeatAfter(t.repeat, t.due, d); if (!d || d > b) break; put(d, t, true); }
    });
    return out;
  }
  const pips = (list) => `<span class="pips">${(list || []).sort((x, y) => (x.t.status === 'done') - (y.t.status === 'done')).slice(0, 3)
    .map((x) => `<i class="${x.t.status === 'done' ? 'done' : x.later ? 'later' : ''}"></i>`).join('')}</span>`;
  const dayLabel = (ymd, list) => esc(`${longDay(ymd)}, ${plural((list || []).length, 'task')}`);
  const names = (style) => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: style })); // 1 January 2024 was a Monday

  function hangHtml() {
    const d = new Date(), c = counts(), n = nextUp(), soon = n && n.due === todayStr() && n.time;
    const rest = [c.today ? `${c.today} today` : 'Nothing due today', c.doing ? `${c.doing} in progress` : ''].filter(Boolean).map(esc).join('<br>');
    return `<section class="hang" aria-label="Today">
      <div class="box date on-strong">${cords}<span>${esc(d.toLocaleDateString(undefined, { weekday: 'long' }))}</span><small>${esc(d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }))}</small><b>${d.getDate()}</b></div>
      <div class="box next on-soft">${cords}<h2>Next up</h2>${n ? `${soon ? `<p class="when">${esc(P.formatTime(n.time))}</p>` : ''}<button class="what" type="button" data-open="${esc(n.id)}">${esc(n.title)}</button>` : '<p>Nothing waiting</p>'}
        <div class="rest"><span>${rest}${c.overdue ? `<br><b class="late">${c.overdue} overdue</b>` : ''}</span>${readBtn}</div></div>
    </section>`;
  }
  function dayHtml() {
    const td = todayStr(), at = dayShown(), first = P.addDays(asDate(at), -((asDate(at).getDay() + 6) % 7));
    const week = Array.from({ length: 7 }, (_, i) => P.ymd(P.addDays(first, i))), has = daysOf(week[0], week[6]), short = names('short');
    return `<section class="day-head"><h1>${esc(longDay(at))}</h1><div class="week">${week.map((d, i) => `<button type="button" data-day="${d}" aria-pressed="${d === at}" aria-label="${dayLabel(d, has.get(d))}"><span>${esc(short[i])}</span><b>${+d.slice(8)}</b>${pips(has.get(d))}</button>`).join('')}</div>
      ${at !== td ? '<button class="link-btn" type="button" data-day="">Back to today</button>' : ''}</section>`;
  }
  function classicHtml() {
    const c = counts();
    const tile = (n, label, cls, full) => `<div class="stat ${cls}${n ? ' has' : ''}" title="${n} ${full}"><b>${n}</b><span>${label}</span></div>`;
    return `<section class="hero on-card"><p class="hello">${greeting()}</p><h1>${esc(longDay(todayStr()))}</h1><p class="summary">${esc(briefSentence(false))}</p>
      <div class="stats">${tile(c.today, 'Today', 'st-today', 'due today')}${tile(c.doing, 'Doing', 'st-doing', 'in progress')}${tile(c.overdue, 'Overdue', 'st-overdue', 'overdue')}${tile(c.pending, 'No date', 'st-pending', 'with no date')}</div>
      <div class="hero-actions"><button class="btn ghost small" data-read type="button">${ICON.speaker}<span>Read my day</span></button></div></section>`;
  }
  function monthHtml() {
    const td = todayStr(), at = dayShown(), first = asDate(monthAt || (monthAt = at.slice(0, 8) + '01'));
    const from = P.addDays(first, -((first.getDay() + 6) % 7)), rows = Math.ceil(((first.getDay() + 6) % 7 + new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) / 7);
    const cells = Array.from({ length: rows * 7 }, (_, i) => P.ymd(P.addDays(from, i))), has = daysOf(cells[0], cells[cells.length - 1]);
    return `<section class="month on-card"><div class="month-head"><h1>${esc(first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }))}</h1>
        ${at !== td || monthAt !== td.slice(0, 8) + '01' ? '<button class="link-btn" type="button" data-day="">Today</button>' : ''}
        <button class="icon-btn" type="button" data-month="-1" aria-label="Month before">${ICON.left}</button><button class="icon-btn" type="button" data-month="1" aria-label="Next month">${ICON.right}</button></div>
      <div class="month-grid">${names('short').map((n) => `<span aria-hidden="true">${esc(n)}</span>`).join('')}${cells.map((d, i) => `${design() === 'one' && i && i % 7 === 0 ? weekWave(cells.slice(i - 7, i), has) : ''}<button type="button" class="cell${d.slice(0, 7) !== monthAt.slice(0, 7) ? ' out' : ''}${d === td ? ' is-today' : ''}" data-day="${d}" aria-pressed="${d === at}" aria-label="${dayLabel(d, has.get(d))}">${+d.slice(8)}${design() === 'one' ? '' : pips(has.get(d))}</button>`).join('')}${design() === 'one' ? weekWave(cells.slice(-7), has) : ''}</div></section>`;
  }
  /** Under each week, its string: a taller wave is a busier day. */
  const weekWave = (week, has) => `<svg class="week-wave" viewBox="0 0 700 28" preserveAspectRatio="none" aria-hidden="true"><path d="${F.path(F.wave(week.map((d, i) => [i * 100 + 50, Math.min(4, (has.get(d) || []).length) * 6, 20]), 700, 26, true))}"/></svg>`;
  let headShown = '';
  function renderHero() {
    const d = design();
    $('main').dataset.view = meta.view;
    const html = meta.view === 'month' ? monthHtml() : meta.view === 'today' && d === 'day' ? dayHtml() : meta.view === 'today' && d === 'one' ? oneHead()
      : d === 'classic' ? classicHtml() : d === 'list' || d === 'day' || d === 'one' || meta.view !== 'today' && innerWidth < 900
        ? `<section class="list-head"><div><h1>${meta.view === 'all' ? 'All tasks' : meta.view === 'done' ? 'Done' : esc(longDay(todayStr()))}</h1><p>${esc(meta.view === 'done' ? `${plural(active().filter((t) => t.status === 'done').length, 'task')} finished` : briefSentence(false))}</p></div>${readBtn}</section>` : hangHtml();
    if (html === headShown) return;
    const was = document.activeElement, kept = was && $('#head').contains(was) ? ['day', 'month'].map((k) => (was.dataset[k] !== undefined ? `[data-${k}="${was.dataset[k]}"]` : '')).join('') : '';
    headShown = html;
    $('#head').innerHTML = html;
    if (kept) { const again = $('#head ' + kept); if (again) again.focus({ preventScroll: true }); }
  }

  /** Day by the hour: what has a time stands at its hour, the rest comes first. */
  function hoursHtml() {
    const at = dayShown(), td = todayStr(), list = (daysOf(at, at).get(at) || []);
    const plain = list.filter((x) => !x.t.time), timed = list.filter((x) => x.t.time).sort((a, b) => a.t.time.localeCompare(b.t.time));
    const hour = (x) => +x.t.time.slice(0, 2), nowH = new Date().getHours();
    const from = Math.min(8, ...timed.map(hour), at === td ? nowH : 8), to = Math.max(20, ...timed.map(hour), at === td ? nowH : 20);
    const late = at === td ? todayGroups().filter((g) => g.cls === 'g-overdue' || g.cls === 'g-doing').map((g) => Object.assign({}, g, { items: g.items.filter((t) => t.due !== at) })) : [];
    const any = { title: 'Any time', cls: '', items: plain.filter((x) => !x.later).map((x) => x.t) }, again = { title: 'Comes again', cls: '', later: true, items: plain.filter((x) => x.later).map((x) => x.t) };
    const rows = [];
    for (let h = from; h <= to; h++) {
      const hm = String(h).padStart(2, '0') + ':00', here = timed.filter((x) => hour(x) === h);
      rows.push(`<div class="hour"><span>${esc(P.formatTime(hm).replace(':00', ''))}</span><div class="slot">${here.length ? `<ul class="tasks">${here.map((x) => taskHtml(x.t, x.later)).join('')}</ul>` : `<button class="free" type="button" data-hour="${hm}">Add at ${esc(P.formatTime(hm))}</button>`}${at === td && h === nowH ? '<div class="now" role="img" aria-label="Now"></div>' : ''}</div></div>`);
    }
    return late.concat(any, again).filter((g) => g.items.length).map(groupHtml).join('') + `<section class="hours on-card" aria-label="By the hour">${rows.join('')}</section>`;
  }

  // ---------------------------------------------------------------- One string: the day on one line, with its free time
  const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const dayFrom = () => (Number.isInteger(meta.dayFrom) ? meta.dayFrom : 540), dayTo = () => (Number.isInteger(meta.dayTo) ? meta.dayTo : 1080);
  const clock = (m) => P.formatTime(F.toHm(Math.min(m, 1439)));
  const minOf = (ms) => { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); };
  const startedToday = (t) => t.status === 'doing' && t.startedAt && P.ymd(new Date(t.startedAt)) === todayStr();
  /** Everything of a day; today also has what is in progress or was finished today. */
  function onDay(at) {
    const list = (daysOf(at, at).get(at) || []).slice();
    if (at === todayStr()) active().forEach((t) => {
      if ((t.status === 'doing' || t.status === 'done' && t.doneAt && P.ymd(new Date(t.doneAt)) === at) && !list.some((x) => x.t === t)) list.push({ t, later: false });
    });
    return list;
  }
  /** What takes time on that day. A task in progress counts from when it was started, at least until now. */
  function plan(at, but) {
    const td = at === todayStr(), spans = [];
    onDay(at).forEach(({ t }) => {
      if (t.status === 'done' || t.id === but) return;
      if (td && startedToday(t)) spans.push([minOf(t.startedAt), F.soon(Math.max(minOf(t.startedAt) + (t.mins || F.USUAL), nowMin())), t.title]);
      else if (t.time && t.status !== 'doing') spans.push([F.toMin(t.time), F.toMin(t.time) + (t.mins || F.USUAL), t.title]);
    });
    return { day: at, spans, from: td ? Math.max(dayFrom(), F.soon(nowMin())) : dayFrom(), to: dayTo() };
  }
  const freeText = (m) => F.spanText(Math.floor(m / 5) * 5) + ' free';
  const freeOf = (at) => { const p = plan(at); return at < todayStr() ? [] : F.gaps(p.spans, p.from, p.to); };
  /** How a task in progress stands: "25 min left", "5 min over", "25 min so far". */
  function standing(t) {
    const ran = Math.max(0, Math.floor((now() - (t.startedAt || now())) / 60000));
    if (!t.mins) return { big: F.spanText(ran), small: 'so far', part: 0.5 };
    const left = t.mins - ran;
    return left > 0 ? { big: F.spanText(left), small: 'left of ' + F.spanText(t.mins), short: 'left', part: ran / t.mins } : { big: F.spanText(-left), small: 'over the planned ' + F.spanText(t.mins), short: 'over', part: 1 };
  }

  const strand = (d) => `<svg viewBox="0 0 24 100" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`;
  const LINE = strand('M12 0V100'), SWING = strand('M12 0C12 8 22 14 22 25S2 39 2 50S22 64 22 75S12 92 12 100'), SLACK = strand('M12 0C17 6 17 11 12 17S7 28 12 33S17 44 12 50S7 61 12 67S17 78 12 83S7 94 12 100');
  const KNOT = '<svg class="knot" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 0C12 7 4 5 4 11C4 17 20 8 20 14C20 20 12 17 12 24"/></svg>';
  function lineHtml(t, when, later) {
    const done = t.status === 'done', live = t.status === 'doing', s = live && standing(t), bits = [];
    if (live) bits.push(`<span class="chip">${startedToday(t) ? '' : 'Since ' + esc(sinceText(t.startedAt)) + ', '}${esc(s.big)} ${s.short || s.small}</span>`);
    else if (done) bits.push('<span class="chip">Done</span>');
    else if (t.mins) bits.push(`<span class="chip">${F.spanText(t.mins)}</span>`);
    if (!done && t.due && t.due < todayStr()) bits.push(`<span class="chip overdue">${esc(P.formatDay(t.due))}</span>`);
    if (!done && t.repeat) bits.push(`<span class="chip">${later ? 'Comes again' : esc(P.repeatText(t.repeat, t.due))}</span>`);
    if (!done && t.priority === 'high') bits.push('<span class="chip high">High priority</span>');
    return `<li class="ln s-${t.status}${live ? ' on-card' : ''}${later ? ' later' : ''}" data-id="${esc(t.id)}"><span class="ln-at">${esc(when)}</span>
      <span class="ln-str">${live ? SWING : LINE}${done ? KNOT : '<i></i>'}</span>
      <button class="body" type="button" data-act="${done || later ? 'edit' : 'focus'}"><span class="title">${esc(t.title)}</span>${bits.length ? `<span class="meta">${bits.join('')}</span>` : ''}</button>
      ${later ? '<span></span>' : `<button class="check" data-act="toggle" type="button" role="checkbox" aria-checked="${done}" aria-label="${done ? 'Mark not done' : 'Mark done'}: ${esc(t.title)}">${tick(shape(), t.status)}</button>`}</li>`;
  }
  let allDone = false;      // show every finished task of the day, not only the last two
  function oneHtml(at) {
    const td = todayStr(), isToday = at === td, all = meta.view === 'today', // the calendar shows only what belongs to the day
      rows = [], loose = [];
    onDay(at).forEach(({ t, later }) => {
      const doneHere = t.status === 'done' && t.doneAt && P.ymd(new Date(t.doneAt)) === at;
      const m = t.status === 'doing' && isToday ? (startedToday(t) ? minOf(t.startedAt) : nowMin()) : doneHere ? minOf(t.doneAt) : t.time ? F.toMin(t.time) : null;
      if (m === null) loose.push({ t, later }); else rows.push({ m, k: t.status === 'done' ? 0 : t.status === 'doing' ? 1 : 2, done: t.status === 'done', html: lineHtml(t, clock(m), later) });
    });
    freeOf(at).forEach((g) => {
      const here = isToday && g[0] === F.soon(nowMin());
      rows.push({ m: g[0], k: 3, html: `<li class="ln gap"><span class="ln-at">${here ? 'Now' : esc(clock(g[0]))}</span><span class="ln-str">${SLACK}${here ? '<i></i>' : ''}</span><button class="body" type="button" data-gap="${F.toHm(g[0])}" aria-label="${esc(`${freeText(g[1] - g[0])} from ${clock(g[0])}. Put a task here`)}"><span class="title">${freeText(g[1] - g[0])}</span></button><span></span></li>` });
    });
    rows.sort((a, b) => a.m - b.m || a.k - b.k);
    const done = rows.filter((r) => r.done);
    let show = rows;
    if (done.length > 3 && !allDone) {
      const keep = new Set(done.slice(-2));
      show = [{ html: `<li class="ln s-done"><span class="ln-at"></span><span class="ln-str">${LINE}${KNOT}</span><button class="body" type="button" data-all-done><span class="title more">${done.length - 2} more done</span></button><span></span></li>` }].concat(rows.filter((r) => !r.done || keep.has(r)));
    }
    const no = loose.filter((x) => x.t.status !== 'done').concat(all ? active().filter((t) => t.status === 'todo' && !t.due).sort(byWhen).map((t) => ({ t })) : []);
    const late = all ? todayGroups()[1] : { items: [] }, soon = all ? todayGroups()[4] : { items: [] }, was = loose.filter((x) => x.t.status === 'done');
    const noTime = no.length ? `<section class="group no-time"><h2 class="group-title"><span>No time yet</span><span class="count">${no.length}</span></h2><ul class="tasks">${no.map(({ t, later }) => looseHtml(t, later)).join('')}</ul></section>` : '';
    return `${late.items.length ? groupHtml(late) : ''}<div class="one">${show.length ? `<ol class="line" aria-label="${esc(longDay(at))}">${show.map((r) => r.html).join('')}</ol>` : ''}<div class="beside">${!no.length && !rows.some((r) => r.k !== 3) ? emptyHtml(isToday ? 'today' : 'month') : ''}${noTime}${[{ title: 'Done', cls: 'g-done', items: was.map((x) => x.t) }, soon].filter((g) => g.items.length).map(groupHtml).join('')}</div></div>`;
  }
  /** A task without a time: what it is, and a way to give it one. */
  function looseHtml(t, later) {
    const bits = [t.mins ? F.spanText(t.mins) : '', t.repeat ? P.repeatText(t.repeat, t.due) : ''].filter(Boolean).map((x) => `<span class="chip">${esc(x)}</span>`).concat(t.priority === 'high' ? '<span class="chip high">High priority</span>' : []);
    return `<li class="task on-card loose" data-id="${esc(t.id)}"><button class="check" data-act="toggle" type="button" role="checkbox" aria-checked="false" aria-label="Mark done: ${esc(t.title)}"${later ? ' disabled' : ''}>${tick(shape(), t.status)}</button>
      <div class="slab"><button class="body" type="button" data-act="${later ? 'edit' : 'focus'}"><span class="title">${esc(t.title)}</span>${bits.length ? `<span class="meta">${bits.join('')}</span>` : ''}</button>${later ? '' : `<button class="when-btn" type="button" data-act="find" aria-label="Find a time for ${esc(t.title)}">${ICON.clock}<span>Find a time</span></button>`}</div></li>`;
  }
  function oneHead() {
    const td = todayStr(), list = freeOf(td), free = F.total(list), over = nowMin() >= dayTo();
    const date = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    const a = Math.min(dayFrom(), ...onDay(td).filter((x) => x.t.time).map((x) => F.toMin(x.t.time) - 30)), b = Math.max(dayTo(), ...onDay(td).filter((x) => x.t.time).map((x) => F.toMin(x.t.time) + 60));
    const W = 1000, X = (m) => 12 + (W - 24) * (m - a) / Math.max(60, b - a), marks = plan(td).spans.map((s) => [X((s[0] + s[1]) / 2), 18, Math.max(12, (X(s[1]) - X(s[0])) / 2.4)]), at = nowMin();
    const pts = F.wave(marks, W, 32, false, 240), hours = []; for (let h = Math.ceil(a / 120) * 120; h <= b; h += 120) hours.push(h);
    const dot = at >= a && at <= b ? pts[Math.round(X(at) / W * 240)] : null;
    return `<section class="list-head one-head"><div><h1>${over ? 'Today' : free ? freeText(free) : 'No free time left'}</h1><p>${esc(date)}. <button class="link-btn" type="button" data-hours>${over ? `Your day ended at ${esc(clock(dayTo()))}` : `Until ${esc(clock(dayTo()))}`}</button></p></div>${readBtn}
      <div class="day-wave" aria-hidden="true"><svg viewBox="0 0 ${W} 64" preserveAspectRatio="none"><path d="${F.path(pts)}"/></svg>${dot ? `<i style="left:${dot[0] / W * 100}%;top:${dot[1]}px"></i>` : ''}<div>${hours.map((h) => `<span style="left:${X(h) / W * 100}%">${esc(clock(h % 1440).replace(/^0(?=\d.*[a-z])|[:.]00/gi, ''))}</span>`).join('')}</div></div></section>`;
  }

  function renderList() {
    $$('.tabs [role=tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === meta.view)));
    const parts = meta.view === 'all' && meta.ids.length > 1, byDevice = parts && meta.byDevice;
    $('#by').hidden = !parts;
    $$('#by button').forEach((b) => b.setAttribute('aria-pressed', String(!!b.dataset.v === byDevice)));
    if (meta.view === 'today' && design() === 'day') { $('#list').innerHTML = hoursHtml(); return; }
    if (meta.view === 'today' && design() === 'one') { $('#list').innerHTML = oneHtml(todayStr()); return; }
    if (meta.view === 'month' && design() === 'one') {
      const at = dayShown(), n = onDay(at).length, free = F.total(freeOf(at));
      $('#list').innerHTML = `<h2 class="group-title day-title"><span>${esc(at === todayStr() ? 'Today' : longDay(at))}</span><span class="count">${n ? plural(n, 'task') : 'Nothing planned'}${at >= todayStr() ? `, ${free ? freeText(free) : 'no free time'}` : ''}</span></h2>` + oneHtml(at);
      return;
    }
    if (meta.view === 'month') {
      const at = dayShown(), list = (daysOf(at, at).get(at) || []).sort((a, b) => byWhen(a.t, b.t)), title = at === todayStr() ? 'Today' : longDay(at);
      const g = [{ title, items: list.filter((x) => !x.later && x.t.status !== 'done').map((x) => x.t) }, { title: 'Comes again', later: true, items: list.filter((x) => x.later).map((x) => x.t) }, { title: 'Done', cls: 'g-done', items: list.filter((x) => x.t.status === 'done').map((x) => x.t) }].filter((x) => x.items.length);
      $('#list').innerHTML = g.length ? g.map(groupHtml).join('') : `<h2 class="group-title"><span>${esc(title)}</span></h2>` + emptyHtml('month');
      return;
    }
    const groups = byDevice ? deviceGroups() : meta.view === 'all' ? allGroups() : meta.view === 'done' ? doneGroups() : todayGroups();
    const html = groups.filter((g) => g.items.length).map(groupHtml).join('');
    const hasOpen = groups.some((g) => g.items.length && g.cls !== 'g-done');
    $('#list').innerHTML = (meta.view === 'today' && !hasOpen ? emptyHtml('today') : '') + (html || (meta.view !== 'today' ? emptyHtml(meta.view) : ''));
  }
  $('#by').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { meta.byDevice = !!b.dataset.v; saveMeta(); renderList(); } });
  $('#head').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('read' in b.dataset) { readDay(); return; }
    if ('hours' in b.dataset) { openSettings('hours'); return; }
    if (b.dataset.open) { openEdit(b.dataset.open); return; }
    if (b.dataset.month) { const m = asDate(monthAt); monthAt = P.ymd(new Date(m.getFullYear(), m.getMonth() + +b.dataset.month, 1)); renderHero(); return; }
    if (b.dataset.day === undefined) return;
    day = b.dataset.day && b.dataset.day !== todayStr() ? b.dataset.day : null;
    monthAt = dayShown().slice(0, 8) + '01';
    slot = day ? { due: day } : null;
    renderHero(); renderList(); updatePreview();
  });

  let syncState = 'idle';
  let lastError = '';
  function ago(ms) {
    if (!ms) return 'never';
    const s = Math.round((Date.now() - ms) / 1000);
    if (s < 45) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    return new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  let pillState = '';
  function renderPill() {
    if (pillState !== syncState) { pillState = syncState; if (syncState === 'ok') live(); }
    const n = dirty.size;
    const map = {
      idle: ['busy', 'Starting…'],
      syncing: ['busy', 'Syncing…'],
      ok: ['ok', n ? `${n} to sync` : 'Synced ' + ago(meta.lastSyncAt).replace('just now', '')],
      offline: ['off', n ? `Offline · ${n} saved here` : 'Offline'],
      badkey: ['bad', 'Pair again'],
      unpaired: ['idle', 'This device only'],
    };
    const [cls, text] = map[syncState] || map.idle;
    const pill = $('#sync-pill');
    pill.className = 'pill ' + cls;
    $('.pill-text', pill).textContent = text;
    pill.title = syncDetail();
    if ($('#devices-dialog').open) renderDevices();
  }
  function syncDetail() {
    if (syncState === 'ok') return `Synced with your PC ${ago(meta.lastSyncAt)}.`;
    if (syncState === 'offline') return `${lastError || "Can't reach your PC"}. Everything is saved on this device and will sync automatically when it's on the same Wi-Fi/network as your PC.`;
    if (syncState === 'badkey') return 'Your PC did not accept this pairing code. Enter the current code from the PC (Settings → Connect a phone).';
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
    board.devices = near.devices;
    if ($('#devices-dialog').open) renderDevices();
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
          ? 'Type the PC address and pairing code from Task String → Settings → Connect a phone on the PC. Or scan the QR code there with this phone\'s camera.'
          : 'Enter the pairing code shown on your PC (Task String → Settings → Connect a phone).';
      if (NATIVE && meta.server && !$('#pair-host').value) {
        try { $('#pair-host').value = new URL(meta.server).hostname; } catch (e) { /* ignore */ }
      }
    }
  }

  function render() {
    if (meta.view === 'month' && !monthAt) monthAt = dayShown().slice(0, 8) + '01';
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
    if (el.showPopover) { el.popover = 'manual'; if (el.matches(':popover-open')) el.hidePopover(); el.showPopover(); } // above an open sheet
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
      } else if (typeof t.by === 'string' && t.by !== cur.by) { cur.by = t.by; changed = true; } // the PC knows who added it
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
      if (syncState === 'ok') live();
    }
  }

  // ---------------------------------------------------------------- live: news at once, the wall's look, texts between devices
  const me = () => (isLocalPC ? 'pc' : meta.deviceId);
  const board = { rev: 0, name: '', devices: [], texts: [], look: null, oldUntil: 0 };
  const post = (path, body, ms) => fetchT(base() + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TaskBridge-Key': meta.key },
    body: JSON.stringify(Object.assign({ deviceId: me(), deviceName: isLocalPC ? undefined : meta.deviceName }, body)) }, ms || 6000);
  let liveOn = false;
  /** Asks the PC to answer as soon as something is new. Ends when the page is hidden or the PC is gone. */
  async function live() {
    if (liveOn || Date.now() < board.oldUntil) return;
    liveOn = true;
    try {
      while (!document.hidden && syncState === 'ok' && meta.key) {
        const r = await post('/api/live', { rev: board.rev, wait: board.rev ? 20 : 0 }, 26000);
        if (r.status === 404) { board.oldUntil = Date.now() + 60e3; break; } // the PC has an older version: the page asks every few seconds, as before, and looks again in a minute in case the PC was updated
        if (!r.ok) break;
        takeNews(await r.json());
      }
    } catch (e) { /* the next sync starts it again */ }
    liveOn = false;
    if (!document.hidden && syncState === 'ok' && Date.now() >= board.oldUntil) setTimeout(live, 3000);
  }
  function takeNews(n) {
    const texts = JSON.stringify(board.texts);
    Object.assign(board, { rev: n.rev || 1, name: n.name || '', devices: n.devices || [], texts: n.texts || [], look: n.look || null });
    if (n.look) L.setWall(n.look);
    if (n.ids && JSON.stringify(n.ids) !== JSON.stringify(meta.ids)) { meta.ids = n.ids; saveMeta(); renderList(); }
    if (n.epoch !== meta.epoch || n.seq !== meta.lastSeq) sync();
    if (JSON.stringify(board.texts) !== texts) renderInbox();
    if ($('#devices-dialog').open) renderDevices();
  }
  async function sendText(to, text) {
    try { if ((await post('/api/send', { to, text })).ok) return true; } catch (e) { /* said below */ }
    toast("Couldn't send it. Your PC has to be on and on the same Wi-Fi.", 7000);
    return false;
  }
  function renderInbox() {
    const el = $('#inbox');
    if (NATIVE && NATIVE.sentSeen && !document.hidden) NATIVE.sentSeen(board.texts.map((t) => t.id).join(' '));
    el.hidden = !board.texts.length;
    el.innerHTML = board.texts.slice(-5).reverse().map((t) => {
      const link = (t.text.match(/https?:\/\/[^\s<>"]+/) || [''])[0].replace(/[).,;!?]+$/, '');
      return `<article class="sent on-soft" data-text="${esc(t.id)}"><p class="who">From ${esc(t.name)}, ${esc(sinceText(t.at))}</p><p>${esc(t.text)}</p>
        <div class="row">${link ? `<a class="btn primary small" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Open link</a>` : ''}<button class="btn small" type="button" data-do="copy">Copy</button><button class="btn small" type="button" data-do="task">Make a task</button><button class="btn small" type="button" data-do="gone">Remove</button></div></article>`;
    }).join('');
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* plain http or an old browser */ }
    const a = document.createElement('textarea');
    a.value = text; a.setAttribute('readonly', ''); a.style.position = 'fixed'; a.style.opacity = '0';
    document.body.append(a); a.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { /* not allowed */ }
    a.remove();
    return ok;
  }
  $('#inbox').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-do]');
    if (!b) return;
    const t = board.texts.find((x) => x.id === b.closest('[data-text]').dataset.text);
    if (!t) return;
    if (b.dataset.do === 'copy') { toast(await copyText(t.text) ? 'Copied' : 'The browser did not let me copy it.'); return; }
    if (b.dataset.do === 'task') addTask(VoiceNote.fromShare(t.text, !VoiceNote.words(t.text), P.parseTask, new Date()));
    board.texts = board.texts.filter((x) => x !== t);
    renderInbox();
    try { await post('/api/send/got', { ids: [t.id] }); } catch (err) { /* it comes back with the next news */ }
  });

  const devDlg = $('#devices-dialog');
  let sendTo = '';
  function renderDevices() {
    const on = syncState === 'ok', rows = [];
    const seen = (s) => { const d = new Date(s * 1000); return (P.ymd(d) === todayStr() ? 'today at ' : P.formatDay(P.ymd(d)) + ' at ') + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
    const code = (id) => (meta.ids.find((m) => m.id === id) || {}).code || '', named = (id, name) => (code(id) ? `${name} · ${code(id)}` : name);
    const row = (id, name, live_, text) => rows.push(`<li class="set-row"><i>${id === 'pc' ? ICON.pc : ICON.phone}</i><span class="set-text"><b>${esc(name)}</b><small>${live_ ? '<span class="dot ok"></span> ' : ''}${esc(text)}</small></span><span class="val code">${code(id) ? 'ID ' + esc(code(id)) : ''}</span></li>`);
    if (!isLocalPC) row(meta.deviceId, meta.deviceName, true, 'This device');
    if (isLocalPC || on || board.name) row('pc', board.name || 'Your PC', on, isLocalPC ? 'This PC' : on ? 'Connected' : 'Not reached');
    const others = board.devices.filter((d) => d.id !== meta.deviceId);
    others.forEach((d) => row(d.id, d.name, d.online && on, d.online && on ? 'Connected' : 'Last here ' + seen(d.lastSeen)));
    $('#d-list').innerHTML = rows.join('');
    $('#d-status').innerHTML = `<span class="dot ${$('#sync-pill').className.split(' ')[1] || ''}"></span><span>${esc(syncDetail())}</span>`;
    $('#d-connect').hidden = !isLocalPC;
    $('#d-connect').textContent = others.length ? 'Connect another phone' : 'Connect a phone';
    const to = (isLocalPC ? [] : [['pc', board.name || 'Your PC']]).concat(others.slice(0, 4).map((d) => [d.id, others.some((o) => o !== d && o.name === d.name) ? named(d.id, d.name) : d.name]));
    $('#d-send').hidden = !on || !board.rev || !to.length;
    if (!to.some(([id]) => id === sendTo)) sendTo = to.length ? to[0][0] : '';
    const html = to.map(([id, name]) => `<button type="button" data-v="${esc(id)}" aria-pressed="${id === sendTo}">${esc(name)}</button>`).join('');
    $('#d-to-row').hidden = to.length < 2;
    $('#d-go').textContent = to.length === 1 ? `Send to ${to[0][1]}` : 'Send';
    if ($('#d-to').innerHTML !== html) $('#d-to').innerHTML = html;
  }
  function openDevices() { renderDevices(); devDlg.showModal(); sync(); }
  $('#d-to').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { sendTo = b.dataset.v; renderDevices(); } });
  $('#d-sync').addEventListener('click', () => sync().then(renderDevices));
  $('#d-connect').addEventListener('click', () => { devDlg.close(); openSettings('connect'); });
  $('#d-go').addEventListener('click', async () => {
    const text = $('#d-text').value.trim();
    if (!text) { $('#d-text').focus(); return; }
    const to = $(`#d-to [data-v="${sendTo}"]`);
    if (!await sendText(sendTo, text)) return;
    $('#d-text').value = '';
    devDlg.close();
    toast(`Sent to ${to ? to.textContent : 'the other device'}`);
  });

  // ---------------------------------------------------------------- design and colours
  const lookDlg = $('#look-dialog');
  let lookPart = 'design', lookGroup = '';
  const PICTURE = {
    one: '<svg viewBox="0 0 140 96" preserveAspectRatio="none"><path d="M34 0V26C34 34 42 36 42 44S26 54 26 62S34 72 34 78V96" fill="none" stroke="var(--page-accent)" stroke-width="2.5"/></svg><i class="l" style="left:54px;top:42px;height:20px"></i><i class="t" style="left:54px;top:16px;width:52px"></i><i class="t" style="left:54px;top:80px;width:40px"></i>', // small pictures of the designs, in the colours that are on
    string: '<i class="s1"></i><i class="s2"></i><i class="a" style="height:34px;line-height:34px">7</i><i class="b" style="left:62px;right:10px;width:auto;top:14px;height:34px"></i><i class="t" style="left:17px;top:54px;width:2px;height:36px;background:var(--page-accent)"></i><i class="l" style="left:30px;top:56px"></i><i class="l" style="left:30px;top:74px"></i>',
    boxes: '<i class="s1"></i><i class="s2"></i><i class="a">7</i><i class="b"></i><i class="c"></i>',
    day: '<i class="t" style="left:12px;top:14px;width:54px;height:6px;background:var(--page-text)"></i><i class="l" style="left:12px;top:30px;height:54px"></i><i class="t" style="left:20px;top:42px;width:10px"></i><i class="t" style="left:20px;top:58px;width:10px"></i><i class="t" style="left:20px;top:74px;width:10px"></i><i class="l" style="left:40px;right:20px;top:36px;background:var(--soft-base)"></i><i class="t" style="left:40px;right:20px;top:58px;background:var(--card-accent)"></i>',
    list: '<i class="t" style="left:12px;top:16px;width:70px;height:10px;background:var(--page-text)"></i><i class="t" style="left:12px;top:42px;width:86px"></i><i class="t" style="left:12px;top:58px;width:64px"></i><i class="t" style="left:12px;top:74px;width:78px"></i>',
    classic: '<i class="l" style="left:12px;top:12px;height:38px"></i><i class="t" style="left:20px;top:20px;width:50px;height:5px;background:var(--card-text)"></i><i class="b" style="left:20px;top:32px;width:20px;height:12px"></i><i class="b" style="left:44px;top:32px;width:20px;height:12px"></i><i class="l" style="left:12px;top:56px;height:30px"></i>',
  };
  const pick = (items, now, what, cls) => `<div class="pick ${cls || ''}" data-pick="${what}">${items.map(([v, label, mark]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${String(v) === String(now)}"${mark ? ` class="mark" aria-label="${esc(label)}" title="${esc(label)}"` : ''}>${mark || esc(label)}</button>`).join('')}</div>`;
  const range = (id, label, says, min, max, step, value, cls) => `<label class="range ${cls || ''}"><span><span>${label}</span><span data-says="${id}">${esc(says)}</span></span><input type="range" data-range="${id}" min="${min}" max="${max}" step="${step}" value="${value}"></label>`;
  function renderLook() {
    const c = L.chosen, now = L.current(), kit = L.kitOf(now), body = $('#l-body'), at = body.parentElement.parentElement.scrollTop;
    setSeg('#l-part', lookPart);
    if (lookPart === 'design') {
      body.innerHTML = `<div class="samples">${L.DESIGNS.map(([id, name, what]) => `<button class="sample" type="button" data-design-is="${id}" aria-pressed="${c.design === id}"><span class="pic" aria-hidden="true">${PICTURE[id]}</span><b>${name}</b><small>${what}</small></button>`).join('')}</div>`;
    } else if (lookPart === 'theme') {
      const modes = [['wall', 'Like my wall'], ['auto', 'Light and dark'], ['one', 'One theme'], ['own', 'My colours']];
      let html = pick(modes, c.mode, 'mode');
      if (c.mode === 'wall') {
        html += `<p class="muted">${L.wall ? `String Wall wears “${esc(L.wall.name)}”, and so does this app. When the wall changes, this changes with it.` : 'As soon as this device is connected to a PC with String Wall, it takes over the colours and letters of the wall.'}</p>${L.wall ? '<div class="samples"><button class="sample" type="button" data-theme="" aria-pressed="true"></button></div>' : ''}`;
      } else if (c.mode === 'own') {
        html += `${range('hue', 'Background', '', 0, 359, 1, c.own.hue, 'hue')}${range('accent', 'Accent', '', 0, 359, 1, c.own.accent, 'hue')}<label class="toggle"><input type="checkbox" data-own-dark ${c.own.dark ? 'checked' : ''}> Dark</label><div class="samples"><button class="sample" type="button" data-theme="" aria-pressed="true"></button></div>`;
      } else {
        const chosen = c.mode === 'auto' ? null : c.one;
        if (!lookGroup) lookGroup = now.group || 'String';
        html += (c.mode === 'auto' ? `<p class="muted">Light: ${esc(c.light)}. Dark: ${esc(c.dark)}. A light theme you choose is used by day, a dark one when the phone is dark.</p>` : '')
          + pick(L.GROUPS, lookGroup, 'group', 'slide')
          + `<div class="samples">${L.THEMES.filter((t) => t.group === lookGroup).map((t) => `<button class="sample" type="button" data-theme="${esc(t.name)}" aria-pressed="${chosen ? chosen === t.name : t.name === c.light || t.name === c.dark}"></button>`).join('')}</div>`;
      }
      if (c.mode !== 'wall' && c.mode !== 'own' && board.look) html += `<button class="btn" type="button" data-to-wall>Put “${esc(now.name)}” on my wall too</button>`;
      body.innerHTML = html;
      $$('[data-theme]', body).forEach((b) => {
        const t = b.dataset.theme ? L.THEMES.find((x) => x.name === b.dataset.theme) : now;
        b.innerHTML = `<span class="pic" aria-hidden="true"><i class="s1"></i><i class="s2"></i><i class="a">7</i><i class="b"></i><i class="c">Today</i></span><b>${esc(t.name)}</b>`;
        L.wear($('.pic', b), t, t.kit);
      });
    } else {
      const own = c.kit, mine = Object.keys(own).length || c.size !== 100 || c.close;
      const mark = (k) => `<span aria-hidden="true">${tick(k, 'todo')}</span>`;
      body.innerHTML = `<h3>Letters</h3>${pick(L.OPTIONS.letters.map((x) => [x, x]), kit.letters, 'letters')}
        <h3>Size of the words</h3>${pick([[90, 'Small'], [100, 'Normal'], [112, 'Large'], [125, 'Largest']], c.size, 'size')}
        ${range('corner', 'Corners', kit.corner + ' px', 0, 40, 2, kit.corner)}
        <h3>Mark to tick off</h3>${pick(L.OPTIONS.tick.map((x) => [x, x, mark(x)]), kit.tick, 'tick')}
        <h3>Cards</h3>${pick(L.OPTIONS.card, document.documentElement.dataset.card, 'card')}
        <h3>What things hang on</h3>${pick(L.OPTIONS.thread, kit.thread, 'thread')}
        <label class="toggle"><input type="checkbox" data-close-up ${c.close ? 'checked' : ''}> Less space between tasks</label>
        ${mine ? '<button class="btn ghost" type="button" data-as-theme>Back to how the theme is made</button>' : ''}`;
      $$('[data-pick="letters"] button', body).forEach((b) => { b.style.fontFamily = L.FONTS[b.dataset.v][0]; });
    }
    lookDlg.scrollTop = at;
    lookDlg.style.setProperty('--picked', 'var(--card-accent)');
  }
  function openLook() { lookPart = 'design'; lookGroup = ''; renderLook(); lookDlg.showModal(); }
  $('#look-btn').innerHTML = ICON.look;
  $('#look-btn').addEventListener('click', openLook);
  $('#l-close').addEventListener('click', () => lookDlg.close());
  $('#d-close').addEventListener('click', () => devDlg.close());
  [lookDlg, devDlg].forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));
  $('#l-part').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { lookPart = b.dataset.v; renderLook(); lookDlg.scrollTop = 0; } });
  $('#l-body').addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const box = b.closest('[data-pick]'), d = b.dataset, back = box ? `[data-pick="${box.dataset.pick}"] [data-v="${d.v}"]` : d.theme ? `[data-theme="${d.theme}"]` : d.designIs ? `[data-design-is="${d.designIs}"]` : '';
    if (d.designIs) L.set({ design: d.designIs });
    else if (d.theme) {
      const t = L.THEMES.find((x) => x.name === d.theme);
      L.set(L.chosen.mode === 'auto' ? { [L.colours(t.colors).night ? 'dark' : 'light']: t.name } : { one: t.name });
    } else if ('toWall' in d) {
      try { if (!(await post('/api/look', { wish: L.current().name })).ok) throw new Error(); toast(`Your wall gets “${L.current().name}” in a few seconds`); } catch (x) { toast("Couldn't reach your PC."); }
      return;
    } else if ('asTheme' in d) L.set({ kit: {}, size: 100, close: false });
    else if (box) {
      const what = box.dataset.pick;
      if (what === 'group') { lookGroup = d.v; }
      else if (what === 'mode') { const was = L.current(); lookGroup = ''; L.set(Object.assign({ mode: d.v }, d.v === 'one' && L.chosen.mode !== 'own' && L.THEMES.some((t) => t.name === was.name) ? { one: was.name } : {})); }
      else if (what === 'size') L.set({ size: +d.v });
      else L.setKit(what, d.v);
    } else return;
    renderLook();
    const again = back && $('#l-body ' + back);
    if (again) { again.focus({ preventScroll: true }); if (again.parentElement.classList.contains('slide')) again.scrollIntoView({ block: 'nearest', inline: 'center' }); }
  });
  $('#l-body').addEventListener('input', (e) => {
    const k = e.target.dataset.range;
    if (k === 'corner') { L.setKit('corner', +e.target.value); $('[data-says="corner"]').textContent = e.target.value + ' px'; }
    else if (k) {
      L.set({ own: Object.assign({}, L.chosen.own, { [k]: +e.target.value }) });
      const pic = $('#l-body .pic'); if (pic) L.wear(pic, L.current(), L.current().kit);
    }
  });
  $('#l-body').addEventListener('change', (e) => {
    if ('ownDark' in e.target.dataset) { L.set({ own: Object.assign({}, L.chosen.own, { dark: e.target.checked }) }); renderLook(); }
    if ('closeUp' in e.target.dataset) L.set({ close: e.target.checked });
  });
  L.onchange = () => { headShown = ''; render(); if (lookDlg.open && lookPart === 'theme' && L.chosen.mode === 'wall') renderLook(); };

  // ---------------------------------------------------------------- composer + voice
  const input = $('#new-task');
  const preview = $('#preview');
  const LONG_HINT = input.placeholder, narrow = window.matchMedia('(max-width: 720px)');
  const hint = () => { input.placeholder = listening ? 'Listening… say your task' : narrow.matches ? 'Type a task or tap the mic…' : LONG_HINT; };

  // A day or hour that was tapped goes with the next task, unless its words name another.
  const placed = (p) => (slot && !p.due && !p.time && !p.repeat ? Object.assign({}, p, { due: slot.due, time: slot.time || null })
    : slot && slot.due && !p.due && p.time ? Object.assign({}, p, { due: slot.due }) : p);
  function updatePreview() {
    const v = input.value.trim();
    showPreview(preview, v ? placed(P.parseTask(v, new Date())) : null);
    if (slot) {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.slot = ''; b.setAttribute('aria-label', `Goes to ${whenText(slot)}. Take away`);
      b.innerHTML = `${esc(whenText(slot))}${ICON.close}`;
      preview.prepend(b); preview.classList.add('on');
    }
  }
  preview.addEventListener('click', (e) => { if (e.target.closest('[data-slot]')) { slot = null; updatePreview(); input.focus(); } });
  function showPreview(preview, p, always) {
    if (!p) { preview.innerHTML = ''; preview.classList.remove('on'); return; }
    const chips = [];
    if (p.due || p.time) chips.push(`<span class="chip today">${esc(whenText(p))}</span>`);
    if (p.repeat) chips.push(`<span class="chip">${esc(P.repeatText(p.repeat, p.due))}</span>`);
    if (p.mins) chips.push(`<span class="chip">${F.spanText(p.mins)}</span>`);
    if (p.priority === 'high') chips.push('<span class="chip high">High priority</span>');
    if (p.status === 'doing') chips.push('<span class="chip doing">Starts now</span>');
    preview.innerHTML = chips.length || always ? `<span class="pv-title">${esc(p.title)}</span>${chips.join('')}` : '';
    preview.classList.toggle('on', chips.length > 0 || !!always);
  }

  function addFromText(text) { addTask(placed(P.parseTask(text, new Date()))); }
  function addTask(p) {
    const t = createTask({ title: p.title.slice(0, 500), notes: (p.notes || '').slice(0, 5000), due: p.due, time: p.time, repeat: p.repeat || null, mins: p.mins || null, priority: p.priority, status: p.status });
    input.value = '';
    if (slot && slot.time) slot = day ? { due: day } : null;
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
  hint(); window.addEventListener('resize', hint);
  function renderMic() {
    const b = $('#mic');
    b.innerHTML = listening ? ICON.stop : ICON.mic;
    b.classList.toggle('listening', listening);
    b.setAttribute('aria-label', listening ? 'Stop listening' : 'Add a task by voice');
    hint();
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
    $('#v-by').hidden = !!shared;
    $('#v-meter').hidden = stage !== 'listening';
    $('#v-meter').style.display = stage === 'listening' ? '' : 'none';
    $('#v-edit').hidden = stage !== 'heard';
    $('#v-again').hidden = stage !== 'heard' || !!shared;
    $('#v-send').hidden = stage !== 'heard' || !shared || syncState !== 'ok' || !board.rev;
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
    $('#v-by span').textContent = `Built-in voice AI · ${VoiceNote.speaks(meta.voiceLang)} · no internet needed`;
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
        if (obey(text)) { vDlg.close(); return; }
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
  /** What was said may be something to do at once and not a new task. Returns true when it was. */
  function obey(text) {
    const c = VoiceNote.command(text, active().filter((t) => t.status !== 'done'));
    if (!c) return false;
    if (c.do === 'read') { const say = c.day === 'tomorrow' ? tomorrowSentence() : briefSentence(true); toast(say, 9000); speak(say); }
    else if (c.do === 'show') showView(c.view);
    else if (c.do === 'settings') openSettings();
    else if (!c.id) toast(`I did not find “${c.words}” in your open tasks.`, 6000);
    else {
      const was = tasks.get(c.id);
      setStatus(c.id, c.do === 'start' ? 'doing' : 'done');
      toast(`${c.do === 'start' ? 'Started' : 'Done'}: ${was.title}`, 7000, { label: 'Undo', fn: () => save(tasks.get(c.id), { status: was.status, startedAt: was.startedAt, doneAt: was.doneAt }) });
    }
    return true;
  }
  function tomorrowSentence() {
    const d = P.ymd(P.addDays(new Date(), 1)), list = active().filter((t) => t.status !== 'done' && t.due === d).sort(byWhen);
    return list.length ? `Tomorrow you have ${plural(list.length, 'task')}: ${list.slice(0, 6).map((t) => t.title + (t.time ? ' at ' + P.formatTime(t.time) : '')).join('; ')}.` : 'Nothing is planned for tomorrow.';
  }
  $('#v-ok').addEventListener('click', () => {
    if (vDlg.dataset.stage === 'listening') { if (ear) { voiceStage('reading'); ear.finish(); } return; }
    if (vDlg.dataset.stage !== 'heard' || !$('#v-text').value.trim()) return;
    const task = heardTask();
    vDlg.close();
    addTask(task);
  });
  $('#v-again').addEventListener('click', hearNote);
  $('#v-send').addEventListener('click', async () => {
    const text = $('#v-text').value.trim();
    if (text && await sendText('pc', text)) { vDlg.close(); toast('Sent to your PC'); }
  });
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

  function readDay() {
    speak(greeting() + '. ' + briefSentence(true));
  }
  function speak(text) {
    if (NATIVE) { NATIVE.speak(text, meta.voiceLang || ''); return; }
    if (!('speechSynthesis' in window)) { toast("This browser can't read aloud."); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    if (meta.voiceLang) u.lang = meta.voiceLang;
    speechSynthesis.speak(u);
  }

  // ---------------------------------------------------------------- list interactions
  $('#list').addEventListener('click', (e) => {
    if (e.target.closest('[data-all-today]')) {
      const late = todayGroups()[1].items, was = late.map((t) => [t.id, t.due]);
      late.forEach((t) => save(t, { due: todayStr() }));
      toast(`Moved ${plural(was.length, 'task')} to today`, 6000, { label: 'Undo', fn: () => was.forEach(([id, due]) => save(tasks.get(id), { due })) });
      return;
    }
    if (e.target.closest('[data-all-done]')) { allDone = true; renderList(); return; }
    const free = e.target.closest('[data-hour], [data-gap]');
    if (free) { slot = { due: dayShown(), time: free.dataset.hour || free.dataset.gap }; updatePreview(); input.focus(); return; }
    const btn = e.target.closest('[data-act]');
    const li = e.target.closest('[data-id]');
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
    else if (act === 'focus') openFocus(id);
    else if (act === 'find') openFind(id);
  });

  $$('.tabs [role=tab]').forEach((b) => b.addEventListener('click', () => {
    showView(b.dataset.view);
  }));
  function showView(view) {
    meta.view = view;
    day = null; monthAt = null; slot = null;
    persist(); // keeps the place for the next time
    render(); updatePreview();
    window.scrollTo(0, 0);
  }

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
    const long = [15, 30, 45, 60, 90, 120, 180, 240];
    if (t.mins && !long.includes(t.mins)) long.push(t.mins);
    $('#e-mins').innerHTML = '<option value="">Not set</option>' + long.sort((a, b) => a - b).map((m) => `<option value="${m}">${F.spanText(m)}</option>`).join('');
    $('#e-mins').value = t.mins || '';
    showLinks();
    setSeg('#e-priority', t.priority);
    setSeg('#e-status', t.status);
    editDlg.returnValue = '';
    editDlg.showModal();
  }
  // Links in the notes can be opened from here.
  $('#e-quick').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $('#e-due').value = b.dataset.days === '' ? '' : P.ymd(P.addDays(new Date(), +b.dataset.days));
    if (b.dataset.days === '') { $('#e-time').value = ''; $('#e-repeat').value = ''; }
  });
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
      priority: getSeg('#e-priority') || 'normal', status, repeat: $('#e-repeat').value || null, mins: +$('#e-mins').value || null,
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

  // ---------------------------------------------------------------- one task, and finding a time for it
  const taskDlg = $('#task-dialog'), findDlg = $('#find-dialog');
  let focusId = null, findId = null, findMins = null, found = [];
  function openFocus(id) { focusId = id; renderFocus(); taskDlg.showModal(); }
  function renderFocus() {
    const t = tasks.get(focusId);
    if (!t || t.deleted || t.status === 'done') { if (taskDlg.open) taskDlg.close(); return; }
    const live = t.status === 'doing', s = live ? standing(t) : { big: t.mins ? F.spanText(t.mins) : '', small: t.mins ? 'planned' : 'How long it takes is not set', part: 0 };
    const W = 320, H = 96, pts = F.wave(live ? [[W * 0.2, 30, 34], [W * 0.46, 34, 34], [W * 0.72, 26, 34]] : [], W, H / 2, false, 120), cut = Math.max(5, Math.round(120 * Math.min(1, s.part)));
    const n = active().filter((x) => x.status === 'todo' && x.id !== t.id && x.due === todayStr() && x.time && F.toMin(x.time) >= nowMin()).sort(byWhen)[0];
    const html = `<h2 id="t-name">${esc(t.title)}</h2><p class="muted">${esc(live ? 'Started at ' + sinceText(t.startedAt) : whenText(t) || 'No day and no time yet')}</p>${t.notes ? `<p class="t-notes">${esc(t.notes)}</p>` : ''}
      <div class="t-wave" aria-hidden="true"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path class="rest" d="M0 ${H / 2}H${W}"/>${live ? `<path d="${F.path(pts.slice(0, cut + 1))}"/>` : ''}</svg><i style="left:${pts[cut][0] / W * 100}%;top:${pts[cut][1]}px"></i></div>
      <p class="t-big">${s.big ? `<b>${esc(s.big)}</b>` : ''}<span>${esc(s.small)}</span></p>
      <div class="t-do"><button class="btn primary" type="button" data-t="${live ? 'done' : 'start'}">${live ? 'Mark as done' : 'Start'}</button><button class="btn" type="button" data-t="${live ? 'pause' : 'done'}">${live ? 'Pause' : 'Mark as done'}</button>${live ? '' : `<button class="btn ghost" type="button" data-t="find">${t.time ? 'Find another time' : 'Find a time'}</button>`}</div>
      ${n ? `<p class="muted t-next">Next: ${esc(n.title)} at ${esc(P.formatTime(n.time))}</p>` : ''}`;
    if ($('#t-body').dataset.seen !== html) { const had = taskDlg.contains(document.activeElement) && document.activeElement.dataset.t; $('#t-body').innerHTML = html; $('#t-body').dataset.seen = html; if (had) { const b = $(`#t-body [data-t="${had}"]`); if (b) b.focus(); } }
  }
  $('#t-body').addEventListener('click', (e) => {
    const b = e.target.closest('[data-t]'), id = focusId, t = tasks.get(id);
    if (!b || !t) return;
    if (b.dataset.t === 'start') setStatus(id, 'doing');
    if (b.dataset.t === 'pause') setStatus(id, 'todo');
    renderFocus();
    if (b.dataset.t === 'done') { taskDlg.close(); setStatus(id, 'done'); toast(`Done: “${t.title}”`, 4000, { label: 'Undo', fn: () => setStatus(id, t.status) }); }
    if (b.dataset.t === 'find') { taskDlg.close(); openFind(id); }
  });
  $('#t-close').addEventListener('click', () => taskDlg.close());
  $('#t-edit').addEventListener('click', () => { taskDlg.close(); openEdit(focusId); });
  setInterval(() => { if (!document.hidden && taskDlg.open) renderFocus(); }, 10000);

  function openFind(id) {
    const t = tasks.get(id);
    if (!t) return;
    findId = id; findMins = t.mins || null;
    $('#f-name').textContent = t.title;
    const usual = [[15, '15 min'], [30, '30 min'], [60, '1 h'], [120, '2 h']];
    if (findMins && !usual.some(([m]) => m === findMins)) usual.push([findMins, F.spanText(findMins)]);
    $('#f-mins').innerHTML = usual.concat([['', 'Not sure']]).map(([m, l]) => `<button type="button" data-v="${m}">${l}</button>`).join('');
    renderFind();
    findDlg.showModal();
  }
  function renderFind() {
    setSeg('#f-mins', String(findMins || ''));
    const t = tasks.get(findId), base = new Date();
    found = F.places(findMins || F.USUAL, (t.repeat && t.due >= todayStr() ? [t.due] : Array.from({ length: 14 }, (_, i) => P.ymd(P.addDays(base, i)))).map((d) => plan(d, findId)) /* a repeating task stays on its day */);
    $('#f-list').innerHTML = found.map((p, i) => `<label class="set-row"><span class="set-text"><b>${esc(P.formatDay(p.day))}, ${esc(clock(p.start))} to ${esc(clock(p.end))}</b><small>${esc(p.why)}</small></span><input class="dot-pick" type="radio" name="f-place" value="${i}"${i ? '' : ' checked'}></label>`).join('');
    $('#f-list').hidden = !found.length;
    $('#f-none').hidden = !!found.length;
    $('#f-none').textContent = `No free ${F.spanText(findMins || F.USUAL)}${t.repeat && t.due >= todayStr() ? ' on ' + longDay(t.due) : ' in the next two weeks'} between ${clock(dayFrom())} and ${clock(dayTo())}.`;
    $('#f-ok').hidden = !found.length;
    $('#f-keep').textContent = t.time ? 'Leave it where it is' : 'Keep it without a time';
    sayPlace();
  }
  const chosenPlace = () => found[+($('#f-list input:checked') || { value: 0 }).value];
  function sayPlace() { const p = chosenPlace(); if (p) $('#f-ok').textContent = `Plan it for ${P.formatDay(p.day).replace(/^To/, 'to')}, ${clock(p.start)}`; }
  $('#f-mins').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { findMins = +b.dataset.v || null; renderFind(); } });
  $('#f-list').addEventListener('change', sayPlace);
  $('#f-close').addEventListener('click', () => findDlg.close());
  $('#f-keep').addEventListener('click', () => { const t = tasks.get(findId); findDlg.close(); if (t && findMins && findMins !== t.mins) save(t, { mins: findMins }); });
  $('#f-ok').addEventListener('click', () => {
    const t = tasks.get(findId), p = chosenPlace();
    findDlg.close();
    if (!t || !p) return;
    const was = { due: t.due, time: t.time, repeat: t.repeat, mins: t.mins || null };
    save(t, { due: p.day, time: F.toHm(p.start), mins: findMins });
    toast(`“${t.title}” is at ${clock(p.start)} ${P.formatDay(p.day).replace(/^(To|Y)/, (x) => x.toLowerCase())}`, 5000, { label: 'Undo', fn: () => save(tasks.get(t.id), was) });
  });

  // ---------------------------------------------------------------- settings dialog
  const setDlg = $('#settings-dialog');
  const LANGS = [['', 'Same as this device'], ['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['en-IN', 'English (India)'],
    ['hi-IN', 'Hindi'], ['pa-IN', 'Punjabi'], ['ur-PK', 'Urdu'], ['bn-IN', 'Bengali'], ['ta-IN', 'Tamil'], ['te-IN', 'Telugu'],
    ['mr-IN', 'Marathi'], ['gu-IN', 'Gujarati'], ['es-ES', 'Spanish'], ['it-IT', 'Italian'], ['fr-FR', 'French'], ['de-DE', 'German'],
    ['pt-BR', 'Portuguese (Brazil)'], ['ar-SA', 'Arabic'], ['zh-CN', 'Chinese'], ['ja-JP', 'Japanese']];
  {
    const opt = (l) => l.map(([v, n]) => `<option value="${v}">${n}</option>`).join('');
    const inside = ([v]) => /^(|en|es|it|pt)(-|$)/.test(v);
    $('#s-lang').innerHTML = NATIVE ? `<optgroup label="Built-in voice AI">${opt(LANGS.filter(inside).map(([v, n]) => [v, v ? n : 'Automatic']))}</optgroup><optgroup label="The phone’s voice typing">${opt(LANGS.filter((l) => !inside(l)))}</optgroup>` : opt(LANGS);
  }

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
      ? 'The connection is encrypted.'
      : 'Secure mode is off: the phone page needs the PC to open, and has no microphone button.';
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
      $('#brief-note').textContent = '';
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
    $('#s-sync-status').innerHTML = `<span class="dot ${$('#sync-pill').className.split(' ')[1] || ''}"></span> ${esc(syncState === 'ok' && !isLocalPC ? 'Connected to ' + (board.name || 'your PC') : syncDetail())}`;
    $('#s-sync-more').textContent = dirty.size ? `${dirty.size} change${dirty.size === 1 ? '' : 's'} waiting` : syncState === 'ok' && !isLocalPC ? syncDetail() : '';
    $('#s-key').value = meta.key ? prettyKey(meta.key) : '';
    $('#s-server').value = meta.server || '';
    $('#s-server').placeholder = NATIVE ? 'e.g. https://192.168.1.20:8766' : 'Automatic (' + location.host + ')';
  }

  // A list, and a page for each part of it.
  let setPage = 'home';
  function showPage(name) {
    const from = setPage;
    setPage = name;
    $$('.set-page', setDlg).forEach((p) => { p.hidden = p.dataset.page !== name; });
    $('#s-title').textContent = $(`.set-page[data-page="${name}"]`).dataset.title || 'Settings';
    $('#s-back').hidden = name === 'home';
    setDlg.scrollTop = 0;
    if (name === 'home') { fillHome(); const b = $(`[data-open="${from}"]`); if (b && setDlg.open) b.focus({ preventScroll: true }); }
    if (name === 'updates') updates({});
  }
  const builtIn = () => !!(NATIVE && nativeInfo.voice && VoiceNote.can(meta.voiceLang));
  const voiceWho = () => (builtIn() ? 'Built-in voice AI' : NATIVE ? 'The phone’s own voice typing' : SR ? 'The browser’s voice typing' : 'Not in this browser');
  function fillHome() {
    $('#o-connect').hidden = !isLocalPC;
    $('#h-sync').textContent = syncState === 'ok' ? (isLocalPC ? 'On' : 'Connected to ' + (board.name || 'your PC'))
      : ({ offline: 'The PC is not reached. All is saved here', badkey: 'The pairing code is an old one', unpaired: 'Not connected to a PC' })[syncState] || 'Connecting…';
    const t = $('#c-digestTime');
    $('#h-brief').textContent = t.disabled || !t.value ? 'Set on your PC' : $('#c-digestEnabled').checked ? 'Brief at ' + P.formatTime(t.value) : 'Brief is off';
    $('#h-hours').textContent = `${clock(dayFrom())} to ${clock(dayTo())}, for your free time`;
    $('#h-from').value = F.toHm(dayFrom()); $('#h-to').value = F.toHm(dayTo());
    $('#h-voice').textContent = voiceWho() + (builtIn() ? ', works offline' : '');
    $('#h-look').textContent = L.current().name;
    $('#h-device').textContent = meta.deviceName;
  }
  function fillVoice() {
    $('#s-lang').value = meta.voiceLang || '';
    if ($('#s-lang').value !== (meta.voiceLang || '')) $('#s-lang').value = '';
    $('#v-who').textContent = voiceWho();
    $('#s-voice-note').textContent = builtIn() ? `Ready in ${VoiceNote.speaks(meta.voiceLang)}. It is inside the app: no internet, and nothing you say leaves the phone`
      : NATIVE ? (nativeInfo.voice && !VoiceNote.can('en') ? 'This phone is too old for the built-in voice AI' : 'For the built-in voice AI choose English, Spanish, Italian or Portuguese')
        : !SR ? 'Use the microphone key on your keyboard'
          : !window.isSecureContext ? 'Needs the secure (https) address' : 'Works best online';
  }
  async function openSettings(page) {
    $('#s-name').value = meta.deviceName;
    const mine = meta.ids.find((m) => m.id === (isLocalPC ? 'pc' : meta.deviceId));
    $('#s-id-row').hidden = !mine;
    $('#s-id').textContent = mine ? mine.code : '';
    $('#n-group').hidden = $('#n-title').hidden = !NATIVE;
    $('#n-brief-row').hidden = !NATIVE;
    $('#n-remind-row').hidden = !NATIVE || !NATIVE.setRemind;
    $('#ntfy-part').hidden = !!NATIVE;
    if (NATIVE) $('#n-remind').checked = nativeInfo.remind !== false;
    if (NATIVE) $('#n-brief').checked = nativeInfo.localBrief !== false;
    fillVoice();
    fillSyncBlock();
    showPage(typeof page === 'string' ? page : 'home');
    if (!setDlg.open) setDlg.showModal();
    updates({});
    fillConnectBlock();
    fillBriefBlock().then(fillHome);
  }
  $('#s-back').innerHTML = ICON.back;
  ['#h-from', '#h-to'].forEach((id) => $(id).addEventListener('change', () => {
    const a = $('#h-from').value, b = $('#h-to').value;
    if (!a || !b || F.toMin(b) - F.toMin(a) < 60) { toast('The day has to be at least one hour long'); fillHome(); return; }
    meta.dayFrom = F.toMin(a); meta.dayTo = F.toMin(b); saveMeta(); fillHome(); render();
  }));
  $('#s-back').addEventListener('click', () => showPage('home'));
  $$('[data-open]', setDlg).forEach((b) => b.addEventListener('click', () => showPage(b.dataset.open)));
  $('#h-look-row').addEventListener('click', () => { setDlg.close(); openLook(); });
  $('#v-try').addEventListener('click', () => { setDlg.close(); startVoice(); });
  $('#v-say').innerHTML = [['add', 'Call the bank tomorrow at 11', 'Adds a task'], ['speaker', 'What do I have today?', 'Reads your day aloud'], ['check', 'Mark call the bank as done', 'Ticks it off'],
    ['play', 'Start call the bank', 'Puts it in progress'], ['month', 'Show the calendar', 'Opens it']].map(([i, say, what]) => `<div class="set-row"><i>${ICON[i]}</i><span class="set-text"><b>“${say}”</b><small>${what}</small></span></div>`).join('');

  // ---------------------------------------------------------------- new versions (Updates.java on the phone, hub/updates.py on the PC)
  let upd = null, updTimer = 0;
  async function updates(ask) {
    let u = null;
    if (NATIVE && NATIVE.updates) u = await nativeCall('updates', JSON.stringify(ask));
    else if (isLocalPC) { try { const r = await post('/api/update', ask); if (r.ok) u = await r.json(); } catch (e) { /* the hub is away, for an update perhaps */ } }
    upd = u && u.state && u.state !== 'off' ? u : null;
    fillUpdates();
    clearTimeout(updTimer);
    if (upd && setDlg.open && /^(checking|downloading|installing)$/.test(upd.state)) updTimer = setTimeout(() => updates({}), 700);
  }
  function fillUpdates() {
    $('#o-updates').hidden = !upd;
    if (!upd) { if (setPage === 'updates') showPage('home'); return; }
    const s = upd.state, v = upd.version || '', size = upd.size ? ` · ${Math.round(upd.size / 1e6)} MB` : '';
    const at = upd.checkedAt ? new Date(upd.checkedAt) : null;
    const [title, more, go, act] = ({
      checking: ['Looking for a new version…', '', '', ''],
      available: [`Version ${v} is ready`, (upd.notes || 'New version') + size, 'Update now', 'install'],
      downloading: [`Downloading ${v}`, `${upd.progress || 0}%${size}`, '', ''],
      permission: [`Version ${v} is ready`, 'Android asks once if Task String may update itself', 'Allow', 'allow'],
      installing: [`Installing ${v}`, 'Task String closes for a moment', '', ''],
      error: ['That did not work', upd.message || 'Try again later', 'Try again', 'check'],
    })[s] || ['Task String is up to date', `Version ${upd.current}${at ? ' · looked ' + (P.ymd(at) === todayStr() ? 'at ' + at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : P.formatDay(P.ymd(at))) : ''}`, 'Look now', 'check'];
    $('#u-title').textContent = title;
    $('#u-more').textContent = more;
    $('#u-go').hidden = !go;
    $('#u-go').textContent = go;
    $('#u-go').dataset.act = act;
    $('#u-go').classList.toggle('primary', act === 'install' || act === 'allow');
    $('#u-bar-row').hidden = s !== 'downloading';
    $('#u-bar').value = upd.progress || 0;
    $$('[name="u-channel"]').forEach((r) => { r.checked = r.value === upd.channel; });
    $('#u-auto').checked = !!upd.auto;
    $('#u-auto-note').textContent = NATIVE ? 'On Wi-Fi, while you are not using the app' : 'While you are not using this PC';
    $('#h-updates').textContent = s === 'available' || s === 'permission' ? title : `Version ${upd.current}${upd.channel === 'beta' ? ' · Beta' : ''}`;
  }
  $('#u-go').addEventListener('click', (e) => updates({ do: e.currentTarget.dataset.act }));
  $('#u-auto').addEventListener('change', (e) => updates({ auto: e.target.checked }));
  $$('[name="u-channel"]').forEach((r) => r.addEventListener('change', () => updates({ channel: r.value, do: 'check' })));
  let offered = 0, looking = false;
  function offerUpdate() {
    if (!upd || !/^(available|permission)$/.test(upd.state) || document.querySelector('dialog[open]') || Date.now() - offered < 3600e3) return;
    offered = Date.now();
    toast(`Task String ${upd.version} is ready`, 15000, { label: 'Update', fn: () => openSettings('updates') });
  }
  nativeEvents.update = (u) => { upd = u; fillUpdates(); offerUpdate(); };
  /** When the app is opened. Whoever holds the versions looks at most every 10 minutes. */
  async function lookForUpdate() {
    if (looking || !(isLocalPC || (NATIVE && NATIVE.updates))) return;
    looking = true;
    await updates({ do: 'look' });
    for (let i = 0; i < 40 && upd && upd.state === 'checking'; i++) { await new Promise((r) => setTimeout(r, 700)); await updates({}); }
    looking = false;
    offerUpdate();
  }
  nativeEvents.showUpdates = () => { if (!document.querySelector('dialog[open]')) openSettings('updates'); };

  $('#settings-btn').innerHTML = ICON.settings;
  $('#settings-btn').addEventListener('click', () => openSettings());
  $$('[data-ic]').forEach((i) => { i.innerHTML = ICON[i.dataset.ic]; });
  $$('.close').forEach((b) => { b.innerHTML = ICON.close; });
  $('#s-close').addEventListener('click', () => setDlg.close());
  setDlg.addEventListener('click', (e) => { if (e.target === setDlg) setDlg.close(); });
  editDlg.addEventListener('click', (e) => { if (e.target === editDlg) editDlg.close(''); });

  $('#s-name').addEventListener('change', (e) => { meta.deviceName = e.target.value.trim() || nativeInfo.deviceName || guessDeviceName(); persist(); tellDevice(); });
  $('#s-lang').addEventListener('change', (e) => { meta.voiceLang = e.target.value; persist(); fillVoice(); });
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
  nativeEvents.look = () => openLook();
  nativeEvents.resume = () => { lookForUpdate(); nativeEvents.changed(); nativeCfgAt = 0; render(); sync(); }; // also re-read the brief time from the PC
  nativeEvents.voice = () => { if (!document.querySelector('dialog[open]')) nativeVoice(); };
  nativeEvents.add = () => { if (!document.querySelector('dialog[open]')) input.focus(); };

  $('#pair-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const k = normKey($('#pair-input').value);
    if (k.length < 8) { toast('That code looks too short. It looks like ABCD-EFGH-JKMN.'); return; }
    if (NATIVE) {
      const host = $('#pair-host').value.trim();
      if (!host) { toast("Enter your PC's address too. It's shown on the PC under Settings → Connect a phone.", 8000); $('#pair-host').focus(); return; }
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
      if (isLocalPC) { openSettings('connect'); return; }
      meta.pairDismissed = false;
      tellDevice();
      renderPairCard();
      $('#pair-card').scrollIntoView({ block: 'center' });
      if (!NATIVE) $('#pair-input').focus();
      return;
    }
    openDevices();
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
  $$('.tabs [role=tab]').forEach((b) => b.insertAdjacentHTML('afterbegin', ICON[b.dataset.view]));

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
    if (nativeInfo.updates) setTimeout(() => nativeEvents.showUpdates(), 0);
    if (nativeInfo.task) setTimeout(() => nativeEvents.task({ id: nativeInfo.task }), 0);
  }
  persist();
  render();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  (async () => {
    if (isLocalPC) await autoPairLocal();
    sync();
    lookForUpdate();
  })();

  // The PC's own page checks its hub every 3 s, a phone every 8 s (only while it is on screen).
  setInterval(() => { if (!document.hidden && syncState !== 'offline' && (!liveOn || Date.now() - meta.lastSyncAt > 30000)) sync(); }, isLocalPC ? 3000 : 8000);
  setInterval(() => { if (!document.hidden && syncState === 'offline') sync(); }, isLocalPC ? 5000 : 30000);
  if (isLocalPC) { pollNearby(); setInterval(pollNearby, 2000); }
  setInterval(() => { renderHero(); renderPill(); if (design() === 'one' && !document.hidden && !$('#list').contains(document.activeElement)) renderList(); }, 60000);
  window.addEventListener('online', () => sync());
  window.addEventListener('focus', () => { sync(); if (isLocalPC) lookForUpdate(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); renderInbox(); sync().then(live); } });
  window.addEventListener('storage', (e) => {
    if (e.key && e.key.indexOf('tb.') === 0) { loadState(); render(); }
  });
})();
