#!/usr/bin/env python3
"""
Draw every logo and icon file of Task String from one drawing.

  python3 scripts/build/build_brand.py [--font Lexend-VariableFont_wght.ttf]

Writes brand/ (logos), web/icons/, android/res/, the pictures of the desktop apps and packaging/windows/wizard.bmp. Needs
Pillow; --font also needs fontTools and makes the word marks: Lexend SemiBold, or the variable Lexend, which also makes
web/fonts/lexend.woff2 (needs brotli; SIL Open Font License 1.1).
"""
import argparse
import os

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RED, PAPER, INK = "#8E2F2A", "#FFFDF8", "#24211D"
# The mark is one string that crosses itself once: a tick with a loop in its corner. Start, then curves; on a 100 grid.
LOOP = ((10, 36), (26, 38, 42, 50, 54, 66), (64, 80, 56, 92, 43, 90), (29, 88, 26, 74, 37, 64), (54, 50, 70, 32, 90, 12))
WIDE, MIDDLE = 11, (50, 51.2)
FILL = .74                  # how much of the tile it takes


def loop(k, x, y):
    """The string with its middle at x, y; one unit of its grid is k wide."""
    at = lambda v: [round((c - MIDDLE[i % 2]) * k + (y if i % 2 else x), 1) for i, c in enumerate(v)]
    return [at(p) for p in LOOP]


def draw(d, k, x, y, color, wide=WIDE):
    """A round brush along the string, in small steps."""
    p = loop(k, x, y)
    a, r = p[0], wide * k / 2
    for c in p[1:]:
        for i in range(401):
            t, u = i / 400, 1 - i / 400
            px, py = (u ** 3 * a[j] + 3 * u * u * t * c[j] + 3 * u * t * t * c[j + 2] + t ** 3 * c[j + 4] for j in (0, 1))
            d.ellipse((px - r, py - r, px + r, py + r), fill=color)
        a = c[4:]


def one_colour(size, color):
    n = size * 8
    img = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    draw(ImageDraw.Draw(img), n / 100, n / 2, n / 2, color)
    return img.resize((size, size), Image.LANCZOS)


def icon(size, corner=.22, inside=1.0, margin=0):
    """corner: 0 is a full square (the system cuts it), .5 a circle. inside: how large the mark is. margin: free room around the tile."""
    s, over = size, 8 if size < 300 else 4
    n = s * over
    img, small = Image.new("RGBA", (n, n), RED), size <= 32        # tiny icons fill more of the tile
    draw(ImageDraw.Draw(img), n / 100 * (.84 if small else FILL) * inside, n / 2, n / 2, PAPER)
    if corner:
        m = Image.new("L", (n, n), 0)
        ImageDraw.Draw(m).rounded_rectangle((0, 0, n - 1, n - 1), n * corner, fill=255)
        img.putalpha(m)
    if margin:
        tile_, img = img.resize((round(n * (1 - 2 * margin)),) * 2, Image.LANCZOS), Image.new("RGBA", (n, n), (0, 0, 0, 0))
        img.paste(tile_, (round(n * margin),) * 2)
    return img.resize((s, s), Image.LANCZOS)


def svg(body, box="0 0 512 512"):
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s">%s</svg>\n' % (box, body)


def path(k=5.12 * FILL, x=256, y=256):
    p = loop(k, x, y)
    return "M%g %g" % tuple(p[0]) + "".join("C%g %g %g %g %g %g" % tuple(c) for c in p[1:])


def mark_svg(color, k=5.12 * FILL):
    return '<path d="%s" fill="none" stroke="%s" stroke-width="%.1f" stroke-linecap="round" stroke-linejoin="round"/>' % (path(k), color, WIDE * k)


TASK = '<rect width="512" height="512" rx="112" fill="%s"/>%s' % (RED, mark_svg(PAPER))


def android_mark(size, field, k, color):
    """The same drawing for Android. The launcher shows the middle of its 108 dp field and may cut it round."""
    return """<?xml version="1.0" encoding="utf-8"?>
<!-- The mark of the app, drawn by scripts/build/build_brand.py. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="%ddp" android:height="%ddp"
    android:viewportWidth="%d" android:viewportHeight="%d">
    <path android:strokeColor="%s" android:strokeWidth="%.1f" android:strokeLineCap="round" android:strokeLineJoin="round" android:pathData="%s" />
</vector>
""" % (size, size, field, field, color, WIDE * k, path(k, field / 2, field / 2))


