/*
 * The day as one string: how much of it is free, where a task fits, and the waves that are drawn from it.
 * Times are minutes since midnight. desktop/Core/Free.cs does the same; tests/free.json holds the cases both must agree on.
 */
(function (root) {
  'use strict';
  var USUAL = 30;    // how long a task is taken to be when nobody said
  var LEAST = 15;    // a shorter gap is no free time

  function toMin(hm) { return +hm.slice(0, 2) * 60 + +hm.slice(3, 5); }
  function toHm(m) { return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
  /** 90 is "1 h 30 min". */
  function spanText(m) {
    var h = Math.floor(m / 60), r = m % 60;
    return (h ? h + ' h' : '') + (h && r ? ' ' : '') + (r || !h ? r + ' min' : '');
  }

  /** The free parts between from and to. spans: [start, end] of what is planned, in any order; they may overlap. */
  function gaps(spans, from, to) {
    var out = [], at = from;
    spans.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).forEach(function (s) {
      if (s[0] - at >= LEAST && at < to) out.push([at, Math.min(s[0], to)]);
      at = Math.max(at, s[1]);
    });
    if (to - at >= LEAST) out.push([at, to]);
    return out.filter(function (g) { return g[1] - g[0] >= LEAST; });
  }
  function total(list) { return list.reduce(function (n, g) { return n + g[1] - g[0]; }, 0); }
  /** From when a day that has begun can still be planned: the next five minutes. */
  function soon(now) { return Math.ceil(now / 5) * 5; }

  /** The first gap of each day that is long enough, three days at most. days: [{ day, spans: [start, end, title], from, to }] */
  function places(need, days) {
    var out = [];
    for (var i = 0; i < days.length && out.length < 3; i++) {
      var d = days[i], g = gaps(d.spans, d.from, d.to).find(function (x) { return x[1] - x[0] >= need; });
      if (!g) continue;
      var before = d.spans.find(function (s) { return s[1] === g[0]; }), after = d.spans.find(function (s) { return s[0] === g[1]; });
      out.push({ day: d.day, start: g[0], end: g[0] + need, why: before ? 'After “' + before[2] + '”' : after ? 'Before “' + after[2] + '”' : d.spans.length ? 'Nothing else until the end of the day' : 'Nothing else has a time' });
    }
    return out;
  }

  /** Points of a string that is at rest at mid and moves at each mark. marks: [x, height, width]; one: only upwards. */
  function wave(marks, width, mid, one, steps) {
    var pts = [], n = steps || 140;
    for (var i = 0; i <= n; i++) {
      var x = width * i / n, y = 0;
      marks.forEach(function (m) { var u = (x - m[0]) / m[2]; y += m[1] * (one ? Math.exp(-u * u) : 1.6 * u * Math.exp(-u * u) * 1.46); });
      pts.push([Math.round(x * 10) / 10, Math.round((mid - y) * 10) / 10]);
    }
    return pts;
  }
  function path(pts) { return 'M' + pts.map(function (p) { return p[0] + ' ' + p[1]; }).join('L'); }

  var api = { USUAL: USUAL, LEAST: LEAST, toMin: toMin, toHm: toHm, spanText: spanText, gaps: gaps, total: total, soon: soon, places: places, wave: wave, path: path };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FreeTime = api;
})(typeof self !== 'undefined' ? self : this);
