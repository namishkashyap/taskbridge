using System.Text.Json.Nodes;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Media;
using TaskString.Core;
using Windows.UI;

namespace TaskString;

/// <summary>What the window wears: light or dark, and the accent colour. Kept beside the tasks.</summary>
public sealed class Look
{
    readonly string file;
    readonly JsonObject kept;
    Application app = null!;
    string worn = "";

    public Look(string file)
    {
        this.file = file;
        JsonObject? o = null;
        try { o = JsonNode.Parse(File.ReadAllText(file)) as JsonObject; } catch (Exception e) when (e is IOException or System.Text.Json.JsonException or UnauthorizedAccessException) { }
        kept = o ?? [];
    }

    string Get(string k, string usual) => kept[k] is JsonValue v && v.TryGetValue<string>(out var s) ? s : usual;
    public void Set(string k, string v)
    {
        kept[k] = v;
        try { File.WriteAllText(file, kept.ToJsonString()); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        Changed();
    }
    /// <summary>system, light or dark</summary>
    public string Theme => Get("theme", "system");
    /// <summary>windows, string or wall</summary>
    public string Accent => Get("accent", "windows");
    /// <summary>From when to when the day goes, for the free time.</summary>
    public (int From, int To) Day => Free.Day(Get("day", ""));
    /// <summary>x,y,width,height</summary>
    public string Place { get => Get("place", ""); set { if (value != Place) Set("place", value); } }

    public void Dress(Application a) { app = a; Wear(); }

    public void Changed()
    {
        Wear();
        if (App.Window is not { Content: FrameworkElement root } window) return;
        root.RequestedTheme = Theme switch { "light" => ElementTheme.Light, "dark" => ElementTheme.Dark, _ => ElementTheme.Default };
        window.AppWindow.TitleBar.PreferredTheme = Theme switch { "light" => TitleBarTheme.Light, "dark" => TitleBarTheme.Dark, _ => TitleBarTheme.UseDefaultAppMode };
    }

    // The brushes that Windows paints with the accent, and how strong each is.
    static readonly (string Name, double Alpha)[] fills = [("AccentFillColorDefaultBrush", 1), ("AccentFillColorSecondaryBrush", .9), ("AccentFillColorTertiaryBrush", .8)];
    static readonly string[] words = ["AccentTextFillColorPrimaryBrush", "AccentTextFillColorSecondaryBrush", "AccentTextFillColorTertiaryBrush"];

    /// <summary>Gives Windows' own accent brushes another colour; everything that is painted with them follows at once.</summary>
    void Wear()
    {
        var hex = Accent switch { "string" => Tint.String, "wall" => Tint.OfWall(App.Engine.Board.Look), _ => "" };
        if (hex == worn) return;
        worn = hex;
        var ui = new Windows.UI.ViewManagement.UISettings();
        Color Own(Windows.UI.ViewManagement.UIColorType t) => ui.GetColorValue(t);
        foreach (var dark in new[] { false, true })
        {
            Color fill, text;
            if (hex == "")
            {
                fill = Own(dark ? Windows.UI.ViewManagement.UIColorType.AccentLight2 : Windows.UI.ViewManagement.UIColorType.AccentDark1);
                text = Own(dark ? Windows.UI.ViewManagement.UIColorType.AccentLight3 : Windows.UI.ViewManagement.UIColorType.AccentDark2);
            }
            else
            {
                // On a light page the accent carries white words, on a dark one black words: 4.5 to 1 in both.
                var c = Tint.Until(hex, dark ? Tint.White : Tint.Black, dark ? Tint.Black : Tint.White);
                fill = Of(c);
                text = Of(Tint.Until(c, dark ? Tint.White : Tint.Black, dark ? "323232" : "F3F3F3"));
            }
            foreach (var d in Dictionaries(app.Resources, dark ? "Default" : "Light"))
            {
                foreach (var (name, alpha) in fills) if (d.TryGetValue(name, out var b) && b is SolidColorBrush s) { s.Color = fill; s.Opacity = alpha; }
                foreach (var name in words) if (d.TryGetValue(name, out var b) && b is SolidColorBrush s) s.Color = text;
            }
        }
    }
    static IEnumerable<ResourceDictionary> Dictionaries(ResourceDictionary all, string theme)
    {
        if (all.ThemeDictionaries.TryGetValue(theme, out var t) && t is ResourceDictionary d) yield return d;
        foreach (var m in all.MergedDictionaries) foreach (var x in Dictionaries(m, theme)) yield return x;
    }
    static Color Of(string hex) { var c = Convert.FromHexString(hex); return Color.FromArgb(255, c[0], c[1], c[2]); }
}
