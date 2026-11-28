"""Builds the Chatter Market, the walk of the Dialogues room.
Writes src/assets/dialogues/chatter.glb and src/assets/dialogues/chatter.json.

    blender --background --factory-startup --python scripts/build-chatter.py

It also runs in an open Blender: it only makes (or remakes) its own scene, "Solaris_Chatter",
and leaves every other scene alone. The model is original low-poly work and holds no game assets.

A market street on a bright morning. Little peg folk stand in twos and threes before the stalls
and talk, and what they say floats over them in balloons that the page draws. Pigeons peck on
the cobbles and take wing when the visitor comes, bunting sways across the street, cats sit on
crates, and at the far end a bell tower rings. The page lays the street, the stalls, the folk
and the houses along the way, so the script only models one of each.

Positions in this script and in the JSON file are those of the page: x to the right, y up and z
toward the visitor. "blender" turns them into Blender's coordinates.

The meshes are painted with vertex colors. A name ends in what the page does with the mesh:
"_paint" is lit, "_glow" shines by itself, "_tint" is lit in a color that the page chooses, and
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
FOLDER = os.path.join(ROOT, "src", "assets", "dialogues")

# The street: how far to each side of the middle one can walk, half the width of the cobbles and
# the length of one segment.
STREET = {"walk": 2.0, "half": 3.4, "segment": 8.0}
# The groups: where the first one is, how far apart those of one side are (the other side is half
# a step on), how far to the side the middle of a group and its stall are, and the height of the
# middle of its balloon.
GROUPS = {"first": 11.0, "step": 6.4, "x": 3.3, "stall": 5.4, "balloon": 2.5}
# Where the folk of a group stand around its table: along the street and away from it, before the
# group is turned to face the street.
SPOTS = [[-0.9, 0.15], [0.9, 0.1], [0.05, -0.75]]
# The height of the strings of flags, and of the bell and the clock of the tower.
BUNTING = 5.6
HOUSE = {"x": 10.8, "step": 6.6}


def c(color):
    return linear(color)


def v(x, y, z):
    return Vector((x, y, z))


def tones(base, shade, light):
    return (c(base), c(shade), c(light))


INK = c("#2a2145")
WHITE = c("#ffffff")
WOOD = tones("#b9774a", "#8f5636", "#d29a68")
DARKWOOD = tones("#7d4e35", "#5e3826", "#996544")
CREAM = tones("#fff1da", "#ecd5b6", "#fffaf0")
SAND = tones("#e8c795", "#cba673", "#f6dbb0")
ROSE = tones("#ef9c93", "#d17870", "#ffbab0")
MINT = tones("#9ed9c3", "#76b8a2", "#bfeeda")
SKY = tones("#a5cdee", "#7fa8d0", "#c5e2fb")
RED = tones("#e4604f", "#b83f3c", "#ff8a72")
SUN = tones("#ffc94d", "#dd9a2f", "#ffe08a")
TEAL = tones("#49b3a8", "#2d847f", "#76d3c4")
BLUE = tones("#6c80d8", "#4d5cab", "#94a8ee")
PLUM = tones("#8d5f9e", "#6b4380", "#ad7fbd")
STONE = tones("#c9bfb4", "#a89d95", "#ded6cc")
GREEN = tones("#7cc46c", "#55994e", "#a0dd8c")
STEEL = tones("#aab0c8", "#7f86a4", "#ced3e6")
BREAD = tones("#d99a54", "#b0703a", "#f0bd7c")
SKIN = ("#f6d2ae", "#e3b189", "#c98f66", "#fbe0c4")
HAIR = ("#4a3228", "#2a2145", "#b5652f", "#e0b45c")
COBBLE = ("#d8c3a5", "#cfb89b", "#e0ccb0", "#c6ae94", "#d3bfae")
BRASS = tones("#f2b843", "#bd832a", "#ffd97a")
LAMP = c("#fff0b8")
WINDOW = c("#ffe9a8")
PANE = c("#7fa9d6")
# The page paints a "_tint" mesh in one color; these three give it light and shade.
TINT = (c("#ffffff"), c("#d9d9e6"), c("#f2f2f8"))


# ---------------------------------------------------------------- shapes, with y up


def first(color):
    return color[0] if isinstance(color, tuple) else color


def quad_strip(shape, low, high, color):
    count = len(low)
    for i in range(count):
        j = (i + 1) % count
        shade = color[i % len(color)] if isinstance(color, tuple) else color
        shape.face([low[i], low[j], high[j], high[i]], shade)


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


def plate(shape, at, outline, depth, color, edge=None, turn=None):
    """A flat thing in the plane of x and y with some depth, from its outline."""
    matrix = place(at, turn)
    front = [matrix @ v(x, y, depth / 2) for x, y in outline]
    back = [matrix @ v(x, y, -depth / 2) for x, y in outline]
    shape.face(front, first(color))
    shape.face(back[::-1], first(color))
    quad_strip(shape, back, front, edge or color)


def disc(shape, at, radius, color, sides=12, turn=None):
    matrix = place(at, turn)
    shape.face(
        [matrix @ v(radius * math.cos(TAU * i / sides), radius * math.sin(TAU * i / sides), 0) for i in range(sides)],
        color,
    )


# ---------------------------------------------------------------- the street


def street(paint):
    """One segment: cobbles in the middle, paving at the sides and grass behind the houses."""
    half, long = STREET["half"], STREET["segment"]
    box(paint, (0, -0.2, 0), (40.0, 0.3, long), c("#9c8a78"))
    columns, rows = 10, 14
    width, depth = half * 2 / columns, long / rows
    for row in range(rows):
        shift = width / 2 if row % 2 else 0.0
        for column in range(columns + (1 if shift else 0)):
            left = max(-half + column * width - shift, -half)
            right = min(-half + (column + 1) * width - shift, half)
            z = -long / 2 + (row + 0.5) * depth
            box(paint, ((left + right) / 2, -0.04, z), (right - left - 0.045, 0.06, depth - 0.045), c(random.choice(COBBLE)))
    for side in (-1, 1):
        # A curb, and then big flat stones.
        box(paint, (side * (half + 0.14), -0.01, 0), (0.24, 0.1, long), STONE)
        for row in range(4):
            for column in range(3):
                x = side * (half + 1.2 + column * 1.9)
                z = -long / 2 + (row + 0.5) * long / 4
                box(paint, (x, -0.05, z), (1.84, 0.06, long / 4 - 0.06), c(random.choice(("#ecdcc2", "#e4d2b8", "#f0e2ca"))))
        box(paint, (side * 14.6, -0.04, 0), (11.0, 0.05, long), c("#9fd07e"))


# ---------------------------------------------------------------- the stalls, facing +z


def awning(paint, tint, width, high, deep, style):
    """Posts, and a striped roof: the stripes of the page's color lie between white ones."""
    for x in (-width / 2, width / 2):
        rod(paint, (x, 0, -deep / 2), (x, high + 0.5, -deep / 2), 0.07, DARKWOOD)
        rod(paint, (x, 0, deep / 2), (x, high, deep / 2), 0.07, DARKWOOD)
    stripes = 9
    step = (width + 0.4) / stripes
    for k in range(stripes):
        x = -(width + 0.4) / 2 + (k + 0.5) * step
        shape, color = (tint, TINT[0]) if k % 2 == 0 else (paint, c("#fffaf0"))
        back = (x, high + 0.62, -deep / 2 - 0.2)
        front = (x, high + 0.02, deep / 2 + 0.45)
        if style == "arched":
            middle = (x, high + 0.62, 0.15)
            parts = ((back, middle), (middle, front))
        else:
            parts = ((back, front),)
        for a, b in parts:
            along = Vector(b) - Vector(a)
            centre = (Vector(a) + Vector(b)) / 2
            box(shape, centre, (step, 0.07, along.length), color, spin_x(math.atan2(-along.y, along.z)))
        # The scallop that hangs from the front.
        outline = [(-step / 2, 0.0)] + [
            (step / 2 * math.cos(math.pi + math.pi * i / 6), 0.26 * math.sin(math.pi + math.pi * i / 6)) for i in range(1, 6)
        ] + [(step / 2, 0.0)]
        plate(shape, (x, high, deep / 2 + 0.46), outline, 0.04, color)


