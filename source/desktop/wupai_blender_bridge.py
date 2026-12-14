bl_info = {
    "name": "Wupai Local Bridge",
    "author": "CHAMBER",
    "version": (2, 0, 0),
    "blender": (4, 0, 0),
    "location": "Preferences > Add-ons",
    "description": "Import the model sent by the local Wupai desktop app into the open scene",
    "category": "Import-Export",
}

import atexit
import json
import os
import re
import struct
import uuid
from pathlib import Path

import bpy
from mathutils import Matrix


INBOX = Path(os.environ.get("WUPAI_BLENDER_INBOX") or Path.home() / ".wupai-blender-inbox-v1")
SESSION = None
SCENE_TITLE = None
MAX_BYTES = 256 * 1024 * 1024
READY = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.ready$")


def _local_gltf(model):
    # Blender's importer can resolve URIs relative to a file. The bridge is
    # deliberately restricted to self-contained models, including GLB images.
    with model.open("rb") as data:
        if model.suffix == ".glb":
            magic, version, total, length, chunk = struct.unpack("<4sIIII", data.read(20))
            if magic != b"glTF" or version != 2 or total != model.stat().st_size or chunk != 0x4E4F534A or length > total - 20:
                raise ValueError("无效的 GLB 文件。")
            document = json.loads(data.read(length))
        else:
            document = json.load(data)
    nodes = [document]
    while nodes:
        node = nodes.pop()
        if isinstance(node, list):
            nodes.extend(node)
        elif isinstance(node, dict):
            if "uri" in node and not str(node["uri"]).startswith("data:"):
                raise ValueError("请使用内嵌纹理的 GLB 或 GLTF。")
            nodes.extend(node.values())


def _import(job):
    models = [job / name for name in ("model.gltf", "model.glb", "model.stl", "model.stl.glb") if (job / name).exists()]
    if len(models) != 1:
        raise ValueError("模型文件缺失。")
    model = models[0]
    if not model.is_file() or model.resolve() != model or not 0 < model.stat().st_size <= MAX_BYTES:
        raise ValueError("模型文件无效或过大。")
    if model.suffix != ".stl":
        _local_gltf(model)
    before = {obj.as_pointer() for obj in bpy.data.objects}
    try:
        if model.suffix == ".stl":
            result = bpy.ops.wm.stl_import(filepath=str(model), use_scene_unit=False, forward_axis="Y", up_axis="Z")
        else:
            result = bpy.ops.import_scene.gltf(filepath=str(model), import_pack_images=True)
        imported = [obj for obj in bpy.context.scene.objects if obj.as_pointer() not in before and obj.type == "MESH" and len(obj.data.vertices)]
        if "FINISHED" not in result or not imported:
            raise ValueError("Blender 没有向当前场景导入网格。")
        if model.name == "model.stl.glb":
            # STL is unitless. Match Blender's native STL import even when the
            # active scene uses centimeters or millimeters per Blender unit.
            units = bpy.context.scene.unit_settings.scale_length
            if units != 1:
                for obj in imported:
                    obj.data.transform(Matrix.Scale(units, 4))
                    obj.location *= units
        if model.suffix == ".stl":
            label = job / "label.txt"
            if label.is_file() and label.resolve() == label and label.stat().st_size <= 512:
                name = label.read_text(encoding="utf8").strip()[:100]
                if name:
                    imported[0].name = name
        return {"imported": len(imported)}
    except Exception:
        for obj in list(bpy.data.objects):
            if obj.as_pointer() not in before:
                bpy.data.objects.remove(obj, do_unlink=True)
        raise


def poll():
    global SCENE_TITLE
    if SESSION is None:
        return None
    try:
        title = (Path(bpy.data.filepath).name or "未保存文件") + " · " + bpy.context.scene.name
        if SCENE_TITLE != title:
            (SESSION / "scene.tmp").write_text(title[:240], encoding="utf8")
            (SESSION / "scene.tmp").replace(SESSION / "scene.txt")
            SCENE_TITLE = title
        (SESSION / "heartbeat").touch()
        for ready in SESSION.iterdir():
            if not READY.fullmatch(ready.name) or not ready.is_dir() or ready.resolve() != ready:
                continue
            job = ready.with_suffix(".working")
            try:
                ready.rename(job)
            except FileNotFoundError:
                continue
            try:
                result = _import(job)
            except Exception as error:
                result = {"error": str(error)[:400] or "Blender 导入失败。"}
            # Release the large payload even when the desktop app exited while importing.
            for name in ("model.glb", "model.gltf", "model.stl", "model.stl.glb", "label.txt"):
                (job / name).unlink(missing_ok=True)
            temporary = job / "result.tmp"
            with temporary.open("x", encoding="utf8") as output:
                json.dump(result, output, ensure_ascii=False)
            temporary.replace(job / "result.json")
            break
    except OSError as error:
        print("[Wupai Local Bridge]", error)
    return 0.5


def _disconnect():
    global SESSION, SCENE_TITLE
    SCENE_TITLE = None
    if SESSION:
        (SESSION / "heartbeat").unlink(missing_ok=True)
        (SESSION / "scene.txt").unlink(missing_ok=True)
        try:
            SESSION.rmdir()
        except OSError:
            pass
        SESSION = None


def register():
    global SESSION
    if SESSION is not None:
        return
    INBOX.mkdir(mode=0o700, exist_ok=True)
    if INBOX.is_symlink() or INBOX.resolve() != INBOX:
        raise ValueError("无效的物派本地收件箱。")
    SESSION = INBOX / str(uuid.uuid4())
    SESSION.mkdir(mode=0o700)
    (SESSION / "heartbeat").write_text(str(os.getpid()), encoding="ascii")
    bpy.app.timers.register(poll, first_interval=0.2, persistent=True)
    atexit.register(_disconnect)


def unregister():
    if bpy.app.timers.is_registered(poll):
        bpy.app.timers.unregister(poll)
    atexit.unregister(_disconnect)
    _disconnect()


if __name__ == "__main__":
    # Opening a session from Wupai does not install an add-on or save preferences.
    if not any(name.rsplit(".", 1)[-1] == "wupai_blender_bridge" for name in bpy.context.preferences.addons.keys()):
        register()
