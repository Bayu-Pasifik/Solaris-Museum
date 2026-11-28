"""Builds the Unfinished Road, the walk of the Loading Screens room.
Writes src/assets/loading/road.glb and src/assets/loading/road.json.

    blender --background --factory-startup --python scripts/build-road.py

It also runs in an open Blender: it only makes (or remakes) its own scene, "Solaris_Road", and
leaves every other scene alone. The model is original low-poly work and holds no game assets.

A visitor walks along a road in the sky that is still loading. Its tiles fly into place just
before they are reached, little robots carry the next ones, and every loading screen stands on
a billboard beside the way. Around it a world is half made: solid below, wire lines above. The
road ends before a great jigsaw puzzle that gets its last piece. The page lays the tiles and
the billboards along the way, so the script only models one of each.

Positions in this script and in the JSON file are those of the page: x to the right, y up and z
toward the visitor. "blender" turns them into Blender's coordinates.

The meshes are painted with vertex colors. A name ends in what the page does with the mesh:
"_paint" is lit, "_glow" shines by itself, "_tint" shines in a color that the page chooses, and
"_move" turns or lifts about the pivot that the JSON file gives ("_spark" also moves, and shines).
"""

import json
import math
import os
import random
import sys

# Blender does not put the folder of the script on the import path.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from io_scene_gltf2.io.exp import meshopt  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

from lowpoly import TAU, Shape, add, export, linear, make_material, make_scene  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FOLDER = os.path.join(ROOT, "src", "assets", "loading")

# The road: half its width, how far to each side one can walk, and the size of one tile.
ROAD = {"half": 3.4, "walk": 3.0, "tile": 1.7}
# The finished ground where the visitor arrives, and the one before the puzzle.
DECK = {"half": 6.5, "walk": 5.6, "length": 15.0, "end": 24.0}
# The billboards: where the first one stands, how far apart they are, how far to the side, and
# how far they are turned from looking back along the way, toward the way.
STATION = {"first": 22.0, "step": 7.5, "x": 6.2, "turn": 52.0}
# The picture of a billboard and the card with a tip below it: the middle, and the size.
SCREEN = {"y": 3.0, "z": 0.16, "width": 5.0, "height": 5.0 * 9 / 16}
CARD = {"y": 0.94, "z": 0.16, "width": 5.0, "height": 1.0}


def c(color):
    return linear(color)


def v(x, y, z):
    return Vector((x, y, z))


INK = c("#262052")
WHITE = c("#ffffff")
CREAM = (c("#fff4e2"), c("#f3dcc4"), c("#fffaf0"))
SAND = (c("#ffe3c4"), c("#efc6a4"), c("#ffeed8"))
CORAL = (c("#ff7a68"), c("#dd5258"), c("#ff9d8c"))
SUN = (c("#ffcf4d"), c("#e5a02f"), c("#ffe38a"))
TEAL = (c("#4fbfb8"), c("#2f8f98"), c("#78d8cc"))
BLUE = (c("#7d8cec"), c("#5a66c4"), c("#a3b0f8"))
ROCK = (c("#8d78c0"), c("#6e5aa2"), c("#a692d4"))
LEAF = (c("#6fcf8a"), c("#45a870"), c("#98e4a4"))
WOOD = (c("#c98a62"), c("#a06648"), c("#e0aa82"))
STEEL = (c("#c3cbee"), c("#949dcc"), c("#e4e9fc"))
PUFF = (c("#fff6f4"), c("#f0dcf0"), c("#ffffff"))
WIRE = c("#3fd0ff")
LAMP = c("#fff0a0")


# ---------------------------------------------------------------- shapes, with y up


def quad_strip(shape, low, high, color):
    count = len(low)
    for i in range(count):
        j = (i + 1) % count
        shade = color[i % len(color)] if isinstance(color, tuple) else color
        shape.face([low[i], low[j], high[j], high[i]], shade)


def first(color):
    return color[0] if isinstance(color, tuple) else color


def spin_x(angle):
    return Matrix.Rotation(angle, 3, "X")


def spin_y(angle):
    return Matrix.Rotation(angle, 3, "Y")


def spin_z(angle):
    return Matrix.Rotation(angle, 3, "Z")


def toward(a, b):
    """The rotation that turns the y axis along the line from "a" to "b"."""
    return v(0, 1, 0).rotation_difference((Vector(b) - Vector(a)).normalized()).to_matrix()


def place(at, turn):
    return Matrix.Translation(Vector(at)) @ (turn or Matrix.Identity(3)).to_4x4()


