using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace TaskString.Hub;

static partial class Net
{
    [GeneratedRegex("[^A-Za-z0-9-]")] private static partial Regex Odd();
    public static readonly string HostLabel = Odd().Replace(Dns.GetHostName().Split('.')[0], "") is { Length: > 0 } s ? s : "pc";

    public static bool Private(IPAddress ip)
    {
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        if (ip.AddressFamily != AddressFamily.InterNetwork) return false;
        var b = ip.GetAddressBytes();
        return b[0] == 10 || (b[0] == 172 && b[1] is >= 16 and <= 31) || (b[0] == 192 && b[1] == 168) || (b[0] == 100 && b[1] is >= 64 and <= 127);
    }

    /// <summary>The addresses of this computer on its own networks; the one that leads to the internet first.</summary>
    public static List<string> Ips()
    {
        List<IPAddress> found = [];
        try
        {
            using var s = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp);
            s.Connect("8.8.8.8", 9);        // sends nothing, only picks a way out
            found.Add(((IPEndPoint)s.LocalEndPoint!).Address);
        }
        catch (SocketException) { }
        try
        {
            found.AddRange(NetworkInterface.GetAllNetworkInterfaces().Where(n => n.OperationalStatus == OperationalStatus.Up)
                .SelectMany(n => n.GetIPProperties().UnicastAddresses).Select(a => a.Address));
        }
        catch (NetworkInformationException) { }
        return [.. found.Where(Private).Select(a => a.ToString()).Distinct()];
    }

    public static string CleanName(string? v, string usual = "Phone")
    {
        var s = string.Concat((v ?? "").EnumerateRunes().Where(r => r.Value == ' ' || Rune.GetUnicodeCategory(r) is not (UnicodeCategory.Control or UnicodeCategory.Format
            or UnicodeCategory.Surrogate or UnicodeCategory.PrivateUse or UnicodeCategory.OtherNotAssigned or UnicodeCategory.LineSeparator or UnicodeCategory.ParagraphSeparator or UnicodeCategory.SpaceSeparator)));
        s = string.Join(' ', s.Split(' ', StringSplitOptions.RemoveEmptyEntries)).Cut(40);
        return s == "" ? usual : s;
    }
    public static bool Same(string a, string b) => CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(a), Encoding.UTF8.GetBytes(b));
}

/// <summary>Slows down anyone who guesses the pairing code.</summary>
sealed class Limiter
{
    readonly ConcurrentDictionary<string, (int N, DateTime Since)> fails = new();
    public bool Blocked(string ip)
    {
        if (!fails.TryGetValue(ip, out var f)) return false;
        if (DateTime.UtcNow - f.Since > TimeSpan.FromMinutes(10)) { fails.TryRemove(ip, out _); return false; }
        return f.N >= 20;
    }
    public void Fail(string ip) => fails.AddOrUpdate(ip, _ => (1, DateTime.UtcNow), (_, f) => (f.N + 1, f.Since));
}

/// <summary>One phone that asks.</summary>
sealed class Asking
{
    public required string Id, Secret, Device, Name, Commit, Nonce;
    public string? Code;
    public bool Want, Done;
    public bool? Ok;
    public DateTime Polled = DateTime.UtcNow;
    public string State => Done ? "connected" : Ok == false ? "declined" : Ok == true ? "approved" : Want ? "waiting" : "available";
    public JsonObject View => new() { ["id"] = Id, ["device"] = Device, ["name"] = Name, ["code"] = Code, ["state"] = State };
}

/// <summary>Phones that ask to be connected right now. How it works stands in hub/nearby.py.</summary>
sealed partial class Pairings(Func<string> fingerprint, Func<string> key, Action<string, Asking> tell)
{
    [GeneratedRegex(@"\A[A-Za-z0-9-]{8,64}\z")] private static partial Regex DeviceForm();
    [GeneratedRegex(@"\A[0-9a-f]{64}\z")] private static partial Regex Hex64();
    [GeneratedRegex(@"\A[0-9a-f]{32}\z")] private static partial Regex Hex32();

    readonly Lock gate = new();
    readonly Dictionary<string, Asking> items = [];
    readonly Dictionary<string, DateTime> quiet = [];
    readonly Dictionary<string, List<DateTime>> starts = [];

    void Prune()
    {
        var now = DateTime.UtcNow;
        foreach (var k in items.Where(p => now - p.Value.Polled > TimeSpan.FromSeconds(15)).Select(p => p.Key).ToList()) items.Remove(k);
        foreach (var k in quiet.Where(q => q.Value < now).Select(q => q.Key).ToList()) quiet.Remove(k);
        foreach (var k in starts.Where(s => s.Value[^1] < now.AddMinutes(-1)).Select(s => s.Key).ToList()) starts.Remove(k);
    }
    static byte[] Sha(string s) => SHA256.HashData(Encoding.UTF8.GetBytes(s));

