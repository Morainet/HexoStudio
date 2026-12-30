# HexoStudio 应用图标

![HexoStudio](../../public/icon-192.png)

[矢量源文件](../../public/favicon.svg) 在深蓝底色上用两道倾斜的笔画和一条向上舒展的曲线组成 H。青蓝到紫色的渐变凸显笔画交叠的层次。登录页、侧栏和品牌预览共用这份图标。自定义品牌仍可单独设置 Logo 和网站图标。

## 更新图标

在安装了 Xcode 命令行工具的 macOS 上编辑 `public/favicon.svg`，保留圆角裁剪和边缘高光共用的 `outline` 路径，然后运行 `npm run icons`。脚本通过 Swift、AppKit、sips 和 iconutil 生成以下文件。

- `public/favicon.ico`、`public/favicon-32.png` 和 `public/icon-192.png` 用于浏览器与网站快捷方式。
- `public/apple-touch-icon.png` 保留直角满版画面，由 iOS 裁剪圆角。
- `desktop/icons/icon.png` 和 `icon.icns` 为 macOS Dock 留出边距，`icon.ico` 提供 Windows 多尺寸图标。

同步更新 `public/index.html` 中的图标缓存版本号，并将生成文件与源文件一起提交。Windows 和 CI 可直接使用生成文件。已安装的桌面应用需要重新打包安装才能使用新版图标。

本目录中的旧版 PNG 仅作设计存档。
