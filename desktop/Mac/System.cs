using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace TaskString.Mac;

/// <summary>What macOS does for the app, through its own small programs.</summary>
static partial class Mac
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

    // ---------------------------------------------------------------- new versions
    [LibraryImport("/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics")]
    private static partial double CGEventSourceSecondsSinceLastEventType(int state, uint type);
    /// <summary>How long nobody touched the mouse or the keyboard, in seconds.</summary>
    public static double Unused => OperatingSystem.IsMacOS() ? CGEventSourceSecondsSinceLastEventType(0, uint.MaxValue) : 0;

    // $1 this app's process, $2 the app, $3 the folder beside it with the new one, $4 "quiet" or "show".
    // The old app goes back if the new one cannot take its place, and nothing happens if this app does not end.
    const string Swap = """
        n=0; while kill -0 "$1" 2>/dev/null; do n=$((n+1)); [ $n -gt 300 ] && { rm -rf "$3"; exit 1; }; sleep 0.2; done
        if mv "$2" "$3/old"; then mv "$3/new/Task String.app" "$2" || mv "$3/old" "$2"; fi
        [ -e "$2" ] && rm -rf "$3"
        if [ "$4" = show ]; then open "$2"; else open -g "$2" --args --quiet; fi
        """;
    /// <summary>Unpacks the new app beside this one and leaves a small script behind that changes them over once this app has ended.</summary>
    public static void Replace(string zip, string version, bool show)
    {
        var app = Bundle ?? throw new IOException("This copy cannot replace itself.");
        var beside = Path.Combine(Path.GetDirectoryName(app)!, ".Task String update");
        try
        {
            if (Directory.Exists(beside)) Directory.Delete(beside, true);
            Directory.CreateDirectory(beside);
        }
        catch (UnauthorizedAccessException) { throw new IOException("Task String may not change the folder it is in. Put it into your own Applications folder, or update it by hand."); }
        try
        {
            using (var p = Run("/usr/bin/ditto", "-x", "-k", zip, Path.Combine(beside, "new")) ?? throw new IOException("The new version could not be unpacked."))
                if (!p.WaitForExit(120000) || p.ExitCode != 0) throw new IOException("The new version could not be unpacked. Is the disk full?");
            var fresh = Path.Combine(beside, "new", "Task String.app", "Contents");
            if (!File.Exists(Path.Combine(fresh, "MacOS", "TaskString")) || !File.ReadAllText(Path.Combine(fresh, "Info.plist")).Contains($"<string>{version.Split('-')[0]}</string>", StringComparison.Ordinal))
                throw new IOException("The download is not the version it should be. Nothing was changed.");
            // "set -m" gives the script a group of its own, so that it does not end with this app.
            (Run("/bin/sh", "-c", "set -m; /bin/sh -c \"$0\" swap \"$@\" >/dev/null 2>&1 </dev/null &", Swap, Environment.ProcessId.ToString(System.Globalization.CultureInfo.InvariantCulture), app, beside, show ? "show" : "quiet")
                ?? throw new IOException("The update could not start.")).Dispose();
        }
        catch { try { Directory.Delete(beside, true); } catch (IOException) { } throw; }
    }

    // ---------------------------------------------------------------- start with the Mac
    static string Agent => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Library", "LaunchAgents", "app.taskstring.mac.plist");
    public static string? Bundle => Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..")) is var b && b.EndsWith(".app", StringComparison.Ordinal) ? b : null;
    /// <summary>It lies in a folder of its own on this Mac, not on the disk image or where macOS opens a copy of it.</summary>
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
