# 语雀本地编辑器

用 React 和语雀 Lake 1.71.0 搭建的本地知识库。左侧目录管理文档，中央是 Lake 编辑器，右侧大纲跟随当前文档的标题和滚动位置。

## 运行

使用 Node.js 22 和 npm，在项目根目录运行：

```sh
npm install
npm run dev
```

打开终端显示的本机地址，默认是 `http://127.0.0.1:5173`。首次安装会从公开 CDN 下载并校验固定版本的 Lake，把编辑器、图标、字体、CodeMirror 和 KaTeX 准备到 `public/lake/`。准备完毕后，启动、编辑、保存和导出均可断开外网使用。若要恢复缺失的编辑器资源，运行 `npm run prepare:lake`。

`npm run build` 执行 TypeScript 检查并生成 `dist/`。可以把整份 `dist/` 放在本地静态服务器的根路径下运行。

## 编辑与存储

- 点击左上角的知识库名称切换、新建知识库，或编辑名称和图标。旧版的文档和目录会沿用到「产品设计手册」，每个库分别记住上次打开的文档和折叠的分组。
- 点击搜索框旁的 `+` 新建文档或分组，也可以悬停在目录条目上新建、重命名和删除。拖到条目上、下边缘可排序，拖到分组中央可移入。目录头可以切换「全部文档」、定位当前文档或折叠全部分组。拖动目录右边缘可以调整宽度。
- 点击「搜索」或按 `⌘J`（Windows 和 Linux 为 `Ctrl+J`）可按本地文档标题或路径查找，用方向键选择，回车打开。
- 点击标题或正文即可编辑。工具栏提供标题、字体样式、颜色、对齐、列表、待办、链接、撤销和重做。点击「插入」，或在空段落输入 `/`，可添加本地图片、附件、表格、代码块、公式等内容。
- 移到正文块上，拖动左侧六点按钮可调整顺序，点击可复制、剪切、删除或在下方添加段落。代码块底部的灰色手柄可调高。表格顶部和左侧的操作条可选列、选行，拖动选中后的六点手柄可换序，拖动分隔边缘可调整列宽和行高。
- 编辑和阅读都使用 Lake 原生大纲。点击标题跳转，滚动正文时大纲会跟随。标题旁的箭头折叠子级，大纲标题旁可以全部折叠或收起大纲。收起后的短线表示标题层级，悬停可临时展开，点击显示按钮可重新固定。
- 文档和附件按文档保存在当前浏览器、当前站点的 IndexedDB 中。目录顺序、折叠状态和上次打开的文档会随刷新恢复。清除站点数据会删除本地知识库，更换浏览器或本机地址会使用独立的存储空间。
- 右上角 `···` 支持导入 Markdown、HTML、纯文本和 Lake。导出支持 Markdown、HTML 和 Lake。保留可编辑卡片、公式和本地附件时，选择「导出 Lake 原文」。
- 点击右上角的侧栏图标，在「操作与信息」查看文档资料、关联文档、跨库复制或移动。「另存为模板」后可在任一知识库的 `+` 菜单中从模板新建。「查看历史版本」可保存、预览和恢复版本，每篇保留最近 24 个版本。「样式设置」会同时应用到当前文档的编辑和阅读视图。

## AI 助手

点击右上角「AI → 模型设置」，选择 **Responses** 或 **Chat Completions**，填写服务地址、模型名和 API Key。DeepSeek 可选 Responses，地址填 `https://api.deepseek.com`，模型填 `deepseek-flash`。浏览器直接访问所配置的服务，API Key 保存在当前标签页的会话存储中。

问答和写作都可以选择「不引用」「选中文字」或「当前文档」。点击发送后，助手会将问题、该文档的对话历史和所选引用发给模型，每次引用最多 4,000 个字符。写作回复支持替换发送时的选区或追加到文末，写入后可以用编辑器的撤销、重做。对话记录按文档保存在当前浏览器。

在正文中选中文字，点击选区左上方的绿色 **AI** 按钮，可直接在原文旁提问，或选择精简、丰富内容、调整口吻、整理、翻译和续写。回复会在选区旁流式显示，可替换原文或插入选区之后，也可在右侧对话中继续。按 `Esc` 可收起提问栏。

## 实现与参照

- `src/editor/` 接入 Lake 的编辑器、只读渲染器、工具栏、标题模型和本地文件读取。运行时版本取自第三方 React 封装，资源预备方式参考官方浏览器扩展。[React 封装](https://github.com/Entity-Now/yuque-rich-text) · [官方扩展中的 Lake 接入](https://github.com/yuque/yuque-chrome-extension/tree/main/src/components/lake-editor) · [官方扩展的资源准备脚本](https://github.com/yuque/yuque-chrome-extension/blob/main/scripts/preset-editor.js)
- `src/library/` 实现目录树、搜索、拖拽和 IndexedDB。`src/App.tsx` 负责工作区布局和本地导入导出。左侧目录和右侧大纲的位置及交互参照了语雀知识库文档的阅读态和编辑态。[语雀公开仓库](https://github.com/yuque)
- 「产品设计手册」是可修改的示例知识库。封面以植物摄影和 Instrument Serif 排字制作，语雀标识取自官方扩展。[封面摄影](https://images.unsplash.com/photo-1518531933037-91b2f5f229cc) · [Instrument Serif](https://github.com/google/fonts/tree/main/ofl/instrumentserif) · [标识来源](https://github.com/yuque/yuque-chrome-extension/blob/main/src/assets/svg/yuque-logo.svg)

## 开发手记

- [让第一张公式卡片也能离线打开](blogs/01-offline-lake.md)
- [左边找文档，右边找章节](blogs/02-library-and-outline.md)
- [把代码块拉到 173 像素，再按一次撤销](blogs/03-block-drag-and-undo.md)
- [AI 写完时，怎样找回刚才选中的那句话？](blogs/04-ai-selection.md)
