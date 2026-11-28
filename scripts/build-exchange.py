"""Builds the Night Exchange, the walk of the Messages room over the roofs of a telephone city.
Writes src/assets/messages/exchange.glb and src/assets/messages/exchange.json.

    blender --background --factory-startup --python scripts/build-exchange.py

It also runs in an open Blender: it only makes (or remakes) its own scene, "Solaris_Exchange",
and leaves every other scene alone. The model is original low-poly work and holds no game assets.

A visitor walks from roof to roof. Every private chat is a telephone booth, and every group chat
is a round table with a chair for each member. A second city hangs upside down in the sky: the
other end of every line. The page lays the roofs and the bridges one after the other along the
way, so the script only models one of each.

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
FOLDER = os.path.join(ROOT, "src", "assets", "messages")

# The roofs of the private chats: half their width, their length, and where the booths are.
STREET = {"half": 6.0, "length": 29.0, "walk": 5.0}
BOOTH = {"x": 4.1, "first": 4.0, "step": 3.0, "each": 8}
# The roofs of the group chats, one for every table.
PLAZA = {"half": 8.6, "length": 19.0, "walk": 7.6, "table": 10.5}
BRIDGE = {"length": 9.0, "walk": 1.5}
# The picture of a booth: the middle of its screen, and its size.
SCREEN = {"y": 2.14, "z": 0.09, "width": 2.0, "height": 2.0 * 600 / 768}
# One tile of the city around the way, and how high the other city hangs.
TILE = 96.0
SKY = 46.0


def c(color):
    return linear(color)


def v(x, y, z):
    return Vector((x, y, z))


INK = c("#120d30")
WHITE = c("#ffffff")
CREAM = c("#fff2d8")
GOLD = (c("#ffd45a"), c("#e5a62f"), c("#fff0a8"))
BRASS = (c("#e8b558"), c("#b97f2e"), c("#ffdc8a"))
WOOD = (c("#b87454"), c("#8a5238"), c("#d99a70"))
RED = (c("#ff5470"), c("#d12f57"), c("#ff8a9c"))
TEAL = (c("#3fb8b0"), c("#2a8890"), c("#6fd8c8"))
PLUM = (c("#6a4a9e"), c("#4f3680"), c("#8a68bc"))
STEEL = (c("#a9b2d8"), c("#7a82ac"), c("#d0d8f4"))
DARK = (c("#2c2458"), c("#221b47"), c("#3a3070"))
SLATE = (c("#4a3f7c"), c("#3a3166"), c("#5c5092"))
BRICK = (c("#8c4668"), c("#6e3456"), c("#a85c7c"))
NIGHT = (c("#352a68"), c("#292055"), c("#42367a"))
WARM = c("#ffd98a")
PEACH = c("#ff9e6d")
PINK = c("#ff6fc4")
CYAN = c("#66efff")
LIME = c("#9dffb0")
VIOLET = c("#b99bff")
LIGHTS = (WARM, WARM, WARM, PEACH, PINK, CYAN)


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


def rod(shape, a, b, low, high, color, sides=6):
    a, b = Vector(a), Vector(b)
    lathe(shape, a, [(low, 0.0), (high, (b - a).length)], color, sides, toward(a, b))


def tube(shape, points, thick, color, sides=5):
    points = [Vector(p) for p in points]
    rings = []
    side = v(1, 0, 0)
    for k, point in enumerate(points):
        along = (points[min(k + 1, len(points) - 1)] - points[max(k - 1, 0)]).normalized()
        side = side - along * side.dot(along)
        if side.length < 1e-4:
            side = v(0, 0, 1) - along * along.z
        side.normalize()
        other = along.cross(side)
        r = thick[k] if isinstance(thick, list) else thick
        rings.append([point + (side * math.cos(TAU * i / sides) + other * math.sin(TAU * i / sides)) * max(r, 0.003) for i in range(sides)])
    for low, high in zip(rings, rings[1:]):
        quad_strip(shape, low, high, color)
    shape.face(rings[0][::-1], first(color))
    shape.face(rings[-1], first(color))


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


def box(shape, at, size, color, turn=None):
    w, h, d = (value / 2 for value in size)
    matrix = place(at, turn)
    verts = [matrix @ v(x, y, z) for y in (-h, h) for x, z in ((-w, -d), (w, -d), (w, d), (-w, d))]
    faces = [(0, 1, 2, 3), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0), (7, 6, 5, 4)]
    for index, face in enumerate(faces):
        shade = color[index % len(color)] if isinstance(color, tuple) else color
        shape.face([verts[i] for i in face], shade)


def hoop(shape, at, radius, thick, color, turn=None, steps=24, start=0.0, span=TAU):
    """A torus, or a part of it, that stands in the plane of x and y."""
    matrix = place(at, turn)
    points = [
        matrix @ v(radius * math.cos(start + span * i / steps), radius * math.sin(start + span * i / steps), 0)
        for i in range(steps + 1)
    ]
    tube(shape, points, thick, color)


def plate(shape, at, outline, depth, color, edge=None, turn=None):
    """A flat thing in the plane of x and y with some depth, from its outline."""
    matrix = place(at, turn)
    front = [matrix @ v(x, y, depth / 2) for x, y in outline]
    back = [matrix @ v(x, y, -depth / 2) for x, y in outline]
    shape.face(front, first(color))
    shape.face(back[::-1], first(color))
    quad_strip(shape, back, front, edge or color)


def rounded(width, height, radius, parts=5):
    points = []
    for cx, cy, start in ((width / 2 - radius, height / 2 - radius, 0), (-width / 2 + radius, height / 2 - radius, 1),
                          (-width / 2 + radius, -height / 2 + radius, 2), (width / 2 - radius, -height / 2 + radius, 3)):
        for k in range(parts + 1):
            a = (start + k / parts) * math.pi / 2
            points.append((cx + radius * math.cos(a), cy + radius * math.sin(a)))
    return points


# ---------------------------------------------------------------- signs that everybody knows


def speech(shape, at, size, color, depth=0.2, turn=None, side=-1):
    """A speech bubble with its tail at the bottom."""
    matrix = place(at, turn)
    plate(shape, at, rounded(size * 1.5, size, size * 0.34), depth, color, turn=turn)
    tail = [(side * size * 0.45, -size * 0.45), (side * size * 0.66, -size * 0.86), (side * size * 0.1, -size * 0.48)]
    plate(shape, matrix.translation, tail if side < 0 else tail[::-1], depth * 0.9, color, turn=turn)


def dots(shape, at, size, color, turn=None):
    matrix = place(at, turn)
    for k in (-1, 0, 1):
        ball(shape, matrix @ v(k * size * 0.38, 0, 0), size * 0.12, color, 8, 5)


def heart(shape, at, size, color, turn=None):
    outline = []
    for k in range(28):
        a = TAU * k / 28
        x = 16 * math.sin(a) ** 3
        y = 13 * math.cos(a) - 5 * math.cos(2 * a) - 2 * math.cos(3 * a) - math.cos(4 * a)
        outline.append((-x * size / 32, y * size / 32))
    plate(shape, at, outline, 0.18, color, turn=turn)


def envelope(shape, glow, at, width, color, flap, turn=None):
    height = width * 0.66
    matrix = place(at, turn)
    plate(shape, at, [(-width / 2, -height / 2), (width / 2, -height / 2), (width / 2, height / 2), (-width / 2, height / 2)], width * 0.1, color, turn=turn)
    z = width * 0.056
    for points in (
        [(-width / 2, height / 2), (0, -height * 0.08), (width / 2, height / 2)],
        [(-width / 2, -height / 2), (0, -height * 0.08)],
        [(width / 2, -height / 2), (0, -height * 0.08)],
    ):
        for side in (z, -z):
            tube(shape, [matrix @ v(x, y, side) for x, y in points], width * 0.022, flap, 4)
    heart(glow, matrix @ v(0, -height * 0.08, z * 1.4), width * 0.2, PINK, turn)
    heart(glow, matrix @ v(0, -height * 0.08, -z * 1.4), width * 0.2, PINK, turn)


def handset(shape, at, size, color, turn=None):
    """The part of a telephone that is held to the ear: a bent grip with two cups."""
    matrix = place(at, turn)
    arc = [matrix @ v(math.cos(a) * size, math.sin(a) * size * 0.45, 0) for a in [math.pi * (0.1 + 0.8 * k / 10) for k in range(11)]]
    tube(shape, arc, size * 0.14, color, 7)
    for end in (arc[0], arc[-1]):
        down = matrix.to_3x3() @ v(0, -1, 0)
        rod(shape, end + down * (-size * 0.1), end + down * (size * 0.32), size * 0.2, size * 0.34, color, 10)


def coil(shape, a, b, radius, turns, thick, color, sag=0.2):
    """A curled cord from "a" to "b"."""
    a, b = Vector(a), Vector(b)
    matrix = toward(a, b)
    length = (b - a).length
    points = []
    steps = int(turns * 8)
    for k in range(steps + 1):
        share = k / steps
        angle = TAU * turns * share
        drop = v(0, -sag * math.sin(math.pi * share), 0)
        points.append(a + matrix @ v(radius * math.cos(angle), length * share, radius * math.sin(angle)) + drop)
    tube(shape, points, thick, color, 4)


def windows(glow, at, width, height, facing, share, size=(0.42, 0.6), step=(1.1, 1.5)):
    """Lit windows on a wall that looks along "facing" (a rotation about y)."""
    matrix = place(at, spin_y(facing))
    columns = max(int(width / step[0]), 1)
    rows = max(int(height / step[1]), 1)
    for col in range(columns):
        color = random.choice(LIGHTS)
        for row in range(rows):
            if random.random() > share:
                continue
            x = -width / 2 + (col + 0.5) * width / columns
            y = -height / 2 + (row + 0.5) * height / rows
            w, h = size[0] / 2, size[1] / 2
            glow.face([matrix @ v(x - w, y - h, 0), matrix @ v(x + w, y - h, 0), matrix @ v(x + w, y + h, 0), matrix @ v(x - w, y + h, 0)], color)


# ---------------------------------------------------------------- the way


def tiles(shape, half, near, far, tones, size=1.5):
    """The floor of a roof, from z = "near" down to z = "far", in squares of two shades."""
    columns, rows = int(round(half * 2 / size)), int(round((near - far) / size))
    for col in range(columns):
        for row in range(rows):
            x0, x1 = -half + col * half * 2 / columns, -half + (col + 1) * half * 2 / columns
            z0, z1 = near - row * (near - far) / rows, near - (row + 1) * (near - far) / rows
            tone = tones[(col + row) % 2] if random.random() > 0.08 else tones[2]
            shape.face([v(x0, 0, z0), v(x1, 0, z0), v(x1, 0, z1), v(x0, 0, z1)], tone)


def roof(paint, glow, half, length, walk):
    """The top of a building, from z = 0 to z = -length, with the walls that go far down."""
    tiles(paint, half, 0.0, -length, (c("#5b4d92"), c("#514485"), c("#6a5aa4")))
    deep = 46.0
    middle = -length / 2
    for side in (-1, 1):
        box(paint, (side * (half + 0.15), -deep / 2 - 0.02, middle), (0.3, deep, length), BRICK)
        # A low wall around the roof, with a line of light along it.
        box(paint, (side * (half + 0.05), 0.22, middle), (0.5, 0.46, length), PLUM)
        box(glow, (side * (half - 0.21), 0.34, middle), (0.03, 0.06, length - 0.3), VIOLET if side > 0 else CYAN)
        windows(glow, (side * (half + 0.31), -13, middle), length - 1.5, 22, side * math.pi / 2, 0.34)
        # A gold line shows where a visitor can walk.
        box(paint, (side * (walk + 0.12), 0.012, middle), (0.09, 0.02, length - 0.8), GOLD)
    for z, facing in ((0.0, 0.0), (-length, math.pi)):
        out = 0.15 if facing == 0 else -0.15
        box(paint, (0, -deep / 2 - 0.02, z - out), (half * 2, deep, 0.3), NIGHT)
        windows(glow, (0, -13, z + out * 0.05), half * 2 - 1.2, 22, facing, 0.34)
        # The low wall leaves the middle open for the bridge.
        gap = BRIDGE["walk"] + 0.45
        for side in (-1, 1):
            width = half - gap
            box(paint, (side * (gap + width / 2), 0.22, z - out), (width, 0.46, 0.45), PLUM)
            rod(paint, (side * gap, 0, z - out), (side * gap, 1.25, z - out), 0.13, 0.11, SLATE)
            ball(glow, (side * gap, 1.43, z - out), 0.19, WARM, 8, 6)
    # Cables that run over the floor, and round marks like the holes of a dial.
    for lane in (-1.0, 1.1):
        points = [v(lane + 0.35 * math.sin(k * 0.8 + lane), 0.035, -length * k / 16) for k in range(17)]
        tube(paint, points, 0.04, DARK, 4)
    for k in range(int(length // 9)):
        z = -5.0 - k * 9.0
        for hole in range(10):
            a = TAU * (hole + 0.5) / 13 - 0.6
            lathe(paint, (math.cos(a) * 1.7, 0.004, z + math.sin(a) * 1.7), [(0.24, 0.0), (0.2, 0.012)], c("#8a76c4"), 10)


def plank(paint, glow):
    """Half a meter of bridge, across z; the page lays them one behind the other."""
    walk = BRIDGE["walk"]
    box(paint, (0, -0.09, 0), (walk * 2 + 0.5, 0.18, 0.44), WOOD)
    for side in (-1, 1):
        x = side * (walk + 0.28)
        rod(paint, (x, -0.2, 0), (x, 0.95, 0), 0.05, 0.04, DARK)
        box(glow, (side * (walk + 0.1), 0.012, 0), (0.09, 0.012, 0.3), WARM)
        # The cable under the bridge.
        rod(paint, (x, -0.3, 0.27), (x, -0.3, -0.27), 0.09, 0.09, DARK)


def arch(paint, glow):
    """The gate at the start of a roof; the page hangs the name board below its crown."""
    for side in (-1, 1):
        rod(paint, (side * 2.55, 0, 0), (side * 2.55, 3.9, 0), 0.16, 0.12, SLATE)
        lathe(paint, (side * 2.55, 0, 0), [(0.34, 0.0), (0.22, 0.35)], DARK, 10)
        handset(paint, (side * 2.55, 4.3, 0), 0.5, RED, spin_z(-side * 0.5))
        for k in range(5):
            hoop(glow, (side * 2.55, 0.8 + k * 0.6, 0), 0.18, 0.025, CYAN if side < 0 else PINK, spin_x(math.pi / 2), 12)
    hoop(paint, (0, 3.9, 0), 2.55, 0.1, SLATE, None, 28, 0, math.pi)
    hoop(glow, (0, 3.9, 0), 2.75, 0.045, VIOLET, None, 28, 0.08, math.pi - 0.16)
    speech(glow, (0, 7.05, 0), 0.8, CREAM, 0.14)
    dots(paint, (0, 7.05, 0.12), 0.8, INK)
    dots(paint, (0, 7.05, -0.12), 0.8, INK)


def booth(paint, glow, tint, grip):
    """A telephone booth that looks toward +z. The page puts the picture of a chat on its screen."""
    lathe(paint, (0, 0.0, 0.05), [(1.28, 0.0), (1.18, 0.12)], SLATE, 8, spin_y(math.pi / 8))
    hoop(tint, (0, 0.13, 0.05), 1.1, 0.025, WHITE, spin_x(math.pi / 2), 32)
    width, high = SCREEN["width"], SCREEN["height"]
    y = SCREEN["y"]
    # The back, and the frame around the screen.
    plate(paint, (0, 1.68, -0.1), rounded(width + 0.42, 3.15, 0.3), 0.2, RED)
    box(paint, (0, y, 0.02), (width + 0.14, high + 0.14, 0.06), INK)
    for side in (-1, 1):
        x = side * (width / 2 + 0.17)
        rod(paint, (x, 0.1, 0.12), (x, 3.12, 0.12), 0.085, 0.07, GOLD)
        ball(paint, (x, 3.2, 0.12), 0.11, GOLD, 8, 6)
        box(tint, (x, y, 0.21), (0.035, high - 0.2, 0.02), WHITE)
        # The back of the booth: a louvred door.
        for k in range(6):
            box(paint, (side * 0.55, 0.55 + k * 0.17, -0.22), (0.85, 0.07, 0.06), PLUM)
    # The roof with a bell lamp.
    plate(paint, (0, 3.35, 0.02), [(-1.35, -0.1), (1.35, -0.1), (1.05, 0.22), (-1.05, 0.22)], 0.75, PLUM)
    box(tint, (0, 3.26, 0.41), (2.3, 0.055, 0.03), WHITE)
    lathe(paint, (0, 3.56, 0), [(0.34, 0.0), (0.3, 0.1), (0.14, 0.14)], BRASS, 12)
    lathe(tint, (0, 3.7, 0), [(0.22, 0.0), (0.2, 0.18), (0.1, 0.32), (0.02, 0.36)], WHITE, 12)
    # The shelf and the telephone on it.
    box(paint, (0, 0.9, 0.34), (1.9, 0.09, 0.55), WOOD)
    for side in (-1, 1):
        rod(paint, (side * 0.8, 0.45, 0.04), (side * 0.8, 0.88, 0.5), 0.04, 0.04, BRASS)
    plate(paint, (0.38, 1.04, 0.37), [(-0.36, -0.1), (0.36, -0.1), (0.24, 0.13), (-0.24, 0.13)], 0.38, TEAL)
    dial = spin_x(-0.5)
    lathe(paint, (0.38, 1.05, 0.56), [(0.15, 0.0), (0.14, 0.04)], CREAM, 14, spin_x(math.pi / 2 - 0.5))
    for hole in range(9):
        a = TAU * hole / 11
        ball(paint, v(0.38, 1.05, 0.6) + dial @ v(math.cos(a) * 0.095, math.sin(a) * 0.095, 0.012), 0.022, INK, 6, 4)
    for side in (-1, 1):
        rod(paint, (0.38 + side * 0.17, 1.15, 0.34), (0.38 + side * 0.2, 1.25, 0.34), 0.03, 0.03, BRASS)
    coil(paint, (0.05, 1.0, 0.45), (-0.55, 0.99, 0.42), 0.055, 9, 0.016, DARK, 0.32)
    # A letter and a cup that were left on the shelf.
    envelope(paint, glow, (-0.62, 0.965, 0.36), 0.38, CREAM, c("#c9a070"), spin_x(-math.pi / 2) @ spin_z(0.3))
    lathe(paint, (-0.26, 0.945, 0.2), [(0.07, 0.0), (0.09, 0.16)], CYAN, 10)
    # The handset lies on the telephone; it is built around its own middle.
    handset(grip, (0, 0, 0), 0.33, RED)


def table(paint, glow):
    """A round table of radius 1; the page makes it as wide as the group needs."""
    lathe(paint, (0, 0.74, 0), [(0.96, 0.0), (1.0, 0.07), (0.95, 0.12)], WOOD, 28)
    hoop(glow, (0, 0.84, 0), 0.93, 0.012, WARM, spin_x(math.pi / 2), 40)
    lathe(paint, (0, 0.0, 0), [(0.42, 0.0), (0.2, 0.14), (0.11, 0.5), (0.2, 0.74)], BRASS, 12)


def post(paint, glow, tint):
    """The pole in the middle of a table, with the screen of the group on it."""
    width, high = 2.5, 2.5 * 600 / 768
    rod(paint, (0, 0.8, 0), (0, 2.1, 0), 0.1, 0.08, GOLD)
    box(paint, (0, 3.15, 0), (width + 0.2, high + 0.2, 0.14), INK)
    for side in (-1, 1):
        rod(paint, (side * (width / 2 + 0.16), 2.0, 0), (side * (width / 2 + 0.16), 4.35, 0), 0.07, 0.06, GOLD)
        ball(tint, (side * (width / 2 + 0.16), 4.5, 0), 0.15, WHITE, 10, 7)
    box(tint, (0, 4.28, 0), (width + 0.3, 0.07, 0.18), WHITE)
    rod(paint, (-width / 2 - 0.16, 2.06, 0), (width / 2 + 0.16, 2.06, 0), 0.07, 0.07, GOLD)
    handset(paint, (0, 4.62, 0), 0.46, RED)


def chair(paint):
    """A chair that looks toward -z, to the table."""
    lathe(paint, (0, 0.44, 0), [(0.27, 0.0), (0.29, 0.08)], TEAL, 10)
    for x, z in ((-0.18, -0.18), (0.18, -0.18), (-0.18, 0.18), (0.18, 0.18)):
        rod(paint, (x * 1.2, 0, z * 1.2), (x, 0.45, z), 0.03, 0.035, WOOD)
    for x in (-0.19, 0.19):
        rod(paint, (x, 0.5, 0.2), (x, 1.05, 0.28), 0.03, 0.03, WOOD)
    plate(paint, (0, 1.02, 0.28), rounded(0.5, 0.26, 0.1), 0.08, RED, turn=spin_x(0.14))


def cup(paint, glow):
    """A cup with a little telephone light, one before every chair."""
    lathe(paint, (0, 0, 0), [(0.08, 0.0), (0.105, 0.16)], CREAM, 10)
    hoop(paint, (0.11, 0.08, 0), 0.05, 0.014, CREAM, None, 10, -math.pi / 2, math.pi)
    box(paint, (-0.24, 0.015, 0.04), (0.16, 0.025, 0.28), INK, spin_y(0.4))
    box(glow, (-0.24, 0.033, 0.04), (0.125, 0.006, 0.22), CYAN, spin_y(0.4))


# ---------------------------------------------------------------- the neighbours


def neighbour(paint, glow, width, depth, top):
    """A building beside the way, whose flat top is at "top"."""
    deep = 46.0 + top
    tone = random.choice((NIGHT, BRICK, SLATE, DARK))
    box(paint, (0, top - deep / 2, 0), (width, deep, depth), tone)
    box(paint, (0, top + 0.12, 0), (width + 0.3, 0.26, depth + 0.3), PLUM)
    for x, z, facing, span in ((width / 2, 0, math.pi / 2, depth), (-width / 2, 0, -math.pi / 2, depth),
                               (0, depth / 2, 0.0, width), (0, -depth / 2, math.pi, width)):
        matrix = spin_y(facing)
        windows(glow, v(x, top - 9, z) + matrix @ v(0, 0, 0.02), span - 0.8, 16, facing, 0.38)


def water_tower(paint, glow, at):
    x, y, z = at
    for dx, dz in ((-0.9, -0.9), (0.9, -0.9), (-0.9, 0.9), (0.9, 0.9)):
        rod(paint, (x + dx * 1.15, y, z + dz * 1.15), (x + dx, y + 2.6, z + dz), 0.09, 0.09, DARK)
        rod(paint, (x + dx, y + 0.3, z + dz), (x - dz, y + 2.2, z + dx), 0.035, 0.035, DARK)
    lathe(paint, (x, y + 2.5, z), [(1.5, 0.0), (1.62, 1.2), (1.5, 2.5)], WOOD, 14)
    for height in (2.75, 4.0, 4.75):
        hoop(paint, (x, y + height, z), 1.6, 0.05, DARK, spin_x(math.pi / 2), 28)
    lathe(paint, (x, y + 5.0, z), [(1.75, 0.0), (0.1, 1.15)], PLUM, 14)
    ball(glow, (x, y + 6.3, z), 0.16, PEACH, 8, 6)


def mast(paint, glow, at, high):
    """A radio mast with rings of light that spread from its top."""
    x, y, z = at
    for a in range(3):
        angle = TAU * a / 3
        rod(paint, (x + math.cos(angle) * 1.2, y, z + math.sin(angle) * 1.2), (x, y + high, z), 0.09, 0.04, STEEL)
    for k in range(1, 7):
        r = 1.2 * (1 - k / 7)
        points = [v(x + math.cos(TAU * i / 3) * r, y + high * k / 7, z + math.sin(TAU * i / 3) * r) for i in range(4)]
        tube(paint, points, 0.03, RED, 4)
    ball(glow, (x, y + high + 0.25, z), 0.27, c("#ff5a6e"), 8, 6)
    for k in range(1, 4):
        for start in (-0.5, math.pi - 0.5):
            hoop(glow, (x, y + high + 0.25, z), 0.55 + k * 0.55, 0.035, CYAN, None, 14, start, 1.0)


def dish(paint, glow, at, size, turn):
    x, y, z = at
    rod(paint, (x, y, z), (x, y + size * 0.9, z), size * 0.12, size * 0.09, DARK)
    face = spin_y(turn) @ spin_x(math.pi / 2 - 0.65)
    center = v(x, y + size * 1.2, z)
    lathe(paint, center, [(size * 0.12, -size * 0.2), (size * 0.62, -size * 0.06), (size * 0.95, size * 0.17), (size, size * 0.22)], STEEL, 18, face, False)
    tip = center + face @ v(0, size * 0.75, 0)
    for a in range(3):
        angle = TAU * a / 3
        rod(paint, center + face @ v(math.cos(angle) * size * 0.75, size * 0.12, math.sin(angle) * size * 0.75), tip, size * 0.022, size * 0.022, DARK)
    ball(glow, tip, size * 0.1, LIME, 8, 6)


def billboard(paint, glow, at, kind, turn):
    """A neon board with a sign that everybody knows."""
    x, y, z = at
    matrix = place(at, spin_y(turn))
    for side in (-1.6, 1.6):
        rod(paint, matrix @ v(side, -3.2, -0.2), matrix @ v(side, 0, -0.2), 0.11, 0.11, DARK)
    face = spin_y(turn)
    plate(paint, matrix @ v(0, 0.7, 0), rounded(4.4, 3.0, 0.5), 0.25, INK, turn=face)
    edge = rounded(4.25, 2.85, 0.45)
    tube(glow, [matrix @ v(px, 0.7 + py, 0.16) for px, py in edge + edge[:1]], 0.05, random.choice((PINK, CYAN, VIOLET, WARM)), 4)
    middle = matrix @ v(0, 0.7, 0.26)
    if kind == "heart":
        heart(glow, middle, 2.2, PINK, face)
    elif kind == "speech":
        speech(glow, matrix @ v(0, 0.85, 0.26), 1.5, CYAN, 0.12, face)
        dots(paint, matrix @ v(0, 0.85, 0.36), 1.5, INK, face)
    elif kind == "mail":
        envelope(glow, glow, middle, 2.5, CREAM, c("#c9744e"), face)
    elif kind == "phone":
        handset(glow, middle, 1.35, LIME, face @ spin_z(0.65))
    else:
        # Waves that grow, as a signal does.
        for k in range(1, 4):
            hoop(glow, matrix @ v(0, -0.15, 0.22), k * 0.55, 0.12, WARM, face, 18, math.pi * 0.22, math.pi * 0.56)
        ball(glow, matrix @ v(0, -0.15, 0.22), 0.2, WARM, 8, 6)


def cat(paint, glow, at, turn, fur):
    matrix = place(at, spin_y(turn))
    ball(paint, matrix @ v(0, 0.32, -0.05), (0.27, 0.34, 0.34), fur, 10, 7)
    ball(paint, matrix @ v(0, 0.8, 0.12), (0.24, 0.21, 0.2), fur, 10, 7)
    for side in (-1, 1):
        rod(paint, matrix @ v(side * 0.13, 0.94, 0.12), matrix @ v(side * 0.18, 1.14, 0.12), 0.08, 0.004, fur, 5)
        ball(glow, matrix @ v(side * 0.09, 0.83, 0.31), 0.035, LIME, 6, 4)
    tail = [matrix @ v(0.1 + math.sin(k * 0.45) * 0.35, 0.1 + k * 0.1, -0.34 - 0.12 * math.sin(k * 0.6)) for k in range(7)]
    tube(paint, tail, [0.075, 0.07, 0.065, 0.06, 0.055, 0.05, 0.035], fur, 6)


def laundry(paint, a, b):
    a, b = Vector(a), Vector(b)
    line = [a.lerp(b, k / 8) + v(0, -0.35 * math.sin(math.pi * k / 8), 0) for k in range(9)]
    tube(paint, line, 0.02, CREAM, 4)
    for end in (a, b):
        rod(paint, (end.x, end.y - 1.9, end.z), (end.x, end.y + 0.1, end.z), 0.06, 0.05, DARK)
    for k in range(1, 8):
        point = line[k]
        color = random.choice((RED[0], TEAL[2], CREAM, GOLD[0], VIOLET, PINK))
        w, h = random.uniform(0.22, 0.34), random.uniform(0.45, 0.8)
        paint.face([point + v(-w, 0, 0.0), point + v(w, 0, 0.0), point + v(w * 0.85, -h, 0.12), point + v(-w * 0.85, -h, 0.12)], color)


def pole(paint, glow, at, high):
    """A pole of the old line, with its arms and glass knobs."""
    x, y, z = at
    rod(paint, (x, y, z), (x, y + high, z), 0.17, 0.11, WOOD)
    for k, width in enumerate((1.5, 1.15)):
        height = y + high - 0.35 - k * 0.65
        box(paint, (x, height, z), (width * 2, 0.12, 0.12), WOOD)
        for side in (-1, -0.45, 0.45, 1):
            lathe(glow, (x + side * width * 0.92, height + 0.06, z), [(0.07, 0.0), (0.08, 0.14), (0.03, 0.2)], CYAN, 8)


def side_block(paint, glow, kind):
    """A building beside a roof, 11 meters wide toward +x, with things on it. The page turns it over
    for the left side."""
    random.seed(100 + kind)
    if kind == 0:
        neighbour(paint, glow, 8, 11, -1.0)
        water_tower(paint, glow, (0.4, -0.8, 1.6))
        billboard(paint, glow, (-0.8, 2.4, -3.8), "heart", -1.0)
        cat(paint, glow, (-3.5, -0.75, -0.6), -math.pi / 2, DARK)
        pole(paint, glow, (-3.2, -0.8, 4.4), 6.2)
    elif kind == 1:
        neighbour(paint, glow, 7.5, 12, 0.4)
        mast(paint, glow, (0.8, 0.6, -1.5), 10.5)
        dish(paint, glow, (-2.2, 0.6, 3.4), 1.5, -1.9)
        billboard(paint, glow, (-1.9, 3.8, -4.8), "speech", -1.15)
    elif kind == 2:
        neighbour(paint, glow, 8.5, 10, -2.2)
        laundry(paint, (-3.4, 0.0, 3.5), (-1.2, 0.3, -3.5))
        billboard(paint, glow, (1.4, 1.6, 0.4), "mail", -1.25)
        cat(paint, glow, (-3.8, -1.95, 1.2), -1.2, PEACH)
        dish(paint, glow, (1.8, -2.0, -3.2), 1.1, -0.9)
    else:
        neighbour(paint, glow, 7, 11, 1.6)
        box(paint, (0.6, 3.0, 1.8), (3.4, 2.4, 3.6), BRICK)
        windows(glow, (-1.12, 3.0, 1.8), 3.0, 1.8, -math.pi / 2, 0.9)
        lathe(paint, (0.6, 4.2, 1.8), [(2.8, 0.0), (0.15, 1.9)], PLUM, 4, spin_y(math.pi / 4))
        billboard(paint, glow, (-2.2, 4.9, -2.6), "phone", -1.2)
        billboard(paint, glow, (1.6, 8.4, 1.4), "wave", -1.35)
        pole(paint, glow, (-2.9, 1.7, 4.6), 5.4)
        cat(paint, glow, (-3.0, 1.85, -1.4), -1.6, CREAM)


# ---------------------------------------------------------------- the city, below and above


def tower(paint, glow, x, z, width, depth, low, top, share):
    tone = random.choice((NIGHT, DARK, SLATE, NIGHT))
    box(paint, (x, (low + top) / 2, z), (width, top - low, depth), tone)
    for dx, dz, facing, span in ((width / 2, 0, math.pi / 2, depth), (-width / 2, 0, -math.pi / 2, depth),
                                 (0, depth / 2, 0.0, width), (0, -depth / 2, math.pi, width)):
        out = spin_y(facing) @ v(0, 0, 0.04)
        height = min(top - low, 20.0)
        windows(glow, v(x + dx, top - height / 2 - 0.4, z + dz) + out, span - 0.6, height, facing, share, (0.7, 0.9), (1.9, 2.4))
    crown = random.random()
    if crown < 0.22:
        rod(paint, (x, top, z), (x, top + random.uniform(2, 5), z), 0.16, 0.04, STEEL)
        ball(glow, (x, top + 5.1 if crown < 0.08 else top + 2.1, z), 0.22, c("#ff5a6e"), 6, 4)
    elif crown < 0.4:
        lathe(paint, (x, top, z), [(min(width, depth) * 0.55, 0.0), (0.1, 2.2)], PLUM, 4, spin_y(math.pi / 4))
    elif crown < 0.55:
        box(glow, (x, top + 0.08, z), (width * 0.9, 0.1, depth * 0.9), random.choice((VIOLET, CYAN, PINK)))


def city(paint, glow):
    """One tile of the town below, with its streets, from z = 0 to z = -TILE. The middle stays free
    for the way."""
    random.seed(5)
    for side in (-1, 1):
        z = -4.0
        while z > -TILE + 3:
            for lane in (25.0, 36.0, 49.0):
                width = random.uniform(5, 8.5)
                top = random.uniform(-26, -4) + (lane - 25) * 0.28 + (9 if random.random() < 0.1 else 0)
                tower(paint, glow, side * (lane + random.uniform(-2, 2)), z + random.uniform(-2, 2), width, random.uniform(5, 8), -46, top, 0.22)
            z -= 12.0
    # Roofs far below the way, so there is never nothing under a bridge.
    for k in range(8):
        z = -6.0 - k * TILE / 8
        for x in (-14.0, 0.0, 14.0):
            tower(paint, glow, x + random.uniform(-2, 2), z, random.uniform(7, 10), random.uniform(6, 9), -46, random.uniform(-34, -22), 0.2)
    for x in (-19.0, -7.0, 7.0, 19.0):
        box(glow, (x, -45.6, -TILE / 2), (0.7, 0.1, TILE), c("#ff9a5c") if x < 0 else c("#ffd98a"))


def sky_city(paint, glow):
    """The city of the other end, built upright; the page hangs it upside down over the way."""
    random.seed(9)
    z = -5.0
    while z > -TILE + 4:
        for x in (-44.0, -31.0, -19.0, -7.0, 6.0, 18.0, 30.0, 43.0):
            if random.random() < 0.12:
                continue
            middle = abs(x) < 14
            top = random.uniform(3, 14) if middle else random.uniform(5, 22)
            tower(paint, glow, x + random.uniform(-3, 3), z + random.uniform(-3, 3), random.uniform(4, 7.5), random.uniform(4, 7.5), 0.0, top, 0.34)
        z -= 12.0
    # The ground of that city, with streets that shine.
    box(paint, (0, -0.6, -TILE / 2), (104, 1.0, TILE), c("#2a1f58"))
    for x in (-37.5, -25.0, -13.0, -0.5, 12.0, 24.0, 36.5):
        box(glow, (x, -0.04, -TILE / 2), (0.45, 0.1, TILE), c("#ff9a5c"))
    for k in range(8):
        box(glow, (0, -0.04, -k * TILE / 8 - 1.0), (104, 0.1, 0.4), c("#b06cff"))


# ---------------------------------------------------------------- the landmarks


def operator(paint, glow, left, right):
    """The one who joins the lines: a giant with a headset behind a wall of sockets."""
    # The tower on which the giant and the board stand.
    lathe(paint, (0, -46.0, -2.0), [(8.0, 0.0), (8.6, 45.6), (9.4, 46.0)], BRICK, 18)
    for k in range(14):
        angle = TAU * k / 14
        windows(glow, (math.sin(angle) * 8.7, -11, -2.0 + math.cos(angle) * 8.7), 2.0, 19, angle, 0.5)
    # The board.
    plate(paint, (0, 4.2, 1.2), rounded(17, 8.4, 0.9), 0.7, WOOD)
    plate(paint, (0, 4.2, 1.62), rounded(15.8, 7.2, 0.6), 0.14, DARK)
    for col in range(13):
        for row in range(5):
            x, y = -6.9 + col * 1.15, 1.8 + row * 1.2
            lathe(paint, (x, y, 1.68), [(0.26, 0.0), (0.2, 0.12)], BRASS, 10, spin_x(math.pi / 2))
            lathe(paint, (x, y, 1.8), [(0.1, 0.0), (0.08, 0.02)], INK, 8, spin_x(math.pi / 2))
            if random.random() < 0.4:
                ball(glow, (x, y + 0.44, 1.75), 0.1, random.choice((LIME, PINK, WARM, CYAN)), 6, 4)
    for _ in range(9):
        a = v(-6.9 + random.randrange(13) * 1.15, 1.8 + random.randrange(5) * 1.2, 1.95)
        b = v(-6.9 + random.randrange(13) * 1.15, 1.8 + random.randrange(5) * 1.2, 1.95)
        points = [a.lerp(b, k / 10) + v(0, -1.4 * math.sin(math.pi * k / 10), 0.9 * math.sin(math.pi * k / 10)) for k in range(11)]
        tube(paint, points, 0.09, random.choice((RED, TEAL, GOLD, PLUM)), 6)
        for end in (a, b):
            rod(paint, (end.x, end.y, 1.75), (end.x, end.y, 2.15), 0.14, 0.12, STEEL)
    # The body behind the board.
    lathe(paint, (0, -2.0, -5.00), [(5.6, 0.0), (5.0, 7.0), (4.2, 10.4), (1.6, 12.2)], TEAL, 16)
    hoop(paint, (0, 9.6, -4.80), 3.0, 0.35, CREAM, spin_x(math.pi / 2 - 0.35), 30)
    rod(paint, (0, 9.8, -4.80), (0, 11.4, -4.60), 1.2, 1.1, CREAM, 12)
    # The head, with a bun, a headset and a mouthpiece.
    skin = c("#ffd0b0")
    ball(paint, (0, 13.9, -4.40), (2.9, 2.9, 2.7), skin, 20, 14)
    ball(paint, (0, 14.7, -4.95), (3.1, 2.75, 2.7), PLUM, 20, 14)
    ball(paint, (0, 17.4, -4.90), 1.35, PLUM, 14, 10)
    for side in (-1, 1):
        hoop(paint, (side * 1.05, 13.95, -1.85), 0.62, 0.09, INK, None, 20)
        ball(glow, (side * 1.05, 13.95, -1.88), 0.19, CYAN, 10, 7)
        ball(paint, (side * 1.7, 13.0, -2.12), (0.4, 0.22, 0.16), PINK, 10, 7)
        lathe(paint, (side * 2.75, 13.8, -4.20), [(1.15, 0.0), (1.25, 0.5), (0.8, 0.8)], RED, 16, spin_z(-side * math.pi / 2))
        hoop(glow, (side * 3.6, 13.8, -4.20), 0.55, 0.09, WARM, spin_y(math.pi / 2), 20)
    rod(paint, (-0.4, 13.95, -1.80), (0.4, 13.95, -1.80), 0.07, 0.07, INK)
    hoop(paint, (0, 12.75, -1.95), 0.75, 0.09, RED, None, 12, math.pi * 1.2, math.pi * 0.6)
    hoop(paint, (0, 14.0, -4.30), 3.4, 0.2, DARK, None, 30, 0, math.pi)
    tube(paint, [v(-3.2, 13.2, -4.00), v(-2.9, 11.8, -2.30), v(-1.9, 11.5, -1.40), v(-0.9, 11.7, -1.10)], 0.13, DARK, 6)
    ball(paint, (-0.75, 11.75, -1.05), (0.45, 0.33, 0.33), STEEL, 10, 7)
    # The arms come over the board; each is built around its shoulder.
    for shape, side in ((left, -1), (right, 1)):
        elbow = v(side * 3.8, 1.8, 3.6)
        hand = v(side * 1.4, -0.9, 7.2)
        tube(shape, [v(0, 0, 0), v(side * 2.4, 1.2, 1.2), elbow], [1.15, 0.95, 0.72], TEAL, 10)
        tube(shape, [elbow, v(side * 2.9, 0.9, 5.8), hand], [0.72, 0.55, 0.4], TEAL, 10)
        ball(shape, hand, 0.62, skin, 12, 8)
        plug = hand + v(0, -0.15, -0.75)
        rod(shape, plug + v(0, 0, 0.6), plug + v(0, 0, -0.8), 0.28, 0.24, BRASS, 10)
        rod(shape, plug + v(0, 0, -0.8), plug + v(0, 0, -1.4), 0.11, 0.07, STEEL, 8)
        tube(shape, [plug + v(0, 0, 0.6), plug + v(side * 0.8, -1.2, 1.6), plug + v(side * 1.8, -3.4, 0.6)], 0.14, RED, 6)


def bell(paint, glow, swing):
    """The great bell that says that there is something new, in a frame of timber."""
    lathe(paint, (0, -46.0, 0), [(6.8, 0.0), (7.6, 44.6), (8.6, 45.0)], BRICK, 18)
    for k in range(12):
        angle = TAU * k / 12
        windows(glow, (math.sin(angle) * 7.7, -12, math.cos(angle) * 7.7), 2.0, 19, angle, 0.5)
    for side in (-1, 1):
        for z in (-1.8, 1.8):
            rod(paint, (side * 6.2, -1.0, z * 1.7), (side * 4.9, 13.2, z * 0.3), 0.45, 0.32, WOOD, 8)
        rod(paint, (side * 5.8, 4.0, -2.2), (side * 5.8, 4.0, 2.2), 0.22, 0.22, WOOD)
    box(paint, (0, 13.4, 0), (11.8, 0.8, 1.2), WOOD)
    lathe(paint, (0, 13.8, 0), [(3.4, 0.0), (0.2, 3.0)], PLUM, 4, spin_y(math.pi / 4))
    ball(glow, (0, 17.0, 0), 0.45, WARM, 10, 7)
    # The bell itself hangs from the pivot.
    lathe(swing, (0, -8.4, 0), [(4.7, 0.0), (4.25, 0.5), (3.3, 1.7), (2.8, 3.6), (2.55, 5.2), (1.7, 6.4), (0.5, 6.9)], GOLD, 24, None, False)
    for height, radius in ((0.55, 4.28), (1.35, 3.62), (5.25, 2.6)):
        hoop(swing, (0, -8.4 + height, 0), radius, 0.12, BRASS, spin_x(math.pi / 2), 36)
    hoop(swing, (0, -0.95, 0), 0.65, 0.25, BRASS, None, 20)
    rod(swing, (0, -3.0, 0), (0, -8.3, 0), 0.18, 0.18, DARK)
    ball(swing, (0, -9.0, 0), 0.85, DARK, 12, 8)
    envelope(swing, swing, (0, -4.2, 3.05), 1.9, CREAM, c("#c9744e"), spin_x(-0.12))
    # The red mark that counts what is unread.
    lathe(glow, (4.9, 13.2, 2.1), [(1.55, 0.0), (1.4, 0.35)], c("#ff3358"), 22, spin_x(math.pi / 2))
    box(glow, (4.95, 13.2, 2.52), (0.32, 1.7, 0.1), WHITE)
    plate(glow, (4.62, 13.72, 2.52), [(-0.38, -0.34), (0.3, 0.12), (0.18, 0.4), (-0.5, -0.06)], 0.1, WHITE)


def can(paint, glow):
    """One end of a telephone of two tins, as big as a tower. Its string leaves at y = 11."""
    lathe(paint, (0, 0.0, 0), [(3.6, 0.0), (3.6, 10.0)], STEEL, 24, None, False)
    for height in (0.1, 0.8, 1.5, 8.5, 9.2, 10.0):
        hoop(paint, (0, height, 0), 3.66, 0.17, STEEL, spin_x(math.pi / 2), 40)
    lathe(paint, (0, 2.1, 0), [(3.68, 0.0), (3.68, 5.8)], RED, 24, None, False)
    for angle in (0.0, math.pi):
        face = spin_y(angle)
        heart(glow, face @ v(0, 4.9, 3.8), 3.2, CREAM, face)
    for angle in (math.pi / 2, -math.pi / 2):
        face = spin_y(angle)
        speech(glow, face @ v(0, 5.3, 3.8), 1.9, CREAM, 0.12, face)
        dots(paint, face @ v(0, 5.3, 3.9), 1.9, INK, face)
    lathe(paint, (0, 9.95, 0), [(3.5, 0.0), (0.5, 0.1)], DARK, 24, None, False)
    ball(paint, (0, 10.45, 0), 0.6, CREAM, 12, 8)
    rod(paint, (0, 10.4, 0), (0, 11.0, 0), 0.2, 0.2, CREAM)
    # It stands on a drum of brick.
    lathe(paint, (0, -46.0, 0), [(5.0, 0.0), (4.4, 45.4), (4.8, 46.0)], BRICK, 16)
    for k in range(12):
        angle = TAU * k / 12
        windows(glow, (math.sin(angle) * 4.62, -11, math.cos(angle) * 4.62), 1.2, 19, angle, 0.5)


def moon(paint, glow, dot):
    """A moon with the shape of a speech bubble, with three dots that wait."""
    speech(glow, (0, 0, 0), 11.0, c("#fff1d0"), 1.4)
    for x, y, r in ((-5.4, 2.8, 1.2), (4.8, -2.4, 1.6), (2.6, 3.4, 0.7), (-3.0, -3.2, 0.8)):
        lathe(glow, (x, y, 0.68), [(r, 0.0), (r * 0.8, 0.08)], c("#f2dcae"), 16, spin_x(math.pi / 2))
    ball(dot, (0, 0, 0), (1.15, 1.15, 0.6), c("#5a3f92"), 16, 10)


# ---------------------------------------------------------------- what flies


def plane(paint):
    """A letter folded into a plane, that flies toward -z."""
    nose = v(0, 0, -0.9)
    for side in (-1, 1):
        paint.face([nose, v(side * 0.72, 0.1, 0.6), v(side * 0.12, 0.06, 0.45)], c("#fff6e4") if side < 0 else c("#e8d8ff"))
        paint.face([nose, v(side * 0.12, 0.06, 0.45), v(0, -0.26, 0.5)], c("#cdb8f0") if side < 0 else c("#b49cdc"))


def bird(body, left, right):
    ball(body, (0, 0.16, 0), (0.14, 0.13, 0.24), STEEL[0], 8, 6)
    ball(body, (0, 0.31, -0.17), 0.095, STEEL[2], 8, 6)
    rod(body, (0, 0.3, -0.24), (0, 0.28, -0.37), 0.032, 0.003, GOLD[0], 5)
    body.face([v(-0.07, 0.17, 0.16), v(0.07, 0.17, 0.16), v(0.13, 0.12, 0.42), v(-0.13, 0.12, 0.42)], STEEL[1])
    for shape, side in ((left, -1), (right, 1)):
        shape.face([v(0, 0, -0.14), v(side * 0.46, 0.02, -0.03), v(side * 0.36, 0.0, 0.16), v(0, 0, 0.12)], STEEL[1])


def blimp(paint, glow, spin):
    """An air ship; the page writes on the board at its side."""
    ball(paint, (0, 0, 0), (3.0, 3.0, 7.4), PLUM, 20, 14, None)
    for k in (-4.2, 0.0, 4.2):
        r = 3.02 * math.sqrt(max(1 - (k / 7.4) ** 2, 0))
        hoop(paint, (0, 0, k), r, 0.09, GOLD, None, 36)
    for angle in range(4):
        turn = spin_z(angle * math.pi / 2)
        plate(paint, turn @ v(0, 2.5, 6.0), [(-1.5, -0.9), (0.7, -0.5), (1.4, 1.5), (0.2, 1.5)], 0.16, RED, turn=turn @ spin_y(-math.pi / 2))
    box(paint, (0, -3.35, 0.4), (1.5, 0.9, 3.0), TEAL)
    for side in (-1, 1):
        windows(glow, (side * 0.77, -3.3, 0.4), 2.7, 0.55, side * math.pi / 2, 1.0, (0.4, 0.36), (0.65, 0.5))
        box(paint, (side * 3.06, 0, 0), (0.2, 2.3, 7.6), INK)
    for blade in range(3):
        turn = spin_z(TAU * blade / 3)
        plate(spin, turn @ v(0, 0.75, 0), rounded(0.34, 1.4, 0.16), 0.07, CREAM, turn=turn)


def car(glow):
    """A light that drives far below, toward -z."""
    box(glow, (0, 0, 0), (0.5, 0.22, 1.3), WARM)
    box(glow, (0, 0, 1.9), (0.22, 0.1, 2.4), c("#ff4f6a"))


# ---------------------------------------------------------------- putting it together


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
    scene = make_scene("Solaris_Exchange", ("ex_", "exchange_"))
    lit = make_material("exchange_paint")
    shine = make_material("exchange_glow")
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
        return mesh(f"ex_{name}_paint"), mesh(f"ex_{name}_glow")

    # The same town at every run.
    random.seed(31)
    roof(*pair("street"), STREET["half"], STREET["length"], STREET["walk"])
    roof(*pair("plaza"), PLAZA["half"], PLAZA["length"], PLAZA["walk"])
    plank(*pair("plank"))
    arch(*pair("arch"))
    booth(*pair("booth"), mesh("ex_booth_tint"), moving("ex_booth_move", (0.38, 1.29, 0.34)))
    table(*pair("table"))
    post(*pair("post"), mesh("ex_post_tint"))
    chair(mesh("ex_chair_paint"))
    cup(*pair("cup"))
    for kind in range(4):
        side_block(*pair(f"side{kind}"), kind)
    city(*pair("city"))
    sky_city(*pair("sky"))
    random.seed(77)
    operator(*pair("operator"), moving("ex_armleft_move", (-3.2, 8.2, -3.8)), moving("ex_armright_move", (3.2, 8.2, -3.8)))
    bell(*pair("bell"), moving("ex_swing_move", (0, 12.8, 0)))
    can(*pair("can"))
    moon(*pair("moon"), moving("ex_dot_spark", (0, 0, 1.0)))
    plane(mesh("ex_plane_glow"))
    bird(mesh("ex_bird_paint"), mesh("ex_birdleft_move"), mesh("ex_birdright_move"))
    blimp(*pair("blimp"), moving("ex_screw_move", (0, -3.35, 2.1)))
    car(mesh("ex_car_glow"))
    envelope(mesh("ex_letter_paint"), mesh("ex_letter_glow"), (0, 0, 0), 1.1, CREAM, c("#c9744e"))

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
        export(os.path.join(FOLDER, "exchange.glb"), normals=False)
    finally:
        meshopt.EXP_FILTER_BITS = bits

    layout = {
        "street": STREET,
        "booth": BOOTH,
        "plaza": PLAZA,
        "bridge": BRIDGE,
        "screen": SCREEN,
        "tile": TILE,
        "sky": SKY,
        "pivots": pivots,
    }
    with open(os.path.join(FOLDER, "exchange.json"), "w", encoding="utf-8", newline="\n") as handle:
        json.dump(layout, handle, separators=(",", ":"))
        handle.write("\n")

    # After the export, so the file keeps every part around the zero point. The rest below is
    # only for the pictures taken in Blender: a short piece of the way.
    originals = list(scene.collection.objects)

    def show(name, at, yaw=0.0, flip=False):
        for end in ("paint", "glow", "tint", "move", "spark"):
            source = scene.collection.objects.get(f"{name}_{end}")
            if not source:
                continue
            offset = Vector(pivots.get(f"{name}_{end}", (0, 0, 0)))
            spot = Vector(at) + spin_y(yaw) @ offset
            copy = bpy.data.objects.new(f"exchange_show_{name}", source.data)
            scene.collection.objects.link(copy)
            copy.location = (spot.x, -spot.z, spot.y)
            copy.rotation_euler = (0, math.pi if flip else 0, yaw)

    show("ex_street", (0, 0, 0))
    show("ex_arch", (0, 0, -0.5))
    for k in range(BOOTH["each"]):
        side = -1 if k % 2 == 0 else 1
        at = (side * BOOTH["x"], 0, -(BOOTH["first"] + k * BOOTH["step"]))
        yaw = -side * math.radians(55)
        show("ex_booth", at, yaw)
    for k in range(18):
        show("ex_plank", (0, 0, -STREET["length"] - 0.25 - k * 0.5))
    show("ex_plaza", (0, 0, -38))
    show("ex_table", (0, 0, -48.5))
    show("ex_post", (0, 0, -48.5))
    for side, kinds in ((1, (0, 1, 2, 3)), (-1, (2, 3, 1, 0))):
        for k, kind in enumerate(kinds):
            show(f"ex_side{kind}", (side * 13.0, 0, -7 - k * 14), 0 if side > 0 else math.pi)
    show("ex_city", (0, 0, 0))
    show("ex_sky", (0, SKY, 0), 0, True)
    show("ex_bell", (0, 0, -66))
    show("ex_swing", (0, 0, -66))
    show("ex_operator", (0, 0, -92))
    show("ex_armleft", (0, 0, -92))
    show("ex_armright", (0, 0, -92))
    show("ex_can", (-22, 0, -30))
    show("ex_moon", (24, 26, -120))
    show("ex_dot", (24, 26, -120))
    show("ex_blimp", (15, 16, -45), 0.5)
    show("ex_bird", (-2, 4.5, -8))
    show("ex_plane", (2, 4, -10))
    for obj in originals:
        obj.hide_set(True)
        obj.hide_render = True
    bpy.context.view_layer.update()
    print("[exchange] done")


main()
