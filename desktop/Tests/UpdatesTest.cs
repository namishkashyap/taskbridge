using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using TaskString.Hub;

/// <summary>desktop/Hub/Updates.cs against a stand-in for GitHub: which version is taken, the download, and what happens when it fails.</summary>
static class UpdatesTest
{
    public static async Task Run(Action<object?, object?, string> Is)
    {
        foreach (var (a, b) in new[] { ("1.9.0", "1.9.1"), ("1.9.0-beta.3", "1.9.0"), ("1.9.0-beta.9", "1.9.0-beta.10"), ("1.9.0", "1.10.0"), ("1.9.0", "1.9.1-beta.1") })
            Is(Updates.Order(a)!.Value.CompareTo(Updates.Order(b)!.Value) < 0, true, $"{a} comes before {b}");
        foreach (var no in new[] { "1.9", "v1.9.0", "1.9.0\n", "1.9.0-alpha", "" }) Is(Updates.Order(no), null, $"“{no}” is no version");

        var dir = Path.Combine(Path.GetTempPath(), "task-string-updates-" + Guid.NewGuid().ToString("N")[..8]);
        Directory.CreateDirectory(dir);
        var files = new System.Collections.Concurrent.ConcurrentDictionary<string, byte[]>();
        using var web = new HttpListener();
        var port = Random.Shared.Next(20000, 60000);
        web.Prefixes.Add($"http://127.0.0.1:{port}/");
        web.Start();
        _ = Task.Run(async () =>
        {
            while (web.IsListening)
            {
                HttpListenerContext c;
                try { c = await web.GetContextAsync(); } catch (Exception e) when (e is HttpListenerException or ObjectDisposedException) { return; }
                if (files.TryGetValue(c.Request.Url!.AbsolutePath, out var d)) await c.Response.OutputStream.WriteAsync(d); else c.Response.StatusCode = 404;
                c.Response.Close();
            }
        });
        var where = $"http://127.0.0.1:{port}/releases";
        var release = Path.Combine(dir, "release.json");
        File.WriteAllText(release, new JsonObject { ["base"] = where, ["channel"] = "stable" }.ToJsonString());
        var app = Encoding.UTF8.GetBytes(string.Concat(Enumerable.Repeat("a new app", 50000)));
        var sha = Convert.ToHexStringLower(SHA256.HashData(app));
        JsonObject List(string v, string? url = null, string? s = null, string kind = "mac-arm64") => new()
        {
            ["version"] = v, ["notes"] = "More", ["files"] = new JsonObject { [kind] = new JsonObject { ["name"] = "a.zip", ["url"] = url ?? where + "/download/x/a.zip", ["size"] = app.Length, ["sha256"] = s ?? sha } },
        };
        Updates.Found? Pick(params JsonNode?[] l) => Updates.Pick(l.Select(x => JsonNode.Parse(x?.ToJsonString() ?? "null")), "1.9.0", where, "mac-arm64");
        Is(Pick(List("1.9.1"), List("1.9.2-beta.1"))?.Version, "1.9.2-beta.1", "the newest is taken");
        Is(Pick(List("1.9.0"), List("1.8.9"), List("1.9.0-beta.5"), null, new JsonArray()), null, "nothing newer");
        foreach (var (bad, what) in new[] { (List("1.9.1", "https://evil.example/a.zip"), "another place"), (List("1.9.1", where + "/download/../../a.zip"), "a way out"), (List("1.9.1", s: "x"), "no SHA-256"), (List("1.9.1", kind: "windows"), "no file for a Mac") })
            Is(Pick(bad), null, "not taken: " + what);

        var installed = new List<(string, string, bool)>();
        Updates Make(string version = "1.9.0") => new(release, dir, version, "mac-arm64") { Install = (f, v, show) => installed.Add((Convert.ToHexStringLower(SHA256.HashData(File.ReadAllBytes(f))), v, show)), Patience = TimeSpan.FromMilliseconds(300) };
        async Task<string> Until(Updates u, params string[] states)
        {
            for (var i = 0; i < 200; i++) { var s = u.View()["state"]!.ToString(); if (states.Contains(s)) return s; await Task.Delay(25); }
            return u.View().ToJsonString();
        }
        void Put(string at, JsonObject l) => files[at] = Encoding.UTF8.GetBytes(l.ToJsonString());
        using (var off = new Updates(Path.Combine(dir, "none.json"), dir, "1.9.0", "mac-arm64")) Is(off.Ask(new() { ["do"] = "check" })["state"]!.ToString(), "off", "without release.json it never looks");
        using (var none = new Updates("", dir, "1.9.0", "mac-arm64")) Is(none.Ask(new() { ["do"] = "check" })["state"]!.ToString(), "off", "from the disk image there is no release.json, and the app still opens");
        using (var u = Make())
        {
            u.Ask(new() { ["auto"] = false });
            Is(u.Ask(new() { ["do"] = "look" })["state"]!.ToString(), "idle", "opening the app does not look when that is turned off");
            u.Ask(new() { ["auto"] = true });
            Is(u.Ask(new() { ["do"] = "look" })["state"]!.ToString(), "checking", "opening the app looks");
            Is(await Until(u, "idle", "error"), "idle", "nothing was released yet");
            Is(u.Ask(new() { ["do"] = "look" })["state"]!.ToString(), "idle", "but not again right away");
            files["/releases/download/x/a.zip"] = app;
            Put("/releases/download/beta/update.json", List("1.9.1-beta.2"));
            u.Ask(new() { ["do"] = "check" });
            Is(await Until(u, "idle", "available"), "idle", "stable does not hear of betas");
            u.Ask(new() { ["channel"] = "beta", ["do"] = "check" });
            Is(await Until(u, "available", "error"), "available", "beta does");
            u.Tick(); await Task.Delay(100);
            Is(installed.Count, 0, "not while the computer is used");
            u.Quiet = () => true; u.Tick();
            Is(await Until(u, "error"), "error", "the app did not end");
            Is(installed.SingleOrDefault(), (sha, "1.9.1-beta.2", false), "the right file, and the window stays closed");
        }
        using (var u = Make())      // started again, and still the old version
        {
            Is(u.View()["channel"]!.ToString(), "beta", "the choice is kept");
            u.Ask(new() { ["do"] = "check" }); await Until(u, "available");
            files["/releases/download/x/a.zip"] = [.. app[..^1], 0];
            u.Ask(new() { ["do"] = "install" });
            Is(await Until(u, "error"), "error", "a damaged file");
            Is(installed.Count, 1, "is not installed");
        }
        void Kept(string installing) => File.WriteAllText(Path.Combine(dir, "updates.json"), new JsonObject { ["channel"] = "beta", ["auto"] = true, ["checkedAt"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), ["installing"] = installing }.ToJsonString());
        files["/releases/download/x/a.zip"] = app;
        Kept("1.9.1-beta.2");
        using (var u = Make())
        {
            Is(u.View()["state"]!.ToString(), "error", "it says when the new one could not take its place");
            u.Quiet = () => true;
            u.Ask(new() { ["do"] = "check" }); await Until(u, "available"); u.Tick(); await Task.Delay(150);
            Is(installed.Count, 1, "and does not try that one again by itself");
        }
        Kept("1.9.1-beta.2");
        using (var u = Make("1.9.1-beta.2")) Is(u.View()["state"]!.ToString(), "idle", "all is well after it worked");
        web.Stop();
        Directory.Delete(dir, true);
    }
}
