<p align="center"><img src="source/assets/branding/icon.png" width="96" alt="物派图标"></p>
<h1 align="center">物派-素材管理软件</h1>
<p align="center">在本机整理三维模型，查看原始材质、测量尺寸，直接发送到 Blender。</p>

<p align="center"><a href="https://github.com/hindingonhome/wupai/releases/tag/V2.0.0">下载最新版</a> · <a href="source/PRODUCT_README.md">使用手册</a> · <a href="source/CHANGELOG.md">更新日志</a> · <a href="source/SUPPORT.md">反馈问题</a></p>

## 选择版本

- **[物派-素材管理软件 V2.0.0](https://github.com/hindingonhome/wupai/releases/tag/V2.0.0)** 专注于个人模型库。新用户从空库开始，按项目、创作者或用途归档模型。预览可显示模型自带的颜色与贴图。[2.0 使用手册](https://github.com/hindingonhome/wupai/blob/V2.0.0/PRODUCT_README.md) · [2.0 源码](https://github.com/hindingonhome/wupai/tree/V2.0.0)
- **[物派经典版 V1.2.2](https://github.com/hindingonhome/wupai/releases/tag/V1.2.2)** 提供水果、花瓶、盘子和纹样工作台。需要继续编辑旧作品的纹样、配色与表面效果时，请使用这一版。[经典版使用手册](https://github.com/hindingonhome/wupai/blob/V1.2.2/PRODUCT_README.md) · [经典版源码](https://github.com/hindingonhome/wupai/tree/V1.2.2)

## 下载 V2.0.0

| 平台 | 下载 | 打开方式 |
| --- | --- | --- |
| Windows x64 | [Desktop.zip](https://github.com/hindingonhome/wupai/releases/download/V2.0.0/Wupai-2.0.0-Desktop.zip) | 完整解压，运行 `物派-素材管理软件.exe` |
| Linux x86_64 | [Linux.zip](https://github.com/hindingonhome/wupai/releases/download/V2.0.0/Wupai-2.0.0-Linux.zip) | 在解压目录的终端运行 `sh Launch.sh` |
| Android | [直接安装 APK](https://github.com/hindingonhome/wupai/releases/download/V2.0.0/Wupai-2.0.0-Android.apk) · [Android.zip](https://github.com/hindingonhome/wupai/releases/download/V2.0.0/Wupai-2.0.0-Android.zip) | ZIP 内含同一份 APK、备用网页和说明 |
| iPhone | [iPhone.zip](https://github.com/hindingonhome/wupai/releases/download/V2.0.0/Wupai-2.0.0-iPhone.zip) | 解压后，用支持本地 JavaScript 和 WebGL 的浏览器打开 `Wupai.html` |

**Android 用户请先备份。** 安装 2.0 会升级原有的物派应用。请先在旧版备份完整派库，另存需要继续编辑的作品。

各平台 ZIP 都包含简明说明、使用手册、更新日志和许可。Windows 与 Linux 包另附 `Backup-HTML/Wupai.html`。桌面应用和备用网页各自保存资料库。Windows 便携程序未使用商业代码签名证书，可核对下载文件的 SHA-256。[下载校验清单](https://github.com/hindingonhome/wupai/releases/download/V2.0.0/SHA256SUMS.txt)

## 从下载的模型开始

![素材库中的四件自建基础件和自动精选集](source/docs/images/model-library.png)

图中四件模型用“新建”生成。首次打开时，素材库为空。

1. **导入。** 在首页选择“导入模型”，或把模型拖入空库。若下载的是 OBJ，请把 OBJ、MTL 和贴图一起选中。多个子目录中的资源可保留目录结构，打成只含一个主模型的 ZIP。
2. **整理。** 用“添加新派”建立栏目，把卡片拖到目标派。按 `/` 搜索，或选择“待整理”“带贴图”“相近外形”等自动精选集。点“整理到派…”可一次移动全部匹配结果。
3. **查看。** 点卡片打开预览，双击顶栏名称改名。左键拖动旋转，中键拖动平移，滚轮缩放。点视角方块的面切换正交视图，按 `P` 切换投影。按 `M` 查看边界框、两点间距离或高度差。
4. **交给其他软件。** 在“首选项”的“导入与导出”中，首页可指定模型，预览时直接导出当前模型。可取回原件、转换为静态 GLB，或在预览中保存 PNG。在已安装 Blender 的 Windows 或 Linux 桌面上，右键模型卡片选择“发送到 Blender”，也可在预览中按 `Shift+B`。
5. **备份。** 在“首选项”的“配置与备份”中选择“备份完整派库”，把 `.wupai` 文件另存到安全位置。升级、更换电脑或清理应用数据前请先备份。

手头还没有模型时，点“新建”即可试用 14 种参数化基础件。以毫米填写尺寸和中心坐标，预览后加入派库，稍后仍可编辑参数。

## 格式与迁移

常见网格、扫描和 CAD 文件可直接预览。MAX、MA、MB、ZTL 和 ZPR 依赖工程中可读取的静态几何。部分工程只能保存原件与封面，可关联同一作品的通用网格用于预览和转换。具体格式、大小限制和本机辅助读取条件见[使用手册](source/PRODUCT_README.md)。

从经典版升级时，请在旧版分别备份派库和作品，保留需要的旧版离线 HTML。2.0 可找回兼容 `.wupai-work` 中的原模型，纹样编辑请继续使用经典版。[V2.0.0 更新说明](source/docs/releases/V2.0.0.md) · [历版更新日志](source/CHANGELOG.md)

## 使用与维护

[栏目与基础件](source/docs/ADDING-SERIES.md) · [隐私与本地数据](source/docs/PRIVACY.md) · [支持与反馈](source/SUPPORT.md) · [构建与发布](source/docs/RELEASING.md)

进入 [源码目录](source) 后再运行开发命令。执行 `cd source`，使用 Node.js 24 或更高版本及 npm。依次运行 `npm ci` 和 `npm start`，访问 `http://127.0.0.1:8765`。单元测试运行 `npm test`。浏览器测试需准备 Playwright Chromium 或 Windows 上的 Edge，再运行 `npm run test:browser`。

## 许可

物派软件供个人非商业使用，商业使用须事先取得 CHAMBER 书面授权。自行导入的文件由各自权利人授权，仓库中的回归测试扫描另有独立许可。[软件许可](LICENSE) · [商业授权](source/docs/COMMERCIAL-LICENSE.md) · [素材来源](source/assets/ASSET_LICENSES.md) · [第三方声明](source/THIRD_PARTY_LICENSE.txt)

Copyright © 2026 CHAMBER · 97101yy@gmail.com · All rights reserved.
