using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Controls.Documents;
using Avalonia.Controls.Shapes;
using Path = Avalonia.Controls.Shapes.Path;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Platform.Storage;
using Avalonia.Threading;
using TaskString.Core;

namespace TaskString.Mac;

/// <summary>Today, all tasks, done, and what a search found.</summary>
sealed class TasksPage : UserControl
{
    readonly TextBlock head = Ui.Text("", "title", TextWrapping.Wrap), brief = Ui.Text("", "soft", TextWrapping.Wrap), none = Ui.Text("", "soft", TextWrapping.Wrap);
    readonly TaskList list = new() { Padding = new(32, 0, 32, 24) };
    readonly DayLine line = new() { Margin = new(32, 8, 32, 16) };
    readonly ContentControl noneIcon = new() { HorizontalAlignment = HorizontalAlignment.Center };
    readonly StackPanel empty;
    readonly Button aloud;
    readonly ComboBox by = new() { MinWidth = 128, VerticalAlignment = VerticalAlignment.Top, ItemsSource = new[] { "By date", "By device" } };
    System.Diagnostics.Process? voice;

    public TasksPage()
    {
        aloud = Ui.Button("", Aloud);
        aloud.VerticalAlignment = VerticalAlignment.Top;
        Quiet();
        by.SelectionChanged += (_, _) => { if (by.IsVisible && by.SelectedIndex >= 0 && App.Engine.ByDevice != (by.SelectedIndex == 1)) App.Engine.ByDevice = by.SelectedIndex == 1; };
        none.TextAlignment = TextAlignment.Center;
        empty = Ui.Column(12, noneIcon, none);
        empty.HorizontalAlignment = HorizontalAlignment.Center; empty.VerticalAlignment = VerticalAlignment.Center; empty.MaxWidth = 360;
        noneIcon.Paint(ForegroundProperty, "Quiet");
        Content = Ui.Rows("Auto,Auto,*", 0, Ui.Columns("*,Auto", 16, Ui.Column(4, head, brief), new Panel { Children = { aloud, by.Named("Group tasks") } }).At(32, 24, 32, 8), line, new Panel { Children = { list, empty } });
    }
    public void Fill(IReadOnlyList<TaskItem> active, string view)
    {
        if (view == "all") Put(App.Engine.ByDevice ? Lists.ForDevices(active, App.Engine.Makers, App.Engine.AddedBy) : Lists.ForAll(active), "All tasks", Words.Plural(active.Count(t => !t.Done), "open task"), view, "all", "No open tasks. Write one below.");
        else if (view == "done") Put(Lists.ForDone(active), "Done", Words.Plural(active.Count(t => t.Done), "task") + " finished", view, "done", "Finished tasks show up here.");
        else Put(Lists.ForToday(active), Words.LongDay(Words.Ymd(DateTime.Today)), Lists.Brief(active), view, "today", "Nothing planned for today. Write a task below, the way you would say it.");
    }
    public void Found(IReadOnlyList<TaskItem> active, string words)
    {
        var groups = Lists.Found(active, words);
        Put(groups, $"Search for “{words.Trim()}”", Words.Plural(groups.Sum(g => g.Items.Count), "task") + " found", "find", "search", "No task has these words in its name or notes.");
    }
    void Put(List<Group> groups, string title, string about, string view, string icon, string nothing)
    {
        head.Text = title; brief.Text = about;
        line.IsVisible = aloud.IsVisible = view == "today";
        if (view == "today") line.Show(App.Engine.Active);
        by.IsVisible = view == "all" && App.Engine.Makers.Count > 1;
        by.SelectedIndex = App.Engine.ByDevice ? 1 : 0;
        list.Show(groups, view);
        empty.IsVisible = groups.Count == 0;
        if (none.Text != nothing) { none.Text = nothing; noneIcon.Content = new Icon(icon, 40); }
    }