def lathe(shape, at, profile, color, sides=12, turn=None, cap=True):
    """A round thing along y: "profile" lists (radius, height)."""
    matrix = place(at, turn)
    rings = [
        [matrix @ v(max(r, 0.003) * math.cos(TAU * i / sides), y, max(r, 0.003) * math.sin(TAU * i / sides)) for i in range(sides)]
        for r, y in profile
    ]
    for low, high in zip(rings, rings[1:]):
        quad_strip(shape, low, high, color)
    if cap:
        shape.face(rings[0][::-1], first(color))
        shape.face(rings[-1], first(color))


def rod(shape, a, b, thick, color, sides=5):
    a, b = Vector(a), Vector(b)
    lathe(shape, a, [(thick, 0.0), (thick, (b - a).length)], color, sides, toward(a, b))


def ball(shape, at, radii, color, sides=10, rows=7, turn=None):
    if isinstance(radii, (int, float)):
        radii = (radii,) * 3
    matrix = place(at, turn)
    rings = []
    for k in range(rows + 1):
        lift = math.pi * k / rows
        r = max(math.sin(lift), 0.004)
        rings.append(
            [
                matrix @ v(radii[0] * r * math.cos(TAU * i / sides), -radii[1] * math.cos(lift), radii[2] * r * math.sin(TAU * i / sides))
                for i in range(sides)
            ]
        )
    for low, high in zip(rings, rings[1:]):
        quad_strip(shape, low, high, color)


# The corners of a box, and its sides: below, front, right, back, left and above.
CORNERS = [(x, y, z) for y in (-1, 1) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
SIDES = [(0, 1, 2, 3), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0), (7, 6, 5, 4)]


def box(shape, at, size, color, turn=None, top=None):
    matrix = place(at, turn)
    verts = [matrix @ v(x * size[0] / 2, y * size[1] / 2, z * size[2] / 2) for x, y, z in CORNERS]
    for index, face in enumerate(SIDES):
        shade = color[index % len(color)] if isinstance(color, tuple) else color
        shape.face([verts[i] for i in face], top if top and index == 5 else shade)


def wire(shape, at, size, color=WIRE, thick=0.035, turn=None):
    """Only the edges of a box: a thing that has not loaded yet."""
    matrix = place(at, turn)
    verts = [matrix @ v(x * size[0] / 2, y * size[1] / 2, z * size[2] / 2) for x, y, z in CORNERS]
    for a, b in ((0, 1), (1, 2), (2, 3), (3, 0), (4, 5), (5, 6), (6, 7), (7, 4), (0, 4), (1, 5), (2, 6), (3, 7)):
        rod(shape, verts[a], verts[b], thick, color, 4)


def hoop(shape, at, radius, thick, color, turn=None, steps=32, start=0.0, span=TAU):
    """A torus, or a part of it, that stands in the plane of x and y."""
    matrix = place(at, turn)
    points = [
        matrix @ v(radius * math.cos(start + span * i / steps), radius * math.sin(start + span * i / steps), 0)
        for i in range(steps + 1)
    ]
    for a, b in zip(points, points[1:]):
        rod(shape, a, b, thick, color, 6)


def plate(shape, at, outline, depth, color, edge=None, turn=None):
    """A flat thing in the plane of x and y with some depth, from its outline."""
    matrix = place(at, turn)
    front = [matrix @ v(x, y, depth / 2) for x, y in outline]
    back = [matrix @ v(x, y, -depth / 2) for x, y in outline]
    shape.face(front, first(color))
    shape.face(back[::-1], first(color))
    quad_strip(shape, back, front, edge or color)


def island(paint, at, radius, depth, grass=LEAF):
    """A floating rock with a flat top at the height of "at"."""
    x, y, z = at
    lathe(paint, (x, y - 0.25, z), [(radius, 0.0), (radius, 0.25)], grass, 9)
    lathe(
        paint,
        (x, y - 0.25 - depth, z),
        [(radius * 0.08, 0.0), (radius * 0.45, depth * 0.4), (radius * 0.62, depth * 0.55), (radius * 0.94, depth)],
        ROCK,
        9,
    )


# ---------------------------------------------------------------- the road


def tile(paint, tone):
    """One tile of the road; its top is at the height of the walker."""
    size = ROAD["tile"] - 0.07
    box(paint, (0, -0.09, 0), (size, 0.18, size), TEAL, top=first(tone))
    box(paint, (0, -0.31, 0), (size * 0.72, 0.26, size * 0.72), BLUE)


