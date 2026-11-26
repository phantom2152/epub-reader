"""
Draw the book icon from scratch and export:
  - icon.svg (generated from shape data)
  - icon.png (1024x1024, drawn with Pillow)

Requirements:
    pip install pillow
"""

from PIL import Image, ImageDraw

SIZE = 1024  # output PNG size
VIEW = 64  # design grid (64x64 units)
SS = 4  # supersampling factor for smooth edges

BG_COLOR = "#4f46e5"
LEFT_PAGE_COLOR = "#ffffff"
RIGHT_PAGE_COLOR = "#e0e7ff"
SPINE_COLOR = "#4f46e5"
CORNER_RADIUS = 14
SPINE_WIDTH = 2

# Each page: start point, then segments ("C" = cubic bezier, "L" = line)
LEFT_PAGE = [
    (32, 19),
    ("C", (26, 16), (18, 16), (11, 18.5)),
    ("L", (11, 46)),
    ("C", (18, 43.5), (26, 43.5), (32, 47)),
]
RIGHT_PAGE = [
    (32, 19),
    ("C", (38, 16), (46, 16), (53, 18.5)),
    ("L", (53, 46)),
    ("C", (46, 43.5), (38, 43.5), (32, 47)),
]
SPINE = ((32, 19), (32, 47))


# ---------- Geometry helpers ----------


def cubic_bezier(p0, p1, p2, p3, steps=64):
    """Return points along a cubic bezier curve."""
    pts = []
    for i in range(1, steps + 1):
        t = i / steps
        mt = 1 - t
        x = mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0]
        y = mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1]
        pts.append((x, y))
    return pts


def path_to_points(path):
    """Turn path data into a list of polygon points."""
    current = path[0]
    points = [current]
    for seg in path[1:]:
        if seg[0] == "C":
            points += cubic_bezier(current, seg[1], seg[2], seg[3])
            current = seg[3]
        elif seg[0] == "L":
            points.append(seg[1])
            current = seg[1]
    return points


def path_to_svg_d(path):
    """Turn path data into an SVG 'd' attribute string."""
    fmt = lambda p: f"{p[0]:g} {p[1]:g}"
    d = f"M{fmt(path[0])}"
    for seg in path[1:]:
        if seg[0] == "C":
            d += f"C{fmt(seg[1])} {fmt(seg[2])} {fmt(seg[3])}"
        elif seg[0] == "L":
            d += f"L{fmt(seg[1])}"
    return d + "Z"


# ---------- SVG output ----------


def build_svg():
    (x1, y1), (x2, y2) = SPINE
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {VIEW} {VIEW}" width="{VIEW}" height="{VIEW}">
  <rect width="{VIEW}" height="{VIEW}" rx="{CORNER_RADIUS}" fill="{BG_COLOR}"/>
  <path d="{path_to_svg_d(LEFT_PAGE)}" fill="{LEFT_PAGE_COLOR}"/>
  <path d="{path_to_svg_d(RIGHT_PAGE)}" fill="{RIGHT_PAGE_COLOR}"/>
  <path d="M{x1} {y1}V{y2}" stroke="{SPINE_COLOR}" stroke-width="{SPINE_WIDTH}" stroke-linecap="round"/>
</svg>
"""


# ---------- PNG output ----------


def build_png():
    big = SIZE * SS
    scale = big / VIEW
    sc = lambda pts: [(x * scale, y * scale) for x, y in pts]

    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Background rounded square
    draw.rounded_rectangle(
        [0, 0, big - 1, big - 1],
        radius=CORNER_RADIUS * scale,
        fill=BG_COLOR,
    )

    # Pages
    draw.polygon(sc(path_to_points(LEFT_PAGE)), fill=LEFT_PAGE_COLOR)
    draw.polygon(sc(path_to_points(RIGHT_PAGE)), fill=RIGHT_PAGE_COLOR)

    # Spine with round caps
    (x1, y1), (x2, y2) = sc(SPINE)
    w = SPINE_WIDTH * scale
    draw.line([(x1, y1), (x2, y2)], fill=SPINE_COLOR, width=round(w))
    r = w / 2
    for cx, cy in [(x1, y1), (x2, y2)]:
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=SPINE_COLOR)

    # Downscale for anti-aliasing
    return img.resize((SIZE, SIZE), Image.LANCZOS)


def main():
    with open("icon.svg", "w", encoding="utf-8") as f:
        f.write(build_svg())
    print("Saved icon.svg")

    build_png().save("icon.png")
    print(f"Saved icon.png ({SIZE}x{SIZE})")


if __name__ == "__main__":
    main()
