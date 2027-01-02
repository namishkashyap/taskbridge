namespace TaskString.Core;

/// <summary>The day as one string: how much of it is free, where a task fits, and the waves drawn from it. Times are minutes since midnight.
/// web/free.js does the same; tests/free.json holds the cases both must agree on.</summary>
public static class Free
{
    public const int Usual = 30, Least = 15;
    public sealed record Span(int Start, int End, string Title = "");
    public sealed record DayPlan(string Day, List<Span> Spans, int From, int To);
    public sealed record Place(string Day, int Start, int End, string Why);

    public static int ToMin(string hm) => int.Parse(hm[..2]) * 60 + int.Parse(hm[3..5]);
    public static string ToHm(int m) => $"{m / 60:00}:{m % 60:00}";
    public static string SpanText(int m) => (m >= 60 ? $"{m / 60} h" : "") + (m >= 60 && m % 60 > 0 ? " " : "") + (m % 60 > 0 || m < 60 ? $"{m % 60} min" : "");
    public static int Soon(int now) => (now + 4) / 5 * 5;

    /// <summary>The free parts between from and to.</summary>
    public static List<Span> Gaps(IEnumerable<Span> spans, int from, int to)
    {
        List<Span> free = [];
        var at = from;
        foreach (var s in spans.OrderBy(s => s.Start).ThenBy(s => s.End))
        {
            if (s.Start - at >= Least && at < to) free.Add(new(at, Math.Min(s.Start, to)));
            at = Math.Max(at, s.End);
        }
        if (to - at >= Least) free.Add(new(at, to));
        return [.. free.Where(g => g.End - g.Start >= Least)];
    }
    public static int Total(IEnumerable<Span> gaps) => gaps.Sum(g => g.End - g.Start);

    /// <summary>The first gap of each day that is long enough, three days at most.</summary>
    public static List<Place> Places(int need, IEnumerable<DayPlan> days)
    {
        List<Place> found = [];
        foreach (var d in days)
        {
            if (found.Count == 3) break;
            if (Gaps(d.Spans, d.From, d.To).Find(x => x.End - x.Start >= need) is not { } g) continue;
            var before = d.Spans.Find(s => s.End == g.Start);
            var after = d.Spans.Find(s => s.Start == g.End);
            found.Add(new(d.Day, g.Start, g.Start + need, before != null ? $"After “{before.Title}”" : after != null ? $"Before “{after.Title}”" : d.Spans.Count > 0 ? "Nothing else until the end of the day" : "Nothing else has a time"));
        }
        return found;
    }

    /// <summary>What takes time on a day. A task in progress counts from when it was started, at least until now.</summary>
    public static List<Span> Spans(IEnumerable<(TaskItem Task, bool Later)> list, string day, DateTime now, string? but = null)
    {
        var today = day == Words.Ymd(now);
        List<Span> spans = [];
        foreach (var (t, _) in list.Where(x => !x.Task.Done && x.Task.Id != but))
        {
            if (today && t is { Doing: true, StartedAt: > 0 } && Words.Local(t.StartedAt.Value) is var at && at.Date == now.Date)
                spans.Add(new(at.Hour * 60 + at.Minute, Soon(Math.Max(at.Hour * 60 + at.Minute + (t.Mins ?? Usual), now.Hour * 60 + now.Minute)), t.Title));
            else if (t.Time != null && !t.Doing) spans.Add(new(ToMin(t.Time), ToMin(t.Time) + (t.Mins ?? Usual), t.Title));
        }
        return spans;
    }
    static IEnumerable<(TaskItem, bool)> On(IReadOnlyList<TaskItem> active, string day, DateTime now)
    {
        var list = Lists.Days(active, day, day).GetValueOrDefault(day) ?? [];
        return day == Words.Ymd(now) ? list.Concat(active.Where(t => t.Doing && list.All(x => x.Task != t)).Select(t => (t, false))) : list;
    }
    public static DayPlan Plan(IReadOnlyList<TaskItem> active, string day, DateTime now, int from, int to, string? but = null) =>
        new(day, Spans(On(active, day, now), day, now, but), day == Words.Ymd(now) ? Math.Max(from, Soon(now.Hour * 60 + now.Minute)) : from, to);
    public static List<Place> PlacesFor(IReadOnlyList<TaskItem> active, int need, DateTime now, int from, int to, string? but) =>
        Places(need, Enumerable.Range(0, 14).Select(i => Plan(active, Words.Ymd(now.Date.AddDays(i)), now, from, to, but)));