def ghost(glow):
    """The place of a tile that is not there yet."""
    size = ROAD["tile"] - 0.12
    wire(glow, (0, -0.09, 0), (size, 0.16, size), WIRE, 0.018)


def bar(glow):
    """Half a meter of the progress bar down the middle; the page colors it."""
    box(glow, (0, 0.022, 0), (0.34, 0.012, 0.44), WHITE)


def post(paint, glow):
    rod(paint, (0, -0.3, 0), (0, 0.62, 0), 0.07, INK, 6)
    lathe(paint, (0, 0.62, 0), [(0.13, 0.0), (0.13, 0.06)], SUN, 8)
    ball(glow, (0, 0.8, 0), 0.12, LAMP, 8, 5)


def deck(paint, glow):
    """Ground that has finished loading, from z = 0 to z = -length."""
    half, length, size = DECK["half"], DECK["length"], ROAD["tile"]
    columns, rows = int(round(half * 2 / size)), int(round(length / size))
    wide, long = half * 2 / columns, length / rows
    for col in range(columns):
        for row in range(rows):
            tone = (CREAM, SAND)[(col + row) % 2]
            box(paint, (-half + (col + 0.5) * wide, -0.09, -(row + 0.5) * long), (wide - 0.05, 0.18, long - 0.05), TEAL, top=tone[0])
    box(paint, (0, -0.62, -length / 2), (half * 2 - 0.5, 0.86, length - 0.5), BLUE)
    lathe(paint, (0, -6.0, -length / 2), [(0.4, 0.0), (half * 0.55, 2.8), (half * 0.85, 4.96)], ROCK, 10)
    for side in (-1, 1):
        for k in range(5):
            z = -0.5 - k * (length - 1) / 4
            rod(paint, (side * (half - 0.15), -0.1, z), (side * (half - 0.15), 0.62, z), 0.07, INK, 6)
            ball(glow, (side * (half - 0.15), 0.78, z), 0.12, LAMP, 8, 5)
        rod(paint, (side * (half - 0.15), 0.5, -0.5), (side * (half - 0.15), 0.5, -length + 0.5), 0.035, CORAL[0])


# ---------------------------------------------------------------- the billboards


def frame(paint, glow, tint):
    """A billboard on its own bit of rock, with the picture facing +z."""
    wide, high = SCREEN["width"] + 0.5, SCREEN["height"] + 0.42
    middle = SCREEN["y"]
    box(paint, (0, middle, -0.02), (wide, high, 0.28), CREAM)
    # The corners are held by brass.
    for x in (-wide / 2, wide / 2):
        for y in (middle - high / 2, middle + high / 2):
            box(paint, (x, y, 0.0), (0.34, 0.34, 0.4), SUN)
    box(paint, (0, CARD["y"], -0.02), (CARD["width"] + 0.22, CARD["height"] + 0.18, 0.2), INK)
    # The scaffold behind it, and the lamps that light it from above.
    for x in (-2.2, 2.2):
        rod(paint, (x, 0.05, -0.38), (x, middle + high / 2 - 0.3, -0.38), 0.09, STEEL)
        rod(paint, (x, 0.05, -1.2), (x, middle, -0.4), 0.06, STEEL)
    for y in (0.6, 2.0, 3.5):
        rod(paint, (-2.2, y, -0.38), (2.2, y, -0.38), 0.045, STEEL)
    rod(paint, (-2.2, 0.6, -0.38), (2.2, 2.0, -0.38), 0.03, STEEL)
    rod(paint, (2.2, 2.0, -0.38), (-2.2, 3.5, -0.38), 0.03, STEEL)
    top = middle + high / 2
    for x in (-1.7, 0.0, 1.7):
        rod(paint, (x, top - 0.05, -0.1), (x, top + 0.42, 0.34), 0.035, INK)
        lathe(paint, (x, top + 0.36, 0.36), [(0.2, 0.0), (0.08, 0.17)], CORAL, 8, spin_x(0.5))
        ball(glow, (x, top + 0.34, 0.37), 0.09, LAMP, 8, 5)
    box(tint, (0, middle + high / 2 + 0.01, -0.02), (wide - 0.6, 0.09, 0.32), WHITE)
    box(tint, (0, CARD["y"] - CARD["height"] / 2 - 0.12, 0.0), (CARD["width"] + 0.22, 0.08, 0.26), WHITE)
    island(paint, (0, 0.05, -0.45), 3.2, 2.6, SAND)
    # What the builders left behind.
    for x, y, size in ((2.75, 0.3, 0.5), (2.65, 0.74, 0.34), (-2.8, 0.25, 0.4)):
        box(paint, (x, y, -0.7), (size, size, size), random.choice((CORAL, BLUE, TEAL)), spin_y(random.random()))


