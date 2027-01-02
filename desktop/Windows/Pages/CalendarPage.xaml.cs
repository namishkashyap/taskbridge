using System.Globalization;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Automation;
using Microsoft.UI.Xaml.Controls;
using TaskString.Core;

namespace TaskString.Pages;

public sealed partial class CalendarPage : UserControl
{
    DateTime month = new(DateTime.Today.Year, DateTime.Today.Month, 1);
    string drawn = "";
    bool narrow;
    public string Picked { get; private set; } = Words.Ymd(DateTime.Today);

    public CalendarPage()
    {
        InitializeComponent();
        for (var i = 0; i < 7; i++) { Names.ColumnDefinitions.Add(new()); Days.ColumnDefinitions.Add(new()); }
    }

    static DateTime First(DateTime month) => month.AddDays(-(((int)month.DayOfWeek - (int)CultureInfo.CurrentCulture.DateTimeFormat.FirstDayOfWeek + 7) % 7));
    static Style Of(string name) => (Style)Application.Current.Resources[name];

    public void NewDay() { drawn = ""; }

    public void Fill(IReadOnlyList<TaskItem> active)
    {
        Head.Text = month.ToString("MMMM yyyy");
        DayHead.Text = Picked == Words.Ymd(DateTime.Today) ? "Today" : Words.LongDay(Picked);
        if (string.CompareOrdinal(Picked, Words.Ymd(DateTime.Today)) >= 0)
        {
            var (from, to) = App.Look.Day;
            var plan = Core.Free.Plan(active, Picked, DateTime.Now, from, to);
            var left = Core.Free.Total(Core.Free.Gaps(plan.Spans, plan.From, to));
            DayHead.Text += left > 0 ? ", " + Core.Free.FreeText(left) : ", no free time";
        }
        var groups = Lists.ForDay(active, Picked);
        List.Show(groups, Picked, true);
        Free.Visibility = groups.Count == 0 ? Visibility.Visible : Visibility.Collapsed;

        var first = First(month);
        var weeks = (int)Math.Ceiling(((month - first).TotalDays + DateTime.DaysInMonth(month.Year, month.Month)) / 7);
        var has = Lists.Days(active, Words.Ymd(first), Words.Ymd(first.AddDays(weeks * 7 - 1)));
        var room = Days.ActualHeight > 0 ? Math.Clamp((int)((Days.ActualHeight / weeks - 40) / 20), 0, 5) : 2;
        var now = $"{first:d}{weeks}{Picked}{room}{narrow}{DateTime.Today:d}{ActualTheme}{string.Join(";", has.OrderBy(d => d.Key).Select(d => d.Key + string.Join(",", d.Value.Select(x => x.Task.Id + x.Task.UpdatedAt))))}";
        if (now == drawn) return;
        drawn = now;

        var keep = (Microsoft.UI.Xaml.Input.FocusManager.GetFocusedElement(XamlRoot ?? App.Window.Content.XamlRoot) as FrameworkElement)?.Tag as string;
        Names.Children.Clear(); Days.Children.Clear(); Days.RowDefinitions.Clear();
        for (var w = 0; w < weeks; w++) Days.RowDefinitions.Add(new() { MinHeight = 40 });
        for (var i = 0; i < 7; i++)
        {
            var n = new TextBlock { Text = first.AddDays(i).ToString("ddd"), Style = Of("Quiet"), Margin = new(8, 0, 0, 0) };
            Grid.SetColumn(n, i);
            Names.Children.Add(n);
        }
        for (var i = 0; i < weeks * 7; i++)
        {
            var d = first.AddDays(i);
            var day = Words.Ymd(d);
            var tasks = has.GetValueOrDefault(day) ?? [];
            var b = Cell(d, day, [.. tasks.OrderBy(x => x.Task.Done).ThenBy(x => x.Task.Time ?? "99")], room);
            Grid.SetColumn(b, i % 7); Grid.SetRow(b, i / 7);
            Days.Children.Add(b);
            if (keep == day) b.Focus(FocusState.Programmatic);
        }
    }

    Button Cell(DateTime d, string day, List<(TaskItem Task, bool Later)> tasks, int room)
    {
        bool today = d.Date == DateTime.Today, picked = day == Picked, other = d.Month != month.Month;
        var number = new TextBlock { Text = d.Day.ToString(), Style = Of(today ? "DayNumberToday" : other ? "DayNumberOther" : "DayNumber") };
        var badge = new Border { MinWidth = 24, Height = 24, CornerRadius = new(12), Padding = new(4, 0, 4, 0), HorizontalAlignment = HorizontalAlignment.Left, Child = number };
        if (today) badge.Style = Of("TodayBadge");
        var box = new StackPanel { Spacing = 2 };
        box.Children.Add(badge);
        var show = narrow ? 0 : tasks.Count <= room ? room : room - 1;
        foreach (var (t, later) in tasks.Take(Math.Max(0, show)))
        {
            var line = new TextBlock { Text = t.Title, Style = Of(t.Done || later || other ? "CellQuiet" : "CellLine") };
            if (t.Done) line.TextDecorations = Windows.UI.Text.TextDecorations.Strikethrough;
            box.Children.Add(line);
        }
        if (tasks.Count > Math.Max(0, show))
            box.Children.Add(new TextBlock { Text = show > 0 ? $"{tasks.Count - show} more" : tasks.Count.ToString() + (narrow ? "" : tasks.Count == 1 ? " task" : " tasks"), Style = Of("CellMore") });
        var b = new Button { Tag = day, Content = box, Style = Of(picked ? "DayCellPicked" : other ? "DayCellOther" : "DayCell") };
        AutomationProperties.SetName(b, $"{Words.LongDay(day)}, {Words.Plural(tasks.Count, "task")}{(picked ? ", chosen" : "")}");
        b.Click += (_, _) => Pick(d);
        return b;
    }

    void Pick(DateTime d)
    {
        Picked = Words.Ymd(d);
        month = new(d.Year, d.Month, 1);
        Fill(App.Engine.Active);
        App.Window.Hint();
    }
    void Move(int by) { month = month.AddMonths(by); Fill(App.Engine.Active); }
    void OnToday(object sender, RoutedEventArgs e) => Pick(DateTime.Today);
    void OnBefore(object sender, RoutedEventArgs e) => Move(-1);
    void OnNext(object sender, RoutedEventArgs e) => Move(1);

    void OnSize(object sender, SizeChangedEventArgs e)
    {
        narrow = e.NewSize.Width < 760;
        Root.ColumnSpacing = narrow ? 0 : 24;
        Side.Width = new GridLength(narrow ? 0 : 320);
        Under.Height = narrow ? new GridLength(1, GridUnitType.Star) : new GridLength(0);
        Grid.SetColumn(DayPart, narrow ? 0 : 1); Grid.SetRow(DayPart, narrow ? 1 : 0);
        Month.Margin = new(0, 0, narrow ? 32 : 0, narrow ? 16 : 8);
        DispatcherQueue.TryEnqueue(() => Fill(App.Engine.Active));
    }
}
