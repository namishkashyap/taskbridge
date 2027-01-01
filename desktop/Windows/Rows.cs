using Microsoft.UI.Text;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using TaskString.Core;
using Windows.UI.Text;

namespace TaskString;

public sealed partial class RowChooser : DataTemplateSelector
{
    public DataTemplate? Title { get; set; }
    public DataTemplate? Task { get; set; }
    protected override DataTemplate? SelectTemplateCore(object item) => item is TitleRow ? Title : Task;
    protected override DataTemplate? SelectTemplateCore(object item, DependencyObject container) => SelectTemplateCore(item);

    public static TextDecorations Strike(bool done) => done ? TextDecorations.Strikethrough : TextDecorations.None;
    public static FontWeight Weight(bool doing) => doing ? FontWeights.SemiBold : FontWeights.Normal;
}