def counter(paint, width, color):
    box(paint, (0, 0.45, 0), (width, 0.9, 0.9), color)
    box(paint, (0, 0.95, 0.04), (width + 0.18, 0.1, 1.08), WOOD)
    for k in range(7):
        x = -width / 2 + (k + 0.5) * width / 7
        box(paint, (x, 0.45, 0.46), (width / 7 - 0.06, 0.72, 0.03), color[2] if k % 2 else color[1])


def teapot(paint, at, color, scale=1.0):
    x, y, z = at
    lathe(paint, at, [(0.1 * scale, 0), (0.22 * scale, 0.1 * scale), (0.2 * scale, 0.24 * scale), (0.09 * scale, 0.3 * scale)], color, 10)
    ball(paint, (x, y + 0.34 * scale, z), 0.05 * scale, DARKWOOD, 6, 4)
    rod(paint, (x + 0.18 * scale, y + 0.1 * scale, z), (x + 0.36 * scale, y + 0.27 * scale, z), 0.032 * scale, color)
    for a, b in (((-0.2, 0.22), (-0.32, 0.17)), ((-0.32, 0.17), (-0.2, 0.07))):
        rod(paint, (x + a[0] * scale, y + a[1] * scale, z), (x + b[0] * scale, y + b[1] * scale, z), 0.025 * scale, color)


def cup(paint, at, color):
    x, y, z = at
    lathe(paint, at, [(0.05, 0), (0.085, 0.11)], color, 8)
    disc(paint, (x, y + 0.112, z), 0.07, c("#8a5233"), 8, spin_x(-math.pi / 2))


def teastall(paint, tint, glow):
    counter(paint, 2.8, TEAL)
    awning(paint, tint, 3.0, 2.5, 1.2, "flat")
    teapot(paint, (-0.9, 1.0, 0.0), RED, 1.2)
    teapot(paint, (-0.3, 1.0, -0.15), BLUE, 0.9)
    for k in range(4):
        cup(paint, (0.25 + k * 0.28, 1.0, 0.2 - (k % 2) * 0.25), CREAM)
    # Shelves with jars of leaves.
    for y in (1.35, 1.85):
        box(paint, (0, y, -0.55), (2.7, 0.07, 0.3), DARKWOOD)
        for k in range(7):
            x = -1.15 + k * 0.38
            lathe(paint, (x, y + 0.03, -0.55), [(0.11, 0), (0.13, 0.2), (0.08, 0.26)], (GREEN, BREAD, PLUM)[(k + int(y * 2)) % 3], 8)
    for x in (-1.2, 1.2):
        lantern(paint, glow, (x, 2.05, 0.65))


