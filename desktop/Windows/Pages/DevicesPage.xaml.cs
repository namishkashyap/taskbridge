using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using TaskString.Core;

namespace TaskString.Pages;

public sealed partial class DevicesPage : UserControl
{
    readonly Engine engine = App.Engine;
    List<Device> others = [];
    List<Address> addresses = [];
    string seen = "";

    public DevicesPage() => InitializeComponent();

    public async Task Load()
    {
        Fill();
        await engine.PairAgain();
        addresses = engine.Pair?.Addresses ?? [];
        Address.ItemsSource = addresses.Select(a => a.Ip).ToList();
        Address.SelectedIndex = addresses.Count > 0 ? 0 : -1;
        Address.PlaceholderText = "No network found";
        CodeBox.Visibility = addresses.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
        Key.Text = engine.Pair?.Key ?? "";
    }

    public void Fill()
    {
        Says.Text = engine.State == Link.Ok ? $"Everything is saved on this PC. Last looked at {Words.TimeText(Words.Hm(Words.Local(engine.LastSync)))}." : engine.Problem + ". Changes wait on this PC until it is back.";
        others = engine.Near.Devices;
        var now = string.Join(",", others.Select(d => $"{d.Id}{d.Name}{d.Online}{(d.Online ? 0 : d.LastSeen)}")) + engine.State + engine.Pair?.Name + string.Join(",", engine.Makers.Select(m => m.Id + m.Code));
        if (now == seen) return;
        seen = now;
        All.Children.Clear();
        Row("\uE7F8", engine.Pair?.Name ?? Environment.MachineName, engine.Code("pc"), "This PC", engine.State == Link.Ok);
        foreach (var d in others) Row("\uE8EA", d.Name, engine.Code(d.Id), d.Online ? "Connected" : "Last here " + Words.Since(d.LastSeen * 1000), d.Online);
        var was = To.SelectedIndex;
        To.ItemsSource = others.Select(d => engine.Code(d.Id) is { Length: > 0 } c ? $"{d.Name} · {c}" : d.Name).ToList();
        To.SelectedIndex = others.Count == 0 ? -1 : Math.Clamp(was, 0, others.Count - 1);
        SendPart.Visibility = others.Count > 0 && engine.State == Link.Ok ? Visibility.Visible : Visibility.Collapsed;
    }
    void Row(string glyph, string name, string code, string state, bool on)
    {
        var g = new Grid { ColumnSpacing = 16 };
        g.ColumnDefinitions.Add(new() { Width = GridLength.Auto }); g.ColumnDefinitions.Add(new()); g.ColumnDefinitions.Add(new() { Width = GridLength.Auto });
        g.Children.Add(new FontIcon { Glyph = glyph, FontSize = 20 });
        var words = new TextBlock { Text = name, TextTrimming = TextTrimming.CharacterEllipsis, VerticalAlignment = VerticalAlignment.Center };
        if (code != "") words.Inlines.Add(new Microsoft.UI.Xaml.Documents.Run { Text = "   ID " + code, Foreground = (Brush)Application.Current.Resources["TextFillColorSecondaryBrush"] });
        Grid.SetColumn(words, 1); g.Children.Add(words);
        var s = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8, VerticalAlignment = VerticalAlignment.Center };
        s.Children.Add(new Microsoft.UI.Xaml.Shapes.Ellipse { Style = (Style)Application.Current.Resources[on ? "DotGood" : "DotOff"] });
        s.Children.Add(new TextBlock { Text = state, Style = (Style)Application.Current.Resources["Quiet"] });
        Grid.SetColumn(s, 2); g.Children.Add(s);
        All.Children.Add(new Border { Style = (Style)Application.Current.Resources["Card"], Child = g });
    }

    void OnAddress(object sender, SelectionChangedEventArgs e)
    {
        if (Address.SelectedIndex < 0) return;
        var m = Qr.Make(addresses[Address.SelectedIndex].SetupUrl);
        var dots = new GeometryGroup();
        var n = m.GetLength(0);
        for (var r = 0; r < n; r++) for (var c = 0; c < n; c++)
        {
            if (!m[r, c]) continue;
            var from = c;
            while (c + 1 < n && m[r, c + 1]) c++;
            dots.Children.Add(new RectangleGeometry { Rect = new(from, r, c - from + 1, 1) });
        }
        Code.Data = dots;
    }
    void OnKey(object sender, RoutedEventArgs e)
    {
        var show = Key.Visibility == Visibility.Collapsed;
        Key.Visibility = show ? Visibility.Visible : Visibility.Collapsed;
        ShowKey.Content = show ? "Hide" : "Show";
    }
    void OnText(object sender, TextChangedEventArgs e) => Send.IsEnabled = Text.Text.Trim() != "";
    async void OnSend(object sender, RoutedEventArgs e)
    {
        if (To.SelectedIndex < 0 || To.SelectedIndex >= others.Count) return;
        var to = others[To.SelectedIndex];
        Send.IsEnabled = false;
        if (await engine.SendText(to.Id, Text.Text.Trim())) { Text.Text = ""; App.Window.Say(to.Online ? $"Sent to {to.Name}" : $"{to.Name} gets it when it is back on your Wi-Fi"); }
        else { Send.IsEnabled = true; App.Window.Say("It was not sent. Try again in a moment."); }
    }
}