    void Aloud()
    {
        if (voice is { HasExited: false } v) { v.Kill(); return; }
        voice = Mac.Say(Lists.Brief(App.Engine.Active, true));
        if (voice == null) { App.Window.Say("This computer could not read it aloud."); return; }
        aloud.Content = Ui.Row(8, new Icon("stop"), Ui.Text("Stop")); aloud.Named("Stop reading");
        voice.EnableRaisingEvents = true;
        voice.Exited += (_, _) => Dispatcher.UIThread.Post(Quiet);
    }
    void Quiet() { aloud.Content = Ui.Row(8, new Icon("speaker"), Ui.Text("Read my day")); aloud.Named("Read my day"); }
}

sealed class CalendarPage : UserControl
{
    readonly TextBlock head = Ui.Text("", "title"), dayHead = Ui.Text("", "sub", TextWrapping.Wrap), free = Ui.Text("Nothing on this day. A task you write below goes here.", "soft", TextWrapping.Wrap);
    readonly TaskList list = new() { Padding = new(0, 0, 32, 24) };
    readonly Grid names = new() { ColumnDefinitions = new("*,*,*,*,*,*,*"), ColumnSpacing = 4 }, days = new() { ColumnDefinitions = new("*,*,*,*,*,*,*"), ColumnSpacing = 4, RowSpacing = 4 };
    readonly Grid root, calendar, day;
    DateTime month = new(DateTime.Today.Year, DateTime.Today.Month, 1);
    string drawn = "";
    bool narrow;
    public string Picked { get; private set; } = Words.Ymd(DateTime.Today);

    public CalendarPage()
    {
        calendar = Ui.Rows("Auto,Auto,*", 8, Ui.Columns("*,Auto,Auto,Auto", 4, head, Ui.Button("Today", () => Pick(DateTime.Today)), Ui.Button(new Icon("left"), () => Move(-1), "icon", "Month before"), Ui.Button(new Icon("right"), () => Move(1), "icon", "Next month")), names, days);
        free.VerticalAlignment = VerticalAlignment.Top;
        day = Ui.Rows("Auto,*", 0, dayHead.At(0, 4, 32, 0), new Panel { Children = { list, free.At(0, 12, 32, 0) } });
        root = new Grid { Margin = new(32, 24, 0, 0), Children = { calendar, day } };
        Content = root;
        SizeChanged += (_, e) => { Arrange(e.NewSize.Width); Dispatcher.UIThread.Post(() => Fill(App.Engine.Active)); };
        ActualThemeVariantChanged += (_, _) => drawn = "";
        Arrange(900);
    }
    void Arrange(double width)
    {
        narrow = width < 760;
        root.ColumnDefinitions = new(narrow ? "*" : "*,320"); root.RowDefinitions = new(narrow ? "*,*" : "*");
        root.ColumnSpacing = narrow ? 0 : 24;
        Grid.SetColumn(day, narrow ? 0 : 1); Grid.SetRow(day, narrow ? 1 : 0);
        calendar.Margin = new(0, 0, narrow ? 32 : 0, narrow ? 16 : 8);
    }
    public void NewDay() => drawn = "";