def lantern(paint, glow, at, scale=1.0):
    x, y, z = at
    rod(paint, (x, y + 0.5 * scale, z), (x, y + 0.34 * scale, z), 0.012, INK)
    ball(glow, (x, y + 0.14 * scale, z), (0.17 * scale, 0.2 * scale, 0.17 * scale), (c("#ff8a5c"), c("#ffa06a")), 10, 6)
    for k in (0.34, -0.06):
        lathe(paint, (x, y + (k - 0.02) * scale, z), [(0.1 * scale, 0), (0.1 * scale, 0.05 * scale)], BRASS, 10)


def fruitstall(paint, tint, glow):
    counter(paint, 3.0, SUN)
    awning(paint, tint, 3.2, 2.45, 1.2, "arched")
    kinds = ((c("#e4453c"), 0.13), (c("#ffa62b"), 0.13), (c("#9fce4e"), 0.12), (c("#8d5fb0"), 0.09))
    for k, (color, radius) in enumerate(kinds):
        x = -1.14 + k * 0.76
        box(paint, (x, 1.1, 0.05), (0.68, 0.2, 0.75), WOOD, spin_x(0.22))
        for row in range(3):
            for column in range(3):
                at = (x - 0.2 + column * 0.2 + random.uniform(-0.02, 0.02), 1.28 - row * 0.045, -0.16 + row * 0.2)
                ball(paint, at, radius * 0.85, color, 7, 5)
        ball(paint, (x, 1.43, -0.05), radius * 0.85, color, 7, 5)
    # A melon at each end of the ground, and a sign that shines.
    for x, z in ((-1.85, 0.35), (-1.7, -0.15)):
        ball(paint, (x, 0.26, z), (0.28, 0.26, 0.28), GREEN, 10, 7)
    box(glow, (0, 1.95, -0.62), (1.1, 0.42, 0.05), LAMP)
    for x, color in ((-0.28, c("#e4453c")), (0.0, c("#ffa62b")), (0.28, c("#9fce4e"))):
        disc(glow, (x, 1.95, -0.585), 0.11, color, 10)


def paperstall(paint, tint, glow):
    counter(paint, 2.6, PLUM)
    awning(paint, tint, 2.8, 2.6, 1.2, "flat")
    # Strings of lanterns, and rolls of paper.
    for k in range(5):
        lantern(paint, glow, (-1.05 + k * 0.52, 1.95 - (k % 2) * 0.28, 0.5), 0.95)
    for k in range(8):
        x = -1.0 + k * 0.28
        rod(paint, (x, 1.07, -0.3), (x + 0.04, 1.07, 0.35), 0.075, (RED, CREAM, BLUE, SUN)[k % 4], 8)
    for k, color in enumerate((c("#ff8a72"), c("#76d3c4"), c("#ffe08a"))):
        plate(paint, (-0.75 + k * 0.75, 1.62, -0.5), [(0, 0.45), (0.3, 0.0), (0, -0.4), (-0.3, 0.0)], 0.04, color)
        rod(paint, (-0.75 + k * 0.75, 1.22, -0.5), (-0.68 + k * 0.75, 1.0, -0.45), 0.012, INK)


def breadstall(paint, tint, glow):
    counter(paint, 3.0, ROSE)
    awning(paint, tint, 3.2, 2.5, 1.2, "arched")
    for k in range(5):
        x = -1.15 + k * 0.42
        ball(paint, (x, 1.12, 0.18), (0.16, 0.13, 0.28), BREAD, 9, 6, spin_y(0.25))
    for k in range(4):
        rod(paint, (0.72 + k * 0.15, 1.0, -0.35), (0.66 + k * 0.21, 1.75, -0.45), 0.06, BREAD, 7)
    lathe(paint, (0.95, 1.0, -0.35), [(0.25, 0), (0.31, 0.3)], WOOD, 10)
    # A round oven that glows behind the counter.
    ball(paint, (-0.75, 0.9, -1.05), (0.75, 0.95, 0.55), STONE, 12, 8)
    disc(glow, (-0.75, 1.3, -0.49), 0.27, c("#ffb347"), 12)
    disc(glow, (-0.75, 1.26, -0.485), 0.15, c("#fff0a8"), 10)
    rod(paint, (-0.75, 1.7, -1.1), (-0.75, 2.4, -1.15), 0.14, STONE, 8)


# ---------------------------------------------------------------- the folk, facing +z


