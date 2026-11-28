"""Builds Cube Island, the island where the cubes hop about.
Writes src/assets/cubes/island.glb and src/assets/cubes/island.json.

    blender --background --factory-startup --python scripts/build-cubes.py

It also runs in an open Blender: it only makes (or remakes) its own scene, "Solaris_Cubes",
and leaves every other scene alone. The model is original work and holds no game assets.

Every mesh gets a small bevel and a Subdivision Surface of level 2, both applied before the
export, and is shaded smooth. So the shapes here are coarse on purpose: the modifiers round
them. The island, the track and the sea stand at their place in the model. Every other thing
is modeled once, at the zero point, and the JSON file says where the page puts its copies.

Positions in this script and in the JSON file are those of the page: x to the right, y up and z
toward the visitor. "to_blender" turns them into Blender's coordinates.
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

from lowpoly import TAU, linear, make_scene  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FOLDER = os.path.join(ROOT, "src", "assets", "cubes")

SUBDIVISION = 2
BEVEL = 0.03

# The shore: a circle with waves, as [height of the wave, waves around, shift].
SHORE = {"radius": 30.0, "waves": [[2.2, 3, 0.6], [1.3, 5, 2.1]]}
# The hills, as [x, z, width, height].
HILLS = [[-14, -10, 7.0, 1.9], [15, -8, 6.0, 1.3], [2, -21, 5.0, 2.1], [-14, 13, 5.0, 0.9]]
# How wide the beach is, and how far it falls to the sea.
BEACH = {"width": 3.6, "fall": 0.35}
SEA = -0.55
# The race track: a loop around the island.
TRACK = {"radius": 17.0, "wave": 1.4, "half": 1.3}
# The way back to the lobby, and where a visitor starts.
GATE = {"x": 0.0, "z": 23.6, "turn": math.pi}
START = {"x": 0.0, "z": 19.4}

# The things that stand in one place: name, x, z, turn, the room they take.
LANDMARKS = [
    ("house", 8.5, 6.5, -0.7, 2.7),
    ("lighthouse", 21.5, 9.5, 0.0, 1.9),
    ("podium", 5.0, -8.0, 0.25, 1.9),
    ("pond", -6.5, 1.5, 0.0, 3.6),
]
# The arch over the track, on the east side.
ARCH = 0.0


def smooth(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


def shore(angle):
    return SHORE["radius"] + sum(h * math.sin(n * angle + s) for h, n, s in SHORE["waves"])


def height(x, z):
    """The height of the ground. The page computes the same, in src/lib/cubes.ts."""
    radius = math.hypot(x, z)
    edge = shore(math.atan2(z, x))
    hills = sum(h * math.exp(-((x - hx) ** 2 + (z - hz) ** 2) / (w * w)) for hx, hz, w, h in HILLS)
    hills *= 1 - smooth((radius - (edge - 8)) / 5)
    return hills - BEACH["fall"] * smooth((radius - (edge - BEACH["width"])) / BEACH["width"])


def track_radius(angle):
    return TRACK["radius"] + TRACK["wave"] * math.sin(2 * angle)


def to_blender(x, y, z):
    return Vector((x, -z, y))


# ---------------------------------------------------------------- meshes

materials = {}


def material(color):
    if color not in materials:
        made = bpy.data.materials.new(f"cube_{color[1:]}")
        made.use_nodes = True
        shader = next(n for n in made.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        shader.inputs["Base Color"].default_value = linear(color)
        shader.inputs["Roughness"].default_value = 0.9
        materials[color] = made
    return materials[color]


class Model:
    """One mesh that is put together from parts, each with its own color."""

    def __init__(self):
        self.mesh = bmesh.new()
        self.colors = []

    def slot(self, color):
        if color not in self.colors:
            self.colors.append(color)
        return self.colors.index(color)

    def paint(self, verts, color):
        index = self.slot(color)
        for vert in verts:
            for face in vert.link_faces:
                face.material_index = index

    def face(self, verts, color):
        self.mesh.faces.new(verts).material_index = self.slot(color)

    def box(self, at, size, color, turn=(0, 0, 0)):
        """A box of "size" (x, y up, z) with its middle at "at", turned about x, y and z."""
        matrix = (
            Matrix.Translation(to_blender(*at))
            @ Matrix.Rotation(turn[1], 4, "Z")
            @ Matrix.Rotation(turn[0], 4, "X")
            @ Matrix.Rotation(-turn[2], 4, "Y")
            @ Matrix.Diagonal((size[0], size[2], size[1], 1))
        )
        self.paint(bmesh.ops.create_cube(self.mesh, size=1, matrix=matrix)["verts"], color)

    def post(self, at, bottom, top, tall, color, sides=10):
        """An upright round thing that stands on "at"."""
        matrix = Matrix.Translation(to_blender(at[0], at[1] + tall / 2, at[2]))
        made = bmesh.ops.create_cone(
            self.mesh,
            cap_ends=True,
            segments=sides,
            radius1=bottom,
            radius2=max(top, 0.02),
            depth=tall,
            matrix=matrix,
        )
        self.paint(made["verts"], color)

    def finish(self, scene, name, bevel=BEVEL):
        bmesh.ops.recalc_face_normals(self.mesh, faces=self.mesh.faces)
        mesh = bpy.data.meshes.new(f"cube_{name}")
        self.mesh.to_mesh(mesh)
        self.mesh.free()
        for color in self.colors:
            mesh.materials.append(material(color))
        obj = bpy.data.objects.new(f"cube_{name}", mesh)
        scene.collection.objects.link(obj)

        edge = obj.modifiers.new("Bevel", "BEVEL")
        edge.width = bevel
        edge.segments = 1
        edge.limit_method = "ANGLE"
        edge.angle_limit = math.radians(30)
        edge.use_clamp_overlap = True
        smoother = obj.modifiers.new("Subdivision", "SUBSURF")
        smoother.levels = smoother.render_levels = SUBDIVISION
        for modifier in [m.name for m in obj.modifiers]:
            with bpy.context.temp_override(object=obj, active_object=obj):
                bpy.ops.object.modifier_apply(modifier=modifier)
        obj.data.shade_smooth()
        return obj


# ---------------------------------------------------------------- the ground

GRASS = "#8fd673"
SAND = "#ffe2ad"
DIRT = "#e8b27a"
EARTH = "#b98666"
WATER = "#55c6e8"
STONE = "#c3bfd6"
TRUNK = "#a06b4c"
LEAF = "#5fbf6b"
LEAF_LIGHT = "#8edc72"
PINE = "#3f9d7a"
BLOSSOM = "#ffa6c9"
WHITE = "#fff8f0"
RED = "#ff6f6a"
SUN = "#ffd34f"
BLUE = "#6f8cf0"
PLUM = "#a678d8"
INK = "#3a2c55"
GLASS = "#bff0ff"


def island(scene):
    model = Model()
    around = 72
    # Where the rings lie, as parts of the way to the shore, with the height of the two last.
    rings = [0.035, 0.08] + [0.08 + 0.92 * i / 24 for i in range(1, 25)]
    skirt = [(1.04, -1.15), (0.93, -3.2)]
    circles = []
    for part, low in [(t, None) for t in rings] + skirt:
        circle = []
        for i in range(around):
            angle = TAU * i / around
            radius = part * shore(angle)
            x, z = radius * math.cos(angle), radius * math.sin(angle)
            y = height(x, z) if low is None else low
            circle.append(model.mesh.verts.new(to_blender(x, y, z)))
        circles.append(circle)
    model.face(circles[0], GRASS)
    for index, (inner, outer) in enumerate(zip(circles, circles[1:])):
        for i in range(around):
            j = (i + 1) % around
            quad = [inner[i], inner[j], outer[j], outer[i]]
            if index >= len(rings) - 1:
                color = SAND if index == len(rings) - 1 else EARTH
            else:
                middle = sum((v.co for v in quad), Vector()) / 4
                angle = math.atan2(-middle.y, middle.x)
                sandy = math.hypot(middle.x, middle.y) > shore(angle) - BEACH["width"]
                color = SAND if sandy else GRASS
            model.face(quad, color)
    model.face(circles[-1][::-1], EARTH)
    return model.finish(scene, "island", 0.05)


def ribbon(scene, name, points, half, closed):
    """A flat path on the ground that follows "points" (x, z)."""
    model = Model()
    sections = []
    count = len(points)
    for i, (x, z) in enumerate(points):
        before = points[(i - 1) % count] if closed else points[max(i - 1, 0)]
        after = points[(i + 1) % count] if closed else points[min(i + 1, count - 1)]
        dx, dz = after[0] - before[0], after[1] - before[1]
        length = math.hypot(dx, dz)
        nx, nz = -dz / length, dx / length
        section = []
        for across, up in [(-1, 0.07), (0, 0.085), (1, 0.07), (1.04, -0.22), (-1.04, -0.22)]:
            px, pz = x + nx * half * across, z + nz * half * across
            section.append(model.mesh.verts.new(to_blender(px, height(px, pz) + up, pz)))
        sections.append(section)
    pairs = zip(sections, sections[1:] + (sections[:1] if closed else []))
    for low, high in pairs:
        for k in range(5):
            m = (k + 1) % 5
            model.face([low[k], low[m], high[m], high[k]], DIRT)
    if not closed:
        model.face(sections[0][::-1], DIRT)
        model.face(sections[-1], DIRT)
    return model.finish(scene, name, 0.04)


def sea(scene):
    model = Model()
    around = 48
    circles = [
        [
            model.mesh.verts.new(to_blender(r * math.cos(TAU * i / around), SEA, r * math.sin(TAU * i / around)))
            for i in range(around)
        ]
        for r in (22.0, 34.0, 60.0, 100.0, 160.0)
    ]
    for inner, outer in zip(circles, circles[1:]):
        for i in range(around):
            j = (i + 1) % around
            model.face([inner[i], inner[j], outer[j], outer[i]], WATER)
    return model.finish(scene, "sea", 0.02)


# ---------------------------------------------------------------- things


def tree(model, crown, light):
    model.post((0, -0.15, 0), 0.32, 0.2, 1.7, TRUNK)
    model.box((0, 2.15, 0), (1.8, 1.4, 1.8), crown, (0, 0.5, 0))
    model.box((0.65, 1.75, 0.3), (1.0, 0.85, 1.0), light, (0, 0.1, 0.15))
    model.box((-0.45, 2.85, -0.2), (1.05, 0.9, 1.05), light, (0.1, 0.9, 0))


def pine(model):
    model.post((0, -0.15, 0), 0.25, 0.18, 0.9, TRUNK)
    for level, (width, tall) in enumerate([(1.25, 1.2), (0.98, 1.05), (0.68, 0.95)]):
        model.post((0, 0.65 + level * 0.68, 0), width, 0.05, tall, PINE, 9)


def palm(model):
    x = 0.0
    for level in range(5):
        model.post((x, -0.15 + level * 0.55, 0), 0.24 - level * 0.02, 0.2 - level * 0.02, 0.62, TRUNK, 8)
        x += 0.04 + level * 0.035
    top = (x - 0.1, 2.75, 0)
    for i in range(6):
        angle = TAU * i / 6
        reach = 0.85
        at = (top[0] + math.cos(angle) * reach, top[1] - 0.12, top[2] - math.sin(angle) * reach)
        model.box(at, (1.7, 0.12, 0.55), LEAF if i % 2 else LEAF_LIGHT, (0, angle, -0.28))
    for i in range(3):
        angle = TAU * i / 3
        model.box((top[0] + math.cos(angle) * 0.2, top[1] - 0.28, math.sin(angle) * 0.2), (0.3, 0.3, 0.3), EARTH)


def rock(model):
    model.box((0, 0.3, 0), (1.3, 0.85, 1.05), STONE, (0.12, 0.4, 0.1))
    model.box((0.6, 0.18, 0.4), (0.7, 0.5, 0.65), STONE, (-0.1, 1.1, -0.15))


def bush(model):
    model.box((0, 0.3, 0), (0.95, 0.7, 0.9), LEAF, (0, 0.3, 0))
    model.box((0.5, 0.2, 0.18), (0.62, 0.5, 0.62), LEAF_LIGHT, (0, 0.8, 0))
    model.box((-0.45, 0.2, -0.1), (0.58, 0.46, 0.58), LEAF_LIGHT, (0, 0.1, 0))


def mushroom(model):
    model.post((0, -0.1, 0), 0.24, 0.17, 0.75, WHITE)
    model.box((0, 0.82, 0), (1.15, 0.5, 1.15), RED, (0, 0.4, 0))
    for x, z in [(0.28, 0.22), (-0.3, 0.1), (0.05, -0.3)]:
        model.box((x, 1.07, z), (0.2, 0.08, 0.2), WHITE, (0, 0.4, 0))


def flowers(model, petal):
    for x, z, tall in [(0, 0, 0.45), (0.38, 0.18, 0.32), (-0.2, 0.36, 0.26)]:
        model.post((x, -0.05, z), 0.03, 0.025, tall, LEAF, 6)
        for dx, dz in [(0.09, 0), (-0.09, 0), (0, 0.09), (0, -0.09)]:
            model.box((x + dx, tall - 0.04, z + dz), (0.12, 0.07, 0.12), petal)
        model.box((x, tall, z), (0.1, 0.1, 0.1), SUN)


def house(model):
    model.box((0, 1.2, 0), (3.2, 2.4, 2.8), "#ffe3b8")
    for side in (-1, 1):
        model.box((side * 0.92, 2.85, 0), (2.3, 0.28, 3.3), RED, (0, 0, -side * 0.62))
    model.box((0, 2.65, 0), (1.5, 0.75, 2.6), "#ffe3b8")
    model.box((0, 0.72, 1.42), (0.85, 1.45, 0.12), TRUNK)
    model.box((0.26, 0.72, 1.5), (0.1, 0.1, 0.1), SUN)
    for side in (-1, 1):
        model.box((side * 1.05, 1.5, 1.42), (0.62, 0.62, 0.1), WHITE)
        model.box((side * 1.05, 1.5, 1.47), (0.45, 0.45, 0.06), GLASS)
    model.box((1.0, 3.35, -0.6), (0.42, 0.9, 0.42), STONE)


def lighthouse(model):
    model.post((0, -0.2, 0), 1.5, 1.35, 0.7, STONE, 12)
    for level in range(5):
        wide = 1.05 - level * 0.11
        model.post((0, 0.45 + level * 0.9, 0), wide, wide - 0.11, 0.92, RED if level % 2 else WHITE, 12)
    model.post((0, 4.9, 0), 0.82, 0.82, 0.18, INK, 12)
    model.post((0, 5.05, 0), 0.45, 0.45, 0.7, SUN, 10)
    model.post((0, 5.72, 0), 0.72, 0.05, 0.75, RED, 12)


def podium(model):
    for x, tall, color in [(0, 1.1, SUN), (-1.25, 0.75, "#d9dbee"), (1.25, 0.5, "#e8a06a")]:
        model.box((x, tall / 2, 0), (1.2, tall, 1.2), color)
        model.box((x, tall, 0), (1.3, 0.12, 1.3), WHITE)


def pond(model):
    model.post((0, -0.12, 0), 2.7, 2.7, 0.18, WATER, 20)
    for i in range(18):
        angle = TAU * i / 18
        wide = 0.7 + 0.18 * (i % 3)
        model.box((2.85 * math.cos(angle), 0.1, 2.85 * math.sin(angle)), (wide, 0.38, 0.6), STONE, (0, -angle + math.pi / 2, 0))
    for x, z in [(0.8, 0.5), (-1.1, -0.4), (0.1, -1.4)]:
        model.post((x, 0.04, z), 0.38, 0.36, 0.07, LEAF, 10)
    model.box((0.8, 0.2, 0.5), (0.22, 0.2, 0.22), BLOSSOM)


def arch(model):
    half = TRACK["half"] + 0.55
    for side in (-1, 1):
        model.post((side * half, -0.15, 0), 0.34, 0.28, 3.3, WHITE)
        model.box((side * half, 3.35, 0), (0.62, 0.62, 0.62), SUN, (0, 0.4, 0))
    model.box((0, 3.0, 0), (half * 2, 0.62, 0.3), BLUE)
    squares = 8
    for i in range(squares):
        for row in range(2):
            x = -half * 0.78 + (i + 0.5) * half * 1.56 / squares
            color = INK if (i + row) % 2 else WHITE
            model.box((x, 2.86 + row * 0.28, 0), (half * 1.56 / squares, 0.27, 0.4), color)


def lantern(model):
    model.post((0, -0.1, 0), 0.12, 0.08, 1.7, INK, 8)
    model.box((0, 1.78, 0), (0.46, 0.46, 0.46), SUN)
    model.box((0, 2.08, 0), (0.6, 0.14, 0.6), PLUM)


def dice(model):
    model.box((0, 0.62, 0), (1.25, 1.25, 1.25), WHITE)
    dots = {"top": [(-0.28, -0.28), (0, 0), (0.28, 0.28)], "front": [(-0.28, 0.28), (0.28, -0.28)]}
    for x, z in dots["top"]:
        model.box((x, 1.26, z), (0.2, 0.07, 0.2), PLUM)
    for x, y in dots["front"]:
        model.box((x, 0.62 + y, 0.64), (0.2, 0.2, 0.07), PLUM)
    model.box((0.64, 0.62, 0), (0.07, 0.24, 0.24), RED)


def cloud(model):
    for x, y, z, wide, tall in [(0, 0, 0, 3.4, 1.5), (1.9, -0.25, 0.2, 2.2, 1.0), (-1.9, -0.3, -0.1, 2.0, 0.95), (0.4, 0.75, -0.2, 1.8, 1.2)]:
        model.box((x, y, z), (wide, tall, wide * 0.62), WHITE, (0, x * 0.2, 0))


def balloon(model, color, band):
    model.box((0, 2.6, 0), (2.3, 2.6, 2.3), color, (0, 0.4, 0))
    model.box((0, 2.6, 0), (2.45, 0.6, 2.45), band, (0, 0.4, 0))
    model.post((0, 0.85, 0), 0.4, 0.85, 0.7, color)
    for x, z in [(0.3, 0.3), (-0.3, 0.3), (0.3, -0.3), (-0.3, -0.3)]:
        model.post((x, 0.3, z), 0.025, 0.025, 0.8, INK, 6)
    model.box((0, 0.15, 0), (0.85, 0.5, 0.85), TRUNK)


def islet(model):
    model.box((0, -0.3, 0), (4.2, 1.0, 3.4), SAND, (0, 0.3, 0))
    model.box((0.2, 0.35, 0), (2.6, 0.8, 2.2), GRASS, (0, 0.8, 0))
    model.box((0.2, 1.5, 0), (1.2, 1.6, 1.1), STONE, (0.1, 0.4, 0.12))


def boat(model):
    model.box((0, 0.2, 0), (2.6, 0.55, 1.2), TRUNK)
    model.box((1.35, 0.28, 0), (0.7, 0.42, 0.72), TRUNK, (0, math.pi / 4, 0))
    model.post((-0.1, 0.3, 0), 0.07, 0.06, 2.2, INK, 8)
    model.box((0.42, 1.75, 0), (0.95, 1.25, 0.08), WHITE)
    model.box((0.05, 2.62, 0), (0.42, 0.28, 0.06), RED)


THINGS = {
    "tree": lambda m: tree(m, LEAF, LEAF_LIGHT),
    "blossom": lambda m: tree(m, BLOSSOM, "#ffc4dc"),
    "pine": pine,
    "palm": palm,
    "rock": rock,
    "bush": bush,
    "mushroom": mushroom,
    "pinkflowers": lambda m: flowers(m, BLOSSOM),
    "whiteflowers": lambda m: flowers(m, WHITE),
    "house": house,
    "lighthouse": lighthouse,
    "podium": podium,
    "pond": pond,
    "arch": arch,
    "lantern": lantern,
    "dice": dice,
    "cloud": cloud,
    "balloon": lambda m: balloon(m, RED, SUN),
    "bluebaloon": lambda m: balloon(m, BLUE, WHITE),
    "islet": islet,
    "boat": boat,
}


# ---------------------------------------------------------------- where the things stand


def lay_out():
    """Where the copies of the things stand, and what a walker cannot walk through."""
    chance = random.Random(7)
    props = {name: [] for name in THINGS}
    obstacles = []
    taken = []

    def put(name, x, z, turn=0.0, scale=1.0, y=None, room=0.0):
        y = height(x, z) if y is None else y
        props[name].append([round(value, 3) for value in (x, y, z, turn, scale)])
        if room:
            obstacles.append([round(x, 3), round(z, 3), round(room * scale, 3)])

    for name, x, z, turn, room in LANDMARKS:
        put(name, x, z, turn, room=room)
        taken.append((x, z, room + 0.8))

    # The arch spans the track, so its two posts are in the way.
    at = track_radius(ARCH)
    put("arch", at * math.cos(ARCH), at * math.sin(ARCH), -ARCH)
    for side in (-1, 1):
        radius = at + side * (TRACK["half"] + 0.55)
        obstacles.append([round(radius * math.cos(ARCH), 3), round(radius * math.sin(ARCH), 3), 0.45])
    taken.append((at, 0.0, 3.0))

    for i in range(12):
        angle = TAU * (i + 0.5) / 12
        radius = track_radius(angle) + TRACK["half"] + 0.65
        x, z = radius * math.cos(angle), radius * math.sin(angle)
        if abs(x) < 3 and z > 0:
            continue
        put("lantern", x, z, -angle, room=0.28)
        taken.append((x, z, 0.8))

    def clear(x, z, room, margin):
        radius = math.hypot(x, z)
        angle = math.atan2(z, x)
        if radius > shore(angle) - margin:
            return False
        if abs(radius - track_radius(angle)) < TRACK["half"] + 0.5 + room:
            return False
        # The way from the gate to the track stays open.
        if abs(x) < 3.5 + room and z > 12:
            return False
        return all(math.hypot(x - tx, z - tz) > room + other for tx, tz, other in taken)

    def scatter(name, count, room, solid, sizes, margin=4.0, ring=(0.0, 99.0)):
        placed = 0
        for _ in range(4000):
            if placed == count:
                return
            angle = chance.uniform(0, TAU)
            radius = math.sqrt(chance.random()) * shore(angle)
            if not ring[0] <= shore(angle) - radius <= ring[1]:
                continue
            x, z = radius * math.cos(angle), radius * math.sin(angle)
            scale = chance.uniform(*sizes)
            if not clear(x, z, room * scale, margin):
                continue
            put(name, x, z, chance.uniform(0, TAU), scale, room=solid)
            taken.append((x, z, room * scale))
            placed += 1
        raise RuntimeError(f"no room for all of: {name}")

    scatter("palm", 9, 1.2, 0.4, (0.85, 1.15), margin=1.8, ring=(1.8, 5.0))
    scatter("tree", 12, 1.6, 0.55, (0.85, 1.25))
    scatter("blossom", 7, 1.6, 0.55, (0.9, 1.2))
    scatter("pine", 11, 1.3, 0.55, (0.8, 1.35))
    scatter("dice", 4, 1.2, 0.85, (0.75, 1.15))
    scatter("rock", 14, 1.0, 0.75, (0.6, 1.25), margin=1.6)
    scatter("mushroom", 9, 0.8, 0.35, (0.6, 1.3))
    scatter("bush", 18, 0.8, 0.0, (0.7, 1.25))
    scatter("pinkflowers", 22, 0.55, 0.0, (0.8, 1.2))
    scatter("whiteflowers", 20, 0.55, 0.0, (0.8, 1.2))

    for i in range(9):
        angle = TAU * i / 9 + 0.2
        radius = chance.uniform(32, 60)
        put("cloud", radius * math.cos(angle), radius * math.sin(angle), chance.uniform(-0.4, 0.4), chance.uniform(0.8, 1.7), y=chance.uniform(9, 17))
    for name, angle, radius, y in [("balloon", 3.9, 33, 7.5), ("bluebaloon", 5.6, 38, 10.5), ("balloon", 1.1, 44, 12.0)]:
        put(name, radius * math.cos(angle), radius * math.sin(angle), angle, 1.2, y=y)
    for i in range(7):
        angle = TAU * i / 7 + 0.5
        radius = chance.uniform(46, 75)
        put("islet", radius * math.cos(angle), radius * math.sin(angle), chance.uniform(0, TAU), chance.uniform(0.8, 1.8), y=SEA)
    for angle, radius in [(0.9, 35.5), (3.3, 37.0)]:
        put("boat", radius * math.cos(angle), radius * math.sin(angle), -angle + 1.2, 1.0, y=SEA)
    return props, obstacles


def main():
    scene = make_scene("Solaris_Cubes", ("cube_",))

    track = [
        (track_radius(TAU * i / 144) * math.cos(TAU * i / 144), track_radius(TAU * i / 144) * math.sin(TAU * i / 144))
        for i in range(144)
    ]
    begin = track_radius(math.pi / 2) + TRACK["half"] * 0.5
    way = [(0.0, begin + (GATE["z"] - 0.4 - begin) * i / 8) for i in range(9)]

    made = [island(scene), ribbon(scene, "track", track, TRACK["half"], True), ribbon(scene, "path", way, 1.1, False), sea(scene)]
    for name, build in THINGS.items():
        model = Model()
        build(model)
        made.append(model.finish(scene, name, 0.012 if "flowers" in name else BEVEL))

    # How far the rounded ground is from the height that the page computes for a walker.
    worst = 0.0
    for vert in made[0].data.vertices:
        x, z = vert.co.x, -vert.co.y
        if math.hypot(x, z) < shore(math.atan2(z, x)) - BEACH["width"] and vert.co.z > -0.6:
            worst = max(worst, abs(vert.co.z - height(x, z)))
    print(f"[cubes] the ground is off by {worst:.3f} m at most")

    triangles = 0
    for obj in made:
        assert not obj.modifiers, obj.name
        assert all(polygon.use_smooth for polygon in obj.data.polygons), obj.name
        triangles += sum(len(polygon.vertices) - 2 for polygon in obj.data.polygons)
    print(f"[cubes] {len(made)} meshes, {triangles} triangles, all smooth, no modifier left")

    os.makedirs(FOLDER, exist_ok=True)
    meshopt.EXP_FILTER_BITS = 18
    path = os.path.join(FOLDER, "island.glb")
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_active_scene=True,
        export_texcoords=False,
        export_normals=True,
        export_animations=False,
        export_apply=False,
        export_meshopt_compression_enable=True,
        export_meshopt_extension="EXT_meshopt_compression",
    )
    print(f"[cubes] wrote {path} ({os.path.getsize(path) // 1024} KB)")

    props, obstacles = lay_out()
    copies = sum(len(places) * 1 for places in props.values())
    layout = {
        "shore": SHORE,
        "hills": HILLS,
        "beach": BEACH,
        "sea": SEA,
        "track": TRACK,
        "gate": {"position": [GATE["x"], round(height(GATE["x"], GATE["z"]), 3), GATE["z"]], "turn": GATE["turn"]},
        "start": START,
        "props": props,
        "obstacles": obstacles,
    }
    with open(os.path.join(FOLDER, "island.json"), "w", encoding="utf-8") as handle:
        json.dump(layout, handle, separators=(",", ":"))
    print(f"[cubes] {copies} things placed, {len(obstacles)} in the way")


main()
