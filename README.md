<div align="center">

<img src="docs/logo.svg" width="56" height="56" alt="语雀本地编辑器" />

# 语雀本地编辑器

基于语雀 Lake 1.71.0 的离线编辑器与本地知识库。核心编辑器可单独嵌入其他项目，存储层是一个两方法的接口，默认写入浏览器 IndexedDB。

<sub>A local-first knowledge base and a reusable React editor built on Yuque's Lake runtime.</sub>

[![npm](https://img.shields.io/npm/v/@qirong7777/yuque-editor.svg)](https://www.npmjs.com/package/@qirong7777/yuque-editor) [![React](https://img.shields.io/badge/React-18.3-087ea4?logo=react&logoColor=white)](https://react.dev) [![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org) [![Lake](https://img.shields.io/badge/Lake-1.71.0-00b96b)](https://www.yuque.com) [![License](https://img.shields.io/badge/license-MIT-6e7681)](LICENSE)

[在线试用](https://qirong77.github.io/yuque-editor/) · [npm](https://www.npmjs.com/package/@qirong7777/yuque-editor) · [快速开始](#快速开始) · [接入编辑器](#在自己的项目里使用编辑器) · [存储接口](#存储接口)

</div>

![编辑器界面：左侧目录、中央正文、右侧大纲](docs/editor.png)

## 这是什么

仓库里有两个包，一条刻意划清的边界。

| 包 | 内容 | 是否依赖存储 |
| --- | --- | --- |
| `@qirong7777/yuque-editor` | Lake 编辑器的 React 封装：正文、工具栏、大纲、块拖动、表格控制、公式与代码块 | 否 |
| `@yuque-local/app` | 完整知识库：目录树、多库、搜索、历史版本、AI 助手、导入导出 | 是，通过 `WorkspaceAdapter` |

编辑器不持有任何存储逻辑，只接收一篇文档和几个回调，通过 `save(id, content, format)` 把内容交出去。应用不关心数据落在哪里，只调用 `load()` 和 `commit(batch)`。因此两者可以独立替换：换存储不必动界面，单独用编辑器也不必带上知识库。

> 本项目为个人项目，与语雀官方无关联。Lake 运行时由[语雀公开 CDN](https://gw.alipayobjects.com)提供，不随本仓库分发。

## 快速开始

需要 Node.js 18 以上和 npm。

```sh
npm install     # 安装依赖，并下载 Lake 运行时
npm run dev     # http://127.0.0.1:5173
```

`postinstall` 会执行 `packages/editor/scripts/prepare-lake.mjs`，从公开 CDN 取回固定版本的 Lake、图标、字体、CodeMirror 与 KaTeX，逐个校验 SHA-256 后写入 `packages/app/public/lake/`。资源缺失时单独重跑：

```sh
npm run prepare:lake
```

其他命令：

```sh
npm run build          # 先构建编辑器库，再构建应用
npm run build:editor   # 只产出 packages/editor/dist
npm run build:app      # 只产出 packages/app/dist
npm run typecheck      # 两个包的 TypeScript 检查
```

## 功能

### 写作

- Lake 原生正文：标题层级、字体样式、颜色、对齐、有序与无序列表、待办、引用、链接、撤销重做。
- 图片、附件、表格、代码块、行内与块级公式；空段落输入 `/` 唤起插入菜单。
- 块左侧的六点手柄可拖动排序，点击可复制、剪切、删除；代码块底部手柄调整高度。
- 表格支持整行整列选中、拖动换序、拖动边缘调整列宽与行高。
- 编辑与阅读共用 Lake 原生大纲，滚动跟随标题，可折叠、可整体收起。
- 文档样式（字体、行宽）同时作用于编辑与阅读视图。

### 知识库

- 多知识库：切换、新建、改名、换图标。早期单库数据会自动迁入「产品设计手册」。
- 目录树支持新建、重命名、删除、拖拽排序、拖入分组，宽度可调。
- 文档和分组都能承载子项：把一篇笔记拖到另一篇笔记的中间即可嵌套，标题前的箭头单独控制展开，父级文档仍可正常打开编辑。
- `⌘J` 或 `⌘⇧F`（Windows / Linux 为 `Ctrl`）按标题或路径搜索，方向键选择，回车打开。
- 每个知识库分别记住展开状态、排序和上次打开的文档。
- 每篇文档保留最近 24 个版本，可预览与恢复；支持另存为模板、关联文档、跨库复制与移动。

### 导入导出

- 导入 Markdown、HTML、纯文本和 Lake 格式。
- 导出 Markdown、HTML 和 Lake 原文。需要保住卡片、公式与附件时选 Lake。

## AI 写作助手

AI 是可选模块，不配置也能完整使用编辑器。填入一个 OpenAI 兼容端点后，有两个入口：

- **侧栏对话**：右侧面板提问，可在「对话」与「写作」间切换。
- **选区助手**：选中正文后点击选区旁的按钮，就地提问，或执行预设改写。

![AI 助手侧栏，可引用当前文档或选中文字](docs/ai-panel.png)

### 协议与端点

| 协议 | 请求路径 | 典型用途 |
| --- | --- | --- |
| Chat Completions | `{base}/chat/completions` | DeepSeek、vLLM、各类兼容网关 |
| Responses | `{base}/v1/responses` | 支持 Responses API 的服务 |

只需填写 API 地址与模型名，路径会自动补全；带上 `/chat/completions` 或 `/responses` 也不会重复拼接。API Key 可留空，本地 Ollama 这类无需鉴权的服务直接可用。

请求由浏览器直接发出：`credentials: omit`、`redirect: error`、`referrerPolicy: no-referrer`。地址必须是纯 HTTP(S)，不接受把密钥塞在 URL 里。

### 流式解析

不依赖 SDK，直接读 `response.body` 分片解析：

- 同时兼容 SSE 与非流式 JSON（`content-type` 为 JSON 时整段解析），`\r\n` 与 `\n` 混用、`data:` 跨行、`[DONE]` 都已处理。
- Responses 协议按 `output_index:content_index` 分片累积；`.done` 事件作为快照校验，最终文本必须是流式内容的前缀延伸，否则报错。
- 未收到完成事件就断流时直接失败，不把半截内容当结果。

### 引用范围

| 范围 | 说明 |
| --- | --- |
| 不引用 | 只发问题本身 |
| 选中文字 | 附带当前选区 |
| 当前文档 | 附带整篇正文，标注文档标题 |

每段引用最多取前 4,000 字符，超出时标记「已截取」。引用范围与字符数回显在回答下方，便于核对回答基于什么。

### 选区预设

选区助手分四组，共 14 项操作：

| 分组 | 操作 |
| --- | --- |
| 编辑调整选中内容 | 丰富内容、精简内容、修改标点符号、翻译（可指定目标语言）、继续写 |
| 改写口吻 | 正式专业、轻松自然、通俗易懂 |
| 整理选区内容 | 提取要点、生成大纲、整理待办 |
| 根据选区内容写 | 拟写标题、撰写摘要、生成问答 |

也可以不选预设，直接在输入框提要求。

### 写回正文

- 「替换选区」与「追加到文末」两种方式，写入走 Lake 自己的撤销栈，`⌘Z` 可以退回去。
- 选区在发出请求时以节点 ID 加结构路径记为书签，写回前重新校验原文是否还在原处，文档改过就拒绝写入并提示重新选择。
- 被截断的引用不允许整体替换，避免只替换回前 4,000 字符。
- 同一轮回答只能写入一次，重复点击会被拦下。

### 密钥与错误处理

- API Key 存在 `sessionStorage`，关闭标签页即失效，且只有在 API 地址匹配时才参与请求。
- 上游在错误信息或流式输出里回显密钥时，替换为 `••••`。流式场景下会保留可能被切断的密钥前缀，等下一个分片拼完再判断。
- 对话按文档存在 `localStorage`，相同引用内容只存一份；未完成的轮次在重新打开时标记为已停止。

## 架构

```
┌──────────────────────────────────────────────────────────┐
│ @yuque-local/app                                         │
│ 目录树 · 多知识库 · 搜索 · 历史版本 · AI 助手 · 导入导出  │
│                    useLibrary(seed, adapter)             │
├──────────────────────────────────────────────────────────┤
│ WorkspaceAdapter         load(seed) / commit(batch)      │
│   IndexedDB（默认）   ←→   HTTP / 文件 / 任意后端         │
├──────────────────────────────────────────────────────────┤
│ @qirong7777/yuque-editor                                 │
│ DocumentEditor · Lake 运行时 · 工具栏 · 大纲 · 块工具     │
│           props: entry / save / rename / …               │
└──────────────────────────────────────────────────────────┘
```

三层各管一件事：

- 编辑器不写存储，只通过 `save(id, content, format)` 把内容交出去。
- 应用不关心底层是 IndexedDB 还是网络，只调用 adapter。
- adapter 收下的是一份**纯数据**变更集 `Batch`，里面没有任何回调或 DOM 引用。

## 在自己的项目里使用编辑器

```sh
npm install @qirong7777/yuque-editor react react-dom
npx yuque-prepare-lake --out public/lake
```

```tsx
import DocumentEditor, { setAssetBase, type EditorHandle } from '@qirong7777/yuque-editor';
import '@qirong7777/yuque-editor/style.css';

// 运行时在 /lake/ 下时不需要调用；子路径部署可以显式指定。
setAssetBase('/lake/');

<DocumentEditor
  ref={editor}
  entry={{ id: 'doc-1', title: '标题', content: '', format: 'lake', updatedAt: Date.now() }}
  reading={false}
  save={(id, content, format) => api.saveDocument(id, content, format)}
  rename={(id, title) => api.renameDocument(id, title)}
  onOutline={() => {}}
  onSelection={() => {}}
  onNotice={message => console.warn(message)}
  onInlineAI={() => {}}
  onWordCount={() => {}}
  onAssetState={() => {}}
/>
```

`EditorHandle` 提供 `commit()`、`exportContent(format)`、`getContext(scope)` 和 `applyReply()`，供保存按钮、导出和 AI 写回使用。

两点需要宿主负责：

1. **Lake 资源**：`public/lake/` 要能通过 `<script>` 加载。`doc.css`、`ant.css`、`doc.js`、`icons.js` 由组件自动注入并去重，宿主不必手写 `<link>`；若已手写，组件会跳过。
2. **外层布局**：编辑器只管正文和工具栏，页面宽度、滚动容器与侧栏由宿主决定。

完整 API 见 [packages/editor/README.md](packages/editor/README.md)。

## npm 包

编辑器单独发布在 npm：[`@qirong7777/yuque-editor`](https://www.npmjs.com/package/@qirong7777/yuque-editor)。

| 入口 | 内容 |
| --- | --- |
| `@qirong7777/yuque-editor` | `DocumentEditor`、`EditorHandle`、`loadLake`、`setAssetBase`、`assetUrl` 与相关类型 |
| `@qirong7777/yuque-editor/ui` | `TextField`、`Dialog`、`Select`、`Tooltip`、`YuqueIcon`、`Choices` |
| `@qirong7777/yuque-editor/style.css` | 编辑器样式，需要宿主引入 |
| `yuque-prepare-lake` | 命令行，取回 Lake 运行时 |

- peer 依赖只有 `react` 和 `react-dom`（18.3）；`katex`、`lucide-react` 随包提供。
- tarball 里只有 `dist/`、`assets/yuque-icons.svg`、`scripts/prepare-lake.mjs`、README 和 LICENSE，约 33 kB。
- Lake 运行时不在包里。它由 `yuque-prepare-lake` 在宿主的构建阶段取回，所以不需要把十几 MB 的第三方产物放进版本库。
- 运行时文件默认按页面自身的 base 解析，部署在子路径下也能找到；需要指向别处时提前调用 `setAssetBase()`。

发布：

```sh
npm run build:editor
npm publish -w @qirong7777/yuque-editor --access public
```

推一个 `v*` 标签会触发 `.github/workflows/publish.yml`，在 CI 里构建并带 provenance 发布；版本号已经存在于 npm 时这一步会跳过，因此给手工发布过的版本补 tag 不会变红。

## 存储接口

`WorkspaceAdapter` 定义在 `packages/app/src/library/storage/adapter.ts`：

```ts
export interface WorkspaceAdapter {
  load(seed: Library): Promise<Workspace>;
  commit(batch: Batch): Promise<void>;
  close?(): void;
}
```

默认实现是 `createIndexedDBAdapter()`。要换成服务器存储，实现同一个接口即可，`serializeBatch()` 负责把变更集转成可 JSON 传输的结构：

```ts
import { serializeBatch, type WorkspaceAdapter } from './library/storage';

export const remoteAdapter: WorkspaceAdapter = {
  async load(seed) {
    const data = await fetch('/api/workspace').then(r => r.json());
    // 还原成 Workspace：libraries 与 histories 是 Map。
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

`Batch` 的内容都是纯数据：条目插入、补丁与删除，知识库补丁（`activeId`、折叠增删、重排），模板、版本与当前库。服务端按同样语义落库即可，`applyBookPatch()` 是这组语义的参考实现。

应用入口只需换一行：

```tsx
const [adapter] = useState(() => createIndexedDBAdapter());
const store = useLibrary(seed, adapter, clearDocumentChat);
```

## 离线是怎么做到的

`prepare-lake.mjs` 只请求五个固定地址，逐个校验 SHA-256，再把样式和脚本里引用的路径改写成本地路径。

只搬文件还不够。代码块会再加载 CodeMirror，公式要加载 KaTeX，工具栏图标另有入口；`mhchem` 注册命令时要求 KaTeX 已就绪，两者必须按顺序写进同一个 `math.js`。`index.html` 里的 CSP 把 `script-src`、`font-src` 等限制在 `'self'`，任何漏网的脚本、样式或字体请求都会直接失败——第一版「断网后公式卡片打不开」就是这样发现的。

`packages/app/public/lake/` 不进版本库：体积大，且属于第三方产物。仓库里只有版本号和校验和，安装时重新取回。

## 部署

`.github/workflows/deploy.yml` 在推送 `main` 时执行：`npm ci`（顺带准备 Lake）→ 构建两个包 → 上传 `packages/app/dist` → 由 Pages 发布。

子路径由 `VITE_BASE` 控制，工作流里是 `/yuque-editor/`，本地构建默认 `/`。`index.html`、Lake 运行时、图标和封面图都跟着这个前缀走。

## 数据与隐私

- 默认实现把文档、附件、目录顺序、历史版本和 AI 对话写进当前浏览器、当前站点的 IndexedDB。
- 换成远程 adapter 后，写入位置由你的服务端决定，界面不用改。
- AI 的 API Key 只存在 `sessionStorage`，关闭标签页即失效；请求由浏览器直接发往你填写的地址，不经过任何中转。

## 已知限制

- IndexedDB 绑定 origin：`127.0.0.1:5173`、`localhost:5173` 和线上站点互不相通。
- 没有账号体系与同步功能，导出 Lake 或 Markdown 是目前唯一的迁移方式。
- Lake 固定为 1.71.0。升级需要同时更新资源清单和 `packages/editor/src/editor/lake.ts` 里的适配代码。
- 编辑器包要求 React 18，且必须由宿主提供 Lake 资源目录。

## 仓库结构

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
docs/                         README 用图
blogs/                        开发手记
```

## 开发手记

- [让第一张公式卡片也能离线打开](blogs/01-offline-lake.md) —— 顺着一次插入操作，找出代码块、公式和图标各自的加载入口。
- [左边找文档，右边找章节](blogs/02-library-and-outline.md) —— 目录树与大纲的两种层级，以及跨库移动时的事务边界。
- [把代码块拉到 173 像素，再按一次撤销](blogs/03-block-drag-and-undo.md) —— 模型恢复了高度，屏幕却没有，问题出在第二次写入。
- [AI 写完时，怎样找回刚才选中的那句话？](blogs/04-ai-selection.md) —— 用节点 ID 和结构路径记录选区，写回前重新校验原文。

## 参考

- [React 封装 yuque-rich-text](https://github.com/Entity-Now/yuque-rich-text)：运行时版本取自其页面模板。
- [语雀官方浏览器扩展](https://github.com/yuque/yuque-chrome-extension)：Lake 接入方式与[资源准备脚本](https://github.com/yuque/yuque-chrome-extension/blob/main/scripts/preset-editor.js)的参考。
- 示例封面：[植物摄影](https://images.unsplash.com/photo-1518531933037-91b2f5f229cc)、[Instrument Serif](https://github.com/google/fonts/tree/main/ofl/instrumentserif)、[语雀标识](https://github.com/yuque/yuque-chrome-extension/blob/main/src/assets/svg/yuque-logo.svg)。

## 许可证

本仓库的源代码以 [MIT](LICENSE) 许可发布。语雀 Lake 运行时、图标、字体及其他第三方资源由各自权利方提供，不在本许可证覆盖范围内。