def folk(paint, tint, kind):
    """A peg person: a robe in the color the page picks, a round head, and its own hat or hair."""
    skin, hair = c(SKIN[kind]), c(HAIR[kind])
    wide = (0.36, 0.3, 0.4, 0.33)[kind]
    tall = (0.78, 0.9, 0.66, 0.82)[kind]
    lathe(tint, (0, 0.06, 0), [(wide, 0), (wide * 0.9, 0.12), (wide * 0.55, tall * 0.75), (0.15, tall)], TINT, 12)
    # Feet, a collar, a belt and two arms.
    for x in (-0.14, 0.14):
        ball(paint, (x, 0.06, 0.2), (0.1, 0.06, 0.14), DARKWOOD, 8, 4)
    lathe(paint, (0, tall - 0.04, 0), [(0.2, 0), (0.12, 0.09)], CREAM, 12)
    lathe(paint, (0, 0.06 + tall * 0.42, 0), [(wide * 0.75, 0), (wide * 0.69, 0.07)], INK, 12, cap=False)
    for side in (-1, 1):
        shoulder = (side * 0.2, tall - 0.1, 0.02)
        hand = (side * (wide + 0.08), tall * 0.55, 0.16)
        rod(tint, shoulder, hand, 0.075, TINT[1], 7)
        ball(paint, hand, 0.075, skin, 7, 5)
    head = tall + 0.3
    ball(paint, (0, head, 0), 0.28, skin, 14, 10)
    # The face: eyes, cheeks and a mouth.
    for x in (-0.1, 0.1):
        ball(paint, (x, head + 0.02, 0.265), (0.033, 0.05, 0.02), INK, 7, 5)
        disc(paint, (x * 1.75, head - 0.07, 0.25), 0.04, c("#f29a8c"), 8, spin_y(x * 3.4))
    box(paint, (0, head - 0.1, 0.272), (0.08, 0.028, 0.012), c("#8d3f43"))
    if kind == 0:
        # A wide straw hat.
        lathe(paint, (0, head + 0.17, 0), [(0.48, 0), (0.2, 0.09), (0.18, 0.22), (0.02, 0.25)], SUN, 14)
        ball(paint, (0, head + 0.04, -0.1), (0.27, 0.24, 0.24), hair, 12, 8)
    elif kind == 1:
        # A bun with a pin.
        ball(paint, (0, head + 0.1, -0.07), (0.305, 0.26, 0.28), hair, 12, 8)
        ball(paint, (0, head + 0.39, -0.08), 0.13, hair, 9, 7)
        rod(paint, (-0.2, head + 0.34, -0.08), (0.2, head + 0.46, -0.08), 0.018, BRASS)
    elif kind == 2:
        # A cap with a peak, and a moustache.
        lathe(paint, (0, head + 0.15, -0.02), [(0.29, 0), (0.25, 0.12), (0.06, 0.19)], BLUE, 14)
        box(paint, (0, head + 0.16, 0.27), (0.3, 0.035, 0.2), BLUE)
        for x in (-0.07, 0.07):
            ball(paint, (x, head - 0.065, 0.28), (0.075, 0.028, 0.025), hair, 7, 4, spin_z(x * 3))
    else:
        # Long hair with a ribbon.
        ball(paint, (0, head + 0.08, -0.06), (0.31, 0.28, 0.29), hair, 12, 8)
        ball(paint, (0, head - 0.2, -0.17), (0.25, 0.36, 0.14), hair, 10, 7)
        for side in (-1, 1):
            plate(paint, (side * 0.13, head + 0.33, -0.03), [(0, 0), (side * 0.18, 0.09), (side * 0.18, -0.09)], 0.05, RED)


def table(paint):
    """The barrel that a group stands around."""
    lathe(paint, (0, 0, 0), [(0.24, 0), (0.31, 0.22), (0.31, 0.42), (0.25, 0.62)], WOOD, 12)
    for y in (0.1, 0.5):
        lathe(paint, (0, y, 0), [(0.31, 0), (0.31, 0.05)], STEEL, 12, cap=False)
    lathe(paint, (0, 0.62, 0), [(0.38, 0), (0.38, 0.05)], DARKWOOD, 14)
    teapot(paint, (-0.1, 0.67, -0.05), TEAL, 0.75)
    for x, z in ((0.17, 0.1), (0.1, -0.2)):
        cup(paint, (x, 0.67, z), CREAM)


# ---------------------------------------------------------------- along the sides


