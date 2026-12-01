"""Builds the corridor of the lobby and writes src/assets/lobby/corridor.glb.

    blender --background --factory-startup --python scripts/build-lobby.py

It also runs in an open Blender: it only makes (or remakes) its own scene, "Solaris_Lobby",
and leaves every other scene alone. The corridor is original low-poly work and holds no game
assets.

The page walks along the corridor, which is +Y here and -Z on the page. It repeats the mesh
"bay" once for every room, so a new room only makes the corridor longer, and closes the far
side with the mesh "end". The mesh "runner" is white, so that the page can give the carpet a
color.

The page draws the corridor with flat anime colors, so the shadows near the floor, around the
columns and under the clouds are painted into the vertex colors here (see "tint").
"""

import math
import os
import random
import sys

import bmesh
import bpy

# Blender does not put the folder of the script on the import path.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from lowpoly import TAU, Shape, export, linear, make_material, make_scene  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTPUT = os.path.join(ROOT, "src", "assets", "lobby", "corridor.glb")

INK = linear("#1d1a4a")
WHITE = linear("#ffffff")
CREAM = linear("#fff8ef")
STONE = linear("#f1effc")
LAVENDER = linear("#b8b3ff")
SHADE = linear("#c9c4f4")
VIOLET = linear("#8f8df7")
TILE = (linear("#fbf8ff"), linear("#cfc8f5"))
GOLD = linear("#ffc85a")
LIGHT = linear("#fff2b8")
GLASS = (linear("#8f8df7"), linear("#ff8fc4"), linear("#6fd8e8"), linear("#ffd36b"))
LEAVES = (linear("#5fd0b4"), linear("#86e3bd"), linear("#3fb3a8"))
BLOSSOM = (linear("#ff9fce"), linear("#ffc3e0"), linear("#f47ab6"))
# The carpet is white and pale gray, which the page multiplies with its color.
WEAVE = linear("#e2e2e2")

# The length of one bay, which is also the distance between two doors of the page.
BAY = 4.0
HALF = BAY / 2
# Half the width of the floor, and where the columns stand.
EDGE = 6.2
COLUMNS = 5.5
# Where the columns end and the arches start.
SPRING = 5.2
RISE = 2.9
# Where the trees stand. A walker stays within 4.7 of the middle.
PLANTER = 5.08

# The color of a shadow, as factors of red, green and blue.
SHADOW = (0.56, 0.5, 0.82)


def smooth(low, high, value):
    t = min(max((value - low) / (high - low), 0.0), 1.0)
    return t * t * (3 - 2 * t)


def shade(color, amount, to=SHADOW):
    return [color[i] * (1 + (to[i] - 1) * amount) for i in range(3)] + [1.0]


def tint(point, color):
    """The color of one corner, with the shadows that fall on it."""
    if color is LIGHT:
        return color
    x, y, z = point
    if z < -1.0:
        # The clouds are darker at their bottom.
        return shade(color, 0.75 * (1 - smooth(-2.4, -1.0, z)))
    if -0.01 < z < 0.03:
        # The floor: darker toward the rails, and a soft round shadow under what stands on it.
        amount = 0.35 * smooth(3.6, EDGE, abs(x))
        for cx, cy, reach in [(s * COLUMNS, e, 1.5) for s in (-1, 1) for e in (-HALF, HALF)] + [
            (s * PLANTER, 0.0, 0.8) for s in (-1, 1)
        ]:
            amount = max(amount, 0.8 * (1 - smooth(0.35, reach, math.hypot(x - cx, y - cy))))
        return shade(color, amount)
    if z >= 0.03:
        # Everything that stands: darker toward the floor, a little pink toward the roof.
        low = 0.65 * (1 - smooth(0.0, 1.7, z))
        high = 0.3 * smooth(SPRING - 0.6, SPRING + RISE, z)
        return shade(shade(color, low), high, (1.0, 0.82, 0.93))
    return color


def box(shape, low, high, color, bevel=0.018):
    """A box with cut edges."""
    middle = [(a + b) / 2 for a, b in zip(low, high)]
    half = [abs(b - a) / 2 for a, b in zip(low, high)]
    cut = min(bevel, *(h * 0.6 for h in half))

    def corner(signs, axis):
        """The corner of the side that looks along "axis"."""
        return tuple(middle[k] + signs[k] * (half[k] - (0 if k == axis else cut)) for k in range(3))

    for axis in range(3):
        u, v = [k for k in range(3) if k != axis]
        for s in (-1, 1):
            points = []
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                signs = [0, 0, 0]
                signs[axis], signs[u], signs[v] = s, a, b
                points.append(corner(signs, axis))
            shape.face(points, color)
    # The strips along the edges.
    for along in range(3):
        u, v = [k for k in range(3) if k != along]
        for a in (-1, 1):
            for b in (-1, 1):
                ends = []
                for e in (-1, 1):
                    signs = [0, 0, 0]
                    signs[along], signs[u], signs[v] = e, a, b
                    ends.append((corner(signs, u), corner(signs, v)))
                shape.face([ends[0][0], ends[1][0], ends[1][1], ends[0][1]], color)
    # The little triangles at the corners.
    for a in (-1, 1):
        for b in (-1, 1):
            for c in (-1, 1):
                shape.face([corner((a, b, c), axis) for axis in range(3)], color)


