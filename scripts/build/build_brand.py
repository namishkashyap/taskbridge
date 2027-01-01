#!/usr/bin/env python3
"""
Draw every logo and icon file of Task String and String Wall from one drawing.

  python3 scripts/build/build_brand.py [--font Lexend-VariableFont_wght.ttf] [--wall "<String Wall folder>"]

Writes brand/ (logos), web/icons/, android/res/, the pictures of the desktop apps and packaging/windows/wizard.bmp. Needs
Pillow; --font also needs fontTools and makes the word marks: Lexend SemiBold, or the variable Lexend, which also makes
web/fonts/lexend.woff2 (needs brotli; SIL Open Font License 1.1).
"""
import argparse
import os

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RED, PAPER, BRASS, INK, LINEN = "#8E2F2A", "#FFFDF8", "#F0B567", "#24211D", "#ECE7DD"
# The mark is a page of a calendar with its day ticked off. On a 512 grid: page, its head, the two rings, the tick.
PAGE, ROUND, HEAD = (80, 104, 432, 436), 64, 196
RINGS, RING = (176, 336), (64, 148)
TICK = ((174, 318), (232, 376), (340, 264))
# In one colour the page is a line instead (stamps, the menu bar, notifications).
LINE, LINE_TICK, LINE_RING = (100, 124, 412, 416), ((184, 280), (238, 334), (330, 236)), (72, 172)
WIDE, WALL_K = 46, .86      # the tick; String Wall's page is smaller, so that its strings can be seen


def stroke(d, pts, r, color):
    for a, b in zip(pts, pts[1:]):
        d.line((a, b), fill=color, width=round(r * 2))
    for x, y in pts:
        d.ellipse((x - r, y - r, x + r, y + r), fill=color)


def page(d, k, dx, dy, ground, ring, tick, small=False, strings=None):
    """ground: the colour of the page. small: tiny icons get a stronger tick."""
    at = lambda *v: [v[i] * k + (dy if i % 2 else dx) for i in range(len(v))]
    wide, r = (60 if small else WIDE) * k / 2, 23 if small else 18
    d.rounded_rectangle(at(*PAGE), ROUND * k, fill=BRASS)
    d.rounded_rectangle(at(PAGE[0], HEAD, PAGE[2], PAGE[3]), ROUND * k, fill=ground)
    d.rectangle(at(PAGE[0], HEAD, PAGE[2], HEAD + ROUND * 1.5), fill=ground)
    for x in RINGS:
        if strings:
            d.rectangle((dx + (x - 11) * k, 0, dx + (x + 11) * k, dy + RING[1] * k - r * k), fill=strings)
        d.rounded_rectangle(at(x - r, RING[0], x + r, RING[1]), r * k, fill=ring)
    stroke(d, [tuple(at(*p)) for p in TICK], wide, tick)


def one_colour(size, color, wide=40):
    n = size * 8
    img, k = Image.new("RGBA", (n, n), (0, 0, 0, 0)), n / 400       # closer to the edge than in a tile
    d, at = ImageDraw.Draw(img), lambda *v: [(c - 56) * k for c in v]
    w = wide / 2
    d.rounded_rectangle(at(LINE[0] - w, LINE[1] - w, LINE[2] + w, LINE[3] + w), (ROUND + w) * k, outline=color, width=round(wide * k))
    for x in RINGS:
        d.rounded_rectangle(at(x - w, LINE_RING[0], x + w, LINE_RING[1]), w * k, fill=color)
    stroke(d, [tuple(at(*p)) for p in LINE_TICK], w * k, color)
    return img.resize((size, size), Image.LANCZOS)


def icon(size, corner=.22, mark="task", inside=1.0, margin=0):
    """corner: 0 is a full square (the system cuts it), .5 a circle. inside: how large the page is. margin: free room around the tile."""
    s, over = size, 8 if size < 300 else 4
    n = s * over
    img = Image.new("RGBA", (n, n), RED if mark == "task" else LINEN)
    d, small = ImageDraw.Draw(img), size <= 32
    if mark == "task":
        k = n / 512 * inside
        page(d, k, (n - 512 * k) / 2, (n - 500 * k) / 2 if inside < 1 else 0, PAPER, PAPER, RED, small)
    else:
        k = n / 512 * WALL_K
        page(d, k, (n - 512 * k) / 2, n * .1, RED, RED, PAPER, small, strings=RED)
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