def house(paint, glow, kind):
    """A town house that faces +z, with its door on the ground."""
    wall = (SAND, ROSE, MINT)[kind]
    roof = (RED, BLUE, PLUM)[kind]
    width = 5.6
    storeys = (2, 3, 2)[kind]
    high = 2.7 + (storeys - 1) * 2.3
    deep = 3.4
    box(paint, (0, high / 2, 0), (width, high, deep), wall)
    box(paint, (0, 0.3, deep / 2 + 0.02), (width + 0.1, 0.6, 0.06), STONE)
    for level in range(1, storeys + 1):
        y = 2.7 + (level - 1) * 2.3
        box(paint, (0, y, deep / 2 + 0.03), (width + 0.16, 0.16, 0.14), CREAM)
    # The roof: a gable along the street, or one toward it.
    rise = 1.7
    if kind == 1:
        outline = [(-width / 2 - 0.25, 0), (width / 2 + 0.25, 0), (0, rise + 0.4)]
        plate(paint, (0, high, 0), outline, deep + 0.4, roof[1], roof)
        plate(paint, (0, high + 0.05, deep / 2 + 0.22), [(-width / 2 + 0.3, 0), (width / 2 - 0.3, 0), (0, rise - 0.05)], 0.06, wall[2])
        disc(glow, (0, high + 0.65, deep / 2 + 0.27), 0.34, WINDOW, 14)
    else:
        outline = [(-deep / 2 - 0.4, 0), (deep / 2 + 0.4, 0), (0, rise)]
        plate(paint, (0, high, 0), outline, width + 0.4, roof[1], roof, spin_y(math.pi / 2))
        for x in (-1.4, 1.4):
            box(paint, (x, high + 0.75, 1.15), (0.8, 0.75, 0.8), wall)
            box(glow, (x, high + 0.75, 1.57), (0.46, 0.4, 0.03), PANE)
        box(paint, (1.9, high + 1.45, -0.5), (0.5, 1.2, 0.5), STONE)
    # Door.
    x = (-1.6, 0.0, 1.6)[kind]
    box(paint, (x, 0.95, deep / 2 + 0.04), (1.1, 1.9, 0.08), DARKWOOD)
    ball(paint, (x + 0.3, 0.95, deep / 2 + 0.11), 0.06, BRASS, 7, 5)
    box(paint, (x, 2.0, deep / 2 + 0.2), (1.5, 0.1, 0.45), roof)
    # Windows with shutters and flower boxes.
    for level in range(storeys):
        y = 1.3 + level * 2.3 + (0.2 if level else 0)
        for k, wx in enumerate((-1.6, 0.0, 1.6)):
            if level == 0 and wx == x:
                continue
            lit = (k + level + kind) % 3 == 0
            box(paint, (wx, y, deep / 2 + 0.03), (1.0, 1.15, 0.06), CREAM)
            box(glow, (wx, y, deep / 2 + 0.075), (0.78, 0.94, 0.02), WINDOW if lit else PANE)
            box(paint, (wx, y, deep / 2 + 0.1), (0.06, 0.94, 0.02), CREAM)
            box(paint, (wx, y, deep / 2 + 0.1), (0.78, 0.06, 0.02), CREAM)
            for side in (-1, 1):
                box(paint, (wx + side * 0.64, y, deep / 2 + 0.06), (0.24, 1.1, 0.06), roof)
            if level:
                box(paint, (wx, y - 0.72, deep / 2 + 0.2), (1.0, 0.22, 0.34), WOOD)
                for i in range(7):
                    at = (wx - 0.39 + i * 0.13, y - 0.54 + random.uniform(-0.03, 0.05), deep / 2 + 0.22)
                    ball(paint, at, 0.1, random.choice((GREEN, GREEN, RED, SUN, ROSE)), 6, 4)


def lamp(paint, glow):
    lathe(paint, (0, 0, 0), [(0.22, 0), (0.12, 0.25), (0.07, 0.4), (0.05, 3.1)], INK, 8)
    rod(paint, (-0.45, 2.95, 0), (0.45, 2.95, 0), 0.025, INK)
    for x in (-0.45, 0.45):
        lantern(paint, glow, (x, 2.45, 0), 1.1)
    ball(paint, (0, 3.18, 0), 0.09, BRASS, 8, 6)


def tree(paint):
    lathe(paint, (0, 0, 0), [(0.62, 0), (0.7, 0.5)], STONE, 10)
    lathe(paint, (0, 0.45, 0), [(0.2, 0), (0.13, 1.7)], DARKWOOD, 8)
    for at, radius in (((0, 2.7, 0), 1.05), ((0.65, 2.35, 0.15), 0.65), ((-0.6, 2.45, -0.1), 0.72), ((0.1, 3.45, 0.1), 0.62)):
        ball(paint, at, radius, GREEN, 9, 7)
    for _ in range(14):
        a, up = random.random() * TAU, random.uniform(-0.5, 0.8)
        at = (math.cos(a) * math.cos(up) * 1.05, 2.7 + math.sin(up) * 1.05, math.sin(a) * math.cos(up) * 1.05)
        ball(paint, at, 0.09, c(random.choice(("#ffd0dc", "#fff2b0", "#ff9d8a"))), 6, 4)


def crates(paint):
    for at, size, turn in (((0, 0.4, 0), 0.8, 0.1), ((0.85, 0.3, 0.1), 0.6, -0.35), ((0.1, 1.1, -0.05), 0.55, 0.5)):
        box(paint, at, (size, size, size), WOOD, spin_y(turn))
        for y in (-1, 1):
            box(paint, (at[0], at[1] + y * size * 0.42, at[2]), (size + 0.05, size * 0.1, size + 0.05), DARKWOOD, spin_y(turn))
    lathe(paint, (-0.85, 0, 0.2), [(0.26, 0), (0.34, 0.35), (0.27, 0.75)], DARKWOOD, 10)


def cat(paint, tail):
    """A cat that sits and looks toward +z. Its tail is built around its root."""
    coat = tones("#f0a65a", "#c97c3a", "#ffc684")
    ball(paint, (0, 0.22, -0.03), (0.17, 0.23, 0.2), coat, 10, 8)
    ball(paint, (0, 0.2, 0.11), (0.1, 0.16, 0.08), CREAM, 8, 6)
    ball(paint, (0, 0.52, 0.05), (0.17, 0.15, 0.15), coat, 10, 8)
    for x in (-0.1, 0.1):
        plate(paint, (x, 0.64, 0.05), [(-0.065, 0), (0.065, 0), (x * 0.3, 0.12)], 0.05, coat)
        ball(paint, (x * 0.65, 0.54, 0.19), (0.022, 0.032, 0.012), INK, 6, 4)
        ball(paint, (x * 0.8, 0.04, 0.15), (0.06, 0.045, 0.08), CREAM, 7, 4)
    ball(paint, (0, 0.49, 0.2), 0.02, ROSE, 5, 4)
    points = [(0, 0.0, 0.0), (0.16, 0.0, -0.1), (0.3, 0.07, -0.05), (0.36, 0.22, 0.02), (0.31, 0.36, 0.06)]
    for a, b in zip(points, points[1:]):
        rod(tail, a, b, 0.045, coat, 6)
    ball(tail, points[-1], 0.05, CREAM, 6, 4)


