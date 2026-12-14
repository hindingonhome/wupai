import bpy, sys
from pathlib import Path
root = Path(sys.argv[-1])
bpy.ops.wm.read_factory_settings(use_empty=True)
for i, packed in enumerate((True, False)):
    bpy.ops.mesh.primitive_cube_add(location=(i * 3, 0, 0))
    obj = bpy.context.object
    obj.name = 'Packed' if packed else 'Adjacent'
    mat = bpy.data.materials.new(obj.name)
    mat.use_nodes = True
    image = bpy.data.images.new(obj.name, width=2, height=2, alpha=True)
    image.pixels = ([1,0,0,1] if packed else [0,1,0,1]) * 4
    image.filepath_raw = str(root / (obj.name + '.png'))
    image.file_format = 'PNG'
    image.save()
    # Reopen as a file-based datablock so the unpacked test truly uses its sibling file.
    bpy.data.images.remove(image)
    image = bpy.data.images.load(str(root / (obj.name + '.png')))
    if packed:
        image.pack()
    else:
        image.filepath = '//Adjacent.png'
    tex = mat.node_tree.nodes.new('ShaderNodeTexImage')
    tex.image = image
    mat.node_tree.links.new(tex.outputs['Color'], mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
    obj.data.materials.append(mat)
bpy.ops.mesh.primitive_cube_add()
bpy.context.object.name = 'Hidden'
bpy.context.object.hide_viewport = True
bpy.ops.object.camera_add()
bpy.ops.object.light_add(type='POINT')
# An auto-registered text is part of the document data. The background reader
# must leave the visible fixture untouched when the file is opened.
text = bpy.data.texts.new('auto_registered_fixture.py')
text.write("import bpy\nbpy.data.objects['Packed'].hide_viewport = True\n")
text.use_module = True
bpy.ops.wm.save_as_mainfile(filepath=str(root / 'fixture.blend'))
bpy.ops.wm.save_as_mainfile(filepath=str(root / 'compressed.blend'), compress=True, copy=True)
