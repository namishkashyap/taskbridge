using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization.Metadata;

namespace TaskString.Core;

public enum Link { Starting, Ok, Offline }

/// <summary>
/// The tasks on this computer, kept in step with the hub that runs here too. Every change is saved here first and then
/// sent, as on the phone (docs/sync-protocol.md). Use it from one thread: the window's.
/// </summary>
public sealed class Engine : IDisposable
{
    readonly HttpClient http;
    readonly string file;
    readonly CancellationTokenSource stop = new();
    readonly Meta meta;
    readonly Dictionary<string, TaskItem> tasks;
    readonly HashSet<string> dirty;
    bool syncing, again, liveOn, started;

    public Engine(string hub, string dataDir)
    {
        http = new HttpClient(new SocketsHttpHandler { UseProxy = false }) { BaseAddress = new Uri(hub), Timeout = TimeSpan.FromSeconds(70) };
        Directory.CreateDirectory(dataDir);
        file = Path.Combine(dataDir, "desktop.json");
        var s = Load(file);
        meta = s.Meta;
        if (meta.DeviceId == "") meta.DeviceId = NewId();
        tasks = s.Tasks.Where(t => t.Id != "").GroupBy(t => t.Id).ToDictionary(g => g.Key, g => g.Last());
        dirty = [.. s.Dirty];
    }

    public Link State { get; private set; }
    public string Problem { get; private set; } = "";
    public long LastSync => meta.LastSyncAt;
    public int Unsent => dirty.Count;
    public News Board { get; private set; } = new();
    public Nearby Near { get; private set; } = new();
    public PairInfo? Pair { get; private set; }
    /// <summary>Every device with its number, this one first; kept here, so the names are there without the hub too.</summary>
    public IReadOnlyList<Maker> Makers => meta.Ids;
    public string Code(string device) => meta.Ids.Find(m => m.Id == device)?.Code ?? "";
    /// <summary>"All tasks" stands by device and not by date.</summary>
    public bool ByDevice { get => meta.ByDevice && meta.Ids.Count > 1; set { meta.ByDevice = value; Keep(); Changed?.Invoke(); } }
    /// <summary>Who added a task. One that was just written here has not been to the hub yet.</summary>
    public string AddedBy(TaskItem t) => t.By ?? (t.Device == meta.DeviceId ? "pc" : "");
    public IReadOnlyList<TaskItem> Active => [.. tasks.Values.Where(t => !t.Deleted)];
    public TaskItem? Find(string id) => tasks.GetValueOrDefault(id) is { Deleted: false } t ? t : null;

    /// <summary>Tasks changed.</summary>
    public event Action? Changed;
    /// <summary>The connection, the devices or the texts changed.</summary>
    public event Action? NewsCame;

    static Saved Load(string file)
    {
        try { return JsonSerializer.Deserialize(File.ReadAllText(file), Json.Default.Saved) ?? new(); }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { return new(); }
    }
    void Keep()
    {
        try
        {
            var tmp = file + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(new Saved { Meta = meta, Tasks = [.. tasks.Values], Dirty = [.. dirty] }, Json.Default.Saved));
            File.Move(tmp, file, true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Problem = "Could not save on this computer: " + e.Message; NewsCame?.Invoke(); }
    }