def points(p):
    return "M%d %dL%d %dL%d %d" % (p[0] + p[1] + p[2])


def mark_svg(ground, ring, tick):
    x0, y0, x1, y1 = PAGE
    r = ROUND
    return ('<path d="M%d %dH%dV%da%d %d 0 0 1-%d %dH%da%d %d 0 0 1-%d-%dZ" fill="%s"/>' % (x0, HEAD, x1, y1 - r, r, r, r, r, x0 + r, r, r, r, r, ground)
            + '<path d="M%d %dV%da%d %d 0 0 1 %d-%dH%da%d %d 0 0 1 %d %dV%dZ" fill="%s"/>' % (x0, HEAD, y0 + r, r, r, r, r, x1 - r, r, r, r, r, HEAD, BRASS)
            + "".join('<rect x="%d" y="%d" width="36" height="%d" rx="18" fill="%s"/>' % (x - 18, RING[0], RING[1] - RING[0], ring) for x in RINGS)
            + '<path d="%s" fill="none" stroke="%s" stroke-width="%d" stroke-linecap="round" stroke-linejoin="round"/>' % (points(TICK), tick, WIDE))


def line_svg(color):
    x0, y0, x1, y1 = LINE
    return ('<g fill="none" stroke="%s" stroke-width="40" stroke-linecap="round" stroke-linejoin="round"><rect x="%d" y="%d" width="%d" height="%d" rx="%d"/><path d="%s%s"/></g>'
            % (color, x0, y0, x1 - x0, y1 - y0, ROUND, "".join("M%d %dV%d" % (x, LINE_RING[0] + 20, LINE_RING[1] - 20) for x in RINGS), points(LINE_TICK)))


def tile(ground, body):
    return ('<clipPath id="c"><rect width="512" height="512" rx="112"/></clipPath><g clip-path="url(#c)">'
            '<rect width="512" height="512" fill="%s"/>%s</g>' % (ground, body))


TASK = tile(RED, mark_svg(PAPER, PAPER, RED))
WALL = tile(LINEN, '<g transform="translate(%.1f 51.2) scale(%s)"><path d="M176 -70V100M336 -70V100" stroke="%s" stroke-width="22"/>%s</g>' % (256 * (1 - WALL_K), WALL_K, RED, mark_svg(RED, RED, PAPER)))


def android_mark(mono):
    """The same drawing for Android, on the 108 dp field of which the phone shows the middle. It keeps clear of a round cut."""
    x0, y0, x1, y1 = PAGE
    head = """<?xml version="1.0" encoding="utf-8"?>
<!-- The mark of the app, drawn by scripts/build/build_brand.py. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="%ddp" android:height="%ddp"
    android:viewportWidth="%d" android:viewportHeight="%d">
    <group android:translateX="%.1f" android:translateY="%.1f">
"""
    line = '        <path android:strokeColor="%s" android:strokeWidth="%d" android:strokeLineCap="round" android:strokeLineJoin="round" android:pathData="%s" />\n'
    full = '        <path android:fillColor="%s" android:pathData="%s" />\n'
    box = lambda a, b, c, e, r: "M%d,%dH%da%d,%d 0,0 1,%d,%dV%da%d,%d 0,0 1,-%d,%dH%da%d,%d 0,0 1,-%d,-%dV%da%d,%d 0,0 1,%d,-%dZ" % (
        a + r, b, c - r, r, r, r, r, e - r, r, r, r, r, a + r, r, r, r, r, b + r, r, r, r, r)
    if mono:
        x0, y0, x1, y1 = LINE
        body = (line % ("#FFFFFFFF", 40, box(x0, y0, x1, y1, ROUND)) + line % ("#FFFFFFFF", 40, "".join("M%d,%dV%d" % (x, LINE_RING[0] + 20, LINE_RING[1] - 20) for x in RINGS))
                + line % ("#FFFFFFFF", 40, points(LINE_TICK)))
    else:
        r = ROUND
        body = (full % (PAPER, box(x0, y0, x1, y1, r)) + full % (BRASS, "M%d,%dV%da%d,%d 0,0 1,%d,-%dH%da%d,%d 0,0 1,%d,%dV%dZ" % (x0, HEAD, y0 + r, r, r, r, r, x1 - r, r, r, r, r, HEAD))
                + line % (PAPER, 36, "".join("M%d,%dV%d" % (x, RING[0] + 18, RING[1] - 18) for x in RINGS)) + line % (RED, WIDE, points(TICK)))
    tail = "    </group>\n</vector>\n"
    if mono == "small":
        return head % (24, 24, 400, 400, -56, -56) + body + tail
    return head % (108, 108, 900, 900, 194, 194 + 6) + body + tail


