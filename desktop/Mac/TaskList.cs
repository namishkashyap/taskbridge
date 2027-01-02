using System.Collections.ObjectModel;
using Avalonia;
using Avalonia.Automation;
using Avalonia.Automation.Peers;
using Avalonia.Automation.Provider;
using Avalonia.Controls;
using Avalonia.Controls.Templates;
using Avalonia.Input;
using Avalonia.Layout;
using Avalonia.Media;
using TaskString.Core;

namespace TaskString.Mac;

/// <summary>Groups of tasks. Return opens one, Space ticks it, Delete removes it.</summary>
sealed class TaskList : ListBox
{
    protected override Type StyleKeyOverride => typeof(ListBox);
    readonly ObservableCollection<Row> rows = [];
    string? place;

    public TaskList()
    {
        Classes.Add("tasks");
        ItemsSource = rows;
        AutomationProperties.SetName(this, "Tasks");
        ItemTemplate = new FuncDataTemplate<Row>((r, _) => r switch { TitleRow t => Title(t), TaskRow t => Line(t), _ => null }, false);
        ContainerPrepared += (_, e) =>
        {
            var r = rows.ElementAtOrDefault(e.Index);
            e.Container.Focusable = r is TaskRow;
            AutomationProperties.SetName(e.Container, r is TaskRow t ? t.Spoken : (r as TitleRow)?.Title ?? "");
        };
        AddHandler(KeyDownEvent, OnKey, Avalonia.Interactivity.RoutingStrategies.Tunnel);
    }

    public void Show(List<Group> groups, string at, bool oneDay = false)
    {
        rows.Become(RowList.Of(groups, oneDay));
        if (at == place) return;
        place = at;
        SelectedIndex = -1;
        if (rows.Count > 0) ScrollIntoView(0);
    }

    protected override Control CreateContainerForItemOverride(object? item, int index, object? recycleKey) => new Item();
    sealed class Item : ListBoxItem
    {
        protected override Type StyleKeyOverride => typeof(ListBoxItem);
        protected override AutomationPeer OnCreateAutomationPeer() => new ItemPeer(this);
    }
    /// <summary>"Press" in VoiceOver opens the task, as a click does.</summary>
    sealed class ItemPeer(Item item) : ListItemAutomationPeer(item), IInvokeProvider
    {
        public void Invoke() { if (item.DataContext is TaskRow r) App.Window.Edit(r.Task.Id); }
    }

