"""Builds the Spilled Satchel, the walk of the Items room.
Writes src/assets/items/satchel.glb and src/assets/items/satchel.json.

    blender --background --factory-startup --python scripts/build-satchel.py

It also runs in an open Blender: it only makes (or remakes) its own scene, "Solaris_Satchel",
and leaves every other scene alone. The model is original low-poly work and holds no game assets.

A visitor as small as a thimble walks over a giant's table, along a measuring tape, after a
traveller's satchel has spilled. Every item stands on a spool or on a stack of matchboxes beside
the way, and great things of the table lie around: jars, a teacup that steams, a pocket watch, a
music box that plays. A wind-up beetle runs along the table. At the end lies the satchel itself,
and its flap lifts for who comes near. The page lays the table, the tape, the stands and the
things along the way, so the script only models one of each.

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
FOLDER = os.path.join(ROOT, "src", "assets", "items")

# The measuring tape: half its width, the length of one segment, and how far to each side of the
# middle one can walk.
TAPE = {"half": 1.25, "segment": 4.0, "walk": 2.0}
# The table: half its width and the length of one segment.
TABLE = {"half": 17.0, "segment": 8.0}
# The stands: where the first row is, how far apart the rows are, and for the near and the far
# line of stands: how far to the side, how far behind the row, the height of the top and the
# height of the middle of the icon above the floor.
STANDS = {
    "first": 13.0,
    "step": 3.4,
    "near": {"x": 3.1, "shift": 0.0, "top": 0.72, "icon": 1.42},
    "far": {"x": 5.5, "shift": 1.7, "top": 1.9, "icon": 2.62},
}
# The size of an icon.
ICON = 1.15


def c(color):
    return linear(color)


def v(x, y, z):
    return Vector((x, y, z))


def tones(base, shade, light):
    return (c(base), c(shade), c(light))


INK = c("#2a1d3a")
WHITE = c("#ffffff")
WOOD = tones("#b9774a", "#8f5636", "#d29a68")
PLANK = ("#a96b45", "#9c603e", "#b3754d", "#a26642")
LINEN = ("#ead9bc", "#e2cfb0")
CREAM = tones("#fff1da", "#ecd5b6", "#fffaf0")
RED = tones("#e4604f", "#b83f3c", "#ff8a72")
SUN = tones("#ffc94d", "#dd9a2f", "#ffe08a")
GOLD = tones("#f2b843", "#bd832a", "#ffd97a")
TEAL = tones("#49b3a8", "#2d847f", "#76d3c4")
BLUE = tones("#6c80d8", "#4d5cab", "#94a8ee")
PLUM = tones("#8d5f9e", "#6b4380", "#ad7fbd")
LEATHER = tones("#9a5230", "#713720", "#bb7048")
STEEL = tones("#c8cde0", "#969cb8", "#e8ecf8")
GREEN = tones("#6fb86a", "#498c4c", "#93d489")
BREAD = tones("#d99a54", "#b0703a", "#f0bd7c")
FLAME = c("#ffb340")
FLAME_CORE = c("#fff2b0")
LAMP = c("#ffeaa8")
GLASS = c("#bfe9f0")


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


def hoop(shape, at, radius, thick, color, turn=None, steps=32, start=0.0, span=TAU, sides=6):
    """A torus, or a part of it, that stands in the plane of x and y."""
    matrix = place(at, turn)
    points = [
        matrix @ v(radius * math.cos(start + span * i / steps), radius * math.sin(start + span * i / steps), 0)
        for i in range(steps + 1)
    ]
    for a, b in zip(points, points[1:]):
        rod(shape, a, b, thick, color, sides)


def plate(shape, at, outline, depth, color, edge=None, turn=None):
    """A flat thing in the plane of x and y with some depth, from its outline."""
    matrix = place(at, turn)
    front = [matrix @ v(x, y, depth / 2) for x, y in outline]
    back = [matrix @ v(x, y, -depth / 2) for x, y in outline]
    shape.face(front, first(color))
    shape.face(back[::-1], first(color))
    quad_strip(shape, back, front, edge or color)


def disc(shape, at, radius, color, sides=24, turn=None):
    matrix = place(at, turn)
    shape.face([matrix @ v(radius * math.cos(-TAU * i / sides), 0, radius * math.sin(-TAU * i / sides)) for i in range(sides)], color)


# ---------------------------------------------------------------- the floor of the world


def table(paint):
    """One segment of the table: planks along the way, and a linen runner under the stands."""
    half, long = TABLE["half"], TABLE["segment"]
    width = half * 2 / 14
    for k in range(14):
        x = -half + (k + 0.5) * width
        # Two boards to a plank, with their joint at a different place in every plank.
        joint = -long / 2 + long * random.uniform(0.15, 0.85)
        for start, end in ((-long / 2, joint), (joint, long / 2)):
            box(paint, (x, -0.3, -(start + end) / 2), (width - 0.05, 0.5, end - start - 0.03), c(random.choice(PLANK)))
        for z in (joint - 0.25, joint + 0.25):
            disc(paint, (x, -0.045, -z), 0.07, c("#6d3f2a"), 8)
    box(paint, (0, -0.62, 0), (half * 2, 0.2, long), c("#5e3524"))
    # The runner, with a stitched seam at each side.
    for k in range(8):
        z = -long / 2 + (k + 0.5) * long / 8
        box(paint, (0, -0.035, z), (13.6, 0.02, long / 8), c(LINEN[k % 2]))
    for side in (-1, 1):
        for k in range(14):
            z = -long / 2 + (k + 0.5) * long / 14
            box(paint, (side * 6.55, -0.018, z), (0.09, 0.012, 0.34), c("#c8584c"))
        # The edge of the table, with a brass strip.
        box(paint, (side * (half + 0.25), -0.25, 0), (0.5, 0.75, long), WOOD)
        box(paint, (side * (half + 0.25), 0.15, 0), (0.22, 0.06, long), GOLD)


def tape(paint):
    """One segment of the measuring tape, with a tick for every tenth of it."""
    half, long = TAPE["half"], TAPE["segment"]
    box(paint, (0, -0.012, 0), (half * 2, 0.024, long), c("#ffd75e"))
    for side in (-1, 1):
        box(paint, (side * (half - 0.04), 0.004, 0), (0.08, 0.008, long), c("#e8a52f"))
    for k in range(20):
        z = long / 2 - (k + 0.5) * long / 20
        reach = 0.62 if k % 10 == 0 else 0.42 if k % 5 == 0 else 0.24
        for side in (-1, 1):
            box(paint, (side * (half - 0.08 - reach / 2), 0.006, z), (reach, 0.006, 0.035), INK)
    # A red mark at the middle of the segment.
    plate(paint, (0, 0.008, 0), [(-0.22, -0.14), (0.22, -0.14), (0.0, 0.2)], 0.006, RED, turn=spin_x(-math.pi / 2))


# ---------------------------------------------------------------- the stands


def spool(paint, tint):
    top = STANDS["near"]["top"]
    lathe(paint, (0, 0, 0), [(0.56, 0.0), (0.56, 0.1), (0.42, 0.16)], WOOD, 14)
    lathe(paint, (0, 0.16, 0), [(0.38, 0.0), (0.44, 0.2), (0.38, 0.4)], RED, 14, cap=False)
    for k in range(5):
        hoop(paint, (0, 0.2 + k * 0.08, 0), 0.43, 0.018, RED[1], spin_x(math.pi / 2), 14, sides=4)
    lathe(paint, (0, 0.54, 0), [(0.42, 0.0), (0.56, 0.08), (0.56, top - 0.56)], WOOD, 14)
    hoop(tint, (0, top + 0.015, 0), 0.47, 0.04, WHITE, spin_x(math.pi / 2), 24, sides=5)


def buttons(paint, tint):
    """A pile of coat buttons."""
    top = STANDS["near"]["top"]
    heights = (0.0, 0.18, 0.36, 0.54)
    for k, (y, color) in enumerate(zip(heights, (TEAL, SUN, PLUM, CREAM))):
        x, z = (0.05 * math.sin(k * 2.4), 0.05 * math.cos(k * 1.7))
        high = top - y if k == 3 else 0.17
        radius = 0.62 - k * 0.04
        lathe(paint, (x, y, z), [(radius - 0.08, 0.0), (radius, high * 0.4), (radius - 0.06, high)], color, 16)
    for x, z in ((-0.1, -0.1), (0.1, -0.1), (-0.1, 0.1), (0.1, 0.1)):
        disc(paint, (x, top + 0.004, z), 0.05, INK, 8)
    hoop(tint, (0, top + 0.015, 0), 0.43, 0.04, WHITE, spin_x(math.pi / 2), 24, sides=5)


def matchboxes(paint, tint):
    top = STANDS["far"]["top"]
    each = top / 4
    for k, color in enumerate((BLUE, RED, TEAL, SUN)):
        turn = spin_y(0.22 * math.sin(k * 2.1))
        y = each * (k + 0.5)
        box(paint, (0, y, 0), (1.2, each - 0.04, 0.82), color, turn)
        # The label and the brown strip that a match is struck on.
        box(paint, (0, y, 0), (0.62, each - 0.14, 0.84), CREAM, turn)
        box(paint, (0, y, 0), (1.215, each - 0.16, 0.6), c("#6a4030"), turn)
    hoop(tint, (0, top + 0.01, 0), 0.4, 0.045, WHITE, spin_x(math.pi / 2), 24, sides=5)


def books(paint, tint):
    top = STANDS["far"]["top"]
    each = top / 5
    for k, color in enumerate((PLUM, GREEN, LEATHER, BLUE, RED)):
        turn = spin_y(0.3 * math.sin(k * 3.3))
        y = each * (k + 0.5)
        box(paint, (0, y, 0), (1.25, each - 0.02, 0.95), color, turn)
        box(paint, (0.05, y, 0), (1.22, each - 0.14, 0.99), CREAM, turn)
        box(paint, (-0.6, y, 0), (0.1, each - 0.02, 1.0), color, turn)
        for z in (-0.3, 0.3):
            box(paint, (-0.652, y, z), (0.012, each - 0.04, 0.07), GOLD, turn)
    hoop(tint, (0, top + 0.01, 0), 0.4, 0.045, WHITE, spin_x(math.pi / 2), 24, sides=5)


# ---------------------------------------------------------------- the great things of the table


def jar(paint, glow):
    lathe(paint, (0, 0, 0), [(2.2, 0.0), (2.5, 0.35), (2.5, 4.2), (1.7, 5.0), (1.7, 5.4)], (c("#bfe9f0"), c("#a4d6e4"), c("#d8f6f8")), 14)
    # What is inside shows as a band of sweets behind the glass.
    for k in range(26):
        a = TAU * k / 13 + (k // 13) * 0.25
        y = 0.8 + (k // 13) * 0.9
        ball(paint, (2.5 * math.cos(a), y, 2.5 * math.sin(a)), 0.45, random.choice((RED, SUN, GREEN, PLUM)), 8, 5)
    lathe(paint, (0, 5.4, 0), [(1.95, 0.0), (1.95, 0.7), (1.7, 0.85)], RED, 16)
    box(paint, (0, 3.2, 2.52), (2.0, 1.2, 0.08), CREAM)
    box(glow, (-1.5, 3.4, 2.08), (0.14, 1.8, 0.06), WHITE, spin_y(-0.62))


def teacup(paint, glow, steam):
    lathe(paint, (0, 0, 0), [(3.4, 0.0), (4.0, 0.35), (3.9, 0.5), (2.4, 0.42)], CREAM, 20)
    lathe(paint, (0, 0.4, 0), [(1.5, 0.0), (2.3, 0.7), (2.7, 3.0)], TEAL, 20, cap=False)
    lathe(paint, (0, 0.4, 0), [(1.4, 0.15), (2.15, 0.75), (2.52, 3.0)], CREAM, 20, cap=False)
    hoop(paint, (0, 3.4, 0), 2.61, 0.1, GOLD, spin_x(math.pi / 2), 32)
    disc(paint, (0, 3.0, 0), 2.45, c("#8a4a26"), 20)
    hoop(paint, (2.75, 1.9, 0), 1.0, 0.24, TEAL, None, 18, -math.pi * 0.62, math.pi * 1.24)
    # Three twists of steam, built around the zero point of the cup's mouth.
    for k, (x, z) in enumerate(((-0.9, 0.3), (0.2, -0.5), (1.0, 0.4))):
        previous = None
        for step in range(15):
            y = step * 0.32
            spot = v(x + 0.34 * math.sin(y * 2.2 + k * 2), y, z + 0.25 * math.cos(y * 1.7 + k))
            if previous:
                rod(steam, previous, spot, 0.11 * (1 - step / 17), c("#fff4ea"), 5)
            previous = spot


def coins(paint, glow):
    for x, z, count in ((0, 0, 9), (2.7, 0.9, 5), (-1.7, 2.1, 3), (1.1, -2.4, 6)):
        for k in range(count):
            dx, dz = random.uniform(-0.12, 0.12), random.uniform(-0.12, 0.12)
            at = (x + dx, k * 0.36, z + dz)
            lathe(paint, at, [(1.25, 0.0), (1.25, 0.32)], GOLD, 18)
            hoop(paint, (at[0], at[1] + 0.32, at[2]), 0.95, 0.05, SUN[2], spin_x(math.pi / 2), 18, sides=4)
        plate(glow, (x, count * 0.36 + 0.02, z), [(0, 0.55), (-0.38, 0), (0, -0.55), (0.38, 0)], 0.02, c("#fff4c0"), turn=spin_x(-math.pi / 2))
    # One coin leans against the highest stack.
    lathe(paint, (-1.75, 1.2, -0.5), [(1.25, -0.16), (1.25, 0.16)], GOLD, 18, spin_z(-1.15))


def pencil(paint, glow):
    """A pencil that lies along the table."""
    turn = spin_x(math.pi / 2)
    lathe(paint, (0, 0.65, -5.0), [(0.65, 0.0), (0.65, 8.0)], SUN, 6, turn)
    lathe(paint, (0, 0.65, 3.0), [(0.65, 0.0), (0.22, 1.5)], (c("#f2cfa4"), c("#d9ad84")), 6, turn, cap=False)
    lathe(paint, (0, 0.65, 4.5), [(0.22, 0.0), (0.01, 0.55)], INK, 6, turn)
    lathe(paint, (0, 0.65, -6.0), [(0.68, 0.0), (0.68, 1.0)], STEEL, 12, turn)
    lathe(paint, (0, 0.65, -7.0), [(0.45, 0.0), (0.64, 0.4), (0.64, 1.0)], tones("#f58ea0", "#d96d84", "#ffb3c0"), 12, turn)


def scissors(paint, glow):
    for side in (-1, 1):
        turn = spin_y(side * 0.38)
        height = 0.2 + (side + 1) * 0.12
        blade = [(-0.35, 0), (0.1, 0), (0.25, 3.0), (0.0, 5.6)]
        plate(paint, (0, height, 0), [(x * side, -y) for x, y in blade][::side], 0.22, STEEL, turn=turn @ spin_x(-math.pi / 2))
        arm = turn @ v(-side * 0.1, 0, 0)
        end = turn @ v(-side * 0.7, 0, 2.6)
        rod(paint, (arm.x, height, arm.z), (end.x, height, end.z), 0.22, RED, 8)
        ring = turn @ v(-side * 0.95, 0, 3.7)
        hoop(paint, (ring.x, height, ring.z), 1.1, 0.28, RED, spin_x(math.pi / 2), 20)
    lathe(paint, (0, 0.1, 0), [(0.36, 0.0), (0.36, 0.5)], GOLD, 10)


def thread(paint, glow):
    """A great spool of thread, with its needle."""
    lathe(paint, (0, 0, 0), [(2.2, 0.0), (2.2, 0.5), (1.2, 0.7)], WOOD, 18)
    lathe(paint, (0, 0.7, 0), [(1.6, 0.0), (1.9, 1.7), (1.6, 3.4)], BLUE, 18, cap=False)
    for k in range(14):
        hoop(paint, (0, 0.85 + k * 0.23, 0), 1.62 + 0.28 * math.sin(math.pi * (k + 0.5) / 14), 0.06, BLUE[(k % 2) + 1], spin_x(math.pi / 2), 22, sides=4)
    lathe(paint, (0, 4.1, 0), [(1.2, 0.0), (2.2, 0.2), (2.2, 0.7)], WOOD, 18)
    rod(paint, (1.0, 4.6, 0.4), (3.4, 7.6, 1.0), 0.1, STEEL, 8)
    hoop(paint, (3.52, 7.75, 1.03), 0.2, 0.05, STEEL, spin_z(-0.66), 12)
    previous = v(1.7, 3.4, 0.6)
    for step in range(1, 17):
        s = step / 16
        spot = v(1.7 + s * 2.6, 3.4 - 3.3 * s + math.sin(s * math.pi * 3) * 0.5, 0.6 + math.sin(s * math.pi * 2) * 1.3)
        rod(paint, previous, spot, 0.05, BLUE, 5)
        previous = spot


def key(paint, glow):
    hoop(paint, (0, 0.35, 3.2), 1.5, 0.35, GOLD, spin_x(math.pi / 2), 24, sides=8)
    hoop(paint, (0, 0.35, 3.2), 0.65, 0.16, GOLD, spin_x(math.pi / 2), 18, sides=6)
    rod(paint, (0, 0.35, 1.7), (0, 0.35, -3.8), 0.36, GOLD, 10)
    for z, width in ((-3.5, 1.3), (-2.5, 0.9)):
        box(paint, (width / 2, 0.35, z), (width, 0.6, 0.55), GOLD)
    for z in (1.4, 0.9):
        hoop(paint, (0, 0.35, z), 0.42, 0.1, SUN, None, 16)
    # A paper tag on a string.
    box(paint, (-3.2, 0.06, 3.6), (2.0, 0.1, 1.2), CREAM, spin_y(0.4))
    rod(paint, (-1.3, 0.35, 3.4), (-2.5, 0.14, 3.4), 0.05, RED, 5)


def envelopes(paint, glow):
    for k, (y, turn) in enumerate(((0.12, 0.2), (0.38, -0.35), (0.66, 0.05))):
        matrix = spin_y(turn)
        box(paint, (0, y, 0), (5.4, 0.22, 3.6), CREAM[k], matrix)
        for side in (-1, 1):
            a = matrix @ v(side * 2.6, 0, -1.7)
            b = matrix @ v(0, 0, 0.25)
            rod(paint, (a.x, y + 0.125, a.z), (b.x, y + 0.125, b.z), 0.035, c("#cbab86"), 4)
    seal = spin_y(0.05) @ v(0, 0, 0.35)
    lathe(paint, (seal.x, 0.76, seal.z), [(0.6, 0.0), (0.52, 0.2), (0.3, 0.24)], RED, 14)
    box(paint, (1.7, 0.8, -0.9), (0.8, 0.06, 1.0), TEAL, spin_y(0.05))


def musicbox(paint, glow, drum):
    """An open music box; its drum turns about the line along x."""
    box(paint, (0, 0.9, 0), (6.0, 1.8, 3.8), LEATHER)
    for y in (0.1, 1.75):
        box(paint, (0, y, 0), (6.15, 0.18, 3.95), GOLD)
    box(paint, (0, 1.82, 0), (5.5, 0.08, 3.3), c("#4a2340"))
    # The open lid, with a mirror in it.
    lid = spin_x(-0.32)
    box(paint, (0, 4.1, -2.6), (6.0, 4.4, 0.35), LEATHER, lid)
    box(glow, (0, 4.15, -2.4), (4.8, 3.2, 0.06), GLASS, lid)
    box(glow, (-1.4, 4.5, -2.34), (0.18, 2.0, 0.04), WHITE, lid @ spin_z(-0.5))
    for x in (-2.5, 2.5):
        rod(paint, (x, 1.8, 0.2), (x, 3.0, 0.2), 0.14, STEEL, 8)
    # The comb that the pins pluck.
    for k in range(14):
        box(paint, (-1.95 + k * 0.3, 2.9, 1.35), (0.2, 0.08, 0.9 - k * 0.025), STEEL)
    # The drum and its pins, around the zero point.
    lathe(drum, (-2.4, 0, 0), [(0.82, 0.0), (0.82, 4.8)], GOLD, 20, spin_z(-math.pi / 2))
    for k in range(44):
        a = TAU * ((k * 5) % 16) / 16
        x = -2.1 + (k * 4.2 / 43)
        rod(drum, (x, 0.8 * math.cos(a), 0.8 * math.sin(a)), (x, 1.0 * math.cos(a), 1.0 * math.sin(a)), 0.05, STEEL, 5)


def parcel(paint, glow):
    for at, size, color, ribbon, turn in (
        ((0, 1.5, 0), (3.6, 3.0, 3.6), TEAL, RED, 0.3),
        ((3.0, 0.9, 1.6), (2.2, 1.8, 2.2), PLUM, SUN, -0.5),
        ((0.2, 3.75, 0), (2.0, 1.5, 2.0), SUN, BLUE, 0.75),
    ):
        matrix = spin_y(turn)
        box(paint, at, size, color, matrix)
        box(paint, at, (0.45, size[1] + 0.04, size[2] + 0.04), ribbon, matrix)
        box(paint, at, (size[0] + 0.04, size[1] + 0.04, 0.45), ribbon, matrix)
        top = at[1] + size[1] / 2
        if at[1] > 3:
            for side in (-1, 1):
                hoop(paint, (at[0] + side * 0.4, top + 0.3, at[2]), 0.38, 0.1, ribbon, matrix @ spin_z(side * 0.7), 14)


def candle(paint, glow, flame):
    lathe(paint, (0, 0, 0), [(2.2, 0.0), (2.4, 0.3), (1.0, 0.45), (0.9, 0.9)], GOLD, 18)
    hoop(paint, (2.5, 0.55, 0), 0.75, 0.18, GOLD, None, 16)
    lathe(paint, (0, 0.9, 0), [(0.85, 0.0), (0.85, 4.6), (0.65, 4.8)], CREAM, 14)
    for a, drop in ((0.3, 1.4), (2.4, 0.8), (4.1, 2.0)):
        x, z = 0.82 * math.cos(a), 0.82 * math.sin(a)
        rod(paint, (x, 5.5 - drop, z), (x, 5.6, z), 0.16, CREAM[2], 6)
        ball(paint, (x, 5.5 - drop, z), 0.2, CREAM[2], 8, 5)
    rod(paint, (0, 5.6, 0), (0, 6.05, 0), 0.06, INK)
    # The flame stands on the zero point, which the page puts on the wick.
    lathe(flame, (0, 0, 0), [(0.08, 0.0), (0.42, 0.35), (0.3, 0.8), (0.01, 1.5)], FLAME, 10)
    lathe(flame, (0, 0.12, 0), [(0.04, 0.0), (0.22, 0.25), (0.01, 0.75)], FLAME_CORE, 8)


def watch(paint, glow, hand):
    """An open pocket watch that lies on its back, seen from the way."""
    tilt = spin_x(0.95)
    at = v(0, 2.6, 0)

    def spot(x, y, z):
        return at + tilt @ v(x, y, z)

    lathe(paint, spot(0, -0.6, 0), [(2.9, 0.0), (3.2, 0.35), (3.0, 0.62)], GOLD, 28, tilt)
    disc(paint, spot(0, 0.03, 0), 2.75, CREAM[0], 28, tilt)
    for k in range(12):
        a = TAU * k / 12
        long = 0.55 if k % 3 == 0 else 0.3
        radius = 2.5 - long / 2
        box(paint, spot(radius * math.sin(a), 0.05, -radius * math.cos(a)), (0.14, 0.03, long), INK, tilt @ spin_y(-a))
    box(paint, spot(0.55, 0.08, -0.35), (1.5, 0.05, 0.18), INK, tilt @ spin_y(0.57))
    ball(paint, spot(0, 0.15, 0), 0.18, RED, 8, 5, tilt)
    hoop(paint, spot(0, -0.3, -3.65), 0.5, 0.14, GOLD, tilt @ spin_x(math.pi / 2), 16)
    # The prop that holds it up, and its chain over the table.
    rod(paint, (0, 0.1, -1.6), (0, 2.9, -0.4), 0.2, GOLD, 8)
    for k in range(11):
        x = 2.6 + k * 0.42
        z = 1.7 + math.sin(k * 0.55) * 1.1
        hoop(paint, (x, 0.12 + (k % 2) * 0.05, z), 0.28, 0.07, GOLD, spin_x(math.pi / 2) if k % 2 == 0 else spin_y(0.5), 10, sides=5)
    # The hand that goes round, flat around the zero point.
    box(hand, (0, 0, -1.0), (0.1, 0.04, 2.4), RED)
    ball(hand, (0, 0, -2.15), (0.16, 0.05, 0.16), RED, 8, 5)


def compass(paint, glow, needle):
    lathe(paint, (0, 0, 0), [(3.0, 0.0), (3.2, 0.5), (3.0, 1.0)], LEATHER, 26)
    hoop(paint, (0, 1.05, 0), 2.85, 0.16, GOLD, spin_x(math.pi / 2), 36)
    disc(paint, (0, 1.02, 0), 2.75, CREAM[0], 28)
    for k in range(16):
        a = TAU * k / 16
        long = 1.3 if k % 4 == 0 else 0.5
        radius = 2.5 - long / 2
        plate(
            paint,
            (radius * math.sin(a), 1.05, -radius * math.cos(a)),
            [(-0.16, 0), (0, -long / 2), (0.16, 0), (0, long / 2)],
            0.02,
            BLUE if k % 4 == 0 else INK,
            turn=spin_y(-a) @ spin_x(-math.pi / 2),
        )
    for way, color in ((1, RED), (-1, STEEL)):
        plate(needle, (0, 0, 0), [(-0.3, 0), (0.3, 0), (0, way * 2.2)][:: way], 0.1, color, turn=spin_x(-math.pi / 2))
    ball(needle, (0, 0.08, 0), 0.24, GOLD, 10, 5)


def ink(paint, glow):
    lathe(paint, (0, 0, 0), [(1.9, 0.0), (2.1, 0.4), (2.1, 2.3), (1.0, 2.9), (0.9, 3.5), (1.1, 3.7)], tones("#38416f", "#262c52", "#4d5894"), 8)
    box(paint, (0, 1.4, 2.0), (1.7, 1.1, 0.12), CREAM)
    box(glow, (-1.45, 1.4, 1.52), (0.14, 1.5, 0.06), GLASS, spin_y(-0.75))
    # A quill that stands in it.
    top = v(2.6, 8.4, -0.6)
    foot = v(0.1, 2.6, 0)
    rod(paint, foot, top, 0.09, CREAM, 6)
    along = (top - foot).normalized()
    across = along.cross(v(0, 0, 1)).normalized()
    for k in range(14):
        share = 0.35 + k * 0.047
        middle = foot.lerp(top, share)
        reach = 1.25 * math.sin(math.pi * (k + 1) / 16) + 0.1
        for side in (-1, 1):
            tip = middle + across * side * reach + along * 0.75
            paint.face([middle, tip, middle + along * 0.3], first(TEAL if k % 3 else WHITE))


PIPS = {1: ((0, 0),), 2: ((-1, -1), (1, 1)), 3: ((-1, -1), (0, 0), (1, 1)), 4: ((-1, -1), (1, -1), (-1, 1), (1, 1)), 5: ((-1, -1), (1, -1), (0, 0), (-1, 1), (1, 1))}


def dice(paint, glow):
    for at, size, turn, shown in (((0, 1.1, 0), 2.2, 0.4, (5, 3, 2)), ((2.7, 0.75, 1.5), 1.5, -0.25, (4, 1, 3))):
        matrix = spin_y(turn)
        box(paint, at, (size,) * 3, CREAM, matrix)
        # The face on top, the face to the front and the face to the side.
        for number, face in zip(shown, (Matrix.Identity(3), spin_x(math.pi / 2), spin_z(-math.pi / 2))):
            for x, z in PIPS[number]:
                spot = Vector(at) + matrix @ face @ v(x * size * 0.26, size / 2 + 0.01, z * size * 0.26)
                disc(paint, spot, size * 0.09, RED[0] if number == 1 else INK, 10, matrix @ face)


def bread(paint, glow):
    ball(paint, (0, 1.2, 0), (2.9, 1.6, 1.8), BREAD, 14, 9)
    for x in (-1.4, 0.0, 1.4):
        ball(paint, (x, 2.55 - abs(x) * 0.18, 0), (0.22, 0.14, 1.15), BREAD[2], 8, 5, spin_y(0.5))
    for k in range(9):
        ball(paint, (random.uniform(-4.2, -2.6), 0.2, random.uniform(-1.6, 1.8)), 0.22 + random.random() * 0.2, BREAD, 6, 4)


def potion(paint, glow):
    for x, z, size, liquid in ((0, 0, 1.0, "#ff6f9c"), (3.0, 1.0, 0.65, "#5fe0c0"), (-2.4, 1.6, 0.5, "#a58cff")):
        lathe(glow, (x, 0, z), [(1.1 * size, 0.0), (2.0 * size, 0.9 * size), (1.9 * size, 2.1 * size)], c(liquid), 14, cap=True)
        lathe(paint, (x, 2.1 * size, z), [(1.9 * size, 0.0), (1.1 * size, 1.3 * size), (0.6 * size, 1.7 * size), (0.6 * size, 3.0 * size), (0.8 * size, 3.2 * size)], (c("#cfeef6"), c("#acd8e8")), 14, cap=False)
        lathe(paint, (x, 5.15 * size, z), [(0.6 * size, 0.0), (0.72 * size, 0.7 * size)], WOOD, 10)
        for k in range(3):
            ball(glow, (x + math.sin(k * 2.3) * 0.9 * size, (1.2 + k * 0.5) * size, z + 1.95 * size), 0.14 * size, WHITE, 6, 4)


def gem(paint, glow):
    """A cluster of crystals that fell out of a pouch."""
    for x, z, height, radius, lean, color in (
        (0, 0, 5.0, 1.1, 0.05, "#7fd8ff"),
        (1.5, 0.7, 3.2, 0.75, -0.4, "#b39bff"),
        (-1.4, 0.5, 2.6, 0.65, 0.45, "#7fffd4"),
        (0.2, 1.7, 1.8, 0.5, 0.1, "#ff9fd0"),
    ):
        lathe(glow, (x, 0, z), [(radius * 0.8, 0.0), (radius, height * 0.65), (0.01, height)], (c(color), linear(color)), 6, spin_z(lean))
    hoop(paint, (0, 0.3, 0.4), 2.3, 0.42, LEATHER, spin_x(math.pi / 2), 22)


def lamp(paint, glow):
    """A great desk lamp beside the table."""
    lathe(paint, (0, 0, 0), [(5.0, 0.0), (5.0, 0.8), (1.4, 1.6)], TEAL, 20)
    rod(paint, (0, 1.4, 0), (3.5, 14.0, 0), 0.55, TEAL, 10)
    rod(paint, (3.5, 14.0, 0), (-4.5, 23.0, 0), 0.5, TEAL, 10)
    for at in ((3.5, 14.0, 0), (-4.5, 23.0, 0)):
        ball(paint, at, 1.0, GOLD)
    tilt = spin_z(-0.65)
    head = v(-6.2, 22.2, 0)
    lathe(paint, head + tilt @ v(0, -3.0, 0), [(4.4, 0.0), (1.4, 3.2), (0.8, 3.9)], TEAL, 22, tilt, cap=False)
    disc(glow, head + tilt @ v(0, -2.7, 0), 4.0, LAMP, 22, tilt @ spin_x(math.pi))
    ball(glow, head + tilt @ v(0, -2.9, 0), 1.5, WHITE, 12, 8)


# ---------------------------------------------------------------- what moves along the table


def beetle(paint, glow, turner):
    """A wind-up beetle that walks toward -z; the key on its back turns."""
    ball(paint, (0, 0.75, 0.15), (0.9, 0.62, 1.15), RED, 14, 8)
    ball(paint, (0, 0.65, -1.15), (0.55, 0.42, 0.45), INK, 12, 7)
    box(paint, (0, 1.37, 0.2), (0.05, 0.04, 1.9), INK)
    for x, z in ((-0.45, -0.25), (0.45, -0.25), (-0.5, 0.55), (0.5, 0.55)):
        ball(paint, (x, 1.22, z), (0.2, 0.1, 0.2), INK, 8, 4)
    for x in (-0.28, 0.28):
        ball(glow, (x, 0.82, -1.5), 0.13, WHITE, 8, 5)
        rod(paint, (x * 0.6, 0.95, -1.4), (x * 2.0, 1.55, -1.85), 0.035, INK)
        ball(paint, (x * 2.0, 1.55, -1.85), 0.09, INK, 6, 4)
    for side in (-1, 1):
        for z in (-0.55, 0.15, 0.85):
            rod(paint, (side * 0.65, 0.55, z), (side * 1.25, 0.05, z + 0.1), 0.07, INK)
    # The key, around the zero point.
    rod(turner, (0, 0, 0), (0, 0.55, 0), 0.07, GOLD, 8)
    for side in (-1, 1):
        hoop(turner, (side * 0.28, 0.8, 0), 0.28, 0.08, GOLD, None, 14)


def marble(paint, glow):
    """A glass marble with a twist inside, around its middle."""
    ball(paint, (0, 0, 0), 0.7, (c("#6fb8ff"), c("#4d8fe0"), c("#a8dcff")), 16, 10)
    for k in range(3):
        hoop(glow, (0, 0, 0), 0.705, 0.04, c(("#ffffff", "#ffd45a", "#ff7a9c")[k]), spin_y(k * 1.05) @ spin_x(0.5 * k), 26, sides=4)


# ---------------------------------------------------------------- the two ends of the way


def strap(paint, glow):
    """The strap of the satchel, which arches over the start of the tape."""
    turn = None
    hoop(paint, (0, 0.2, 0), 4.6, 0.42, LEATHER, turn, 40, 0.0, math.pi, 8)
    for k in range(1, 20):
        a = math.pi * k / 20
        ball(paint, (4.6 * math.cos(a), 0.2 + 4.6 * math.sin(a), 0.43), 0.07, CREAM[0], 6, 4)
    # The buckle at its top.
    for x in (-0.6, 0.6):
        rod(paint, (x, 4.45, 0.45), (x, 5.2, 0.45), 0.1, GOLD, 8)
    for y in (4.45, 5.2):
        rod(paint, (-0.6, y, 0.45), (0.6, y, 0.45), 0.1, GOLD, 8)
    rod(paint, (-0.6, 4.82, 0.55), (0.35, 4.82, 0.62), 0.07, GOLD, 6)
    for x in (-4.6, 4.6):
        box(paint, (x, 0.25, 0), (1.3, 0.7, 1.3), GOLD)


# The satchel at the end of the way: how wide, how high and how deep it is.
BAG = {"width": 15.0, "height": 8.0, "depth": 7.0}


def satchel(paint, glow, flap):
    """The satchel itself, lying with its mouth toward who comes. Returns where its flap hangs."""
    w, h, d = BAG["width"], BAG["height"], BAG["depth"]
    # The back, the sides and the bottom of the bag; the front is its open mouth.
    box(paint, (0, h / 2, -d), (w, h, 0.6), LEATHER)
    for x in (-w / 2, w / 2):
        box(paint, (x, h / 2, -d / 2), (0.7, h, d), LEATHER)
        lathe(paint, (x, 0, 0), [(0.75, 0.0), (0.75, h)], LEATHER, 10)
    box(paint, (0, 0.25, -d / 2), (w, 0.5, d), LEATHER)
    box(paint, (0, h, -d * 0.72), (w, 0.5, d * 0.56), LEATHER)
    # The lining, and what shines inside.
    box(glow, (0, h * 0.5, -d + 0.34), (w - 1.0, h - 0.9, 0.05), c("#5a2a55"))
    # A heap of coins, and the treasures that lie on it.
    reach = (w / 2 - 0.9, 2.2, d / 2 - 0.6)
    ball(paint, (0, 0.4, -d / 2), reach, (GOLD[0], GOLD[1]), 26, 10)
    for k in range(90):
        x = random.uniform(-reach[0] + 0.5, reach[0] - 0.5)
        z = -d / 2 + random.uniform(-reach[2] + 0.4, reach[2] - 0.2)
        high = 1 - (x / reach[0]) ** 2 - ((z + d / 2) / reach[2]) ** 2
        y = 0.35 + reach[1] * math.sqrt(max(high, 0.0))
        kind = random.randrange(3)
        if kind == 0:
            lathe(paint, (x, y, z), [(0.7, 0.0), (0.7, 0.2)], GOLD, 14, spin_x(random.uniform(-0.6, 0.6)) @ spin_z(random.uniform(-0.6, 0.6)))
        elif kind == 1:
            lathe(glow, (x, y, z), [(0.35, 0.0), (0.48, 0.65), (0.01, 1.25)], c(random.choice(("#7fd8ff", "#b39bff", "#7fffd4", "#ff9fd0"))), 6, spin_z(random.uniform(-0.8, 0.8)))
        else:
            box(paint, (x, y, z), (0.9, 0.8, 0.9), random.choice((TEAL, RED, SUN, BLUE)), spin_y(random.random() * 3) @ spin_z(random.uniform(-0.4, 0.4)))
    # Stitches around the mouth, and the pockets at the sides.
    for k in range(22):
        y = 0.4 + k * (h - 0.8) / 21
        for x in (-w / 2 + 0.05, w / 2 - 0.05):
            ball(paint, (x, y, 0.75), 0.11, CREAM[0], 6, 4)
    for side in (-1, 1):
        box(paint, (side * (w / 2 + 0.9), 2.2, -d / 2), (1.4, 4.0, d * 0.7), LEATHER[1])
        box(paint, (side * (w / 2 + 0.95), 4.35, -d / 2), (1.6, 0.5, d * 0.75), LEATHER[2])
        ball(paint, (side * (w / 2 + 1.75), 3.8, -d / 2), 0.35, GOLD)
    # The flap, which hangs from the top of the mouth, built around its hinge.
    drop = h * 0.78
    outline = [(-w / 2, 0), (-w / 2, -drop + 1.6), (-w / 2 + 1.8, -drop), (w / 2 - 1.8, -drop), (w / 2, -drop + 1.6), (w / 2, 0)]
    plate(flap, (0, 0, 0), outline, 0.45, LEATHER, LEATHER[2])
    for x, y in zip((-w / 2 + 0.7, w / 2 - 0.7), (0, 0)):
        for k in range(10):
            ball(flap, (x, y - 0.4 - k * 0.47, 0.28), 0.11, CREAM[0], 6, 4)
    for x in (-3.6, 3.6):
        box(flap, (x, -drop * 0.62, 0.3), (1.2, drop * 0.75, 0.25), LEATHER[1])
        for bx in (-0.75, 0.75):
            rod(flap, (x + bx, -drop - 0.15, 0.5), (x + bx, -drop + 0.95, 0.5), 0.15, GOLD, 8)
        for by in (-0.15, 0.95):
            rod(flap, (x - 0.75, -drop + by, 0.5), (x + 0.75, -drop + by, 0.5), 0.15, GOLD, 8)
    hinge = (0, h + 0.1, -d * 0.44)
    box(paint, (0, h + 0.05, -d * 0.44), (w + 0.3, 0.4, 0.5), LEATHER[2])
    return hinge


# ---------------------------------------------------------------- the room around the table


def sky(glow):
    """The dome of the room: dark under the table, warm near it and deep blue above."""
    stops = ((-1.0, "#241430"), (-0.25, "#4a2848"), (-0.03, "#b8667a"), (0.08, "#f2a678"), (0.26, "#a8718f"), (0.55, "#4d4378"), (1.0, "#1e2048"))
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
    # Lights that hang far off, like those of a room that is out of focus.
    for _ in range(120):
        a = random.random() * TAU
        up = random.uniform(0.04, 0.6)
        reach = 255.0
        at = v(reach * math.cos(up) * math.cos(a), reach * math.sin(up), reach * math.cos(up) * math.sin(a))
        ball(glow, at, random.uniform(0.35, 1.5), c(random.choice(("#ffd9a0", "#ffb0a8", "#c8d0ff", "#fff0c8"))), 8, 5)


def window(paint, glow):
    """A window of the room, with the moon in it."""
    box(glow, (0, 0, -0.2), (22.0, 26.0, 0.2), c("#2d3a78"))
    lathe(glow, (4.5, 6.0, 0.0), [(3.2, 0.0), (3.2, 0.1)], c("#fff2c8"), 24, spin_x(math.pi / 2))
    for _ in range(26):
        ball(glow, (random.uniform(-10, 10), random.uniform(-11, 12), 0.0), random.uniform(0.08, 0.2), WHITE, 6, 4)
    for x in (-11.0, 0.0, 11.0):
        box(paint, (x, 0, 0.2), (1.0, 27.0, 0.8), WOOD)
    for y in (-13.0, 0.0, 13.0):
        box(paint, (0, y, 0.2), (23.0, 1.0, 0.8), WOOD)
    for side in (-1, 1):
        for k in range(5):
            lathe(paint, (side * (13.0 + k * 1.3), -14.0, 0.6), [(1.0, 0.0), (0.75, 14.0), (1.0, 29.0)], RED, 8)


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
    scene = make_scene("Solaris_Satchel", ("satchel_",))
    lit = make_material("satchel_paint")
    shine = make_material("satchel_glow")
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
        return mesh(f"satchel_{name}_paint"), mesh(f"satchel_{name}_glow")

    # The same table at every run.
    random.seed(41)
    table(mesh("satchel_table_paint"))
    tape(mesh("satchel_tape_paint"))
    for name, build in (("spool", spool), ("buttons", buttons), ("matchboxes", matchboxes), ("books", books)):
        build(mesh(f"satchel_{name}_paint"), mesh(f"satchel_{name}_tint"))
    for build in (jar, coins, pencil, scissors, thread, key, envelopes, parcel, ink, dice, bread, potion, gem, lamp):
        build(*pair(build.__name__))
    teacup(*pair("teacup"), moving("satchel_steam_spark", (0, 3.2, 0)))
    musicbox(*pair("musicbox"), moving("satchel_drum_move", (0, 2.7, 0.2)))
    candle(*pair("candle"), moving("satchel_flame_spark", (0, 5.95, 0)))
    tilted = v(0, 2.6, 0) + spin_x(0.95) @ v(0, 0.2, 0)
    watch(*pair("watch"), moving("satchel_hand_spark", tilted))
    compass(*pair("compass"), moving("satchel_needle_move", (0, 1.25, 0)))
    beetle(*pair("beetle"), moving("satchel_winder_move", (0, 1.35, 0.55)))
    marble(*pair("marble"))
    strap(*pair("strap"))
    flap = moving("satchel_flap_move", (0, 0, 0))
    pivots["satchel_flap_move"] = [round(value, 3) for value in satchel(*pair("bag"), flap)]
    window(*pair("window"))
    sky(mesh("satchel_sky_glow"))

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
        export(os.path.join(FOLDER, "satchel.glb"), normals=False)
    finally:
        meshopt.EXP_FILTER_BITS = bits

    layout = {
        "tape": TAPE,
        "table": TABLE,
        "stands": STANDS,
        "icon": ICON,
        "tilt": 0.95,
        "bag": BAG,
        "pivots": pivots,
    }
    with open(os.path.join(FOLDER, "satchel.json"), "w", encoding="utf-8", newline="\n") as handle:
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
            copy = bpy.data.objects.new("satchel_show", source.data)
            scene.collection.objects.link(copy)
            copy.location = (spot.x, -spot.z, spot.y)
            copy.rotation_euler = (0, 0, yaw)
            copy.scale = (scale,) * 3

    size = TABLE["segment"]
    for k in range(10):
        show("satchel_table", (0, 0, -k * size + size / 2))
    for k in range(18):
        show("satchel_tape", (0, 0, -(k + 0.5) * TAPE["segment"]))
    show("satchel_strap", (0, 0, -7.5))
    for row in range(14):
        for line, kinds in (("near", ("spool", "buttons")), ("far", ("matchboxes", "books"))):
            spec = STANDS[line]
            for side in (-1, 1):
                at = (side * spec["x"], 0, -(STANDS["first"] + row * STANDS["step"] + spec["shift"]))
                show(f"satchel_{kinds[(row + (side > 0)) % 2]}", at)
    things = ("jar", "teacup", "coins", "thread", "musicbox", "candle", "watch", "ink", "compass", "parcel", "potion", "gem", "dice", "bread", "key", "scissors", "envelopes", "pencil")
    moves = {"teacup": "steam", "musicbox": "drum", "candle": "flame", "watch": "hand", "compass": "needle"}
    for index, name in enumerate(things):
        side = -1 if index % 2 == 0 else 1
        at = (side * 11.5, 0, -(8 + index * 4.2))
        show(f"satchel_{name}", at, -side * 0.5)
        if name in moves:
            show(f"satchel_{moves[name]}", at, -side * 0.5)
    show("satchel_beetle", (-1.2, 0, -15))
    show("satchel_winder", (-1.2, 0, -15))
    show("satchel_marble", (1.1, 0.7, -19))
    show("satchel_lamp", (-27, -2, -48))
    show("satchel_window", (40, 18, -90), -0.5)
    show("satchel_bag", (0, 0, -70))
    show("satchel_flap", (0, 0, -70))
    show("satchel_sky", (0, 0, -30))
    for obj in originals:
        obj.hide_set(True)
        obj.hide_render = True
    bpy.context.view_layer.update()
    print("[satchel] done")


main()
