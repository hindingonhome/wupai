# SPDX-License-Identifier: GPL-3.0-or-later
"""Standalone Blender worker: read the shipped MAX importer and export visible mesh data."""
from pathlib import Path, PureWindowsPath
import sys

import bpy
from mathutils import Matrix

job = Path(__file__).resolve().parent
sys.path.insert(0, str(job))
from io_scene_max import import_max


def local_image_loader(directory):
    extensions = {'.png', '.jpg', '.jpeg', '.bmp', '.tga', '.tiff', '.tif', '.webp', '.exr', '.hdr'}
    def read_image(name, _dirname, **_options):
        if not directory:
            return None
        pathname = PureWindowsPath(name)
        if pathname.suffix.lower() not in extensions:
            return None
        candidates = [directory / pathname.name]
        if not pathname.drive and not pathname.root:
            candidates.insert(0, directory.joinpath(*pathname.parts))
        for candidate in candidates:
            resolved = candidate.resolve()
            if resolved.is_relative_to(directory) and resolved.is_file():
                return bpy.data.images.load(str(resolved), check_existing=True)
        return None
    return read_image


def keep_base_color(material):
    tree = material.node_tree
    if not tree:
        return
    for shader in tree.nodes:
        if shader.type == 'BSDF_PRINCIPLED':
            for socket in shader.inputs:
                if socket.name not in {'Base Color', 'Alpha'}:
                    for link in list(socket.links):
                        tree.links.remove(link)


def convert(directory):
    if bpy.app.version < (4, 2, 0):
        raise ValueError('读取 MAX 工程需要 Blender 4.2 或更新版本。')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    # Resolve references only against the verified original's directory.
    import_max.load_image = local_image_loader(directory)
    import_max.read(bpy.context, str(job / 'source.max'), Matrix.Identity(4),
                    {'MATERIAL', 'UV', 'PRIMITIVE', 'EMPTY'}, False, True)
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH' and obj.data.polygons and obj.visible_get()]
    if not meshes:
        raise ValueError('此 MAX 工程没有可提取的可见网格。外部代理、程序化修改器或插件对象可能需要在原软件中烘焙。')
    for material in bpy.data.materials:
        keep_base_color(material)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in meshes:
        obj.select_set(True)
    bpy.context.scene['wupaiSourceUp'] = 'Z'
    bpy.context.scene['unitNote'] = 'MAX 原文件单位未确认'
    bpy.ops.export_scene.gltf(filepath=str(job / 'preview.glb'), export_format='GLB', use_selection=True,
                              export_animations=False, export_skins=False, export_morph=False,
                              export_cameras=False, export_lights=False, export_extras=True)


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:]
    try:
        convert(Path(args[1]).resolve() if len(args) > 1 and args[1] else None)
    except Exception as error:
        text = str(error) if isinstance(error, ValueError) else 'Blender 的 MAX 读取器无法解析该工程中的可见网格。'
        (job / 'reason.txt').write_text(text, encoding='utf-8')
        raise
