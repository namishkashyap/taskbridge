namespace TaskString.Core;

public sealed record Group(string Title, string Kind, List<TaskItem> Items, bool Later = false);

/// <summary>Which tasks go where: the same groups and order as on the phone.</summary>
public static class Lists
{
    static string Today => Words.Ymd(DateTime.Today);
    static bool Before(string? a, string b) => a != null && string.CompareOrdinal(a, b) < 0;

    public static IOrderedEnumerable<TaskItem> ByWhen(this IEnumerable<TaskItem> list) => list
        .OrderBy(t => t.Due ?? "9999", StringComparer.Ordinal).ThenBy(t => t.Time ?? "99:99", StringComparer.Ordinal)
        .ThenBy(t => t.High ? 0 : 1).ThenBy(t => t.CreatedAt);

    public static List<Group> ForToday(IEnumerable<TaskItem> active)
    {
        string td = Today, in7 = Words.Ymd(DateTime.Today.AddDays(7));
        var list = active.ToList();
        var waiting = list.Where(t => t.Status == "todo").ToList();
        return Full(
            new("In progress", "doing", [.. list.Where(t => t.Doing).OrderBy(t => t.StartedAt ?? 0)]),
            new("Overdue", "overdue", [.. waiting.Where(t => Before(t.Due, td)).ByWhen()]),
            new("Today", "today", [.. waiting.Where(t => t.Due == td).ByWhen()]),
            new("No date", "pending", [.. waiting.Where(t => t.Due == null).ByWhen()]),
            new("Next 7 days", "soon", [.. waiting.Where(t => Before(td, t.Due ?? "") && !Before(in7, t.Due!)).ByWhen()]),
            new("Done today", "done", [.. list.Where(t => t.Done && t.DoneAt > 0 && Words.Local(t.DoneAt!.Value).Date == DateTime.Today).OrderByDescending(t => t.DoneAt)]));
    }

    public static List<Group> ForAll(IEnumerable<TaskItem> active)
    {
        var td = Today;
        var open = active.Where(t => !t.Done).ToList();
        var waiting = open.Where(t => !t.Doing).ToList();
        List<Group> groups =
        [
            new("In progress", "doing", [.. open.Where(t => t.Doing).ByWhen()]),
            new("Overdue", "overdue", [.. waiting.Where(t => Before(t.Due, td)).ByWhen()]),
        ];
        groups.AddRange(waiting.Where(t => t.Due != null && !Before(t.Due, td)).ByWhen().GroupBy(t => t.Due!)
            .Select(g => new Group(Words.DayText(g.Key), g.Key == td ? "today" : "", [.. g])));
        groups.Add(new("No date", "pending", [.. waiting.Where(t => t.Due == null).ByWhen()]));
        return Full([.. groups]);
    }

    /// <summary>Open tasks in a part for each device, by who added them. The last part has those of which nobody knows.</summary>
    public static List<Group> ForDevices(IEnumerable<TaskItem> active, IReadOnlyList<Maker> makers, Func<TaskItem, string> addedBy)
    {
        var open = active.Where(t => !t.Done).ByWhen().ToLookup(t => makers.Any(m => m.Id == addedBy(t)) ? addedBy(t) : "");
        return Full([.. makers.Select(m => new Group(m.Label, "device", [.. open[m.Id]])), new("Other tasks", "", [.. open[""]])]);
    }

    public static List<Group> ForDone(IEnumerable<TaskItem> active) =>
        Full(new Group("Finished", "done", [.. active.Where(t => t.Done).OrderByDescending(t => t.DoneAt ?? 0).Take(300)]));

    public static List<Group> ForDay(IEnumerable<TaskItem> active, string day)
    {
        var list = Days(active, day, day).GetValueOrDefault(day) ?? [];
        return Full(
            new("To do", day == Today ? "today" : "", [.. list.Where(x => !x.Later && !x.Task.Done).Select(x => x.Task).ByWhen()]),
            new("Comes again", "later", [.. list.Where(x => x.Later).Select(x => x.Task).ByWhen()], true),
            new("Done", "done", [.. list.Where(x => x.Task.Done).Select(x => x.Task).ByWhen()]));
    }

