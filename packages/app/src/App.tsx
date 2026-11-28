import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, ChevronRight, CircleCheck, Eye, FileCode2, FileUp, HardDrive, ListTree, PanelLeftOpen, PanelRight, Sparkles } from 'lucide-react';
import { YuqueIcon } from '@qirong7777/yuque-editor/ui';
import { ancestorsOf, useLibrary, type Book, type Entry, type TreeEntry } from './library/model';
import { createIndexedDBAdapter } from './library/storage';
import Sidebar from './library/Sidebar';
import BookIcon from './library/BookIcon';
import DocumentEditor, { ManualCopy, lakeOptions, loadLake, type EditorHandle, type LakeFormat } from '@qirong7777/yuque-editor';
import DocumentPanel from './panels/DocumentPanel';
import KnowledgeNetwork from './panels/KnowledgeNetwork';
import AssistantPanel from './ai/AssistantPanel';
import { saveTurns } from './ai/storage';
import type { ContextScope, InlineOrigin, WriteTarget, WritingContext } from './ai/types';
import { seed } from './seed';
import { Tooltip } from '@qirong7777/yuque-editor/ui';
import { asset } from './assets';
import './app.css';

function initialPanel(key: string, minWidth: number) {
  try { const value = localStorage.getItem(`yuque.panel.${key}`); if (value !== null) return value === 'open' && window.innerWidth >= minWidth; } catch { /* Storage may be disabled. */ }
  return window.innerWidth >= minWidth;
}

function usePanel(key: string, minWidth: number) {
  const [open, setOpen] = useState(() => initialPanel(key, minWidth));
  const toggle = useCallback((value: boolean) => {
    setOpen(value);
    try { localStorage.setItem(`yuque.panel.${key}`, value ? 'open' : 'closed'); } catch { /* The current session still works. */ }
  }, [key]);
  return [open, toggle] as const;
}

