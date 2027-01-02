using System.Globalization;
using System.Text.RegularExpressions;

namespace TaskString.Core;

public sealed record Parsed(string Title, string? Due, string? Time, string Priority, string Status, string? Repeat, int? Mins = null);

/// <summary>
/// Turns what you type into a task, and dates into words. The same rules as web/parser.js, which explains them;
/// tests/parser.json and tests/repeat.json hold the cases both must agree on.
/// </summary>
public static class Words
{
    static readonly string[] Weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    static readonly Dictionary<string, int> Months = new()
    {
        ["jan"] = 1, ["january"] = 1, ["feb"] = 2, ["february"] = 2, ["mar"] = 3, ["march"] = 3, ["apr"] = 4, ["april"] = 4, ["may"] = 5,
        ["jun"] = 6, ["june"] = 6, ["jul"] = 7, ["july"] = 7, ["aug"] = 8, ["august"] = 8, ["sep"] = 9, ["sept"] = 9, ["september"] = 9,
        ["oct"] = 10, ["october"] = 10, ["nov"] = 11, ["november"] = 11, ["dec"] = 12, ["december"] = 12,
    };
    static readonly Dictionary<string, int> Numbers = new()
    {
        ["a"] = 1, ["an"] = 1, ["one"] = 1, ["two"] = 2, ["three"] = 3, ["four"] = 4, ["five"] = 5, ["six"] = 6, ["seven"] = 7,
        ["eight"] = 8, ["nine"] = 9, ["ten"] = 10, ["eleven"] = 11, ["twelve"] = 12,
    };
    static readonly Dictionary<string, string> PartTime = new()
    {
        ["morning"] = "09:00", ["afternoon"] = "14:00", ["evening"] = "18:00", ["night"] = "20:00", ["tonight"] = "20:00",
    };
    const string NumWords = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve";
    const string MonthWords = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec";

    // ECMAScript: \b, \d and \w mean what they mean in the page's JavaScript.
    static readonly Dictionary<string, Regex> Made = [];
    static Regex R(string pattern)
    {
        lock (Made)
        {
            if (!Made.TryGetValue(pattern, out var r)) Made[pattern] = r = new Regex(pattern, RegexOptions.IgnoreCase | RegexOptions.ECMAScript);
            return r;
        }
    }

    public static string Ymd(DateTime d) => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    public static DateTime Day(string ymd) => DateTime.ParseExact(ymd, "yyyy-MM-dd", CultureInfo.InvariantCulture);
    static string? G(Match m, int i) => m.Groups[i].Success ? m.Groups[i].Value : null;
    static int Num(string s) => int.TryParse(s, NumberStyles.None, CultureInfo.InvariantCulture, out var n) ? n : Numbers.GetValueOrDefault(s.ToLowerInvariant());

    static DateTime NextWeekday(DateTime today, int wd, bool includeToday)
    {
        var diff = (wd - (int)today.DayOfWeek + 7) % 7;
        return today.AddDays(diff == 0 && !includeToday ? 7 : diff);
    }

    static string? Hour24(int h, int m, string? ampm, string? part)
    {
        if (h > 23 || m > 59) return null;
        if (ampm != null)
        {
            if (h is < 1 or > 12) return null;
            h = ampm == "am" ? h % 12 : h % 12 + 12;
        }
        else if (part != null)
        {
            if (part is "afternoon" or "evening" or "night" or "tonight" && h < 12) h += 12;
            if (part == "morning" && h == 12) h = 0;
        }
        else if (h is >= 1 and <= 6) h += 12;   // "at 3" almost always means 3 pm
        return $"{h:00}:{m:00}";
    }

    // ---- repeating tasks ----
    static readonly Regex RepeatForm = new(@"^(?:w([0-6]{1,7})|([1-9]\d?)([dwmy])(\d{1,2})?)$", RegexOptions.ECMAScript);
    static DateTime DayIn(int year, int month, int day)
    {
        var first = new DateTime(year, 1, 1).AddMonths(month - 1);
        return first.AddDays(Math.Min(day, DateTime.DaysInMonth(first.Year, first.Month)) - 1);
    }

