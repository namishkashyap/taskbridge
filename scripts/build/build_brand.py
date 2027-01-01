#!/usr/bin/env python3
"""
Draw every logo and icon file of Task String and String Wall from one drawing.

  python3 scripts/build/build_brand.py [--font Lexend-VariableFont_wght.ttf] [--wall "<String Wall folder>"]

Writes brand/ (logos), web/icons/, android/res/mipmap-*/ and packaging/windows/wizard.bmp. Needs Pillow; --font also
needs fontTools (with brotli) and makes the word marks and web/fonts/lexend.woff2 (Lexend, SIL Open Font License 1.1).
"""
import argparse
import os

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RED, PAPER, BRASS, INK, LINEN = "#8E2F2A", "#FFFDF8", "#F0B567", "#24211D", "#ECE7DD"
# The string: straight down from above the edge, one bend, and up again to the bead. On a 512 grid.
TOP, BEND, LOW, BEAD = (376, -140), ((376, 138), (376, 220), (314, 310), (240, 384)), (240, 384), (154, 296)
PATH = "M376 {top}V138C376 220 314 310 240 384L154 296"


def points():
    (x0, y0), (x1, y1), (x2, y2), (x3, y3) = BEND
    out = [TOP]
    for i in range(97):
        t = i / 96
        u = 1 - t
        out.append((u**3 * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t**3 * x3,
                    u**3 * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t**3 * y3))
    return out + [BEAD]


def thread(d, k, dx, dy, color, bead, wide, ball):
    r = wide * k / 2
    pts = [(dx + x * k, dy + y * k) for x, y in points()]
    for a, b in zip(pts, pts[1:]):      # round joints: a dot every half width
        n = max(1, int(max(abs(a[0] - b[0]), abs(a[1] - b[1])) / max(r / 6, .5)))
        for i in range(n + 1):
            x, y = a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n
            d.ellipse((x - r, y - r, x + r, y + r), fill=color)
    x, y, r = dx + BEAD[0] * k, dy + BEAD[1] * k, ball * k
    d.ellipse((x - r, y - r, x + r, y + r), fill=bead)


def icon(size, corner=.22, mark="task"):
    """corner: 0 is a full square (the system cuts it), .5 a circle."""
    s, over = size, 8 if size < 300 else 4
    n = s * over
    img = Image.new("RGBA", (n, n), RED if mark == "task" else LINEN)
    d = ImageDraw.Draw(img)
    k, small = n / 512, size <= 32      # tiny icons get a stronger string
    if mark == "task":
        thread(d, k, 0, 0, PAPER, BRASS, 58 if small else 40, 54 if small else 40)
    else:
        w = 15 if small else 9
        for x in (176, 336):
            d.rectangle(((x - w) * k, 0, (x + w) * k, 176 * k), fill=RED)
        d.rounded_rectangle((92 * k, 158 * k, 420 * k, 420 * k), 54 * k, fill=RED)
        r = 30 if small else 23
        for x in (176, 336):
            d.ellipse(((x - r) * k, (158 - r) * k, (x + r) * k, (158 + r) * k), fill=BRASS)
    if corner:
        m = Image.new("L", (n, n), 0)
        ImageDraw.Draw(m).rounded_rectangle((0, 0, n - 1, n - 1), n * corner, fill=255)
        img.putalpha(m)
    return img.resize((s, s), Image.LANCZOS)


def svg(body, box="0 0 512 512"):
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s">%s</svg>\n' % (box, body)


def mark_svg(line, bead, top=0):
    return ('<path d="%s" fill="none" stroke="%s" stroke-width="40" stroke-linecap="round" stroke-linejoin="round"/>'
            '<circle cx="154" cy="296" r="40" fill="%s"/>' % (PATH.format(top=top), line, bead))


def tile(ground, body):
    return ('<clipPath id="c"><rect width="512" height="512" rx="112"/></clipPath><g clip-path="url(#c)">'
            '<rect width="512" height="512" fill="%s"/>%s</g>' % (ground, body))


WALL = ('<path d="M176 -20V170M336 -20V170" stroke="{s}" stroke-width="18"/><rect x="92" y="158" width="328" height="262" rx="54" fill="{s}"/>'
        '<circle cx="176" cy="158" r="23" fill="{b}"/><circle cx="336" cy="158" r="23" fill="{b}"/>')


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
    f = instantiateVariableFont(TTFont(font_path), {"wght": 600})
    glyphs, cmap, upm = f.getGlyphSet(), f.getBestCmap(), f["head"].unitsPerEm
    k = 230 / upm

    def outline(text, x, y):
        pen = SVGPathPen(glyphs, lambda v: ("%.1f" % v).rstrip("0").rstrip("."))
        for c in text:
            g = glyphs[cmap[ord(c)]]
            g.draw(TransformPen(pen, (k, 0, 0, -k, x, y)))
            x += (g.width - upm * .012) * k
        return pen.getCommands(), x
    for name, file, art in (("Task String", "task-string", tile(RED, mark_svg(PAPER, BRASS, -40))),
                            ("String Wall", "string-wall", tile(LINEN, WALL.format(s=RED, b=BRASS)))):
        d, end = outline(name, 620, 338)
        for tone, ink in (("on-light", INK), ("on-dark", "#F3ECE2")):
            put("brand/%s-logo-%s.svg" % (file, tone), svg(art + '<path d="%s" fill="%s"/>' % (d, ink), "0 0 %d 512" % (end + 10)))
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
    task, wall = tile(RED, mark_svg(PAPER, BRASS, -40)), tile(LINEN, WALL.format(s=RED, b=BRASS))
    put("web/icons/icon.svg", svg(task))
    put("brand/task-string-icon.svg", svg(task))
    put("brand/string-wall-icon.svg", svg(wall))
    put("brand/task-string-mark-red.svg", svg(mark_svg(RED, "#B9771F")))
    put("brand/task-string-mark-black.svg", svg(mark_svg("#000", "#000")))
    put("brand/task-string-mark-white.svg", svg(mark_svg("#fff", "#fff")))
    put("brand/task-string-icon-1024.png", icon(1024))
    put("brand/string-wall-icon-1024.png", icon(1024, mark="wall"))
    for name, size, corner in (("icon-192", 192, .22), ("icon-512", 512, .22), ("maskable-512", 512, 0), ("apple-touch-icon", 180, 0)):
        put("web/icons/%s.png" % name, icon(size, corner))
    for dpi, size in (("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)):
        put("android/res/mipmap-%s/ic_launcher.png" % dpi, icon(size))

    def ico(path, mark):
        all_ = [icon(n, mark=mark) for n in (256, 128, 64, 48, 32, 24, 16)]
        all_[0].save(path, format="ICO", sizes=[i.size for i in all_], append_images=all_[1:])
    ico(os.path.join(ROOT, "web", "icons", "taskbridge.ico"), "task")
    if a.wall:
        ico(os.path.join(a.wall, "app.ico"), "wall")
    w = Image.new("RGB", (164 * 4, 314 * 4), RED)       # the picture beside the installer's first page
    thread(ImageDraw.Draw(w), 1.25, 20, 560, PAPER, BRASS, 40, 40)
    ImageDraw.Draw(w).rectangle((20 + 356 * 1.25, 0, 20 + 396 * 1.25, 600), fill=PAPER)
    w.resize((164, 314), Image.LANCZOS).save(os.path.join(ROOT, "packaging", "windows", "wizard.bmp"))
    if a.font:
        words(a.font)


if __name__ == "__main__":
    main()
