<p align="center">
  <img src="public/icon-192.png" width="88" height="88" alt="">
</p>
<h1 align="center">HexoStudio</h1>
<p align="center">
  在浏览器或桌面应用中管理 Hexo 博客，写 Markdown、预览图表、调整主题，再用 Git 同步源码。
</p>
<p align="center">
  <a href="https://github.com/Morainet/HexoStudio/actions/workflows/ci.yml"><img src="https://github.com/Morainet/HexoStudio/actions/workflows/ci.yml/badge.svg?branch=main" alt="main 分支持续集成状态"></a>
  <a href="https://www.npmjs.com/package/@morainet/hexostudio"><img src="https://img.shields.io/npm/v/%40morainet%2Fhexostudio?color=365fc5" alt="npm 版本"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-087f75" alt="MIT 许可证"></a>
</p>
<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="https://github.com/Morainet/HexoStudio/releases/latest">下载桌面版</a> ·
  <a href="#云端部署">云端部署</a> ·
  <a href="docs/guide.md">使用指南</a> ·
  <a href="CHANGELOG.md">更新记录</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/workspace-dark.png">
  <img src="docs/images/workspace-light.png" alt="HexoStudio 工作台示例，展示文章、页面、草稿统计，以及最近文章和常用操作">
</picture>

## 选择使用方式

文章、图片和站点配置都保留在你的 Hexo 项目中。三种使用方式都支持简体中文和英文，界面可切换深色、浅色或跟随系统。

| 你想怎么用 | 从哪里开始 | 保存时会发生什么 |
| --- | --- | --- |
| 在电脑上用浏览器写作 | [从源码启动](#快速开始) 或 [使用 npm](#使用-npm) | 写入本机目录，可在 Git 工作区检查差异、提交和推送 |
| 用独立的桌面应用 | [下载 macOS 或 Windows 版](https://github.com/Morainet/HexoStudio/releases/latest) | 与本机网页版相同，支持本机目录和克隆的仓库 |
| 从多台设备管理同一个博客 | [部署到云端](#云端部署) | 通过 GitHub 或 GitLab API 直接向选定分支提交，无需克隆仓库 |

**首次使用需要一个 PostgreSQL、MySQL 或 MongoDB 数据库**，本机和桌面版也需要。数据库用于保存管理员账号，云端还用它保存会话和仓库凭据。

## 快速开始

截图展示的是 `main` 分支的工作台，使用示例博客数据。想体验新版界面和最新依赖修复，建议从源码启动。npm 包和桌面安装包按发行版本更新。

准备好 Git、Node.js 22.12+ 和 npm。下面的命令只安装本机网页版需要的依赖。

```bash
git clone https://github.com/Morainet/HexoStudio.git
cd HexoStudio
npm ci --omit=dev --ignore-scripts
npm run web
```

打开 [http://127.0.0.1:4545](http://127.0.0.1:4545)，按向导完成首次配置。已安装桌面版可直接打开应用，从这一步开始。

1. 填写[数据库连接地址](docs/guide.md#1-连接数据库)，确认数据库账号能创建表或集合并读写数据，点击 **验证并继续**。
2. 设置工作台用户名和至少 8 个字符的密码，**创建管理员账号**。
3. **连接博客**时，选择包含 `_config.yml` 和 `source/_posts` 的 Hexo 源码目录，或填写 GitHub.com / GitLab.com 仓库和访问令牌。博客在仓库子目录时，展开「更多选项」填写路径。

<details>
<summary>查看首次配置向导</summary>

![本机首次设置的数据库连接界面](docs/images/setup-database.png)

</details>

### 使用 npm

使用 `npx` 可直接启动已发布的网页版，无需全局安装。

```bash
npx --package @morainet/hexostudio hs start
```

日常使用也可以全局安装，随后在后台启动服务并打开浏览器。

```bash
npm install -g @morainet/hexostudio
hs start -d
hs open
```

用 `hs status` 查看状态，`hs logs` 查看日志，`hs restart` 重启服务，`hs stop` 停止服务。启动遇到问题时，运行 `hs doctor` 检查环境。更多选项见[命令行配置](docs/configuration.md#命令行启动)。

## 从草稿到上线

1. 在工作台点击 **新建草稿**，用 Markdown 写作。可以粘贴或拖入图片，预览 [Mermaid 图表和 KaTeX 公式](docs/markdown-preview.md)。
2. 在侧栏设置标题、标签、分类和[封面等主题字段](docs/article-fields.md)。按 `Ctrl+S` 或 `⌘S` 保存。遇到版本冲突时，可以先对比并合并两份内容。
3. 点击 **发布草稿**，把文件从 `source/_drafts` 移到 `source/_posts`。
4. 要让读者看到文章，还需**构建并部署博客**。本机可在「构建与部署」运行已配置的 Hexo 命令，或推送源码触发仓库流水线。云端由博客仓库的流水线或托管平台构建和部署。

还可以管理独立页面、编辑站点和主题配置，或接入兼容 OpenAI Chat Completions 的服务来[生成大纲、润色选区](docs/ai-writing.md)。AI 写作需要自行配置，生成结果经你确认后才会写入。

## 云端部署

[云端部署指南](docs/cloud-deployment.md)涵盖 [Vercel](docs/cloud-deployment.md#vercel)、[Netlify](docs/cloud-deployment.md#netlify)、[Render](docs/cloud-deployment.md#render)、[Railway](docs/cloud-deployment.md#railway)、[Docker](docs/cloud-deployment.md#docker--自建服务器) 和其他 Node.js 平台。部署的是 HexoStudio 管理后台，博客站点可以继续使用原有的托管服务。

1. 在部署平台设置数据库连接、后台域名、加密密钥和初始化密钥，变量名见 [`.env.cloud.example`](.env.cloud.example)。
2. 首次打开后台时，使用初始化密钥创建管理员。云端直接读取部署环境中的数据库配置。
3. 连接博客源码仓库，确认令牌可以向目标分支提交。**云端保存、上传图片和删除文件都会直接创建提交**，请先核对分支。

使用 MongoDB Atlas 免费集群时，可按[数据库保活指南](docs/cloud-deployment.md#mongodb-免费集群防闲置暂停)配置定时任务。已暂停的集群需要先在 Atlas 手动恢复。

## 开发与构建

在仓库根目录运行 `npm ci` 安装完整依赖。开发和打包建议使用 Node.js 22.22.2+（22.x）或 24.15.0+（24.x），以满足桌面构建工具的要求。

| 命令 | 用途 |
| --- | --- |
| `npm run web` / `npm run desktop` | 启动网页版或 Electron 桌面版 |
| `npm run check` / `npm test` | 检查 JavaScript 语法或运行测试 |
| `npm run test:package` | 验证 npm 包的干净安装、命令行和 HTTP 服务 |
| `npm run preview:assets` / `npm run icons` | 更新离线预览资源或在 macOS 上生成图标 |
| `npm run package:mac` / `npm run package:win` | 在 `dist/` 生成 macOS 或 Windows 安装包 |

macOS 构建使用临时签名，尚未经过 Apple 公证。平台要求、CI 和发布流程见[开发与发布](docs/development.md)。

[常见问题](docs/guide.md#常见问题) · [本地与服务器配置](docs/configuration.md) · [自定义品牌](docs/branding.md) · [反馈问题](https://github.com/Morainet/HexoStudio/issues) · [MIT 许可证](LICENSE)