    /// <summary>The first day of the series after <paramref name="after"/>, or null when it does not repeat.</summary>
    public static string? RepeatAfter(string? repeat, string? due, string after)
    {
        var m = RepeatForm.Match(repeat ?? "");
        if (!m.Success || string.IsNullOrEmpty(due)) return null;
        var from = Day(due);
        if (G(m, 1) is { } days)
        {
            var d = string.CompareOrdinal(after, due) > 0 ? Day(after) : from;
            for (var i = 0; i < 7; i++)
            {
                d = d.AddDays(1);
                if (days.Contains((char)('0' + (int)d.DayOfWeek))) return Ymd(d);
            }
        }
        var n = Num(m.Groups[2].Value);
        var unit = m.Groups[3].Value;
        if (unit is "d" or "w")
        {
            var step = unit == "w" ? n * 7 : n;
            var gone = (int)(Day(after) - from).TotalDays;
            return Ymd(from.AddDays(step * (gone < 0 ? 1 : gone / step + 1)));
        }
        // "On the 31st" is the 28th in February and the 31st again in March. A task moved to another day goes on from there.
        var day = G(m, 4) is { } g && Num(g) > 0 ? Num(g) : from.Day;
        var months = unit == "y" ? n * 12 : n;
        if (Ymd(DayIn(from.Year, from.Month, day)) != due) day = from.Day;
        for (var i = 1; i < 2000; i++)
        {
            var d = Ymd(DayIn(from.Year, from.Month + months * i, day));
            if (string.CompareOrdinal(d, after) > 0 && string.CompareOrdinal(d, due) > 0) return d;
        }
        return null;
    }

    static string Cap(string s) => s.Length == 0 ? s : char.ToUpperInvariant(s[0]) + s[1..];

    public static string RepeatText(string? repeat, string? due = null)
    {
        var m = RepeatForm.Match(repeat ?? "");
        if (!m.Success) return "";
        if (G(m, 1) is { } days)
        {
            var set = string.Concat(days.Order());
            if (set == "12345") return "Every weekday";
            if (set == "06") return "Every weekend";
            var names = set.Select(c => Cap(Weekdays[c - '0'])[..3]).ToList();
            return "Every " + (names.Count > 1 ? string.Join(", ", names.SkipLast(1)) + " and " : "") + names[^1];
        }
        var n = Num(m.Groups[2].Value);
        var unit = m.Groups[3].Value switch { "d" => "day", "w" => "week", "m" => "month", _ => "year" };
        if (n > 1) return $"Every {n} {unit}s";
        if (unit == "week" && !string.IsNullOrEmpty(due)) return "Every " + Cap(Weekdays[(int)Day(due).DayOfWeek]);
        return "Every " + unit;
    }

