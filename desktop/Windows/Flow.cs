using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Windows.Foundation;

namespace TaskString;

/// <summary>Puts small things beside each other and goes on in the next line where the room ends.</summary>
public sealed partial class Flow : Panel
{
    public double Gap { get; set; } = 12;
    public double LineGap { get; set; } = 4;

    protected override Size MeasureOverride(Size room)
    {
        foreach (var c in Children) c.Measure(new Size(room.Width, double.PositiveInfinity));
        return Lay(room.Width, false);
    }
    protected override Size ArrangeOverride(Size room) { Lay(room.Width, true); return room; }

    Size Lay(double width, bool put)
    {
        double x = 0, y = 0, tall = 0, wide = 0;
        foreach (var c in Children)
        {
            var s = c.DesiredSize;
            if (c.Visibility == Visibility.Collapsed) continue;
            if (x > 0 && x + s.Width > width) { x = 0; y += tall + LineGap; tall = 0; }
            if (put) c.Arrange(new Rect(x, y, s.Width, s.Height));
            x += s.Width + Gap; wide = Math.Max(wide, x - Gap); tall = Math.Max(tall, s.Height);
        }
        return new Size(wide, y + tall);
    }
}

/// <summary>A check box that tells of every tick, also one that Narrator or another helper makes.</summary>
public sealed partial class Tick : CheckBox
{
    public event RoutedEventHandler? Ticked;
    protected override void OnToggle() { base.OnToggle(); Ticked?.Invoke(this, new RoutedEventArgs()); }
}
