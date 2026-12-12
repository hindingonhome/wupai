"""Read one Blender document in a disposable background process and emit a static GLB."""
import json
import math
import shutil
import struct
from pathlib import Path
import sys

import bpy
from mathutils import Matrix


def local_images(directory):
    """Resolve relative color images against the selected original, never the temporary copy."""
    extensions = {'.png', '.jpg', '.jpeg', '.tga', '.tif', '.tiff', '.bmp', '.webp', '.exr', '.hdr'}
    available = set()
    for image in bpy.data.images:
        if image.packed_file or image.source == 'GENERATED':
            available.add(image.as_pointer())
            continue
        raw = image.filepath
        if not directory or image.source != 'FILE' or not raw or raw.startswith('\\\\'):
            continue
        try:
            candidate = directory / raw[2:] if raw.startswith('//') else directory / raw
            candidate = candidate.resolve()
            if candidate.is_relative_to(directory) and candidate.suffix.lower() in extensions and candidate.is_file():
                image.filepath = str(candidate)
                available.add(image.as_pointer())
        except (OSError, ValueError):
            pass
    return available


def base_material(source, available):
    if not source:
        return None
    result = source.copy()
    if not source.node_tree:
        return result
    tree = result.node_tree
    output = next((n for n in tree.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output), None)
    surface = output.inputs.get('Surface') if output else None
    shader = surface.links[0].from_node if surface and surface.is_linked else None
    color = shader.inputs.get('Base Color') if shader else None
    if color is None and shader:
        color = shader.inputs.get('Color')
    # A fresh Principled shader lets the usual glTF exporter retain UV mapping and
    # vertex-color connections without including unrelated shader textures.
    plain = tree.nodes.new('ShaderNodeBsdfPrincipled')
    plain.inputs['Base Color'].default_value = color.default_value if color and color.type == 'RGBA' else source.diffuse_color
    if color and color.is_linked:
        tree.links.new(color.links[0].from_socket, plain.inputs['Base Color'])
    alpha = shader.inputs.get('Alpha') if shader else None
    if alpha is not None:
        plain.inputs['Alpha'].default_value = alpha.default_value
        if alpha.is_linked:
            tree.links.new(alpha.links[0].from_socket, plain.inputs['Alpha'])
    if not output:
        output = tree.nodes.new('ShaderNodeOutputMaterial')
    tree.links.new(plain.outputs['BSDF'], output.inputs['Surface'])
    for node in tree.nodes:
        if node.type == 'TEX_IMAGE' and node.image and node.image.as_pointer() not in available:
            for socket in node.outputs:
                for link in list(socket.links):
                    tree.links.remove(link)
            node.image = None
    return result


def measurement_metadata(glb, known_units):
    # Keep export_extras disabled for all authored data. Only these two facts
    # from Blender's coordinate system belong in the disposable preview.
    annotated = glb.with_suffix('.tmp')
    with glb.open('rb') as original:
        header = original.read(20)
        _, _, total, json_size, _ = struct.unpack('<4sIII4s', header)
        scene_data = json.loads(original.read(json_size).decode('utf8'))
        extras = {'wupaiSourceUp': 'Z'}
        if not known_units:
            extras['unitNote'] = 'Blender source has no declared units'
        scene_data['scenes'][scene_data.get('scene', 0)]['extras'] = extras
        metadata = json.dumps(scene_data, separators=(',', ':')).encode('utf8')
        metadata += b' ' * (-len(metadata) % 4)
        with annotated.open('wb') as output:
            output.write(struct.pack('<4sIII4s', b'glTF', 2, total - json_size + len(metadata), len(metadata), b'JSON'))
            output.write(metadata)
            shutil.copyfileobj(original, output)
    annotated.replace(glb)


def convert(job, directory):
    bpy.ops.wm.open_mainfile(filepath=str(job / 'source.blend'), load_ui=False, use_scripts=False)
    layer = bpy.context.view_layer
    scene = bpy.context.scene
    units = scene.unit_settings.scale_length if scene.unit_settings.system != 'NONE' else 1
    units = units if units > 0 and math.isfinite(units) else 1
    transform = Matrix.Scale(units, 4)
    available = local_images(directory)
    graph = bpy.context.evaluated_depsgraph_get()
    visible = []
    for instance in graph.object_instances:
        obj = instance.object
        if not instance.show_self or obj.type not in {'MESH', 'CURVE', 'FONT', 'SURFACE', 'META'}:
            continue
        if not instance.is_instance and not obj.original.visible_get(view_layer=layer):
            continue
        visible.append((obj, instance.matrix_world.copy()))
    static = bpy.data.scenes.new('Static model')
    meshes, materials = {}, {}
    for obj, matrix in visible:
        key = obj.as_pointer()
        if key not in meshes:
            mesh = bpy.data.meshes.new_from_object(obj, preserve_all_data_layers=True, depsgraph=graph)
            meshes[key] = mesh
            if mesh is not None:
                # Material assignment may be stored on the source object instead of its mesh.
                for index, slot in enumerate(obj.material_slots):
                    if not slot.material:
                        continue
                    pointer = slot.material.as_pointer()
                    if pointer not in materials:
                        materials[pointer] = base_material(slot.material, available)
                    if index < len(mesh.materials):
                        mesh.materials[index] = materials[pointer]
        mesh = meshes[key]
        if mesh is not None and mesh.polygons:
            part = bpy.data.objects.new(obj.name, mesh)
            static.collection.objects.link(part)
            part.matrix_world = transform @ matrix
    if not static.objects:
        raise ValueError('当前场景和视图层中没有可见网格。')
    bpy.context.window.scene = static
    bpy.ops.export_scene.gltf(filepath=str(job / 'preview.glb'), export_format='GLB', use_active_scene=True,
                              export_animations=False, export_skins=False, export_morph=False,
                              export_cameras=False, export_lights=False, export_extras=False)
    measurement_metadata(job / 'preview.glb', scene.unit_settings.system != 'NONE')


arguments = sys.argv[sys.argv.index('--') + 1:]
job = Path(arguments[0])
try:
    convert(job, Path(arguments[1]).resolve() if len(arguments) > 1 and arguments[1] else None)
except Exception as error:
    text = str(error) if isinstance(error, ValueError) else '本机 Blender 无法将该工程转换为可预览的静态网格。'
    (job / 'reason.txt').write_text(text, encoding='utf-8')
    raise
