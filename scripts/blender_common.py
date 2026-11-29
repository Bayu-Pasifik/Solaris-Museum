"""Steps that the character and the weapon converter share. Runs inside Blender."""

import json
import math
import os
import re
import sys

import bmesh
import bpy
import numpy as np
from io_scene_gltf2.io.exp import meshopt
from mathutils import Quaternion, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools", "ueformat", "src"))

TEXTURE_SIZE = 1024

# Blender's meshopt defaults (8 bits for rotations, 12 for the rest) make bones move in
# visible steps and shift keyframe times, so the animation stutters.
QUAT_BITS = 16
EXP_BITS = 18

# A bone of an outfit counts as another bone than the one of the same name in the first
# outfit when it rests turned further than this, and as moved when it rests further away
# than this (metres).
MAX_REST_ANGLE = math.radians(60)
MAX_REST_OFFSET = 0.005

# A clip that moves a bone of a limb further than this (metres) stretches the mesh.
MAX_STRETCH = 0.5

# How far the pelvis may leave its place (metres): free up to the first value, then eased
# towards the second, which the camera of the hall can still show.
FREE_SIDE, MAX_SIDE = 0.35, 0.6
FREE_UP, MAX_UP = 0.3, 0.55
MIN_HEIGHT = 0.05

# A part is only joined to the body when this share of its bones is in the body already.
# A part below it has a skeleton of its own, and would stay on the floor.
SHARED_BONES = 0.5


def log(*parts):
    print("[convert]", *parts, flush=True)


def read_manifest():
    """Loads the JSON file named after "--" on the command line."""
    with open(sys.argv[sys.argv.index("--") + 1], encoding="utf-8") as handle:
        return json.load(handle)


def remove_root_motion(action):
    """Keeps the model in its place: attacks and jumps move the root bone metres away."""
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for curve in list(bag.fcurves):
                    if curve.data_path.lower() == 'pose.bones["root"].location':
                        bag.fcurves.remove(curve)


def use_smooth_animation():
    """Makes the exporter keep enough bits for animations that do not stutter."""
    meshopt.QUAT_FILTER_BITS = QUAT_BITS
    meshopt.EXP_FILTER_BITS = EXP_BITS


def import_model(path):
    """Imports one .uemodel and returns its skeleton and its meshes."""
    # The addon is only found once the path above is set.
    from io_scene_ueformat.importer.import_context import UEFormatImport
    from io_scene_ueformat.options import UEModelOptions

    before = set(bpy.context.scene.objects)
    UEFormatImport(UEModelOptions()).import_file(path)
    new = [o for o in bpy.context.scene.objects if o not in before]
    armature = next((o for o in new if o.type == "ARMATURE"), None)
    return armature, [o for o in new if o.type == "MESH"]


def rest_of(bones):
    """The parent and the local rest transform of every bone, by lower-case name."""
    return {
        bone.name.lower(): (
            bone.parent.name.lower() if bone.parent else None,
            Vector(bone.get("orig_loc") or (0, 0, 0)),
            Quaternion(bone.get("orig_quat") or (1, 0, 0, 0)),
        )
        for bone in bones
    }


def read_rest(paths):
    """Imports models only to read their skeletons, and removes them again."""
    kinds = ("objects", "meshes", "armatures", "materials", "images")
    before = {kind: set(getattr(bpy.data, kind)) for kind in kinds}
    rest = {}
    for path in paths:
        armature, _ = import_model(path)
        if armature:
            for name, bone in rest_of(armature.data.bones).items():
                rest.setdefault(name, bone)
    for kind in kinds:
        new = set(getattr(bpy.data, kind)) - before[kind]
        bpy.data.batch_remove(list(new))
    return rest


def foreign_bones(armature, reference):
    """Finds the bones that an animation made for another outfit would put in the wrong place.

    The outfits share their animation files, which are made for the first outfit. The body
    ("Bip001") is the same in all of them, but a name of a hair or cloth bone can stand for
    another bone. Returns the bones that must not move at all, and those that only must keep
    their own position.
    """
    own = rest_of(armature.data.bones)
    still, in_place = set(), set()
    # Parents come before their children, so a whole chain is found.
    for bone in armature.data.bones:
        name = bone.name.lower()
        if name.startswith("bip001") or name not in reference:
            continue
        parent, location, rotation = own[name]
        other_parent, other_location, other_rotation = reference[name]
        turned = rotation.rotation_difference(other_rotation).angle
        # The angle can come out as the long way round.
        turned = min(turned, 2 * math.pi - turned)
        if parent != other_parent or parent in still or turned > MAX_REST_ANGLE:
            still.add(name)
        elif (location - other_location).length > MAX_REST_OFFSET:
            in_place.add(name)
    return still, in_place


def remove_bone_motion(action, still, in_place):
    """Removes the curves of the bones that foreign_bones returned."""
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for curve in list(bag.fcurves):
                    match = re.match(r'pose\.bones\["(.+)"\]\.(\w+)$', curve.data_path)
                    if not match:
                        continue
                    name = match[1].lower()
                    if name in still or (name in in_place and match[2] == "location"):
                        bag.fcurves.remove(curve)


