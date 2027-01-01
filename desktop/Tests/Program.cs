// Checks what the desktop apps share: dotnet run --project desktop/Tests [-- <command that starts a hub>]
// Without a command it starts hub/server.py. The hub gets its own empty folder and ports, never your tasks.
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using TaskString.Core;

// A computer that writes 06.30 and not 06:30 must not confuse it.
var dots = (CultureInfo)CultureInfo.GetCultureInfo("en-GB").Clone();
dots.DateTimeFormat.TimeSeparator = "."; dots.DateTimeFormat.ShortTimePattern = "hh:mm tt"; dots.DateTimeFormat.DateSeparator = "-";
CultureInfo.CurrentCulture = CultureInfo.DefaultThreadCurrentCulture = dots;
var root = AppContext.BaseDirectory;
while (!File.Exists(Path.Combine(root, "web", "parser.js"))) root = Path.GetDirectoryName(root)!;
int good = 0, bad = 0;
void Is(object? got, object? want, string what)
{
    if (Equals(got, want)) { good++; return; }
    bad++;
    Console.WriteLine($"  FAIL {what}\n       want {want ?? "nothing"}\n       got  {got ?? "nothing"}");
}
static string? S(JsonElement e) => e.ValueKind == JsonValueKind.Null ? null : e.ToString();