    public void Fill(IReadOnlyList<TaskItem> active)
    {
        head.Text = month.ToString("MMMM yyyy");
        dayHead.Text = Picked == Words.Ymd(DateTime.Today) ? "Today" : Words.LongDay(Picked);
        if (string.CompareOrdinal(Picked, Words.Ymd(DateTime.Today)) >= 0)
        {
            var (from, to) = Core.Free.Day(App.Look["day"]);
            var plan = Core.Free.Plan(active, Picked, DateTime.Now, from, to);
            var left = Core.Free.Total(Core.Free.Gaps(plan.Spans, plan.From, to));
            dayHead.Text += left > 0 ? ", " + Core.Free.FreeText(left) : ", no free time";
        }
        var groups = Lists.ForDay(active, Picked);
        list.Show(groups, Picked, true);
        free.IsVisible = groups.Count == 0;

        var first = month.AddDays(-(((int)month.DayOfWeek - (int)CultureInfo.CurrentCulture.DateTimeFormat.FirstDayOfWeek + 7) % 7));
        var weeks = (int)Math.Ceiling(((month - first).TotalDays + DateTime.DaysInMonth(month.Year, month.Month)) / 7);
        var has = Lists.Days(active, Words.Ymd(first), Words.Ymd(first.AddDays(weeks * 7 - 1)));
        var room = days.Bounds.Height > 0 ? Math.Clamp((int)((days.Bounds.Height / weeks - 44) / 20), 0, 5) : 2;
        var now = $"{first:d}{weeks}{Picked}{room}{narrow}{DateTime.Today:d}{string.Join(";", has.OrderBy(d => d.Key).Select(d => d.Key + string.Join(",", d.Value.Select(x => x.Task.Id + x.Task.UpdatedAt))))}";
        if (now == drawn) return;
        drawn = now;

        var keep = (TopLevel.GetTopLevel(this)?.FocusManager?.GetFocusedElement() as Control)?.Tag as string;
        names.Children.Clear(); days.Children.Clear();
        days.RowDefinitions = new(string.Join(",", Enumerable.Repeat("*", weeks)));
        for (var i = 0; i < 7; i++) { var n = Ui.Text(first.AddDays(i).ToString("ddd"), "quiet").At(8, 0, 0, 0); Grid.SetColumn(n, i); names.Children.Add(n); }
        for (var i = 0; i < weeks * 7; i++)
        {
            var d = first.AddDays(i);
            var b = Cell(d, [.. (has.GetValueOrDefault(Words.Ymd(d)) ?? []).OrderBy(x => x.Task.Done).ThenBy(x => x.Task.Time ?? "99")], room);
            Grid.SetColumn(b, i % 7); Grid.SetRow(b, i / 7);
            days.Children.Add(b);
            if (keep != null && keep == (string?)b.Tag) b.Focus();
        }
    }
    Button Cell(DateTime d, List<(TaskItem Task, bool Later)> tasks, int room)
    {
        bool today = d == DateTime.Today, other = d.Month != month.Month;
        var ymd = Words.Ymd(d);
        var number = new TextBlock { Text = d.Day.ToString(), FontSize = 12, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center, FontWeight = today ? FontWeight.SemiBold : FontWeight.Normal };
        var badge = new Border { MinWidth = 24, Height = 24, CornerRadius = new(12), HorizontalAlignment = HorizontalAlignment.Left, Child = number };
        if (today) { badge.Paint(Border.BackgroundProperty, "Accent"); number.Foreground = Brushes.White; }
        else number.Paint(TextBlock.ForegroundProperty, other ? "Quiet" : "Ink");
        var box = Ui.Column(2, badge);
        var show = narrow ? 0 : Math.Max(0, tasks.Count <= room ? room : room - 1);
        foreach (var (t, later) in tasks.Take(show))
        {
            var line = Ui.Text(t.Title, "quiet").At(4, 0, 0, 0);
            if (!(t.Done || later || other)) line.Paint(TextBlock.ForegroundProperty, "Ink");
            if (t.Done) line.TextDecorations = TextDecorations.Strikethrough;
            box.Children.Add(line);
        }
        if (tasks.Count > show) box.Children.Add(Ui.Text(show > 0 ? $"{tasks.Count - show} more" : tasks.Count + (narrow ? "" : tasks.Count == 1 ? " task" : " tasks"), "quiet").At(4, 0, 0, 0));
        var b = Ui.Button(box, () => Pick(d), "day" + (other ? " other" : "") + (ymd == Picked ? " picked" : ""), $"{Words.LongDay(ymd)}, {Words.Plural(tasks.Count, "task")}{(ymd == Picked ? ", chosen" : "")}");
        b.Tag = ymd;
        b.VerticalAlignment = VerticalAlignment.Stretch;
        return b;
    }
    void Pick(DateTime d) { Picked = Words.Ymd(d); month = new(d.Year, d.Month, 1); Fill(App.Engine.Active); App.Window.Hint(); }
    void Move(int by) { month = month.AddMonths(by); Fill(App.Engine.Active); }
}

