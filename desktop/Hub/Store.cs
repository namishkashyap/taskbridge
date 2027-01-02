using System.Text.Encodings.Web;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace TaskString.Hub;

static class Files
{
    static readonly JsonSerializerOptions nice = new() { WriteIndented = true, IndentSize = 1, Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    public static readonly JsonSerializerOptions Tight = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    public static JsonObject? Read(string path)
    {
        try { return JsonNode.Parse(File.ReadAllText(path)) as JsonObject; }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { return null; }
    }
    public static void Write(string path, JsonNode what)
    {
        File.WriteAllText(path + ".tmp", what.ToJsonString(nice));
        File.Move(path + ".tmp", path, true);
    }
    public static string Random(int bytes) => Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(bytes));

    // Values from other devices are only taken when they are what they should be.
    public static string? Str(this JsonNode? n) => n is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;
    public static long? Whole(this JsonNode? n) => n is JsonValue v && v.GetValueKind() == JsonValueKind.Number && v.TryGetValue<long>(out var i) ? i : null;
    public static double? Number(this JsonNode? n) => n is JsonValue v && v.GetValueKind() == JsonValueKind.Number && v.TryGetValue<double>(out var d) ? d : null;
    /// <summary>What Python takes as true, since hub/server.py does.</summary>
    public static bool Yes(this JsonNode? n) => n switch { null => false, JsonObject o => o.Count > 0, JsonArray a => a.Count > 0, _ => n.GetValueKind() == JsonValueKind.True || n.Str() is { Length: > 0 } || n.Number() is { } d && d != 0 };
    /// <summary>At most n characters, and never half of one.</summary>
    public static string Cut(this string s, int n) => s.Length <= n ? s : string.Concat(s.EnumerateRunes().Take(n));
}

/// <summary>The main copy of the tasks (tasks.json). Of two versions of a task the later one wins. The same file and rules as hub/server.py.</summary>
sealed partial class Store
{
    [GeneratedRegex(@"\A[0-9]{4}-[0-9]{2}-[0-9]{2}\z")] private static partial Regex DateForm();
    [GeneratedRegex(@"\A[0-9]{2}:[0-9]{2}\z")] private static partial Regex TimeForm();
    [GeneratedRegex(@"\A(?:w[0-6]{1,7}|[1-9][0-9]?(?:[dw]|[my](?:[1-9]|[12][0-9]|3[01])?))\z")] private static partial Regex RepeatForm();

    readonly string path;
    readonly Lock gate = new();
    readonly Dictionary<string, JsonObject> tasks = [];
    readonly Action touched;
    public string Epoch { get; }
    public long Seq { get; private set; }

    public Store(string path, Action touched)
    {
        this.path = path; this.touched = touched;
        var d = Files.Read(path);
        Epoch = d?["epoch"].Str() is { Length: > 0 } e ? e : Files.Random(8);
        Seq = d?["seq"].Whole() ?? 0;
        if (d?["tasks"] is JsonObject all) foreach (var (id, t) in all.ToList()) if (t is JsonObject o) { all.Remove(id); tasks[id] = o; }
        var old = tasks.Values.Where(t => t["by"].Str() == null).ToList();
        if (old.Count > 0) Seq++;       // from before 1.8: nobody wrote down who added them. The new number lets every device hear of it
        foreach (var t in old) { t["by"] = ""; t["_seq"] = Seq; }
        Save();
    }

