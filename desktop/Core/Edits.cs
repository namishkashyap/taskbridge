using System.Text.RegularExpressions;

namespace TaskString.Core;

/// <summary>Small rules of the windows that both desktop apps share.</summary>
public static partial class Edits
{
    [GeneratedRegex(@"https?://[^\s<>""]+")] private static partial Regex LinkForm();
    public static List<Uri> Links(string text) => [.. LinkForm().Matches(text).Select(m => m.Value.TrimEnd(')', '.', ',', ';', '!', '?')).Distinct()
        .Select(s => Uri.TryCreate(s, UriKind.Absolute, out var u) ? u : null).OfType<Uri>().Take(3)];
    public static string Host(Uri u) => u.Host.StartsWith("www.", StringComparison.Ordinal) ? u.Host[4..] : u.Host;

    /// <summary>The repeats to choose from; what the task has now is always among them.</summary>
    public static List<(string Value, string Label)> Repeats(string? now)
    {
        List<(string, string)> all = [("", "Does not repeat"), ("1d", "Every day"), ("w12345", "Every weekday"), ("1w", "Every week"), ("2w", "Every 2 weeks"), ("1m", "Every month"), ("1y", "Every year")];
        var bare = Bare(now);
        if (bare != "" && all.All(x => x.Item1 != bare)) all.Insert(1, (bare, Words.RepeatText(bare)));
        return all;
    }
    /// <summary>The lengths to choose from; what the task has now is always among them.</summary>
    public static List<(int? Value, string Label)> Lengths(int? now) =>
        [(null, "Not set"), .. new[] { 15, 30, 45, 60, 90, 120, 180, 240 }.Append(now ?? 60).Distinct().Order().Select(m => ((int?)m, Free.SpanText(m)))];

    /// <summary>A free time picked in Today goes with the next task, unless its words name another.</summary>
    public static Parsed At(Parsed p, string? time) => time != null && p is { Due: null, Time: null, Repeat: null, Status: "todo" } ? p with { Due = Words.Ymd(DateTime.Today), Time = time } : p;

    /// <summary>"1m31" is chosen as "1m": the day of the month follows from the date.</summary>
    public static string Bare(string? repeat) => Regex.Replace(repeat ?? "", @"^(\d+[my])\d+$", "$1");

    /// <summary>Puts a chosen date, time and repeat on a task so that they fit together.</summary>
    public static void Plan(TaskItem t, string? due, string? time, string chosen)
    {
        var (was, day) = (t.Repeat, t.Due);
        if (due == null && (chosen != "" || time != null)) due = Words.Ymd(DateTime.Today);
        t.Due = due; t.Time = time;
        if (chosen == "") t.Repeat = null;
        else if (chosen == Bare(was) && due == day) t.Repeat = was;     // still on the 31st
        else t.Repeat = chosen[^1] is 'm' or 'y' ? chosen + Words.Day(due!).Day : chosen;
    }

    /// <summary>A day picked in the calendar goes with the next task, unless its words name another.</summary>
    public static Parsed On(Parsed p, string? day, string typed)
    {
        if (day == null || p.Repeat != null) return p;
        if (p.Due == null) return p with { Due = day };
        // "at 5" alone means the picked day; "tomorrow at 5" does not.
        return p.Time != null && Words.Parse(typed, Words.Day(day)) is var there && there.Due == day && there.Title == p.Title ? p with { Due = day, Time = there.Time } : p;
    }

    /// <summary>A text or link that another device sent, as a task.</summary>
    public static (Parsed Task, string Notes) FromText(string said)
    {
        var text = said.Trim();
        var rest = LinkForm().Replace(text, " ").Trim();
        var links = Links(text);
        var p = rest == "" ? new Parsed("Look at " + (links.Count > 0 ? Host(links[0]) : "this link"), null, null, "normal", "todo", null) : Words.Parse(rest, DateTime.Now) with { Status = "todo" };
        if (p.Title.Length <= 100) return (p, links.Count > 0 ? text : "");
        var cut = p.Title[..98];
        return (p with { Title = Regex.Replace(cut, @"\s+\S*$", "") + "…" }, text);
    }
}
