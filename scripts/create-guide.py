"""Rebuild the Chinese quick-start guide shipped in all four platform ZIPs."""
import os
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph

ROOT = Path(__file__).resolve().parents[1]
FONTS = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"
pdfmetrics.registerFont(TTFont("Body", os.environ.get("WUPAI_PDF_FONT", str(FONTS / "msyh.ttc")), subfontIndex=0))
pdfmetrics.registerFont(TTFont("Bold", os.environ.get("WUPAI_PDF_BOLD", str(FONTS / "msyhbd.ttc")), subfontIndex=0))
W, H = A4
PAD = 44
INK, MUTED, BLUE, PAPER = "#17243A", "#495D73", "#07489B", "#FAFCFF"
pdf = canvas.Canvas(str(ROOT / "docs/物派-简明使用说明.pdf"), pagesize=A4)
pdf.setTitle("物派-素材管理软件 2.0 · 简明使用说明")
pdf.setAuthor("CHAMBER")
style = ParagraphStyle("Body", fontName="Body", fontSize=11, leading=19, wordWrap="CJK",
                       textColor=HexColor(INK), splitLongWords=False)


def label(x, y, value, font, size, color=INK):
    pdf.setFillColor(HexColor(color))
    pdf.setFont(font, size)
    pdf.drawString(x, y, value)


def start(page, title, subtitle):
    pdf.setFillColor(HexColor(PAPER))
    pdf.rect(0, 0, W, H, fill=1, stroke=0)
    pdf.drawImage(str(ROOT / "assets/branding/icon-64.png"), PAD, H - 68, 32, 32, mask="auto")
    label(PAD + 42, H - 49, "物派-素材管理软件", "Bold", 13)
    label(PAD + 42, H - 64, "2.0  /  简明使用说明", "Body", 9, MUTED)
    label(PAD, H - 118, title, "Bold", 24)
    label(PAD, H - 148, subtitle, "Body", 11, MUTED)
    pdf.setStrokeColor(HexColor("#CFDBE8"))
    pdf.line(PAD, H - 168, W - PAD, H - 168)
    pdf.line(PAD, 58, W - PAD, 58)
    label(PAD, 38, "CHAMBER   ·   2026.12", "Body", 9, MUTED)
    label(W - PAD - 26, 38, f"{page} / 2", "Body", 9, MUTED)
    return H - 201


def section(y, title, body):
    label(PAD, y, title, "Bold", 14, BLUE)
    paragraph = Paragraph(body, style)
    width = W - PAD * 2
    _, height = paragraph.wrap(width, H)
    bottom = y - 11 - height
    if bottom < 78:
        raise ValueError("Text exceeds printable area: " + title)
    paragraph.drawOn(pdf, PAD, bottom)
    return bottom - 30


y = start(1, "整理自己的模型素材", "从下载的模型开始，按创作者、媒介或项目建库。")
for title, body in [
    ("打开个人库", "Windows 解压后运行“物派-素材管理软件.exe”，Linux 解压后执行 sh Launch.sh。Android 可安装 APK。iPhone 解压后，在支持本地 JavaScript 和 WebGL 的浏览器中打开 Wupai.html。"),
    ("从经典版升级", "先在经典版备份完整派库，分别另存需要的作品文件。Android 安装新版会更新原应用。要继续使用纹样工作台，可保留经典版的离线 HTML。"),
    ("创建栏目", "在首页点“添加新派”。你可以自己命名，也可选用本机按文件名、格式和搜索词推荐的栏目名。每份导入的原件都保存在个人资料库中，之后可搜索、查看或移到其他栏目。"),
    ("浏览精选集与移除素材", "在“待整理”或题材、贴图等精选集中搜索，点“整理到派…”将匹配模型一并移到已有派或新派。拖动卡片可排序或跨派移动。拖到底部中央的删除目标，或右键选择删除，确认后可在首选项撤销。磁盘上的下载原文件保留。"),
    ("带贴图的下载模型", "优先选自包含 GLB。选择一份 OBJ、FBX 或 glTF 时，可同时选取配套材质、缓冲区和贴图。有嵌套目录时，将整套资源按原结构打成 ZIP。STL 只含几何，PLY 可携带顶点色。"),
    ("新建基础件", "点顶栏“新建”，选长方体、管、滑块等形状，以毫米填写尺寸和中心坐标。点“预览模型”检查形状，选好栏目后点“加入派库”。重开基础件卡片，点“编辑参数”可修改尺寸或坐标。"),
]:
    y = section(y, title, body)
pdf.showPage()

y = start(2, "观察、测量与导出", "用标准视图核对形状和尺寸，再将模型交给其他软件。")
for title, body in [
    ("转动与平移", "电脑按住左键拖动旋转，按住中键拖动平移，滚轮缩放。手机单指旋转，双指缩放。拖动右下角的视角方块可以转动模型，点方块的面看标准视图。点下方的投影按钮或按 P、小键盘 5 切换透视与正交。"),
    ("查看尺寸与高度差", "打开“测量”可查看三轴边界框。选“两点测距”，点两个表面点。“直线”显示空间距离，“垂直”显示沿模型高度轴的高度差。切换视图或测距方式可沿用原选点。单位未知时可指定源单位。"),
    ("导出与归档", "双击已入库模型的顶栏名称可改名，导出时会沿用新名。在“首选项”的“导入与导出”中，素材库可指定模型，预览中直接使用当前模型，也可保存当前视角的 PNG。选“导出通用 GLB”保存网格和颜色，或用“导出模型原件”取回源文件。兼容的 ZTL、ZPR 和 MAX 由物派读取静态网格。MAX 配套颜色图可随原件一同选择。BLEND 工程可手动调用已安装的 Blender 读取。在 Windows 配有兼容 Maya 时可补读部分建模历史。其他工程可关联通用网格。"),
    ("发送到 Blender", "Windows 或 Linux 桌面版右键模型卡片，点“发送到 Blender”。预览时也可按 Shift+B。首次使用会查找本机已安装的 Blender 并按需启动接收窗口。等待成功提示后，在对应场景中查看新增对象。后续可直接发送下一件。"),
    ("备份与迁移", "在首选项中导出 .wupai 完整派库备份。JSON 配置用于界面和栏目信息。旧作品可按提示找回原模型。请另存原作品文件。清理应用数据、移动程序或更换设备前，先备份个人资料库。"),
]:
    y = section(y, title, body)
pdf.save()
