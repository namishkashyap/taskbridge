using System.Collections.ObjectModel;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Automation;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Input;
using Microsoft.UI.Xaml.Media.Animation;
using TaskString.Core;
using Windows.System;

namespace TaskString;

public sealed partial class TaskList : UserControl
{
    readonly ObservableCollection<Row> rows = [];

    public TaskList()
    {
        InitializeComponent();
        View.ItemsSource = rows;
    }
    public Thickness Inset { get => View.Padding; set => View.Padding = value; }
    public object? Head { get => View.Header; set => View.Header = value; }

    /// <summary>oneDay: the list stands under its day, so the lines give only the time.</summary>
    /// Another place (page or day) is there at once; within one, lines move to where they belong.
    public void Show(List<Group> groups, string at, bool oneDay = false)
    {
        var other = at != place;
        place = at;
        if (other) View.ItemContainerTransitions = [];
        rows.Become(RowList.Of(groups, oneDay));
        if (!other) return;
        if (rows.Count > 0) View.ScrollIntoView(rows[0]);
        DispatcherQueue.TryEnqueue(Microsoft.UI.Dispatching.DispatcherQueuePriority.Low, () => View.ItemContainerTransitions = [new AddDeleteThemeTransition(), new RepositionThemeTransition()]);
    }
    string? place;

    static TaskRow? Of(object sender) => (sender as FrameworkElement)?.DataContext as TaskRow ?? (sender as ContentControl)?.Content as TaskRow;

    void OnContainer(ListViewBase sender, ContainerContentChangingEventArgs e)
    {
        // A title is not something to click or stop at.
        var task = e.Item as TaskRow;
        e.ItemContainer.IsTabStop = task != null;
        e.ItemContainer.IsHitTestVisible = task != null || e.Item is TitleRow { Late: true };
        AutomationProperties.SetName(e.ItemContainer, task?.Spoken ?? (e.Item as TitleRow)?.Title ?? "");
    }
    void OnOpen(object sender, ItemClickEventArgs e) { if (e.ClickedItem is TaskRow r) App.Window.Edit(r.Task.Id); }
    void OnTick(object sender, RoutedEventArgs e) { if (Of(sender) is { } r) Turn(r); }
    static void Turn(TaskRow r) { if (r.CanTick) App.Engine.SetStatus(r.Task.Id, r.Task.Done ? "todo" : "done"); }
    void OnStart(object sender, RoutedEventArgs e) { if (Of(sender) is { } r) App.Engine.SetStatus(r.Task.Id, "doing"); }
    void OnPause(object sender, RoutedEventArgs e) { if (Of(sender) is { } r) App.Engine.SetStatus(r.Task.Id, "todo"); }
    void OnAllToday(object sender, RoutedEventArgs e)
    {
        var today = Words.Ymd(DateTime.Today);
        var late = App.Engine.Active.Where(t => t.Status == "todo" && t.Due != null && string.CompareOrdinal(t.Due, today) < 0).ToList();
        foreach (var t in late) App.Engine.Change(t.Id, x => x.Due = today);
        App.Window.Say($"Moved {Words.Plural(late.Count, "task")} to today", () => { foreach (var t in late) App.Engine.Change(t.Id, x => x.Due = t.Due); });
    }
    void OnKey(object sender, KeyRoutedEventArgs e)
    {
        if (Of(e.OriginalSource) is not { } r || e.OriginalSource is not ListViewItem) return;
        if (e.Key == VirtualKey.Space) Turn(r);
        else if (e.Key == VirtualKey.Delete) App.Window.Remove(r.Task.Id);
        else return;
        e.Handled = true;
    }
    void OnContext(UIElement sender, ContextRequestedEventArgs e)
    {
        if (Of(sender) is not { } r) return;
        var id = r.Task.Id;
        var menu = new MenuFlyout();
        void Add(string text, string glyph, Action go)
        {
            var i = new MenuFlyoutItem { Text = text, Icon = new FontIcon { Glyph = glyph } };
            i.Click += (_, _) => go();
            menu.Items.Add(i);
        }
        Add("Edit", "\uE70F", () => App.Window.Edit(id));
        if (r.CanTick)
        {
            Add(r.Task.Done ? "Mark not done" : "Mark done", "\uE73E", () => Turn(r));
            if (!r.Task.Done) Add(r.Task.Doing ? "Pause" : "Start", r.Task.Doing ? "\uE769" : "\uE768", () => App.Engine.SetStatus(id, r.Task.Doing ? "todo" : "doing"));
            if (!r.Task.Done)
            {
                menu.Items.Add(new MenuFlyoutSeparator());
                Add("Move to today", "\uE8BF", () => App.Engine.Change(id, t => t.Due = Words.Ymd(DateTime.Today)));
                Add("Move to tomorrow", "\uE72A", () => App.Engine.Change(id, t => t.Due = Words.Ymd(DateTime.Today.AddDays(1))));
            }
        }
        menu.Items.Add(new MenuFlyoutSeparator());
        Add("Delete", "\uE74D", () => App.Window.Remove(id));
        if (e.TryGetPosition(sender, out var at)) menu.ShowAt(sender, at); else menu.ShowAt((FrameworkElement)sender);
        e.Handled = true;
    }
}