def fcurves(action):
    return [
        curve
        for layer in action.layers
        for strip in layer.strips
        for bag in strip.channelbags
        for curve in bag.fcurves
    ]


def location_curves(action):
    """The location curves of an action, as {bone name: {axis: curve}}."""
    found = {}
    for curve in fcurves(action):
        match = re.match(r'pose\.bones\["(.+)"\]\.location$', curve.data_path)
        if match:
            found.setdefault(match[1], {})[curve.array_index] = curve
    return found


def remove_stretch(armature, action):
    """Removes the movement of a limb that an animation pulls away from the body.

    The bones of a limb only turn. A clip that moves one of them far away stretches the
    mesh over metres, so that limb and the bones on it keep their own position.
    """
    curves = location_curves(action)
    stretched = set()
    # Parents come before their children, so the fingers of a stretched hand follow.
    for bone in armature.data.bones:
        name = bone.name.lower()
        if not name.startswith("bip001") or name.replace("_", "") in ("bip001", "bip001pelvis"):
            continue
        offset = max(
            (abs(k.co.y) for c in curves.get(bone.name, {}).values() for k in c.keyframe_points),
            default=0,
        )
        if offset > MAX_STRETCH or (bone.parent and bone.parent.name in stretched):
            stretched.add(bone.name)
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for name in stretched:
                    for curve in list(bag.fcurves):
                        if curve.data_path == f'pose.bones["{name}"].location':
                            bag.fcurves.remove(curve)
    return len(stretched)


def soft_limit(value, free, limit):
    """Keeps values up to free as they are, and eases larger ones towards limit."""
    size = abs(value)
    if size <= free:
        return value
    return math.copysign(free + (limit - free) * math.tanh((size - free) / (limit - free)), value)


def keep_on_stage(armature, action):
    """Keeps the body near its place and above the floor.

    Some attacks fly many metres through the air or sink below the floor, because the game
    moves its camera with them. The camera of the hall stays where it is. Returns how far
    the body was moved back at most.
    """
    names = {bone.name.lower().replace("_", ""): bone.name for bone in armature.data.bones}
    body = armature.pose.bones[names["bip001"]]
    pelvis = armature.pose.bones[names["bip001pelvis"]]
    curves = location_curves(action).get(body.name)
    if not curves:
        return 0.0
    # The bones of the body itself. Hair, cloth and weapons may hang through the floor.
    limbs = [
        armature.pose.bones[name]
        for key, name in names.items()
        if key.startswith("bip001") and key != "bip001" and "prop" not in key
    ]

    armature.animation_data.action = action
    armature.animation_data.action_slot = action.slots[0]
    for bone in armature.pose.bones:
        bone.matrix_basis.identity()

    home = pelvis.bone.head_local
    start, end = action.frame_range
    keys, furthest = [], 0.0
    # Only the bones are needed here, and posing the meshes on every frame is slow.
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH" and not o.hide_viewport]
    for mesh in meshes:
        mesh.hide_viewport = True
    for frame in range(math.floor(start), math.ceil(end) + 1):
        bpy.context.scene.frame_set(frame)
        head = pelvis.head.copy()
        side = Vector((head.x - home.x, head.y - home.y))
        distance = side.length
        if distance > FREE_SIDE:
            side *= soft_limit(distance, FREE_SIDE, MAX_SIDE) / distance
        height = head.z - home.z
        if height > 0:
            height = soft_limit(height, FREE_UP, MAX_UP)
        height = max(home.z + height, MIN_HEIGHT)
        delta = Vector((home.x + side.x, home.y + side.y, height)) - head
        # A body that stands deep or hangs head down needs more than its pelvis above the
        # floor, so it is lifted until its lowest bone is on it.
        delta.z += max(-(min(limb.head.z for limb in limbs) + delta.z), 0)
        furthest = max(furthest, delta.length)
        # From the space of the skeleton into the space of the location of the bone.
        parent = body.parent
        basis = parent.matrix @ parent.bone.matrix_local.inverted() @ body.bone.matrix_local
        keys.append((frame, body.location + basis.to_3x3().inverted() @ delta))

    for mesh in meshes:
        mesh.hide_viewport = False
    armature.animation_data.action = None
    if furthest < 0.001:
        return 0.0
    for axis, curve in curves.items():
        curve.keyframe_points.clear()
        curve.keyframe_points.add(len(keys))
        for point, (frame, location) in zip(curve.keyframe_points, keys):
            point.co = frame, location[axis]
            point.interpolation = "LINEAR"
        curve.update()
    return furthest


