# Compatible with both Maya 2020's Python 2 and later Python 3 releases.
from __future__ import print_function
import os
import sys
import maya.standalone

job = os.path.dirname(os.path.abspath(__file__))
maya.standalone.initialize(name='python')
try:
    import maya.cmds as cmds
    source = os.path.join(job, 'model.' + sys.argv[1])
    cmds.file(source, open=True, force=True, prompt=False, executeScriptNodes=False, loadReferenceDepth='none', ignoreVersion=True)
    shapes = cmds.ls(type='mesh', long=True, visible=True, noIntermediate=True) or []
    if not shapes:
        raise ValueError('No visible polygon output')
    if sum(cmds.polyEvaluate(shape, vertex=True) for shape in shapes) > 2000000:
        raise ValueError('Evaluated mesh exceeds the preview budget')
    cmds.delete(shapes, constructionHistory=True)
    live = [shape for shape in shapes if cmds.objExists(shape) and cmds.polyEvaluate(shape, vertex=True)]
    if not live:
        raise ValueError('No evaluated polygon output')
    # A full save of the data-only scene preserves per-face shadingEngine connections.
    # Some Maya versions drop these links when exporting a mesh selection.
    cmds.file(rename=os.path.join(job, 'preview.ma'))
    cmds.file(type='mayaAscii', save=True, force=True)
finally:
    maya.standalone.uninitialize()