    /// <summary>"9:00": how a minute of the day is read.</summary>
    public static string Clock(int m) => Words.TimeText(ToHm(Math.Min(m, 1439)));
    /// <summary>"8 AM" or "08", for the line of hours.</summary>
    public static string Hour(int m) => System.Text.RegularExpressions.Regex.Replace(Words.TimeText(ToHm(m % 1440)), @"^0(?=\d.*[a-z])|[:.]00", "", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
    public static string FreeText(int m) => SpanText(m / 5 * 5) + " free";

    /// <summary>Today as it is drawn: from A to B, what is planned, and the free parts that are left.</summary>
    public sealed record Line(int A, int B, int Now, List<Span> Spans, List<Span> Left, string Said);
    public static Line Today(IReadOnlyList<TaskItem> active, DateTime now, int from, int to)
    {
        var plan = Plan(active, Words.Ymd(now), now, from, to);
        var left = Gaps(plan.Spans, plan.From, to);
        var at = now.Hour * 60 + now.Minute;
        int a = Math.Min(from, plan.Spans.Select(s => s.Start - 30).DefaultIfEmpty(from).Min()), b = Math.Max(to, plan.Spans.Select(s => s.End + 30).DefaultIfEmpty(to).Max());
        return new(Math.Max(0, a), Math.Min(1440, b), at, plan.Spans, left, at >= to ? $"Your day ended at {Clock(to)}" : left.Count == 0 ? $"No free time left until {Clock(to)}" : $"{FreeText(Total(left))} until {Clock(to)}");
    }
    public static double X(this Line l, double minute, double width) => 8 + (width - 16) * (minute - l.A) / Math.Max(60, l.B - l.A);
    public static List<(double X, double Y)> Points(this Line l, double width, double mid) =>
        Wave([.. l.Spans.Select(s => (l.X((s.Start + s.End) / 2.0, width), mid * .56, Math.Max(10, (l.X(s.End, width) - l.X(s.Start, width)) / 2.4)))], width, mid, false, 240);
    /// <summary>The full hours to write under the line, two or three apart so that they fit.</summary>
    public static List<int> Hours(this Line l, double width)
    {
        var step = new[] { 60, 120, 180, 240, 360 }.First(s => s == 360 || (l.B - l.A) / s * 72.0 < width);
        return [.. Enumerable.Range(0, 25).Select(h => h * 60).Where(h => h % step == 0 && h >= l.A && h <= l.B)];
    }

    /// <summary>"540,1080": the hours of the day, as the windows keep them.</summary>
    public static (int From, int To) Day(string kept) => kept.Split(',') is [var a, var b] && int.TryParse(a, out var f) && int.TryParse(b, out var t) && f >= 0 && t <= 1439 && t - f >= 60 ? (f, t) : (540, 1080);

    /// <summary>Points of a string that is at rest at mid and moves at each mark (x, height, width); one: only upwards.</summary>
    public static List<(double X, double Y)> Wave(IReadOnlyList<(double X, double Height, double Width)> marks, double width, double mid, bool one, int steps = 140) =>
        [.. Enumerable.Range(0, steps + 1).Select(i => width * i / steps).Select(x => (x, mid - marks.Sum(m =>
        {
            var u = (x - m.X) / m.Width;
            return m.Height * (one ? Math.Exp(-u * u) : 1.6 * u * Math.Exp(-u * u) * 1.46);
        })))];
}
