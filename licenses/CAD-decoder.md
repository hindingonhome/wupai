# CAD 解码器

物派使用 occt-import-js 0.0.23 和 Open CASCADE Technology 将 STEP、IGES 和 BREP 曲面三角化。该组件仅在导入这些格式时运行，两个运行文件为 `occt-import-js.js` 和 `occt-import-js.wasm`。

STEP 与 IGES 读取文件声明的单位。BREP 缺少标准单位信息，物派按毫米解释其坐标。

## 许可与源码

平台包的 `Licenses` 目录内附 GNU LGPL 2.1、Open CASCADE 例外条款和 `occt-import-js-0.0.23-source.tar.xz`。源码包包括实际编译所用的 Open CASCADE 模块、绑定源码、构建脚本和物派修改的 JS 调用包装。WASM 来自 occt-import-js 的官方发行。2026 年 12 月 4 日的 JS 修改用普通闭包实现 Emscripten 的绑定调用，以适配桌面内容安全策略。

用户可以依第三方许可检查、修改、重新构建、替换和再分发这些库，也可以为自己的使用修改组合软件，并为调试这些修改进行必要的逆向工程。物派的个人使用许可尊重这些权利。

固定版本为 [occt-import-js](https://github.com/kovacsv/occt-import-js/tree/c2148e54b456b571238d35cac037d304053d64b2) 和 [Open CASCADE](https://github.com/Open-Cascade-SAS/OCCT/tree/d2abb6d844231cb8f29be6894440874a4700e4a5)。

## 替换离线版解码器

1. 解开源码包。在 Windows 安装 CMake 后，按随附 README 与 `tools/setup_emscripten_win.bat`、`tools/build_wasm_win_release.bat` 构建。上游脚本指定 Emscripten 3.1.69。随附的 `wupai/occt-import-js.js` 与发行版的 WASM 匹配。若自行重新生成 JS，可在 Emscripten 链接选项添加 `-sDYNAMIC_EXECUTION=0` 以兼容桌面内容安全策略。
2. 将具有相同导入接口的 `occt-import-js.js` 和 `occt-import-js.wasm` 放入同一目录，例如 `decoder`。请保留自己生成的两份匹配文件。
3. 在具备 Node.js 的电脑上，使用随包脚本生成新的离线 HTML。命令中的路径可换为实际位置。

    ```sh
    node Licenses/replace-cad-decoder.mjs Wupai.html decoder Wupai-custom.html
    ```

4. 打开新文件即可使用替换后的库。在桌面包和 Linux 包中，备用网页位于 `Backup-HTML/Wupai.html`。如需重新构建原生应用，在物派源码树的 `assets/decoders/` 中替换这两份文件，运行项目对应的平台构建命令。