# ---------------------------------------------------------------- the builders


def bot(paint, glow, rotor):
    """A little round builder that carries the next tile."""
    ball(paint, (0, 0, 0), (0.42, 0.38, 0.38), SUN, 12, 8)
    box(paint, (0, 0.04, 0.33), (0.46, 0.28, 0.12), INK)
    for x in (-0.11, 0.11):
        box(glow, (x, 0.05, 0.4), (0.09, 0.13, 0.02), WIRE)
    for side in (-1, 1):
        rod(paint, (side * 0.38, -0.05, 0), (side * 0.52, -0.5, 0.12), 0.05, INK)
        ball(paint, (side * 0.52, -0.52, 0.12), 0.09, CORAL, 8, 5)
    box(paint, (0, -0.68, 0.12), (1.12, 0.16, 0.9), TEAL, top=first(CREAM))
    rod(paint, (0, 0.34, 0), (0, 0.58, 0), 0.035, INK)
    # Around the zero point, as the page places and turns it.
    for turn in (0, math.pi / 2):
        box(rotor, (0, 0, 0), (1.0, 0.025, 0.12), STEEL, spin_y(turn))
    ball(rotor, (0, 0.02, 0), 0.07, CORAL, 8, 5)


# ---------------------------------------------------------------- the loading signs


def arch(paint, glow):
    """The gate at the start of the road."""
    hoop(paint, (0, 0.2, 0), 5.0, 0.34, CORAL, span=math.pi)
    hoop(paint, (0, 0.2, 0), 4.45, 0.12, CREAM, span=math.pi)
    for k in range(13):
        a = math.pi * k / 12
        ball(glow, (4.74 * math.cos(a), 0.2 + 4.74 * math.sin(a), 0.2), 0.12, LAMP, 8, 5)
    for x in (-5.0, 5.0):
        box(paint, (x, 0.35, 0), (1.1, 0.9, 1.1), BLUE)


def spinner(spark):
    """The ring of dots that turns while something loads."""
    colors = ("#ff6f61", "#ff8a5c", "#ffa456", "#ffbe50", "#ffd45a", "#d9df78", "#a6e098", "#7bd8bc", "#68c8da", "#74b0ee", "#8f9bf0", "#a993ee")
    for k, color in enumerate(colors):
        a = TAU * k / len(colors)
        ball(spark, (1.5 * math.cos(a), 1.5 * math.sin(a), 0), 0.34 - k * 0.021, c(color), 10, 6)


def crane(paint, glow, hook):
    """A tower crane; its arm reaches toward -x, which is toward the road on the right."""
    island(paint, (0, 0, 0), 2.4, 3.0, SAND)
    high = 11.0
    corners = ((-0.45, -0.45), (0.45, -0.45), (0.45, 0.45), (-0.45, 0.45))
    for x, z in corners:
        rod(paint, (x, 0, z), (x, high, z), 0.08, SUN)
    for level in range(9):
        y0, y1 = level * high / 9, (level + 1) * high / 9
        for k, (x, z) in enumerate(corners):
            nx, nz = corners[(k + 1) % 4]
            rod(paint, (x, y0, z), (nx, y1, nz), 0.035, SUN, 4)
    box(paint, (0.1, high + 0.45, 0), (1.3, 0.9, 1.1), CORAL)
    box(glow, (-0.57, high + 0.5, 0), (0.04, 0.4, 0.7), WIRE)
    for y in (high + 1.0, high + 1.5):
        rod(paint, (-6.6, high + 1.0, 0), (3.0, y, 0), 0.07, SUN)
    for k in range(10):
        x = -6.6 + k * 0.96
        rod(paint, (x, high + 1.0, 0), (x + 0.48, high + 1.0 + 0.5 * (k + 0.5) / 10, 0), 0.03, SUN, 4)
    box(paint, (2.7, high + 0.75, 0), (1.0, 0.7, 0.8), BLUE)
    # The load hangs on its rope below the zero point.
    rod(hook, (0, 0, 0), (0, -3.4, 0), 0.025, INK, 4)
    for x in (-0.6, 0.6):
        rod(hook, (0, -3.4, 0), (x, -3.9, 0), 0.025, INK, 4)
    box(hook, (0, -4.15, 0), (1.5, 0.45, 1.2), TEAL, top=first(CREAM))