sealed class DevicesPage : UserControl
{
    readonly Engine engine = App.Engine;
    readonly TextBlock says = Ui.Text("", "soft", TextWrapping.Wrap);
    readonly SelectableTextBlock key = new() { FontFamily = new("Menlo,Consolas,monospace"), VerticalAlignment = VerticalAlignment.Center, IsVisible = false };
    readonly StackPanel all = Ui.Column(4), sendPart;
    readonly ComboBox to = new() { MinWidth = 240 }, address = new() { PlaceholderText = "No network found" };
    readonly TextBox text = new() { AcceptsReturn = true, TextWrapping = TextWrapping.Wrap, MinHeight = 88, MaxHeight = 200, MaxLength = 5000 };
    readonly Button send, showKey;
    readonly Path code = new() { Fill = Brushes.Black };
    readonly Border codeBox;
    List<Device> others = [];
    List<Address> addresses = [];
    string seen = "";

    public DevicesPage()
    {
        send = Ui.Button("Send", Send, "accent");
        send.MinWidth = 96; send.IsEnabled = false; send.HorizontalContentAlignment = HorizontalAlignment.Center;
        text.TextChanged += (_, _) => send.IsEnabled = !string.IsNullOrWhiteSpace(text.Text);
        var sendTo = Ui.Field("Send to", to);
        sendTo.HorizontalAlignment = HorizontalAlignment.Left;
        sendPart = Ui.Column(0, Ui.Text("Send a text or link", "group"), Ui.Card(Ui.Column(12, sendTo, Ui.Field("Text or link", text), send)));
        showKey = Ui.Button("Show", () => { key.IsVisible = !key.IsVisible; showKey!.Content = key.IsVisible ? "Hide" : "Show"; }, "", "Show or hide the pairing code");
        // A code is read best dark on white, in either theme.
        codeBox = new Border { Background = Brushes.White, CornerRadius = new(4), Padding = new(12), VerticalAlignment = VerticalAlignment.Top, Child = new Viewbox { Width = 156, Height = 156, Child = code } }.Named("QR code that opens the set-up page on a phone");
        address.SelectionChanged += (_, _) => Draw();
        Content = new ScrollViewer
        {
            Content = new StackPanel
            {
                MaxWidth = 760 + 64, HorizontalAlignment = HorizontalAlignment.Left, Margin = new(32, 24, 32, 32),
                Children =
                {
                    Ui.Text("Devices", "title"), says.At(0, 4, 0, 16), all, sendPart, Ui.Text("Connect a phone", "group"),
                    Ui.Card(Ui.Columns("Auto,*", 24, codeBox, Ui.Column(12,
                        Ui.Text("1. Put the phone on the same Wi-Fi as this Mac.", "", TextWrapping.Wrap),
                        Ui.Text("2. Android with the Task String app: open it. The phone and this Mac find each other, then press Connect on both.", "", TextWrapping.Wrap),
                        Ui.Text("3. No app yet, or an iPhone: scan this code with the phone's camera and follow the steps there.", "", TextWrapping.Wrap),
                        Ui.Field("Address of this Mac", address), Ui.Row(8, Ui.Text("Pairing code"), key, showKey)))),
                },
            },
        };
    }
    public async Task Load()
    {
        Fill();
        await engine.PairAgain();
        addresses = engine.Pair?.Addresses ?? [];
        address.ItemsSource = addresses.Select(a => a.Ip).ToList();
        address.SelectedIndex = addresses.Count > 0 ? 0 : -1;
        codeBox.IsVisible = addresses.Count > 0;
        key.Text = engine.Pair?.Key ?? "";
        Fill();
    }
    public void Fill()
    {
        says.Text = engine.State == Link.Ok ? $"Everything is saved on this Mac. Last looked at {Words.TimeText(Words.Hm(Words.Local(engine.LastSync)))}." : engine.Problem + ". Changes wait on this Mac until it is back.";
        others = engine.Near.Devices;
        var now = string.Join(",", others.Select(d => $"{d.Id}{d.Name}{d.Online}{(d.Online ? 0 : d.LastSeen)}")) + engine.State + engine.Pair?.Name + string.Join(",", engine.Makers.Select(m => m.Id + m.Code));
        if (now == seen) return;
        seen = now;
        all.Children.Clear();
        Row("computer", engine.Pair?.Name ?? Environment.MachineName, engine.Code("pc"), "This Mac", engine.State == Link.Ok);
        foreach (var d in others) Row("phone", d.Name, engine.Code(d.Id), d.Online ? "Connected" : "Last here " + Words.Since(d.LastSeen * 1000), d.Online);
        var was = to.SelectedIndex;
        to.ItemsSource = others.Select(d => engine.Code(d.Id) is { Length: > 0 } c ? $"{d.Name} · {c}" : d.Name).ToList();
        to.SelectedIndex = others.Count == 0 ? -1 : Math.Clamp(was, 0, others.Count - 1);
        sendPart.IsVisible = others.Count > 0 && engine.State == Link.Ok;
    }
    void Row(string icon, string name, string code, string state, bool on)
    {
        var dot = Ui.Dot();
        dot.Paint(Shape.FillProperty, on ? "Good" : "Quiet");
        all.Children.Add(Ui.Card(Ui.Columns("Auto,*,Auto", 16, new Icon(icon), Ui.Row(12, Ui.Text(name), Ui.Text(code == "" ? "" : "ID " + code, "quiet")), Ui.Row(8, dot, Ui.Text(state, "quiet")))));
    }
    void Draw()
    {
        if (address.SelectedIndex < 0) return;
        var m = Qr.Make(addresses[address.SelectedIndex].SetupUrl);
        var dots = new GeometryGroup();
        var n = m.GetLength(0);
        for (var r = 0; r < n; r++) for (var c = 0; c < n; c++)
        {
            if (!m[r, c]) continue;
            var from = c;
            while (c + 1 < n && m[r, c + 1]) c++;
            dots.Children.Add(new RectangleGeometry(new(from, r, c - from + 1, 1)));
        }
        code.Data = dots;
    }
    async void Send()
    {
        if (to.SelectedIndex < 0 || to.SelectedIndex >= others.Count) return;
        var d = others[to.SelectedIndex];
        send.IsEnabled = false;
        if (await engine.SendText(d.Id, text.Text!.Trim())) { text.Text = ""; App.Window.Say(d.Online ? $"Sent to {d.Name}" : $"{d.Name} gets it when it is back on your Wi-Fi"); }
        else { send.IsEnabled = true; App.Window.Say("It was not sent. Try again in a moment."); }
    }
}