def lathe(shape, x, y, profile, sides=20, flute=0.0):
    """A round body. "profile" lists (height, radius, color of the band that ends here)."""

    def circle(radius, z):
        points = []
        for i in range(sides):
            r = radius * (1 - flute * (i % 2))
            points.append((x + r * math.cos(TAU * i / sides), y + r * math.sin(TAU * i / sides), z))
        return points

    for (z0, r0, _), (z1, r1, color) in zip(profile, profile[1:]):
        low, high = circle(r0, z0), circle(r1, z1)
        for i in range(sides):
            j = (i + 1) % sides
            shape.face([low[i], low[j], high[j], high[i]], color)


def ball(shape, at, radius, color, squash=1.0, detail=2):
    """A round puff, for clouds and leaves."""
    mesh = bmesh.new()
    bmesh.ops.create_icosphere(mesh, subdivisions=detail, radius=radius)
    for face in mesh.faces:
        shape.face([(at[0] + v.co.x, at[1] + v.co.y, at[2] + v.co.z * squash) for v in face.verts], color)
    mesh.free()


def patch(shape, low, high, z, color, cut=(1, 1)):
    """A flat rectangle, cut into pieces so that a shadow can fade across it."""
    (x0, y0), (x1, y1) = low, high
    nx, ny = cut
    for i in range(nx):
        for j in range(ny):
            a, b = x0 + (x1 - x0) * i / nx, x0 + (x1 - x0) * (i + 1) / nx
            c, d = y0 + (y1 - y0) * j / ny, y0 + (y1 - y0) * (j + 1) / ny
            shape.face([(a, c, z), (b, c, z), (b, d, z), (a, d, z)], color)


def star(shape, x, y, z, outer, inner, color, points=8, turn=0.0):
    ring = []
    for i in range(points * 2):
        radius = inner if i % 2 else outer
        angle = turn + TAU * i / (points * 2)
        ring.append((x + radius * math.cos(angle), y + radius * math.sin(angle), z))
    for i in range(len(ring)):
        shape.face([(x, y, z), ring[i], ring[(i + 1) % len(ring)]], color)


def floor(bay, runner):
    columns = 8
    width = 2 * EDGE / columns
    for i in range(columns):
        for j in range(2):
            x, y = -EDGE + width * i, -HALF + HALF * j
            patch(bay, (x, y), (x + width, y + HALF), 0.0, TILE[(i + j) % 2], (6, 8))
    patch(runner, (-0.85, -HALF), (0.85, HALF), 0.012, WHITE)
    # The pattern of the carpet: a row of diamonds between two thin lines.
    for y in (-1.5, -0.5, 0.5, 1.5):
        star(runner, 0.0, y, 0.015, 0.42, 0.2, WEAVE, 4, math.pi / 2)
        star(runner, 0.0, y, 0.017, 0.13, 0.13, WHITE, 4)
    for side in (-1, 1):
        patch(runner, (side * 0.64 - 0.025, -HALF), (side * 0.64 + 0.025, HALF), 0.015, WEAVE)
        box(bay, (side * 0.85 - 0.05, -HALF, 0), (side * 0.85 + 0.05, HALF, 0.024), INK, 0.006)
        box(bay, (side * 1.02 - 0.025, -HALF, 0), (side * 1.02 + 0.025, HALF, 0.02), GOLD, 0.006)
        box(bay, (side * 4.55 - 0.06, -HALF, 0), (side * 4.55 + 0.06, HALF, 0.018), LAVENDER, 0.006)
        box(bay, (side * 4.38 - 0.015, -HALF, 0), (side * 4.38 + 0.015, HALF, 0.016), GOLD, 0.004)
        # A star set into the floor, between two doors.
        for radius, z, color in ((0.78, 0.013, VIOLET), (0.7, 0.015, TILE[0])):
            star(bay, side * 2.9, -HALF, z, radius, radius, color, 16)
        star(bay, side * 2.9, -HALF, 0.017, 0.66, 0.22, LAVENDER)
        star(bay, side * 2.9, -HALF, 0.019, 0.36, 0.14, GOLD, 4)
        # The edge of the floating floor.
        box(bay, (side * EDGE - 0.12, -HALF, -0.45), (side * EDGE + 0.12, HALF, 0.08), SHADE, 0.04)
        box(bay, (side * EDGE - 0.14, -HALF, -0.62), (side * EDGE + 0.14, HALF, -0.45), INK, 0.04)
        box(bay, (side * EDGE - 0.15, -HALF, -0.2), (side * EDGE + 0.15, HALF, -0.14), GOLD, 0.01)
        for y in (-1.0, 1.0):
            bay.gem((side * EDGE, y, -1.2), 0.17, 0.62, VIOLET)


