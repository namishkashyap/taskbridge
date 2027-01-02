using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace TaskString.Hub;

/// <summary>
/// New versions of the Mac app from the GitHub releases: what hub/updates.py is for Windows, with the same lists, answers and
/// updates.json. release.json in the app says where they are; without it this copy never looks. Only files of those releases
/// are taken, and only with the size and SHA-256 of the list. Nothing about this Mac is sent.
/// </summary>
public sealed partial class Updates : IDisposable
{
    public const int Every = 6 * 3600, Again = 30 * 60, Soon = 10 * 60, Idle = 5 * 60;
    [GeneratedRegex(@"\A(\d{1,4})\.(\d{1,2})\.(\d{1,2})(?:-beta\.(\d{1,3}))?\z")] private static partial Regex VersionForm();
    [GeneratedRegex(@"\A[\w.-]{1,100}\z")] private static partial Regex NameForm();
    [GeneratedRegex(@"\A[0-9a-f]{64}\z")] private static partial Regex ShaForm();
    [GeneratedRegex(@"\A(https://|http://127\.0\.0\.1:)")] private static partial Regex BaseForm();

    public sealed record Found(string Version, string Notes, string Name, string Url, long Size, string Sha);

    readonly string version, kind, file, folder, where;
    readonly HttpClient web = new() { Timeout = TimeSpan.FromMinutes(30) };
    readonly Lock gate = new();
    Timer? timer;
    string channel, state = "idle", message = "", failed = "";
    bool auto, reopen;
    long checkedAt, next;
    int progress;
    Found? found;

    /// <summary>Puts the downloaded file in place of this app and lets the app end: file, version, show the window again.</summary>
    public Action<string, string, bool> Install { get; set; } = (_, _, _) => throw new IOException("This copy cannot replace itself.");
    /// <summary>Nobody uses this computer and the window is closed.</summary>
    public Func<bool> Quiet { get; set; } = () => false;
    /// <summary>How long the app may take to end after Install.</summary>
    public TimeSpan Patience { get; set; } = TimeSpan.FromSeconds(90);