sealed class SettingsPage : UserControl
{
    readonly ComboBox theme, accent, signIn;
    readonly ComboBoxItem wall = new() { Content = "Like my wall", Tag = "wall" };
    readonly ToggleSwitch login = Switch(), brief = Switch(), openAt = Switch(), remind = Switch();
    readonly TimePicker dayFrom, dayTo, briefTime = new() { ClockIdentifier = CultureInfo.CurrentCulture.DateTimeFormat.ShortTimePattern.Contains('H') ? "24HourClock" : "12HourClock" };
    readonly TextBox ntfy = new() { Width = 280, PlaceholderText = "https://ntfy.sh/your-secret-topic" };
    readonly TextBlock about = Ui.Text("", "quiet", TextWrapping.Wrap);
    readonly ComboBox channel = Box(("stable", "Stable"), ("beta", "Beta"));
    readonly ToggleSwitch auto = Switch();
    readonly TextBlock updateName = Ui.Text("", "", TextWrapping.Wrap), updateMore = Ui.Text("", "quiet", TextWrapping.Wrap);
    readonly ProgressBar updateBar = new() { Margin = new(0, 8, 0, 0) };
    readonly Button updateGo;
    readonly Control updatePart;
    readonly List<Control> ofHub;
    readonly Control briefAt, briefOpen, remindRow;
    bool filling = true;
    HubConfig now = new();

