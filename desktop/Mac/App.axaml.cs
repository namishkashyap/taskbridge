using System.Runtime.InteropServices;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Markup.Xaml;
using Avalonia.Platform;
using Avalonia.Threading;
using TaskString.Core;
using TaskString.Hub;

namespace TaskString.Mac;

sealed partial class App : Application
{
    public static Engine Engine { get; private set; } = null!;
    public static Look Look { get; private set; } = null!;
    public static MainWindow Window { get; private set; } = null!;
    public static string Url { get; private set; } = "";
    /// <summary>For tests: the window stays beside the screen and takes no focus.</summary>
    public static readonly bool Unseen = Environment.GetEnvironmentVariable("TASKSTRING_UNSEEN") == "1";
    /// <summary>Why the sync part could not start; empty when it runs.</summary>
    public static string Trouble { get; private set; } = "";
    static HubServer? hub;
    static Updates? updates;
    static string[] said = [];

    public static int Run(string[] args)
    {
        said = args;
        AppDomain.CurrentDomain.UnhandledException += (_, e) => Note(e.ExceptionObject);
        return AppBuilder.Configure<App>().UsePlatformDetect().WithInterFont().With(new MacOSPlatformOptions { DisableDefaultApplicationMenuItems = false })
            .StartWithClassicDesktopLifetime([], ShutdownMode.OnExplicitShutdown);
    }
    static void Note(object what) { try { File.AppendAllText(Path.Combine(Program.Data, "desktop-error.log"), $"{DateTime.Now:u} {what}\n\n"); } catch (IOException) { } }

    public override void Initialize() => AvaloniaXamlLoader.Load(this);

    public override void OnFrameworkInitializationCompleted()
    {
        var life = (IClassicDesktopStyleApplicationLifetime)ApplicationLifetime!;
        Dispatcher.UIThread.UnhandledException += (_, e) => { Note(e.Exception); e.Handled = true; };
        var port = (int)HubServer.LoadConfig(Program.Data)["httpPort"]!;
        Url = "http://localhost:" + port;
        Engine = new Engine(Url, Program.Data);
        Look = new Look(Path.Combine(Program.Data, "desktop-look.json"));
        Look.Wear();
        ActualThemeVariantChanged += (_, _) => Look.Wear();
        Window = new MainWindow();
        if (!said.Contains("--quiet") && (!said.Contains("--signin") || MayOpen())) Show();
        // A click on the Dock brings a closed window back.
        if (this.TryGetFeature<IActivatableLifetime>() is { } dock) dock.Activated += (_, e) => { if (e.Kind == ActivationKind.Reopen) Show(); };
        life.ShutdownRequested += (_, _) => Window.Leaving = true;
        life.Exit += (_, _) =>
        {
            updates?.Dispose(); Engine.Dispose(); if (hub != null) Task.Run(async () => await hub.DisposeAsync()).Wait(4000);
            // Left to itself, Avalonia answers "cancelled" when the Mac asks the app to end, and the Mac then stops its log-out.
            Environment.Exit(0);
        };
        if (!Unseen) MenuBar(life);
        updates = new(Mac.CanStartAtLogin ? Program.Find("release.json") : "", Program.Data, Program.Version, RuntimeInformation.ProcessArchitecture == Architecture.Arm64 ? "mac-arm64" : "mac-x64")
        {
            Quiet = () => Mac.Unused >= Updates.Idle && Dispatcher.UIThread.Invoke(() => !Window.IsVisible),
            Install = (zip, v, show) => { Mac.Replace(zip, v, show); Dispatcher.UIThread.Post(() => life.TryShutdown()); },
        };
        updates.Start();
        _ = Begin();
        base.OnFrameworkInitializationCompleted();
    }

    static async Task Begin()
    {
        // Another Task String that answers here already (the older one with Python) keeps the tasks; otherwise this app does.
        if (!await Engine.Answers()) await StartHub();
        Engine.Start();
    }
    public static async Task StartHub()
    {
        if (hub != null) { await hub.DisposeAsync(); hub = null; }
        var h = Program.NewHub();
        h.Notify = (title, text) => { if (!Unseen) Mac.Notify(title, text); };
        h.Updates = updates;
        h.Open = () => Dispatcher.UIThread.Post(Show);
        try { await Task.Run(h.Start); hub = h; Trouble = ""; }
        catch (Exception e) { Note(e); Trouble = e is IOException ? "Another program uses the address that Task String needs" : e.Message; await h.DisposeAsync(); }
    }

    public static void Show()
    {
        Look["opened"] = Words.Ymd(DateTime.Today);
        Window.ComeForward();
    }
    /// <summary>After signing in or waking up: as the settings say.</summary>
    public static bool MayOpen() => (HubServer.LoadConfig(Program.Data)["openOnSignIn"]?.ToString() ?? "daily") switch { "always" => true, "never" => false, _ => Look["opened"] != Words.Ymd(DateTime.Today) };

    void MenuBar(IClassicDesktopStyleApplicationLifetime life)
    {
        NativeMenuItem Item(string text, Action go) { var i = new NativeMenuItem(text); i.Click += (_, _) => go(); return i; }
        var menu = new NativeMenu { Items = { Item("Open Task String", Show), Item("Add a task", () => { Show(); Window.New(); }), new NativeMenuItemSeparator(), Item("Quit Task String", () => life.TryShutdown()) } };
        var tray = new TrayIcon { Icon = new WindowIcon(AssetLoader.Open(new Uri("avares://TaskString/Assets/menubar.png"))), ToolTipText = "Task String", Menu = menu };
        MacOSProperties.SetIsTemplateIcon(tray, true);
        TrayIcon.SetIcons(this, [tray]);
        NativeMenu.SetMenu(this, new NativeMenu { Items = { Item("Settings…", () => { Show(); Window.Open("settings"); }) } });
    }
    public static void Visit(Uri u) => _ = Window.Launcher.LaunchUriAsync(u);
}
