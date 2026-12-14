"""Read a temporary copy in a dedicated ZBrush 2026 SDK process."""
from pathlib import Path
import os
import struct
import sys
import zipfile

LIMIT = 100 * 1024 ** 2
JOB = Path(__file__).resolve().parent


def vertex_paint(path):
    """GoZ carries exact BGR vertex colors even when OBJ's optional MRGB output is off."""
    with path.open("rb") as stream:
        if not stream.read(32).startswith(b"GoZb"):
            return None
        while len(header := stream.read(16)) == 16:
            tag, length, count = struct.unpack("<IIQ", header)
            if length < 16 or length > path.stat().st_size - stream.tell() + 16:
                break
            if tag == 35001 and count * 4 <= length - 16:
                if count * 4 > LIMIT:
                    raise ValueError("模型顶点色超过 100 MiB 预览上限。")
                colors = stream.read(count * 4)
                white = bytes([255]) * count
                return None if all(colors[i::4] == white for i in range(3)) else colors
            stream.seek(length - 16, 1)
    return None


def materials(folder, index, target):
    """Keep diffuse color and only pack maps written inside this conversion job."""
    names, images = {}, []
    filename = folder / "part.mtl"
    if not filename.is_file():
        return names, images
    for line in filename.read_text("utf-8", errors="replace").splitlines():
        fields = line.strip().split(maxsplit=1)
        if len(fields) != 2:
            continue
        key, value = fields
        if key == "newmtl":
            name = f"part{index}_mat{len(names)}"
            names[value] = name
            target.write("newmtl " + name + "\n")
        elif key == "Kd" and len(value.split()) == 3:
            target.write("Kd " + value + "\n")
        elif key == "map_Kd":
            image = folder / Path(value.strip('"').replace("\\", "/")).name
            if image.is_file() and image.suffix.lower() in {".jpg", ".jpeg", ".bmp", ".png", ".webp"}:
                entry = f"maps/part{index}_{len(images)}{image.suffix.lower()}"
                images.append((image, entry))
                target.write("map_Kd " + entry + "\n")
    return names, images


def append_mesh(folder, index, offset, output, names):
    source = folder / "part.obj"
    if source.stat().st_size > LIMIT:
        raise ValueError("可见模型超过 100 MiB 预览上限。")
    paint = vertex_paint(folder / "part.GoZ")
    counts = [0, 0, 0]
    face_count = 0
    output.write(f"o SubTool_{index + 1}\n")
    with source.open(encoding="utf-8", errors="replace") as stream:
        for line_no, line in enumerate(stream):
            stripped = line.strip()
            if not stripped or stripped.startswith("#"):
                continue
            fields = stripped.split(maxsplit=1)
            if len(fields) != 2:
                continue
            key, value = fields
            if key in {"v", "vt", "vn"}:
                slot = {"v": 0, "vt": 1, "vn": 2}[key]
                at = counts[slot] * 4
                if key == "v" and paint and at + 4 <= len(paint):
                    b, g, r = paint[at:at + 3]
                    value = " ".join(value.split()[:3]) + f" {r/255:.5f} {g/255:.5f} {b/255:.5f}"
                output.write(key + " " + value + "\n")
                counts[slot] += 1
            elif key == "f":
                vertices = []
                for corner in value.split():
                    indexes = corner.split("/")
                    if len(indexes) > 3 or not indexes[0]:
                        raise ValueError("ZBrush 输出的面索引无效。")
                    for slot, raw in enumerate(indexes):
                        if not raw:
                            continue
                        vertex = int(raw)
                        if vertex < 0:
                            vertex += counts[slot] + 1
                        if not 1 <= vertex <= counts[slot]:
                            raise ValueError("ZBrush 输出的面索引越界。")
                        indexes[slot] = str(vertex + offset[slot])
                    vertices.append("/".join(indexes))
                output.write("f " + " ".join(vertices) + "\n")
                face_count += 1
            elif key == "usemtl" and value in names:
                output.write("usemtl " + names[value] + "\n")
            elif key == "s":
                output.write("s " + value + "\n")
            if line_no % 4096 == 0 and output.tell() > LIMIT:
                raise ValueError("可见模型超过 100 MiB 预览上限。")
    for slot in range(3):
        offset[slot] += counts[slot]
    return face_count


def convert():
    import zbrush.commands as zb
    project = JOB / "input.zpr"
    source = project if project.exists() else JOB / "input.ztl"
    if project.exists():
        # Some startup presets mark even the new batch instance's default project
        # as edited. Saving that state privately avoids the modal save/discard prompt.
        startup = JOB / "startup.zpr"
        zb.set_next_filename(str(startup))
        zb.press("File:Save As")
        if not startup.is_file():
            raise ValueError("ZBrush 未能准备独立的读取会话。")
    zb.set_next_filename(str(source))
    zb.press("File:Open" if project.exists() else "Tool:Load Tool")
    if Path(zb.get_last_used_filename()).resolve() != source.resolve():
        raise ValueError("ZBrush 没有成功打开所选原文件。")
    total = zb.get_subtool_count()
    if not 0 < total <= 2048:
        raise ValueError("文件中没有可读取的子工具，或子工具过多。")
    entries = []
    mesh, mtl = JOB / "scene.obj", JOB / "scene.mtl"
    offset, face_count = [0, 0, 0], 0
    transform_keys = ["Tool:Export:" + control for control in ("Scale", "X Offset", "Y Offset", "Z Offset")]
    transform = None
    with mesh.open("w", encoding="utf-8", newline="\n") as obj, mtl.open("w", encoding="utf-8", newline="\n") as material:
        obj.write("# Wupai ZBrush preview\nmtllib scene.mtl\n")
        for index in range(total):
            zb.select_subtool(index)
            if not zb.get_subtool_status() & 0x01:
                continue
            # Each SubTool can store its own external coordinate transform. Use one
            # common transform so separated OBJ exports keep their in-project placement.
            if transform is None:
                transform = [zb.get(key) for key in transform_keys]
            else:
                for key, value in zip(transform_keys, transform):
                    if zb.get(key) != value:
                        zb.set(key, value)
            folder = JOB / f"part{index}"
            folder.mkdir()
            for extension in ("GoZ", "obj"):
                dest = folder / ("part." + extension)
                zb.set_next_filename(str(dest))
                zb.press("Tool:Export")
                if not dest.is_file():
                    raise ValueError("ZBrush 无法导出该子工具的多边形网格。")
            names, images = materials(folder, index, material)
            entries.extend(images)
            face_count += append_mesh(folder, index, offset, obj, names)
    if face_count == 0:
        raise ValueError("工程中没有可见的多边形网格。")
    entries.extend([(mesh, "scene.obj"), (mtl, "scene.mtl")])
    if sum(file.stat().st_size for file, _ in entries) > LIMIT:
        raise ValueError("可见模型和颜色贴图超过 100 MiB 预览上限。")
    with zipfile.ZipFile(JOB / "scene.pending", "w", zipfile.ZIP_DEFLATED, compresslevel=3) as archive:
        for file, entry in entries:
            archive.write(file, entry)
    (JOB / "scene.pending").rename(JOB / "scene.zip")


owner = JOB / "owner.pid"
if owner.is_file() and owner.read_text().strip() == str(os.getpid()):
    try:
        convert()
    except Exception as error:
        (JOB / "error.txt").write_text(str(error) or "ZBrush 读取失败。", encoding="utf-8")
        sys.exit(1)
    sys.exit(0)
