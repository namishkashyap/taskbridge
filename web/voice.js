/*
 * Task String - voice notes. Listens, shows the words as they are said, and makes a task of them.
 * Used inside the Android app, which carries the voice model (window.VoiceNote.can says if a language works here).
 */
(function (root) {
  'use strict';
  const LANGS = ['en', 'es', 'it', 'pt'];           // what the model that comes with the app understands
  const QUIET = 2500, QUIET_OPEN = 5000, NOTHING = 12000, LONGEST = 5 * 60000, REST = 3 * 60000;

  /** The language to listen for. Without a choice: that of the phone, or English when the model does not know it. */
  const base = (lang) => {
    const l = (lang || (typeof navigator === 'object' && navigator.language) || 'en').toLowerCase().split('-')[0];
    return lang || LANGS.includes(l) ? l : 'en';
  };
  const speaks = (lang) => ({ en: 'English', es: 'Spanish', it: 'Italian', pt: 'Portuguese' })[base(lang)] || '';
  function can(lang) {
    return LANGS.includes(base(lang)) && typeof WebAssembly === 'object' && typeof DecompressionStream === 'function'
      && typeof AudioWorkletNode === 'function' && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  let worker = null, now = null, restTimer = 0;
  function engine() {
    clearTimeout(restTimer);
    if (worker) return worker;
    worker = new Worker('/voice-worker.js');
    worker.onmessage = (e) => { if (now) now.hear(e.data); };
    worker.onerror = () => { if (now) now.hear({ type: 'error', message: 'the voice engine did not start' }); };
    return worker;
  }
  function rest() { clearTimeout(restTimer); restTimer = setTimeout(() => { if (worker) worker.terminate(); worker = null; }, REST); } // gives back about 120 MB

  /** Starts listening. on: { text(words, sure), level(0..1), behind(), done(words), fail(code, message) }. Returns { finish, cancel }. */
  function listen(lang, on) {
    let stream = null, ctx = null, over = false, closing = false, text = '', began = Date.now(), heard = 0, ended = false, tick = 0, behind = false;
    function shut() {
      clearInterval(tick);
      if (stream) stream.getTracks().forEach((t) => t.stop());
      if (ctx) ctx.close().catch(() => {});
      stream = ctx = null;
    }
    function end(fn) { if (over) return; over = true; shut(); if (now === me) now = null; rest(); fn(); }
    const me = {
      hear(m) {
        if (over) return;
        if (m.type === 'text') {
          const all = (m.text + ' ' + m.open).trim();
          if (all !== text) { text = all; heard = Date.now(); }
          ended = m.ended || (ended && !m.open);
          on.text(all, m.text);
        } else if (m.type === 'behind') { behind = true; heard = Date.now(); on.behind(); }
        else if (m.type === 'done') end(() => (m.text ? on.done(m.text) : on.fail('no-speech')));
        else if (m.type === 'error') { if (worker) worker.terminate(); worker = null; end(() => on.fail('engine', m.message)); }
      },
      finish() { if (over || closing) return; closing = true; shut(); engine().postMessage({ type: 'finish' }); },
      cancel() { if (worker) worker.postMessage({ type: 'cancel' }); end(() => {}); },
    };
    if (now) now.cancel();
    now = me;
    const w = engine();
    w.postMessage({ type: 'start', lang: base(lang) });
    (async () => {
      try {
        const got = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
        if (over || closing) { got.getTracks().forEach((t) => t.stop()); return; }
        stream = got;
        ctx = new AudioContext();
        await ctx.audioWorklet.addModule('/voice-audio.js');
        if (over || closing) return;
        const node = new AudioWorkletNode(ctx, 'ear');
        node.port.onmessage = (e) => {
          if (over || closing) return;
          let sum = 0;
          for (const v of e.data) sum += v * v;
          const loud = Math.sqrt(sum / e.data.length);
          on.level(Math.min(1, loud * 8));
          if (behind && loud > 0.015) heard = Date.now(); // the words come later: go by the sound
          w.postMessage({ type: 'audio', pcm: e.data, at: Date.now() }, [e.data.buffer]);
        };
        ctx.createMediaStreamSource(stream).connect(node);
        if (ctx.state === 'suspended') await ctx.resume();
        began = Date.now();
        tick = setInterval(() => {
          const t = Date.now();
          if (text || behind ? t - heard > (ended ? QUIET : QUIET_OPEN) : t - began > NOTHING) me.finish();
          else if (t - began > LONGEST) me.finish();
        }, 250);
      } catch (e) {
        w.postMessage({ type: 'cancel' });
        end(() => on.fail(e.name === 'NotAllowedError' ? 'not-allowed' : e.name === 'NotFoundError' ? 'audio-capture' : 'mic', e.message));
      }
    })();
    return me;
  }

  /** What was said, as a task. A longer note gets its first sentence as the title and the rest as notes. */
  function toTask(said, parse, when) {
    const text = said.replace(/\s+/g, ' ').trim();
    const parts = text.replace(/\b([ap])\.\s?m\./gi, '$1m.').split(/(?<=[.!?])\s+(?=\S)/);
    if (text.length <= 90 || parts.length < 2) return Object.assign(parse(text, when), { notes: '' });
    const first = parse(parts[0], when), rest = parts.slice(1).join(' '), all = parse(rest, when);
    if (!first.due) { first.due = all.due; first.time = all.time; first.repeat = all.repeat; }
    if (!first.mins) first.mins = all.mins;
    if (all.priority === 'high') first.priority = 'high';
    return Object.assign(first, { notes: rest });
  }

  const LINK = /https?:\/\/[^\s<>"]+/g;
  /** The text without its links. */
  function words(text) { return text.replace(LINK, ' ').replace(/\s+/g, ' ').trim(); }

  /** Something shared from another app, as a task. A page keeps its own name; in a message, days and times count. */
  function fromShare(said, isPage, parse, when) {
    const text = said.trim(), rest = words(text), links = text.match(LINK) || [];
    const none = { due: null, time: null, repeat: null, mins: null, priority: 'normal', status: 'todo' };
    let t;
    if (!rest) {
      let host = 'this link';
      try { host = new URL(links[0]).hostname.replace(/^www\./, ''); } catch (e) { /* not an address after all */ }
      t = Object.assign(none, { title: 'Look at ' + host });
    } else t = isPage ? Object.assign(none, { title: rest }) : toTask(rest, parse, when);
    t.status = 'todo';
    if (t.title.length > 100) t.title = t.title.slice(0, 98).replace(/\s+\S*$/, '') + '…';
    t.notes = isPage ? links.join('\n') : t.title.endsWith('…') || t.notes || links.length ? text : '';
    return t;
  }

  /** Something to do at once, or null when it is a new task: { do: read|show|settings|done|start, ... }. open: the open tasks. */
  function command(said, open) {
    const s = said.toLowerCase().replace(/[’`]/g, "'").replace(/[.!?,“”"]/g, ' ').replace(/^(?:\s*(?:please|okay|ok|hey|hi|can you|could you))+\s/, '').replace(/\splease\s*$/, '').replace(/\s+/g, ' ').trim();
    let m;
    if (/^(read|tell me) (me )?(my|the) (day|tasks|list)$/.test(s) || /^what('s| is| are)? (on |my )?(next|(today|tomorrow)|(tasks|plan|plans|list)( for)? (today|tomorrow))$/.test(s)
      || /^what (do i have|have i got|is there|should i do)( to do| planned| due| on)?( for)?( today| tomorrow)?$/.test(s) || /^what('s| is) (planned|due|on)( for)? (today|tomorrow)$/.test(s)) return { do: 'read', day: /tomorrow/.test(s) ? 'tomorrow' : 'today' };
    if ((m = s.match(/^(?:show|open|go to)(?: me)?(?: my| the)? (today|calendar|month|all tasks|all|everything|done|finished|settings)(?: tasks| page| view)?$/))) {
      if (m[1] === 'settings') return { do: 'settings' };
      return { do: 'show', view: { today: 'today', calendar: 'month', month: 'month', done: 'done', finished: 'done' }[m[1]] || 'all' };
    }
    const find = (words) => {
      const small = /^(the|a|an|my|to|for|of|at|on|in|and|with|task)$/, parts = (x) => x.toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, ' ').split(' ').filter((w) => w && !small.test(w));
      const want = parts(words), scored = (open || []).map((t) => { const has = parts(t.title); const hit = want.filter((w) => has.includes(w)).length; return [want.length && hit === want.length ? 1 + hit / has.length : hit / (want.length || 1), t.id]; }).sort((a, b) => b[0] - a[0]);
      return want.length && scored.length && scored[0][0] >= 0.66 && !(scored[1] && scored[1][0] === scored[0][0]) ? scored[0][1] : null;
    };
    if ((m = s.match(/^(?:mark|set|tick|check) (?:off )?(.+?) (?:as |is )?(?:done|finished|complete|completed)$/) || s.match(/^(?:tick off|check off|i'm done with|i am done with|i finished|i have finished|i've finished) (.+)$/))) return { do: 'done', id: find(m[1]), words: m[1] };
    // "Start ..." may well be a new task, so it counts only when there is such a task.
    if ((m = s.match(/^(?:start|begin) (?:with |working on )?(.+)$/))) { const id = find(m[1]); return id ? { do: 'start', id: id, words: m[1] } : null; }
    return null;
  }

  const api = { can: can, speaks: speaks, command: command, listen: listen, toTask: toTask, fromShare: fromShare, words: words };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.VoiceNote = api;
})(typeof self !== 'undefined' ? self : this);
