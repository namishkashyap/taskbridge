using System.Globalization;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using TaskString.Core;

namespace TaskString;

public sealed partial class EditDialog : ContentDialog
{
    readonly string id;
    readonly List<(string Value, string Label)> repeats;
    readonly List<(int? Value, string Label)> lengths;
    public bool Deleted { get; private set; }

    public EditDialog(TaskItem t)
    {
        InitializeComponent();
        id = t.Id;
        Words_.Text = t.Title;
        Notes.Text = t.Notes;
        Date.Date = t.Due == null ? null : new DateTimeOffset(Words.Day(t.Due));
        Time.SelectedTime = t.Time == null ? null : TimeSpan.ParseExact(t.Time, @"hh\:mm", CultureInfo.InvariantCulture);
        repeats = Edits.Repeats(t.Repeat);
        foreach (var r in repeats) Repeat.Items.Add(r.Label);
        Repeat.SelectedIndex = repeats.FindIndex(r => r.Value == Edits.Bare(t.Repeat));
        lengths = Edits.Lengths(t.Mins);
        foreach (var l in lengths) Takes.Items.Add(l.Label);
        Takes.SelectedIndex = lengths.FindIndex(l => l.Value == t.Mins);
        State.SelectedIndex = t.Done ? 2 : t.Doing ? 1 : 0;
        High.IsChecked = t.High;
    }

    void OnTitle(object sender, TextChangedEventArgs e) => IsPrimaryButtonEnabled = Words_.Text.Trim() != "";
    void OnNotes(object sender, TextChangedEventArgs e)
    {
        Links.Children.Clear();
        foreach (var u in Edits.Links(Notes.Text)) Links.Children.Add(new HyperlinkButton { Content = "Open " + Edits.Host(u), NavigateUri = u, Padding = new Thickness(8, 4, 8, 4) });
        Links.Visibility = Links.Children.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
    }
    void OnQuick(object sender, RoutedEventArgs e)
    {
        if (((Button)sender).Tag is string s && s != "") { Date.Date = new DateTimeOffset(DateTime.Today.AddDays(int.Parse(s, CultureInfo.InvariantCulture))); return; }
        Date.Date = null; Time.SelectedTime = null; Repeat.SelectedIndex = 0;
    }
    void OnNoTime(object sender, RoutedEventArgs e) => Time.SelectedTime = null;
    void OnPlaces(object? sender, object e)
    {
        Places.Items.Clear();
        var (from, to) = App.Look.Day;
        var need = lengths[Math.Max(0, Takes.SelectedIndex)].Value ?? Free.Usual;
        foreach (var p in Free.PlacesFor(App.Engine.Active, need, DateTime.Now, from, to, id))
        {
            var item = new MenuFlyoutItem { Text = $"{Words.When(p.Day, Free.ToHm(p.Start))} to {Free.Clock(p.End)}. {p.Why}" };
            item.Click += (_, _) => { Date.Date = new DateTimeOffset(Words.Day(p.Day)); Time.SelectedTime = TimeSpan.FromMinutes(p.Start); };
            Places.Items.Add(item);
        }
        if (Places.Items.Count == 0) Places.Items.Add(new MenuFlyoutItem { Text = $"No free {Free.SpanText(need)} in the next two weeks", IsEnabled = false });
    }
    void OnDelete(object sender, RoutedEventArgs e) { Deleted = true; Hide(); }

    void OnSave(ContentDialog sender, ContentDialogButtonClickEventArgs e) => App.Engine.Change(id, t =>
    {
        t.Title = Words_.Text.Trim().ReplaceLineEndings(" ");
        t.Notes = Notes.Text.Trim().ReplaceLineEndings("\n");
        t.Priority = High.IsChecked == true ? "high" : "normal";
        Edits.Plan(t, Date.Date is { } d ? Words.Ymd(d.LocalDateTime) : null, Time.SelectedTime?.ToString(@"hh\:mm", CultureInfo.InvariantCulture), repeats[Repeat.SelectedIndex].Value);
        t.Mins = lengths[Math.Max(0, Takes.SelectedIndex)].Value;
        App.Engine.Apply(t, (string)((ComboBoxItem)State.SelectedItem).Tag);
    });
}