def column(shape, x, y):
    box(shape, (x - 0.54, y - 0.54, 0.0), (x + 0.54, y + 0.54, 0.16), INK, 0.05)
    box(shape, (x - 0.47, y - 0.47, 0.16), (x + 0.47, y + 0.47, 0.34), LAVENDER, 0.05)
    lathe(
        shape,
        x,
        y,
        [
            (0.34, 0.43, None),
            (0.40, 0.46, WHITE),
            (0.47, 0.41, WHITE),
            (0.50, 0.35, SHADE),
            (0.56, 0.39, GOLD),
            (0.62, 0.32, GOLD),
        ],
    )
    # The shaft with its grooves, a little thinner toward the top.
    steps = 8
    bottom, top = 0.62, SPRING - 0.46
    lathe(
        shape,
        x,
        y,
        [(bottom + (top - bottom) * i / steps, 0.32 - 0.05 * i / steps, CREAM) for i in range(steps + 1)],
        sides=24,
        flute=0.13,
    )
    for z, radius in ((1.18, 0.34), (1.34, 0.325), (SPRING - 1.0, 0.31)):
        lathe(shape, x, y, [(z, radius - 0.04, None), (z + 0.04, radius, GOLD), (z + 0.08, radius - 0.04, GOLD)])
    lathe(
        shape,
        x,
        y,
        [
            (top, 0.27, None),
            (top + 0.05, 0.33, GOLD),
            (top + 0.09, 0.27, GOLD),
            (top + 0.2, 0.31, WHITE),
            (top + 0.36, 0.49, LAVENDER),
        ],
    )
    # Eight leaves around the head.
    for i in range(8):
        a = TAU * i / 8
        shape.tube(
            [
                (x + r * math.cos(a), y + r * math.sin(a), z)
                for r, z in ((0.29, top + 0.06), (0.37, top + 0.18), (0.5, top + 0.3), (0.58, top + 0.27))
            ],
            0.035,
            WHITE,
            6,
        )
    box(shape, (x - 0.52, y - 0.52, SPRING - 0.1), (x + 0.52, y + 0.52, SPRING + 0.08), INK, 0.05)


def arc(start, end, base, rise, steps=18):
    """Points of a half ellipse from "start" to "end", both (x, y) at height "base"."""
    points = []
    for i in range(steps + 1):
        t = i / steps
        along = (1 - math.cos(math.pi * t)) / 2
        points.append(
            (
                start[0] + (end[0] - start[0]) * along,
                start[1] + (end[1] - start[1]) * along,
                base + rise * math.sin(math.pi * t),
            )
        )
    return points


def vault(shape):
    """The arch over the corridor, with a lantern in its middle."""
    points = arc((-COLUMNS, -HALF), (COLUMNS, -HALF), SPRING, RISE, 40)
    shape.tube(points, 0.2, WHITE, 10)
    shape.tube([(x, y, z - 0.3) for x, y, z in points], 0.045, GOLD, 8)
    shape.tube([(x, y, z + 0.28) for x, y, z in points], 0.07, LAVENDER, 8)
    # Small drops that hang from the inner line.
    for i in range(5, 36, 5):
        x, y, z = points[i]
        if i != 20:
            shape.gem((x, y, z - 0.62), 0.07, 0.26, VIOLET)
    top = SPRING + RISE
    shape.tube([(0, -HALF, top - 0.3), (0, -HALF, top - 0.82)], 0.025, INK, 6)
    low = top - 1.55
    shape.gem((0, -HALF, low), 0.24, 0.68, LIGHT)
    for z, radius in ((low + 0.7, 0.2), (low - 0.02, 0.09)):
        lathe(shape, 0, -HALF, [(z - 0.04, radius * 0.7, None), (z, radius, GOLD), (z + 0.05, radius * 0.4, GOLD)], 16)
    for i in range(4):
        a = TAU * i / 4 + TAU / 8
        shape.tube(
            [
                (r * math.cos(a), -HALF + r * math.sin(a), z)
                for r, z in ((0.14, low + 0.7), (0.33, low + 0.46), (0.31, low + 0.2), (0.07, low))
            ],
            0.018,
            GOLD,
        )