def add_missing_bones(body, part):
    """Copies the bones that only the part has into the skeleton of the body."""
    known = {bone.name.lower() for bone in body.data.bones}
    # Parents come before their children in this list.
    missing = [
        (
            bone.name,
            bone.parent.name if bone.parent else None,
            bone.head_local.copy(),
            bone.matrix_local.copy(),
            bone.length,
            # The animation importer reads its correction values from these.
            {key: bone[key] for key in bone.keys()},
        )
        for bone in part.data.bones
        if bone.name.lower() not in known
    ]
    if not missing:
        return 0
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.mode_set(mode="EDIT")
    bones = body.data.edit_bones
    lower = {bone.name.lower(): bone for bone in bones}
    for name, parent, head, matrix, length, _ in missing:
        bone = bones.new(name)
        bone.head = head
        bone.tail = (head[0], head[1], head[2] + length)
        bone.matrix = matrix
        bone.length = length
        bone.parent = lower.get(parent.lower()) if parent else None
        lower[name.lower()] = bone
    bpy.ops.object.mode_set(mode="OBJECT")
    for name, *_, properties in missing:
        for key, value in properties.items():
            body.data.bones[name][key] = value
    return len(missing)


def attach(body, path):
    """Moves the meshes of a part onto the skeleton of the body."""
    armature, meshes = import_model(path)
    name = os.path.basename(path)
    if not armature:
        log("part without a skeleton, left out:", name)
        for mesh in meshes:
            bpy.data.objects.remove(mesh)
        return []
    known = {bone.name.lower() for bone in body.data.bones}
    shared = sum(bone.name.lower() in known for bone in armature.data.bones)
    share = shared / max(len(armature.data.bones), 1)
    if share < SHARED_BONES:
        log(f"part with a skeleton of its own ({share:.0%} shared), left out:", name)
        for mesh in meshes:
            bpy.data.objects.remove(mesh)
        bpy.data.objects.remove(armature)
        return []
    added = add_missing_bones(body, armature)
    for mesh in meshes:
        # Bone names can differ in case between the two files.
        names = {bone.name.lower(): bone.name for bone in body.data.bones}
        for group in mesh.vertex_groups:
            group.name = names.get(group.name.lower(), group.name)
        world = mesh.matrix_world.copy()
        mesh.parent = body
        mesh.matrix_world = world
        for modifier in mesh.modifiers:
            if modifier.type == "ARMATURE":
                modifier.object = body
    bpy.data.objects.remove(armature)
    log("part", name, "joined,", added, "bones added")
    return meshes


def web_texture(source_path, folder):
    """Downscales a texture and drops alpha, which these textures use as a data mask."""
    source = bpy.data.images.load(source_path, check_existing=True)
    name = os.path.splitext(os.path.basename(source_path))[0] + "_web"
    if name in bpy.data.images:
        return bpy.data.images[name]
    copy = source.copy()
    copy.alpha_mode = "CHANNEL_PACKED"
    copy.scale(TEXTURE_SIZE, TEXTURE_SIZE)
    pixels = np.empty(TEXTURE_SIZE * TEXTURE_SIZE * 4, dtype=np.float32)
    copy.pixels.foreach_get(pixels)
    pixels[3::4] = 1.0
    image = bpy.data.images.new(name, TEXTURE_SIZE, TEXTURE_SIZE, alpha=False)
    image.pixels.foreach_set(pixels)
    image.filepath_raw = os.path.join(folder, name + ".png")
    image.file_format = "PNG"
    image.save()
    bpy.data.images.remove(copy)
    return image


def apply_materials(mesh, materials, texture_folder):
    """One unlit image texture per material. Overlays without a texture are removed."""
    # Slot names and file names can differ in case ("Bailian" and "BaiLian").
    textures = {item["name"].lower(): item["texture"] for item in materials}
    os.makedirs(texture_folder, exist_ok=True)
    for index in reversed(range(len(mesh.data.materials))):
        material = mesh.data.materials[index]
        # A second part that uses the same material gets it as "name.001".
        path = textures.get(re.sub(r"\.\d{3}$", "", material.name).lower())
        if not path:
            log("removing untextured material", material.name)
            data = bmesh.new()
            data.from_mesh(mesh.data)
            faces = [f for f in data.faces if f.material_index == index]
            bmesh.ops.delete(data, geom=faces, context="FACES")
            data.to_mesh(mesh.data)
            data.free()
            mesh.data.materials.pop(index=index)
            continue
        material.use_nodes = True
        tree = material.node_tree
        tree.nodes.clear()
        node = tree.nodes.new("ShaderNodeTexImage")
        node.image = web_texture(path, texture_folder)
        output = tree.nodes.new("ShaderNodeOutputMaterial")
        tree.links.new(node.outputs["Color"], output.inputs["Surface"])


def export_glb(path, **options):
    """Writes the scene as a Meshopt-compressed GLB with WebP textures."""
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_active_scene=True,
        export_image_format="WEBP",
        export_image_quality=85,
        export_vertex_color="NONE",
        export_apply=False,
        export_meshopt_compression_enable=True,
        export_meshopt_extension="EXT_meshopt_compression",
        **options,
    )
