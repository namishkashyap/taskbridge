using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace TaskString.Hub;

/// <summary>state.json: what was done today, the devices, and the board.</summary>
sealed class State(string path)
{
    readonly Lock gate = new();
    public T Use<T>(Func<JsonObject, T> f) { lock (gate) { var s = Files.Read(path) ?? []; var r = f(s); Files.Write(path, s); return r; } }
}

/// <summary>What the devices share besides tasks: the look of the wall, a wish for another one, and texts to a device.</summary>
sealed partial class Board
{
    [GeneratedRegex(@"\A[A-Za-z]{1,20}\z")] private static partial Regex Word();
    [GeneratedRegex(@"\A#?[0-9A-Fa-f]{6}\z")] private static partial Regex Hex();
    readonly Lock gate = new();
    readonly State state;
    readonly CancellationToken off;
    TaskCompletionSource news = New();
    JsonObject? look, wish;
    List<JsonObject> texts;
    long rev;
    int waiting;

    static TaskCompletionSource New() => new(TaskCreationOptions.RunContinuationsAsynchronously);
    public Board(State state, CancellationToken off)
    {
        this.state = state; this.off = off;
        var b = state.Use(s => s["board"]?.DeepClone()) as JsonObject;
        look = b?["look"] as JsonObject; wish = b?["wish"] as JsonObject;
        texts = [.. (b?["texts"] as JsonArray ?? []).OfType<JsonObject>().Where(t => t["id"].Str() is { Length: > 0 })];
    }
    public JsonObject? Wish { get { lock (gate) return wish?.DeepClone() as JsonObject; } }

    public void Touch() { lock (gate) Ring(); }
    void Ring() { rev++; news.TrySetResult(); news = New(); }
    void Keep()
    {
        var old = DateTimeOffset.UtcNow.AddDays(-7).ToUnixTimeMilliseconds();
        texts = [.. texts.Where(t => t["at"].Whole() > old).TakeLast(50)];
        var b = new JsonObject { ["look"] = look?.DeepClone(), ["wish"] = wish?.DeepClone(), ["texts"] = new JsonArray([.. texts.Select(t => t.DeepClone())]) };
        state.Use(s => s["board"] = b);
        Ring();
    }

    public bool SetLook(JsonNode? n)
    {
        if (n is not JsonObject v || v["colors"] is not JsonArray { Count: 6 } c || !c.All(x => x.Str() is { } h && Hex().IsMatch(h))) return false;
        var kit = new JsonObject();
        foreach (var (k, x) in v["kit"] as JsonObject ?? [])
        {
            if (k == "corner" && x.Whole() is { } w) kit[k] = Math.Clamp(w, 0, 40);
            else if (x.Str() is { } s && Word().IsMatch(k) && Word().IsMatch(s) && kit.Count < 20) kit[k] = s;
        }
        var next = new JsonObject { ["name"] = (v["name"].Str() ?? "").Cut(40), ["colors"] = new JsonArray([.. c.Select(x => (JsonNode)x.Str()!.TrimStart('#').ToUpperInvariant())]), ["kit"] = kit };
        lock (gate) if (!JsonNode.DeepEquals(next, look)) { look = next; Keep(); }
        return true;
    }
    public bool SetWish(string? name)
    {
        if (name is not { Length: >= 1 and <= 40 }) return false;
        lock (gate) { wish = new() { ["name"] = name, ["at"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() }; Keep(); }
        return true;
    }
    public JsonObject? Send(string? to, string? text, string from, string? name)
    {
        text = text?.Trim().Cut(5000) ?? "";
        if (text == "" || to is not { Length: >= 1 and <= 64 }) return null;
        var t = new JsonObject { ["id"] = Files.Random(8), ["to"] = to, ["from"] = from.Cut(64), ["name"] = Net.CleanName(name, "A device"), ["text"] = text, ["at"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() };
        lock (gate) { texts.Add(t); Keep(); }
        return t;
    }
    public void Drop(string to, HashSet<string> ids) { lock (gate) { texts.RemoveAll(t => t["to"].Str() == to && ids.Contains(t["id"].Str()!)); Keep(); } }
    public JsonObject View(string did)
    {
        lock (gate) return new() { ["rev"] = rev, ["look"] = look?.DeepClone(), ["texts"] = new JsonArray([.. texts.Where(t => t["to"].Str() == did).Select(t => t.DeepClone())]) };
    }

    /// <summary>Until something is new since then. At most 24 devices wait; the next one is answered at once.</summary>
    public async Task Wait(long since, double seconds, CancellationToken gone)
    {
        using var end = CancellationTokenSource.CreateLinkedTokenSource(gone, off);
        end.CancelAfter(TimeSpan.FromSeconds(seconds));
        lock (gate) { if (waiting >= 24) return; waiting++; }
        try
        {
            while (true)
            {
                Task next;
                lock (gate) { if (rev != since) return; next = news.Task; }
                await next.WaitAsync(end.Token);
            }
        }
        catch (OperationCanceledException) { }
        finally { lock (gate) waiting--; }
    }
}