def tree(shape, x, index):
    """A small round tree in a pot, between two columns."""
    lathe(
        shape,
        x,
        0.0,
        [
            (0.0, 0.2, None),
            (0.06, 0.24, INK),
            (0.36, 0.31, WHITE),
            (0.42, 0.34, GOLD),
            (0.48, 0.28, GOLD),
            (0.47, 0.02, INK),
        ],
        16,
    )
    shape.tube([(x, 0.0, 0.42), (x + 0.04, 0.02, 0.75), (x - 0.01, 0.0, 1.05)], 0.045, INK, 6)
    colors = (LEAVES, BLOSSOM)[index]
    for dx, dy, dz, radius, tone in (
        (0.0, 0.0, 1.22, 0.31, 0),
        (-0.07, 0.24, 1.08, 0.2, 2),
        (0.08, -0.23, 1.1, 0.21, 2),
        (-0.03, 0.04, 1.52, 0.2, 1),
    ):
        ball(shape, (x + dx, dy, dz), radius, colors[tone], 0.88)


def side(shape, x, index):
    """The open side between two columns: an arch, a rail, and the sky behind them."""
    shape.tube(arc((x, -HALF), (x, HALF), SPRING - 0.9, 1.1, 28), 0.13, WHITE, 10)
    shape.tube(arc((x, -HALF + 0.2), (x, HALF - 0.2), SPRING - 1.12, 1.06, 28), 0.035, GOLD, 8)
    box(shape, (x - 0.14, -HALF, SPRING + 0.38), (x + 0.14, HALF, SPRING + 0.62), WHITE, 0.04)
    box(shape, (x - 0.19, -HALF, SPRING + 0.62), (x + 0.19, HALF, SPRING + 0.74), LAVENDER, 0.03)
    box(shape, (x - 0.16, -HALF, SPRING + 0.33), (x + 0.16, HALF, SPRING + 0.39), GOLD, 0.012)
    # The little blocks under the cornice.
    for i in range(10):
        y = -HALF + BAY * (i + 0.5) / 10
        box(shape, (x - 0.19, y - 0.07, SPRING + 0.54), (x + 0.19, y + 0.07, SPRING + 0.63), WHITE, 0.02)
    # The rail.
    box(shape, (x - 0.13, -HALF, 0.82), (x + 0.13, HALF, 0.96), WHITE, 0.04)
    box(shape, (x - 0.14, -HALF, 0.96), (x + 0.14, HALF, 1.01), INK)
    box(shape, (x - 0.12, -HALF, 0.0), (x + 0.12, HALF, 0.09), LAVENDER, 0.025)
    for i in range(1, 8):
        y = -HALF + BAY * i / 8
        lathe(
            shape,
            x,
            y,
            [
                (0.09, 0.1, None),
                (0.15, 0.07, STONE),
                (0.3, 0.13, STONE),
                (0.46, 0.075, STONE),
                (0.66, 0.045, STONE),
                (0.74, 0.08, GOLD),
                (0.82, 0.1, STONE),
            ],
            12,
        )
    # A banner that hangs from the arch, with a golden border and a star.
    face = x * 0.995
    front = x * 0.99
    color = GLASS[index]
    outline = [(-0.45, SPRING + 0.2), (0.45, SPRING + 0.2), (0.45, 3.15), (0.0, 3.58), (-0.45, 3.15)]
    shape.face([(face, y, z) for y, z in outline], color)
    shape.tube([(front, y, z) for y, z in outline + [outline[0]]], 0.028, GOLD, 6)
    shape.tube([(face, -0.56, SPRING + 0.22), (face, 0.56, SPRING + 0.22)], 0.04, INK, 8)
    for y in (-0.6, 0.6):
        ball(shape, (face, y, SPRING + 0.22), 0.065, GOLD)
    middle = 4.45
    for i in range(8):
        a, b = TAU * i / 8, TAU * (i + 1) / 8
        ra, rb = (0.27, 0.1) if i % 2 == 0 else (0.1, 0.27)
        shape.face(
            [(front, 0.0, middle), (front, ra * math.sin(a), middle + ra * math.cos(a)), (front, rb * math.sin(b), middle + rb * math.cos(b))],
            WHITE,
        )
    shape.gem((x * 0.995, 0, 2.95), 0.1, 0.4, GOLD)
    tree(shape, math.copysign(PLANTER, x), index)


