using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.UI.Dispatching;
using Microsoft.UI.Xaml;
using TaskString.Core;

namespace TaskString;

public partial class App : Application
{
    public static Engine Engine { get; private set; } = null!;
    public static Look Look { get; private set; } = null!;
    public static MainWindow Window { get; private set; } = null!;
    public static string Hub { get; private set; } = "";
    static string data = "";
    /// <summary>For tests: the window stays beside the screen and takes no focus.</summary>
    public static readonly bool Unseen = Environment.GetEnvironmentVariable("TASKSTRING_UNSEEN") == "1";
    static EventWaitHandle show = null!;

    [STAThread]
    static void Main(string[] args)
    {
        data = Environment.GetEnvironmentVariable("TASKBRIDGE_DATA") is { Length: > 0 } d ? d
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "TaskBridge");
        var i = Array.IndexOf(args, "--hub");
        Hub = i >= 0 && i + 1 < args.Length && Uri.TryCreate(args[i + 1], UriKind.Absolute, out var u) && u.IsLoopback ? u.GetLeftPart(UriPartial.Authority) : $"http://localhost:{Port()}";

        // One window for each hub: started again, the app that is open comes to the front.
        show = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\TaskString." + new Uri(Hub).Port, out var first);
        if (!first) { AllowSetForegroundWindow(-1); show.Set(); return; }

        WinRT.ComWrappersSupport.InitializeComWrappers();
        Start(start =>
        {
            SynchronizationContext.SetSynchronizationContext(new DispatcherQueueSynchronizationContext(DispatcherQueue.GetForCurrentThread()));
            new App();
        });
    }
    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int process);

    static int Port()
    {
        try
        {
            using var c = JsonDocument.Parse(File.ReadAllText(Path.Combine(data, "config.json")));
            return c.RootElement.GetProperty("httpPort").GetInt32();
        }
        catch (Exception e) when (e is IOException or JsonException or KeyNotFoundException or InvalidOperationException or UnauthorizedAccessException) { return 8765; }
    }

    public App()
    {
        InitializeComponent();
        UnhandledException += (_, e) =>
        {
            try { File.AppendAllText(Path.Combine(data, "desktop-error.log"), $"{DateTime.Now:u} {e.Exception}\n\n"); } catch (IOException) { }
        };
    }

    protected override void OnLaunched(LaunchActivatedEventArgs args)
    {
        Engine = new Engine(Hub, data);
        Look = new Look(Path.Combine(data, "desktop-look.json"));
        Look.Dress(this);
        Window = new MainWindow();
        Look.Changed();       // the window wears the saved theme, which needs it to be there
        if (Unseen) Window.AppWindow.Show(false); else Window.Activate();
        var ui = DispatcherQueue.GetForCurrentThread();
        new Thread(() => { while (show.WaitOne()) ui.TryEnqueue(Window.ComeForward); }) { IsBackground = true }.Start();
        _ = Begin();
    }

    static async Task Begin()
    {
        if (!await Engine.Answers()) StartHub();
        Engine.Start();
    }

    /// <summary>The sync part (hub/server.py) runs beside this app and goes on when the window is closed.</summary>
    public static bool StartHub()
    {
        var at = Path.GetDirectoryName(AppContext.BaseDirectory.TrimEnd('\\'));
        var exe = at == null ? "" : Path.Combine(at, "TaskBridge.exe");
        if (!File.Exists(exe)) return false;
        try { Process.Start(new ProcessStartInfo(exe, "--detach --no-open") { WorkingDirectory = at })?.Dispose(); return true; }
        catch (System.ComponentModel.Win32Exception) { return false; }
    }
}