def house(paint, glow):
    """A house that is solid below and only lines above."""
    island(paint, (0, 0, 0), 3.4, 3.2)
    box(paint, (0, 1.0, 0), (3.6, 2.0, 2.8), CREAM)
    box(paint, (-1.82, 0.65, 0.4), (0.08, 1.3, 0.75), WOOD)
    for z in (-0.75,):
        box(glow, (-1.82, 1.15, z), (0.06, 0.6, 0.6), LAMP)
    for x in (-1.0, 1.0):
        box(glow, (x, 1.15, 1.42), (0.6, 0.6, 0.06), LAMP)
    wire(glow, (0, 2.55, 0), (3.6, 1.1, 2.8))
    ridge = ((0, 4.5, -1.4), (0, 4.5, 1.4))
    rod(glow, *ridge, 0.035, WIRE, 4)
    for end in ridge:
        for x in (-1.8, 1.8):
            rod(glow, end, (x, 3.1, end[2]), 0.035, WIRE, 4)
    # The first roof tiles have arrived.
    for z in (-1.0, -0.35, 0.3):
        box(paint, (-1.35, 3.45, z), (1.15, 0.1, 0.58), CORAL, spin_z(math.atan2(1.4, 1.8)))
    for k in range(3):
        box(paint, (-2.5, 0.12 + k * 0.2, -1.4), (0.9, 0.17, 0.58), CORAL, spin_y(0.2 * k))


def hourglass(paint, move):
    """A giant hourglass on a rock; the whole glass turns over."""
    island(paint, (0, 0, 0), 2.3, 2.8, SAND)
    for x in (-1.9, 1.9):
        rod(paint, (x, 0, 0), (x, 3.9, 0), 0.14, BLUE, 8)
        ball(paint, (x, 3.9, 0), 0.28, SUN)
    # The glass, built around its middle, where the page turns it.
    for y in (-2.3, 2.1):
        lathe(move, (0, y, 0), [(1.35, 0.0), (1.35, 0.2)], WOOD, 14)
    for x, z in ((-1.2, 0), (1.2, 0), (0, 1.2), (0, -1.2)):
        rod(move, (x, -2.1, z), (x, 2.1, z), 0.07, WOOD)
    for side in (-1, 1):
        for radius, y in ((1.0, 1.9), (0.88, 1.3), (0.5, 0.6)):
            hoop(move, (0, side * y, 0), radius, 0.03, WHITE, spin_x(math.pi / 2), 20)
    lathe(move, (0, -2.1, 0), [(1.0, 0.0), (0.7, 0.55), (0.06, 1.1)], SUN, 14)
    lathe(move, (0, 0.1, 0), [(0.06, 0.0), (0.6, 0.55), (0.62, 0.62)], SUN, 14)
    rod(move, (0, -1.1, 0), (0, 0.1, 0), 0.04, first(SUN), 4)


def tree(paint, glow):
    """A tree of which one half still waits for its color."""
    island(paint, (0, 0, 0), 3.0, 3.0)
    lathe(paint, (0, 0, 0), [(0.55, 0.0), (0.32, 1.2), (0.28, 2.8)], WOOD, 9)
    for at, radius in (((-0.9, 3.2, 0.2), 1.15), ((-0.45, 4.35, -0.2), 1.0), ((-1.55, 2.55, -0.4), 0.7)):
        ball(paint, at, radius, LEAF, 9, 6)
    for at, radius in (((1.05, 3.3, 0), 1.2), ((0.65, 4.5, 0.1), 0.85)):
        for k in range(4):
            hoop(glow, at, radius, 0.022, WIRE, spin_y(k * math.pi / 4), 18)
        hoop(glow, at, radius, 0.022, WIRE, spin_x(math.pi / 2), 18)
    # A ladder and a bucket of paint.
    for x in (1.75, 2.35):
        rod(paint, (x, 0, 0.7), (x - 0.55, 2.8, 0.3), 0.06, WOOD)
    for k in range(1, 7):
        share = k / 7
        rod(paint, (1.75 - 0.55 * share, 2.8 * share, 0.7 - 0.4 * share), (2.35 - 0.55 * share, 2.8 * share, 0.7 - 0.4 * share), 0.04, WOOD)
    lathe(paint, (-1.7, 0, 1.2), [(0.32, 0.0), (0.42, 0.6)], STEEL, 10)
    lathe(paint, (-1.7, 0.6, 1.2), [(0.37, 0.0), (0.37, 0.03)], LEAF, 10)