function download(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name.replace(/[/\\:*?"<>|]/g, '_');
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function clearDocumentChat(id: string) {
  try { saveTurns(id, []); } catch { /* Chat storage may be disabled independently of IndexedDB. */ }
}

async function readImport(file: File): Promise<{ content: string; format: Entry['format'] }> {
  const text = await file.text();
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext === 'lake') return { content: text, format: 'lake' };
  if (ext === 'htm' || ext === 'html') return { content: text, format: 'html' };
  if (!['md', 'markdown', 'txt'].includes(ext ?? '')) throw new Error('请选择 Markdown、HTML、Lake 或纯文本文件');
  // Lake's own reader preserves Markdown lists, tables and heading levels on import.
  const runtime = await loadLake();
  const container = document.createElement('div');
  container.className = 'import-renderer'; document.body.appendChild(container);
  const viewer = runtime.createOpenViewer(container, lakeOptions(document.createElement('div'), container));
  try {
    viewer.setDocument(ext === 'txt' ? 'text/plain' : 'text/markdown', text);
    return { content: viewer.getDocument('text/lake', { includeMeta: true }), format: 'lake' };
  } finally { viewer.destroy(); container.remove(); }
}

function BookHome({ book, entries, onOpen, onCreate }: { book: Book; entries: TreeEntry[]; onOpen: (id: string) => void; onCreate: () => void }) {
  const paths = new Map(entries.filter(entry => entry.parentId).map(entry => [entry.id, ancestorsOf(entries, entry.id).map(parent => parent.title).join(' / ')]));
  const documents = entries.filter(e => e.kind === 'doc');
  return <section className="book-home" aria-label="知识库首页">
    <div className="book-home-heading"><h1><BookIcon icon={book.icon} size={26} />{book.title}</h1><button className="mode-button" onClick={onCreate}><YuqueIcon name="plus" size={15} />新建文档</button></div>
    <h2>全部文档<span>{documents.length}</span></h2>
    <ul>{documents.map(document => <li key={document.id}><button onClick={() => onOpen(document.id)}>
      <YuqueIcon name="document" size={24} /><span>{document.title}</span>{document.parentId && <small>{paths.get(document.id)}</small>}
    </button></li>)}</ul>
    {!documents.length && <p>知识库中还没有文档</p>}
  </section>;
}

export default function App() {
  const [adapter] = useState(() => createIndexedDBAdapter());
  const store = useLibrary(seed, adapter, clearDocumentChat);
  const active = store.active;
  const [directory, setDirectory] = usePanel('directory', 700);
  const [outline, setOutline] = useState<boolean | null>(null);
  const [home, setHome] = useState(false);
  const [reading, setReading] = useState(false);
  const [more, setMore] = useState(false);
  const [drawer, setDrawer] = useState<'info' | 'ai' | null>(null);
  const [graph, setGraph] = useState(false);
  const [revision, setRevision] = useState(0);
  const [hasSelection, setHasSelection] = useState(false);
  const [inline, setInline] = useState<InlineOrigin | null>(null);
  const [words, setWords] = useState(0);
  const [writingAsset, setWritingAsset] = useState(false);
  const [notice, setNotice] = useState('');
  const editor = useRef<EditorHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const previousId = useRef(active?.id);
  const beforeSwitch = useCallback(async () => (await editor.current?.waitForAssets()) ?? true, []);
  const getContext = useCallback((scope: ContextScope) => editor.current?.getContext(scope) ?? null, []);
  const applyReply = useCallback(async (text: string, target: WriteTarget, context: WritingContext) => {
    if (!editor.current) throw new Error('请先打开文档');
    await editor.current.applyReply(text, target, context);
    await store.settleSave();
  }, [store.settleSave]);
  useEffect(() => { void loadLake().catch(() => {}); }, []);
  useEffect(() => {
    if (!inline || typeof Highlight === 'undefined' || !CSS.highlights) return;
    CSS.highlights.set('writing-selection', new Highlight(inline.range));
    return () => { CSS.highlights.delete('writing-selection'); };
  }, [inline]);
  useEffect(() => { document.title = `${home ? store.book.title : active?.title ?? store.book.title} · 语雀本地编辑器`; }, [home, active?.title, store.book.title]);
  useEffect(() => {
    if (previousId.current !== active?.id && window.innerWidth < 700) setDirectory(false);
    previousId.current = active?.id;
    setMore(false);
    setGraph(false);
    setInline(null);
    if (!active) setDrawer(null);
  }, [active?.id]);
  useEffect(() => { if (store.searchRequest) setDirectory(true); }, [store.searchRequest]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.isComposing || event.shiftKey || !event.altKey || !(event.metaKey || event.ctrlKey) || event.code !== 'Comma') return;
      event.preventDefault(); setDirectory(!directory);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [directory, setDirectory]);
  useEffect(() => {
    if (!more) return;
    const close = (event: PointerEvent) => { if (!menu.current?.contains(event.target as Node)) setMore(false); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setMore(false); };
    window.addEventListener('pointerdown', close); window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', key); };
  }, [more]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      if (event.target instanceof Element && event.target.closest('[aria-modal="true"]')) return;
      editor.current?.commit(); store.retrySave();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [store.retrySave]);
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(''), 3500);
    return () => clearTimeout(timeout);
  }, [notice]);

  const exportDoc = async (format: LakeFormat) => {
    setMore(false);
    if (!active) return;
    try {
      let body = await editor.current?.exportContent(format);
      if (body === undefined) throw new Error('请等文档打开后再导出');
      const cover = asset('design-cover.webp');
      const encodedCover = encodeURIComponent(cover);
      if (body.includes(cover) || body.includes(encodedCover)) {
        const response = await fetch(cover);
        if (!response.ok) throw new Error('无法读取文档封面');
        const blob = await response.blob();
        const data = await new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = reject; r.readAsDataURL(blob); });
        body = body.replaceAll(`${location.origin}${cover}`, data).replaceAll(cover, data).replaceAll(encodedCover, encodeURIComponent(data));
      }
      const ext = format === 'text/lake' ? 'lake' : format === 'text/markdown' ? 'md' : 'html';
      if (ext === 'md') body = `# ${active.title}\n\n${body}`;
      if (ext === 'html') {
        const heading = document.createElement('h1'); heading.textContent = active.title;
        body = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>${heading.innerHTML}</title><style>body{max-width:780px;margin:4rem auto;padding:0 1.5rem;font:16px/1.8 system-ui,sans-serif;color:#262626}img{max-width:100%;height:auto}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:7px}pre{white-space:pre-wrap}</style><body>${heading.outerHTML}${body}</body></html>`;
      }
      download(`${active.title}.${ext}`, body, ext === 'html' ? 'text/html;charset=utf-8' : 'text/plain;charset=utf-8');
    } catch (error) { setNotice(error instanceof Error ? error.message : '导出失败'); }
  };
  const importDoc = async (file: File) => {
    try {
      const imported = await readImport(file);
      if (!await beforeSwitch()) return;
      const id = store.create('doc', home ? null : active?.parentId ?? null, file.name.replace(/\.[^.]+$/, '') || '导入的文档');
      if (!id) throw new Error('无法在当前目录新建文档');
      store.saveDocument(id, imported.content, imported.format); setHome(false); setReading(false);
    } catch (error) { setNotice(error instanceof Error ? error.message : '导入失败'); }
  };
  const toggleMode = async () => {
    if (!await beforeSwitch()) return;
    setInline(null);
    if (!reading && drawer === 'ai') setDrawer(null);
    setReading(value => !value);
  };
  const toggleDrawer = async (next: 'info' | 'ai') => {
    setInline(null);
    if (drawer === next) { setDrawer(null); return; }
    if (next === 'ai' && reading) {
      if (!await beforeSwitch()) return;
      setReading(false);
    }
    setMore(false); setDrawer(next);
    if (window.innerWidth < 700) setDirectory(false);
  };
  const showDocument = () => {
    setHome(false);
    if (window.innerWidth < 700) setDirectory(false);
  };
  const openHome = async () => {
    if (!await beforeSwitch()) return;
    setHome(true); setMore(false); setDrawer(null); setInline(null);
    if (window.innerWidth < 700) setDirectory(false);
  };
  const trail = active ? ancestorsOf(store.treeEntries, active.id) : [];
  const visibleDrawer = !home && active ? drawer : null;
  const inlineOrigin = !home && !reading && inline?.context.docId === active?.id ? inline : null;
  const saved = store.saveStatus === 'saved' && !writingAsset;
  const savedLabel = saved ? '已保存到本地' : writingAsset ? '正在写入附件' : '正在保存';
  return <div className="workspace-shell">
    {directory ? <><button className="directory-backdrop" aria-label="关闭文档目录" onClick={() => setDirectory(false)} /><Sidebar store={store} onClose={() => setDirectory(false)} beforeSwitch={beforeSwitch}
      home={home} onHome={openHome} onOpenDocument={showDocument} onBookChange={() => { setReading(false); showDocument(); }} onImport={() => fileInput.current?.click()} /></>
      : <button className="directory-edge-open" data-tooltip="展开目录（⌘⌥,）" aria-label="展开知识库目录" onClick={() => setDirectory(true)}><ChevronRight size={12} /></button>}
    <div className="workspace-main">
    <header className="top-bar">
      <div className="top-leading">
        {!directory && <button className="icon-action show-directory" aria-label="展开目录" data-tooltip="展开目录" onClick={() => setDirectory(true)}><PanelLeftOpen size={17} /></button>}
        <div className="breadcrumbs" aria-label="文档路径"><BookIcon icon={store.book.icon} size={15} /><button onClick={openHome}>{store.book.title}</button>{!home && trail.map(entry => <Fragment key={entry.id}><ChevronRight size={13} /><span title={entry.title}>{entry.title}</span></Fragment>)}{!home && active && <><ChevronRight size={13} /><strong>{active.title}</strong></>}</div>
      </div>
      <div className="top-actions">
        {store.saveStatus === 'error' ? <button className="save-error" data-tooltip={store.error ?? ''} onClick={store.isReady ? store.retrySave : () => location.reload()}><AlertCircle size={15} />{store.isReady ? '保存失败，重试' : '重新打开'}</button> : <span className="save-state" role="status" aria-label={savedLabel}>{saved ? <CircleCheck size={15} /> : <span className="saving-dot" />}{savedLabel}</span>}
        <span className="header-rule" />
        {!home && <button className={`mode-button ${reading ? 'read-mode' : ''}`} onClick={toggleMode} disabled={!active || !store.isReady || writingAsset} data-tooltip={reading ? '返回编辑' : '切换到阅读模式'}>{reading ? <YuqueIcon name="edit" size={15} /> : <Eye size={16} />}{reading ? '编辑' : '阅读'}</button>}
        <div className="more-holder" ref={menu}><button className={`icon-action more-button ${more ? 'pressed' : ''}`} data-tooltip="更多操作" aria-label="更多操作" aria-haspopup="menu" aria-expanded={more} onClick={() => setMore(!more)}><YuqueIcon name="more" size={20} /></button>
          {more && <div className="doc-menu" role="menu">
            <button role="menuitem" onClick={() => { setDirectory(!directory); setMore(false); }}><YuqueIcon name="book" />文档目录{directory && <YuqueIcon name="check" className="end-icon" />}</button>
            <button role="menuitem" disabled={home || !active || outline === null} onClick={() => { editor.current?.toggleOutline(); setMore(false); }}><ListTree />文档大纲{!home && outline && <YuqueIcon name="check" className="end-icon" />}</button>
            <div className="menu-divider" /><button role="menuitem" disabled={!store.isReady} onClick={() => { setMore(false); fileInput.current?.click(); }}><FileUp />导入本地文档</button>
            <button role="menuitem" disabled={home || !active} onClick={() => void exportDoc('text/markdown')}><YuqueIcon name="export" />导出 Markdown</button>
            <button role="menuitem" disabled={home || !active} onClick={() => void exportDoc('text/html')}><FileCode2 />导出 HTML</button>
            <button role="menuitem" disabled={home || !active} onClick={() => void exportDoc('text/lake')}><YuqueIcon name="document" />导出 Lake 原文</button>
          </div>}
        </div>
        {!home && active && <div className="drawer-toggles" aria-label="侧边工具">
          <button aria-label="AI 助手" data-tooltip="AI 助手" aria-pressed={visibleDrawer === 'ai'} onClick={() => void toggleDrawer('ai')}><Sparkles size={16} /><span>AI</span></button>
          <button aria-label="文档侧栏" data-tooltip="操作与信息、样式设置" aria-pressed={visibleDrawer === 'info'} onClick={() => void toggleDrawer('info')}><PanelRight size={17} /></button>
        </div>}
      </div>
    </header>
    <div className={`workspace-content${visibleDrawer ? ` drawer-${visibleDrawer}` : ''}${inlineOrigin ? ' inline-ai-open' : ''}`}>
      <main className="writing-workspace">
        {store.isReady && home ? <BookHome book={store.book} entries={store.treeEntries} onOpen={id => { store.select(id); store.reveal(id); showDocument(); }} onCreate={() => { store.create('doc', null); setReading(false); showDocument(); }} />
          : store.isReady && active ? <DocumentEditor key={`${active.id}:${revision}`} ref={editor} entry={active} reading={reading} onOutline={setOutline} onSelection={setHasSelection} onNotice={setNotice}
            onInlineAI={origin => { setDrawer(null); setMore(false); setInline(origin); }} save={store.saveDocument} rename={store.rename} onWordCount={setWords} onAssetState={setWritingAsset} /> : store.loading ? <div className="page-skeleton" aria-label="打开知识库中"><i /><i /><i /></div> : <div className="empty-workspace"><BookIcon icon={store.book.icon} size={30} /><h1>{store.isReady ? '知识库中还没有文档' : '无法打开本地知识库'}</h1>{store.isReady ? <button onClick={() => { store.create('doc', null); setReading(false); }}><YuqueIcon name="plus" size={16} />新建文档</button> : <><p>{store.error}</p><button onClick={() => location.reload()}>重新打开</button></>}</div>}
        <footer className="status-bar"><span><HardDrive size={13} />本地工作区</span>{!home && active && <span className="word-count">{words.toLocaleString()} 字</span>}</footer>
      </main>
      {visibleDrawer && <button className="drawer-backdrop" aria-label="关闭右侧栏" onClick={() => setDrawer(null)} />}
      {visibleDrawer === 'info' && <aside className="workspace-drawer" aria-label="文档侧栏"><DocumentPanel store={store} words={words} beforeAction={beforeSwitch} onGraph={() => setGraph(true)} onExport={exportDoc}
        onRestored={() => setRevision(value => value + 1)} onDocumentOpen={showDocument} onNotice={setNotice} /></aside>}
      {active && (visibleDrawer === 'ai' || inlineOrigin) && <aside className={inlineOrigin ? 'inline-ai-host' : 'workspace-drawer'} aria-label={inlineOrigin ? '选区写作' : 'AI 对话侧栏'}>
        <AssistantPanel docId={active.id} title={active.title} hasSelection={hasSelection} getContext={getContext} applyReply={applyReply} onNotice={setNotice}
          inline={inlineOrigin} onCloseInline={() => setInline(null)} onShowSide={() => { setInline(null); setDrawer('ai'); }} />
      </aside>}
    </div>
    </div>
    {graph && active && <KnowledgeNetwork store={store} onClose={() => setGraph(false)} onOpen={async (bookId, id) => {
      if (!await beforeSwitch() || !store.selectBook(bookId) || !store.select(id)) return;
      store.reveal(id); setGraph(false); showDocument();
    }} />}
    <input hidden type="file" ref={fileInput} accept=".md,.markdown,.txt,.html,.htm,.lake" aria-label="导入本地文档" onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void importDoc(file); }} />
    {notice && <div className="toast" role="status">{notice}</div>}
    <ManualCopy />
    <Tooltip />
  </div>;
}
