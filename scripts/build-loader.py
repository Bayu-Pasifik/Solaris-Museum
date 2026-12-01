"""Builds the crystals of the loading screen of a Resonator profile page, one per element.
Writes src/assets/loader/<element>.glb.

    blender --background --factory-startup --python scripts/build-loader.py

It also runs in an open Blender: it only makes (or remakes) its own scene, "Solaris_Loader", and
leaves every other scene alone. The crystals are original work and hold no game assets.

Each crystal is a cut gem in the shape that its element has on the page, broken into pieces. Every
piece is a mesh of its own with its origin in its middle: the page scatters the pieces over the
screen, brings them together as the loading goes on, and bursts them apart at the end. The
colors are those of the page, so the meshes carry none.
"""

import os
import random
import sys

# Blender does not put the folder of the script on the import path.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

from lowpoly import export, make_scene  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FOLDER = os.path.join(ROOT, "src", "assets", "loader")

# The outline of each gem, in percent of a square from its top left corner, as in the style
# sheet of the page. The wind is drawn fuller here, so that it also reads as a solid.
OUTLINES = {
    "Spectro": [(50, 0), (62, 38), (100, 50), (62, 62), (50, 100), (38, 62), (0, 50), (38, 38)],
    "Glacio": [(50, 0), (85, 25), (85, 75), (50, 100), (15, 75), (15, 25)],
    "Fusion": [(55, 0), (63, 27), (88, 57), (79, 89), (50, 100), (21, 89), (13, 57), (36, 31),
               (45, 47)],
    "Electro": [(62, 0), (16, 57), (44, 57), (30, 100), (86, 39), (56, 39)],
    "Aero": [(0, 74), (14, 40), (42, 16), (74, 14), (100, 36), (74, 34), (56, 46), (72, 54),
             (88, 50), (70, 78), (40, 84), (46, 62), (24, 62)],
    "Havoc": [(50, 0), (64, 36), (96, 58), (62, 66), (36, 100), (32, 62), (4, 28), (38, 34)],
}

# Half of the width of a gem, half of its thickness, and the size of its front and back facets.
SIZE = 1.0
DEPTH = 0.42
FACET = 0.46
PIECES = 46


def gem(outline):
    """A cut gem: the outline around its middle, and a smaller facet of it in front and behind."""
    ring = [Vector(((x - 50) / 50 * SIZE, 0, (50 - y) / 50 * SIZE)) for x, y in outline]
    mesh = bmesh.new()
    layers = [
        [mesh.verts.new((p.x * scale, depth, p.z * scale)) for p in ring]
        for scale, depth in ((FACET, -DEPTH), (1.0, 0.0), (FACET, DEPTH))
    ]
    count = len(ring)
    for near, far in zip(layers, layers[1:]):
        for i in range(count):
            j = (i + 1) % count
            mesh.faces.new((near[i], near[j], far[j], far[i]))
    mesh.faces.new(layers[0])
    mesh.faces.new(list(reversed(layers[2])))
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    bmesh.ops.triangulate(mesh, faces=mesh.faces)
    return mesh


def inside(outline, x, z):
    """Whether a point of the front view lies inside the outline."""
    px, py = x / SIZE * 50 + 50, 50 - z / SIZE * 50
    hit = False
    for (ax, ay), (bx, by) in zip(outline, outline[1:] + outline[:1]):
        if (ay > py) != (by > py) and px < ax + (py - ay) / (by - ay) * (bx - ax):
            hit = not hit
    return hit


def seeds(outline, chance):
    """Points spread evenly through the gem, one for each piece."""
    points = []
    gap = 0.34
    while len(points) < PIECES:
        for _ in range(4000):
            point = Vector((chance.uniform(-SIZE, SIZE), chance.uniform(-0.16, 0.16),
                            chance.uniform(-SIZE, SIZE)))
            if inside(outline, point.x, point.z) and all((point - o).length > gap for o in points):
                points.append(point)
                break
        else:
            # No room is left at this distance, so the pieces may sit closer.
            gap *= 0.9
    return points


def piece(whole, seed, others):
    """The part of the gem that is nearer to this seed than to any other."""
    mesh = whole.copy()
    # The nearest neighbours first, which leaves the later cuts with little to do.
    for other in sorted(others, key=lambda o: (o - seed).length):
        if not mesh.verts:
            break
        normal = (other - seed).normalized()
        cut = bmesh.ops.bisect_plane(
            mesh,
            geom=list(mesh.verts) + list(mesh.edges) + list(mesh.faces),
            plane_co=(seed + other) / 2,
            plane_no=normal,
            clear_outer=True,
        )
        edges = [e for e in cut["geom_cut"] if isinstance(e, bmesh.types.BMEdge) and e.is_boundary]
        if edges:
            bmesh.ops.triangle_fill(mesh, edges=edges, use_beauty=True)
    if mesh.faces:
        bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
        bmesh.ops.triangulate(mesh, faces=mesh.faces)
    return mesh


def build(element, outline):
    scene = make_scene("Solaris_Loader", ("Loader_",))
    whole = gem(outline)
    points = seeds(outline, random.Random(element))
    count = 0
    for index, seed in enumerate(points):
        part = piece(whole, seed, [p for p in points if p is not seed])
        if len(part.faces) >= 4:
            middle = sum((v.co for v in part.verts), Vector()) / len(part.verts)
            bmesh.ops.translate(part, verts=part.verts, vec=-middle)
            name = f"Loader_{element}_{index:02d}"
            mesh = bpy.data.meshes.new(name)
            part.to_mesh(mesh)
            obj = bpy.data.objects.new(name, mesh)
            obj.location = middle
            scene.collection.objects.link(obj)
            count += 1
        part.free()
    whole.free()
    print(f"[loader] {element}: {count} pieces")
    export(os.path.join(FOLDER, f"{element.lower()}.glb"), normals=False)


for name, shape in OUTLINES.items():
    build(name, shape)
