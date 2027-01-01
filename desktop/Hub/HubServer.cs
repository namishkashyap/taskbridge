using System.Globalization;
using System.Net;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Server.Kestrel.Core;
using BadHttpRequestException = Microsoft.AspNetCore.Http.BadHttpRequestException;

namespace TaskString.Hub;

/// <summary>
/// The sync part inside the Mac app: what hub/server.py is on Windows and Linux, with the same addresses, files and
/// answers (docs/sync-protocol.md), so a phone cannot tell them apart. tests/hubs.py compares the two.
/// </summary>
public sealed partial class HubServer(string data, string web, string? apk, string version) : IAsyncDisposable
{
    const string KeyLetters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";        // no 0/O, 1/I/L
    const string Csp = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' https: http:; object-src 'none'; base-uri 'self'";
    static readonly Dictionary<string, string> kinds = new()
    {
        [".html"] = "text/html; charset=utf-8", [".js"] = "text/javascript; charset=utf-8", [".css"] = "text/css; charset=utf-8", [".woff2"] = "font/woff2", [".png"] = "image/png", [".svg"] = "image/svg+xml",
        [".ico"] = "image/x-icon", [".json"] = "application/json", [".webmanifest"] = "application/manifest+json", [".txt"] = "text/plain; charset=utf-8", [".apk"] = "application/vnd.android.package-archive",
    };
    [GeneratedRegex(@"\A([01][0-9]|2[0-3]):[0-5][0-9]\z")] private static partial Regex ClockForm();
    [GeneratedRegex(@"\Ahttps?://\S{3,300}\z")] private static partial Regex UrlForm();
    [GeneratedRegex("[^A-Z0-9]")] private static partial Regex Odd();

    readonly Limiter limiter = new();
    readonly CancellationTokenSource stop = new();
    readonly Dictionary<string, (string Name, long Seen, long Saved)> devices = [];
    readonly Dictionary<string, (string Code, string Name)> ids = [];     // by device, and "pc" for this computer
    readonly Lock cfgGate = new(), devGate = new();
    readonly List<WebApplication> servers = [];
    JsonObject cfg = [];
    State state = null!;
    Store store = null!;
    Board board = null!;
    Certs certs = null!;
    Pairings pairings = null!;
    Discovery? discovery;
    bool https;

    /// <summary>A short message for the person at this computer: title, text.</summary>
    public Action<string, string> Notify { get; set; } = (_, _) => { };
    /// <summary>The window should show itself.</summary>
    public Action Open { get; set; } = () => { };
    /// <summary>New versions of this app; nothing when it cannot replace itself.</summary>
    public Updates? Updates { get; set; }
    public CancellationToken Stopped => stop.Token;
    public int Port => (int)(Cfg("httpPort").Whole() ?? 8765);
    int SafePort => (int)(Cfg("httpsPort").Whole() ?? 8766);
    string Key => Cfg("syncKey").Str() ?? "";
    JsonNode? Cfg(string name) { lock (cfgGate) return cfg[name]?.DeepClone(); }