    public static Parsed Parse(string input, DateTime now, bool? monthFirst = null)
    {
        var usDates = monthFirst ?? CultureInfo.CurrentCulture.Name == "en-US";
        var today = now.Date;
        var text = " " + Regex.Replace(input ?? "", @"\s+", " ").Trim() + " ";
        text = R(@"\b([ap])\.\s?m\.?(?=\s|$|[,;!?])").Replace(text, "$1m");
        var original = text.Trim();
        string? due = null, time = null, part = null, repeat = null;
        string priority = "normal", status = "todo";
        var repeatDay = 0;
        var gotDate = false;

        bool Take(string pattern, Func<Match, bool>? fn = null)
        {
            var m = R(pattern).Match(text);
            if (!m.Success || fn != null && !fn(m)) return false;
            text = text[..m.Index] + " " + text[(m.Index + m.Length)..];
            return true;
        }
        void SetDate(DateTime d) { due = Ymd(d); gotDate = true; }
        bool MonthDay(int day, int month, string? year)
        {
            if (month is < 1 or > 12 || day is < 1 or > 31) return false;
            var y = year != null ? Num(year) : today.Year;
            if (y is < 1 or > 9998 || day > DateTime.DaysInMonth(y, month)) return false;
            var d = new DateTime(y, month, day);
            if (year == null && d < today) { if (day > DateTime.DaysInMonth(y + 1, month)) d = new DateTime(y + 1, 3, 1); else d = new DateTime(y + 1, month, day); }
            SetDate(d);
            return true;
        }

        // Filler at the start: "remind me to", "add a task", "I need to" ...
        Take(@"^\s*(?:please\s+)?(?:(?:can you\s+)?remind me to|remind me|add (?:a )?(?:new )?task(?: to)?|new task|i need to|i have to|i've got to|i must|to-?do)\b[:,]?");

        if (Take(@"\b(?:urgent(?:ly)?|asap|a\.s\.a\.p\.?|high priority|top priority|important)\b")) priority = "high";
        if (Take(@"!{2,}|(?:^|\s)!(?=\s)")) priority = "high";

        // How long it takes: "for 2 hours", "for half an hour". Only before a day, a time or the end: "for 2 hour exam" stays.
        int? mins = null;
        Take(@"\b(?:for|takes|taking)\s+(?:about\s+)?(?:(half an hour)|(\d{1,2}(?:[.,]5)?|" + NumWords + @"|an?)\s*(?:hours?|hrs?|h)\b(?:\s*(?:and\s+)?(?:(a half)|(\d{1,2})\s*(?:minutes?|mins?|m))\b)?|(\d{1,3}|" + NumWords + @")\s*(?:minutes?|mins?|m))\b"
            + @"(?=\s*[.,;!?]*\s*$|\s*,|\s+(?:\d|(?:at|on|by|from|before|after|around|in|today|tonight|tomorrow|tmrw|tmr|this|next|every|each|daily|weekly|monthly|starting|" + string.Join("|", Weekdays) + @")\b))", m =>
        {
            double Hours(string s) => s.ToLowerInvariant() is "a" or "an" ? 1 : char.IsDigit(s[0]) ? double.Parse(s.Replace(',', '.'), CultureInfo.InvariantCulture) : Num(s);
            var n = m.Groups[1].Success ? 30 : m.Groups[2].Success ? (int)(Hours(m.Groups[2].Value) * 60) + (m.Groups[3].Success ? 30 : m.Groups[4].Success ? Num(m.Groups[4].Value) : 0) : Num(m.Groups[5].Value);
            if (n is < 1 or > 1440) return false;
            mins = n;
            return true;
        });

        // ---- repeats. An end ("every day until Friday") is not something a task can have, so those words stay in the title.
        if (!R(@"\b(?:until|till)\b").IsMatch(text))
        {
            var longDays = string.Join("|", Weekdays);
            var anyDay = "(?:" + longDays + "|sun|mon|tues|tue|wed|thurs|thur|thu|fri|sat)";
            const string nth = @"(\d{1,2})(?:st|nd|rd|th)";
            bool Monthly(Match m) { repeatDay = Num(m.Groups[1].Value); if (repeatDay is < 1 or > 31) return false; repeat = "1m"; return true; }
            bool Is(string r) { repeat = r; return true; }

            _ = Take(@"\b(?:on\s+)?(?:the\s+)?" + nth + @"\s+(?:of\s+)?(?:every|each)\s+month\b", Monthly)
            || Take(@"\b(?:every|each)\s+" + nth + @"(?:\s+of\s+(?:the|each|every)\s+month)?\b(?!\s+(?:of\s+)?(?:" + MonthWords + @")\b)", Monthly)
            || Take(@"\b(?:every|each)\s+month\s+on\s+(?:the\s+)?" + nth + @"\b", Monthly)
            || Take(@"\b(?:every|each)\s+(?:weekday|week day|working day|workday)s?\b", _ => Is("w12345"))
            || Take(@"\b(?:every|each)\s+weekend\b", _ => Is("w06"))
            || Take(@"\b(?:every|each)\s+(?:(other|second|\d{1,2}|" + NumWords + @")\s+)?(day|week|month|year)s?\b", m =>
            {
                var n = G(m, 1) is not { } w ? 1 : w.ToLowerInvariant() is "other" or "second" ? 2 : Num(w);
                return n != 0 && Is(n + m.Groups[2].Value[..1].ToLowerInvariant());
            })
            || Take(@"\beveryday\b(?=\s*$|\s+(?:at|by|around|from|in)\b|\s+\d)", _ => Is("1d"))
            || Take(@"\b(?:every|each)\s+(morning|afternoon|evening|night)\b", m => { part = m.Groups[1].Value.ToLowerInvariant(); return Is("1d"); })
            || Take(@"\b(?:(?:every|each)\s+(" + anyDay + @"s?(?:(?:\s*(?:,|&|and)\s*)+" + anyDay + @"s?)*)|on\s+((?:" + longDays + @")s(?:(?:\s*(?:,|&|and)\s*)+(?:" + longDays + @")s)*))(?:\s+(morning|afternoon|evening|night))?\b", m =>
            {
                var set = R("[a-z]+").Matches((G(m, 1) ?? G(m, 2) ?? "").ToLowerInvariant()).Select(x => x.Value).Where(w => w != "and")
                    .Select(w => Array.FindIndex(Weekdays, d => d.StartsWith(w[..3], StringComparison.Ordinal))).Distinct().Order();
                part = G(m, 3)?.ToLowerInvariant() ?? part;
                return Is("w" + string.Concat(set));
            })
            // "Water the plants daily", but not "Send the daily report"
            || Take(@"\b(daily|weekly|monthly|yearly|annually)\b(?=\s*[.!]?\s*$|\s+(?:at|on|by|around|from|starting|in the)\b|\s+\d)", m =>
                Is("1" + char.ToLowerInvariant(m.Groups[1].Value[0]) switch { 'd' => "d", 'w' => "w", 'm' => "m", _ => "y" }))
            || Take(@"\b(?:every|each)\s+(?=(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:" + MonthWords + @")|(?:" + MonthWords + @")\.?\s+\d{1,2})\b)", _ => Is("1y"));
            if (repeat != null) text = R(@"\b(?:starting|beginning)\s+(?:from\s+|on\s+)?(?!now)").Replace(text, "on ", 1);
        }

        if (Take(@"\b(?:start(?:ing|ed)?\s+(?:it\s+)?(?:right\s+)?now|right now)\b")) { status = "doing"; SetDate(today); }

        // ---- dates ----
        const string pre = @"(?:\b(?:by|before|due|until|for|on)\s+)?";
        const string partOf = @"(?:\s+(morning|afternoon|evening|night))?";
        bool On(DateTime d, string? p) { SetDate(d); part = p?.ToLowerInvariant() ?? part; return true; }

        if (!gotDate) Take(pre + @"\b(?:the\s+)?day after tomorrow" + partOf + @"\b", m => On(today.AddDays(2), G(m, 1)));
        if (!gotDate) Take(pre + @"\b(?:tomorrow|tmrw|tmr)" + partOf + @"\b", m => On(today.AddDays(1), G(m, 1)));
        if (!gotDate) Take(pre + @"\b(today|tonight)" + partOf + @"\b", m => On(today, m.Groups[1].Value.ToLowerInvariant() == "tonight" ? "tonight" : G(m, 2)));
        if (!gotDate) Take(@"\bin\s+(\d+|" + NumWords + @"|a|an)\s+(days?|weeks?)\b", m =>
        {
            var n = Num(m.Groups[1].Value);
            return n is > 0 and < 100000 && On(today.AddDays(R("week").IsMatch(m.Groups[2].Value) ? n * 7 : n), null);
        });
        if (!gotDate) Take(pre + @"\bnext week\b", _ => On(NextWeekday(today, 1, false), null));
        if (!gotDate) Take(pre + @"\b(?:this\s+)?weekend\b", _ => On(NextWeekday(today, 6, true), null));
        if (!gotDate) Take(pre + @"\b(this\s+|next\s+|coming\s+)?(" + string.Join("|", Weekdays) + ")" + partOf + @"\b", m =>
            On(NextWeekday(today, Array.IndexOf(Weekdays, m.Groups[2].Value.ToLowerInvariant()), (G(m, 1) ?? "").Trim().ToLowerInvariant() != "next"), G(m, 3)));
        if (!gotDate) Take(@"\b(?:by|before|due|until|for|on|this|next)\s+(sun|mon|tues|tue|wed|thurs|thur|thu|fri|sat)\b\.?", m =>
            On(NextWeekday(today, Array.FindIndex(Weekdays, d => d.StartsWith(m.Groups[1].Value[..3].ToLowerInvariant(), StringComparison.Ordinal)), true), null));
        if (!gotDate) Take(pre + @"\b(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(" + MonthWords + @")\b\.?(?:\s+(\d{4}))?", m =>
            MonthDay(Num(m.Groups[1].Value), Months[m.Groups[2].Value.ToLowerInvariant()], G(m, 3)));
        if (!gotDate) Take(pre + @"\b(" + MonthWords + @")\.?\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(\d{4}))?", m =>
            MonthDay(Num(m.Groups[2].Value), Months[m.Groups[1].Value.ToLowerInvariant()], G(m, 3)));
        if (!gotDate) Take(@"\b(\d{4})-(\d{2})-(\d{2})\b", m => MonthDay(Num(m.Groups[3].Value), Num(m.Groups[2].Value), m.Groups[1].Value));
        if (!gotDate) Take(pre + @"\b(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?\b", m =>
        {
            int a = Num(m.Groups[1].Value), b = Num(m.Groups[2].Value);
            return MonthDay(usDates ? b : a, usDates ? a : b, G(m, 3) is { } y ? (y.Length == 2 ? "20" + y : y) : null);
        });
        if (!gotDate) Take(@"\b(?:on|by|before|due|until)\s+the\s+(\d{1,2})(?:st|nd|rd|th)\b", m =>
        {
            var day = Num(m.Groups[1].Value);
            if (day < 1 || day > DateTime.DaysInMonth(today.Year, today.Month)) return false;
            var d = new DateTime(today.Year, today.Month, day);
            return On(d < today ? new DateTime(today.Year, today.Month, 1).AddMonths(1).AddDays(day - 1) : d, null);
        });

        // ---- part of day ----
        Take(@"\b(?:in the|this|at)\s+(morning|afternoon|evening|night)\b", m =>
        {
            part ??= m.Groups[1].Value.ToLowerInvariant();
            if (m.Value.TrimStart().StartsWith("this", StringComparison.OrdinalIgnoreCase) && !gotDate) SetDate(today);
            return true;
        });

        // ---- times ----
        const string at = @"(?:(?:\bat|\bby|\baround|\bbefore|\bfrom|@)\s*)?";
        bool Set(string? t) { if (t == null) return false; time = t; return true; }
        bool Clock(Match m)
        {
            var ampm = G(m, 3)?.ToLowerInvariant();
            int h = Num(m.Groups[1].Value), min = Num(m.Groups[2].Value);
            return Set(ampm == null && (m.Groups[1].Value[0] == '0' || h > 12) ? Hour24(h, min, null, "explicit") : Hour24(h, min, ampm, part));
        }
        _ = Take(at + @"\b(\d{1,2}):(\d{2})\s*(am|pm)?\b", Clock)
        || Take(@"\b(?:at|by|around|before)\s+(\d{1,2})\.(\d{2})\s*(am|pm)?\b", Clock)
        || Take(at + @"\b(\d{1,2})\s*(am|pm)\b", m => Set(Hour24(Num(m.Groups[1].Value), 0, m.Groups[2].Value.ToLowerInvariant(), null)))
        || Take(@"\b(?:at|by|around|before)\s+(\d{1,2}|" + NumWords + @")(?:\s+o'?\s?clock)?(?:\s+(am|pm))?\b", m =>
            Set(Hour24(Num(m.Groups[1].Value), 0, G(m, 2)?.ToLowerInvariant(), part)))
        || Take(@"\b(?:at|by|around|before)?\s*\b(noon|midday|midnight)\b", m => Set(m.Groups[1].Value.ToLowerInvariant() == "midnight" ? "23:59" : "12:00"));
        if (time == null && part != null) time = PartTime[part];

        var hm = Hm(now);
        if (repeat != null)
        {
            if (!gotDate)
            {
                // The first one: today when today is one of its days and the time has not passed.
                var gone = time != null && string.CompareOrdinal(time, hm) <= 0;
                var eve = Ymd(gone ? today : today.AddDays(-1));
                if (repeatDay != 0)
                {
                    var first = DayIn(today.Year, today.Month, repeatDay);
                    if (string.CompareOrdinal(Ymd(first), eve) <= 0) first = DayIn(today.Year, today.Month + 1, repeatDay);
                    SetDate(first);
                }
                else if (repeat[0] == 'w') SetDate(Day(RepeatAfter(repeat, eve, eve)!));
                else SetDate(gone ? Day(RepeatAfter(repeat, Ymd(today), Ymd(today))!) : today);
            }
            if (repeat.Length == 2 && repeat[0] == 'w') repeat = "1w";       // one day a week follows the task's date
            if (repeat[^1] is 'm' or 'y') repeat += repeatDay != 0 ? repeatDay : Day(due!).Day;
        }
        if (time != null && !gotDate) SetDate(string.CompareOrdinal(time, hm) > 0 ? today : today.AddDays(1));

        // ---- tidy the title ----
        var title = R(" ([?!,])(?= |$)").Replace(R(@"\s+").Replace(text, " "), "$1").Trim();
        for (var i = 0; i < 4; i++)
        {
            title = R(@"^(?:to|and|then)\s+").Replace(title, "");
            title = R(@"\s+(?:on|at|by|for|due|before|until|and)$").Replace(title, "");
            title = R(@"^[\s,.;:\-]+|[\s,.;:\-]+$").Replace(title, "");
        }
        if (title.Length == 0) title = original;
        return new Parsed(Cap(title), due, time, priority, status, repeat, mins);
    }