    static string NewId() => Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(16));
    long Now => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + meta.ClockOffset;

    // ---------------------------------------------------------------- changes
    public TaskItem Add(Parsed p, string notes = "")
    {
        var at = Now;
        return Save(new TaskItem
        {
            Id = NewId(), Title = Cut(p.Title, 500), Notes = Cut(notes, 5000), Due = p.Due, Time = p.Time, Repeat = p.Repeat, Mins = p.Mins, Priority = p.Priority, Status = p.Status,
            StartedAt = p.Status == "doing" ? at : null, CreatedAt = at,
        });
    }
    static string Cut(string s, int n) => s.Length <= n ? s : s[..n];

    public TaskItem? Change(string id, Action<TaskItem> edit)
    {
        if (!tasks.TryGetValue(id, out var t)) return null;
        var next = t.Copy();
        edit(next);
        next.Title = Cut(next.Title, 500); next.Notes = Cut(next.Notes, 5000);
        return Save(next);
    }

    public void SetStatus(string id, string status) => Change(id, t => Apply(t, status));
    public void Apply(TaskItem t, string status)
    {
        if (status == t.Status) return;
        if (status == "doing") t.StartedAt = Now;
        t.DoneAt = status == "done" ? Now : null;
        t.Status = status;
    }
    public void Remove(string id) => Change(id, t => t.Deleted = true);
    public void Bring(string id) => Change(id, t => t.Deleted = false);

    TaskItem Save(TaskItem next)
    {
        var prev = tasks.GetValueOrDefault(next.Id);
        // An edit always beats the version it was made from, even if clocks differ a little.
        next.UpdatedAt = Math.Max(Now, prev == null ? 0 : prev.UpdatedAt + 1);
        next.Device = meta.DeviceId;
        Put(next);
        if (prev != null && next is { Repeat: not null, Due: not null, Deleted: false }) CarryOn(prev, next);
        Keep();
        Changed?.Invoke();
        _ = SyncSoon();
        return next;
    }
    void Put(TaskItem t) { tasks[t.Id] = t; dirty.Add(t.Id); }

    // A finished repeating task brings the next one; taken back, that one goes again. Its id follows from the series and
    // the day, so finishing the same task on two devices makes one new task and not two.
    void CarryOn(TaskItem prev, TaskItem t)
    {
        if (prev.Done == t.Done) return;
        static string Later(string a, string b) => string.CompareOrdinal(a, b) > 0 ? a : b;
        string IdAt(string day) => t.Id.Split('~')[0] + "~" + day.Replace("-", "");
        var today = Words.Ymd(DateTime.Today);
        if (!t.Done)
        {
            var gone = prev.DoneAt is { } d ? Words.Ymd(Words.Local(d)) : today;
            var was = Words.RepeatAfter(t.Repeat, t.Due, Later(gone, t.Due!));
            if (was != null && tasks.GetValueOrDefault(IdAt(was)) is { Status: "todo", Deleted: false } next)
            {
                next = next.Copy();
                next.Deleted = true; next.UpdatedAt = Math.Max(t.UpdatedAt, next.UpdatedAt + 1); next.Device = meta.DeviceId;
                Put(next);
            }
            return;
        }
        if (Words.RepeatAfter(t.Repeat, t.Due, Later(today, t.Due!)) is not { } due) return;
        var old = tasks.GetValueOrDefault(IdAt(due));
        if (old is { Deleted: false }) return;
        Put(new TaskItem
        {
            Id = IdAt(due), Title = t.Title, Notes = t.Notes, Due = due, Time = t.Time, Priority = t.Priority, Repeat = t.Repeat, Mins = t.Mins,
            CreatedAt = t.UpdatedAt, UpdatedAt = Math.Max(t.UpdatedAt, old == null ? 0 : old.UpdatedAt + 1), Device = meta.DeviceId,
        });
    }

    // ---------------------------------------------------------------- talking to the hub
    async Task<HttpResponseMessage> Send(HttpMethod how, string path, JsonObject? body, double seconds)
    {
        using var late = CancellationTokenSource.CreateLinkedTokenSource(stop.Token);
        late.CancelAfter(TimeSpan.FromSeconds(seconds));
        var q = new HttpRequestMessage(how, path);
        q.Headers.Add("X-TaskBridge-Key", meta.Key);
        if (body != null) q.Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json");
        return await http.SendAsync(q, late.Token);
    }
    async Task<T?> Ask<T>(HttpMethod how, string path, JsonObject? body, JsonTypeInfo<T> type, double seconds = 6) where T : class
    {
        try
        {
            using var r = await Send(how, path, body, seconds);
            return r.IsSuccessStatusCode ? JsonSerializer.Deserialize(await r.Content.ReadAsStringAsync(stop.Token), type) : null;
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException or JsonException or IOException) { return null; }
    }
    async Task<bool> Tell(string path, JsonObject body, double seconds = 6)
    {
        try { using var r = await Send(HttpMethod.Post, path, body, seconds); return r.IsSuccessStatusCode; }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException or IOException) { return false; }
    }

    public async Task<bool> Answers() => await Ask(HttpMethod.Get, "/api/pairinfo", null, Json.Default.PairInfo, 2) != null;

    /// <summary>Starts keeping in step. It goes on until the engine is closed.</summary>
    public void Start()
    {
        if (started) return;
        started = true;
        _ = Beat();
    }
    async Task Beat()
    {
        var n = 0;
        while (!stop.IsCancellationRequested)
        {
            if (State != Link.Ok || n % 10 == 0) await Sync();
            await LookAround();
            n++;
            try { await Task.Delay(3000, stop.Token); } catch (OperationCanceledException) { return; }
        }
    }
    int wish;
    async Task SyncSoon()
    {
        var mine = ++wish;
        try { await Task.Delay(250, stop.Token); } catch (OperationCanceledException) { return; }
        if (mine == wish) await Sync();
    }

    public async Task Sync()
    {
        if (syncing) { again = true; return; }
        syncing = true;
        try
        {
            do
            {
                again = false;
                if (!await Round()) break;
            } while (again);
        }
        finally { syncing = false; }
        NewsCame?.Invoke();
        if (State == Link.Ok) _ = Live();
    }

    async Task<bool> Round()
    {
        try
        {
            if (Pair == null || meta.Key == "")
            {
                Pair = await Ask(HttpMethod.Get, "/api/pairinfo", null, Json.Default.PairInfo, 3);
                if (Pair == null) return Off("The sync part of Task String is not running");
                meta.Key = Pair.Key;
            }
            var changes = dirty.Select(tasks.GetValueOrDefault).OfType<TaskItem>().ToList();
            var sent = changes.ToDictionary(t => t.Id, t => t.UpdatedAt);
            var t0 = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            using var r = await Send(HttpMethod.Post, "/api/sync", new JsonObject
            {
                ["deviceId"] = meta.DeviceId, ["epoch"] = meta.Epoch, ["since"] = meta.LastSeq,
                ["changes"] = JsonSerializer.SerializeToNode(changes, Json.Default.ListTaskItem),
            }, 8);
            if (r.StatusCode == HttpStatusCode.Unauthorized) { var had = meta.Key; Pair = null; meta.Key = ""; again = had != ""; return Off("The pairing code was changed"); }
            if (!r.IsSuccessStatusCode) return Off($"The sync part answered with an error ({(int)r.StatusCode})");
            var data = JsonSerializer.Deserialize(await r.Content.ReadAsStringAsync(stop.Token), Json.Default.SyncReply)!;
            var t1 = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            if (data.ServerTime is { } st && t1 - t0 < 3000) meta.ClockOffset = st - (t0 + t1) / 2;
            var replaced = meta.Epoch != "" && data.Epoch != meta.Epoch;
            var changed = false;
            foreach (var t in data.Tasks.Where(t => t.Id != ""))
            {
                if (tasks.TryGetValue(t.Id, out var cur) && !TaskItem.Newer(t, cur))
                {
                    if (t.By != null && t.By != cur.By) { cur.By = t.By; changed = true; }      // the hub knows who added it
                    continue;
                }
                tasks[t.Id] = t;
                dirty.Remove(t.Id);
                changed = true;
            }
            foreach (var (id, at) in sent) if (tasks.GetValueOrDefault(id)?.UpdatedAt == at) dirty.Remove(id);
            if (replaced) { dirty.UnionWith(tasks.Keys); again = true; }    // the hub's data was replaced: give it everything known here
            meta.Epoch = data.Epoch; meta.LastSeq = data.Seq; meta.LastSyncAt = t1;
            State = Link.Ok; Problem = "";
            if (changed || replaced || sent.Count > 0) Keep();
            if (changed) Changed?.Invoke();
            return true;
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException or JsonException or IOException)
        {
            return Off("The sync part of Task String does not answer");
        }
    }
    bool Off(string why) { State = Link.Offline; Problem = why; Pair = null; return again; }

    /// <summary>The hub answers this as soon as something is new, so changes from the phone show at once.</summary>
    async Task Live()
    {
        if (liveOn) return;
        liveOn = true;
        var lost = false;
        try
        {
            while (State == Link.Ok && !stop.IsCancellationRequested)
            {
                var n = await Ask(HttpMethod.Post, "/api/live", new JsonObject { ["deviceId"] = "pc", ["rev"] = Board.Rev, ["wait"] = Board.Rev > 0 ? 20 : 0 }, Json.Default.News, 26);
                if (n == null) { Board.Rev = 0; lost = true; break; }
                if (n.Rev == 0) n.Rev = 1;
                Board = n;
                if (n.Ids.Count > 0 && !n.Ids.Select(m => m.Id + m.Label).SequenceEqual(meta.Ids.Select(m => m.Id + m.Label))) { meta.Ids = n.Ids; Keep(); Changed?.Invoke(); }
                if (n.Epoch != meta.Epoch || n.Seq != meta.LastSeq) await Sync(); else NewsCame?.Invoke();
            }
        }
        finally { liveOn = false; }
        if (!lost) return;
        try { await Task.Delay(500, stop.Token); } catch (OperationCanceledException) { return; }
        await Sync();       // says so at once when the hub is gone, or listens again
    }

    string nearSeen = "";
    async Task LookAround()
    {
        if (State != Link.Ok) return;
        if (await Ask(HttpMethod.Get, "/api/nearby", null, Json.Default.Nearby, 3) is not { } n) return;
        Near = n;
        var now = n.Firewall + string.Join(",", n.Phones.Select(p => p.Id + p.State)) + "|" + string.Join(",", n.Devices.Select(d => d.Id + d.Online));
        if (now == nearSeen) return;
        nearSeen = now;
        NewsCame?.Invoke();
    }

    public async Task Answer(string id, bool accept)
    {
        await Tell("/api/nearby/answer", new JsonObject { ["id"] = id, ["accept"] = accept });
        await LookAround();
    }
    public async Task<bool> LetPhonesIn()
    {
        await Tell("/api/firewall", [], 60);
        await LookAround();
        return Near.Firewall == "ok";
    }
    public Task<bool> SendText(string to, string text) => Tell("/api/send", new JsonObject { ["to"] = to, ["text"] = text, ["deviceId"] = "pc" });
    public async Task Got(SentText t)
    {
        Board.Texts.Remove(t);
        NewsCame?.Invoke();
        await Tell("/api/send/got", new JsonObject { ["deviceId"] = "pc", ["ids"] = new JsonArray(t.Id) });
    }
    public async Task<PairInfo?> PairAgain() => Pair = await Ask(HttpMethod.Get, "/api/pairinfo", null, Json.Default.PairInfo, 3) ?? Pair;
    public Task<HubConfig?> Config() => Ask(HttpMethod.Get, "/api/config", null, Json.Default.HubConfig);
    public Task<HubConfig?> SetConfig(string name, JsonNode value) => Ask(HttpMethod.Post, "/api/config", new JsonObject { [name] = value }, Json.Default.HubConfig);
    /// <summary>Asks for a change {channel, auto, do} or, with none, only how things are.</summary>
    public Task<UpdateState?> Updates(JsonObject ask) => Ask(HttpMethod.Post, "/api/update", ask, Json.Default.UpdateState);
    public Task<bool> StopHub() => Tell("/api/shutdown", []);

    public void Dispose() { stop.Cancel(); http.Dispose(); }
}
