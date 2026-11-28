import React from 'react';
import ReactDOM from 'react-dom';

export type LakeFormat = 'text/html' | 'text/lake' | 'text/markdown' | 'text/plain';
export type LakeNode = {
  id: string; parentNode: LakeNode | null; offset: number; childCount: number; dataLength: number;
  getPath(): number[]; isRootNode(): boolean; isTextNode(): boolean;
};
export type LakePoint = { node: LakeNode; offset: number };
export type LakeRange = { start: LakePoint; end: LakePoint };
export interface LakeJob {
  insertBefore(parent: LakeNode, node: LakeNode, reference: LakeNode): void;
  insertAfter(parent: LakeNode, node: LakeNode, reference: LakeNode): void;
  createElement(name: string): LakeNode;
  removeChild(parent: LakeNode, node: LakeNode): void;
  newPosition(node: LakeNode, offset: number): LakePoint;
  newRange(start: LakePoint): LakeRange;
  setSelection(ranges: LakeRange[]): void;
}
export interface Lake {
  engine: {
    transformDOMRange(range: Range): LakeRange | null;
    modelRangeToViewRange(range: LakeRange): unknown;
    viewRangeToDOMRange(range: unknown): Range;
  };
  kernel: {
    document: { getNodeById(id: string): LakeNode | null; getNodeByPath(path: number[]): LakeNode | null };
    editing: { newJob(): LakeJob; commitJob(job: LakeJob): void };
    execCommand(name: string, ...args: unknown[]): unknown;
  };
  setDocument(format: LakeFormat, content: string): void;
  canGetDocument?(): boolean;
  getDocument(format: LakeFormat, options?: { includeMeta?: boolean }): string;
  execCommand(name: string, ...args: unknown[]): unknown;
  queryCommandValue(name: string): unknown;
  on(name: 'contentchange', callback: () => void): void;
  on(name: 'visitLink', callback: (url: string) => void): void;
  destroy(): void;
}
export interface LakeRuntime {
  createOpenEditor(host: HTMLElement, options: object): Lake;
  createOpenViewer(host: HTMLElement, options: object): Lake;
}
declare global {
  interface Window {
    Doc?: LakeRuntime;
    React: typeof React;
    ReactDOM: typeof ReactDOM;
    KITCHEN_URL: string;
  }
}

// Lake assets are served from the host page. `BASE_URL` is injected by Vite at
// build time (it is `/yuque-editor/` on GitHub Pages); hosts that move the
// assets elsewhere can call `setAssetBase` before mounting the editor.
const env = (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env;

// A published ES module runs as plain ESM: `import.meta.env` is a Vite-only
// construct and is simply absent there. The document's own base is then the
// best guess, because it already carries the sub-path the page is served from.
function documentBase(): string {
  if (typeof document === 'undefined') return '/';
  try { return new URL('.', document.baseURI).pathname; } catch { return '/'; }
}

let assetBase = env?.BASE_URL ?? documentBase();

export function setAssetBase(base: string) {
  assetBase = base.endsWith('/') ? base : `${base}/`;
}

export function assetUrl(path: string) {
  return `${assetBase}${path.replace(/^\/+/, '')}`;
}

let pending: Promise<LakeRuntime> | undefined;
export function loadLake(): Promise<LakeRuntime> {
  if (window.Doc) return Promise.resolve(window.Doc);
  if (pending) return pending;
  window.React = React;
  window.ReactDOM = ReactDOM;
  window.KITCHEN_URL = assetUrl('lake/icons.js');
  // Lake ships its own antd + document stylesheets. A host page may already link
  // them (the bundled app does); anything else gets them injected here, so a new
  // consumer never has to know that two more files are part of the runtime.
  const styles = Promise.all([styleSheet('lake/ant.css'), styleSheet('lake/doc.css')]);
  const runtime = new Promise<LakeRuntime>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = assetUrl('lake/doc.js');
    const fail = () => { pending = undefined; script.remove(); reject(new Error('编辑器资源加载失败，请检查本地 Lake 资源。')); };
    script.onerror = fail;
    script.onload = () => window.Doc ? resolve(window.Doc) : fail();
    document.head.appendChild(script);
  });
  pending = Promise.all([runtime, styles]).then(([lake]) => lake);
  return pending;
}

