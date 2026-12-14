# 物派-素材管理软件 · 构建与发布

独立仓库： https://github.com/hindingonhome/wupai 。开发者 CHAMBER，邮箱 97101yy@gmail.com。

## 换电脑继续

克隆完整仓库，保留源码、assets、vendor、android 和 release-assets，不是只复制 Markdown。先阅读仓库根目录的 AGENTS.md。执行 `cd source` 进入工程目录，再运行 `npm ci`。以下构建命令均在 source 中运行。不要只编辑生成的 HTML。

## 更新版本

1. 修改模型管理、预览或导出功能，运行 `npm test`、`npm run build` 和浏览器检查。
2. 更新 package.json 的三段版本号及锁文件。以 V2.0.0 为例，在 docs/releases/V2.0.0.md 写变更说明，首行使用产品全名和版本号。核对首页的两个版本入口，保留经典版 V1.2.2 的固定链接。
3. 同时更新 CHANGELOG.md。本地验收并取得明确发布授权后再提交推送 main。GitHub Actions 构建四个平台 ZIP、直接安装的安卓 APK 与校验表，共六项，并发布对应 V 标签。
4. 检查 Actions 成功以及 Releases 附件。已发布版本不会自动覆盖，通常应递增版本号。

## 安卓签名

应用标识为 `cn.chamber.qiwuzhijian`。后续更新须保留同一签名密钥。仓库不保存密钥或密码，发布使用 GitHub 仓库秘密配置：ANDROID_KEYSTORE_BASE64、ANDROID_KEYSTORE_PASSWORD、ANDROID_KEY_ALIAS。

本机签名备份在项目目录之外，换电脑时单独安全备份，不提交到公开仓库。

本地先执行 `npm run mobile:sync`，设置 ANDROID_HOME 指向 SDK，再设置 ANDROID_KEYSTORE_PATH、ANDROID_KEYSTORE_PASSWORD、ANDROID_KEY_ALIAS；进入 android 目录，运行 `./gradlew assembleRelease`（Windows 用 `./gradlew.bat assembleRelease`）。

更新版本号时同时运行 `npm install --package-lock-only` 同步锁文件。版本号的三个数字每段应小于 1000，安卓版本代码由三段数字计算。

## 项目维护

桌面和手机网页内嵌运行资源。APK 使用包内拆分资源。基础件由应用根据参数在本机生成。仓库中的历史雕塑扫描仅供测试，构建时检查桌面应用、APK 和各端离线 HTML、ZIP 未夹带这些模型或其贴图、缩略图。

`npm run build` 在 `.release-work` 准备带版本号的离线网页。签名 APK 也放入该目录，再运行 `npm run package:platforms` 和 `node scripts/checksums.mjs`。`dist/2.0.0`（后续使用当前版本号）只包含四个平台 ZIP、直接 APK、SHA256SUMS.txt。每个平台包带有独立说明、通用操作指南和 CHANGELOG.md。Windows 包含便携 EXE，Linux 包含 AppImage、Launch.sh 和可选菜单入口脚本，两个桌面包的备用 HTML 位于 Backup-HTML。iPhone 包内网页为 Wupai.html。运行 `node node_modules/electron/install.js` 安装桌面构建运行时，随后 `npm run desktop:prepare`、`npm run desktop:build -- --win portable --x64` 或 Linux 的 `--linux AppImage --x64`。两个桌面二进制放入 `.release-work` 后再打包。

用构建产物新建基础件并重开卡片编辑尺寸。检查方块的正交视图、桌面中键平移、直线和垂直测距，核对 Rhino 解码器离线加载与桌面 Blender 接收器。随包保留第三方依赖的许可和素材署名记录。

更新纸质说明时使用 Python 与 ReportLab 运行 `python scripts/create-guide.py`。可通过 `WUPAI_PDF_FONT` 和 `WUPAI_PDF_BOLD` 指定中文字体文件。检查两页版式后，将生成的 PDF 随源文件一同提交。

## 正式文档同步

V1.1.1起，PRODUCT_README.md、LICENSE、docs/COMMERCIAL-LICENSE.md、docs/PRIVACY.md及THIRD_PARTY_LICENSE.txt为说明源。执行 `node scripts/prepare-help.cjs` 更新help-content.mjs；两个网页构建器也会自动生成。不要只编辑生成模块。每个平台包包含User-Guide.md、LICENSE.txt、Commercial-License.md、Privacy.md、Support.md及第三方许可。许可修改须取得权利人确认，不追溯改写历史发行包。

V2.0.0发布前应同步PRODUCT_README、CHANGELOG、隐私说明、docs/releases/V2.0.0.md和docs/物派-简明使用说明.pdf。浏览器测试默认使用Chromium，本机Edge通过PLAYWRIGHT_CHANNEL=msedge指定；不要在测试内硬编码平台浏览器。