    // ---- dates in words, the way this computer writes them ----
    public static string DayText(string? due, DateTime? at = null)
    {
        if (string.IsNullOrEmpty(due)) return "";
        var today = (at ?? DateTime.Now).Date;
        var d = Day(due);
        var diff = (d - today).Days;
        return diff switch
        {
            0 => "Today",
            1 => "Tomorrow",
            -1 => "Yesterday",
            > 1 and < 7 => d.ToString("dddd"),
            _ => d.ToString(d.Year == today.Year ? "ddd d MMM" : "ddd d MMM yyyy"),
        };
    }
    public static string LongDay(string ymd) => Day(ymd).ToString("dddd, d MMMM");
    public static string TimeText(string? hm) =>
        TimeOnly.TryParseExact(hm, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var t) ? t.ToString("t") : "";
    /// <summary>"18:30", however this computer writes a time.</summary>
    public static string Hm(DateTime d) => d.ToString("HH:mm", CultureInfo.InvariantCulture);
    public static DateTime Local(long ms) => DateTimeOffset.FromUnixTimeMilliseconds(ms).LocalDateTime;
    public static string Since(long? ms)
    {
        if (ms is not > 0) return "";
        var d = Local(ms.Value);
        if (d.Date == DateTime.Today) return d.ToString("t");
        var s = DayText(Ymd(d));
        return s is "Today" or "Yesterday" or "Tomorrow" ? s.ToLowerInvariant() : s;
    }
    public static string When(string? due, string? time) =>
        string.Join(" · ", new[] { DayText(due), TimeText(time) }.Where(x => x.Length > 0));
    public static string Plural(int n, string word) => $"{n} {word}{(n == 1 ? "" : "s")}";
}