// Resolves on load, on error and on a deadline: a missing stylesheet must never
// keep the editor from mounting, it only makes it look wrong.
function styleSheet(name: string) {
  return new Promise<void>(resolve => {
    const href = assetUrl(name);
    const absolute = new URL(href, location.href).href;
    const linked = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))
      .some(link => link.href === absolute);
    if (linked) return resolve();
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.lakeRuntime = 'true';
    link.onload = () => resolve();
    link.onerror = () => resolve();
    document.head.appendChild(link);
    setTimeout(resolve, 8000);
  });
}

async function localFile(file: Blob | string) {
  if (typeof file === 'string') {
    if (!file.startsWith('data:') && new URL(file, location.href).origin !== location.origin) throw new Error('请选择本地文件');
    return { url: file, size: 0, filename: '图片' };
  }
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });
  return { url, size: file.size, filename: file instanceof File ? file.name : '图片' };
}

const formats = { type: 'icon', items: ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'unorderedList', 'orderedList', 'taskList', 'link', 'code'] };
const layoutItems = ['quote', 'hr', 'alert', { name: 'columns', childMenus: ['columns2', 'columns3', 'columns4'] }, 'collapse'];
const insertPanel = (nested: boolean) => ({
  searchPlaceholder: '搜索可插入的内容', groups: [
    formats,
    { title: '基础', name: 'group-base', type: 'column', items: nested ? ['image', 'label'] : ['image', { name: 'table', allowSelector: true }, 'file', 'label'] },
    { title: '布局和样式', name: 'group-layout', type: 'normal', items: nested ? ['quote', 'hr', 'alert'] : layoutItems },
    { title: '程序员', name: 'group-code', type: 'normal', items: nested ? ['math'] : ['codeblock', 'math'] },
    { title: '小工具', name: 'group-tools', type: 'normal', items: ['dateCard', 'unicodeEmoji'] },
  ],
});

const commonTools = ['cardSelect', '|', 'undo', 'redo', 'formatPainter', 'clearFormat', '|', 'style', 'fontsize', '|', 'bold', 'italic', 'underline', 'strikethrough', 'mixedTextStyle', '|', 'color', 'bgColor'];
const paragraphTools = ['|', 'alignment', 'unorderedList', 'orderedList', 'taskList', '|', 'indent', 'lineHeight', '|', 'link', 'quote', 'hr', 'search'];

export function lakeOptions(toolbar: HTMLElement, scrollNode: HTMLElement, outline?: { pinned: boolean }) {
  return {
    layout: 'adapt', defaultFontsize: 16, placeholder: '输入正文，或输入 / 插入内容',
    scrollNode: () => scrollNode,
    toc: { enable: !!outline, normalView: outline?.pinned, allowAutoPin: false, allowModifyHash: false },
    monitor: { enable: false },
    toolbar: { container: toolbar, agentConfig: {
      default: { items: [...commonTools, ...paragraphTools] },
      table: { items: [...commonTools, 'tableCellBgColor', 'tableBorderVisible', 'tableVerticalAlign', 'tableMergeCell', ...paragraphTools] },
      codeblock: { items: ['codeblock-clear', 'codeblock-bold', 'codeblock-italic', 'codeblock-underline', '|', 'codeblock-color', 'codeblock-background'] },
    } },
    slash: { cardSelect: { general: insertPanel(false), table: insertPanel(true), collapse: insertPanel(true) } },
    image: { createUploadPromise: ({ data }: { data: Blob | string }) => localFile(data), isCaptureImageURL: () => false },
    file: { createUploadPromise: localFile, canPreview: () => false },
    codeblock: { codemirrorURL: assetUrl('lake/codemirror.js') },
    math: { KaTexURL: assetUrl('lake/math.js') },
    link: { protectURL: false, protocols: ['http:', 'https:', 'mailto:', 'tel:'] },
  };
}

/**
 * Render Markdown with Lake itself (the same parser the editor trusts on
 * import) and return the inner HTML. Hosts can paste that HTML to get real
 * Lake blocks — headings, lists, code cards, tables — instead of plain text.
 */
export async function renderMarkdown(markdown: string): Promise<string> {
  if (!markdown.trim()) return '<p><br></p>';
  const runtime = await loadLake();
  const container = document.createElement('div');
  container.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden;';
  document.body.appendChild(container);
  const viewer = runtime.createOpenViewer(container, lakeOptions(document.createElement('div'), container));
  try {
    viewer.setDocument('text/markdown', markdown);
    const html = viewer.getDocument('text/html');
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    return parsed.querySelector('.lake-content')?.innerHTML ?? html;
  } finally {
    viewer.destroy();
    container.remove();
  }
}
