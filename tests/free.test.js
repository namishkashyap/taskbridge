// Run: node tests/free.test.js
const assert = require('assert');
const F = require('../web/free.js'), cases = require('./free.json');   // the desktop apps are held to the same cases
for (const [spans, from, to, want] of cases.gaps) assert.deepStrictEqual(F.gaps(spans, from, to), want, JSON.stringify(spans));
for (const [need, days, want] of cases.places) assert.deepStrictEqual(F.places(need, days.map(([day, spans, from, to]) => ({ day, spans, from, to }))).map((p) => [p.day, p.start, p.end, p.why]), want);
for (const [m, want] of cases.text) assert.strictEqual(F.spanText(m), want);
assert.strictEqual(F.toHm(F.toMin('09:05')), '09:05');
assert.strictEqual(F.soon(601), 605); assert.strictEqual(F.soon(600), 600);
const flat = F.wave([], 100, 20), up = F.wave([[50, 10, 8]], 100, 20, true);
assert(flat.every((p) => p[1] === 20) && Math.min(...up.map((p) => p[1])) === 10 && up[0][1] === 20, 'a busy day makes a wave, an empty one none');
console.log('All free-time cases passed');
