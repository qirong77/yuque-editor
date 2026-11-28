import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { TextArea } from '../ui/TextField';
import { CalendarDays } from 'lucide-react';
import YuqueIcon from '../ui/YuqueIcon';
import { lakeOptions, loadLake, renderMarkdown, type Lake, type LakeFormat } from './lake';
import { connectOutline, fitsOutline, outlinePreference } from './outline';
import type { EditorDocument } from '../types';
import type { ContextScope, EditorSnapshot, InlineOrigin, WriteOptions, WriteTarget, WritingContext } from '../types';
import { bookmarkRange, insertReply, quoteSelection } from './writing';
import { trackSelection } from './selectionTool';
import BlockTools from './BlockTools';
import './tableControls.css';

export interface EditorHandle {
  waitForAssets(): Promise<boolean>;
  exportContent(format: LakeFormat): Promise<string | undefined>;
  commit(): void;
  toggleOutline(): void;
  getContext(scope: ContextScope): WritingContext | null;
  /** Read the open document: title, Markdown body, outline, selection and caret. */
  snapshot(): EditorSnapshot | null;
  /** Write a reply at `target`. `markdown` turns it into real Lake blocks. */
  applyReply(text: string, target: WriteTarget, context: WritingContext, options?: WriteOptions): Promise<void>;
}
export type Props = {
  entry: EditorDocument; reading: boolean; onOutline: (pinned: boolean | null) => void;
  onSelection: (selected: boolean) => void;
  onNotice: (message: string) => void;
  onInlineAI: (origin: InlineOrigin) => void;
  save: (id: string, body: string, format: EditorDocument['format']) => void;
  rename: (id: string, name: string) => void; onWordCount: (count: number) => void; onAssetState: (pending: boolean) => void;
};

function ModifyTitle({ entry, rename, disabled, onEnter }: { entry: EditorDocument; rename: Props['rename']; disabled: boolean; onEnter: () => void }) {
  const [text, setText] = useState(entry.title);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (field.current !== document.activeElement) setText(entry.title); }, [entry.title]);
  useLayoutEffect(() => {
    if (!field.current) return;
    const input = field.current;
    const resize = () => { input.style.height = '0'; input.style.height = `${input.scrollHeight}px`; };
    resize();
    const observer = new ResizeObserver(resize);
    if (input.parentElement) observer.observe(input.parentElement, { box: 'border-box' });
    return () => observer.disconnect();
  }, [text]);
  return <TextArea plain className="document-title" aria-label="文档标题" ref={field} rows={1} readOnly={disabled} value={text} placeholder="未命名文档"
    onChange={event => { const title = event.target.value.replace(/\n/g, ' '); setText(title); if (title.trim()) rename(entry.id, title); }}
    onBlur={() => { const value = text.trim() || '未命名文档'; setText(value); rename(entry.id, value); }}
    onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); if (!disabled) onEnter(); } }} />;
}

