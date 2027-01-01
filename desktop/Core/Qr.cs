using System.Text;

namespace TaskString.Core;

/// <summary>A QR code for a link: byte mode, error level M, versions 1 to 10 (up to 213 letters).</summary>
public static class Qr
{
    // per version: error bytes per block, blocks of the first kind, data bytes in them, blocks of the second kind (one byte more)
    static readonly int[][] Blocks = [[10, 1, 16, 0], [16, 1, 28, 0], [26, 1, 44, 0], [18, 2, 32, 0], [24, 2, 43, 0], [16, 4, 27, 0], [18, 4, 31, 0], [22, 2, 38, 2], [22, 3, 36, 2], [26, 4, 43, 1]];
    static readonly int[][] Marks = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
    static readonly byte[] Exp = new byte[512], Log = new byte[256];

    static Qr()
    {
        var x = 1;
        for (var i = 0; i < 255; i++) { Exp[i] = Exp[i + 255] = (byte)x; Log[x] = (byte)i; x <<= 1; if (x > 255) x ^= 0x11D; }
    }
    static byte Mul(int a, int b) => a == 0 || b == 0 ? (byte)0 : Exp[Log[a] + Log[b]];

    /// <summary>The squares, [row, column]; true is dark. There is no margin around them. Any of the 8 masks can be
    /// read; without one it takes the one that reads best.</summary>
    public static bool[,] Make(string text, int? only = null)
    {
        var bytes = Encoding.UTF8.GetBytes(text);
        var v = 1;
        while (v <= 10 && bytes.Length * 8 + 4 + (v > 9 ? 16 : 8) > Data(v) * 8) v++;
        if (v > 10) throw new ArgumentException("Too long for a QR code", nameof(text));
        var words = Words(bytes, v);
        if (only is { } one) return Draw(v, words, one);
        bool[,]? best = null;
        var least = int.MaxValue;
        for (var mask = 0; mask < 8; mask++)
        {
            var m = Draw(v, words, mask);
            var p = Penalty(m);
            if (p < least) { least = p; best = m; }
        }
        return best!;
    }
    static int Data(int v) { var b = Blocks[v - 1]; return b[1] * b[2] + b[3] * (b[2] + 1); }

    static byte[] Words(byte[] bytes, int v)
    {
        List<bool> bits = [];
        void Add(int value, int n) { for (var i = n - 1; i >= 0; i--) bits.Add((value >> i & 1) == 1); }
        var size = Data(v);
        Add(4, 4); Add(bytes.Length, v > 9 ? 16 : 8);
        foreach (var b in bytes) Add(b, 8);
        for (var i = 0; i < 4 && bits.Count < size * 8; i++) bits.Add(false);
        while (bits.Count % 8 != 0) bits.Add(false);
        for (var pad = 0xEC; bits.Count < size * 8; pad ^= 0xEC ^ 0x11) Add(pad, 8);
        var all = new byte[size];
        for (var i = 0; i < bits.Count; i++) if (bits[i]) all[i / 8] |= (byte)(128 >> i % 8);

        var k = Blocks[v - 1];
        var gen = new byte[] { 1 };
        for (var i = 0; i < k[0]; i++)
        {
            var g = new byte[gen.Length + 1];
            for (var j = 0; j < gen.Length; j++) { g[j] ^= gen[j]; g[j + 1] ^= Mul(gen[j], Exp[i]); }
            gen = g;
        }
        List<byte[]> data = [], check = [];
        for (int i = 0, at = 0; i < k[1] + k[3]; i++)
        {
            var n = k[2] + (i < k[1] ? 0 : 1);
            var block = all[at..(at += n)];
            var rest = new byte[n + k[0]];
            block.CopyTo(rest, 0);
            for (var a = 0; a < n; a++) { var f = rest[a]; if (f != 0) for (var j = 0; j < gen.Length; j++) rest[a + j] ^= Mul(gen[j], f); }
            data.Add(block); check.Add(rest[n..]);
        }
        List<byte> res = [];
        for (var i = 0; i <= k[2]; i++) foreach (var d in data) if (i < d.Length) res.Add(d[i]);
        for (var i = 0; i < k[0]; i++) foreach (var c in check) res.Add(c[i]);
        return [.. res];
    }