def put(path, data):
    path = os.path.join(ROOT, path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if isinstance(data, str):
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            f.write(data)
    else:
        data.save(path, optimize=True)


def words(font_path):
    """The name as outlines, so the logos look the same where Lexend is not installed."""
    from fontTools.pens.svgPathPen import SVGPathPen
    from fontTools.pens.transformPen import TransformPen
    from fontTools import subset
    from fontTools.ttLib import TTFont
    from fontTools.varLib.instancer import instantiateVariableFont
    whole = TTFont(font_path)
    f = instantiateVariableFont(whole, {"wght": 600}) if "fvar" in whole else whole        # or already the SemiBold
    glyphs, cmap, upm = f.getGlyphSet(), f.getBestCmap(), f["head"].unitsPerEm
    k = 230 / upm

    def outline(text, x, y):
        pen = SVGPathPen(glyphs, lambda v: ("%.1f" % v).rstrip("0").rstrip("."))
        for c in text:
            g = glyphs[cmap[ord(c)]]
            g.draw(TransformPen(pen, (k, 0, 0, -k, x, y)))
            x += (g.width - upm * .012) * k
        return pen.getCommands(), x
    d, end = outline("Task String", 620, 338)
    for tone, ink in (("on-light", INK), ("on-dark", "#F3ECE2")):
        put("brand/task-string-logo-%s.svg" % tone, svg(TASK + '<path d="%s" fill="%s"/>' % (d, ink), "0 0 %d 512" % (end + 10)))
    out = os.path.join(ROOT, "web", "fonts", "lexend.woff2")
    if "fvar" not in TTFont(font_path) or os.path.abspath(font_path) == out:
        return
    o = subset.Options(flavor="woff2", layout_features=["kern", "liga", "tnum", "mark", "ccmp", "locl"])
    f = subset.load_font(font_path, o)
    s = subset.Subsetter(o)
    s.populate(unicodes=list(range(0x20, 0x17F)) + [0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x20AC, 0x20B9, 0xB7])
    s.subset(f)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    subset.save_font(f, out, o)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--font")
    a = ap.parse_args()
    put("web/icons/icon.svg", svg(TASK))
    put("docs/images/logo.svg", svg(TASK))
    put("brand/task-string-icon.svg", svg(TASK))
    put("brand/task-string-mark-red.svg", svg(mark_svg(RED, 5)))
    put("brand/task-string-mark-page.svg", svg(mark_svg(PAPER, 5)))       # on the red of the brand
    put("brand/task-string-mark-black.svg", svg(mark_svg("#000", 5)))
    put("brand/task-string-mark-white.svg", svg(mark_svg("#fff", 5)))
    put("android/res/drawable/ic_mark.xml", android_mark(108, 900, 4, PAPER))
    put("android/res/drawable/ic_mark_mono.xml", android_mark(108, 900, 4, "#FFFFFFFF"))
    put("android/res/drawable/ic_stat.xml", android_mark(24, 400, 3.9, "#FFFFFFFF"))
    put("desktop/Mac/Assets/TaskString.png", icon(192))
    put("desktop/Windows/Assets/TaskString.png", icon(192))
    put("desktop/Mac/Assets/menubar.png", one_colour(44, "#000"))
    mac = {n: icon(n, margin=.098) for n in (32, 64, 128, 256, 512, 1024)}      # macOS icons keep room for their shadow
    mac[1024].save(os.path.join(ROOT, "desktop", "Mac", "TaskString.icns"), append_images=[mac[n] for n in (32, 64, 128, 256, 512)])
    put("brand/task-string-icon-1024.png", icon(1024))
    for name, size, corner in (("icon-192", 192, .22), ("icon-512", 512, .22), ("maskable-512", 512, 0), ("apple-touch-icon", 180, 0)):
        put("web/icons/%s.png" % name, icon(size, corner, inside=.84 if name.startswith("mask") else 1.0))
    for dpi, size in (("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)):
        put("android/res/mipmap-%s/ic_launcher.png" % dpi, icon(size))

    all_ = [icon(n) for n in (256, 128, 64, 48, 32, 24, 16)]
    for path_ in ("web/icons/taskbridge.ico", "desktop/Windows/Assets/TaskString.ico"):
        all_[0].save(os.path.join(ROOT, path_), format="ICO", sizes=[i.size for i in all_], append_images=all_[1:])
    w = Image.new("RGB", (164 * 4, 314 * 4), RED)       # the picture beside the installer's first page
    draw(ImageDraw.Draw(w), 4.4, 328, 628, PAPER)
    w.resize((164, 314), Image.LANCZOS).save(os.path.join(ROOT, "packaging", "windows", "wizard.bmp"))
    if a.font:
        words(a.font)


if __name__ == "__main__":
    main()