const DocumentEditor = forwardRef<EditorHandle, Props>(function DocumentEditor(props, ref) {
  const { entry, reading } = props;
  const toolbar = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const api = useRef<Lake | null>(null);
  const selection = useRef<Range | null>(null);
  const caret = useRef<string | null>(null);
  const selectionTool = useRef<HTMLButtonElement>(null);
  const modified = useRef(false);
  const pendingAssets = useRef(false);
  const waiters = useRef(new Set<(completed: boolean) => void>());
  const latest = useRef(props);
  latest.current = props;
  const outline = useRef<ReturnType<typeof connectOutline>>();
  const [ready, setReady] = useState(false);
  const [issue, setIssue] = useState('');
  const [retry, setRetry] = useState(0);

  const commit = useCallback(() => {
    if (!modified.current || !api.current) return;
    const { entry: doc, save } = latest.current;
    if (api.current.canGetDocument?.() === false) {
      if (!pendingAssets.current) latest.current.onAssetState(true);
      pendingAssets.current = true;
      return;
    }
    const value = api.current.getDocument('text/lake', { includeMeta: true });
    save(doc.id, value, 'lake');
    modified.current = false;
    if (pendingAssets.current) {
      pendingAssets.current = false;
      latest.current.onAssetState(false);
      waiters.current.forEach(finish => finish(true)); waiters.current.clear();
    }
  }, []);
  const waitForAssets = useCallback(async () => {
    commit();
    return pendingAssets.current ? new Promise<boolean>(resolve => waiters.current.add(resolve)) : true;
  }, [commit]);
  useImperativeHandle(ref, () => ({
    commit, waitForAssets, toggleOutline: () => outline.current?.toggle(),
    async exportContent(format) {
      if (!await waitForAssets()) return undefined;
      return api.current?.getDocument(format, { includeMeta: true });
    },
    getContext(scope) {
      const editor = api.current, doc = latest.current.entry;
      if (!editor) return null;
      if (scope === 'selection') {
        const range = selection.current;
        return range && host.current?.contains(range.commonAncestorContainer) ? quoteSelection(editor, range, doc) : null;
      }
      return { scope, docId: doc.id, title: doc.title, text: scope === 'document' ? editor.getDocument('text/plain') : '' };
    },
    snapshot() {
      const editor = api.current, doc = latest.current.entry;
      if (!editor) return null;
      const html = editor.getDocument('text/html');
      const parsed = new DOMParser().parseFromString(html, 'text/html');
      const outline = Array.from(parsed.querySelectorAll('h1,h2,h3,h4,h5,h6'))
        .map(heading => ({ level: Number(heading.tagName.slice(1)), text: (heading.textContent ?? '').trim() }))
        .filter(item => item.text);
      const range = selection.current;
      const quoted = range && host.current?.contains(range.commonAncestorContainer) ? quoteSelection(editor, range, doc) : null;
      const count = Number(editor.queryCommandValue?.('wordCount'));
      return {
        docId: doc.id, title: doc.title,
        // Markdown keeps headings, lists, fenced code and tables that plain text drops.
        text: editor.getDocument('text/markdown') || editor.getDocument('text/plain'),
        words: Number.isFinite(count) ? count : (editor.getDocument('text/plain').replace(/\s+/g, '').length),
        outline,
        selection: quoted ? { text: quoted.text, bookmark: quoted.bookmark } : null,
        caret: caret.current,
        reading: latest.current.reading,
        updatedAt: doc.updatedAt,
      };
    },
    async applyReply(text, target, context, options) {
      const editor = api.current;
      if (!await waitForAssets() || !editor || api.current !== editor || latest.current.entry.id !== context.docId) throw new Error('请在生成这条回复的文档中写入');
      const body = host.current?.querySelector<HTMLElement>('.ne-engine[contenteditable="true"]');
      if (!body) throw new Error('切换到编辑模式后即可写入回复');
      const html = options?.markdown ? await renderMarkdown(text) : undefined;
      insertReply(editor, body, text, target, context, latest.current.entry.updatedAt, html);
      modified.current = true;
      commit();
    },
  }), [commit, waitForAssets]);

  useLayoutEffect(() => {
    const root = host.current!;
    const controls = toolbar.current!;
    const scroll = scroller.current!;
    let stopTracking: (() => void) | undefined;
    let stopCaret: (() => void) | undefined;
    let disposed = false;
    let instance: Lake | undefined;
    let queued = false;
    setReady(false); setIssue('');
    loadLake().then(runtime => {
      if (disposed) return;
      const { entry: doc } = latest.current;
      const options = lakeOptions(controls, scroll, { pinned: fitsOutline(scroll) && outlinePreference() });
      instance = (reading ? runtime.createOpenViewer : runtime.createOpenEditor)(root, options);
      const editor = instance;
      api.current = editor;
      const updateInfo = () => {
        const count = Number(editor.queryCommandValue?.('wordCount'));
        latest.current.onWordCount(Number.isFinite(count) ? count : (root.querySelector('.lake-content')?.textContent?.replace(/\s+/g, '').length ?? 0));
      };
      editor.setDocument(doc.content && doc.format === 'html' ? 'text/html' : 'text/lake', doc.content || '<p></p>');
      outline.current = connectOutline(root, scroll, pinned => latest.current.onOutline(pinned));
      editor.on('visitLink', url => {
        const link = new URL(url, location.href);
        if (['https:', 'http:', 'mailto:', 'tel:'].includes(link.protocol)) window.open(link.href, '_blank', 'noopener,noreferrer');
      });
      if (!reading) {
        editor.on('contentchange', () => {
          if (disposed) return;
          modified.current = true;
          if (queued) return;
          queued = true;
          queueMicrotask(() => { queued = false; if (!disposed) { commit(); updateInfo(); } });
        });
        // Establish Lake's initial selection so the toolbar is usable before the first click.
        const focused = document.activeElement;
        if (!focused?.matches('input, textarea')) editor.execCommand('focus', 'start');
        const engine = root.querySelector<HTMLElement>('.ne-engine');
        if (engine && selectionTool.current) stopTracking = trackSelection(engine, scroll, selectionTool.current, range => {
          const hadSelection = !!selection.current;
          selection.current = range;
          if (hadSelection !== !!selection.current) latest.current.onSelection(!!selection.current);
        });
        // Remember the caret even after it leaves the editor (focus moves to the
        // assistant panel), so "insert at cursor" knows where to write.
        if (engine) {
          const readCaret = () => {
            if (disposed) return;
            const current = window.getSelection();
            if (!current?.rangeCount || !current.isCollapsed) return;
            const range = current.getRangeAt(0);
            if (!engine.contains(range.startContainer)) return;
            caret.current = bookmarkRange(editor, range, latest.current.entry) ?? caret.current;
          };
          document.addEventListener('selectionchange', readCaret);
          stopCaret = () => document.removeEventListener('selectionchange', readCaret);
          readCaret();
        }
        controls.querySelector('.ne-ui-toolbar-insert-card')?.setAttribute('aria-label', '插入内容');
        engine?.setAttribute('role', 'textbox');
        engine?.setAttribute('aria-label', '文档正文');
        engine?.setAttribute('aria-multiline', 'true');
      }
      updateInfo();
      scroll.scrollTop = 0;
      setReady(true);
    }).catch(error => { if (!disposed) setIssue(error instanceof Error ? error.message : '文档打开失败'); });
    window.addEventListener('pagehide', commit);
    return () => {
      stopCaret?.(); stopCaret = undefined;
      window.removeEventListener('pagehide', commit);
      stopTracking?.(); selection.current = null; caret.current = null; latest.current.onSelection(false);
      outline.current?.destroy(); outline.current = undefined;
      commit(); disposed = true; api.current = null;
      waiters.current.forEach(finish => finish(false)); waiters.current.clear();
      if (pendingAssets.current) { pendingAssets.current = false; latest.current.onAssetState(false); }
      instance?.destroy();
      controls.replaceChildren(); root.replaceChildren();
    };
  }, [reading, retry, commit]);

  const date = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' }).format(entry.updatedAt);
  return <>
    <div className="format-bar" hidden={reading}>
      <div className="format-host" ref={toolbar} aria-label="格式工具栏" />
    </div>
    <div className="document-area">
      <div className="document-scroll" ref={scroller}>
        <article className="document-page" aria-label="当前文档" data-font={entry.settings?.font} data-width={entry.settings?.width}
          data-line-height={entry.settings?.lineHeight} style={{ '--doc-font-size': `${entry.settings?.fontSize ?? 16}px` } as CSSProperties}>
          <div className="document-front">
            <ModifyTitle entry={entry} rename={props.rename} disabled={reading} onEnter={() => api.current?.execCommand('focus', 'start')} />
            {entry.settings?.showMeta !== false && <div className="document-meta"><span><YuqueIcon name="document" size={14} />本地文档</span><i /><span><CalendarDays size={13} />更新于 {date}</span></div>}
          </div>
          <div className={`lake-body ${reading ? 'lake-view' : ''}`} ref={host} />
          {!ready && !issue && <div className="editor-skeleton" aria-label="打开文档中"><i /><i /><i /></div>}
          {issue && <div className="workspace-error" role="alert">{issue}<button onClick={() => setRetry(n => n + 1)}>重试</button></div>}
        </article>
      </div>
      {!reading && ready && api.current && scroller.current && <BlockTools editor={api.current} scroll={scroller.current} onNotice={props.onNotice} />}
    </div>
    {!reading && <button type="button" className="selection-ai-entry" ref={selectionTool} hidden aria-label="选区 AI 助手" data-tooltip="语雀AI助手" aria-haspopup="dialog"
      onPointerDown={event => event.preventDefault()} onClick={() => {
        const range = selection.current?.cloneRange();
        if (!range || !api.current || !scroller.current) return;
        const context = quoteSelection(api.current, range, entry);
        if (context) props.onInlineAI({ context, range, scroll: scroller.current });
      }}><span aria-hidden="true">AI</span></button>}
  </>;
});
export default DocumentEditor;