    static ToggleSwitch Switch() => new() { OnContent = "On", OffContent = "Off" };
    static ComboBox Box(params (string Tag, string Label)[] all)
    {
        var b = new ComboBox { MinWidth = 200 };
        foreach (var (tag, label) in all) b.Items.Add(new ComboBoxItem { Tag = tag, Content = label });
        return b;
    }
    static Border Line(string name, string about, Control what)
    {
        AutomationProperties.SetName(what, name);
        what.VerticalAlignment = VerticalAlignment.Center;
        var words = Ui.Column(0, Ui.Text(name, "", TextWrapping.Wrap));
        words.VerticalAlignment = VerticalAlignment.Center;
        if (about != "") words.Children.Add(Ui.Text(about, "quiet", TextWrapping.Wrap));
        return Ui.Card(Ui.Columns("*,Auto", 16, words, what));
    }

    public SettingsPage()
    {
        theme = Box(("system", "Same as this Mac"), ("light", "Light"), ("dark", "Dark"));
        dayFrom = new() { ClockIdentifier = briefTime.ClockIdentifier }; dayTo = new() { ClockIdentifier = briefTime.ClockIdentifier };
        accent = Box(("string", "String red"), ("system", "Mac colour"));
        accent.Items.Add(wall);
        signIn = Box(("daily", "Open once a day"), ("always", "Open every time"), ("never", "Do not open"));
        var open = Line("When I sign in or wake this Mac", "", signIn);
        var first = Line("Morning brief", "Your day in short, on your phone", brief);
        briefAt = Line("Time of the brief", "", briefTime);
        briefOpen = Line("Also open Task String on this Mac then", "", openAt);
        var phone = Line("Notifications through ntfy", "For an iPhone. The Android app does not need it. Leave it empty to turn it off", ntfy);
        remindRow = Line("Remind me through ntfy when a task's time comes", "", remind);
        updateGo = Ui.Button("", () => Updates(new() { ["do"] = (string)updateGo!.Tag! }));
        var said = Ui.Column(0, updateName, updateMore, updateBar);
        said.VerticalAlignment = VerticalAlignment.Center;
        updatePart = Ui.Column(0, Ui.Text("Updates", "group"), Ui.Column(4, Ui.Card(Ui.Columns("*,Auto", 16, said, updateGo)),
            Line("Which versions", "Beta gets new things first and may have mistakes", channel), Line("Update by itself", "While you are not using this Mac and this window is closed", auto)));
        updatePart.IsVisible = false;
        ofHub = [open, first, briefAt, briefOpen, phone, remindRow];
        Content = new ScrollViewer
        {
            Content = new StackPanel
            {
                MaxWidth = 760 + 64, HorizontalAlignment = HorizontalAlignment.Left, Margin = new(32, 24, 32, 32),
                Children =
                {
                    Ui.Text("Settings", "title"),
                    Ui.Text("How it looks", "group"), Ui.Column(4, Line("Theme", "Light, dark, or the same as this Mac", theme), Line("Colour", "Used for buttons, ticks and the chosen day", accent)),
                    Ui.Text("Free time", "group"), Ui.Column(4, Line("Your day begins at", "Free time is counted between these two", dayFrom), Line("Your day ends at", "A task with no length counts as 30 minutes", dayTo)),
                    Ui.Text("When it opens", "group"), Ui.Column(4, Line("Start with this Mac", "Task String waits in the menu bar, so your phone always finds it", login), open,
                        Line("The page in the browser", "It has the String designs and all 74 themes", Ui.Button("Open", () => App.Visit(new(App.Url))))),
                    Ui.Text("Morning brief and reminders", "group"), Ui.Column(4, first, briefAt, briefOpen, phone, remindRow),
                    updatePart,
                    Ui.Text("Your tasks", "group"), Line("Save a copy of all tasks", "One file that other programs can read (JSON)", Ui.Button("Save", Export)),
                    about.At(0, 24, 0, 0),
                },
            },
        };
        channel.SelectionChanged += (_, _) => { if (!filling) Updates(new() { ["channel"] = Chosen(channel), ["do"] = "check" }); };
        auto.IsCheckedChanged += (_, _) => { if (!filling) Updates(new() { ["auto"] = auto.IsChecked == true }); };
        theme.SelectionChanged += (_, _) => { if (!filling) App.Look["theme"] = Chosen(theme); };
        accent.SelectionChanged += (_, _) => { if (!filling) App.Look["accent"] = Chosen(accent); };
        dayFrom.SelectedTimeChanged += (_, _) => Hours(); dayTo.SelectedTimeChanged += (_, _) => Hours();
        signIn.SelectionChanged += (_, _) => Keep("openOnSignIn", Chosen(signIn));
        login.IsCheckedChanged += (_, _) => { if (!filling) Login(login.IsChecked == true); };
        brief.IsCheckedChanged += (_, _) => Keep("digestEnabled", brief.IsChecked == true);
        openAt.IsCheckedChanged += (_, _) => Keep("openDashboardAtDigest", openAt.IsChecked == true);
        remind.IsCheckedChanged += (_, _) => Keep("remindTimedTasks", remind.IsChecked == true);
        briefTime.SelectedTimeChanged += (_, e) => { if (e.NewTime is { } t) Keep("digestTime", t.ToString(@"hh\:mm", CultureInfo.InvariantCulture)); };
        ntfy.LostFocus += (_, _) =>
        {
            var url = (ntfy.Text ?? "").Trim();
            if (url == now.NtfyUrl) return;
            if (url != "" && !(Uri.TryCreate(url, UriKind.Absolute, out var u) && u.Scheme is "http" or "https")) { App.Window.Say("The ntfy address starts with https://"); return; }
            Keep("ntfyUrl", url);
        };
    }
    void Hours()
    {
        if (filling || dayFrom.SelectedTime is not { } a || dayTo.SelectedTime is not { } b) return;
        if (b - a < TimeSpan.FromHours(1)) { App.Window.Say("The day has to be at least one hour long. The hours stay as they were."); return; }
        App.Look["day"] = $"{(int)a.TotalMinutes},{(int)b.TotalMinutes}";
    }
    static void Choose(ComboBox box, string tag) => box.SelectedItem = box.Items.OfType<ComboBoxItem>().FirstOrDefault(i => (string?)i.Tag == tag);
    static string Chosen(ComboBox box) => (box.SelectedItem as ComboBoxItem)?.Tag as string ?? "";

