using System.ComponentModel;
using System.Diagnostics;

namespace TaskString.Mac;

/// <summary>What macOS does for the app, through its own small programs.</summary>
static class Mac
{
    static Process? Run(string program, params string[] args)
    {
        if (!OperatingSystem.IsMacOS()) return null;
        try { return Process.Start(new ProcessStartInfo(program, args) { UseShellExecute = false }); } catch (Win32Exception) { return null; }
    }
    /// <summary>The words go in as arguments, never as part of the script.</summary>
    public static void Notify(string title, string text) =>
        Run("/usr/bin/osascript", "-e", "on run argv", "-e", "display notification (item 2 of argv) with title (item 1 of argv)", "-e", "end run", "--", title, text)?.Dispose();
    public static Process? Say(string text) => Run("/usr/bin/say", "--", text);

    // ---------------------------------------------------------------- start with the Mac
    static string Agent => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Library", "LaunchAgents", "app.taskstring.mac.plist");
    static string? Bundle => Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..")) is var b && b.EndsWith(".app", StringComparison.Ordinal) ? b : null;
    public static bool CanStartAtLogin => OperatingSystem.IsMacOS() && Bundle != null && !Bundle.StartsWith("/Volumes/", StringComparison.Ordinal) && !Bundle.Contains("/AppTranslocation/", StringComparison.Ordinal);
    public static bool StartsAtLogin
    {
        get => File.Exists(Agent);
        set
        {
            if (!value) { File.Delete(Agent); return; }
            Directory.CreateDirectory(Path.GetDirectoryName(Agent)!);
            File.WriteAllText(Agent, $"""
                <?xml version="1.0" encoding="UTF-8"?>
                <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
                <plist version="1.0"><dict>
                  <key>Label</key><string>app.taskstring.mac</string>
                  <key>ProgramArguments</key><array><string>/usr/bin/open</string><string>-g</string><string>{System.Security.SecurityElement.Escape(Bundle)}</string><string>--args</string><string>--signin</string></array>
                  <key>RunAtLoad</key><true/>
                </dict></plist>

                """);
        }
    }
}
