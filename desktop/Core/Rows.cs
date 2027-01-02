using System.Collections.ObjectModel;

namespace TaskString.Core;

/// <summary>One line of a list: a group's title or a task, with its words ready. Both desktop apps draw these.</summary>
public abstract class Row
{
    public string Key { get; init; } = "";
    public string Seen { get; init; } = "";       // everything that shows; the same means: leave the line alone
}

public sealed class TitleRow : Row
{
    public string Title { get; init; } = "";
    public string Count { get; init; } = "";
    public bool Late { get; init; }

    public static TitleRow Of(Group g) => new() { Key = "#" + g.Title, Seen = $"{g.Title}{g.Items.Count}", Title = g.Title, Count = g.Items.Count.ToString(), Late = g.Kind == "overdue" };
}

public sealed class TaskRow : Row
{
    public TaskItem Task { get; init; } = null!;
    public string Title => Task.Title;
    public bool Done => Task.Done;
    public bool CanTick { get; init; }
    public string When { get; init; } = "";
    public string Repeat { get; init; } = "";
    public string Takes { get; init; } = "";
    public string Doing { get; init; } = "";
    public string Finished { get; init; } = "";
    public bool Overdue { get; init; }

    public bool HasWhen => When != "" && !Overdue;
    public bool HasLate => When != "" && Overdue;
    public bool HasTakes => Takes != "";
    public bool HasRepeat => Repeat != "";
    public bool HasDoing => Doing != "";
    public bool HasFinished => Finished != "";
    public bool HasHigh => Task.High && !Done;
    public bool HasNotes => Task.Notes != "";
    public bool HasMeta => When + Takes + Repeat + Doing + Finished != "" || HasNotes || HasHigh;
    public bool CanStart => CanTick && Task.Status == "todo";
    public bool CanPause => Task.Doing;
    public double Ink => Done || !CanTick ? .72 : 1;
    public string Spoken => string.Join(", ", new[] { Title, Doing, Overdue ? "Overdue, " + When : When, Takes, Repeat, Task.High ? "High priority" : "", Finished }.Where(x => x != ""));
    public string TickName => (Done ? "Mark not done: " : "Mark done: ") + Title;
    public string StartName => "Start " + Title;
    public string PauseName => "Pause " + Title;

    public static TaskRow Of(TaskItem t, bool later, string group, bool oneDay)
    {
        var late = !t.Done && !later && t.Due != null && string.CompareOrdinal(t.Due, Words.Ymd(DateTime.Today)) < 0;
        var when = later || oneDay ? Words.TimeText(t.Time) : Words.When(t.Due, t.Time);
        var doing = t.Doing ? "In progress since " + Words.Since(t.StartedAt) : "";
        var done = t.Done && t.DoneAt > 0 ? "Finished " + Words.Since(t.DoneAt) : "";
        var repeat = t.Done ? "" : Words.RepeatText(t.Repeat, t.Due);
        return new()
        {
            Key = group + "/" + t.Id, Task = t, CanTick = !later, Overdue = late, When = when, Doing = doing, Finished = done, Repeat = repeat, Takes = t.Mins is { } m && !t.Done ? Free.SpanText(m) : "",
            Seen = $"{t.UpdatedAt}{when}{doing}{done}{late}",
        };
    }
}

public static class RowList
{
    /// <summary>oneDay: the list stands under its day, so the lines give only the time.</summary>
    public static List<Row> Of(IEnumerable<Group> groups, bool oneDay) =>
        [.. groups.SelectMany(g => new Row[] { TitleRow.Of(g) }.Concat(g.Items.Select(t => TaskRow.Of(t, g.Later, g.Title, oneDay))))];

    /// <summary>Changes only the lines that differ, so the place in the list and the focus stay.</summary>
    public static void Become(this ObservableCollection<Row> now, List<Row> next)
    {
        var keys = next.Select(r => r.Key).ToHashSet();
        for (var i = now.Count - 1; i >= 0; i--) if (!keys.Contains(now[i].Key)) now.RemoveAt(i);
        for (var i = 0; i < next.Count; i++)
        {
            if (i >= now.Count) { now.Add(next[i]); continue; }
            if (now[i].Key != next[i].Key)
            {
                var at = -1;
                for (var j = i + 1; j < now.Count && at < 0; j++) if (now[j].Key == next[i].Key) at = j;
                if (at < 0) { now.Insert(i, next[i]); continue; }
                now.Move(at, i);
            }
            if (now[i].Seen != next[i].Seen) now[i] = next[i];
        }
        while (now.Count > next.Count) now.RemoveAt(now.Count - 1);
    }
}