    public async Task Load()
    {
        filling = true;
        var (from, to) = Core.Free.Day(App.Look["day"]);
        (dayFrom.SelectedTime, dayTo.SelectedTime) = (TimeSpan.FromMinutes(from), TimeSpan.FromMinutes(to));
        Choose(theme, App.Look.Theme);
        wall.IsEnabled = App.Engine.Board.Look != null || App.Look.Accent == "wall";
        wall.Content = App.Engine.Board.Look is { } l ? $"Like my wall ({l.Name})" : "Like my wall";
        Choose(accent, App.Look.Accent);
        login.IsChecked = Mac.StartsAtLogin; login.IsEnabled = Mac.CanStartAtLogin;
        about.Text = $"Task String {Program.Version}. Everything stays on your own devices: this Mac keeps the main copy and your phone keeps its own.";
        Show(await App.Engine.Config());
        Updates([]);
    }
    int asked;
    async void Updates(JsonObject ask)
    {
        var mine = ++asked;
        var u = await App.Engine.Updates(ask);
        while (mine == asked)
        {
            Show(u);
            if (u is not { Busy: true } || TopLevel.GetTopLevel(this) == null) return;
            await Task.Delay(700);
            if (mine == asked) u = await App.Engine.Updates([]) ?? u;
        }
    }
    void Show(UpdateState? u)
    {
        updatePart.IsVisible = u is { State: not "off" };
        if (u == null) return;
        var was = filling;
        filling = true;
        var size = u.Size is { } s ? $" · {s / 1e6:0} MB" : "";
        var looked = u.CheckedAt > 0 ? " · looked " + DateTimeOffset.FromUnixTimeMilliseconds(u.CheckedAt).LocalDateTime.ToString("g") : "";
        (updateName.Text, updateMore.Text, var go) = u.State switch
        {
            "checking" => ("Looking for a new version…", "", ""),
            "available" => ($"Version {u.Version} is ready", (string.IsNullOrEmpty(u.Notes) ? "New version" : u.Notes) + size, "Update now"),
            "downloading" => ($"Downloading {u.Version}", $"{u.Progress}%{size}", ""),
            "installing" => ($"Installing {u.Version}", "This window closes for a moment", ""),
            "error" => ("That did not work", u.Message ?? "", "Try again"),
            _ => ("Task String is up to date", $"Version {u.Current}{looked}", "Look now"),
        };
        updateMore.IsVisible = updateMore.Text != "";
        updateGo.Content = go; updateGo.IsVisible = go != "";
        updateGo.Tag = u.State == "available" ? "install" : "check";
        updateGo.Classes.Set("accent", u.State == "available");
        updateBar.IsVisible = u.Busy; updateBar.IsIndeterminate = u.State != "downloading"; updateBar.Value = u.Progress;
        Choose(channel, u.Channel);
        auto.IsChecked = u.Auto;
        filling = was;
    }
    void Show(HubConfig? c)
    {
        filling = true;
        foreach (var part in ofHub) part.IsEnabled = c != null;
        if (c != null)
        {
            now = c;
            Choose(signIn, c.OpenOnSignIn);
            brief.IsChecked = c.DigestEnabled;
            briefTime.SelectedTime = TimeSpan.ParseExact(c.DigestTime, @"hh\:mm", CultureInfo.InvariantCulture);
            openAt.IsChecked = c.OpenDashboardAtDigest;
            ntfy.Text = c.NtfyUrl;
            remind.IsChecked = c.RemindTimedTasks;
            briefAt.IsEnabled = briefOpen.IsEnabled = c.DigestEnabled;
            remindRow.IsEnabled = c.NtfyUrl != "";
        }
        filling = false;
    }
    async void Keep(string name, JsonNode value)
    {
        if (filling) return;
        if (await App.Engine.SetConfig(name, value) is { } c) { Show(c); return; }
        App.Window.Say("It was not saved. The sync part of Task String does not answer.");
        Show(now);
    }
    public static void Login(bool on)
    {
        try { Mac.StartsAtLogin = on; App.Window.Say(on ? "Task String now starts with this Mac" : "Task String no longer starts with this Mac"); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { App.Window.Say("It was not saved: " + e.Message); }
    }
    static async void Export()
    {
        var f = await App.Window.StorageProvider.SaveFilePickerAsync(new() { SuggestedFileName = "task-string-" + Words.Ymd(DateTime.Today), DefaultExtension = "json", FileTypeChoices = [new("JSON") { Patterns = ["*.json"], AppleUniformTypeIdentifiers = ["public.json"] }] });
        if (f == null) return;
        try { await using var s = await f.OpenWriteAsync(); await JsonSerializer.SerializeAsync(s, [.. App.Engine.Active], Json.Default.ListTaskItem); App.Window.Say("Saved as " + f.Name); }
        catch (Exception x) when (x is IOException or UnauthorizedAccessException) { App.Window.Say("It could not be saved: " + x.Message); }
    }
}