    void Save()
    {
        var all = new JsonObject();
        foreach (var (id, t) in tasks) all[id] = t.DeepClone();
        Files.Write(path, new JsonObject { ["epoch"] = Epoch, ["seq"] = Seq, ["tasks"] = all });
        var dir = Path.Combine(Path.GetDirectoryName(path)!, "backups");
        var copy = Path.Combine(dir, $"tasks-{DateTime.Today:yyyy'-'MM'-'dd}.json");
        if (File.Exists(copy)) return;
        try
        {
            Directory.CreateDirectory(dir);
            File.Copy(path, copy);
            foreach (var old in Directory.GetFiles(dir, "tasks-*").Order(StringComparer.Ordinal).SkipLast(14)) File.Delete(old);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    static long? Num(JsonNode? n) => n.Number() is { } d and >= 0 and < 1e14 ? (long)d : null;
    static string Short(JsonNode? n, int max) => n.Str()?.Cut(max) ?? "";
    public static JsonObject? Clean(JsonNode? n)
    {
        if (n is not JsonObject t || t["id"].Str() is not { Length: >= 1 and <= 64 } id || Num(t["updatedAt"]) is not { } at) return null;
        string? Form(string name, Regex r) => t[name].Str() is { } s && r.IsMatch(s) ? s : null;
        return new JsonObject
        {
            ["id"] = id, ["title"] = Short(t["title"], 500), ["notes"] = Short(t["notes"], 5000), ["due"] = Form("due", DateForm()), ["time"] = Form("time", TimeForm()),
            ["repeat"] = Form("repeat", RepeatForm()), ["mins"] = Num(t["mins"]) is > 0 and <= 1440 and var m ? m : null, ["priority"] = t["priority"].Str() == "high" ? "high" : "normal",
            ["status"] = t["status"].Str() is "todo" or "doing" or "done" ? t["status"].Str() : "todo", ["startedAt"] = Num(t["startedAt"]), ["doneAt"] = Num(t["doneAt"]),
            ["createdAt"] = Num(t["createdAt"]) is > 0 and var c ? c : at, ["updatedAt"] = at, ["deleted"] = t["deleted"].Yes(), ["device"] = Short(t["device"], 64),
            ["by"] = t["by"].Str()?.Cut(64),     // who added it; null: not said, see Sync
        };
    }
    static bool Newer(JsonObject a, JsonObject b)
    {
        long x = a["updatedAt"].Whole() ?? 0, y = b["updatedAt"].Whole() ?? 0;
        return x > y || (x == y && string.CompareOrdinal(a["device"].Str(), b["device"].Str()) > 0);
    }
    static JsonObject Public(JsonObject t) { var o = (JsonObject)t.DeepClone(); o.Remove("_seq"); return o; }

    /// <summary>Who added a task is settled once: by the device that first sends it, not by later changes.</summary>
    string AddedBy(JsonObject t, JsonObject? cur, string did, string asId) =>
        cur?["by"].Str() ?? t["by"].Str() ?? tasks.GetValueOrDefault(t["id"].Str()!.Split('~')[0])?["by"].Str()     // a repeating task stays with the device that began it
        ?? (t["device"].Str() is { Length: > 0 } d && d == did ? asId : "");

    /// <param name="did">the device that asks</param>
    /// <param name="asId">its new tasks are kept as added by this one: "pc" for the apps on this computer</param>
    public JsonObject Sync(JsonArray? changes, long since, string epoch, string did = "", string asId = "")
    {
        var changed = false;
        JsonObject reply;
        lock (gate)
        {
            if (epoch != "" && epoch != Epoch) since = 0;       // this hub's data was replaced: send everything
            HashSet<string> asked = [];
            foreach (var raw in changes ?? [])
            {
                if (Clean(raw) is not { } t) continue;
                var id = t["id"].Str()!;
                asked.Add(id);
                if (tasks.TryGetValue(id, out var cur) && !Newer(t, cur)) continue;
                t["by"] = AddedBy(t, cur, did, asId);
                if (cur != null && !raw!.AsObject().ContainsKey("mins")) t["mins"] = cur["mins"]?.DeepClone();     // an app from before 1.10 leaves it out
                t["_seq"] = ++Seq;
                tasks[id] = t;
                changed = true;
            }
            if (changed) Save();
            reply = new JsonObject
            {
                ["epoch"] = Epoch, ["seq"] = Seq,
                ["tasks"] = new JsonArray([.. tasks.Where(t => (t.Value["_seq"].Whole() ?? 0) > since || asked.Contains(t.Key)).Select(t => Public(t.Value))]),
            };
        }
        if (changed) touched();
        return reply;
    }
    public List<JsonObject> All() { lock (gate) return [.. tasks.Values.Select(Public)]; }

    /// <summary>Puts a backup back. It gets a new epoch, so every device sends what it has and nothing newer is lost. Returns how many tasks it held.</summary>
    public static int Restore(string from, string to)
    {
        if (Files.Read(from) is not { } d || d["tasks"] is not JsonObject all) throw new InvalidDataException("This is not a Task String tasks file: " + from);
        var tasks = new JsonObject();
        long seq = d["seq"].Whole() ?? 0;
        foreach (var (id, raw) in all)
        {
            if (Clean(raw) is not { } t || t["id"].Str() != id) continue;
            var s = raw!["_seq"].Whole() ?? 0;
            t["_seq"] = s; seq = Math.Max(seq, s);
            tasks[id] = t;
        }
        if (File.Exists(to))
        {
            var dir = Directory.CreateDirectory(Path.Combine(Path.GetDirectoryName(to)!, "backups")).FullName;
            File.Copy(to, Path.Combine(dir, $"pre-restore-{DateTime.Now:yyyyMMdd'-'HHmmss}.json"), true);
        }
        var n = tasks.Count;
        Files.Write(to, new JsonObject { ["epoch"] = Files.Random(8), ["seq"] = seq, ["tasks"] = tasks });
        return n;
    }
}
