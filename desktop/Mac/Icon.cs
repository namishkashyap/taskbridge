using Avalonia;
using Avalonia.Controls;

using Avalonia.Controls.Shapes;
using Path = Avalonia.Controls.Shapes.Path;
using Avalonia.Media;

namespace TaskString.Mac;

/// <summary>A line drawing on a 24 grid; a Mac has no Fluent icon font. Takes the colour of the text around it.</summary>
sealed class Icon : Viewbox
{
    static readonly Dictionary<string, string> lines = new()
    {
        ["today"] = "M7,7 H17 A3,3 0 0 1 20,10 V17 A3,3 0 0 1 17,20 H7 A3,3 0 0 1 4,17 V10 A3,3 0 0 1 7,7 Z M8.5,3 V7 M15.5,3 V7 M8.5,13.5 L11,16 15.5,11",
        ["calendar"] = "M7,5 H17 A3,3 0 0 1 20,8 V17 A3,3 0 0 1 17,20 H7 A3,3 0 0 1 4,17 V8 A3,3 0 0 1 7,5 Z M4,10 H20 M9.3,10 V20 M14.7,10 V20",
        ["all"] = "M4,6 H5 M4,12 H5 M4,18 H5 M9,6 H20 M9,12 H20 M9,18 H20",
        ["done"] = "M12,3.5 A8.5,8.5 0 1 1 11.99,3.5 Z M8.2,12.3 L10.8,14.9 15.8,9.5",
        ["phone"] = "M9,3 H15 A2,2 0 0 1 17,5 V19 A2,2 0 0 1 15,21 H9 A2,2 0 0 1 7,19 V5 A2,2 0 0 1 9,3 Z M11,18 H13",
        ["computer"] = "M5,5 H19 A2,2 0 0 1 21,7 V15 A2,2 0 0 1 19,17 H5 A2,2 0 0 1 3,15 V7 A2,2 0 0 1 5,5 Z M9,21 H15 M12,17 V21",
        ["settings"] = "M4,6 H13 M17,6 H20 M15,4 A2,2 0 1 1 14.99,4 Z M4,12 H7 M11,12 H20 M9,10 A2,2 0 1 1 8.99,10 Z M4,18 H15 M19,18 H20 M17,16 A2,2 0 1 1 16.99,16 Z",
        ["play"] = "M8,5.5 V18.5 L18.5,12 Z", ["pause"] = "M8.5,6 V18 M15.5,6 V18", ["stop"] = "M7,7 H17 V17 H7 Z",
        ["speaker"] = "M4,9.5 V14.5 H7.5 L12,18.5 V5.5 L7.5,9.5 Z M15.5,9 A4.5,4.5 0 0 1 15.5,15 M18,6.5 A8,8 0 0 1 18,17.5",
        ["clock"] = "M12,3.5 A8.5,8.5 0 1 1 11.99,3.5 Z M12,7 V12 L15,14",
        ["repeat"] = "M5,11 V10 A3,3 0 0 1 8,7 H19 M16,4 L19,7 16,10 M19,13 V14 A3,3 0 0 1 16,17 H5 M8,14 L5,17 8,20",
        ["flag"] = "M6,21 V4 M6,5 H18 L15,9 18,13 H6", ["notes"] = "M5,7 H19 M5,12 H19 M5,17 H13",
        ["left"] = "M14.5,6 L8.5,12 14.5,18", ["right"] = "M9.5,6 L15.5,12 9.5,18", ["search"] = "M10.5,4 A6.5,6.5 0 1 1 10.49,4 Z M15.5,15.5 L20,20",
    };
    public Icon(string name, double size = 20)
    {
        Width = Height = size;
        var p = new Path { Data = Geometry.Parse(lines[name]), StrokeThickness = 1.5 * 20 / size, StrokeLineCap = PenLineCap.Round, StrokeJoin = PenLineJoin.Round };
        p[!Shape.StrokeProperty] = this[!Avalonia.Controls.Documents.TextElement.ForegroundProperty];
        Child = new Canvas { Width = 24, Height = 24, Children = { p } };
    }
}
