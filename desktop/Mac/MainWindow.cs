using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Controls.Shapes;
using Avalonia.Input;
using Avalonia.Input.Platform;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Platform;
using Avalonia.Threading;
using TaskString.Core;

namespace TaskString.Mac;

sealed class MainWindow : Window
{
    readonly Engine engine = App.Engine;
    readonly TasksPage list = new();
    readonly ListBox nav = new() { Classes = { "nav" } };
    readonly TextBox find = new() { PlaceholderText = "Search tasks" }, entry = new() { MaxLength = 5000, MinHeight = 40, Padding = new(12, 9) };
    readonly StackPanel hints = Ui.Row(12), news = Ui.Column(4).At(32, 16, 32, 0), writer;
    readonly ContentControl page = new() { HorizontalContentAlignment = HorizontalAlignment.Stretch, VerticalContentAlignment = VerticalAlignment.Stretch };
    readonly Border side, toast = new() { Classes = { "card" }, VerticalAlignment = VerticalAlignment.Bottom, HorizontalAlignment = HorizontalAlignment.Center, Margin = new(32, 0, 32, 8), Padding = new(16, 8), IsVisible = false, BoxShadow = BoxShadows.Parse("0 4 16 0 #33000000") };
    readonly TextBlock toastText = Ui.Text("", "", TextWrapping.Wrap), statusText = Ui.Text("", "quiet"), count = Ui.Text("", "quiet");
    readonly Button toastUndo, status;
    readonly Ellipse dot = Ui.Dot();
    readonly DispatcherTimer toastOff = new(), minute = new() { Interval = TimeSpan.FromSeconds(30) };
    readonly List<Control> words = [];
    CalendarPage? calendar;
    DevicesPage? devices;
    SettingsPage? settings;
    Action? undo;
    string view = "", today = Words.Ymd(DateTime.Today), newsSeen = "", wall = "";
    DateTime ticked = DateTime.UtcNow;
    bool editing;
    /// <summary>The app is quitting; otherwise closing the window only puts it away.</summary>
    public bool Leaving;

    public MainWindow()
    {
        Title = "Task String"; MinWidth = 480; MinHeight = 480; Width = 1120; Height = 780;
        Icon = new WindowIcon(AssetLoader.Open(new Uri("avares://TaskString/Assets/TaskString.png")));
        if (App.Unseen) { WindowStartupLocation = WindowStartupLocation.Manual; Position = new(-6000, 100); ShowActivated = false; ShowInTaskbar = false; }
        else PutInPlace();

        void Nav(string tag, string icon, string name, Control? more = null)
        {
            var label = Ui.Text(name);
            words.Add(label);
            if (more != null) words.Add(more);
            var i = new ListBoxItem { Tag = tag, Content = more == null ? Ui.Columns("Auto,*", 12, new Icon(icon), label) : Ui.Columns("Auto,*,Auto", 12, new Icon(icon), label, more) }.Named(name);
            ToolTip.SetTip(i, name);
            nav.Items.Add(i);
        }
        Nav("today", "today", "Today", count); Nav("calendar", "calendar", "Calendar"); Nav("all", "all", "All tasks"); Nav("done", "done", "Done"); Nav("devices", "phone", "Devices"); Nav("settings", "settings", "Settings");
        nav.SelectionChanged += (_, _) => { if (nav.SelectedItem is ListBoxItem i) Go((string)i.Tag!); };
        find.Named("Search tasks").TextChanged += (_, _) => Search();
        find.InnerLeftContent = new Icon("search", 16).At(8, 0, 0, 0);
        status = Ui.Button(Ui.Row(8, dot, statusText), () => Open("devices"), "plain");
        words.Add(statusText);
        side = new Border { Child = Ui.Rows("Auto,*,Auto", 12, find, nav, status), Padding = new(12, 16), BorderThickness = new(0, 0, 1, 0) };
        side.Paint(Border.BackgroundProperty, "Side"); side.Paint(Border.BorderBrushProperty, "Edge");

        entry.Named("New task").TextChanged += (_, _) => Hint();
        entry.KeyDown += (_, e) => { if (e.Key == Key.Enter) { Add(); e.Handled = true; } };
        var add = Ui.Button("Add task", Add, "accent");
        add.Height = 40; add.MinWidth = 96; add.HorizontalContentAlignment = HorizontalAlignment.Center; add.VerticalContentAlignment = VerticalAlignment.Center;
        AutomationProperties.SetLiveSetting(hints, AutomationLiveSetting.Polite);
        writer = Ui.Column(8, hints, Ui.Columns("*,Auto", 8, entry, add)).At(32, 8, 32, 24);

        toastUndo = Ui.Button("Undo", () => { toast.IsVisible = false; undo?.Invoke(); }, "link");
        toast.Child = Ui.Columns("*,Auto", 12, toastText, toastUndo);
        toast.MaxWidth = 640;
        toast.Paint(Border.BackgroundProperty, "Pop");
        AutomationProperties.SetLiveSetting(toastText, AutomationLiveSetting.Polite);
        Content = Ui.Columns("Auto,*", 0, side, Ui.Rows("Auto,*,Auto", 0, news, new Panel { Children = { page, toast } }, writer));

        SizeChanged += (_, e) => Fold(e.NewSize.Width < 760);
        Fold(false);
        engine.Changed += Fill;
        engine.NewsCame += Tell;
        toastOff.Tick += (_, _) => { toastOff.Stop(); toast.IsVisible = false; };
        minute.Tick += (_, _) => { Turn(); if (IsVisible) Look(false); };
        minute.Start();
        Activated += (_, _) => { Turn(); Look(true); };
        Opened += (_, _) => { if (writer.IsVisible) entry.Focus(); };
        Closing += (_, e) =>
        {
            if (WindowState == WindowState.Normal && !App.Unseen) App.Look["place"] = $"{Position.X},{Position.Y},{(int)Width},{(int)Height}";
            if (Leaving || e.CloseReason is WindowCloseReason.ApplicationShutdown or WindowCloseReason.OSShutdown) return;
            e.Cancel = true;        // syncing goes on; the menu bar and the Dock bring the window back
            Hide();
        };
        Keys();
        nav.SelectedIndex = 0;
        Tell();
    }

