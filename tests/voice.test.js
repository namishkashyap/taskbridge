// Run: node tests/voice.test.js - what was said, as a task (web/voice.js)
const assert = require('assert');
const { parseTask } = require('../web/parser.js');
const { toTask, fromShare, words, command, speaks } = require('../web/voice.js');

const NOW = new Date(2026, 11, 11, 8, 30); // Friday 11 Dec 2026, 08:30
const T = (s) => toTask(s, parseTask, NOW);
const long = 'Prepare the brand presentation for the new customer. Bring three printed copies and the color book. The meeting is on Tuesday at 11 a.m.';
const cases = [
  ['Call the client tomorrow at 3 p.m.', { title: 'Call the client', due: '2026-12-12', time: '15:00', notes: '' }],
  ['Finish the logo by Friday at 5 p.m. Urgent.', { title: 'Finish the logo', time: '17:00', priority: 'high', notes: '' }],
  // A long note: the first sentence is the title, the rest are notes, and the day may come later
  [long, { title: 'Prepare the brand presentation for the new customer', due: '2026-12-15', time: '11:00',
    notes: 'Bring three printed copies and the color book. The meeting is on Tuesday at 11 am.' }],
  // A day in the first sentence wins over one in the rest
  ['Send the invoice tomorrow. ' + long, { title: 'Send the invoice', due: '2026-12-12' }],
  // A long note without a full stop stays whole
  ['buy ' + 'milk and bread and '.repeat(8) + 'eggs', { title: 'Buy ' + 'milk and bread and '.repeat(8) + 'eggs', notes: '' }],
];
for (const [said, want] of cases) {
  const got = T(said);
  for (const k of Object.keys(want)) assert.strictEqual(got[k], want[k], said + ' -> ' + k);
}
// Shared from another app
const S = (s) => fromShare(s, !words(s.split('\n').slice(1).join('\n') || s), parseTask, NOW);
const url = 'https://www.example.com/logo?x=1';
const shares = [
  ['10 logos of December 2026\n' + url, { title: '10 logos of December 2026', due: null, notes: url }],
  [url, { title: 'Look at example.com', due: null, notes: url }],
];
for (const [said, want] of shares) { const got = S(said); for (const k of Object.keys(want)) assert.strictEqual(got[k], want[k], said + ' -> ' + k); }
const M = (s) => fromShare(s, false, parseTask, NOW);
const msg = 'Hi! Can we meet tomorrow at 5pm? The link is ' + url;
assert.deepStrictEqual([M(msg).due, M(msg).time, M(msg).notes, M(msg).status], ['2026-12-12', '17:00', msg, 'todo']);
assert.deepStrictEqual([M('Bring the samples on Monday').title, M('Bring the samples on Monday').notes], ['Bring the samples', '']);
const endless = 'word '.repeat(60).trim();
assert.ok(M(endless).title.length <= 100 && M(endless).notes === endless);
console.log('All share cases passed');
console.log(`All ${cases.length} voice note cases passed`);
// Things to do at once
const open = [{ id: '1', title: 'Call the bank' }, { id: '2', title: 'Call mom' }, { id: '3', title: 'Send the invoice to Leo' }];
const C = (s) => { const c = command(s, open); return c && [c.do, c.view || c.day || c.id].filter((x) => x !== undefined).join(' '); };
const said = [['What do I have today?', 'read today'], ["What's tomorrow?", 'read tomorrow'], ['Read my day.', 'read today'], ['What is planned for tomorrow?', 'read tomorrow'], ['Show the calendar.', 'show month'], ['Open all tasks', 'show all'],
  ['Please show me my done tasks', 'show done'], ['Open settings', 'settings'], ['Mark call the bank as done.', 'done 1'], ["I'm done with the invoice", 'done 3'], ['Tick off call mom', 'done 2'], ['Start call mom', 'start 2'],
  ['Mark the garden fence as done', 'done '], ['Mark call as done', 'done '], ['Call the bank tomorrow at 11', null], ['Start the new website', null], ['Open a bank account', null], ['Show Anna the photos today', null], ['Finish the report', null],
  ['Read the contract', null], ['What about the calendar for Leo', null]];
for (const [s, want] of said) assert.strictEqual(C(s), want, s);
assert.strictEqual(speaks(''), 'English'); assert.strictEqual(speaks('pt-BR'), 'Portuguese'); assert.strictEqual(speaks('hi-IN'), '');
console.log(`All ${said.length} spoken commands passed`);
