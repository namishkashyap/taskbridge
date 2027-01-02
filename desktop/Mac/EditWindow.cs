using System.Globalization;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Layout;
using Avalonia.Media;
using TaskString.Core;

namespace TaskString.Mac;

sealed class EditWindow : Window
{
    public bool Deleted { get; private set; }

    public EditWindow(TaskItem t)
    {
        Title = "Edit task"; Width = 520; SizeToContent = SizeToContent.Height; MaxHeight = 720; CanResize = false; ShowInTaskbar = false;
        WindowStartupLocation = WindowStartupLocation.CenterOwner;
        var title = new TextBox { Text = t.Title, TextWrapping = TextWrapping.Wrap, MaxLength = 500 };
        var notes = new TextBox { Text = t.Notes, TextWrapping = TextWrapping.Wrap, AcceptsReturn = true, MinHeight = 96, MaxHeight = 200, MaxLength = 5000 };
        var links = Ui.Row(8);
        var date = new CalendarDatePicker { PlaceholderText = "No date", SelectedDate = t.Due == null ? null : Words.Day(t.Due), FirstDayOfWeek = CultureInfo.CurrentCulture.DateTimeFormat.FirstDayOfWeek };
        var time = new TimePicker { ClockIdentifier = CultureInfo.CurrentCulture.DateTimeFormat.ShortTimePattern.Contains('H') ? "24HourClock" : "12HourClock", SelectedTime = t.Time == null ? null : TimeSpan.ParseExact(t.Time, @"hh\:mm", CultureInfo.InvariantCulture) };
        var repeats = Edits.Repeats(t.Repeat);
        var repeat = new ComboBox { ItemsSource = repeats.Select(r => r.Label).ToList(), SelectedIndex = repeats.FindIndex(r => r.Value == Edits.Bare(t.Repeat)) };
        var lengths = Edits.Lengths(t.Mins);
        var takes = new ComboBox { ItemsSource = lengths.Select(l => l.Label).ToList(), SelectedIndex = lengths.FindIndex(l => l.Value == t.Mins) };
        var places = new MenuFlyout();
        var find = new Button { Content = "Find a time", VerticalAlignment = VerticalAlignment.Bottom, HorizontalAlignment = HorizontalAlignment.Stretch, HorizontalContentAlignment = HorizontalAlignment.Center };
        var status = new ComboBox { ItemsSource = new[] { "To do", "In progress", "Done" }, SelectedIndex = t.Done ? 2 : t.Doing ? 1 : 0 };
        var high = new CheckBox { Content = "High priority", IsChecked = t.High };

        void Links()
        {
            links.Children.Clear();
            foreach (var u in Edits.Links(notes.Text ?? "")) links.Children.Add(Ui.Button("Open " + Edits.Host(u), () => App.Visit(u), "link"));
            links.IsVisible = links.Children.Count > 0;
        }
        find.Click += (_, _) =>
        {
            places.Items.Clear();
            var (from, to) = Free.Day(App.Look["day"]);
            var need = lengths[Math.Max(0, takes.SelectedIndex)].Value ?? Free.Usual;
            foreach (var p in Free.PlacesFor(App.Engine.Active, need, DateTime.Now, from, to, t.Id))
            {
                var item = new MenuItem { Header = $"{Words.When(p.Day, Free.ToHm(p.Start))} to {Free.Clock(p.End)}. {p.Why}" };
                item.Click += (_, _) => { date.SelectedDate = Words.Day(p.Day); time.SelectedTime = TimeSpan.FromMinutes(p.Start); };
                places.Items.Add(item);
            }
            if (places.Items.Count == 0) places.Items.Add(new MenuItem { Header = $"No free {Free.SpanText(need)} in the next two weeks", IsEnabled = false });
            places.ShowAt(find);
        };
        void Save()
        {
            App.Engine.Change(t.Id, x =>
            {
                x.Title = title.Text!.Trim().ReplaceLineEndings(" ");
                x.Notes = (notes.Text ?? "").Trim().ReplaceLineEndings("\n");
                x.Priority = high.IsChecked == true ? "high" : "normal";
                Edits.Plan(x, date.SelectedDate is { } d ? Words.Ymd(d) : null, time.SelectedTime?.ToString(@"hh\:mm", CultureInfo.InvariantCulture), repeats[Math.Max(0, repeat.SelectedIndex)].Value);
                x.Mins = lengths[Math.Max(0, takes.SelectedIndex)].Value;
                App.Engine.Apply(x, status.SelectedIndex switch { 2 => "done", 1 => "doing", _ => "todo" });
            });
            Close();
        }
        var save = Ui.Button("Save", Save, "accent");
        var cancel = Ui.Button("Cancel", Close);
        foreach (var b in new[] { save, cancel }) { b.MinWidth = 96; b.HorizontalContentAlignment = HorizontalAlignment.Center; }
        save.IsDefault = true; cancel.IsCancel = true;
        title.TextChanged += (_, _) => save.IsEnabled = !string.IsNullOrWhiteSpace(title.Text);
        notes.TextChanged += (_, _) => Links();
        Links();
        Button Quick(string label, int? add) => Ui.Button(label, () =>
        {
            if (add is { } n) { date.SelectedDate = DateTime.Today.AddDays(n); return; }
            date.SelectedDate = null; time.SelectedTime = null; repeat.SelectedIndex = 0;
        });
        var quick = new WrapPanel { ItemSpacing = 4, LineSpacing = 4, Children = { Quick("Today", 0), Quick("Tomorrow", 1), Quick("In a week", 7), Quick("No date", null), Ui.Button("No time", () => time.SelectedTime = null) } };
        var delete = Ui.Button("Delete task", () => { Deleted = true; Close(); }, "link danger");
        Content = Ui.Rows("*,Auto", 0,
            new ScrollViewer
            {
                Content = Ui.Column(16, Ui.Field("Task", title), Ui.Column(8, Ui.Field("Notes", notes), links),
                    Ui.Column(8, Ui.Columns("*,244", 12, Ui.Field("Date", date), Ui.Field("Time", time)), quick),
                    Ui.Columns("*,*", 12, Ui.Field("Takes", takes), find),
                    Ui.Columns("*,*", 12, Ui.Field("Repeats", repeat), Ui.Field("Status", status)), high).At(24, 24, 24, 16),
            },
            Ui.Columns("*,Auto,Auto", 8, delete, cancel, save).At(16, 8, 24, 24));
        delete.HorizontalAlignment = HorizontalAlignment.Left;
        Opened += (_, _) => { title.Focus(); title.CaretIndex = title.Text?.Length ?? 0; };
    }
}
