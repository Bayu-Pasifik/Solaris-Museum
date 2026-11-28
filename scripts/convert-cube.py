"""Turns one downloaded cube into a web-ready GLB.

Run by scripts/add-cubes.mjs:
    blender --background --factory-startup --python convert-cube.py -- manifest.json
"""

import os
import sys

import bpy

# Blender does not put the folder of the script on the import path.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import blender_common  # noqa: E402

# Importing blender_common also puts the UEFormat addon on the path.
from blender_common import (  # noqa: E402
    apply_materials,
    export_glb,
    location_curves,
    log,
    read_manifest,
    use_smooth_animation,
    web_texture,
)

import io_scene_ueformat  # noqa: E402
from io_scene_ueformat.importer.import_context import UEFormatImport  # noqa: E402
from io_scene_ueformat.options import UEAnimOptions, UEModelOptions  # noqa: E402

# A cube is small on the screen, and there are thirty of them. The face picture holds all
# its expressions side by side, so it keeps more pixels.
SKIN_SIZE = 512
FACE_SIZE = 1024
# The face picture is a grid of this many expressions in each direction.
FACES = 3

# The game throws a cube metres up and along the track. On the island the web page moves it
# over the ground, so a jump only keeps its height, scaled to this many metres.
JUMP_HEIGHT = {"Jump01": 0.8}


def in_place(action, height):
    """Takes the travel out of the root bone, and scales how high it goes."""
    for bone, curves in location_curves(action).items():
        if bone.lower() != "root":
            continue
        top = max((k.co.y for k in curves[2].keyframe_points), default=0) if 2 in curves else 0
        for axis, curve in curves.items():
            scale = height / top if axis == 2 and height and top > 0.01 else 0
            for key in curve.keyframe_points:
                key.co.y *= scale
                key.handle_left.y *= scale
                key.handle_right.y *= scale
            curve.update()


def show_first_face(mesh, materials, folder):
    """Maps the face onto the first expression of its picture (top left).

    The web page shows another expression by moving the texture by a third.
    """
    face = next((item for item in materials if item["name"].lower().endswith("face")), None)
    if not face or not face["texture"]:
        raise RuntimeError("the cube has no face material")
    blender_common.TEXTURE_SIZE = FACE_SIZE
    web_texture(face["texture"], folder)
    blender_common.TEXTURE_SIZE = SKIN_SIZE

    slot = next(
        index
        for index, material in enumerate(mesh.data.materials)
        if material.name.lower() == face["name"].lower()
    )
    layer = mesh.data.uv_layers[0].data
    for polygon in mesh.data.polygons:
        if polygon.material_index != slot:
            continue
        for index in polygon.loop_indices:
            u, v = layer[index].uv
            layer[index].uv = (u / FACES, (v + FACES - 1) / FACES)


def main():
    manifest = read_manifest()

    bpy.ops.wm.read_factory_settings(use_empty=True)
    io_scene_ueformat.register()
    scene = bpy.context.scene
    scene.render.fps = 30

    UEFormatImport(UEModelOptions()).import_file(manifest["model"])
    armature = next(o for o in scene.objects if o.type == "ARMATURE")
    mesh = max((o for o in scene.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))
    for other in [o for o in scene.objects if o.type == "MESH" and o != mesh]:
        bpy.data.objects.remove(other)
    log("mesh", mesh.name, len(mesh.data.vertices), "vertices,", len(armature.data.bones), "bones")

    os.makedirs(manifest["textures"], exist_ok=True)
    show_first_face(mesh, manifest["materials"], manifest["textures"])
    apply_materials(mesh, manifest["materials"], manifest["textures"])
    mesh.data.shade_smooth()
    log("materials", len(mesh.data.materials))

    names = []
    for item in manifest["animations"]:
        bpy.context.view_layer.objects.active = armature
        armature.select_set(True)
        action = UEFormatImport(UEAnimOptions(override_skeleton=armature)).import_file(item["file"])
        action.name = item["name"]
        action.use_fake_user = True
        in_place(action, JUMP_HEIGHT.get(item["name"]))
        names.append((item["name"], action))

    owner = armature.animation_data
    owner.action = None
    for track in list(owner.nla_tracks):
        owner.nla_tracks.remove(track)
    for name, action in names:
        track = owner.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 0, action)
        strip.name = name
        if action.slots:
            strip.action_slot = action.slots[0]

    scene.frame_set(0)
    use_smooth_animation()
    export_glb(
        manifest["output"],
        export_animation_mode="NLA_TRACKS",
        export_optimize_animation_size=True,
    )
    size = os.path.getsize(manifest["output"]) / 1e6
    log("exported", os.path.basename(manifest["output"]), f"{size:.2f} MB,", len(names), "clips")


main()
