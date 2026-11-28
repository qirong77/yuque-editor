# @qirong7777/yuque-editor

把语雀的 Lake 编辑器封装成一个 React 组件：运行时从本地加载，不假设任何存储，也不假设任何后端。

`@qirong7777/yuque-editor` 只负责「编辑一篇文档」——工具栏、大纲、块拖动、表格控制、公式、代码块、图片上传回调都在里面。它不知道知识库、目录或 IndexedDB，内容通过 props 进出。数据放哪里由你决定：IndexedDB、REST API、GraphQL、本地文件都可以。

> 这是 [yuque-editor](https://github.com/qirong77/yuque-editor) 仓库里的编辑器包。仓库里还有一个完整的本地知识库应用，用它搭出来。

## 安装

```bash
npm install @qirong7777/yuque-editor react react-dom
```

`react` / `react-dom` 是 peer 依赖，需要 18.3 或以上。

## 一、准备 Lake 运行时

编辑器依赖语雀的 Lake UMD 运行时（`doc.js`、图标、CodeMirror、KaTeX）。这些文件不进 npm 包，也不需要 CDN，用附带的命令下载到你的站点资源目录：

```bash
npx yuque-prepare-lake --out public/lake
```

它会做三件事：

- 把运行时下载到 `public/lake/`，带 SHA-256 校验，缓存到 `node_modules/.cache/yuque-lake`
- 把图标 sprite `yuque-icons.svg` 放到 `public/`（与 `lake/` 同级，因为组件通过 `assetUrl('yuque-icons.svg')` 引用它）
- 生成 `public/lake/manifest.json`，重复执行时命中缓存直接跳过

建议挂到 `postinstall`，这样每次安装后资源都是就绪的：

```json
{
  "scripts": {
    "postinstall": "yuque-prepare-lake --out public/lake"
  }
}
```

## 二、挂载编辑器

```tsx
import { useRef, useState } from 'react';
import DocumentEditor, { setAssetBase, type EditorHandle, type EditorDocument } from '@qirong7777/yuque-editor';
import '@qirong7777/yuque-editor/style.css';

// 资源不在站点根目录时（比如部署在 /app/ 子路径）先指定基址。
// 用 Vite 时通常不用调，默认会取 import.meta.env.BASE_URL。
setAssetBase('/');

export function Page() {
  const ref = useRef<EditorHandle>(null);
  const [doc, setDoc] = useState<EditorDocument>({
    id: 'doc-1',
    title: '未命名文档',
    content: '',
    format: 'lake',
    updatedAt: Date.now(),
  });

  return (
    <DocumentEditor
      ref={ref}
      entry={doc}
      reading={false}
      save={(id, body, format) => {
        // 内容在这里交给你：写 IndexedDB、PATCH 到服务端，随便。
        setDoc(prev => ({ ...prev, content: body, format, updatedAt: Date.now() }));
      }}
      rename={(id, title) => setDoc(prev => ({ ...prev, title }))}
      onOutline={pinned => console.log('大纲固定状态', pinned)}
      onSelection={active => console.log('是否有选区', active)}
      onNotice={message => console.log(message)}
      onInlineAI={origin => console.log('划词 AI 的插入点', origin)}
      onWordCount={count => console.log('字数', count)}
      onAssetState={pending => console.log('资源是否仍在加载', pending)}
    />
  );
}
```

`save` 是防抖后的提交回调，编辑过程中不会每敲一个字就触发一次。

## Props

| 属性 | 类型 | 说明 |
| --- | --- | --- |
| `entry` | `EditorDocument` | 当前文档。`format` 为 `'lake'` 或 `'html'` |
| `reading` | `boolean` | 阅读态：只读渲染，不挂工具栏 |
| `save` | `(id, body, format) => void` | 内容提交。内容始终以 Lake 格式回传 |
| `rename` | `(id, title) => void` | 标题变更 |
| `onOutline` | `(pinned: boolean \| null) => void` | 大纲显隐变化 |
| `onSelection` | `(active: boolean) => void` | 选区变化，用来显示/隐藏悬浮工具 |
| `onNotice` | `(message: string) => void` | 提示信息（如复制失败、资源缺失） |
| `onInlineAI` | `(origin: InlineOrigin) => void` | 划词后请求 AI 写作时的插入点与上下文 |
| `onWordCount` | `(count: number) => void` | 字数统计 |
| `onAssetState` | `(pending: boolean) => void` | 运行时资源加载状态 |

## 命令式接口

通过 `ref` 拿到 `EditorHandle`：

| 方法 | 说明 |
| --- | --- |
| `waitForAssets()` | 等待运行时与图片资源就绪，返回 `Promise<boolean>` |
| `exportContent(format)` | 按 `text/html` / `text/lake` / `text/markdown` / `text/plain` 导出 |
| `commit()` | 立即提交当前未保存的修改 |
| `toggleOutline()` | 切换大纲 |
| `getContext(scope)` | 取选区/文档的写作上下文，交给 AI 用 |
| `snapshot()` | 读当前文档：标题、Markdown 正文、字数、大纲、选区与光标 |
| `applyReply(text, target, context, options?)` | 把 AI 结果写回文档，见下表 |

`snapshot()` 返回 `EditorSnapshot`，适合交给 AI 做「当前文档」上下文：`text` 是 Markdown
（标题、列表、代码围栏和表格都在），`outline` 是标题大纲，`selection` / `caret` 是可直接
传回 `applyReply` 的定位书签。

`applyReply` 的落点：

| `target` | 写入位置 | 需要的上下文 |
| --- | --- | --- |
| `replace` | 替换发送时的选区 | `context.bookmark` |
| `after` | 在选区之后插入 | `context.bookmark` |
| `cursor` | 插入到文档里最后一次光标位置 | `context.bookmark` 传 `snapshot().caret` |
| `append` | 作为新块追加到文末 | 无 |
| `start` | 作为新块插入到文首 | 无 |
| `document` | 替换整篇正文 | 无 |

`options.markdown` 为 `true` 时，文本按 Markdown 渲染成真正的 Lake 块（标题、列表、代码卡片、
表格），而不是一行行纯文本。写回是一次 Lake paste，因此可以撤销。

```tsx
const snapshot = ref.current?.snapshot();
await ref.current?.applyReply('## 结论\n\n- 第一点', 'append', context, { markdown: true });
```

## 导出

| 路径 | 内容 |
| --- | --- |
| `@qirong7777/yuque-editor` | `DocumentEditor`、`ManualCopy`、`loadLake`、`lakeOptions`、`assetUrl`、`setAssetBase` 与全部类型 |
| `@qirong7777/yuque-editor/ui` | 界面原语：`TextInput`、`TextArea`、`Select`、`Dialog`、`Tooltip`、`YuqueIcon` 等 |
| `@qirong7777/yuque-editor/style.css` | 编辑器样式（含表格控制、块工具） |
| `@qirong7777/yuque-editor/prepare-lake` | 资源准备脚本本体 |

## 需要知道的事

- **只在浏览器里跑**。它直接操作 DOM 和 `document`，不能服务端渲染编辑器本体。
- **图片走本地文件**。默认只接受同源图片或 `File`，不做跨域外链中转。
- **没有存储、没有 AI、没有目录**。这些属于宿主应用；本仓库的完整应用是一个参考实现。
- **Lake 运行时版权归语雀**。这个包里不包含 Lake 的代码，只包含加载与封装逻辑；`prepare-lake` 从语雀使用的官方 CDN 下载运行时。

## 许可证

MIT，见 [LICENSE](./LICENSE)。上面提到的第三方运行时资源不受此许可约束。
