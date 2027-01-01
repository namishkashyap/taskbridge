using System.Reflection;
using TaskString.Hub;

namespace TaskString.Mac;

static class Program
{
    /// <summary>1.9.0, or 1.9.1-beta.4.</summary>
    public static readonly string Version = typeof(Program).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()!.InformationalVersion.Split('+')[0];
    public static readonly string Data = Environment.GetEnvironmentVariable("TASKBRIDGE_DATA") is { Length: > 0 } d ? d
        : OperatingSystem.IsMacOS() ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Library", "Application Support", "TaskBridge")
        : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TaskBridge-desktop");

    /// <summary>The page for phones: in the app's Resources, or the project's own web folder when it runs from there.</summary>
    public static string Find(string name)
    {
        var at = AppContext.BaseDirectory;
        foreach (var p in new[] { Path.Combine(at, "..", "Resources", name), Path.Combine(at, name) }) if (Path.Exists(p)) return Path.GetFullPath(p);
        for (var up = at; up != null; up = Path.GetDirectoryName(up)) if (Path.Exists(Path.Combine(up, name)) && Directory.Exists(Path.Combine(up, "hub"))) return Path.Combine(up, name);
        return Path.Combine(at, name);
    }
    public static HubServer NewHub()
    {
        var apk = new[] { Find("TaskBridge.apk"), Find(Path.Combine("android", "build", "TaskBridge.apk")) }.FirstOrDefault(File.Exists);
        return new HubServer(Data, Find("web"), apk, Version);
    }

    [STAThread]
    static int Main(string[] args)
    {
        if (args is ["--restore", var file])
        {
            try { Console.WriteLine($"Restored {HubServer.Restore(file, Data)} tasks. Open Task String again; your devices add anything newer."); return 0; }
            catch (Exception e) when (e is InvalidDataException or IOException) { Console.Error.WriteLine(e.Message); return 1; }
        }
        if (args.Contains("--hub-only")) return HubOnly().GetAwaiter().GetResult();
        return App.Run(args);
    }
    /// <summary>Only the sync part, without a window: for the tests, or a Mac that just keeps the tasks.</summary>
    static async Task<int> HubOnly()
    {
        await using var hub = NewHub();
        try { await hub.Start(); }
        catch (IOException e) { Console.Error.WriteLine(e.Message); return 1; }
        try { await Task.Delay(Timeout.Infinite, hub.Stopped); } catch (OperationCanceledException) { }
        return 0;
    }
}