def pigeon(paint, wing):
    """A pigeon that stands and looks toward +z. The wing is built around its shoulder, to +x."""
    grey = tones("#a9aecb", "#8489ad", "#c8cce3")
    ball(paint, (0, 0.2, -0.02), (0.11, 0.11, 0.17), grey, 9, 7, spin_x(-0.2))
    plate(paint, (0, 0.2, -0.22), [(-0.07, 0), (0.07, 0), (0.04, -0.12), (-0.04, -0.12)], 0.02, c("#6a6f96"), turn=spin_x(math.pi / 2 - 0.25))
    ball(paint, (0, 0.34, 0.12), 0.07, tones("#7f9fb8", "#678aa6", "#9cc3d3"), 9, 7)
    lathe(paint, (0, 0.335, 0.18), [(0.022, 0), (0.002, 0.07)], SUN, 6, spin_x(math.pi / 2))
    for x in (-0.045, 0.045):
        ball(paint, (x, 0.36, 0.165), 0.012, INK, 5, 4)
        rod(paint, (x * 0.8, 0.12, 0.0), (x, 0.0, 0.02), 0.012, c("#e4806a"))
    plate(wing, (0, 0, 0), [(0, 0.09), (0.19, 0.04), (0.28, -0.1), (0.1, -0.11), (0, -0.07)], 0.02, grey, turn=spin_x(math.pi / 2))