ARROW = [(0, 0), (0, -3.4), (0.78, -2.68), (1.33, -3.9), (2.0, -3.58), (1.46, -2.42), (2.42, -2.36)]


def cursor(paint, glow):
    """The arrow of a mouse, over a stack of blocks that it puts together."""
    island(paint, (0, 0, 0), 2.7, 3.0, SAND)
    for x, y, z, color in ((-0.8, 0.5, 0, CORAL), (0.4, 0.5, 0.15, TEAL), (-0.2, 1.5, 0.05, BLUE)):
        box(paint, (x, y, z), (1.0, 1.0, 1.0), color)
    wire(glow, (0.9, 1.5, 0.1), (1.0, 1.0, 1.0))
    wire(glow, (-0.2, 2.5, 0.05), (1.0, 1.0, 1.0))
    center = [(x - 0.9, y + 1.9) for x, y in ARROW]
    plate(paint, (0.9, 4.6, 0.3), [(x * 1.14 - 0.0, y * 1.1 + 0.02) for x, y in center], 0.34, INK)
    plate(paint, (0.9, 4.6, 0.3), center, 0.46, WHITE, c("#d8d8f0"))


def cloud(paint):
    for x, y, z, radius in ((0, 0, 0, 2.2), (2.2, -0.35, 0.3, 1.5), (-2.3, -0.4, -0.2, 1.6), (0.9, 0.9, -0.4, 1.4), (-1.0, 0.7, 0.5, 1.2)):
        ball(paint, (x, y, z), (radius, radius * 0.62, radius * 0.75), PUFF, 9, 6)


def isle(paint, glow):
    """A far mountain: the foot is done, the peak is still a drawing."""
    island(paint, (0, 0, 0), 9.0, 9.0)
    sides = 8
    foot = [v(7.0 * math.cos(TAU * i / sides), 0, 7.0 * math.sin(TAU * i / sides)) for i in range(sides)]
    waist = [v(3.6 * math.cos(TAU * i / sides), 5.5 + random.uniform(-0.7, 0.7), 3.6 * math.sin(TAU * i / sides)) for i in range(sides)]
    quad_strip(paint, foot, waist, ROCK)
    paint.face(waist, first(PUFF))
    peak = v(0.4, 12.5, 0)
    for k in range(sides):
        rod(glow, waist[k], peak, 0.08, WIRE, 4)
        half = waist[k].lerp(peak, 0.5)
        rod(glow, half, waist[(k + 1) % sides].lerp(peak, 0.5), 0.08, WIRE, 4)
    for k in range(7):
        a, r = random.random() * TAU, random.uniform(5.5, 8.0)
        lathe(paint, (r * math.cos(a), 0, r * math.sin(a)), [(0.8, 0.4), (0.03, 2.8)], TEAL, 7)


PIECE = 2.6
COLUMNS, ROWS = 5, 3
MISSING = (2, 1)


def jigsaw(col, row):
    """The outline of one piece, with knobs where it meets its neighbours."""

    def knob(a, b, way):
        """The points from "a" toward "b"; "way" 1 bulges out, -1 in, and 0 is a straight edge."""
        a, b = Vector((a[0], a[1])), Vector((b[0], b[1]))
        points = [a]
        if way:
            along = (b - a).normalized()
            out = Vector((along.y, -along.x)) * way
            middle = a.lerp(b, 0.5)
            radius = PIECE * 0.17
            for k in range(13):
                angle = math.pi * (1.22 - 1.44 * k / 12)
                points.append(middle + along * math.cos(angle) * radius + out * (math.sin(angle) * radius + radius * 0.62))
        return points

    def way(c0, r0, c1, r1):
        if not (0 <= c1 < COLUMNS and 0 <= r1 < ROWS):
            return 0
        # Both neighbours agree on which of them bulges.
        key = (min(c0, c1) * 7 + min(r0, r1) * 3 + abs(c1 - c0)) % 2
        sign = 1 if key else -1
        return sign if (c0, r0) < (c1, r1) else -sign

    h = PIECE / 2
    corners = [(-h, -h), (h, -h), (h, h), (-h, h)]
    meets = [(col, row - 1), (col + 1, row), (col, row + 1), (col - 1, row)]
    outline = []
    for k in range(4):
        outline += knob(corners[k], corners[(k + 1) % 4], way(col, row, *meets[k]))
    return [(p[0], p[1]) for p in outline]


def piece_place(col, row):
    return ((col - (COLUMNS - 1) / 2) * PIECE, 1.5 + (row + 0.5) * PIECE, 0)


