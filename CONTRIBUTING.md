# 参与开发

这是一个纯前端的本地应用，拆成两个 npm workspace 包：`@qirong7777/yuque-editor` 负责 Lake 编辑器，`@yuque-local/app` 负责知识库与存储。没有服务端。

## 本地运行

```sh
npm install   # 安装两个包，并准备 Lake 运行时到 packages/app/public/lake
npm run dev   # 完整应用，http://127.0.0.1:5173
```

## 提交前

- `npm run typecheck`：两个包的 TypeScript 检查。
- `npm run build`：构建编辑器库与应用；构建通过是当前的最低要求。
- 手动过一遍受影响的操作：新建、编辑、刷新、导出。涉及正文的改动，再检查一次断网情况（DevTools → Network → Offline）。
- 不要提交 `packages/*/dist/`、`packages/app/public/lake/` 或 `node_modules/`。

## 分层约定

- `packages/editor` 不引用任何存储实现，也不假设页面结构。新增能力优先通过 props 或 `EditorHandle` 暴露。
- `packages/app` 不直接操作 IndexedDB，所有持久化都走 `WorkspaceAdapter`。
- 变更集 `Batch` 必须保持纯数据：不要往里放函数、DOM 节点或回调。新增字段时同步更新 `serializeBatch()` 与 `applyBookPatch()`。
- 静态资源一律用 `asset()`（应用）或 `assetUrl()`（编辑器）拼接，不要写死 `/lake/...` 这类根路径。
- 新增远程资源前先过 CSP，并在 `packages/editor/scripts/prepare-lake.mjs` 里登记版本与校验和。

## 界面与文案

- 函数组件与 hooks，状态尽量留在使用它的组件里。
- 界面文案为中文，标点用中文全角；优先写清楚「做什么」，而不是「注意」。
- 涉及 Lake 的改动集中在 `packages/editor/src/editor/`，需要迁就它的 DOM 与选区模型，注释里写明原因。

## 报告问题

请附上：操作系统与浏览器版本、复现步骤、期望结果，以及控制台报错。涉及具体文档格式时，可以导出一份 `.lake` 文件作为最小复现。