    // ---------------------------------------------------------------- the window
    void PutInPlace()
    {
        WindowStartupLocation = WindowStartupLocation.CenterScreen;
        var at = App.Look["place"].Split(',').Select(s => int.TryParse(s, out var n) ? n : 0).ToArray();
        if (at.Length != 4 || at[2] < 300 || at[3] < 300) return;
        Width = at[2]; Height = at[3];
        if (!Screens.All.Any(s => s.WorkingArea.Contains(new PixelPoint(at[0] + 40, at[1] + 10)))) return;      // that screen is gone
        WindowStartupLocation = WindowStartupLocation.Manual;
        Position = new(at[0], at[1]);
    }
    public void ComeForward()
    {
        Show();
        if (App.Unseen) return;
        if (WindowState == WindowState.Minimized) WindowState = WindowState.Normal;
        Activate();
    }
    /// <summary>On a narrow window the side shows only its icons.</summary>
    void Fold(bool small)
    {
        side.Width = small ? 64 : 220;
        foreach (var w in words) w.IsVisible = !small && (w != count || count.Text != "");
        find.IsVisible = !small;
        folded = small;
    }
    bool folded;
    void Keys()
    {
        // ⌘ on a Mac, Ctrl elsewhere.
        var cmd = Application.Current!.PlatformSettings!.HotkeyConfiguration.CommandModifiers;
        void On(Key key, Action go) => KeyBindings.Add(new KeyBinding { Gesture = new(key, cmd), Command = new Act(go) });
        On(Key.N, New); On(Key.R, () => _ = engine.Sync()); On(Key.OemComma, () => Open("settings")); On(Key.W, Close);
        On(Key.F, () => { if (folded) Width = 900; find.Focus(); find.SelectAll(); });
        for (var i = 0; i < 4; i++) { var n = i; On(Key.D1 + i, () => nav.SelectedIndex = n); }
    }
    sealed class Act(Action go) : System.Windows.Input.ICommand
    {
        public event EventHandler? CanExecuteChanged { add { } remove { } }
        public bool CanExecute(object? p) => true;
        public void Execute(object? p) => go();
    }
    /// <summary>A new day, or a minute later: "in progress since" and the groups move on. A long gap means that the Mac slept.</summary>
    void Turn()
    {
        var slept = DateTime.UtcNow - ticked > TimeSpan.FromMinutes(5);
        ticked = DateTime.UtcNow;
        var now = Words.Ymd(DateTime.Today);
        if (now != today) { today = now; calendar?.NewDay(); }
        Fill();
        ShowStatus();
        if (slept && !IsVisible && App.MayOpen()) App.Show();
    }