def clouds_and_shards(shape):
    """What floats outside the corridor."""
    for x in (-1, 1):
        for _ in range(2):
            at = (x * random.uniform(8.5, 13), random.uniform(-HALF, HALF), random.uniform(-0.5, 5.5))
            size = random.uniform(0.25, 0.75)
            shape.gem(at, size * 0.55, size * 1.8, (LAVENDER, SHADE)[x > 0])
        # A cloud under the edge: a few round puffs side by side.
        cx, cy = x * random.uniform(7.8, 9.5), random.uniform(-1, 1)
        for dx, dy, radius in ((0, 0, 1.35), (1.1, 0.7, 0.95), (-0.9, -0.8, 1.0), (0.4, -1.3, 0.75), (-0.3, 1.1, 0.8)):
            ball(shape, (cx + dx * x, cy + dy, -1.9), radius, WHITE, 0.62)


def end_wall(shape):
    """The far side: a wall with a great round window."""
    box(shape, (-EDGE, 0.2, 0), (EDGE, 0.5, SPRING), SHADE, 0.05)
    # The gable above, under the arch.
    top = arc((-COLUMNS, 0.35), (COLUMNS, 0.35), SPRING, RISE, 40)
    for a, b in zip(top, top[1:]):
        shape.face([(a[0], 0.35, SPRING), (b[0], 0.35, SPRING), (b[0], 0.35, b[2]), (a[0], 0.35, a[2])], SHADE)
    shape.tube(top, 0.22, WHITE, 10)

    def circle(radius, depth, steps=64):
        return [(radius * math.cos(TAU * i / steps), depth, 3.7 + radius * math.sin(TAU * i / steps)) for i in range(steps + 1)]

    rim = circle(2.7, 0.14)
    for i, (a, b) in enumerate(zip(rim, rim[1:])):
        shape.face([(0, 0.15, 3.7), a, b], WHITE if (i // 4) % 2 else LIGHT)
    for radius, thickness, color in ((2.75, 0.2, INK), (2.45, 0.07, GOLD), (1.2, 0.06, LAVENDER)):
        shape.tube(circle(radius, 0.08), thickness, color, 10)
    for i in range(8):
        a = TAU * i / 8
        shape.tube([(1.2 * math.cos(a), 0.08, 3.7 + 1.2 * math.sin(a)), (2.45 * math.cos(a), 0.08, 3.7 + 2.45 * math.sin(a))], 0.05, LAVENDER, 8)
    shape.gem((0, -0.05, 3.05), 0.45, 1.3, GOLD)
    for x in (-COLUMNS, -3.6, 3.6, COLUMNS):
        column(shape, x, 0.0)


def paint(scene, material, name, shape, shadows=True):
    """Like lowpoly.add, but with a color for every corner, and round parts shaded smooth."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(shape.verts, [], shape.faces)
    colors = mesh.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
    flat = [
        c
        for face, color in zip(shape.faces, shape.colors)
        for index in face
        for c in (tint(shape.verts[index], color) if shadows else color)
    ]
    colors.data.foreach_set("color", flat)
    # Joins the corners that meet, so the light runs smoothly over round parts.
    welded = bmesh.new()
    welded.from_mesh(mesh)
    bmesh.ops.remove_doubles(welded, verts=welded.verts, dist=0.0005)
    bmesh.ops.recalc_face_normals(welded, faces=welded.faces)
    for face in welded.faces:
        face.smooth = True
    welded.to_mesh(mesh)
    welded.free()
    mesh.set_sharp_from_angle(angle=math.radians(40))
    mesh.color_attributes.active_color = mesh.color_attributes["Color"]
    mesh.materials.append(material)
    mesh.update()
    scene.collection.objects.link(bpy.data.objects.new(name, mesh))
    print(f"[lobby] {name}: {sum(len(p.vertices) - 2 for p in mesh.polygons)} triangles")


def main():
    # The same clouds at every run.
    random.seed(11)
    scene = make_scene("Solaris_Lobby", ("bay", "end", "runner", "lobby_"))
    material = make_material("lobby_paint")
    bay, runner, end = Shape(), Shape(), Shape()
    floor(bay, runner)
    for index, x in enumerate((-COLUMNS, COLUMNS)):
        column(bay, x, -HALF)
        side(bay, x, index)
    vault(bay)
    clouds_and_shards(bay)
    end_wall(end)
    paint(scene, material, "bay", bay)
    paint(scene, material, "runner", runner, shadows=False)
    paint(scene, material, "end", end)
    export(OUTPUT)


main()
