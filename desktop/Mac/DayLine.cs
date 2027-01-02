using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Controls.Shapes;
using Avalonia.Layout;
using Avalonia.Media;
using TaskString.Core;

namespace TaskString.Mac;

/// <summary>Today as one string: a wave where something is planned, flat where the day is free. The free parts are buttons.</summary>
sealed class DayLine : UserControl
{
    readonly Canvas canvas = new() { Height = 76 };
    readonly TextBlock said = Ui.Text("");
    readonly WrapPanel gaps = new() { ItemSpacing = 8, LineSpacing = 8 };
    Free.Line? line;
    string drawn = "";

    public DayLine()
    {
        AutomationProperties.SetAccessibilityView(canvas, AccessibilityView.Raw);
        said.FontWeight = FontWeight.SemiBold; said.VerticalAlignment = VerticalAlignment.Center;
        gaps.Children.Add(said);
        Content = Ui.Column(8, canvas, gaps);
        canvas.SizeChanged += (_, _) => Draw();
    }

    public void Show(IReadOnlyList<TaskItem> active)
    {
        var (from, to) = Free.Day(App.Look["day"]);
        line = Free.Today(active, DateTime.Now, from, to);
        said.Text = line.Said;
        var next = string.Join(";", line.Left.Select(g => $"{Free.Clock(g.Start)} to {Free.Clock(g.End)}"));
        if ((string?)gaps.Tag != next)
        {
            gaps.Tag = next;
            while (gaps.Children.Count > 1) gaps.Children.RemoveAt(1);
            foreach (var g in line.Left)
                gaps.Children.Add(Ui.Button($"{Free.Clock(g.Start)} to {Free.Clock(g.End)}", () => App.Window.PutAt(Free.ToHm(g.Start))).Named($"{Free.FreeText(g.End - g.Start)} from {Free.Clock(g.Start)}. Put a task here"));
        }
        Draw();
    }

    void Draw()
    {
        var w = canvas.Bounds.Width;
        if (line == null || w < 80) return;
        var now = $"{w}{line.A}{line.B}{line.Now}{string.Join(";", line.Spans)}";
        if (now == drawn) return;
        drawn = now;
        canvas.Children.Clear();
        var points = line.Points(w, 26);
        var string_ = new Polyline { StrokeThickness = 2.5, StrokeJoin = PenLineJoin.Round, StrokeLineCap = PenLineCap.Round, Points = [.. points.Select(p => new Point(p.X, p.Y))] };
        string_.Paint(Shape.StrokeProperty, "AccentInk");
        canvas.Children.Add(string_);
        foreach (var h in line.Hours(w))
        {
            var t = Ui.Text(Free.Hour(h), "quiet");
            t.Measure(new(200, 40));
            Canvas.SetLeft(t, Math.Clamp(line.X(h, w) - t.DesiredSize.Width / 2, 0, w - t.DesiredSize.Width)); Canvas.SetTop(t, 56);
            canvas.Children.Add(t);
        }
        if (line.Now < line.A || line.Now > line.B) return;
        var at = points[(int)Math.Round(line.X(line.Now, w) / w * 240)];
        var dot = new Ellipse { Width = 14, Height = 14, Fill = new SolidColorBrush(Color.FromRgb(0xE9, 0xA2, 0x3B)), StrokeThickness = 2 };
        dot.Paint(Shape.StrokeProperty, "AccentInk");
        Canvas.SetLeft(dot, at.X - 7); Canvas.SetTop(dot, at.Y - 7);
        canvas.Children.Add(dot);
    }
}
