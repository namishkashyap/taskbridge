/*
 * Task String - turns what you type or say into a task.
 *   "Call bank tomorrow at 11am"        -> Call bank          due tomorrow 11:00
 *   "Remind me to pay rent on Monday"   -> Pay rent           due next Monday
 *   "Finish report by 5 p.m. urgent"    -> Finish report      today 17:00, high priority
 *   "Write blog post starting now"      -> Write blog post    in progress, today
 *   "Gym every Monday at 7am"           -> Gym                next Monday 07:00, every week
 * Works in the browser (window.TaskParser) and in Node (require) for tests.
 */
(function (root) {
  'use strict';

  var WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  var WD_SHORT = { sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6 };
  var MONTHS = {
    jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3, may: 4,
    jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8, september: 8,
    oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11
  };
  var NUM = {
    a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
    nine: 9, ten: 10, eleven: 11, twelve: 12
  };
  var NUM_WORDS = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve';
  var MONTH_RE = 'january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec';
  var DAYPART_TIME = { morning: '09:00', afternoon: '14:00', evening: '18:00', night: '20:00', tonight: '20:00' };

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function fromYmd(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function toNum(s) { return /^\d+$/.test(s) ? parseInt(s, 10) : NUM[s.toLowerCase()]; }

  function nextWeekday(today, wd, includeToday) {
    var diff = (wd - today.getDay() + 7) % 7;
    if (diff === 0 && !includeToday) diff = 7;
    return addDays(today, diff);
  }

  function hour24(h, m, ampm, part) {
    if (h > 23 || m > 59) return null;
    if (ampm) {
      if (h < 1 || h > 12) return null;
      if (ampm === 'am') h = h === 12 ? 0 : h;
      else h = h === 12 ? 12 : h + 12;
    } else if (part) {
      if ((part === 'afternoon' || part === 'evening' || part === 'night' || part === 'tonight') && h < 12) h += 12;
      if (part === 'morning' && h === 12) h = 0;
    } else if (h >= 1 && h <= 6) {
      h += 12; // "at 3" almost always means 3 pm
    }
    return pad(h) + ':' + pad(m);
  }

  // ---- repeating tasks ----
  // A task's `repeat` says when the next one comes: "2d" every 2 days, "1w" every week, "w135" on Monday, Wednesday
  // and Friday (0 = Sunday), "1m31" every month on the 31st or its last day, "1y29" every year. The same rule is in
  // android/.../Repeat.java and in String Wall; tests/repeat.json holds the cases all of them must agree on.
  var REPEAT = /^(?:w([0-6]{1,7})|([1-9]\d?)([dwmy])(\d{1,2})?)$/;
  function dayIn(y, m, day) { return new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate())); }

  /** The first day of the series after `after` (both 'YYYY-MM-DD'), or null when it does not repeat. */
  function repeatAfter(repeat, due, after) {
    var m = REPEAT.exec(repeat || '');
    if (!m || !due) return null;
    var from = fromYmd(due), i, d;
    if (m[1]) {
      d = fromYmd(after > due ? after : due);
      for (i = 0; i < 7; i++) { d = addDays(d, 1); if (m[1].indexOf(String(d.getDay())) >= 0) return ymd(d); }
    }
    var n = +m[2];
    if (m[3] === 'd' || m[3] === 'w') {
      var step = m[3] === 'w' ? n * 7 : n;
      var gone = Math.round((fromYmd(after) - from) / 86400000);
      return ymd(addDays(from, step * (gone < 0 ? 1 : Math.floor(gone / step) + 1)));
    }
    // "On the 31st" is the 28th in February and the 31st again in March. A task moved to another day goes on from there.
    var day = +m[4] || from.getDate(), months = m[3] === 'y' ? n * 12 : n;
    if (ymd(dayIn(from.getFullYear(), from.getMonth(), day)) !== due) day = from.getDate();
    for (i = 1; i < 2000; i++) {
      d = ymd(dayIn(from.getFullYear(), from.getMonth() + months * i, day));
      if (d > after && d > due) return d;
    }
    return null;
  }

  function repeatText(repeat, due) {
    var m = REPEAT.exec(repeat || '');
    if (!m) return '';
    if (m[1]) {
      var set = m[1].split('').sort().join('');
      if (set === '12345') return 'Every weekday';
      if (set === '06') return 'Every weekend';
      var names = set.split('').map(function (x) { var w = WEEKDAYS[x]; return w.charAt(0).toUpperCase() + w.slice(1, 3); });
      return 'Every ' + (names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' : '') + names[names.length - 1];
    }
    var n = +m[2], unit = { d: 'day', w: 'week', m: 'month', y: 'year' }[m[3]];
    if (n > 1) return 'Every ' + n + ' ' + unit + 's';
    if (unit === 'week' && due) { var name = WEEKDAYS[fromYmd(due).getDay()]; return 'Every ' + name.charAt(0).toUpperCase() + name.slice(1); }
    return 'Every ' + unit;
  }

  function parseTask(input, now, opts) {
    now = now || new Date();
    opts = opts || {};
    var monthFirst = opts.monthFirst != null ? opts.monthFirst
      : (typeof navigator !== 'undefined' && /^en-US/i.test(navigator.language || ''));
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var text = ' ' + String(input || '').replace(/\s+/g, ' ').trim() + ' ';
    text = text.replace(/\b([ap])\.\s?m\.?(?=\s|$|[,;!?])/gi, '$1m'); // "5 p.m." -> "5 pm"
    var original = text.trim();
    var due = null, time = null, part = null, priority = 'normal', status = 'todo', repeat = null, repeatDay = 0;

    function take(re, fn) {
      var m = text.match(re);
      if (!m) return false;
      if (fn && fn(m) === false) return false;
      text = text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length);
      return true;
    }

    // Filler at the start: "remind me to", "add a task", "I need to" ...
    take(/^\s*(?:please\s+)?(?:(?:can you\s+)?remind me to|remind me|add (?:a )?(?:new )?task(?: to)?|new task|i need to|i have to|i've got to|i must|to-?do)\b[:,]?/i);

    // Priority
    if (take(/\b(?:urgent(?:ly)?|asap|a\.s\.a\.p\.?|high priority|top priority|important)\b/i)) priority = 'high';
    if (take(/!{2,}|(?:^|\s)!(?=\s)/)) priority = 'high';

    // How long it takes: "for 2 hours", "for half an hour". Only before a day, a time or the end: "for 2 hour exam" stays.
    var mins = null;
    take(new RegExp('\\b(?:for|takes|taking)\\s+(?:about\\s+)?(?:(half an hour)|(\\d{1,2}(?:[.,]5)?|' + NUM_WORDS + '|an?)\\s*(?:hours?|hrs?|h)\\b(?:\\s*(?:and\\s+)?(?:(a half)|(\\d{1,2})\\s*(?:minutes?|mins?|m))\\b)?|(\\d{1,3}|' + NUM_WORDS + ')\\s*(?:minutes?|mins?|m))\\b'
      + '(?=\\s*[.,;!?]*\\s*$|\\s*,|\\s+(?:\\d|(?:at|on|by|from|before|after|around|in|today|tonight|tomorrow|tmrw|tmr|this|next|every|each|daily|weekly|monthly|starting|' + WEEKDAYS.join('|') + ')\\b))', 'i'), function (m) {
      var n = m[1] ? 30 : m[2] ? (/^an?$/i.test(m[2]) ? 1 : /^\d/.test(m[2]) ? parseFloat(m[2].replace(',', '.')) : toNum(m[2])) * 60 + (m[3] ? 30 : +(m[4] || 0)) : toNum(m[5]);
      if (!(n >= 1 && n <= 1440)) return false;
      mins = n;
    });

    // ---- repeats: "every Monday and Thursday", "every 2 weeks", "daily", "on the 5th of every month" ----
    // An end ("every day until Friday") is not something a task can have, so those words stay in the title.
    if (!/\b(?:until|till)\b/i.test(text)) {
      var DAY = '(?:' + WEEKDAYS.join('|') + '|sun|mon|tues|tue|wed|thurs|thur|thu|fri|sat)';
      var UNIT = { day: 'd', week: 'w', month: 'm', year: 'y' };
      var NTH = '(\\d{1,2})(?:st|nd|rd|th)';
      var nth = function (s) { repeatDay = +s; return repeatDay >= 1 && repeatDay <= 31; };
      take(new RegExp('\\b(?:on\\s+)?(?:the\\s+)?' + NTH + '\\s+(?:of\\s+)?(?:every|each)\\s+month\\b', 'i'), function (m) { if (!nth(m[1])) return false; repeat = '1m'; }) ||
      take(new RegExp('\\b(?:every|each)\\s+' + NTH + '(?:\\s+of\\s+(?:the|each|every)\\s+month)?\\b(?!\\s+(?:of\\s+)?(?:' + MONTH_RE + ')\\b)', 'i'), function (m) { if (!nth(m[1])) return false; repeat = '1m'; }) ||
      take(new RegExp('\\b(?:every|each)\\s+month\\s+on\\s+(?:the\\s+)?' + NTH + '\\b', 'i'), function (m) { if (!nth(m[1])) return false; repeat = '1m'; }) ||
      take(/\b(?:every|each)\s+(?:weekday|week day|working day|workday)s?\b/i, function () { repeat = 'w12345'; }) ||
      take(/\b(?:every|each)\s+weekend\b/i, function () { repeat = 'w06'; }) ||
      take(new RegExp('\\b(?:every|each)\\s+(?:(other|second|\\d{1,2}|' + NUM_WORDS + ')\\s+)?(day|week|month|year)s?\\b', 'i'), function (m) {
        var n = !m[1] ? 1 : /other|second/i.test(m[1]) ? 2 : toNum(m[1]);
        if (!n) return false;
        repeat = n + UNIT[m[2].toLowerCase()];
      }) ||
      take(/\beveryday\b(?=\s*$|\s+(?:at|by|around|from|in)\b|\s+\d)/i, function () { repeat = '1d'; }) ||
      take(/\b(?:every|each)\s+(morning|afternoon|evening|night)\b/i, function (m) { repeat = '1d'; part = m[1].toLowerCase(); }) ||
      take(new RegExp('\\b(?:(?:every|each)\\s+(' + DAY + 's?(?:(?:\\s*(?:,|&|and)\\s*)+' + DAY + 's?)*)|on\\s+((?:' + WEEKDAYS.join('|') + ')s(?:(?:\\s*(?:,|&|and)\\s*)+(?:' + WEEKDAYS.join('|') + ')s)*))(?:\\s+(morning|afternoon|evening|night))?\\b', 'i'), function (m) {
        var set = (m[1] || m[2]).toLowerCase().match(/[a-z]+/g).filter(function (w) { return w !== 'and'; })
          .map(function (w) { return WD_SHORT[w.slice(0, 3)]; }).filter(function (x, i, all) { return all.indexOf(x) === i; }).sort();
        repeat = 'w' + set.join('');
        part = m[3] ? m[3].toLowerCase() : part;
      }) ||
      // "Water the plants daily", but not "Send the daily report"
      take(/\b(daily|weekly|monthly|yearly|annually)\b(?=\s*[.!]?\s*$|\s+(?:at|on|by|around|from|starting|in the)\b|\s+\d)/i, function (m) {
        repeat = '1' + { d: 'd', w: 'w', m: 'm', y: 'y', a: 'y' }[m[1].charAt(0).toLowerCase()];
      }) ||
      take(new RegExp('\\b(?:every|each)\\s+(?=(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:' + MONTH_RE + ')|(?:' + MONTH_RE + ')\\.?\\s+\\d{1,2})\\b)', 'i'), function () { repeat = '1y'; });
      if (repeat) text = text.replace(/\b(?:starting|beginning)\s+(?:from\s+|on\s+)?(?!now)/i, 'on ');
    }

    // Start now
    if (take(/\b(?:start(?:ing|ed)?\s+(?:it\s+)?(?:right\s+)?now|right now)\b/i)) { status = 'doing'; due = ymd(today); }

    // ---- dates ----
    var DUE_PREFIX = '(?:\\b(?:by|before|due|until|for|on)\\s+)?';
    var PART = '(?:\\s+(morning|afternoon|evening|night))?';
    var gotDate = due !== null;
    function setDate(d) { due = ymd(d); gotDate = true; }

    if (!gotDate) take(new RegExp(DUE_PREFIX + '\\b(?:the\\s+)?day after tomorrow' + PART + '\\b', 'i'), function (m) { setDate(addDays(today, 2)); part = m[1] || part; });
    if (!gotDate) take(new RegExp(DUE_PREFIX + '\\b(?:tomorrow|tmrw|tmr)' + PART + '\\b', 'i'), function (m) { setDate(addDays(today, 1)); part = m[1] || part; });
    if (!gotDate) take(new RegExp(DUE_PREFIX + '\\b(today|tonight)' + PART + '\\b', 'i'), function (m) {
      setDate(today); part = m[1].toLowerCase() === 'tonight' ? 'tonight' : (m[2] || part);
    });
    if (!gotDate) take(new RegExp('\\bin\\s+(\\d+|' + NUM_WORDS + '|a|an)\\s+(days?|weeks?)\\b', 'i'), function (m) {
      var n = toNum(m[1]); if (!n) return false;
      setDate(addDays(today, /week/i.test(m[2]) ? n * 7 : n));
    });
    if (!gotDate) take(new RegExp(DUE_PREFIX + '\\bnext week\\b', 'i'), function () { setDate(nextWeekday(today, 1, false)); });
    if (!gotDate) take(new RegExp(DUE_PREFIX + '\\b(?:this\\s+)?weekend\\b', 'i'), function () { setDate(nextWeekday(today, 6, true)); });
    if (!gotDate) take(new RegExp(DUE_PREFIX + '\\b(this\\s+|next\\s+|coming\\s+)?(' + WEEKDAYS.join('|') + ')' + PART + '\\b', 'i'), function (m) {
      var which = (m[1] || '').trim().toLowerCase();
      part = m[3] || part;
      setDate(nextWeekday(today, WEEKDAYS.indexOf(m[2].toLowerCase()), which !== 'next'));
    });
    if (!gotDate) take(new RegExp('\\b(?:by|before|due|until|for|on|this|next)\\s+(sun|mon|tues|tue|wed|thurs|thur|thu|fri|sat)\\b\\.?', 'i'), function (m) {
      setDate(nextWeekday(today, WD_SHORT[m[1].toLowerCase()], true));
    });
    // "15th December", "15 dec", "the 3rd of March"
    if (!gotDate) take(new RegExp(DUE_PREFIX + '\\b(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(' + MONTH_RE + ')\\b\\.?(?:\\s+(\\d{4}))?', 'i'), function (m) {
      return setMonthDay(+m[1], MONTHS[m[2].toLowerCase()], m[3]);
    });
    // "December 15", "dec 3rd"
    if (!gotDate) take(new RegExp(DUE_PREFIX + '\\b(' + MONTH_RE + ')\\.?\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?', 'i'), function (m) {
      return setMonthDay(+m[2], MONTHS[m[1].toLowerCase()], m[3]);
    });
    // 2026-12-20
    if (!gotDate) take(/\b(\d{4})-(\d{2})-(\d{2})\b/, function (m) {
      var d = new Date(+m[1], +m[2] - 1, +m[3]);
      if (d.getMonth() !== +m[2] - 1) return false;
      setDate(d);
    });
    // 20/12 or 20/12/2026 (12/20 in the US)
    if (!gotDate) take(new RegExp(DUE_PREFIX + '\\b(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?\\b', 'i'), function (m) {
      var a = +m[1], b = +m[2];
      var day = monthFirst ? b : a, mon = (monthFirst ? a : b) - 1;
      return setMonthDay(day, mon, m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : null);
    });
    // "on the 15th"
    if (!gotDate) take(/\b(?:on|by|before|due|until)\s+the\s+(\d{1,2})(?:st|nd|rd|th)\b/i, function (m) {
      var day = +m[1];
      var d = new Date(today.getFullYear(), today.getMonth(), day);
      if (d.getMonth() !== today.getMonth()) return false;
      if (d < today) d = new Date(today.getFullYear(), today.getMonth() + 1, day);
      setDate(d);
    });

    function setMonthDay(day, mon, year) {
      if (mon == null || mon < 0 || mon > 11 || day < 1 || day > 31) return false;
      var y = year ? +year : today.getFullYear();
      var d = new Date(y, mon, day);
      if (d.getMonth() !== mon) return false;
      if (!year && d < today) d = new Date(y + 1, mon, day);
      setDate(d);
    }

    // ---- part of day ("in the morning", "this evening", "tomorrow night") ----
    take(/\b(?:in the|this|at)\s+(morning|afternoon|evening|night)\b/i, function (m) {
      part = part || m[1].toLowerCase();
      if (/^\s*this/i.test(m[0]) && !gotDate) setDate(today);
    });

    // ---- times ----
    var AT = '(?:(?:\\bat|\\bby|\\baround|\\bbefore|\\bfrom|@)\\s*)?';
    function clock(m) {
      var ampm = m[3] && m[3].toLowerCase();
      var h = +m[1];
      var t = (!ampm && (m[1].charAt(0) === '0' || h > 12)) ? hour24(h, +m[2], null, 'explicit')
        : hour24(h, +m[2], ampm, part);
      if (!t) return false; time = t;
    }
    take(new RegExp(AT + '\\b(\\d{1,2}):(\\d{2})\\s*(am|pm)?\\b', 'i'), clock) ||
    take(new RegExp('\\b(?:at|by|around|before)\\s+(\\d{1,2})\\.(\\d{2})\\s*(am|pm)?\\b', 'i'), clock) ||
    take(new RegExp(AT + '\\b(\\d{1,2})\\s*(am|pm)\\b', 'i'), function (m) {
      var t = hour24(+m[1], 0, m[2].toLowerCase(), null);
      if (!t) return false; time = t;
    }) ||
    take(new RegExp('\\b(?:at|by|around|before)\\s+(\\d{1,2}|' + NUM_WORDS + ")(?:\\s+o'?\\s?clock)?(?:\\s+(am|pm))?\\b", 'i'), function (m) {
      var t = hour24(toNum(m[1]), 0, m[2] && m[2].toLowerCase(), part);
      if (!t) return false; time = t;
    }) ||
    take(/\b(?:at|by|around|before)?\s*\b(noon|midday|midnight)\b/i, function (m) {
      time = m[1].toLowerCase() === 'midnight' ? '23:59' : '12:00';
    });

    if (!time && part) time = DAYPART_TIME[part];

    var nowHM = pad(now.getHours()) + ':' + pad(now.getMinutes());
    if (repeat) {
      if (!gotDate) {
        // The first one: today when today is one of its days and the time has not passed.
        var gone = !!time && time <= nowHM, eve = ymd(gone ? today : addDays(today, -1));
        if (repeatDay) {
          var first = dayIn(today.getFullYear(), today.getMonth(), repeatDay);
          if (ymd(first) <= eve) first = dayIn(today.getFullYear(), today.getMonth() + 1, repeatDay);
          setDate(first);
        } else if (repeat.charAt(0) === 'w') setDate(fromYmd(repeatAfter(repeat, eve, eve)));
        else setDate(gone ? fromYmd(repeatAfter(repeat, ymd(today), ymd(today))) : today);
      }
      if (/^w\d$/.test(repeat)) repeat = '1w';                   // one day a week follows the task's date
      if (/[my]$/.test(repeat)) repeat += repeatDay || +due.slice(8);
    }
    if (time && !gotDate) {
      setDate(time > nowHM ? today : addDays(today, 1));
    }

    // ---- tidy the title ----
    var title = text.replace(/\s+/g, ' ').replace(/ ([?!,])(?= |$)/g, '$1').trim();
    var CONNECT = /^(?:to|and|then)\s+/i;
    var TRAIL = /\s+(?:on|at|by|for|due|before|until|and)$/i;
    for (var i = 0; i < 4; i++) {
      title = title.replace(CONNECT, '').replace(TRAIL, '').replace(/^[\s,.;:\-]+|[\s,.;:\-]+$/g, '');
    }
    if (!title) title = original;
    title = title.charAt(0).toUpperCase() + title.slice(1);

    return { title: title, due: due, time: time, priority: priority, status: status, repeat: repeat, mins: mins };
  }

  // ---- display helpers shared with the app ----
  function formatDay(due, now) {
    if (!due) return '';
    now = now || new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var d = fromYmd(due);
    var diff = Math.round((d - today) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    if (diff === -1) return 'Yesterday';
    if (diff > 1 && diff < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
    var o = { weekday: 'short', day: 'numeric', month: 'short' };
    if (d.getFullYear() !== today.getFullYear()) o.year = 'numeric';
    return d.toLocaleDateString(undefined, o);
  }

  function formatTime(hm) {
    if (!hm) return '';
    var p = hm.split(':');
    var d = new Date(2000, 0, 1, +p[0], +p[1]);
    return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }

  var api = { parseTask: parseTask, ymd: ymd, addDays: addDays, fromYmd: fromYmd, formatDay: formatDay, formatTime: formatTime, repeatAfter: repeatAfter, repeatText: repeatText };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TaskParser = api;
})(typeof self !== 'undefined' ? self : this);