// ---- the page and this app must make the same of every sentence, and the same QR code ----
using (var node = Process.Start(new ProcessStartInfo("node", ["desktop/Tests/peer.js"]) { WorkingDirectory = root, RedirectStandardOutput = true, StandardOutputEncoding = System.Text.Encoding.UTF8 })!)
{
    var said = JsonDocument.Parse(node.StandardOutput.ReadToEnd()).RootElement;
    foreach (var w in said.GetProperty("words").EnumerateArray())
    {
        var g = w.GetProperty("got");
        var want = new Parsed(S(g.GetProperty("title"))!, S(g.GetProperty("due")), S(g.GetProperty("time")), S(g.GetProperty("priority"))!, S(g.GetProperty("status"))!, S(g.GetProperty("repeat")));
        var at = DateTime.ParseExact(S(w.GetProperty("now"))!, "yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture);
        Is(Words.Parse(S(w.GetProperty("input"))!, at, w.GetProperty("us").GetBoolean()), want, $"“{w.GetProperty("input")}” on {w.GetProperty("now")}");
    }
    foreach (var q in said.GetProperty("qr").EnumerateArray())
    {
        var text = S(q.GetProperty("text"))!;
        var theirs = string.Concat(q.GetProperty("rows").EnumerateArray().Select(x => x.GetString()));
        string Flat(bool[,] m) => string.Concat(m.Cast<bool>().Select(x => x ? '1' : '0'));
        var masks = Enumerable.Range(0, 8).Select(i => Flat(Qr.Make(text, i))).ToList();
        Is(masks.Count(x => x == theirs), 1, $"QR code of {text.Length} letters is the page's");
        Is(masks.Contains(Flat(Qr.Make(text))), true, "and the one it picks is one of them");
    }
}
foreach (var c in JsonDocument.Parse(File.ReadAllText(Path.Combine(root, "tests", "repeat.json"))).RootElement.GetProperty("cases").EnumerateArray())
    Is(Words.RepeatAfter(S(c[0]), S(c[1]), S(c[2])!), S(c[3]), "repeat " + c);
Is(Words.Hm(new(2026, 12, 14, 18, 30, 0)), "18:30", "a time for the file");
Is(Words.TimeText("18:30").Replace(" ", " ").ToLower(), "06.30 pm", "a time to read");
Is(Words.RepeatText("w135"), "Every Mon, Wed and Fri", "repeat in words");
Is(Words.RepeatText("1w", "2026-12-14"), "Every Monday", "weekly in words");

// ---- new versions of the Mac app ----
await UpdatesTest.Run(Is);

// ---- two apps and a hub ----
var dir = Path.Combine(Path.GetTempPath(), "task-string-test-" + Guid.NewGuid().ToString("N")[..8]);
Directory.CreateDirectory(dir);
var ports = Free(2);     // so that two runs at the same time do not meet
File.WriteAllText(Path.Combine(dir, "config.json"), $$"""{"httpPort":{{ports[0]}},"httpsPort":{{ports[1]}},"discoveryPort":0,"digestEnabled":false}""");
static int[] Free(int n)
{
    var on = Enumerable.Range(0, n).Select(_ => new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback, 0)).ToList();
    on.ForEach(l => l.Start());
    var found = on.Select(l => ((System.Net.IPEndPoint)l.LocalEndpoint).Port).ToArray();
    on.ForEach(l => l.Stop());
    return found;
}
var run = args.Length > 0 ? args : [OperatingSystem.IsWindows() ? "py" : "python3", Path.Combine(root, "hub", "server.py"), "--no-open"];
Process Hub()
{
    var p = new ProcessStartInfo(run[0], run[1..]) { RedirectStandardOutput = true, UseShellExecute = false };
    p.Environment["TASKBRIDGE_DATA"] = dir;
    return Process.Start(p)!;
}
var url = $"http://localhost:{ports[0]}";
var pump = new Pump();
SynchronizationContext.SetSynchronizationContext(pump);
var hub = Hub();
try
{
    pump.Run(async () =>
    {
        using var a = new Engine(url, Path.Combine(dir, "a"));
        using var b = new Engine(url, Path.Combine(dir, "b"));
        async Task Until(Func<bool> ok, string what, int seconds = 12)
        {
            for (var i = 0; i < seconds * 20 && !ok(); i++) await Task.Delay(50);
            Is(ok(), true, what);
        }
        for (var i = 0; i < 100 && !await a.Answers(); i++) await Task.Delay(100);
        a.Start(); b.Start();
        await Until(() => a.State == Link.Ok && b.State == Link.Ok, "both connect by themselves");
        var t = a.Add(Words.Parse("Water the plants every day", DateTime.Now));
        await Until(() => b.Find(t.Id) != null, "a new task reaches the other one at once", 3);
        b.SetStatus(t.Id, "doing");
        await Until(() => a.Find(t.Id)?.Doing == true, "a change comes back", 3);
        Is(a.Find(t.Id)?.StartedAt > 0, true, "it knows since when");
        a.SetStatus(t.Id, "done");
        b.SetStatus(t.Id, "done");
        await Until(() => a.Active.Count == 2 && b.Active.Count == 2 && a.Unsent + b.Unsent == 0, "finished twice, the next one comes once");
        var next = a.Active.Single(x => !x.Done);
        Is(next.Due, Words.Ymd(DateTime.Today.AddDays(1)), "the next one is tomorrow");
        a.SetStatus(t.Id, "todo");
        await Until(() => b.Active.Count == 1, "taken back, the next one goes again");
        a.Remove(t.Id);
        await Until(() => b.Active.Count == 0, "deleted here, gone there");
        a.Bring(t.Id);
        await Until(() => b.Active.Count == 1, "brought back");

        // who added it
        using var phone = new HttpClient { BaseAddress = new Uri(url) };
        phone.DefaultRequestHeaders.Add("X-TaskBridge-Key", a.Pair!.Key);
        await phone.PostAsync("/api/sync", new StringContent("""{"deviceId":"ph","deviceName":"Pixel","changes":[{"id":"of-phone","title":"Of the phone","updatedAt":5,"device":"ph"},{"id":"of-none","title":"Of nobody","updatedAt":5,"device":"gone"}]}"""));
        await Until(() => a.Find("of-phone") != null && a.Makers.Count == 2 && a.Find(t.Id)?.By == "pc", "the phone's task and its number arrive", 4);
        Is(a.ByDevice, false, "by date at first");
        a.ByDevice = true;
        a.SetStatus("of-phone", "doing");
        var parts = Lists.ForDevices(a.Active, a.Makers, a.AddedBy);
        Is(string.Join("|", parts.Select(g => string.Join(",", g.Items.Select(x => x.Title)))), "Water the plants|Of the phone|Of nobody", "a part for each device");
        Is(parts[1].Title, "Pixel · " + a.Code("ph"), "named by the device and its number");
        Is(a.Code("ph").Length == 4 && a.Code("pc").Length == 4 && a.Code("ph") != a.Code("pc"), true, "each has its own number");
        using (var again = new Engine(url, Path.Combine(dir, "a"))) Is(again.ByDevice && again.Makers.Count == 2, true, "and it is kept");
        a.Remove("of-phone"); a.Remove("of-none");
        await Until(() => b.Active.Count == 1, "gone again");

        var c = await a.SetConfig("digestTime", "08:15");
        Is(c?.DigestTime, "08:15", "a setting is kept");
        Is((await a.SetConfig("openAs", "page"))?.OpenAs, "page", "which window opens is kept");
        Is((await a.SetConfig("openAs", "nonsense"))?.OpenAs, "page", "a wrong setting is refused");
        Is(await b.SendText("pc", "https://example.com"), true, "a text is sent");
        await Until(() => a.Board.Texts.Count == 1, "and arrives", 3);
        Is(a.Pair?.Addresses.All(x => x.SetupUrl.Contains("/phone#key=")), true, "links for the phone");

        // the hub goes away, work goes on, and it catches up
        await a.StopHub(); hub.WaitForExit(10000);
        await Until(() => a.State == Link.Offline, "it notices that the hub is gone", 15);
        var off = a.Add(Words.Parse("Written while it was off", DateTime.Now));
        Is(a.Unsent > 0, true, "the change waits");
        using (var again = new Engine(url, Path.Combine(dir, "a"))) Is(again.Find(off.Id)?.Title, "Written while it was off", "and is kept on this computer");
        hub = Hub();
        await Until(() => b.Find(off.Id) != null && a.Unsent == 0, "and is sent when the hub is back", 30);

        // the hub's data is lost: it gets everything back
        await a.StopHub(); hub.WaitForExit(10000);
        File.Delete(Path.Combine(dir, "tasks.json"));
        hub = Hub();
        await Until(() => a.State == Link.Ok && a.Unsent == 0 && File.Exists(Path.Combine(dir, "tasks.json")) && File.ReadAllText(Path.Combine(dir, "tasks.json")).Contains(off.Id), "lost hub data comes back from here", 30);
        await a.StopHub();
    });
}
finally
{
    if (!hub.WaitForExit(10000)) hub.Kill(true);
    Directory.Delete(dir, true);
}
Console.WriteLine(bad == 0 ? $"All {good} checks passed" : $"{bad} of {good + bad} failed");
return bad == 0 ? 0 : 1;

/// <summary>One thread for everything, as in a window.</summary>
sealed class Pump : SynchronizationContext
{
    readonly BlockingCollection<(SendOrPostCallback, object?)> queue = [];
    public override void Post(SendOrPostCallback d, object? state) { if (!queue.IsAddingCompleted) queue.Add((d, state)); }
    public void Run(Func<Task> work)
    {
        var t = work();
        t.ContinueWith(_ => queue.CompleteAdding(), TaskScheduler.Default);
        foreach (var (d, s) in queue.GetConsumingEnumerable()) d(s);
        t.GetAwaiter().GetResult();
    }
}
