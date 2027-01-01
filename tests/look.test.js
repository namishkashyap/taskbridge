// node tests/look.test.js - every theme can be read on every ground, and a look from the network is checked.
'use strict';
const assert = require('assert');
const L = require('../web/look.js');
let n = 0;
const pairs = (t) => {
  const b = t.base;
  return [['text', b, 7], ['text', t.inner, 4.5], ['muted', b, 4.5], ['muted', t.inner, 4.5], ['accent', b, 4.5], ['accent', t.inner, 4.5], ['edge', b, 3],
    ['accent-ink', t.accent, 4.5], ['accent-on-soft', t['accent-soft'], 4.5], ['overdue', b, 4.5], ['overdue', t['overdue-soft'], 4.5], ['overdue', t.inner, 4.5],
    ['doing', b, 4.5], ['doing', t['doing-soft'], 4.5], ['high', b, 4.5], ['high', t['high-soft'], 4.5], ['warn', b, 4.5]];
};
const bad = [];
const check = (name, colors) => {
  const c = L.colours(colors);
  for (const g of ['page', 'card', 'soft', 'strong']) for (const [what, on, need] of pairs(c[g])) {
    const got = L.contrast(c[g][what], on); n++;
    const want = g === 'strong' && what === 'text' ? 4.5 : need;
    if (got < want - 0.02 && !(what === 'text' && got > 4.5 && Math.max(L.contrast([0, 0, 0], on), L.contrast([255, 255, 255], on)) < want)) bad.push(`${name} ${g} ${what} ${got.toFixed(2)} < ${want}`);
  }
};
L.THEMES.forEach((t) => check(t.name, t.colors));
for (let h = 0; h < 360; h += 30) for (let a = 0; a < 360; a += 45) for (const dark of [false, true]) check(`own ${h} ${a} ${dark}`, L.own({ hue: h, accent: a, dark }).colors);
assert.deepStrictEqual(bad, []);
assert.strictEqual(new Set(L.THEMES.map((t) => t.name)).size, L.THEMES.length);
L.THEMES.forEach((t) => {
  assert(L.FONTS[t.kit.letters], t.name); assert(L.OPTIONS.tick.includes(t.kit.tick), t.name);
  assert(L.OPTIONS.card.some((c) => c[0] === t.kit.card), t.name); assert(L.OPTIONS.thread.some((c) => c[0] === t.kit.thread), t.name);
  assert(L.GROUPS.some((g) => g[0] === t.group), t.name); n += 5;
});
const good = { name: 'Thread', colors: L.THEMES[0].colors, kit: { letters: 'Code', corner: 99, tick: 'x"><script>', card: 'Line' } };
const c = L.clean(good);
assert.strictEqual(c.kit.corner, 40); assert.strictEqual(c.kit.tick, 'Square'); assert.strictEqual(c.kit.card, 'Line'); assert.strictEqual(c.kit.letters, 'Code');
[null, {}, { colors: ['000000'] }, { colors: ['red', 'url(x)', '1', '2', '3', '4'] }, 'x'].forEach((x) => { assert.strictEqual(L.clean(x), null); n++; });
console.log(`look: ${n} checks OK, ${L.THEMES.length} themes`);
