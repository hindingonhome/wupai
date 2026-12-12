# 物派品牌资源

`icon.svg` 是物派 2.0 的应用图标。钴蓝色上半部与冰蓝色玻璃下半部之间留有一道斜缝。玻璃上的三组白色反光线由左至右逐渐缩短，虚线的位置随组别错开。

`startup-stone.png` 用于启动画面，保留石材颗粒和磨砂玻璃纹理。`wordmark.svg` 用于显示“物派”二字，使用源泉圆体（GenSen Rounded 2 TW Bold）的矢量轮廓。

字标的字体来源与校验值记录在 `metrics.json`。[源泉圆体](https://github.com/ButTaiwan/gensen-font) 按 [SIL Open Font License 1.1](../../licenses/GenSen-OFL.txt) 授权。

安装 Playwright 浏览器后，运行 `node scripts/generate-icons.cjs` 导出图标资源。打包 Windows 版后，运行 `node scripts/verify-windows-icon.cjs` 核对便携启动器与应用程序中嵌入的各个尺寸。