    // ---------------------------------------------------------------- pages
    public void Open(string tag) => nav.SelectedItem = nav.Items.OfType<ListBoxItem>().First(i => (string)i.Tag! == tag);
    void Go(string tag)
    {
        view = tag; slot = null;
        if (tag != "find" && !string.IsNullOrEmpty(find.Text)) find.Text = "";
        page.Content = tag switch { "calendar" => calendar ??= new(), "devices" => devices ??= new(), "settings" => settings ??= new(), _ => list };
        writer.IsVisible = tag is not ("devices" or "settings");
        if (tag == "settings") _ = settings!.Load();
        if (tag == "devices") _ = devices!.Load();
        Fill();
        Hint();
    }
    void Fill()
    {
        var active = engine.Active;
        var c = Lists.Count(active);
        count.Text = c.Today + c.Overdue > 0 ? (c.Today + c.Overdue).ToString() : "";
        count.IsVisible = !folded && count.Text != "";
        if (view == "calendar") calendar!.Fill(active);
        else if (view == "find") list.Found(active, find.Text ?? "");
        else if (view is "today" or "all" or "done") list.Fill(active, view);
    }
    void Search()
    {
        if (!string.IsNullOrWhiteSpace(find.Text)) { if (view != "find") { nav.SelectedItem = null; Go("find"); } else Fill(); }
        else if (view == "find") Open("today");
    }

    // ---------------------------------------------------------------- writing a task
    string? Day => view == "calendar" ? calendar?.Picked : null;
    string Typed => (entry.Text ?? "").Trim();
    string? slot;       // a free time that was picked for the next task
    Parsed Read() => Edits.At(Edits.On(Words.Parse(Typed, DateTime.Now), Day, Typed), slot);
    public void PutAt(string time) { slot = time; Hint(); entry.Focus(); }
    public void New() { if (!writer.IsVisible) Open("today"); entry.Focus(); }

    /// <summary>Says what the words will become, before the task is added.</summary>
    public void Hint()
    {
        entry.PlaceholderText = slot != null ? $"Add a task for {Words.TimeText(slot)}" : Day is { } d && d != today ? $"Add a task for {Words.LongDay(d)}" : "Add a task, for example: Call the bank tomorrow at 11";
        hints.Children.Clear();
        if (Typed != "")
        {
            var p = Read();
            if (p.Due != null) hints.Children.Add(TaskList.Small("calendar", Words.When(p.Due, p.Time)));
            if (p.Mins is { } long_) hints.Children.Add(TaskList.Small("clock", Free.SpanText(long_)));
            if (p.Repeat != null) hints.Children.Add(TaskList.Small("repeat", Words.RepeatText(p.Repeat, p.Due)));
            if (p.Priority == "high") hints.Children.Add(TaskList.Small("flag", "High priority"));
            if (p.Status == "doing") hints.Children.Add(TaskList.Small("play", "Starts now"));
        }
        hints.IsVisible = hints.Children.Count > 0;
    }
    void Add()
    {
        entry.Focus();
        if (Typed == "") return;
        var t = engine.Add(Read());
        slot = null;
        entry.Text = ""; Hint();
        if (view is "done" or "find") Open("today");
        Added(t);
    }
    void Added(TaskItem t)
    {
        var when = string.Join(" · ", new[] { Words.When(t.Due, t.Time), Words.RepeatText(t.Repeat, t.Due) }.Where(x => x != ""));
        Say($"Added “{t.Title}”" + (when == "" ? "" : " · " + when), () => engine.Remove(t.Id));
    }

