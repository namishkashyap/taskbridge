using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Controls.Shapes;
using Avalonia.Interactivity;
using Avalonia.Layout;
using Avalonia.Markup.Xaml.MarkupExtensions;
using Avalonia.Media;

namespace TaskString.Mac;

/// <summary>Short ways to write the pages in code.</summary>
static class Ui
{
    public static TextBlock Text(string text, string look = "", TextWrapping wrap = TextWrapping.NoWrap)
    {
        var t = new TextBlock { Text = text, TextWrapping = wrap, VerticalAlignment = VerticalAlignment.Center };
        if (look != "") t.Classes.Add(look);
        if (wrap == TextWrapping.NoWrap) t.TextTrimming = TextTrimming.CharacterEllipsis;
        if (look is "title") AutomationProperties.SetHeadingLevel(t, 1);
        if (look is "sub" or "group") AutomationProperties.SetHeadingLevel(t, 2);
        return t;
    }
    public static Button Button(object content, Action go, string look = "", string name = "")
    {
        var b = new Button { Content = content, VerticalAlignment = VerticalAlignment.Center };
        foreach (var l in look.Split(' ', StringSplitOptions.RemoveEmptyEntries)) b.Classes.Add(l);
        if (name != "") { AutomationProperties.SetName(b, name); if (content is Icon) ToolTip.SetTip(b, name.Split(':')[0]); }
        b.Click += (_, _) => go();
        return b;
    }
    public static StackPanel Row(double space, params Control[] all) => Fill(new StackPanel { Orientation = Orientation.Horizontal, Spacing = space }, all);
    public static StackPanel Column(double space, params Control[] all) => Fill(new StackPanel { Spacing = space }, all);
    static StackPanel Fill(StackPanel p, Control[] all) { p.Children.AddRange(all); return p; }
    public static Border Card(Control inside) => new() { Classes = { "card" }, Child = inside };
    /// <summary>Side by side: "*,Auto".</summary>
    public static Grid Columns(string widths, double space, params Control[] all)
    {
        var g = new Grid { ColumnDefinitions = new(widths), ColumnSpacing = space };
        for (var i = 0; i < all.Length; i++) { Grid.SetColumn(all[i], i); g.Children.Add(all[i]); }
        return g;
    }
    public static Grid Rows(string heights, double space, params Control[] all)
    {
        var g = new Grid { RowDefinitions = new(heights), RowSpacing = space };
        for (var i = 0; i < all.Length; i++) { Grid.SetRow(all[i], i); g.Children.Add(all[i]); }
        return g;
    }
    public static StackPanel Field(string label, Control c)
    {
        AutomationProperties.SetName(c, label);
        if (c is ComboBox or CalendarDatePicker or TimePicker) c.HorizontalAlignment = HorizontalAlignment.Stretch;
        return Column(4, Text(label), c);
    }
    public static Ellipse Dot() => new() { Width = 8, Height = 8, VerticalAlignment = VerticalAlignment.Center };
    public static void Paint(this Control c, AvaloniaProperty what, string brush) => c[!what] = new DynamicResourceExtension(brush);
    public static T At<T>(this T c, double left, double top, double right, double bottom) where T : Control { c.Margin = new(left, top, right, bottom); return c; }
    public static T Named<T>(this T c, string name) where T : Control { AutomationProperties.SetName(c, name); return c; }
}