    void Log(string what)
    {
        try
        {
            var f = Path.Combine(data, "taskbridge.log");
            if (File.Exists(f) && new FileInfo(f).Length > 512 * 1024) File.Move(f, f + ".1", true);
            File.AppendAllText(f, $"{DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture)} {what}\n");
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    // ---------------------------------------------------------------- start and stop
    public static JsonObject LoadConfig(string data)
    {
        Directory.CreateDirectory(data);
        var path = Path.Combine(data, "config.json");
        var c = new JsonObject
        {
            ["httpPort"] = 8765, ["httpsPort"] = 8766, ["discoveryPort"] = 8767, ["openOnSignIn"] = "daily", ["openAs"] = "app", ["appWindow"] = true, ["digestEnabled"] = true,
            ["digestTime"] = "10:00", ["openDashboardAtDigest"] = false, ["ntfyUrl"] = "", ["remindTimedTasks"] = true,
        };
        foreach (var (k, v) in Files.Read(path) ?? []) c[k] = v?.DeepClone();
        if (c["syncKey"].Str() is not { Length: > 0 })
        {
            var s = RandomNumberGenerator.GetString(KeyLetters, 12);
            c["syncKey"] = $"{s[..4]}-{s[4..8]}-{s[8..]}";
        }
        Files.Write(path, c);
        return c;
    }
    public static int Restore(string file, string data) => Store.Restore(file, Path.Combine(data, "tasks.json"));

    /// <summary>Throws an IOException when the port is taken.</summary>
    public async Task Start()
    {
        cfg = LoadConfig(data);
        state = new State(Path.Combine(data, "state.json"));
        board = new Board(state, stop.Token);
        pairings = new Pairings(() => https ? certs.Fingerprint : "", () => Key, PhoneNews);
        certs = new Certs(Path.Combine(data, "certs"));
        var http = Serve(Port, false);
        store = new Store(Path.Combine(data, "tasks.json"), board.Touch);
        foreach (var (id, d) in state.Use(s => s["devices"]?.DeepClone()) as JsonObject ?? [])
            if (d?["name"].Str() is { } n && d["lastSeen"].Whole() is { } at) devices[id] = (n, at, 0);
        foreach (var (id, d) in state.Use(s => s["ids"]?.DeepClone()) as JsonObject ?? []) ids[id] = (d?["code"].Str() ?? "", d?["name"].Str() ?? "");
        GiveId("pc", Net.HostLabel);
        foreach (var (id, d) in devices.ToList()) GiveId(id, d.Name);
        await http.StartAsync();
        servers.Add(http);
        try
        {
            certs.Ensure(Net.Ips());
            var tls = Serve(SafePort, true);
            await tls.StartAsync();
            servers.Add(tls);
            https = true;
        }
        catch (Exception e) { Log("HTTPS disabled: " + e); }
        if (https && Cfg("discoveryPort").Whole() is > 0 and var udp)
            try { var d = new Discovery((int)udp, Card); d.Start(); discovery = d; }
            catch (System.Net.Sockets.SocketException e) { Log($"Phones can't find this computer by themselves (UDP port {udp}: {e.Message})"); }
        _ = Background();
        Log($"Hub started on {Port}/{SafePort}, data in {data}");
    }
    public async ValueTask DisposeAsync()
    {
        stop.Cancel();
        discovery?.Dispose();
        foreach (var s in servers) { using var soon = new CancellationTokenSource(2000); try { await s.StopAsync(soon.Token); } catch (OperationCanceledException) { } await s.DisposeAsync(); }
        servers.Clear();
        Log("Hub stopped");
    }

    WebApplication Serve(int port, bool safe)
    {
        var b = WebApplication.CreateEmptyBuilder(new());
        b.WebHost.UseKestrelCore().UseKestrelHttpsConfiguration().ConfigureKestrel(k =>
        {
            k.AddServerHeader = false;
            k.Limits.MaxRequestBodySize = 5 * 1024 * 1024;
            k.Limits.RequestHeadersTimeout = TimeSpan.FromSeconds(20);
            k.Listen(IPAddress.Any, port, o =>
            {
                o.Protocols = HttpProtocols.Http1;
                // macOS cannot serve TLS 1.3; 1.2 is what it and every phone know.
                if (safe) o.UseHttps(h => { h.ServerCertificateSelector = (_, _) => certs.Leaf; h.SslProtocols = OperatingSystem.IsMacOS() ? SslProtocols.Tls12 : SslProtocols.Tls12 | SslProtocols.Tls13; });
            });
        });
        var app = b.Build();
        app.Run(Handle);
        return app;
    }

    async Task Background()
    {
        List<string>? known = null;
        while (!stop.IsCancellationRequested)
        {
            try
            {
                var ips = Net.Ips();
                if (known == null || !ips.SequenceEqual(known))     // started, woke up, or joined another network
                {
                    known = ips;
                    if (https && certs.Ensure(ips)) Log("Network changed - HTTPS certificate updated");
                    discovery?.Now();
                }
                await Brief();
                await Remind();
            }
            catch (Exception e) { Log("background task failed: " + e); }
            try { await Task.Delay(10000, stop.Token); } catch (OperationCanceledException) { return; }
        }
    }

    // ---------------------------------------------------------------- devices and phones
    JsonObject Card()
    {
        var fp = https ? certs.Fingerprint : "";
        return new() { ["id"] = fp.Length >= 16 ? fp[..16] : "", ["name"] = Net.HostLabel, ["http"] = Port, ["https"] = SafePort, ["fp"] = fp, ["v"] = version };
    }
    /// <summary>
    /// Every device gets a number of 4 digits that no other one has, for people to tell them apart. It opens nothing.
    /// Kept in state.json for good, so that a device that was away for long still has its number and its tasks a name.
    /// </summary>
    void GiveId(string id, string name)
    {
        lock (devGate) if (ids.GetValueOrDefault(id).Name == name) return;
        var all = state.Use(s =>
        {
            var was = s["ids"] as JsonObject;
            if (was == null) s["ids"] = was = [];
            var had = was[id] as JsonObject;
            if (had == null && was.Count >= 500) return null;
            var used = was.Select(v => v.Value?["code"].Str()).ToHashSet();
            var code = had?["code"].Str();
            while (code == null || had == null && used.Contains(code)) code = RandomNumberGenerator.GetInt32(1000, 10000).ToString();
            was[id] = new JsonObject { ["code"] = code, ["name"] = name };
            return was.DeepClone() as JsonObject;
        });
        if (all == null) return;
        lock (devGate) foreach (var (k, v) in all) ids[k] = (v?["code"].Str() ?? "", v?["name"].Str() ?? "");
        board.Touch();
    }
    JsonArray Ids()
    {
        lock (devGate)
            return [.. ids.OrderBy(d => d.Key != "pc").ThenBy(d => d.Value.Name.ToLowerInvariant(), StringComparer.Ordinal).ThenBy(d => d.Value.Code, StringComparer.Ordinal)
                .Select(d => new JsonObject { ["id"] = d.Key, ["code"] = d.Value.Code, ["name"] = d.Value.Name })];
    }
    void Seen(string? id, JsonNode? name)
    {
        if (id is not { Length: >= 1 and <= 64 } || name.Str() is not { } said) return;
        GiveId(id, Net.CleanName(said));
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        JsonObject keep = [];
        lock (devGate)
        {
            var n = Net.CleanName(said);
            var had = devices.TryGetValue(id, out var old);
            if (had && old.Name == n && now - old.Saved < 300) { devices[id] = (n, now, old.Saved); return; }
            devices[id] = (n, now, now);
            foreach (var k in devices.OrderByDescending(d => d.Value.Seen).Skip(20).Select(d => d.Key).ToList()) devices.Remove(k);
            foreach (var (k, d) in devices) keep[k] = new JsonObject { ["name"] = d.Name, ["lastSeen"] = d.Seen };
        }
        state.Use(s => s["devices"] = keep);
    }
    JsonArray Devices(string me = "")
    {
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        lock (devGate)
            return [.. devices.Where(d => now - d.Value.Seen < 60 * 86400).OrderByDescending(d => d.Value.Seen)
                .Select(d => new JsonObject { ["id"] = d.Key, ["name"] = d.Value.Name, ["lastSeen"] = d.Value.Seen, ["online"] = now - d.Value.Seen < 30 || d.Key == me })];
    }
    void PhoneNews(string what, Asking p)
    {
        Log($"Phone {what}: {p.Name}");
        if (what == "connected") { Notify(p.Name + " is connected", "Your tasks now stay in sync on both."); return; }
        Notify(p.Name + (what == "available" ? " is available" : " wants to connect"), $"Open Task String to connect it. The phone shows the number {p.Code}.");
        if (what == "waiting") Open();
    }

    // ---------------------------------------------------------------- morning brief and reminders
    static string BriefText(List<JsonObject> tasks, string today)
    {
        static string S(JsonObject t, string k) => t[k].Str() ?? "";
        var open = tasks.Where(t => !t["deleted"].Yes() && S(t, "status") != "done").ToList();
        var doing = open.Where(t => S(t, "status") == "doing").ToList();
        var rest = open.Except(doing).ToList();
        var late = rest.Where(t => S(t, "due") != "" && string.CompareOrdinal(S(t, "due"), today) < 0).ToList();
        var due = rest.Where(t => S(t, "due") == today).ToList();
        IOrderedEnumerable<JsonObject> By(IEnumerable<JsonObject> l, bool day = false) => l.OrderBy(t => day ? S(t, "due") : "", StringComparer.Ordinal)
            .ThenBy(t => S(t, "time") is { Length: > 0 } h ? h : "99:99", StringComparer.Ordinal).ThenBy(t => S(t, "priority") != "high").ThenBy(t => t["createdAt"].Whole() ?? 0);
        List<string> lines = [$"{due.Count} due today, {doing.Count} in progress, {late.Count} overdue, {rest.Count(t => S(t, "due") == "")} pending"];
        lines.AddRange(By(doing).Select(t => "▶ " + S(t, "title")));
        lines.AddRange(By(late, true).Select(t => $"⚠ {S(t, "title")} (was due {S(t, "due")[5..]})"));
        lines.AddRange(By(due).Select(t => "• " + S(t, "title") + (S(t, "time") != "" ? " at " + S(t, "time") : "")));
        if (lines.Count > 12) lines = [.. lines.Take(12), $"… and {lines.Count - 12} more"];
        return string.Join("\n", lines);
    }
    static readonly HttpClient outside = new() { Timeout = TimeSpan.FromSeconds(10) };
    async Task<(bool, string)> Ntfy(string title, string text, string tags)
    {
        if (Cfg("ntfyUrl").Str() is not { Length: > 0 } url) return (false, "No ntfy address set");
        try
        {
            var ip = Net.Ips().FirstOrDefault();
            using var q = new HttpRequestMessage(HttpMethod.Post, url) { Content = new ByteArrayContent(Encoding.UTF8.GetBytes(text)) };
            q.Headers.TryAddWithoutValidation("Title", string.Concat(title.Where(c => c is >= ' ' and < (char)127)));
            q.Headers.TryAddWithoutValidation("Tags", tags);
            q.Headers.TryAddWithoutValidation("Click", ip == null ? $"http://localhost:{Port}/" : https ? $"https://{ip}:{SafePort}/" : $"http://{ip}:{Port}/");
            using var r = await outside.SendAsync(q, stop.Token);
            return (r.IsSuccessStatusCode, "HTTP " + (int)r.StatusCode);
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException or UriFormatException or InvalidOperationException) { Log("ntfy failed: " + e.Message); return (false, e.Message); }
    }
    static string Day(DateTime d) => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    async Task Brief()
    {
        if (!Cfg("digestEnabled").Yes() || !TimeSpan.TryParseExact(Cfg("digestTime").Str(), @"hh\:mm", CultureInfo.InvariantCulture, out var at)) return;
        var now = DateTime.Now;
        if (now < now.Date + at) return;
        var today = Day(now);
        if (!state.Use(s => { if (s["lastDigest"].Str() == today) return false; s["lastDigest"] = today; return true; })) return;
        if (now - (now.Date + at) > TimeSpan.FromHours(3)) return;     // it was off at that time; a late "good morning" helps nobody
        if (Cfg("openDashboardAtDigest").Yes()) Open();
        if (Cfg("ntfyUrl").Str() != "") await Ntfy("Good morning - your tasks for today", BriefText(store.All(), today), "sunrise");
    }
    async Task Remind()
    {
        if (Cfg("ntfyUrl").Str() is not { Length: > 0 } || !Cfg("remindTimedTasks").Yes()) return;
        var now = DateTime.Now;
        var today = Day(now);
        var due = store.All().Where(t => !t["deleted"].Yes() && t["status"].Str() != "done" && t["due"].Str() == today
            && TimeSpan.TryParseExact(t["time"].Str(), @"hh\:mm", CultureInfo.InvariantCulture, out var at) && now.Date + at <= now && now < now.Date + at + TimeSpan.FromMinutes(30)).ToList();
        if (due.Count == 0) return;
        var fresh = state.Use(s =>
        {
            if (s["reminded"] is not JsonObject r || r["date"].Str() != today || r["ids"] is not JsonArray) s["reminded"] = r = new JsonObject { ["date"] = today, ["ids"] = new JsonArray() };
            var ids = (JsonArray)r["ids"]!;
            var f = due.Where(t => ids.All(i => i.Str() != t["id"].Str())).ToList();
            foreach (var t in f) ids.Add(t["id"].Str());
            return f;
        });
        foreach (var t in fresh) await Ntfy("Reminder: " + t["title"].Str()!.Cut(80), $"{t["title"].Str()} - {t["time"].Str()}", "alarm_clock");
    }

    // ---------------------------------------------------------------- answering
    static string Plain(string? key) => Odd().Replace((key ?? "").ToUpperInvariant(), "");
    bool Knows(HttpContext c)
    {
        var ip = c.Connection.RemoteIpAddress?.ToString() ?? "";
        if (limiter.Blocked(ip)) return false;
        if (Net.Same(Plain(c.Request.Headers["X-TaskBridge-Key"]), Plain(Key))) return true;
        limiter.Fail(ip);
        return false;
    }
    static bool Here(HttpContext c) => c.Connection.RemoteIpAddress is { } ip && IPAddress.IsLoopback(ip) && c.Request.Host.Host.Trim('[', ']').ToLowerInvariant() is "localhost" or "127.0.0.1" or "::1";

    static async Task Put(HttpContext c, int code, byte[] body, string type, params (string, string)[] more)
    {
        var r = c.Response;
        r.StatusCode = code;
        r.Headers["X-Content-Type-Options"] = "nosniff";
        r.Headers["Referrer-Policy"] = "no-referrer";
        foreach (var (k, v) in more) r.Headers[k] = v;
        if (code != 204) { r.ContentType = type; r.ContentLength = body.Length; }
        if (c.Request.Method != "HEAD" && code != 204) await r.Body.WriteAsync(body);
    }
    static Task Text(HttpContext c, int code, string text) => Put(c, code, Encoding.UTF8.GetBytes(text), "text/plain");
    static Task Json(HttpContext c, int code, JsonNode o, bool anywhere = true)
    {
        var b = Encoding.UTF8.GetBytes(o.ToJsonString(Files.Tight));
        return anywhere ? Put(c, code, b, "application/json; charset=utf-8", ("Access-Control-Allow-Origin", "*"), ("Cache-Control", "no-store")) : Put(c, code, b, "application/json; charset=utf-8", ("Cache-Control", "no-store"));
    }
    static JsonObject Error(string what) => new() { ["error"] = what };

    async Task Handle(HttpContext c)
    {
        try
        {
            var path = c.Request.Path.Value ?? "/";
            await (c.Request.Method switch
            {
                "GET" or "HEAD" => Get(c, path),
                "POST" => Post(c, path),
                "OPTIONS" when path.StartsWith("/api/", StringComparison.Ordinal) => Put(c, 204, [], "", ("Access-Control-Allow-Origin", "*"), ("Access-Control-Allow-Methods", "GET, POST, OPTIONS"),
                    ("Access-Control-Allow-Headers", "Content-Type, X-TaskBridge-Key"), ("Access-Control-Allow-Private-Network", "true"), ("Access-Control-Max-Age", "600")),
                "OPTIONS" => Text(c, 404, "not found"),
                _ => Text(c, 501, "not supported"),
            });
        }
        catch (Exception e) when (e is OperationCanceledException or IOException or BadHttpRequestException) { }
        catch (Exception e) { Log("request failed: " + e); if (!c.Response.HasStarted) c.Response.StatusCode = 500; }
    }

    async Task Get(HttpContext c, string path)
    {
        switch (path)
        {
            case "/api/ping":
                await Json(c, 200, new JsonObject { ["app"] = "taskbridge", ["version"] = version, ["name"] = Net.HostLabel, ["hub"] = Card(), ["paired"] = c.Request.Headers["X-TaskBridge-Key"] != "" && c.Request.Headers.ContainsKey("X-TaskBridge-Key") && Knows(c) });
                return;
            case "/api/config": await (Knows(c) ? Json(c, 200, PublicConfig()) : Json(c, 401, Error("bad-key"))); return;
            case "/api/pairinfo": await (Here(c) ? Json(c, 200, PairInfo(), false) : Json(c, 403, Error("only from this PC"), false)); return;
            case "/api/nearby":
                await (Here(c) ? Json(c, 200, new JsonObject { ["phones"] = pairings.Phones(), ["devices"] = Devices(), ["firewall"] = "unknown" }, false) : Json(c, 403, Error("only from this PC"), false));
                return;
            case "/ca.crt":
                await (certs.CaPem is { } pem ? Put(c, 200, pem, "application/x-x509-ca-cert", ("Content-Disposition", "attachment; filename=\"TaskBridge-CA.crt\""), ("Cache-Control", "no-store")) : Text(c, 404, "HTTPS is not set up on this PC"));
                return;
            case "/phone" or "/phone/":
                var html = (await File.ReadAllTextAsync(Path.Combine(web, "phone.html"))).Replace("{{HTTPS_PORT}}", SafePort.ToString(CultureInfo.InvariantCulture)).Replace("{{HTTP_PORT}}", Port.ToString(CultureInfo.InvariantCulture))
                    .Replace("{{HTTPS_ON}}", https ? "true" : "false").Replace("{{PC_NAME}}", Net.HostLabel).Replace("{{APK}}", apk != null ? "true" : "false").Replace("{{CA_FP}}", https ? certs.Fingerprint : "");
                await Put(c, 200, Encoding.UTF8.GetBytes(html), kinds[".html"], ("Cache-Control", "no-store"), ("Content-Security-Policy", Csp));
                return;
            case "/TaskBridge.apk":
                await (apk == null ? Text(c, 404, "The Android app is not included with this copy of Task String")
                    : Put(c, 200, await File.ReadAllBytesAsync(apk), kinds[".apk"], ("Content-Disposition", "attachment; filename=\"TaskBridge.apk\""), ("Cache-Control", "no-store")));
                return;
            case "/manifest.webmanifest": await Put(c, 200, Encoding.UTF8.GetBytes(Manifest(c.Request.Query["pair"]).ToJsonString(Files.Tight)), kinds[".webmanifest"], ("Cache-Control", "no-store")); return;
        }
        if (path.StartsWith("/api/", StringComparison.Ordinal)) { await Json(c, 404, Error("not found")); return; }
        var rel = path.TrimStart('/') is { Length: > 0 } p ? p : "index.html";
        var root = Path.GetFullPath(web);
        var full = rel.Contains('\0') ? "" : Path.GetFullPath(Path.Combine(root, rel));
        if (!full.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.Ordinal) || !File.Exists(full) || Path.GetFileName(full).Equals("phone.html", StringComparison.OrdinalIgnoreCase)) { await Text(c, 404, "not found"); return; }
        var ext = Path.GetExtension(full).ToLowerInvariant();
        List<(string, string)> more = [("Cache-Control", "no-cache")];
        if (ext == ".html") more.Add(("Content-Security-Policy", Csp));
        if (rel == "sw.js") more.Add(("Service-Worker-Allowed", "/"));
        await Put(c, 200, await File.ReadAllBytesAsync(full), kinds.GetValueOrDefault(ext, "application/octet-stream"), [.. more]);
    }

    async Task Post(HttpContext c, string path)
    {
        byte[] raw;
        try { using var m = new MemoryStream(); await c.Request.Body.CopyToAsync(m); raw = m.ToArray(); }
        catch (BadHttpRequestException) { c.Response.Headers.Connection = "close"; await Json(c, 413, Error("body too large or malformed")); return; }
        if (!path.StartsWith("/api/", StringComparison.Ordinal)) { await Text(c, 404, "not found"); return; }
        var pairing = path.StartsWith("/api/pair/", StringComparison.Ordinal);       // a phone that has no pairing code yet
        if (!pairing && !Knows(c)) { await Json(c, 401, Error("bad-key")); return; }
        JsonNode? any;
        try { any = raw.Length == 0 ? new JsonObject() : JsonNode.Parse(raw); }
        catch (JsonException) { await Json(c, 400, Error("bad json")); return; }
        var body = any as JsonObject ?? [];
        if (pairing) { await Pair(c, path, body); return; }
        var local = Here(c);
        if (path is "/api/shutdown" or "/api/nearby/answer" or "/api/firewall" or "/api/update" && !local) { await Json(c, 403, Error("only from this PC"), false); return; }
        switch (path)
        {
            case "/api/sync":
                if (any is not JsonObject) { await Json(c, 400, Error("bad request")); return; }
                Seen(body["deviceId"].Str(), body["deviceName"]);       // first, so that its number is known when others hear of its tasks
                var who = body["deviceId"].Str()?.Cut(64) ?? "";
                var r = store.Sync(body["changes"] as JsonArray, Math.Max(0, body["since"].Whole() ?? 0), body["epoch"].Str() ?? "", who, local && body["deviceName"].Str() == null ? "pc" : who);
                r["serverTime"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                if (board.Wish is { } wish) r["wish"] = wish;
                await Json(c, 200, r);
                return;
            case "/api/config": SetConfig(body); await Json(c, 200, PublicConfig()); return;
            case "/api/shutdown":
                await Json(c, 200, new JsonObject { ["ok"] = true }, false);
                _ = Task.Delay(300).ContinueWith(_ => stop.Cancel());
                return;
            case "/api/nearby/answer":
                var a = pairings.Answer(body["id"].Str(), body["accept"].Yes());
                await Json(c, a != null ? 200 : 404, a ?? Error("gone"), false);
                return;
            case "/api/firewall": discovery?.Now(); await Json(c, 200, new JsonObject { ["firewall"] = "unknown" }, false); return;
            case "/api/update": await Json(c, 200, Updates?.Ask(body) ?? new JsonObject { ["state"] = "off", ["current"] = version }, false); return;
            case "/api/test-brief":
                var (ok, info) = await Ntfy("Task String test - your tasks for today", BriefText(store.All(), Day(DateTime.Now)), "sunrise");
                await Json(c, 200, new JsonObject { ["ok"] = ok, ["info"] = info });
                return;
        }
        // The board: "pc" is this computer, and only asked from here.
        var did = body["deviceId"].Str() ?? "";
        switch (path)
        {
            case "/api/look": var set = body.ContainsKey("look") ? board.SetLook(body["look"]) : board.SetWish(body["wish"].Str()); await Json(c, set ? 200 : 400, new JsonObject { ["ok"] = set }); return;
            case "/api/send":
                var t = board.Send(body["to"].Str(), body["text"].Str(), did, local ? Net.HostLabel : body["deviceName"].Str());
                if (t?["to"].Str() == "pc") Notify("From " + t["name"].Str(), t["text"].Str()!.Cut(180));
                await Json(c, t != null ? 200 : 400, new JsonObject { ["ok"] = t != null });
                return;
            case "/api/send/got" or "/api/live" when did == "pc" && !local: await Json(c, 403, Error("only from this PC")); return;
            case "/api/send/got": board.Drop(did, [.. (body["ids"] as JsonArray ?? []).Select(i => i.Str()).OfType<string>()]); await Json(c, 200, new JsonObject { ["ok"] = true }); return;
            case "/api/live":
                if (did != "pc") Seen(did, body["deviceName"]);
                var wait = Math.Clamp(body["wait"].Number() ?? 0, 0, 25);
                if (wait > 0 && body["rev"].Whole() is { } rev) await board.Wait(rev, wait, c.RequestAborted);
                var v = board.View(did);
                v["epoch"] = store.Epoch; v["seq"] = store.Seq; v["name"] = Net.HostLabel; v["ids"] = Ids(); v["devices"] = Devices(did);
                if (did != "pc") Seen(did, body["deviceName"]);
                await Json(c, 200, v);
                return;
        }
        await Json(c, 404, Error("not found"));
    }

    async Task Pair(HttpContext c, string path, JsonObject b)
    {
        // The pairing code is handed out here, so never over plain http, and only to the home network.
        if (!c.Request.IsHttps) { await Json(c, 403, Error("https only"), false); return; }
        var ip = c.Connection.RemoteIpAddress!;
        if (!Net.Private(ip) && !IPAddress.IsLoopback(ip)) { await Json(c, 403, Error("home network only"), false); return; }
        switch (path)
        {
            case "/api/pair/request": var r = pairings.Request(b["device"].Str(), b["name"].Str(), b["commit"].Str(), ip.ToString()); await Json(c, r != null ? 200 : 429, r ?? Error("refused"), false); return;
            case "/api/pair/reveal": var ok = pairings.Reveal(b["id"].Str(), b["secret"].Str(), b["nonce"].Str()); await Json(c, ok ? 200 : 403, new JsonObject { ["ok"] = ok }, false); return;
            case "/api/pair/poll": await Json(c, 200, pairings.Poll(b["id"].Str(), b["secret"].Str(), b["want"].Yes()), false); return;
        }
        await Json(c, 404, Error("not found"), false);
    }

    // ---------------------------------------------------------------- settings and links
    static readonly string[] open = ["openOnSignIn", "openAs", "appWindow", "digestEnabled", "digestTime", "openDashboardAtDigest", "ntfyUrl", "remindTimedTasks"];
    JsonObject PublicConfig() { lock (cfgGate) return new(open.Select(k => KeyValuePair.Create(k, cfg[k]?.DeepClone()))); }
    void SetConfig(JsonObject b)
    {
        lock (cfgGate)
        {
            foreach (var k in open)
            {
                if (!b.ContainsKey(k)) continue;
                var s = b[k].Str();
                JsonNode? v = k switch
                {
                    "openOnSignIn" => s is "daily" or "always" or "never" ? s : null,
                    "openAs" => s is "app" or "page" ? s : null,
                    "digestTime" => s != null && ClockForm().IsMatch(s) ? s : null,
                    "ntfyUrl" => s != null && (s.Trim() == "" || UrlForm().IsMatch(s.Trim())) ? s.Trim() : null,
                    _ => b[k].Yes(),
                };
                if (v != null) cfg[k] = v;
            }
            Files.Write(Path.Combine(data, "config.json"), cfg);
        }
    }
    JsonObject PairInfo()
    {
        var fp = https ? certs.Fingerprint : "";
        JsonObject Links(string ip)
        {
            var o = new JsonObject { ["ip"] = ip, ["setupUrl"] = $"http://{ip}:{Port}/phone#key={Key}{(fp != "" ? "&fp=" + fp : "")}", ["appUrl"] = https ? $"https://{ip}:{SafePort}/#pair={Key}" : $"http://{ip}:{Port}/#pair={Key}" };
            if (fp != "") o["androidUrl"] = $"taskbridge://pair?host={ip}&port={SafePort}&http={Port}&key={Key}&fp={fp}&name={Net.HostLabel}";
            return o;
        }
        return new()
        {
            ["key"] = Key, ["name"] = Net.HostLabel, ["https"] = https, ["httpPort"] = Port, ["httpsPort"] = SafePort, ["addresses"] = new JsonArray([.. Net.Ips().Select(Links)]),
            ["localName"] = Net.HostLabel.ToLowerInvariant() + ".local", ["caFingerprint"] = fp, ["apk"] = apk != null, ["version"] = version,
        };
    }
    JsonObject Manifest(string? pair)
    {
        static JsonObject Icon(string file, string size, string? purpose = null)
        {
            var o = new JsonObject { ["src"] = "/icons/" + file, ["sizes"] = size, ["type"] = "image/png" };
            if (purpose != null) o["purpose"] = purpose;
            return o;
        }
        return new()
        {
            ["name"] = "Task String", ["short_name"] = "Task String", ["description"] = "Your tasks on PC and phone, synced over your own Wi-Fi.", ["id"] = "/",
            // Lets an iPhone home-screen app, which has its own storage, start already paired.
            ["start_url"] = pair is { Length: > 0 } && Net.Same(Plain(pair), Plain(Key)) ? "/?pair=" + Plain(pair) : "/",
            ["scope"] = "/", ["display"] = "standalone", ["background_color"] = "#ECE7DD", ["theme_color"] = "#8E2F2A",
            ["icons"] = new JsonArray(Icon("icon-192.png", "192x192"), Icon("icon-512.png", "512x512"), Icon("maskable-512.png", "512x512", "maskable")),
            ["shortcuts"] = new JsonArray(new JsonObject { ["name"] = "Add a task", ["url"] = "/?add=1" }),
        };
    }
}