def puzzle(paint, glow, move):
    """The last thing to load: a great puzzle, one piece short. Returns where that piece goes."""
    # The sky, the sun, the mountains and the meadow of its picture, by row.
    tones = ((LEAF, TEAL, LEAF, TEAL, LEAF), (BLUE, ROCK, SUN, ROCK, BLUE), (BLUE, BLUE, CORAL, BLUE, BLUE))
    for col in range(COLUMNS):
        for row in range(ROWS):
            tone = tones[row][col]
            at = piece_place(col, row)
            if (col, row) == MISSING:
                plate(move, (0, 0, 0), jigsaw(col, row), 0.5, (first(tone),), (tone[1],))
                hoop(glow, at, PIECE * 0.42, 0.045, WIRE)
                wire(glow, at, (PIECE, PIECE, 0.1))
            else:
                plate(paint, at, jigsaw(col, row), 0.5, (first(tone),), (tone[1],))
    for x in (-(COLUMNS / 2) * PIECE - 0.4, (COLUMNS / 2) * PIECE + 0.4):
        rod(paint, (x, 0, 0), (x, 1.5 + ROWS * PIECE + 0.5, 0), 0.24, INK, 8)
        ball(glow, (x, 1.5 + ROWS * PIECE + 0.8, 0), 0.4, LAMP)
    box(paint, (0, 1.2, 0), (COLUMNS * PIECE + 0.8, 0.4, 0.9), CORAL)
    return piece_place(*MISSING)


def sky(glow):
    """The dome over everything, from a warm rim to a deep blue top."""
    stops = ((-1.0, "#8f86d8"), (-0.35, "#c9b2ea"), (-0.04, "#ffd2c4"), (0.07, "#ffe0c8"), (0.24, "#c9cdfa"), (0.55, "#8ea6f0"), (1.0, "#4f63c8"))
    radius, sides, rows = 280.0, 28, 26

    def shade(height):
        for (low, a), (high, b) in zip(stops, stops[1:]):
            if height <= high:
                share = max(height - low, 0) / (high - low)
                return [x + (y - x) * share for x, y in zip(c(a), c(b))]
        return c(stops[-1][1])

    rings = []
    for k in range(rows + 1):
        lift = -math.pi / 2 + math.pi * k / rows
        rings.append([v(radius * math.cos(lift) * math.cos(TAU * i / sides), radius * math.sin(lift), radius * math.cos(lift) * math.sin(TAU * i / sides)) for i in range(sides)])
    for k, (low, high) in enumerate(zip(rings, rings[1:])):
        quad_strip(glow, low, high, shade(math.sin(-math.pi / 2 + math.pi * (k + 0.5) / rows)))


# ---------------------------------------------------------------- the file


def weld(scene):
    """Joins the corners that faces share, so each is stored once for every color it has."""
    for obj in scene.collection.objects:
        mesh = bmesh.new()
        mesh.from_mesh(obj.data)
        bmesh.ops.remove_doubles(mesh, verts=mesh.verts, dist=0.0005)
        mesh.to_mesh(obj.data)
        mesh.free()


def blender(shape):
    """The corners of a shape turn from the page's coordinates into Blender's."""
    shape.verts = [(p[0], -p[2], p[1]) for p in shape.verts]
    return shape