def put(path, data):
    path = os.path.join(ROOT, path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if isinstance(data, str):
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            f.write(data)
    else:
        data.save(path, optimize=True)


def words(font_path):
    """The names as outlines, so the logos look the same where Lexend is not installed."""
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
    for name, file, art in (("Task String", "task-string", TASK), ("String Wall", "string-wall", WALL)):
        d, end = outline(name, 620, 338)
        for tone, ink in (("on-light", INK), ("on-dark", "#F3ECE2")):
            put("brand/%s-logo-%s.svg" % (file, tone), svg(art + '<path d="%s" fill="%s"/>' % (d, ink), "0 0 %d 512" % (end + 10)))
    if "fvar" not in TTFont(font_path):
        return
    o = subset.Options(flavor="woff2", layout_features=["kern", "liga", "tnum", "mark", "ccmp", "locl"])
    f = subset.load_font(font_path, o)
    s = subset.Subsetter(o)
    s.populate(unicodes=list(range(0x20, 0x17F)) + [0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x20AC, 0x20B9, 0xB7])
    s.subset(f)
    out = os.path.join(ROOT, "web", "fonts", "lexend.woff2")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    subset.save_font(f, out, o)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--font")
    ap.add_argument("--wall")
    a = ap.parse_args()
    put("web/icons/icon.svg", svg(TASK))
    put("docs/images/logo.svg", svg(TASK))
    put("brand/task-string-icon.svg", svg(TASK))
    put("brand/string-wall-icon.svg", svg(WALL))
    put("brand/task-string-mark-red.svg", svg(mark_svg(RED, RED, PAPER)))
    put("brand/task-string-mark-page.svg", svg(mark_svg(PAPER, PAPER, RED)))       # on the red of the brand
    put("brand/task-string-mark-black.svg", svg(line_svg("#000")))
    put("brand/task-string-mark-white.svg", svg(line_svg("#fff")))
    put("android/res/drawable/ic_mark.xml", android_mark(False))
    put("android/res/drawable/ic_mark_mono.xml", android_mark(True))
    put("android/res/drawable/ic_stat.xml", android_mark("small"))
    put("desktop/Mac/Assets/TaskString.png", icon(192))
    put("desktop/Windows/Assets/TaskString.png", icon(192))
    put("desktop/Mac/Assets/menubar.png", one_colour(44, "#000"))
    mac = {n: icon(n, margin=.098) for n in (32, 64, 128, 256, 512, 1024)}      # macOS icons keep room for their shadow
    mac[1024].save(os.path.join(ROOT, "desktop", "Mac", "TaskString.icns"), append_images=[mac[n] for n in (32, 64, 128, 256, 512)])
    put("brand/task-string-icon-1024.png", icon(1024))
    put("brand/string-wall-icon-1024.png", icon(1024, mark="wall"))
    for name, size, corner in (("icon-192", 192, .22), ("icon-512", 512, .22), ("maskable-512", 512, 0), ("apple-touch-icon", 180, 0)):
        put("web/icons/%s.png" % name, icon(size, corner, inside=.84 if name.startswith("mask") else 1.0))
    for dpi, size in (("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)):
        put("android/res/mipmap-%s/ic_launcher.png" % dpi, icon(size))

    def ico(path, mark):
        all_ = [icon(n, mark=mark) for n in (256, 128, 64, 48, 32, 24, 16)]
        all_[0].save(path, format="ICO", sizes=[i.size for i in all_], append_images=all_[1:])
    ico(os.path.join(ROOT, "web", "icons", "taskbridge.ico"), "task")
    ico(os.path.join(ROOT, "desktop", "Windows", "Assets", "TaskString.ico"), "task")
    if a.wall:
        ico(os.path.join(a.wall, "app.ico"), "wall")
    w = Image.new("RGB", (164 * 4, 314 * 4), RED)       # the picture beside the installer's first page
    page(ImageDraw.Draw(w), 1.12, 41, 620, PAPER, PAPER, RED, strings=PAPER)
    w.resize((164, 314), Image.LANCZOS).save(os.path.join(ROOT, "packaging", "windows", "wizard.bmp"))
    if a.font:
        words(a.font)


if __name__ == "__main__":
    main()