    static Grid Title(TitleRow t)
    {
        var g = Ui.Columns("Auto,*,Auto", 8, Ui.Text(t.Title), Ui.Text(t.Count, "quiet"), Ui.Button("Move all to today", AllToday, "link")).At(0, 16, 0, 8);
        ((TextBlock)g.Children[0]).FontWeight = FontWeight.SemiBold;
        AutomationProperties.SetHeadingLevel(g.Children[0], 2);
        g.Children[2].IsVisible = t.Late;
        return g;
    }
    Border Line(TaskRow r)
    {
        var tick = new CheckBox { IsChecked = r.Done, IsEnabled = r.CanTick, MinWidth = 0, Padding = default, VerticalAlignment = VerticalAlignment.Center, Focusable = false }.Named(r.TickName);
        tick.IsCheckedChanged += (_, _) => { if (tick.IsChecked != r.Done) Turn(r); };
        var title = Ui.Text(r.Title, "", TextWrapping.Wrap);
        title.FontWeight = r.CanPause ? FontWeight.SemiBold : FontWeight.Normal;
        if (r.Done) title.TextDecorations = TextDecorations.Strikethrough;
        var words = Ui.Column(4, title);
        words.Opacity = r.Ink;
        words.VerticalAlignment = VerticalAlignment.Center;
        if (r.HasMeta)
        {
            var meta = new WrapPanel { ItemSpacing = 12, LineSpacing = 4 };
            void Put(bool on, Func<Control> c) { if (on) meta.Children.Add(c()); }
            Put(r.HasDoing, () => Ui.Text(r.Doing, "now"));
            Put(r.HasWhen || r.HasLate, () => Ui.Text(r.When, r.Overdue ? "late" : "quiet"));
            Put(r.HasTakes, () => Small("clock", r.Takes));
            Put(r.HasRepeat, () => Small("repeat", r.Repeat));
            Put(r.HasHigh, () => Small("flag", "High priority"));
            Put(r.HasNotes, () => Small("notes", "Notes"));
            Put(r.HasFinished, () => Ui.Text(r.Finished, "quiet"));
            words.Children.Add(meta);
        }
        var go = r.CanStart ? Ui.Button(new Icon("play"), () => App.Engine.SetStatus(r.Task.Id, "doing"), "icon", "Start: " + r.Title)
            : r.CanPause ? Ui.Button(new Icon("pause"), () => App.Engine.SetStatus(r.Task.Id, "todo"), "icon", "Pause: " + r.Title) : new Button { IsVisible = false };
        var b = new Border { Classes = { "task" }, Child = new Panel { Children = { new Border { Classes = { "over" }, Background = Brushes.Transparent }, Ui.Columns("Auto,*,Auto", 12, tick, words, go) } }, ContextMenu = Menu(r) };
        b.Tapped += (_, e) => { if (e.Source is Visual v && !Inside(v, tick) && !Inside(v, go)) App.Window.Edit(r.Task.Id); };
        return b;
    }
    static bool Inside(Visual v, Visual box) => v == box || Avalonia.VisualTree.VisualExtensions.IsVisualAncestorOf(box, v);
    public static StackPanel Small(string icon, string text)
    {
        var s = Ui.Row(4, new Icon(icon, 14), Ui.Text(text, "quiet"));
        s.Paint(Avalonia.Controls.Documents.TextElement.ForegroundProperty, "Quiet");
        return s;
    }

    static void Turn(TaskRow r) { if (r.CanTick) App.Engine.SetStatus(r.Task.Id, r.Done ? "todo" : "done"); }
    static void AllToday()
    {
        var today = Words.Ymd(DateTime.Today);
        var late = App.Engine.Active.Where(t => t.Status == "todo" && t.Due != null && string.CompareOrdinal(t.Due, today) < 0).ToList();
        foreach (var t in late) App.Engine.Change(t.Id, x => x.Due = today);
        App.Window.Say($"Moved {Words.Plural(late.Count, "task")} to today", () => { foreach (var t in late) App.Engine.Change(t.Id, x => x.Due = t.Due); });
    }
    void OnKey(object? sender, KeyEventArgs e)
    {
        if (e.Source is not ListBoxItem { DataContext: TaskRow r } || e.KeyModifiers != 0) return;
        switch (e.Key)
        {
            case Key.Enter: App.Window.Edit(r.Task.Id); break;
            case Key.Space: Turn(r); break;
            case Key.Delete or Key.Back: App.Window.Remove(r.Task.Id); break;
            default: return;
        }
        e.Handled = true;
    }
    static ContextMenu Menu(TaskRow r)
    {
        var id = r.Task.Id;
        MenuItem Item(string text, Action go) { var i = new MenuItem { Header = text }; i.Click += (_, _) => go(); return i; }
        var m = new ContextMenu();
        m.Items.Add(Item("Edit", () => App.Window.Edit(id)));
        if (r.CanTick)
        {
            m.Items.Add(Item(r.Done ? "Mark not done" : "Mark done", () => Turn(r)));
            if (!r.Done)
            {
                m.Items.Add(Item(r.Task.Doing ? "Pause" : "Start", () => App.Engine.SetStatus(id, r.Task.Doing ? "todo" : "doing")));
                m.Items.Add(new Separator());
                m.Items.Add(Item("Move to today", () => App.Engine.Change(id, t => t.Due = Words.Ymd(DateTime.Today))));
                m.Items.Add(Item("Move to tomorrow", () => App.Engine.Change(id, t => t.Due = Words.Ymd(DateTime.Today.AddDays(1)))));
            }
        }
        m.Items.Add(new Separator());
        m.Items.Add(Item("Delete", () => App.Window.Remove(id)));
        return m;
    }
}