def bunting(paint):
    """A string with flags across the street, built around the height of its ends."""
    reach, sag = 8.4, 0.75
    points = [(-reach + 2 * reach * k / 32, -sag * (1 - ((k - 16) / 16) ** 2), 0.0) for k in range(33)]
    for a, b in zip(points, points[1:]):
        rod(paint, a, b, 0.016, DARKWOOD, 4)
    colors = (RED, SUN, TEAL, BLUE, ROSE)
    for k, (a, b) in enumerate(zip(points, points[1:])):
        if k % 2:
            continue
        middle = (Vector(a) + Vector(b)) / 2
        tilt = math.atan2(b[1] - a[1], b[0] - a[0])
        plate(paint, middle, [(-0.21, 0), (0.21, 0), (0, -0.5)], 0.015, colors[(k // 2) % 5][0], turn=spin_z(tilt))
    for side in (-1, 1):
        rod(paint, (side * reach, -BUNTING, 0), (side * reach, 0.1, 0), 0.06, DARKWOOD)
        ball(paint, (side * reach, 0.16, 0), 0.12, BRASS, 8, 6)


def arch(paint, glow):
    """The gate of the market, over the start of the street."""
    for side in (-1, 1):
        x = side * 3.8
        box(paint, (x, 0.35, 0), (0.75, 0.7, 0.75), STONE)
        lathe(paint, (x, 0.7, 0), [(0.24, 0), (0.2, 3.6)], RED, 10)
        ball(paint, (x, 4.45, 0), 0.28, BRASS, 10, 7)
        lantern(paint, glow, (x - side * 0.55, 2.9, 0.1), 1.5)
    points = [(-3.8 + 7.6 * k / 20, 4.1 + 1.05 * math.sin(math.pi * k / 20), 0.0) for k in range(21)]
    for a, b in zip(points, points[1:]):
        rod(paint, a, b, 0.16, RED, 8)
    rod(paint, (-3.8, 4.1, 0), (3.8, 4.1, 0), 0.08, DARKWOOD, 6)
    for k in range(1, 20, 2):
        ball(glow, (points[k][0], points[k][1] + 0.2, 0.05), 0.085, LAMP, 7, 5)


def tower(paint, glow, bell, hand):
    """The bell tower at the end of the street, facing +z. Returns the pivots of bell and hand."""
    box(paint, (0, 0.5, 0), (7.4, 1.0, 6.0), STONE)
    box(paint, (0, 5.0, 0), (5.2, 8.0, 4.4), SAND)
    for x in (-2.6, 2.6):
        for z in (-2.2, 2.2):
            box(paint, (x, 5.0, z), (0.45, 8.1, 0.45), CREAM)
    for y in (3.6, 9.05):
        box(paint, (0, y, 0), (5.9, 0.35, 5.1), CREAM)
    box(paint, (0, 2.0, 2.24), (1.9, 2.4, 0.12), DARKWOOD)
    disc(paint, (0, 3.18, 2.31), 0.95, DARKWOOD[1], 20)
    # The clock.
    face = (0, 6.4, 2.25)
    disc(paint, (face[0], face[1], 2.23), 1.75, BRASS[0], 32)
    disc(glow, (face[0], face[1], 2.26), 1.52, c("#fffbe8"), 32)
    for k in range(12):
        a = TAU * k / 12
        at = (math.sin(a) * 1.28, face[1] + math.cos(a) * 1.28, 2.29)
        box(paint, at, (0.07, 0.26 if k % 3 == 0 else 0.14, 0.02), INK, spin_z(-a))
    rod(paint, (0, face[1], 2.31), (0.6, face[1] + 0.35, 2.31), 0.065, INK)
    ball(paint, (0, face[1], 2.38), 0.13, BRASS, 8, 6)
    box(hand, (0, 0.5, 0), (0.1, 1.2, 0.03), c("#d8453c"))
    # The open room of the bell, its roof and its flag.
    for x in (-2.0, 2.0):
        for z in (-1.6, 1.6):
            rod(paint, (x, 9.2, z), (x, 12.4, z), 0.22, CREAM, 8)
    box(paint, (0, 12.55, 0), (5.2, 0.3, 4.4), CREAM)
    lathe(paint, (0, 12.7, 0), [(3.9, 0), (2.0, 1.3), (0.9, 2.9), (0.08, 4.4)], RED, 4, spin_y(math.pi / 4))
    rod(paint, (0, 17.0, 0), (0, 18.6, 0), 0.05, DARKWOOD)
    plate(paint, (0, 18.2, 0), [(0, 0.4), (1.5, 0.0), (0, -0.4)], 0.05, SUN)
    rod(paint, (-2.0, 12.1, 0), (2.0, 12.1, 0), 0.1, DARKWOOD)
    lathe(bell, (0, -1.75, 0), [(1.15, 0), (0.92, 0.2), (0.7, 0.7), (0.55, 1.2), (0.2, 1.42)], BRASS, 16)
    ball(bell, (0, -1.85, 0), 0.22, DARKWOOD, 8, 6)
    rod(bell, (0, -0.35, 0), (0, 0.0, 0), 0.09, DARKWOOD)
    return (0, 12.05, 0), (0, face[1], 2.34)


# ---------------------------------------------------------------- far off


def cloud(glow):
    """A cloud in the shape of a speech balloon."""
    soft = (c("#ffffff"), c("#f4f8ff"), c("#fffdf6"))
    for at, radii in (((0, 0, 0), (5.0, 2.4, 1.6)), ((-3.4, -0.2, 0.2), (2.8, 1.8, 1.2)), ((3.3, 0.1, 0.1), (3.0, 1.9, 1.3)), ((0.8, 1.2, -0.2), (2.8, 1.8, 1.2))):
        ball(glow, at, radii, soft, 12, 8)
    plate(glow, (-2.2, -1.7, 0), [(-0.9, 0.4), (1.1, 0.4), (-1.7, -1.7)], 0.5, soft[1])
    for x in (-1.7, 0.0, 1.7):
        ball(glow, (x, 0, 1.75), 0.42, c("#b9cdee"), 8, 6)


def sky(glow):
    """The dome: warm at the horizon, blue above, with the roofs and hills of the town far off."""
    stops = ((-1.0, "#b7a58e"), (-0.04, "#d8c8a8"), (0.02, "#fdeccc"), (0.14, "#d9eef0"), (0.4, "#9fd2f0"), (1.0, "#4f97dc"))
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
    for reach, color, low, high, count in ((262.0, "#b6d8c8", 14, 34, 22), (248.0, "#cdd6c0", 6, 18, 30)):
        for k in range(count):
            a = TAU * (k + random.uniform(-0.3, 0.3)) / count
            ball(glow, (reach * math.cos(a), -6.0, reach * math.sin(a)), (random.uniform(24, 40), random.uniform(low, high), 8.0), c(color), 10, 8, spin_y(math.pi / 2 - a))
    for k in range(90):
        a = TAU * (k + random.uniform(-0.3, 0.3)) / 90
        turn = spin_y(math.pi / 2 - a)
        at = v(225.0 * math.cos(a), 0.0, 225.0 * math.sin(a))
        wide, high = random.uniform(5, 10), random.uniform(4, 11)
        box(glow, at + v(0, high / 2 - 2, 0), (wide, high, 3.0), c(random.choice(("#ecd3c0", "#d9d3e4", "#e9dcc0", "#cfe0e4"))), turn)
        plate(glow, at + v(0, high - 2, 0), [(-wide / 2 - 0.6, 0), (wide / 2 + 0.6, 0), (0, random.uniform(2, 5))], 3.2, c(random.choice(("#d99a90", "#a9a3c8", "#c7a58a", "#92b4c4"))), turn=turn)


# ----------------------------------------------------------------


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
    scene = make_scene("Solaris_Chatter", ("chatter_",))
    lit = make_material("chatter_paint")
    shine = make_material("chatter_glow")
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
        return mesh(f"chatter_{name}_paint"), mesh(f"chatter_{name}_glow")

    # The same market at every run.
    random.seed(23)
    street(mesh("chatter_street_paint"))
    for name, build in (("tea", teastall), ("fruit", fruitstall), ("paper", paperstall), ("bread", breadstall)):
        paint, glow = pair(name)
        build(paint, mesh(f"chatter_{name}_tint"), glow)
    for kind, name in enumerate(("hat", "bun", "cap", "ribbon")):
        folk(mesh(f"chatter_{name}_paint"), mesh(f"chatter_{name}_tint"), kind)
    table(mesh("chatter_table_paint"))
    for kind, name in enumerate(("cottage", "tall", "shop")):
        house(*pair(name), kind)
    lamp(*pair("lamp"))
    tree(mesh("chatter_tree_paint"))
    crates(mesh("chatter_crates_paint"))
    cat(mesh("chatter_cat_paint"), moving("chatter_tail_move", (0.05, 0.06, -0.2)))
    pigeon(mesh("chatter_pigeon_paint"), moving("chatter_wing_move", (0.09, 0.25, 0.0)))
    bunting(mesh("chatter_bunting_paint"))
    arch(*pair("arch"))
    bell = moving("chatter_bell_move", (0, 0, 0))
    hand = moving("chatter_hand_spark", (0, 0, 0))
    paint, glow = pair("tower")
    swing, turn = tower(paint, glow, bell, hand)
    pivots["chatter_bell_move"] = list(swing)
    pivots["chatter_hand_spark"] = list(turn)
    cloud(mesh("chatter_cloud_glow"))
    sky(mesh("chatter_sky_glow"))

    for name, shape in meshes.items():
        if shape.faces:
            glows = name.endswith(("_glow", "_spark"))
            add(scene, shine if glows else lit, name, blender(shape))

    # With the default bits, points far from zero move by centimeters.
    bits = meshopt.EXP_FILTER_BITS
    meshopt.EXP_FILTER_BITS = 17
    weld(scene)
    try:
        # The page works out the flat normals itself, which halves the file.
        export(os.path.join(FOLDER, "chatter.glb"), normals=False)
    finally:
        meshopt.EXP_FILTER_BITS = bits

    layout = {
        "street": STREET,
        "groups": GROUPS,
        "spots": SPOTS,
        "bunting": BUNTING,
        "house": HOUSE,
        "pivots": pivots,
    }
    with open(os.path.join(FOLDER, "chatter.json"), "w", encoding="utf-8", newline="\n") as handle:
        json.dump(layout, handle, separators=(",", ":"))
        handle.write("\n")

    # After the export, so the file keeps every part around the zero point. The rest below is
    # only for the pictures taken in Blender: a short piece of the way.
    originals = list(scene.collection.objects)
    colors = ("#e4604f", "#49b3a8", "#6c80d8", "#ffb340", "#8d5f9e", "#6fb86a")

    def tinted(color):
        """A copy of the material that multiplies the paint, as the page does with a tint."""
        name = f"chatter_show_{color}"
        found = bpy.data.materials.get(name)
        if found:
            return found
        made = make_material(name)
        tree_ = made.node_tree
        node = next(n for n in tree_.nodes if n.type == "BSDF_PRINCIPLED")
        node.inputs["Base Color"].default_value = c(color)
        for link in list(node.inputs["Base Color"].links):
            tree_.links.remove(link)
        return made

    def show(name, at, yaw=0.0, scale=1.0, color=None):
        for end in ("paint", "glow", "tint", "move", "spark"):
            source = scene.collection.objects.get(f"{name}_{end}")
            if not source:
                continue
            offset = Vector(pivots.get(f"{name}_{end}", (0, 0, 0)))
            spot = Vector(at) + spin_y(yaw) @ offset * scale
            data = source.data
            if end == "tint" and color:
                data = data.copy()
                data.materials[0] = tinted(color)
            copy = bpy.data.objects.new("chatter_show", data)
            scene.collection.objects.link(copy)
            copy.location = (spot.x, -spot.z, spot.y)
            copy.rotation_euler = (0, 0, yaw)
            copy.scale = (scale,) * 3

    long = STREET["segment"]
    for k in range(10):
        show("chatter_street", (0, 0, -k * long + long / 2))
    show("chatter_arch", (0, 0, -5.5))
    kinds = ("tea", "fruit", "paper", "bread")
    people = ("hat", "bun", "cap", "ribbon")
    for index in range(14):
        side = 1 if index % 2 else -1
        s = GROUPS["first"] + index * GROUPS["step"] / 2
        yaw = -side * math.pi / 2
        middle = Vector((side * GROUPS["x"], 0, -s))
        show(f"chatter_{kinds[index % 4]}", (side * GROUPS["stall"], 0, -s), yaw, color=colors[index % 6])
        show("chatter_table", middle)
        for i, (along, back) in enumerate(SPOTS[: 2 + index % 2]):
            at = middle + spin_y(yaw) @ Vector((along, 0, back))
            face = math.atan2(middle.x - at.x, middle.z - at.z) * 0.55 + yaw * 0.45
            show(f"chatter_{people[(index + i) % 4]}", at, face, color=colors[(index * 2 + i) % 6])
    houses = ("cottage", "tall", "shop")
    for k in range(13):
        for side in (-1, 1):
            s = k * HOUSE["step"] + (3.0 if side > 0 else 0)
            show(f"chatter_{houses[(k + (side > 0)) % 3]}", (side * HOUSE["x"], 0, -s), -side * math.pi / 2)
    for k in range(7):
        show("chatter_bunting", (0, BUNTING, -9.4 - k * 9.6))
        for side in (-1, 1):
            show(("chatter_lamp", "chatter_tree", "chatter_crates")[(k + (side > 0)) % 3], (side * 7.4, 0, -6 - k * 8))
    show("chatter_cat", (-2.6, 0, -8.0), 0.6, 1.2)
    show("chatter_tail", (-2.6, 0, -8.0), 0.6, 1.2)
    for at in ((0.5, 0, -9.0), (-0.4, 0, -9.7), (0.9, 0, -10.2)):
        show("chatter_pigeon", at, 0.7)
        show("chatter_wing", at, 0.7)
    for name in ("tower", "bell", "hand"):
        show(f"chatter_{name}", (0, 0, -70))
    show("chatter_cloud", (-40, 38, -110), 0.3)
    show("chatter_cloud", (55, 52, -130), -0.4, 1.4)
    show("chatter_sky", (0, 0, -30))
    for obj in originals:
        obj.hide_set(True)
        obj.hide_render = True
    bpy.context.view_layer.update()
    print("[chatter] done")


main()