def main():
    scene = make_scene("Solaris_Road", ("road_",))
    lit = make_material("road_paint")
    shine = make_material("road_glow")
    # Only for the pictures taken in Blender; the page draws these meshes unlit.
    shader = next(n for n in shine.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    source = next(n for n in shine.node_tree.nodes if n.type == "VERTEX_COLOR")
    shine.node_tree.links.new(source.outputs["Color"], shader.inputs["Emission Color"])
    shader.inputs["Emission Strength"].default_value = 1.0

    meshes = {}
    pivots = {}

    def mesh(name):
        meshes[name] = Shape()
        return meshes[name]

    def moving(name, at):
        """A thing that turns or lifts: built around the zero point, placed by the page."""
        pivots[name] = [round(value, 3) for value in at]
        return mesh(name)

    def pair(name):
        return mesh(f"road_{name}_paint"), mesh(f"road_{name}_glow")

    # The same world at every run.
    random.seed(23)
    tile(mesh("road_tile0_paint"), CREAM)
    tile(mesh("road_tile1_paint"), SAND)
    ghost(mesh("road_ghost_glow"))
    bar(mesh("road_bar_glow"))
    post(*pair("post"))
    deck(*pair("deck"))
    frame(*pair("frame"), mesh("road_frame_tint"))
    bot(*pair("bot"), moving("road_rotor_move", (0, 0.6, 0)))
    arch(*pair("arch"))
    spinner(moving("road_spin_spark", (0, 7.6, 0)))
    crane(*pair("crane"), moving("road_hook_move", (-5.8, 11.9, 0)))
    house(*pair("house"))
    hourglass(mesh("road_hourglass_paint"), moving("road_glass_move", (0, 2.6, 0)))
    tree(*pair("tree"))
    cursor(*pair("cursor"))
    cloud(mesh("road_cloud_paint"))
    isle(*pair("isle"))
    pieces = (mesh("road_puzzle_paint"), mesh("road_puzzle_glow"))
    piece = moving("road_piece_move", (0, 0, 0))
    pivots["road_piece_move"] = [round(value, 3) for value in puzzle(*pieces, piece)]
    sky(mesh("road_sky_glow"))

    for name, shape in meshes.items():
        if shape.faces:
            glows = name.endswith(("_glow", "_tint", "_spark"))
            add(scene, shine if glows else lit, name, blender(shape))

    # With the default bits, points far from zero move by centimeters.
    bits = meshopt.EXP_FILTER_BITS
    meshopt.EXP_FILTER_BITS = 17
    weld(scene)
    try:
        # The page works out the flat normals itself, which halves the file.
        export(os.path.join(FOLDER, "road.glb"), normals=False)
    finally:
        meshopt.EXP_FILTER_BITS = bits

    layout = {"road": ROAD, "deck": DECK, "station": STATION, "screen": SCREEN, "card": CARD, "pivots": pivots}
    with open(os.path.join(FOLDER, "road.json"), "w", encoding="utf-8", newline="\n") as handle:
        json.dump(layout, handle, separators=(",", ":"))
        handle.write("\n")

    # After the export, so the file keeps every part around the zero point. The rest below is
    # only for the pictures taken in Blender: a short piece of the way.
    originals = list(scene.collection.objects)

    def show(name, at, yaw=0.0, scale=1.0):
        for end in ("paint", "glow", "tint", "move", "spark"):
            source = scene.collection.objects.get(f"{name}_{end}")
            if not source:
                continue
            offset = Vector(pivots.get(f"{name}_{end}", (0, 0, 0)))
            spot = Vector(at) + spin_y(yaw) @ offset * scale
            copy = bpy.data.objects.new(f"road_show", source.data)
            scene.collection.objects.link(copy)
            copy.location = (spot.x, -spot.z, spot.y)
            copy.rotation_euler = (0, 0, yaw)
            copy.scale = (scale,) * 3

    show("road_deck", (0, 0, 0))
    show("road_arch", (0, 0, -11))
    show("road_spin", (0, 0, -11))
    size = ROAD["tile"]
    for row in range(22):
        z = -DECK["length"] - (row + 0.5) * size
        for col in range(4):
            x = (col - 1.5) * size
            if row < 14:
                show(f"road_tile{(row + col) % 2}", (x, 0, z))
            elif row < 18:
                show(f"road_tile{(row + col) % 2}", (x, -(row - 13) * random.uniform(0.5, 1.4), z))
                show("road_ghost", (x, 0, z))
            else:
                show("road_ghost", (x, 0, z))
        for part in range(3):
            if row < 14:
                show("road_bar", (0, 0, z + 0.55 - part * 0.56))
    for k in range(5):
        side = -1 if k % 2 == 0 else 1
        at = (side * STATION["x"], 0, -(STATION["first"] + k * STATION["step"]))
        show("road_frame", at, -side * math.radians(STATION["turn"]))
    show("road_bot", (-1.4, 1.6, -40))
    show("road_rotor", (-1.4, 1.6, -40))
    show("road_crane", (15, -1, -30))
    show("road_hook", (15, -1, -30))
    show("road_house", (-14, 0, -24), -0.3)
    show("road_hourglass", (-14, 0, -44))
    show("road_glass", (-14, 0, -44))
    show("road_tree", (13, 0, -48))
    show("road_cursor", (13, 0, -14), -0.4)
    show("road_cloud", (-20, 7, -50))
    show("road_cloud", (22, -5, -20))
    show("road_isle", (-45, -6, -90))
    show("road_puzzle", (0, 0, -80))
    show("road_piece", (0, 0, -78))
    show("road_sky", (0, 0, -30))
    for obj in originals:
        obj.hide_set(True)
        obj.hide_render = True
    bpy.context.view_layer.update()
    print("[road] done")


main()
