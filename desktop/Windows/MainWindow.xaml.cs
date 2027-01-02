using System.Runtime.InteropServices;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Input;
using TaskString.Core;
using TaskString.Pages;
using Windows.ApplicationModel.DataTransfer;
using Windows.Graphics;
using Windows.System;

namespace TaskString;

public sealed partial class MainWindow : Window
{
    readonly Engine engine = App.Engine;
    readonly TasksPage list = new();
    readonly DispatcherTimer toastOff = new(), minute = new() { Interval = TimeSpan.FromSeconds(30) };
    CalendarPage? calendar;
    DevicesPage? devices;
    SettingsPage? settings;
    string view = "", today = Words.Ymd(DateTime.Today), newsSeen = "", wall = "";
    bool askedToStart;

    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr w);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr w);
    [DllImport("user32.dll")] static extern void keybd_event(byte key, byte scan, uint flags, nuint extra);

    public MainWindow()
    {
        InitializeComponent();
        ExtendsContentIntoTitleBar = true;
        SetTitleBar(Bar);
        AppWindow.SetIcon(Path.Combine(AppContext.BaseDirectory, "Assets", "TaskString.ico"));
        AppWindow.TitleBar.PreferredHeightOption = TitleBarHeightOption.Tall;
        PutInPlace();
        AppWindow.Closing += (_, _) => KeepPlace();
        Closed += (_, _) => engine.Dispose();

        engine.Changed += Fill;
        engine.NewsCame += Tell;
        toastOff.Tick += (_, _) => { toastOff.Stop(); Toast.IsOpen = false; };
        minute.Tick += (_, _) => { Turn(); Look(false); };
        minute.Start();
        Activated += (_, e) => { if (e.WindowActivationState != WindowActivationState.Deactivated) { Turn(); Look(true); } };
        Nav.SelectedItem = Nav.MenuItems[0];
        Tell();
        Entry.Loaded += (_, _) => Entry.Focus(FocusState.Programmatic);
    }

    // ---------------------------------------------------------------- the window
    void PutInPlace()
    {
        var scale = GetDpiForWindow(WinRT.Interop.WindowNative.GetWindowHandle(this)) / 96.0;
        if (AppWindow.Presenter is OverlappedPresenter p) { p.PreferredMinimumWidth = (int)(480 * scale); p.PreferredMinimumHeight = (int)(480 * scale); }
        if (App.Unseen) { AppWindow.MoveAndResize(new RectInt32(-6000, 100, (int)(1120 * scale), (int)(780 * scale))); return; }
        var at = App.Look.Place.Split(',').Select(s => int.TryParse(s, out var n) ? n : 0).ToArray();
        if (at.Length == 4 && at[2] > 300 && at[3] > 300)
        {
            var box = new RectInt32(at[0], at[1], at[2], at[3]);
            var area = DisplayArea.GetFromRect(box, DisplayAreaFallback.Nearest).WorkArea;
            box.Width = Math.Min(box.Width, area.Width); box.Height = Math.Min(box.Height, area.Height);
            box.X = Math.Clamp(box.X, area.X, area.X + area.Width - box.Width); box.Y = Math.Clamp(box.Y, area.Y, area.Y + area.Height - box.Height);
            AppWindow.MoveAndResize(box);
            return;
        }
        var work = DisplayArea.GetFromWindowId(AppWindow.Id, DisplayAreaFallback.Primary).WorkArea;
        int w = Math.Min((int)(1120 * scale), work.Width * 9 / 10), h = Math.Min((int)(780 * scale), work.Height * 9 / 10);
        AppWindow.MoveAndResize(new RectInt32(work.X + (work.Width - w) / 2, work.Y + (work.Height - h) / 2, w, h));
    }
    void KeepPlace()
    {
        if (AppWindow.Presenter is OverlappedPresenter { State: OverlappedPresenterState.Restored })
            App.Look.Place = $"{AppWindow.Position.X},{AppWindow.Position.Y},{AppWindow.Size.Width},{AppWindow.Size.Height}";
    }
    public void ComeForward()
    {
        if (AppWindow.Presenter is OverlappedPresenter { State: OverlappedPresenterState.Minimized } p) p.Restore();
        Activate();
        SetForegroundWindow(WinRT.Interop.WindowNative.GetWindowHandle(this));
    }
    /// <summary>A new day, or a minute later: "in progress since" and the groups move on.</summary>
    void Turn()
    {
        var now = Words.Ymd(DateTime.Today);
        if (now != today) { today = now; calendar?.NewDay(); }
        Fill();
        ShowStatus();
    }

    // ---------------------------------------------------------------- pages
    void OnPane(TitleBar sender, object e) => Nav.IsPaneOpen = !Nav.IsPaneOpen;
    void OnNav(NavigationView sender, NavigationViewSelectionChangedEventArgs e)
    {
        if (e.SelectedItem == null) return;
        Go(e.IsSettingsSelected ? "settings" : (string)((NavigationViewItem)e.SelectedItem).Tag);
    }
    void OnPageKey(KeyboardAccelerator sender, KeyboardAcceleratorInvokedEventArgs e) { Nav.SelectedItem = e.Element; e.Handled = true; }
    public void Open(string tag) => Nav.SelectedItem = Nav.MenuItems.Concat(Nav.FooterMenuItems).OfType<NavigationViewItem>().First(i => (string)i.Tag == tag);

    void Go(string tag)
    {
        view = tag; slot = null;
        if (tag != "find" && Find.Text != "") Find.Text = "";
        Page.Content = tag switch
        {
            "calendar" => calendar ??= new CalendarPage(),
            "devices" => devices ??= new DevicesPage(),
            "settings" => settings ??= new SettingsPage(),
            _ => list,
        };
        Writer.Visibility = tag is "devices" or "settings" ? Visibility.Collapsed : Visibility.Visible;
        if (tag == "settings") _ = settings!.Load();
        if (tag == "devices") _ = devices!.Load();
        Fill();
        Hint();
    }

    void Fill()
    {
        var active = engine.Active;
        var c = Lists.Count(active);
        TodayCount.Value = c.Today + c.Overdue;
        TodayCount.Visibility = c.Today + c.Overdue > 0 ? Visibility.Visible : Visibility.Collapsed;
        if (view == "calendar") calendar!.Fill(active);
        else if (view == "find") list.Found(active, Find.Text);
        else if (view is "today" or "all" or "done") list.Fill(active, view);
    }

    void OnFind(KeyboardAccelerator sender, KeyboardAcceleratorInvokedEventArgs e) { Find.Focus(FocusState.Keyboard); e.Handled = true; }
    void OnFindText(AutoSuggestBox sender, AutoSuggestBoxTextChangedEventArgs e)
    {
        if (e.Reason != AutoSuggestionBoxTextChangeReason.UserInput) return;
        if (Find.Text.Trim() != "") { if (view != "find") { Nav.SelectedItem = null; Go("find"); } else Fill(); }
        else if (view == "find") Open("today");
    }

    // ---------------------------------------------------------------- writing a task
    string? Day => view == "calendar" ? calendar?.Picked : null;
    string? slot;       // a free time that was picked for the next task
    Parsed Read() => Edits.At(Edits.On(Words.Parse(Entry.Text.Trim(), DateTime.Now), Day, Entry.Text.Trim()), slot);
    public void PutAt(string time) { slot = time; Hint(); Entry.Focus(FocusState.Programmatic); }

    void OnNew(KeyboardAccelerator sender, KeyboardAcceleratorInvokedEventArgs e)
    {
        if (Writer.Visibility == Visibility.Collapsed) Open("today");
        Entry.Focus(FocusState.Keyboard);
        e.Handled = true;
    }
    void OnEntry(object sender, TextChangedEventArgs e) => Hint();
    void OnEntryKey(object sender, KeyRoutedEventArgs e) { if (e.Key == VirtualKey.Enter) { Add(); e.Handled = true; } }
    void OnAdd(object sender, RoutedEventArgs e) => Add();

    /// <summary>Says what the words will become, before the task is added.</summary>
    public void Hint()
    {
        Entry.PlaceholderText = slot != null ? $"Add a task for {Words.TimeText(slot)}" : Day is { } d && d != today ? $"Add a task for {Words.LongDay(d)}" : "Add a task, for example: Call the bank tomorrow at 11";
        Hints.Children.Clear();
        if (Entry.Text.Trim() != "")
        {
            var p = Read();
            void Put(string glyph, string text)
            {
                var s = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 4 };
                s.Children.Add(new FontIcon { Glyph = glyph, FontSize = 12 });
                s.Children.Add(new TextBlock { Text = text, Style = (Style)Application.Current.Resources["CaptionTextBlockStyle"] });
                Hints.Children.Add(s);
            }
            if (p.Due != null) Put("\uE787", Words.When(p.Due, p.Time));
            if (p.Mins is { } long_) Put("\uE916", Free.SpanText(long_));
            if (p.Repeat != null) Put("\uE8EE", Words.RepeatText(p.Repeat, p.Due));
            if (p.Priority == "high") Put("\uE7C1", "High priority");
            if (p.Status == "doing") Put("\uE768", "Starts now");
        }
        Hints.Visibility = Hints.Children.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
    }
    void Add()
    {
        Entry.Focus(FocusState.Programmatic);
        if (Entry.Text.Trim() == "") return;
        var t = engine.Add(Read());
        slot = null;
        Entry.Text = ""; Hint();
        if (view is "done" or "find") Open("today");
        Added(t);
    }
    public void Added(TaskItem t)
    {
        var when = string.Join(" · ", new[] { Words.When(t.Due, t.Time), Words.RepeatText(t.Repeat, t.Due) }.Where(x => x != ""));
        Say($"Added “{t.Title}”" + (when == "" ? "" : " · " + when), () => engine.Remove(t.Id));
    }
    void OnSpeak(object sender, RoutedEventArgs e)
    {
        // Windows' own voice typing writes into the box that has the focus: Windows key + H.
        Entry.Focus(FocusState.Programmatic);
        keybd_event(0x5B, 0, 0, 0); keybd_event(0x48, 0, 0, 0); keybd_event(0x48, 0, 2, 0); keybd_event(0x5B, 0, 2, 0);
    }

    // ---------------------------------------------------------------- changing one
    bool editing;
    public async void Edit(string id)
    {
        if (editing || engine.Find(id) is not { } t) return;
        editing = true;
        try
        {
            var d = new EditDialog(t) { XamlRoot = Root.XamlRoot, RequestedTheme = Root.ActualTheme };
            await d.ShowAsync();
            if (d.Deleted) Remove(id);
        }
        finally { editing = false; }
    }
    public void Remove(string id)
    {
        if (engine.Find(id) is not { } t) return;
        engine.Remove(id);
        Say($"Deleted “{t.Title}”" + (t.Repeat != null && !t.Done ? ". It will not come back" : ""), () => engine.Bring(id));
    }

    /// <summary>A line at the bottom that goes away by itself.</summary>
    public void Say(string text, Action? undo = null)
    {
        toastOff.Stop();
        Toast.Message = text.Length > 160 ? text[..159] + "…" : text;
        Toast.Severity = InfoBarSeverity.Informational;
        Toast.ActionButton = null;
        if (undo != null)
        {
            var b = new Button { Content = "Undo" };
            b.Click += (_, _) => { Toast.IsOpen = false; undo(); };
            Toast.ActionButton = b;
        }
        Toast.IsOpen = true;
        toastOff.Interval = TimeSpan.FromSeconds(undo != null ? 8 : 5);
        toastOff.Start();
    }

    // ---------------------------------------------------------------- new versions
    UpdateState? ready;
    string later = "";
    bool looking;
    /// <summary>Opening the window looks for a new version (at most every 10 minutes); while it stays open it only asks what was found.</summary>
    async void Look(bool opened)
    {
        if (looking) return;
        looking = true;
        var u = await engine.Updates(opened ? new() { ["do"] = "look" } : []);
        for (var i = 0; i < 40 && u is { State: "checking" }; i++) { await Task.Delay(700); u = await engine.Updates([]); }
        looking = false;
        ready = u is { State: "available" } && u.Version != later ? u : null;
        Tell();
    }
    async void Update() { await engine.Updates(new() { ["do"] = "install" }); ready = null; Tell(); Open("settings"); }

    // ---------------------------------------------------------------- what comes from elsewhere
    void OnSyncKey(KeyboardAccelerator sender, KeyboardAcceleratorInvokedEventArgs e) { _ = engine.Sync(); e.Handled = true; }
    void OnStatus(object sender, RoutedEventArgs e) => Open("devices");

    void ShowStatus()
    {
        var on = engine.Near.Devices.Count(d => d.Online);
        var (text, dot) = engine.State switch
        {
            Link.Ok => (on == 1 ? engine.Near.Devices.First(d => d.Online).Name + " connected" : on > 1 ? $"{on} devices connected" : "Saved", "DotGood"),
            Link.Offline => ("Not syncing", "DotBad"),
            _ => ("Starting", "DotWait"),
        };
        StatusText.Text = text;
        Dot.Style = (Style)Application.Current.Resources[dot];
        ToolTipService.SetToolTip(Status, engine.State == Link.Ok ? "Your tasks are saved and up to date. Open Devices" : engine.Problem + ". Your changes are kept on this PC.");
    }

    void Tell()
    {
        ShowStatus();
        if (view == "devices") devices!.Fill();
        if (engine.Board.Look is { } l && App.Look.Accent == "wall" && wall != (wall = string.Join("", l.Colors))) App.Look.Changed();

        var shut = engine.Near.Firewall is "missing" or "blocked";
        var seen = $"{engine.State}{shut}{ready?.Version}{string.Join(",", engine.Near.Phones.Select(p => p.Id + p.State))}|{string.Join(",", engine.Board.Texts.Select(t => t.Id))}";
        if (seen == newsSeen) return;
        newsSeen = seen;
        News.Children.Clear();
        if (engine.State == Link.Offline)
            Put(InfoBarSeverity.Warning, "Not syncing", engine.Problem + ". You can go on working; your changes are kept on this PC.", ("Start it", () =>
            {
                askedToStart = true;
                if (App.StartHub()) _ = engine.Sync(); else Say("Task String's sync part was not found. Install Task String again.");
            }));
        else if (askedToStart && engine.State == Link.Ok) { askedToStart = false; Say("Syncing again"); }
        if (ready is { } r)
            Put(InfoBarSeverity.Informational, $"Task String {r.Version} is ready", string.IsNullOrEmpty(r.Notes) ? "A new version" : r.Notes, ("Update now", Update), ("Later", () => { later = r.Version ?? ""; ready = null; Tell(); }));
        foreach (var p in engine.Near.Phones)
        {
            if (p.State is "available" or "waiting")
                Put(InfoBarSeverity.Informational, p.State == "waiting" ? p.Name + " wants to connect" : p.Name + " is on your Wi-Fi", $"The phone shows the number {p.Code}. Connect only if it is the same.",
                    ("Connect", () => _ = engine.Answer(p.Id, true)), ("Not now", () => _ = engine.Answer(p.Id, false)));
            else if (p.State == "approved") Put(InfoBarSeverity.Informational, "Now tap Connect on " + p.Name, $"It shows the number {p.Code}.");
            else if (p.State == "connected") Put(InfoBarSeverity.Success, p.Name + " is connected", "Your tasks now stay in step on both.");
        }
        if (shut)
            Put(InfoBarSeverity.Warning, "Windows keeps your phone out", "Windows Firewall needs your permission once. Only devices on your own network get in.", ("Let my phone in", async () =>
                Say(await engine.LetPhonesIn() ? "Done. Your phone can reach this PC now." : "Windows did not add the permission. Try again and choose Yes.")));
        foreach (var t in engine.Board.Texts.TakeLast(5).Reverse())
        {
            List<(string, Action)> acts = [];
            if (Edits.Links(t.Text) is [var link, ..]) acts.Add(("Open link", () => _ = Launcher.LaunchUriAsync(link)));
            acts.Add(("Copy", () => { var d = new DataPackage(); d.SetText(t.Text); Clipboard.SetContent(d); Say("Copied"); }));
            acts.Add(("Make a task", () => { var (p, notes) = Edits.FromText(t.Text); Added(engine.Add(p, notes)); _ = engine.Got(t); }));
            acts.Add(("Remove", () => _ = engine.Got(t)));
            Put(InfoBarSeverity.Informational, $"From {t.Name}, {Words.Since(t.At)}", t.Text, [.. acts]);
        }
        News.Visibility = News.Children.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
    }
    void Put(InfoBarSeverity kind, string title, string text, params (string, Action)[] acts)
    {
        var bar = new InfoBar { IsOpen = true, IsClosable = false, Severity = kind, Title = title, Message = text };
        if (acts.Length > 0)
        {
            var row = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8, Margin = new Thickness(0, 0, 0, 12) };
            foreach (var (label, go) in acts)
            {
                var b = new Button { Content = label };
                if (row.Children.Count == 0) b.Style = (Style)Application.Current.Resources["AccentButtonStyle"];
                b.Click += (_, _) => go();
                row.Children.Add(b);
            }
            bar.Content = row;
        }
        News.Children.Add(bar);
    }
}