    // ---------------------------------------------------------------- changing one
    public async void Edit(string id)
    {
        if (editing || engine.Find(id) is not { } t) return;
        editing = true;
        try
        {
            var d = new EditWindow(t);
            if (App.Unseen) d.ShowActivated = false;
            await d.ShowDialog(this);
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
    public void Say(string text, Action? back = null)
    {
        toastOff.Stop();
        toastText.Text = text.Length > 160 ? text[..159] + "…" : text;
        undo = back;
        toastUndo.IsVisible = back != null;
        toast.IsVisible = true;
        toastOff.Interval = TimeSpan.FromSeconds(back != null ? 8 : 5);
        toastOff.Start();
    }

    // ---------------------------------------------------------------- what comes from elsewhere
    void ShowStatus()
    {
        var on = engine.Near.Devices.Count(d => d.Online);
        var (text, colour) = engine.State switch
        {
            Link.Ok => (on == 1 ? engine.Near.Devices.First(d => d.Online).Name + " connected" : on > 1 ? $"{on} devices connected" : "Saved", "Good"),
            Link.Offline => ("Not syncing", "Bad"),
            _ => ("Starting", "Quiet"),
        };
        statusText.Text = text;
        dot.Paint(Shape.FillProperty, colour);
        status.Named(text);
        ToolTip.SetTip(status, engine.State == Link.Ok ? "Your tasks are saved and up to date. Open Devices" : Why + ". Your changes are kept on this Mac.");
    }
    string Why => App.Trouble != "" ? App.Trouble : engine.Problem;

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

    void Tell()
    {
        ShowStatus();
        if (view == "devices") devices!.Fill();
        if (engine.Board.Look is { } l && App.Look.Accent == "wall" && wall != (wall = string.Join("", l.Colors))) App.Look.Wear();

        var ask = Mac.CanStartAtLogin && !Mac.StartsAtLogin && App.Look["login"] == "";
        var seen = $"{engine.State}{ask}{ready?.Version}{string.Join(",", engine.Near.Phones.Select(p => p.Id + p.State))}|{string.Join(",", engine.Board.Texts.Select(t => t.Id))}";
        if (seen == newsSeen) return;
        newsSeen = seen;
        news.Children.Clear();
        if (engine.State == Link.Offline)
            Put("Not syncing", Why + ". You can go on working; your changes are kept on this Mac.", ("Start it", async () =>
            {
                await App.StartHub();
                await engine.Sync();
                Say(engine.State == Link.Ok ? "Syncing again" : Why);
            }));
        if (ask && engine.State == Link.Ok)
        {
            void Answer(bool yes) { App.Look["login"] = "asked"; if (yes) SettingsPage.Login(true); Tell(); }
            Put("Start Task String with this Mac?", "It waits in the menu bar, so your phone always finds it. You can change this in Settings.", ("Start with this Mac", () => Answer(true)), ("Not now", () => Answer(false)));
        }
        if (ready is { } r)
            Put($"Task String {r.Version} is ready", string.IsNullOrEmpty(r.Notes) ? "A new version" : r.Notes, ("Update now", Update), ("Later", () => { later = r.Version ?? ""; ready = null; Tell(); }));
        foreach (var p in engine.Near.Phones)
        {
            if (p.State is "available" or "waiting")
                Put(p.State == "waiting" ? p.Name + " wants to connect" : p.Name + " is on your Wi-Fi", $"The phone shows the number {p.Code}. Connect only if it is the same.",
                    ("Connect", () => _ = engine.Answer(p.Id, true)), ("Not now", () => _ = engine.Answer(p.Id, false)));
            else if (p.State == "approved") Put("Now tap Connect on " + p.Name, $"It shows the number {p.Code}.");
            else if (p.State == "connected") Put(p.Name + " is connected", "Your tasks now stay in step on both.");
        }
        foreach (var t in engine.Board.Texts.TakeLast(5).Reverse())
        {
            List<(string, Action)> acts = [];
            if (Edits.Links(t.Text) is [var link, ..]) acts.Add(("Open link", () => App.Visit(link)));
            acts.Add(("Copy", async () => { await Clipboard!.SetTextAsync(t.Text); Say("Copied"); }));
            acts.Add(("Make a task", () => { var (p, notes) = Edits.FromText(t.Text); Added(engine.Add(p, notes)); _ = engine.Got(t); }));
            acts.Add(("Remove", () => _ = engine.Got(t)));
            Put($"From {t.Name}, {Words.Since(t.At)}", t.Text, [.. acts]);
        }
        news.IsVisible = news.Children.Count > 0;
    }
    void Put(string title, string text, params (string, Action)[] acts)
    {
        var head = Ui.Text(title);
        head.FontWeight = FontWeight.SemiBold;
        var body = Ui.Column(4, head, Ui.Text(text, "", TextWrapping.Wrap));
        if (acts.Length > 0) body.Children.Add(Ui.Row(8, [.. acts.Select((a, i) => Ui.Button(a.Item1, a.Item2, i == 0 ? "accent" : ""))]).At(0, 8, 0, 0));
        news.Children.Add(Ui.Card(body).Named(title));
    }
}
