// What the page itself makes of many sentences and links, so the desktop apps can be compared with it.
const path = require('path');
const { parseTask } = require('../../web/parser.js');
const { cases } = require('../../tests/parser.json');
const extra = ['29 feb dentist', 'x on the 31st', 'call 12/20', 'call 31/12/27', 'pay 2026-02-30', 'meet at 25:00', 'café tomorrow at 7.30 pm', 'every 31st pay', 'gym every mon and thu at 6', 'lunch in 2 weeks at noon',
  'call dad!', 'urgent', 'tomorrow', 'to be or not to be', 'send 3 files by 4', 'on fridays read', 'every 29 feb party', 'daily at 7', 'start now', 'by the 5th finish it', 'from 9 am walk', "remind me at 9 o'clock", 'Every other week call Sam on Tuesday',
  'finish today evening', 'this morning run', 'midnight snack', '', '   ', 'ok, and then', 'each weekday 9:15 standup', 'every 3 months oil change starting 1 march', 'Review, tomorrow, at 5 pm.'];
const at = [new Date(2026, 11, 11, 8, 30), new Date(2027, 0, 31, 19, 5), new Date(2028, 1, 29, 0, 1), new Date(2027, 11, 31, 23, 59)];
const words = [];
for (const now of at) for (const us of [false, true]) for (const c of cases.map((x) => x[0]).concat(extra)) {
  const pad = (n) => String(n).padStart(2, '0');
  words.push({ input: c, now: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`, us, got: parseTask(c, now, { monthFirst: us }) });
}
const qrcode = require(path.join('..', '..', 'web', 'vendor', 'qrcode.js'));
const qr = ['A', 'http://192.168.1.20:8765/phone', 'http://192.168.1.20:8765/phone#key=ABCD-EFGH-JKMN&fp=' + 'a1'.repeat(32), 'x'.repeat(122), 'x'.repeat(180), 'x'.repeat(213)].map((text) => {
  const q = (qrcode.default || qrcode)(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount();
  return { text, rows: Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => (q.isDark(r, c) ? '1' : '0')).join('')) };
});
process.stdout.write(JSON.stringify({ words, qr }));
