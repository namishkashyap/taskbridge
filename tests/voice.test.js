// Run: node tests/voice.test.js - what was said, as a task (web/voice.js)
const assert = require('assert');
const { parseTask } = require('../web/parser.js');
const { toTask } = require('../web/voice.js');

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
console.log(`All ${cases.length} voice note cases passed`);