    public JsonObject? Request(string? device, string? name, string? commit, string ip)
    {
        if (device == null || commit == null || !DeviceForm().IsMatch(device) || !Hex64().IsMatch(commit)) return null;
        lock (gate)
        {
            Prune();
            List<DateTime> recent = [.. (starts.GetValueOrDefault(ip) ?? []).Where(t => t > DateTime.UtcNow.AddMinutes(-1))];
            if (recent.Count >= 20) return null;
            starts[ip] = [.. recent, DateTime.UtcNow];
            foreach (var k in items.Where(p => p.Value.Device == device).Select(p => p.Key).ToList()) items.Remove(k);
            if (items.Count >= 8) return null;
            var a = new Asking { Id = Files.Random(8), Secret = Files.Random(16), Device = device, Name = Net.CleanName(name), Commit = commit, Nonce = Files.Random(16) };
            items[a.Id] = a;
            return new() { ["id"] = a.Id, ["secret"] = a.Secret, ["nonce"] = a.Nonce };
        }
    }
    Asking? Get(string? id, string? secret) => id != null && secret != null && items.TryGetValue(id, out var p) && Net.Same(p.Secret, secret) ? p : null;

    public bool Reveal(string? id, string? secret, string? nonce)
    {
        Asking p; bool say;
        lock (gate)
        {
            Prune();
            if (Get(id, secret) is not { Code: null } a || nonce == null || !Hex32().IsMatch(nonce)) return false;
            p = a;
            var fp = fingerprint();
            if (!Net.Same(Convert.ToHexStringLower(Sha($"tb-commit|{nonce}|{fp}|{p.Device}")), p.Commit)) { items.Remove(p.Id); return false; }
            var d = Sha($"tb-number|{fp}|{nonce}|{p.Nonce}|{p.Device}");
            p.Code = (System.Buffers.Binary.BinaryPrimitives.ReadUInt64BigEndian(d) % 10000).ToString("0000", CultureInfo.InvariantCulture);
            p.Polled = DateTime.UtcNow;
            say = quiet.TryAdd(p.Device, DateTime.UtcNow.AddMinutes(2));        // opening the app again does not notify each time
        }
        if (say) tell("available", p);
        return true;
    }
    public JsonObject Poll(string? id, string? secret, bool want)
    {
        string? news = null;
        Asking p; JsonObject reply;
        lock (gate)
        {
            Prune();
            if (Get(id, secret) is not { Code: not null } a) return new() { ["state"] = "gone" };
            p = a;
            p.Polled = DateTime.UtcNow;
            if (want && !p.Want) { p.Want = true; if (p.Ok != true) news = "waiting"; }
            if (p.Ok == false) return new() { ["state"] = "declined" };
            if (p is { Ok: true, Want: true })
            {
                reply = new() { ["state"] = "connected", ["key"] = key() };
                if (!p.Done) { p.Done = true; news = "connected"; }
            }
            else reply = new() { ["state"] = p.State };
        }
        if (news != null) tell(news, p);
        return reply;
    }
    public JsonObject? Answer(string? id, bool accept)
    {
        lock (gate)
        {
            Prune();
            if (id == null || !items.TryGetValue(id, out var p) || p.Code == null || p.Done) return null;
            p.Ok = accept;
            if (!accept) quiet[p.Device] = DateTime.UtcNow.AddMinutes(10);
            return p.View;
        }
    }
    public JsonArray Phones() { lock (gate) { Prune(); return [.. items.Values.Where(p => p.Code != null && p.Ok != false).Select(p => p.View)]; } }
}

/// <summary>Answers phones that look for this computer, and announces it now and then. Nothing secret is sent here.</summary>
sealed class Discovery(int port, Func<JsonObject> card) : IDisposable
{
    readonly CancellationTokenSource stop = new();
    readonly SemaphoreSlim soon = new(0, 1);
    UdpClient? udp;

    public void Start()
    {
        udp = new UdpClient(new IPEndPoint(IPAddress.Any, port)) { EnableBroadcast = true };
        _ = Listen(); _ = Announce();
    }
    byte[] Message() { var c = card(); c["tb"] = 1; c["t"] = "hub"; return Encoding.UTF8.GetBytes(c.ToJsonString(Files.Tight)); }
    public void Now() { try { soon.Release(); } catch (SemaphoreFullException) { } }

    async Task Listen()
    {
        while (!stop.IsCancellationRequested)
        {
            try
            {
                var m = await udp!.ReceiveAsync(stop.Token);
                if (m.Buffer.Length <= 2048 && JsonNode.Parse(m.Buffer) is JsonObject o && o["tb"].Whole() == 1 && o["t"].Str() == "who") await udp.SendAsync(Message(), m.RemoteEndPoint, stop.Token);
            }
            catch (System.Text.Json.JsonException) { }
            catch (OperationCanceledException) { return; }
            catch (ObjectDisposedException) { return; }
            catch (SocketException) { try { await Task.Delay(200, stop.Token); } catch (OperationCanceledException) { return; } }
        }
    }
    async Task Announce()
    {
        while (!stop.IsCancellationRequested)
        {
            var m = Message();
            foreach (var ip in Net.Ips())
                foreach (var to in new[] { "255.255.255.255", ip[..ip.LastIndexOf('.')] + ".255" })
                    try { using var s = new UdpClient(new IPEndPoint(IPAddress.Parse(ip), 0)) { EnableBroadcast = true }; s.Send(m, m.Length, to, port); } catch (SocketException) { }
            try { await soon.WaitAsync(5000, stop.Token); } catch (OperationCanceledException) { return; }
        }
    }
    public void Dispose() { stop.Cancel(); udp?.Dispose(); }
}
