namespace TaskString.Core;

/// <summary>Makes an accent colour readable. Colours are six hex digits.</summary>
public static class Tint
{
    public const string String = "8E2F2A", Black = "000000", White = "FFFFFF";

    /// <summary>The wall's strong colour is its own; where that is nearly grey its accent says more.</summary>
    public static string OfWall(WallLook? l) => l is not { Colors.Count: 6 } ? "" : Grey(l.Colors[3]) ? l.Colors[5] : l.Colors[3];

    /// <summary>The colour, moved toward another until the words on it (or it on that ground) have 4.6 to 1.</summary>
    public static string Until(string c, string toward, string against)
    {
        for (var t = 0.0; t < 1; t += .05) { var m = Mix(c, toward, t); if (Ratio(m, against) >= 4.6) return m; }
        return toward;
    }

    static byte[] Rgb(string h) => Convert.FromHexString(h);
    static bool Grey(string h) { var c = Rgb(h); return c.Max() - c.Min() < 40; }
    static string Mix(string a, string b, double t) => Convert.ToHexString([.. Rgb(a).Zip(Rgb(b), (x, y) => (byte)(x + (y - x) * t))]);
    public static double Ratio(string a, string b)
    {
        static double L(string h) { var p = Rgb(h).Select(v => v / 255.0).Select(x => x <= .03928 ? x / 12.92 : Math.Pow((x + .055) / 1.055, 2.4)).ToArray(); return .2126 * p[0] + .7152 * p[1] + .0722 * p[2]; }
        double x = L(a), y = L(b);
        return (Math.Max(x, y) + .05) / (Math.Min(x, y) + .05);
    }
}
