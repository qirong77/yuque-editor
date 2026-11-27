<div align="center">

<img src="public/yuque.svg" width="56" height="56" alt="语雀本地编辑器" />

# 语雀本地编辑器

在浏览器里离线使用语雀的 Lake 1.71.0 编辑器。左侧目录管理文档，中央写作，右侧大纲跟随正文，文档与附件只存在本机。

<sub>A local-first knowledge base built on Yuque's Lake editor. No account, no backend, no sync.</sub>

[![React](https://img.shields.io/badge/React-18.3-087ea4?logo=react&logoColor=white)](https://react.dev) [![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org) [![Lake](https://img.shields.io/badge/Lake-1.71.0-00b96b)](https://www.yuque.com) [![Offline](https://img.shields.io/badge/offline-ready-2ea043)](#离线是怎么做到的) [![License](https://img.shields.io/badge/license-MIT-6e7681)](LICENSE)

</div>

![编辑器界面：左侧目录、中央正文与右侧大纲](docs/editor.png)

## 这是什么

不是语雀的替代品，而是把语雀的 Lake 编辑器单独取出来，配上一层本地知识库的外壳：目录、多知识库、导入导出、历史版本，以及一个可以接任意 OpenAI 兼容端点的 AI 助手。文档、图片和附件都写进当前浏览器的 IndexedDB，不发往任何服务器。

> 本项目是非官方项目，与语雀官方没有关联。Lake 运行时由 [语雀公开 CDN](https://gw.alipayobjects.com) 提供，不在本仓库内分发。

## 功能

**写作**

- Lake 原生正文：标题、字体样式、颜色、对齐、列表、待办、引用、链接、撤销与重做。
- 图片、附件、表格、代码块、公式；空段落输入 `/` 唤出插入菜单。
- 正文块左侧的六点手柄可拖动排序，点击可复制、剪切、删除或在下方添加段落。
- 代码块底部手柄调整高度；表格可整列整行选中，拖动选取区换序，拖动边缘调整列宽和行高。
- 编辑与阅读共用 Lake 原生大纲，滚动时跟随当前标题，标题层级可折叠，大纲可收起。
- 文档样式（字体、行宽）同时作用于编辑和阅读视图。

**知识库**

- 多知识库：切换、新建、修改名称与图标；旧版的单库数据自动迁入「产品设计手册」。
- 目录树支持新建、重命名、删除、拖拽排序、拖入分组，右边缘可拖动调整宽度。
- `⌘J`（Windows / Linux 为 `Ctrl+J`）按标题或路径搜索本地文档，方向键选择、回车打开。
- 每个知识库分别记住目录顺序、折叠的分组和上次打开的文档。
- 每篇文档保留最近 24 个历史版本；支持另存为模板、关联文档、跨库复制与移动。

**AI**

- 支持 **Responses** 与 **Chat Completions** 两种协议，填服务地址、模型名和 API Key 即可，可接 DeepSeek、Ollama 或任意兼容端点。
- 问答和写作时可选「不引用」「选中文字」「当前文档」，每段引用最多 4,000 个字符。
- 选中正文后点击选区左上方的绿色 **AI** 按钮，可原地提问，或选择精简、丰富、调整口吻、整理、翻译和续写；回复流式显示，可直接替换原文或插入其后。
- 写入走 Lake 的撤销栈，替换后仍可撤销；对话按文档保存在本地。

**导入导出**

- 导入 Markdown、HTML、纯文本和 Lake 文件。
- 导出 Markdown、HTML 和 Lake 原文；需要保留可编辑卡片、公式与本地附件时选 Lake。

## 截图

![AI 助手侧栏，可引用当前文档或选中文字](docs/ai-panel.png)

## 快速开始

需要 Node.js 22 和 npm。在项目根目录：

```sh
npm install
npm run dev
```

打开 `http://127.0.0.1:5173`。

`npm install` 的 `postinstall` 会执行 `scripts/prepare-lake.mjs`，从公开 CDN 下载固定版本的 Lake 编辑器、图标、字体、CodeMirror 和 KaTeX，校验 SHA-256 后写入 `public/lake/`。这一步之后，启动、编辑、保存和导出都可以断开外网完成。资源缺失时重新运行：

```sh
npm run prepare:lake
```

生成静态站点：

```sh
npm run build   # TypeScript 检查 + 构建到 dist/
npm run preview
```

`dist/` 可以整份放到任意静态服务器的根路径下。注意它包含 `public/lake/` 的副本，需要在构建前完成资源准备。

## 离线是怎么做到的

首次安装时，`prepare-lake.mjs` 只下载五个固定地址的资源，逐个校验 SHA-256，然后把样式和脚本里引用的路径改写成本地路径。

只搬文件还不够：代码块会再加载 CodeMirror，公式要加载 KaTeX，工具栏图标另有入口；`mhchem` 注册命令时要求 KaTeX 已经可用，两者必须按顺序写进同一个 `math.js`。`index.html` 里的 CSP 进一步把 `script-src`、`font-src` 等限制在 `'self'`，任何漏网的脚本、样式或字体请求都会直接失败——这是首版「断网后第一张公式卡片打不开」的验收方式。

`public/lake/` 不进版本库：它体积大，且属于第三方产物。仓库里只有版本号和校验和，安装时重新取回。

## 项目结构

| 路径 | 作用 |
| --- | --- |
| `src/App.tsx` | 工作区布局、导入导出、面板与路由状态 |
| `src/editor/` | Lake 接入：编辑器、只读渲染器、工具栏、大纲、块拖动与选区书签 |
| `src/library/` | 多知识库模型、目录树、搜索、拖拽、IndexedDB 持久化 |
| `src/ai/` | 模型设置、流式客户端、对话面板、选区旁的写作入口 |
| `src/panels/` | 文档资料、历史版本、关联文档与知识网络 |
| `src/ui/` | 对话框、选择器、输入框等基础组件 |
| `src/seed.ts` | 「产品设计手册」示例知识库 |
| `scripts/prepare-lake.mjs` | 下载、校验并本地化 Lake 运行时 |
| `blogs/` | 四篇开发手记，记录具体问题的排查过程 |

## 数据与隐私

- 文档、附件、目录顺序、历史版本、AI 对话都存在当前浏览器、当前站点的 IndexedDB 中。清除站点数据会删除本地知识库；更换浏览器或本机地址会得到一份独立存储。
- AI 的 API Key 保存在当前标签页的 `sessionStorage`，关闭标签页即失效。
- AI 请求由浏览器直接发往你填写的服务地址，本项目不经过任何中转。

## 已知限制

- 存储绑定 origin：`127.0.0.1:5173`、`localhost:5173` 和构建后的静态站点互不相通。
- 没有账号与同步，也没有服务端备份；导出 Lake / Markdown 是目前唯一的迁移方式。
- Lake 固定为 1.71.0，升级需要同时调整资源清单和 `src/editor/lake.ts` 中的适配。
- AI 需要自备可访问的模型服务；未配置前只有编辑与知识库功能。

## 开发手记

实现过程中值得写下来的几处细节：

- [让第一张公式卡片也能离线打开](blogs/01-offline-lake.md) —— 顺着一次插入操作，找出代码块、公式和图标各自的加载入口。
- [左边找文档，右边找章节](blogs/02-library-and-outline.md) —— 目录树与大纲的两种层级，以及跨库移动时的事务边界。
- [把代码块拉到 173 像素，再按一次撤销](blogs/03-block-drag-and-undo.md) —— 模型恢复了高度，屏幕却没有，问题出在第二次写入。
- [AI 写完时，怎样找回刚才选中的那句话？](blogs/04-ai-selection.md) —— 用节点 ID 和结构路径记录选区，并在写回前重新校验原文。

## 参考

- [React 封装 yuque-rich-text](https://github.com/Entity-Now/yuque-rich-text)：运行时版本取自其页面模板。
- [语雀官方浏览器扩展](https://github.com/yuque/yuque-chrome-extension)：Lake 接入方式与[资源准备脚本](https://github.com/yuque/yuque-chrome-extension/blob/main/scripts/preset-editor.js)的参考。
- 示例封面：[植物摄影](https://images.unsplash.com/photo-1518531933037-91b2f5f229cc)、[Instrument Serif](https://github.com/google/fonts/tree/main/ofl/instrumentserif)、[语雀标识](https://github.com/yuque/yuque-chrome-extension/blob/main/src/assets/svg/yuque-logo.svg)。

## 许可证

本仓库的源代码以 [MIT](LICENSE) 许可发布。语雀 Lake 运行时、图标、字体及其他第三方资源由各自权利方提供，不在本许可证覆盖范围内。
