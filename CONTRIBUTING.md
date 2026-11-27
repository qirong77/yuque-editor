# 参与开发

感谢愿意一起改这个项目。它是一个纯前端的本地应用：React 负责工作区，Lake 负责正文，IndexedDB 负责存储，没有服务端。

## 本地运行

```sh
npm install
npm run dev
```

`npm install` 会顺带把固定版本的 Lake 运行时准备到 `public/lake/`。如果资源缺失，单独运行 `npm run prepare:lake`。

## 提交前

- 运行 `npm run build`，它包含 TypeScript 检查；当前没有自动化测试，构建通过是最低要求。
- 手动过一遍受影响的操作：新建、编辑、刷新、导出。涉及正文的改动，再检查一次断网情况（DevTools → Network → Offline）。
- 不要提交 `public/lake/`、`node_modules/` 或 `dist/`。

## 代码约定

- 函数组件与 hooks，状态尽量留在使用它的组件里。
- 界面文案为中文，标点用中文全角；优先写清楚「做什么」，而不是「注意」。
- 涉及 Lake 的改动集中在 `src/editor/`，需要迁就它的 DOM 与选区模型，注释里写明原因。
- 新增的远程资源请求必须先过 CSP，并在 `scripts/prepare-lake.mjs` 里登记版本与校验和。

## 报告问题

请附上：操作系统与浏览器版本、复现步骤、期望结果，以及控制台报错。涉及具体文档格式时，可以导出一份 `.lake` 文件作为最小复现。