    static bool[,] Draw(int v, byte[] words, int mask)
    {
        var n = 17 + 4 * v;
        bool[,] m = new bool[n, n], fix = new bool[n, n];
        void Set(int r, int c, bool on) { if (r >= 0 && c >= 0 && r < n && c < n) { m[r, c] = on; fix[r, c] = true; } }
        void Eye(int r, int c)
        {
            for (var y = -4; y <= 4; y++) for (var x = -4; x <= 4; x++) { var d = Math.Max(Math.Abs(x), Math.Abs(y)); Set(r + y, c + x, d is not (2 or 4)); }
        }
        for (var i = 0; i < n; i++) { Set(6, i, i % 2 == 0); Set(i, 6, i % 2 == 0); }
        foreach (var r in Marks[v - 1]) foreach (var c in Marks[v - 1])
        {
            if (r == 6 && c == 6 || r == 6 && c == n - 7 || r == n - 7 && c == 6) continue;
            for (var y = -2; y <= 2; y++) for (var x = -2; x <= 2; x++) Set(r + y, c + x, Math.Max(Math.Abs(x), Math.Abs(y)) != 1);
        }
        Eye(3, 3); Eye(3, n - 4); Eye(n - 4, 3);

        var f = mask << 10;                         // error level M is 00
        for (var i = 14; i >= 10; i--) if ((f >> i & 1) != 0) f ^= 0x537 << (i - 10);
        f = (mask << 10 | f) ^ 0x5412;
        for (var i = 0; i < 15; i++)
        {
            var on = (f >> i & 1) == 1;
            if (i < 6) Set(i, 8, on); else if (i < 8) Set(i + 1, 8, on); else if (i == 8) Set(8, 7, on); else Set(8, 14 - i, on);
            if (i < 8) Set(8, n - 1 - i, on); else Set(n - 15 + i, 8, on);
        }
        Set(n - 8, 8, true);
        if (v >= 7)
        {
            var w = v << 12;
            for (var i = 17; i >= 12; i--) if ((w >> i & 1) != 0) w ^= 0x1F25 << (i - 12);
            w |= v << 12;
            for (var i = 0; i < 18; i++) { var on = (w >> i & 1) == 1; Set(i / 3, n - 11 + i % 3, on); Set(n - 11 + i % 3, i / 3, on); }
        }
        var bit = 0;
        for (var c = n - 1; c > 0; c -= 2)
        {
            if (c == 6) c--;
            for (var i = 0; i < n; i++) for (var s = 0; s < 2; s++)
            {
                int x = c - s, y = ((c + 1) & 2) == 0 ? n - 1 - i : i;
                if (fix[y, x]) continue;
                var on = bit < words.Length * 8 && (words[bit / 8] >> (7 - bit % 8) & 1) == 1;
                bit++;
                m[y, x] = on ^ mask switch
                {
                    0 => (y + x) % 2 == 0, 1 => y % 2 == 0, 2 => x % 3 == 0, 3 => (y + x) % 3 == 0, 4 => (y / 2 + x / 3) % 2 == 0,
                    5 => y * x % 2 + y * x % 3 == 0, 6 => (y * x % 2 + y * x % 3) % 2 == 0, _ => ((y + x) % 2 + y * x % 3) % 2 == 0,
                };
            }
        }
        return m;
    }

    static int Penalty(bool[,] m)
    {
        int n = m.GetLength(0), p = 0, dark = 0;
        for (var turn = 0; turn < 2; turn++)
            for (var r = 0; r < n; r++)
            {
                var run = 0; var last = false; var seen = 0;
                for (var c = 0; c < n; c++)
                {
                    var on = turn == 0 ? m[r, c] : m[c, r];
                    if (turn == 0 && on) dark++;
                    run = c > 0 && on == last ? run + 1 : 1;
                    last = on;
                    if (run == 5) p += 3; else if (run > 5) p++;
                    seen = (seen << 1 | (on ? 1 : 0)) & 0x7FF;
                    if (c >= 10 && seen is 0x5D0 or 0x05D) p += 40;
                }
            }
        for (var r = 1; r < n; r++) for (var c = 1; c < n; c++) if (m[r, c] == m[r - 1, c] && m[r, c] == m[r, c - 1] && m[r, c] == m[r - 1, c - 1]) p += 3;
        return p + Math.Abs(dark * 20 - n * n * 10) / (n * n) * 10;
    }
}