    /// <param name="release">release.json, or a path that is not there: then it is off.</param>
    public Updates(string release, string data, string version, string kind)
    {
        (this.version, this.kind) = (version, kind);
        (file, folder) = (Path.Combine(data, "updates.json"), Path.Combine(data, "updates"));
        web.DefaultRequestHeaders.UserAgent.ParseAdd("TaskString");
        web.DefaultRequestHeaders.CacheControl = new() { NoCache = true };
        JsonObject info = Read(release), kept = Read(file);
        where = info["base"].Str() is { } b && BaseForm().IsMatch(b) ? b : "";
        channel = new[] { kept["channel"].Str(), info["channel"].Str() }.FirstOrDefault(c => c is "stable" or "beta") ?? "stable";
        auto = kept["auto"] is not JsonValue a || !a.TryGetValue<bool>(out var on) || on;
        checkedAt = kept["checkedAt"].Whole() ?? 0;
        failed = kept["failed"].Str() ?? "";
        next = checkedAt <= Now ? checkedAt + Every * 1000L : 0;
        if (kept["installing"].Str() is { Length: > 0 } tried)      // this is the start after an update
        {
            if (tried == version) failed = "";
            else { failed = tried; state = "error"; message = $"Version {tried} could not take the place of this one. Download it from the releases page and put it into Applications."; }
            Keep();
        }
        try { Directory.Delete(folder, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }
    /// <summary>Looks by itself from now on.</summary>
    public void Start() { if (where != "") timer = new(_ => Tick(), null, TimeSpan.FromSeconds(20), TimeSpan.FromSeconds(20)); }
    public void Dispose() { timer?.Dispose(); web.Dispose(); }

    static long Now => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
    static JsonObject Read(string path)
    {
        try { return JsonNode.Parse(File.ReadAllText(path)) as JsonObject ?? []; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or ArgumentException) { return []; }     // an empty path: not in Applications
    }
    void Keep(string installing = "")
    {
        try { File.WriteAllText(file, new JsonObject { ["channel"] = channel, ["auto"] = auto, ["checkedAt"] = checkedAt, ["failed"] = failed, ["installing"] = installing }.ToJsonString()); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    /// <summary>To compare versions with; 1.9.0-beta.3 comes before 1.9.0. Null: not a version.</summary>
    public static (int, int, int, int)? Order(string? v)
    {
        if (v == null || VersionForm().Match(v) is not { Success: true } m) return null;
        int N(int i) => int.Parse(m.Groups[i].Value, CultureInfo.InvariantCulture);
        return (N(1), N(2), N(3), m.Groups[4].Success ? N(4) : 999);
    }
    /// <summary>The newest version in the lists that is newer than this one and has a file of this kind.</summary>
    public static Found? Pick(IEnumerable<JsonNode?> lists, string current, string where, string kind)
    {
        Found? best = null;
        foreach (var l in lists.OfType<JsonObject>())
        {
            var v = l["version"].Str();
            if (Order(v) is not { } o || o.CompareTo(Order(current) ?? default) <= 0 || (best != null && o.CompareTo(Order(best.Version)!.Value) <= 0)) continue;
            if ((l["files"] as JsonObject)?[kind] is not JsonObject f) continue;
            if (f["name"].Str() is { } name && NameForm().IsMatch(name) && name.Trim('.') != "" && f["url"].Str() is { } url && url.StartsWith(where + "/download/", StringComparison.Ordinal) && !url.Contains("..", StringComparison.Ordinal)
                && f["size"].Whole() is > 0 and < 1L << 30 and var size && f["sha256"].Str() is { } sha && ShaForm().IsMatch(sha))
                best = new(v!, (l["notes"].Str() ?? "").Cut(300), name, url, size, sha);
        }
        return best;
    }

    public JsonObject View()
    {
        lock (gate) return new()
        {
            ["state"] = where == "" ? "off" : state, ["current"] = version, ["version"] = found?.Version, ["size"] = found?.Size, ["notes"] = found?.Notes,
            ["progress"] = progress, ["message"] = message, ["channel"] = channel, ["auto"] = auto, ["checkedAt"] = checkedAt,
        };
    }
    /// <summary>From the app: {channel?, auto?, do?: check|install|look}; it says look when it is opened. Answers how things are.</summary>
    public JsonObject Ask(JsonObject body)
    {
        if (where == "") return View();
        lock (gate)
        {
            if (body["channel"].Str() is { } c && (c is "stable" or "beta") && c != channel && state is not ("downloading" or "installing")) { channel = c; found = null; state = "idle"; Keep(); }
            if (body["auto"] is JsonValue a && a.TryGetValue<bool>(out var on)) { auto = on; Keep(); }
            if (body["do"].Str() == "check" || (body["do"].Str() == "look" && auto && Now - checkedAt is < 0 or >= Soon * 1000L)) Begin("checking", Check);
            else if (body["do"].Str() == "install" && found != null) { reopen = true; Begin("downloading", Fetch); }
        }
        return View();
    }
    void Begin(string now, Func<Task> work)
    {
        if (state is "checking" or "downloading" or "installing") return;
        (state, message, progress) = (now, "", 0);
        _ = Task.Run(work);
    }
    public void Tick()
    {
        lock (gate)
        {
            if (where == "" || !auto) return;
            if (Now >= next) { Begin("checking", Check); return; }
            if (state != "available" || found!.Version == failed) return;      // one that failed is not tried again by itself
        }
        if (!Quiet()) return;
        lock (gate) if (state == "available") Begin("downloading", Fetch);
    }
    void Fail(string why)
    {
        lock (gate) { (state, message, next, reopen) = ("error", why, Now + Again * 1000L, false); Keep(); }
    }

    async Task Check()
    {
        var mine = channel;
        List<JsonNode?> lists = [];
        try
        {
            // Who wants betas also wants a finished version when that is the newer one.
            foreach (var u in mine == "beta" ? new[] { "/latest/download/update.json", "/download/beta/update.json" } : ["/latest/download/update.json"])
            {
                using var stop = new CancellationTokenSource(20000);
                using var r = await web.GetAsync(where + u, stop.Token);
                if (r.StatusCode == HttpStatusCode.NotFound) continue;      // nothing was released there yet
                lists.Add(JsonNode.Parse(await r.EnsureSuccessStatusCode().Content.ReadAsStringAsync(stop.Token)));
            }
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException or JsonException or IOException) { Fail("The list of versions could not be read. Is this Mac online?"); return; }
        lock (gate)
        {
            if (mine != channel) { state = "idle"; Begin("checking", Check); return; }      // changed meanwhile
            found = Pick(lists, version, where, kind);
            (state, checkedAt, next) = (found != null ? "available" : "idle", Now, Now + Every * 1000L);
            Keep();
        }
    }
    async Task Fetch()
    {
        var f = found!;
        var path = Path.Combine(folder, f.Name);
        try
        {
            Directory.CreateDirectory(folder);
            using var r = await web.GetAsync(f.Url, HttpCompletionOption.ResponseHeadersRead);
            await using var from = await r.EnsureSuccessStatusCode().Content.ReadAsStreamAsync();
            using var sha = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
            long got = 0;
            await using (var to = File.Create(path))
            {
                var part = new byte[1 << 17];
                for (int n; got <= f.Size && (n = await from.ReadAsync(part).AsTask().WaitAsync(TimeSpan.FromSeconds(60))) > 0;)
                {
                    got += n;
                    sha.AppendData(part, 0, n);
                    await to.WriteAsync(part.AsMemory(0, n));
                    progress = (int)Math.Min(100, got * 100 / f.Size);
                }
            }
            if (got != f.Size || Convert.ToHexStringLower(sha.GetHashAndReset()) != f.Sha) { File.Delete(path); Fail("The download was damaged. Nothing was changed."); return; }
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException or TimeoutException or IOException or UnauthorizedAccessException) { Fail("The download stopped. Nothing was changed."); return; }
        lock (gate) { state = "installing"; Keep(f.Version); }
        try { Install(path, f.Version, reopen); }
        catch (Exception e) { Fail(e is IOException ? e.Message : "It could not be installed: " + e.Message); return; }
        await Task.Delay(Patience);
        Fail("Task String did not close for the update. Nothing was changed.");
    }
}
