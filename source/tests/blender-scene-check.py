"""Background Blender end of tests/blender-e2e.cjs. All settings live in a temp profile."""
import json
import os
import sys
import time
from pathlib import Path

import bpy

workspace, package = map(Path, sys.argv[sys.argv.index("--") + 1:])
bpy.ops.preferences.addon_install(filepath=str(package))
bpy.ops.preferences.addon_enable(module="wupai_blender_bridge")
bridge = sys.modules["wupai_blender_bridge"]
assert bridge.INBOX.parent == workspace
bpy.context.scene.unit_settings.scale_length = 0.01
existing = {obj: obj.matrix_world.copy() for obj in bpy.context.scene.objects}
deadline = time.monotonic() + 180
log = workspace / "scene.jsonl"
while time.monotonic() < deadline and not (workspace / "stop").exists():
    before = set(bpy.context.scene.objects)
    bridge.poll()  # background Blender has no GUI event loop
    assert all(obj in bpy.context.scene.objects.values() and obj.matrix_world == matrix for obj, matrix in existing.items())
    for obj in set(bpy.context.scene.objects) - before:
        if obj.type != "MESH":
            continue
        material = obj.active_material
        sample = {
            "name": obj.name,
            "parent": obj.parent.name if obj.parent else None,
            "origin": list(obj.matrix_world.translation),
            "vertices": sorted([list(obj.matrix_world @ vertex.co) for vertex in obj.data.vertices]),
            "surfaces": [],
        }
        if material and material.use_nodes:
            shader = next(node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
            sample["color"] = list(shader.inputs["Base Color"].default_value)
            sample["roughness"] = shader.inputs["Roughness"].default_value
            sample["metalness"] = shader.inputs["Metallic"].default_value
            for node in material.node_tree.nodes:
                if node.type != "TEX_IMAGE":
                    continue
                image = node.image
                colors = []
                width, height = image.size
                for u in (0.12,0.3,0.58,0.73,0.84):
                    for v in (0.12,0.3,0.58,0.73,0.84):
                        offset = 4*(int(v*height)*width+int(u*width))
                        colors.append(list(image.pixels[offset:offset+4]))
                sample["surfaces"].append({"colors":colors,"space":image.colorspace_settings.name,"packed":bool(image.packed_file)})
        with log.open("a", encoding="utf8") as output:
            output.write(json.dumps(sample) + "\n")
    time.sleep(0.08)
bpy.ops.preferences.addon_disable(module="wupai_blender_bridge")