    public static List<Group> Found(IEnumerable<TaskItem> active, string words)
    {
        var parts = words.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var hits = active.Where(t => parts.All(p => t.Title.Contains(p, StringComparison.CurrentCultureIgnoreCase) || t.Notes.Contains(p, StringComparison.CurrentCultureIgnoreCase))).ToList();
        return Full(new("Open", "", [.. hits.Where(t => !t.Done).ByWhen()]), new("Finished", "done", [.. hits.Where(t => t.Done).OrderByDescending(t => t.DoneAt ?? 0).Take(100)]));
    }

    static List<Group> Full(params Group[] groups) => [.. groups.Where(g => g.Items.Count > 0)];

    /// <summary>What is on each day from a to b: tasks, and the days a repeating task will come again.</summary>
    public static Dictionary<string, List<(TaskItem Task, bool Later)>> Days(IEnumerable<TaskItem> active, string a, string b)
    {
        Dictionary<string, List<(TaskItem, bool)>> days = [];
        void Put(string d, TaskItem t, bool later)
        {
            if (Before(d, a) || Before(b, d)) return;
            if (!days.TryGetValue(d, out var l)) days[d] = l = [];
            l.Add((t, later));
        }
        foreach (var t in active)
        {
            if (t.Done) { if ((t.Due ?? (t.DoneAt > 0 ? Words.Ymd(Words.Local(t.DoneAt.Value)) : null)) is { } at) Put(at, t, false); continue; }
            if (t.Due == null) continue;
            Put(t.Due, t, false);
            string? d = t.Due;
            for (var i = 0; t.Repeat != null && i < 800; i++)
            {
                d = Words.RepeatAfter(t.Repeat, t.Due, d);
                if (d == null || Before(b, d)) break;
                Put(d, t, true);
            }
        }
        return days;
    }

    public sealed record Tally(int Today, int Doing, int Overdue, int NoDate);
    public static Tally Count(IEnumerable<TaskItem> active)
    {
        var td = Today;
        var open = active.Where(t => !t.Done).ToList();
        return new(open.Count(t => !t.Doing && t.Due == td), open.Count(t => t.Doing), open.Count(t => !t.Doing && Before(t.Due, td)), open.Count(t => !t.Doing && t.Due == null));
    }

    public static TaskItem? NextUp(IEnumerable<TaskItem> active)
    {
        string td = Today, hm = Words.Hm(DateTime.Now);
        var open = active.Where(t => t.Status == "todo").ByWhen().ToList();
        return open.Find(t => t.Due == td && t.Time != null && !Before(t.Time, hm)) ?? open.Find(t => Before(t.Due, td))
            ?? open.Find(t => t.Due == td) ?? open.Find(t => t.Due == null);
    }

    /// <summary>The day in one sentence; <paramref name="whole"/> also names the tasks, for reading aloud.</summary>
    public static string Brief(IReadOnlyCollection<TaskItem> active, bool whole = false)
    {
        var c = Count(active);
        if (c is { Today: 0, Doing: 0, Overdue: 0, NoDate: 0 }) return "You're all clear. Add what you want to get done today.";
        List<string> parts = [c.Today > 0 ? Words.Plural(c.Today, "task") + " due today" : "nothing due today"];
        if (c.Doing > 0) parts.Add($"{c.Doing} in progress");
        if (c.Overdue > 0) parts.Add($"{c.Overdue} overdue");
        if (c.NoDate > 0) parts.Add($"{c.NoDate} with no date");
        var s = "You have " + (parts.Count > 1 ? string.Join(", ", parts.SkipLast(1)) + " and " : "") + parts[^1] + ".";
        if (!whole) return s;
        if (NextUp(active) is { } n) s += $" Next up: {n.Title}{(n.Time != null && n.Due == Today ? " at " + Words.TimeText(n.Time) : "")}.";
        var list = active.Where(t => !t.Done && (t.Due == Today || t.Doing)).ByWhen().Take(6).Select(t => t.Title).ToList();
        return list.Count > 0 ? s + " Your list: " + string.Join("; ", list) + "." : s;
    }
}
