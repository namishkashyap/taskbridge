using System.Text.Json.Nodes;
using Avalonia;
using Avalonia.Media;
using Avalonia.Styling;
using Avalonia.Themes.Fluent;
using TaskString.Core;

namespace TaskString.Mac;

/// <summary>Light or dark, the accent colour, and a few things this window remembers. Kept beside the tasks.</summary>
sealed class Look
{
    readonly string file;
    readonly JsonObject kept;
    public Look(string file)
    {
        this.file = file;
        JsonObject? o = null;
        try { o = JsonNode.Parse(File.ReadAllText(file)) as JsonObject; } catch (Exception e) when (e is IOException or System.Text.Json.JsonException or UnauthorizedAccessException) { }
        kept = o ?? [];
        Application.Current!.PlatformSettings!.ColorValuesChanged += (_, _) => Wear();
    }
    public string this[string name]
    {
        get => kept[name] is JsonValue v && v.TryGetValue<string>(out var s) ? s : "";
        set
        {
            if (this[name] == value) return;
            kept[name] = value;
            try { File.WriteAllText(file, kept.ToJsonString()); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
            if (name is "theme" or "accent") Wear();
        }
    }
    public string Theme => this["theme"] is { Length: > 0 } t ? t : "system";
    /// <summary>system, string or wall</summary>
    public string Accent => this["accent"] is { Length: > 0 } t ? t : "string";

    public void Wear()
    {
        var app = Application.Current!;
        app.RequestedThemeVariant = Theme switch { "light" => ThemeVariant.Light, "dark" => ThemeVariant.Dark, _ => ThemeVariant.Default };
        var own = app.PlatformSettings!.GetColorValues().AccentColor1;
        var hex = Accent switch { "system" => $"{own.R:X2}{own.G:X2}{own.B:X2}", "wall" when Tint.OfWall(App.Engine.Board.Look) is { Length: > 0 } w => w, _ => Tint.String };
        // Buttons carry white words in both themes here; the accent as text has to be read on the page and on a box.
        var fill = Tint.Until(hex, Tint.Black, Tint.White);
        foreach (var p in ((FluentTheme)app.Styles[0]).Palettes.Values) p.Accent = Of(fill);
        app.Resources["Accent"] = new SolidColorBrush(Of(fill));
        var dark = app.ActualThemeVariant == ThemeVariant.Dark;
        app.Resources["AccentInk"] = new SolidColorBrush(Of(Tint.Until(hex, dark ? Tint.White : Tint.Black, dark ? "333333" : "ECECEC")));
    }
    static Color Of(string hex) => Color.Parse("#" + hex);
}
