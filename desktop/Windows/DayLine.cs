using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Automation;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Shapes;
using TaskString.Core;

namespace TaskString;

/// <summary>Today as one string: a wave where something is planned, flat where the day is free. The free parts are buttons.</summary>
public sealed partial class DayLine : UserControl
{
    readonly Canvas canvas = new() { Height = 76 };
    readonly TextBlock said = new() { Style = (Style)Application.Current.Resources["BodyStrongTextBlockStyle"], Margin = new(0, 6, 4, 0) };
    readonly Flow gaps = new() { Gap = 8, LineGap = 8 };
    Free.Line? line;
    string drawn = "";

    public DayLine()
    {
        AutomationProperties.SetAccessibilityView(canvas, Microsoft.UI.Xaml.Automation.Peers.AccessibilityView.Raw);
        gaps.Children.Add(said);
        Content = new StackPanel { Spacing = 8, Children = { canvas, gaps } };
        canvas.SizeChanged += (_, _) => Draw();
        ActualThemeChanged += (_, _) => { drawn = ""; Draw(); };
    }
    static Brush Of(string name) => (Brush)Application.Current.Resources[name];

    public void Show(IReadOnlyList<TaskItem> active)
    {
        var (from, to) = App.Look.Day;
        line = Free.Today(active, DateTime.Now, from, to);
        said.Text = line.Said;
        var next = string.Join(";", line.Left.Select(g => $"{Free.Clock(g.Start)} to {Free.Clock(g.End)}"));
        if ((string?)gaps.Tag != next)
        {
            gaps.Tag = next;
            while (gaps.Children.Count > 1) gaps.Children.RemoveAt(1);
            foreach (var g in line.Left)
            {
                var b = new Button { Content = $"{Free.Clock(g.Start)} to {Free.Clock(g.End)}", Padding = new(12, 4, 12, 4) };
                AutomationProperties.SetName(b, $"{Free.FreeText(g.End - g.Start)} from {Free.Clock(g.Start)}. Put a task here");
                b.Click += (_, _) => App.Window.PutAt(Free.ToHm(g.Start));
                gaps.Children.Add(b);
            }
        }
        Draw();
    }

    void Draw()
    {
        var w = canvas.ActualWidth;
        if (line == null || w < 80) return;
        var now = $"{w}{line.A}{line.B}{line.Now}{string.Join(";", line.Spans)}{App.Look.Accent}";
        if (now == drawn) return;
        drawn = now;
        canvas.Children.Clear();
        var points = line.Points(w, 26);
        var string_ = new Polyline { Stroke = Of("AccentFillColorDefaultBrush"), StrokeThickness = 2.5, StrokeLineJoin = PenLineJoin.Round, StrokeStartLineCap = PenLineCap.Round, StrokeEndLineCap = PenLineCap.Round };
        foreach (var (x, y) in points) string_.Points.Add(new(x, y));
        canvas.Children.Add(string_);
        foreach (var h in line.Hours(w))
        {
            var t = new TextBlock { Text = Free.Hour(h), Style = (Style)Application.Current.Resources["Quiet"] };
            t.Measure(new(200, 40));
            Canvas.SetLeft(t, Math.Clamp(line.X(h, w) - t.DesiredSize.Width / 2, 0, w - t.DesiredSize.Width)); Canvas.SetTop(t, 56);
            canvas.Children.Add(t);
        }
        if (line.Now < line.A || line.Now > line.B) return;
        var at = points[(int)Math.Round(line.X(line.Now, w) / w * 240)];
        var dot = new Ellipse { Width = 14, Height = 14, Fill = new SolidColorBrush(Windows.UI.Color.FromArgb(255, 0xE9, 0xA2, 0x3B)), Stroke = Of("AccentFillColorDefaultBrush"), StrokeThickness = 2 };
        Canvas.SetLeft(dot, at.X - 7); Canvas.SetTop(dot, at.Y - 7);
        canvas.Children.Add(dot);
    }
}
