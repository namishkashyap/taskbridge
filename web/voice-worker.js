/* Task String - turns speech into text on this device, away from the page so that it stays smooth.
 * The engine and its model are TinyASR (see THIRD_PARTY_NOTICES.md). Nothing that is said leaves the device.
 *   in:  {type:'load'}  {type:'start', lang}  {type:'audio', pcm, at}  {type:'finish'}  {type:'cancel'}
 *   out: {type:'ready'}  {type:'text', text, open, ended}  {type:'behind'}  {type:'done', text}  {type:'error', message} */
'use strict';
let x = null;          // the engine
let models = 0;
let session = 0;
let said = [];         // words that won't change any more
let open = [];         // words that still may
let sound = [];        // the whole recording, in case the words can't be followed live
let behind = false;
const text8 = new TextDecoder();
const mem = () => new Uint8Array(x.memory.buffer);
function put(bytes) { const p = x.tinyasr_alloc(bytes.length); mem().set(bytes, p); return p; }
function str(p) { if (!p) return ''; const m = mem(); let e = p; while (m[e]) e++; return text8.decode(m.slice(p, e)); }

async function bytes(name, packed) {
  const r = await fetch('/voice/' + name);
  if (!r.ok) throw new Error(name + ' is missing');
  if (!packed) return new Uint8Array(await r.arrayBuffer());
  return new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

async function load() {
  if (models) return;
  const [vad, model, wasm] = await Promise.all([bytes('vad.bin', true), bytes('model.bin', true),
    bytes('asr-relaxed.wasm').then((b) => (WebAssembly.validate(b) ? b : bytes('asr.wasm')))]);
  x = (await WebAssembly.instantiate(wasm, { env: { now: () => performance.now() / 1000 } })).instance.exports;
  const m = put(model), v = put(vad), err = x.tinyasr_alloc(512);
  mem()[err] = 0;
  models = x.tinyasr_load(m, model.length, v, vad.length, err, 512);
  const why = str(err);
  x.tinyasr_dealloc(m, model.length); x.tinyasr_dealloc(v, vad.length); x.tinyasr_dealloc(err, 512);
  if (!models) throw new Error(why || 'the voice model could not be opened');
}

function drop() { if (session) x.tinyasr_session_free(session); session = 0; }

/** Calls make(language, err) of the engine, which wants exactly one language. */
function begin(lang, make) {
  const l = new TextEncoder().encode((lang || 'en') + '\0'), p = put(l), err = x.tinyasr_alloc(512);
  mem()[err] = 0;
  const made = make(p, err);
  const why = str(err);
  x.tinyasr_dealloc(p, l.length); x.tinyasr_dealloc(err, 512);
  if (!made) throw new Error(why || 'listening could not start');
  return made;
}
let language = 'en';
function start(lang) {
  drop(); said = []; open = []; sound = []; behind = false; language = lang || 'en';
  session = begin(language, (l, err) => x.tinyasr_session_new(models, l, x.tinyasr_clock(), 0, 1, err, 512));
}

const words = (list) => list.reduce((s, w) => s + (s && !w.join ? ' ' : '') + w.text, '').trim();

function take(json) {
  let ended = false;
  for (const e of JSON.parse(json || '[]')) {
    if (e.type === 'commit') { said.push(...e.words); open = []; }
    else if (e.type === 'replace') { said = e.words.slice(); open = []; }
    else if (e.type === 'partial') open = e.open.concat(e.tail);
    else if (e.type === 'eou') ended = e.p > 0.5;
  }
  return ended;
}

function give(pcm, to) {
  const n = pcm.length, p = x.tinyasr_alloc(n * 4);
  new Float32Array(x.memory.buffer, p, n).set(pcm);
  try { return to(p, n); } finally { x.tinyasr_dealloc(p, n * 4); }
}

function hear(pcm, at) {
  if (!session) return;
  sound.push(pcm);
  if (!behind && Date.now() - at > 4000) { behind = true; postMessage({ type: 'behind' }); }
  if (behind) return;
  const json = str(give(pcm, (p, n) => x.tinyasr_session_push(session, p, n)));
  const ended = take(json);
  if (json.length > 2) postMessage({ type: 'text', text: words(said), open: words(open), ended });
}

/** The whole recording at once: many times faster than following it live. */
function whole() {
  const f = begin(language, (l, err) => x.tinyasr_file_new(models, l, 0, err, 512));
  const got = [];
  const next = () => { for (let r; (r = x.tinyasr_file_next(f));) got.push(...JSON.parse(str(r))); };
  for (const pcm of sound) { give(pcm, (p, n) => x.tinyasr_file_push(f, p, n)); next(); }
  x.tinyasr_file_finish(f); next(); x.tinyasr_file_free(f);
  return words(got);
}

let failed = false;    // after an error the rest of that recording is ignored
async function handle(m) {
  if (m.type === 'load') { await load(); postMessage({ type: 'ready' }); }
  else if (m.type === 'start') { failed = false; await load(); start(m.lang); }
  else if (failed) return;
  else if (m.type === 'audio') hear(m.pcm, m.at);
  else if (m.type === 'cancel') { drop(); sound = []; }
  else if (m.type === 'finish') {
    let text = '';
    if (behind) text = whole();
    else if (session) { take(str(x.tinyasr_session_finish(session))); text = words(said.concat(open)); }
    drop(); sound = [];
    postMessage({ type: 'done', text: text });
  }
}
let queue = Promise.resolve(); // sound that arrives while the model is still opening waits its turn
onmessage = (e) => { queue = queue.then(() => handle(e.data)).catch((err) => { failed = true; drop(); postMessage({ type: 'error', message: String((err && err.message) || err) }); }); };
