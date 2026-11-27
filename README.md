<div align="center">

<img src="public/yuque.svg" width="56" height="56" alt="语雀本地编辑器" />

# 语雀本地编辑器

在浏览器里离线使用语雀的 Lake 1.71.0 编辑器。编辑器、知识库和存储层彼此独立：核心编辑器可以嵌进别的项目，存储可以是本机 IndexedDB，也可以是你的服务器。

<sub>A local-first knowledge base and a reusable React editor built on Yuque's Lake runtime.</sub>


[![npm](https://img.shields.io/npm/v/@qirong7777/yuque-editor.svg)](https://www.npmjs.com/package/@qirong7777/yuque-editor) [![React](https://img.shields.io/badge/React-18.3-087ea4?logo=react&logoColor=white)](https://react.dev) [![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org) [![Lake](https://img.shields.io/badge/Lake-1.71.0-00b96b)](https://www.yuque.com) [![Offline](https://img.shields.io/badge/offline-ready-2ea043)](#离线是怎么做到的) [![License](https://img.shields.io/badge/license-MIT-6e7681)](LICENSE)

[在线试用](https://qirong77.github.io/yuque-editor/) · [npm](https://www.npmjs.com/package/@qirong7777/yuque-editor) · [源码结构](#两个包) · [接入编辑器](#在自己的项目里用编辑器) · [存储接口](#存储接口)

</div>

![编辑器界面：左侧目录、中央正文与右侧大纲](docs/editor.png)

## 这是什么

两个包，一条清晰的边界：

- **`@qirong7777/yuque-editor`**：Lake 编辑器的 React 封装。工具栏、大纲、块拖动、表格控制、公式和代码块都在里面。它不知道知识库、目录或 IndexedDB，只接收一篇文档和几个回调。
- **`@yuque-local/app`**：完整的知识库。多库切换、目录树、搜索、历史版本、导入导出、AI 助手，默认把数据写进本机 IndexedDB。

中间的连接点是 **`WorkspaceAdapter`**：一个只有 `load()` 和 `commit(batch)` 的接口。默认实现用 IndexedDB；换成 HTTP 实现，同一套界面就能把文档存到服务器。

> 本项目是非官方项目，与语雀官方没有关联。Lake 运行时由[语雀公开 CDN](https://gw.alipayobjects.com)提供，不在本仓库内分发。

## 两个包

| 包 | 作用 | 入口 |
| --- | --- | --- |
| `@qirong7777/yuque-editor` | 编辑器组件、Lake 运行时加载、UI 原语 | `@qirong7777/yuque-editor`、`@qirong7777/yuque-editor/ui` |
| `@yuque-local/app` | 完整应用（目录、多库、AI、导入导出） | 构建为静态站点 |

```sh
npm install        # 安装两个包，并准备 Lake 运行时
npm run dev        # 启动完整应用 http://127.0.0.1:5173
npm run build      # 先构建编辑器库，再构建应用
npm run build:editor   # 只产出 packages/editor/dist（可发布）
npm run build:app      # 只产出 packages/app/dist（可部署）
```

编辑器包构建后包含 ESM 入口、`style.css`、`.d.ts`，以及 Lake 运行时准备脚本，可以直接发布到 npm：

```sh
npm run build:editor
npm publish -w @qirong7777/yuque-editor      # 首次发布会自动带上 --access public
```

推一个 `v*` 标签也会触发 `.github/workflows/publish.yml`，在 CI 里构建并带 provenance 发布。

`@yuque-local/app` 目前是 `private`，发布整体包前去掉 `packages/app/package.json` 里的 `private` 字段即可。

## 在自己的项目里用这个编辑器

```sh
npm install @qirong7777/yuque-editor react react-dom
npx yuque-prepare-lake --out public/lake
```

```tsx
import DocumentEditor from '@qirong7777/yuque-editor';
import '@qirong7777/yuque-editor/style.css';
```

`yuque-prepare-lake` 会把 Lake 运行时下载到 `public/lake/`（带 SHA-256 校验），并把图标 sprite 放到 `public/`。运行时需要的 `doc.css`、`ant.css`、`doc.js`、`icons.js` 都由组件自己注入，宿主页面不用手写 `<link>`。完整 API 见 [packages/editor/README.md](packages/editor/README.md)。

## 架构

```
┌──────────────────────────────────────────────────────────┐
│ @yuque-local/app                                         │
│ 目录树 · 多知识库 · 搜索 · 历史版本 · AI 助手 · 导入导出   │
│                     useLibrary(seed, adapter)            │
├──────────────────────────────────────────────────────────┤
│ WorkspaceAdapter        load(seed) / commit(batch)       │
│   IndexedDB（默认）   ←→   HTTP / 文件 / 任意后端         │
├──────────────────────────────────────────────────────────┤
│ @qirong7777/yuque-editor                                      │
│ DocumentEditor · Lake 运行时 · 工具栏 · 大纲 · 块工具      │
│            props: entry / save / rename / …              │
└──────────────────────────────────────────────────────────┘
```

- 编辑器不写存储，只通过 `save(id, content, format)` 把内容交出去。
- 应用不关心底层是 IndexedDB 还是网络，只调用 adapter。
- adapter 只认一份**纯数据**的变更集 `Batch`，其中没有任何回调或 DOM 引用。

因此三条线可以独立替换：换存储不动界面，换界面不动存储，单独用编辑器也不需要带上知识库。

## 目录

```
packages/
  editor/
    src/index.ts              包入口：DocumentEditor + 类型 + Lake 加载
    src/editor/               Lake 接入、大纲、块拖动、选区书签、表格控制
    src/ui/                   TextField / Dialog / Select / Tooltip / 图标
    scripts/prepare-lake.mjs  下载并本地化 Lake 运行时（支持 --out）
    vite.config.ts            库模式构建
  app/
    src/App.tsx               工作区布局与导入导出
    src/library/model.ts      知识库状态与操作
    src/library/storage/      WorkspaceAdapter + IndexedDB 实现 + Batch
    src/ai/                   流式客户端、对话面板、选区写作
    src/panels/               文档资料、历史版本、知识网络
    src/assets.ts             BASE_URL 资源前缀
    vite.config.ts            SPA 构建，base 由 VITE_BASE 控制
```

## 快速开始

需要 Node.js 22 和 npm。

```sh
npm install
npm run dev
```

打开 `http://127.0.0.1:5173`。

`npm install` 的 `postinstall` 会执行 `packages/editor/scripts/prepare-lake.mjs`，从公开 CDN 下载固定版本的 Lake 编辑器、图标、字体、CodeMirror 和 KaTeX，校验 SHA-256 后写入 `packages/app/public/lake/`。这一步之后，启动、编辑、保存和导出都可以断开外网完成。资源缺失时重新运行：

```sh
npm run prepare:lake
```

## 在自己的项目里用编辑器

先准备运行时（输出目录由你决定）：

```sh
npx yuque-prepare-lake --out public/lake
```

然后：

```tsx
import DocumentEditor, { setAssetBase, type EditorHandle } from '@qirong7777/yuque-editor';
import '@qirong7777/yuque-editor/style.css';

// 运行时放在 /lake/ 下时不需要调用；子路径部署可以显式指定。
setAssetBase('/lake/');

<DocumentEditor
  ref={editor}
  entry={{ id: 'doc-1', title: '标题', content: '', format: 'lake', updatedAt: Date.now() }}
  reading={false}
  save={(id, content, format) => api.saveDocument(id, content, format)}
  rename={(id, title) => api.renameDocument(id, title)}
  onOutline={() => {}}
  onSelection={() => {}}
  onNotice={(message) => console.warn(message)}
  onInlineAI={() => {}}
  onWordCount={() => {}}
  onAssetState={() => {}}
/>
```

`EditorHandle` 提供 `commit()`、`exportContent(format)`、`getContext(scope)` 和 `applyReply()`，供保存按钮、导出和 AI 写回使用。

有两点必须由宿主提供：

1. **Lake 资源**：`public/lake/` 需要能通过 `<script>` 加载。`index.html` 里引入 `/lake/ant.css` 和 `/lake/doc.css`，并保持 CSP 允许同源脚本与样式。
2. **文档外层布局**：编辑器负责正文与工具栏，页面宽度、滚动容器和侧栏由宿主决定。

## 存储接口

`WorkspaceAdapter` 定义在 `packages/app/src/library/storage/adapter.ts`：

```ts
export interface WorkspaceAdapter {
  load(seed: Library): Promise<Workspace>;
  commit(batch: Batch): Promise<void>;
  close?(): void;
}
```

默认实现是 `createIndexedDBAdapter()`。要改成服务器存储，实现同一个接口即可，`serializeBatch()` 会把变更集转成可 JSON 传输的结构：

```ts
import { serializeBatch, type WorkspaceAdapter } from './library/storage';

export const remoteAdapter: WorkspaceAdapter = {
  async load(seed) {
    const data = await fetch('/api/workspace').then(r => r.json());
    // 把返回的数组还原成 Workspace：libraries / histories 是 Map。
    return hydrateWorkspace(data, seed);
  },
  async commit(batch) {
    await fetch('/api/workspace/commit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(serializeBatch(batch)),
    });
  },
};
```

`Batch` 里的内容都是纯数据：条目插入/补丁/删除、知识库补丁（`activeId`、折叠增删、重排）、模板、版本和当前库。服务端按同样语义落库即可；`applyBookPatch()` 是这组语义的参考实现。

应用入口只需要换一行：

```tsx
const [adapter] = useState(() => createIndexedDBAdapter());
const store = useLibrary(seed, adapter, clearDocumentChat);
```

## 截图

![AI 助手侧栏，可引用当前文档或选中文字](docs/ai-panel.png)

## 功能

**写作**

- Lake 原生正文：标题、字体样式、颜色、对齐、列表、待办、引用、链接、撤销与重做。
- 图片、附件、表格、代码块、公式；空段落输入 `/` 唤出插入菜单。
- 块左侧六点手柄拖动排序，点击可复制、剪切、删除；代码块底部手柄调整高度。
- 表格可整列整行选中，拖动选取区换序，拖动边缘调整列宽和行高。
- 编辑与阅读共用 Lake 原生大纲，滚动跟随标题，可折叠、可收起。
- 文档样式（字体、行宽）同时作用于编辑和阅读视图。

**知识库**

- 多知识库：切换、新建、修改名称与图标；旧版单库数据自动迁入「产品设计手册」。
- 目录树支持新建、重命名、删除、拖拽排序、拖入分组，宽度可调。
- `⌘J`（Windows / Linux 为 `Ctrl+J`）按标题或路径搜索，方向键选择、回车打开。
- 每个知识库分别记住顺序、折叠状态和上次打开的文档。
- 每篇文档保留最近 24 个历史版本；支持另存为模板、关联文档、跨库复制与移动。

**AI**

- 支持 **Responses** 与 **Chat Completions** 两种协议，可接 DeepSeek、Ollama 或任意兼容端点。
- 引用范围可选「不引用」「选中文字」「当前文档」，每段引用最多 4,000 个字符。
- 选中正文后点击选区旁的绿色 **AI** 按钮，可原地提问，或精简、丰富、调整口吻、整理、翻译和续写。
- 写入走 Lake 的撤销栈；对话按文档保存在本地。

**导入导出**

- 导入 Markdown、HTML、纯文本和 Lake。
- 导出 Markdown、HTML 和 Lake 原文；需要保留卡片、公式和附件时选 Lake。

## 离线是怎么做到的

首次安装时，`prepare-lake.mjs` 只下载五个固定地址的资源，逐个校验 SHA-256，然后把样式和脚本里引用的路径改写成本地路径。

只搬文件还不够：代码块会再加载 CodeMirror，公式要加载 KaTeX，工具栏图标另有入口；`mhchem` 注册命令时要求 KaTeX 已经可用，两者必须按顺序写进同一个 `math.js`。`index.html` 里的 CSP 进一步把 `script-src`、`font-src` 等限制在 `'self'`，任何漏网的脚本、样式或字体请求都会直接失败——这是首版「断网后第一张公式卡片打不开」的验收方式。

`packages/app/public/lake/` 不进版本库：它体积大，且属于第三方产物。仓库里只有版本号和校验和，安装时重新取回。

## 部署到 GitHub Pages

`.github/workflows/deploy.yml` 在每次推送 `main` 时：`npm ci`（顺带准备 Lake）→ 构建两个包 → 上传 `packages/app/dist` → 由 Pages 发布。

子路径由 `VITE_BASE` 控制，工作流里为 `/yuque-editor/`；本地构建默认 `/`。`index.html`、Lake 运行时、图标和封面图都会跟着这个前缀走。

## 数据与隐私

- 默认实现把文档、附件、目录顺序、历史版本和 AI 对话写进当前浏览器、当前站点的 IndexedDB。
- 换成远程 adapter 后，写入位置由你的服务端决定，界面不需要改动。
- AI 的 API Key 保存在当前标签页的 `sessionStorage`，关闭标签页即失效；请求由浏览器直接发往你填写的服务地址。

## 已知限制

- IndexedDB 存储绑定 origin：`127.0.0.1:5173`、`localhost:5173` 和线上站点互不相通。
- 没有账号与同步；导出 Lake / Markdown 是目前唯一的迁移方式。
- Lake 固定为 1.71.0，升级需要同时调整资源清单和 `packages/editor/src/editor/lake.ts` 中的适配。
- 编辑器包要求 React 18，且必须由宿主提供 Lake 资源目录。

## 开发手记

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
