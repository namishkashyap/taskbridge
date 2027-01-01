// Run: node tests/parser.test.js
const assert = require('assert');
const { parseTask } = require('../web/parser.js');

const NOW = new Date(2026, 11, 11, 8, 30); // Friday 11 Dec 2026, 08:30
const P = (s) => parseTask(s, NOW, { monthFirst: false });

const cases = require('./parser.json').cases;   // the desktop apps are held to the same cases

let fails = 0;
for (const [input, want] of cases) {
  const got = P(input);
  try {
    for (const k of Object.keys(want)) assert.strictEqual(got[k], want[k], k);
    console.log('  ok   ' + input);
  } catch (e) {
    fails++;
    console.log('  FAIL ' + input + '\n       want ' + JSON.stringify(want) + '\n       got  ' + JSON.stringify(got));
  }
}

// The next day of a repeating task: the same cases as the Android app and String Wall
const { repeatAfter, repeatText } = require('../web/parser.js');
const series = require('./repeat.json').cases;
for (const [rep, due, after, next] of series) assert.strictEqual(repeatAfter(rep, due, after), next, [rep, due, after].join(' '));
assert.deepStrictEqual([['1w', '2026-12-14'], ['w135'], ['w12345'], ['2w'], ['1m5'], ['1d'], [null]].map((x) => repeatText(...x)),
  ['Every Monday', 'Every Mon, Wed and Fri', 'Every weekday', 'Every 2 weeks', 'Every month', 'Every day', '']);
console.log(`All ${series.length} repeat cases passed`);

// US-style dates
assert.strictEqual(parseTask('Send invoice 12/20', NOW, { monthFirst: true }).due, '2026-12-20');

console.log(fails ? `\n${fails} of ${cases.length} failed` : `\nAll ${cases.length} parser cases passed`);
process.exit(fails ? 1 : 0);
