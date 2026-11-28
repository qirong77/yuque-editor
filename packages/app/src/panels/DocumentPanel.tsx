import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { TextInput } from '@qirong7777/yuque-editor/ui';
import { ChevronLeft, ChevronRight, FileCode2 } from 'lucide-react';
import type { LakeFormat } from '@qirong7777/yuque-editor';
import { descendantsOf, type Entry, type useLibrary } from '../library/model';
import BookIcon from '../library/BookIcon';
import { YuqueIcon } from '@qirong7777/yuque-editor/ui';
import { Select } from '@qirong7777/yuque-editor/ui';
import { Checkbox, ChoiceGroup } from '@qirong7777/yuque-editor/ui';
import './document-panel.css';

type Store = ReturnType<typeof useLibrary>;
type Settings = NonNullable<Entry['settings']>;
type Props = {
  store: Store;
  words: number;
  beforeAction: () => Promise<boolean>;
  onGraph: () => void;
  onExport: (format: LakeFormat) => void;
  onRestored: () => void;
  onDocumentOpen: () => void;
  onNotice: (text: string) => void;
};
const actions = [
  { page: 'settings', label: '文档设置' },
  { page: 'template', label: '另存为模板' },
  { page: 'history', label: '查看历史版本' },
  { page: 'export', label: '导出', more: true },
  { page: 'copy', label: '复制', more: true },
  { page: 'move', label: '移动', more: true },
  { page: 'delete', label: '删除' },
] as const;
type Page = 'home' | 'info' | typeof actions[number]['page'];
const timeFormat = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
const dateFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'numeric', day: 'numeric' });
function dateText(timestamp: number, relative = false) {
  const date = new Date(timestamp);
  const day = relative && date.toDateString() === new Date().toDateString() ? '今天' : dateFormat.format(date);
  return `${day} ${timeFormat.format(date)}`;
}
function entryPath(entries: Map<string, Entry>, id: string | null) {
  const path = [];
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    const entry = entries.get(id);
    if (!entry) break;
    seen.add(id);
    path.push(entry.title);
    id = entry.parentId;
  }
  return path.reverse();
}
// Notes nest inside notes, so any entry is a valid destination except the one
// being moved and its own subtree.
function entryIndex(entries: Entry[], exclude?: Set<string>) {
  return new Map(entries.filter(entry => !exclude?.has(entry.id)).map(entry => [entry.id, entry]));
}
function GraphIcon() {
  return <svg width="30" height="30" viewBox="0 0 30 30" fill="none" aria-hidden="true">
    <path d="m7 7 15 1-14 14 15 1" stroke="#e9b900" strokeWidth="1.6" />
    <g stroke="#252a31" strokeWidth="1.5" fill="#f0f1f1"><circle cx="7" cy="7" r="3.5" /><circle cx="22.3" cy="7.8" r="3.2" /><circle cx="8.5" cy="21.8" r="5.2" /><circle cx="23.4" cy="23.3" r="3.5" /></g>
  </svg>;
}
function InfoIcon() {
  return <svg width="24" height="28" viewBox="0 0 24 28" fill="none" aria-hidden="true">
    <path d="M18 14V5.5A3 3 0 0 0 15 2.5H5A3 3 0 0 0 2 5.5v15a3 3 0 0 0 3 3h5" stroke="currentColor" strokeWidth="1.2" />
    <path d="M6.7 8.5h6.6m-6.6 4h6m-6 4h3.4" stroke="#3983ff" strokeWidth="1.8" strokeLinecap="round" /><path d="m18 17 1.1 3.7L23 22l-3.9 1.2L18 27l-1.2-3.8L13 22l3.8-1.3Z" fill="#f8ca4f" />
  </svg>;
}
function StyleFields({ settings = {}, update }: { settings?: Settings; update: (patch: Settings) => void }) {
  function choices<T extends string | number>(label: string, value: T, options: readonly (readonly [T, string])[], change: (value: T) => void) {
    return <ChoiceGroup label={label} value={value} onChange={change} options={options.map(([value, label]) => ({ value, label }))} />;
  }
  return <div className="dp-form">
    {choices('字体', settings.font ?? 'sans', [['sans', '无衬线'], ['serif', '衬线']] as const, font => update({ font }))}
    {choices('字号', settings.fontSize ?? 16, [[14, '14 px'], [16, '16 px'], [18, '18 px']] as const, fontSize => update({ fontSize }))}
    {choices('版心宽度', settings.width ?? 'standard', [['standard', '标准'], ['wide', '宽版']] as const, width => update({ width }))}
    {choices('行距', settings.lineHeight ?? 'normal', [['normal', '标准'], ['relaxed', '宽松']] as const, lineHeight => update({ lineHeight }))}
  </div>;
}
function VersionPreview({ content }: { content: string }) {
  const text = useMemo(() => {
    const template = document.createElement('template');
    template.innerHTML = content;
    template.content.querySelectorAll('style,script,head').forEach(node => node.remove());
    template.content.querySelectorAll('br,p,li,h1,h2,h3,h4,h5,h6,tr,div,blockquote,pre').forEach(node => node.after('\n'));
    return template.content.textContent?.trim();
  }, [content]);
  return <pre className="dp-preview">{text || '此版本没有可预览的文字'}</pre>;
}
export default function DocumentPanel(props: Props) {
  const active = props.store.active;
  return <section className="document-panel" aria-label="文档操作面板">{active ? <PanelContent key={active.id} {...props} entry={active} /> : <p className="dp-empty">打开文档后可查看操作与信息</p>}</section>;
}
function PanelContent({ entry, store, words, beforeAction, onGraph, onExport, onRestored, onDocumentOpen, onNotice }: Props & { entry: Entry }) {
  const [tab, setTab] = useState<'actions' | 'style'>('actions');
  const [page, setPage] = useState<Page>('home');
  const [name, setName] = useState('');
  const [bookId, setBookId] = useState(store.book.id);
  const [folderId, setFolderId] = useState('');
  const [versionId, setVersionId] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const mounted = useRef(true);
  const body = useRef<HTMLDivElement>(null);
  const origin = useRef<Page | null>(null);
  const prefix = useId();
  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    body.current?.scrollTo(0, 0);
    if (page !== 'home' && tab === 'actions') body.current?.querySelector<HTMLButtonElement>('.dp-back')?.focus({ preventScroll: true });
    else if (origin.current && tab === 'actions') {
      body.current?.querySelector<HTMLButtonElement>(`[data-page="${origin.current}"]`)?.focus({ preventScroll: true });
      origin.current = null;
    }
  }, [tab, page]);
  async function run(action: () => void) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    try { if (await beforeAction() && mounted.current) action(); }
    catch (error) { onNotice(error instanceof Error ? error.message : '操作失败，请重试'); }
    finally { locked.current = false; if (mounted.current) setBusy(false); }
  }
  function open(next: Page) {
    origin.current = next;
    setName(entry.title);
    setBookId(store.book.id);
    setFolderId('');
    setVersionId('');
    setPage(next);
  }
  const transfer = page === 'copy' || page === 'move';
  const targets = useMemo(() => {
    if (transfer) {
      const blocked = bookId === store.book.id ? new Set([entry.id, ...descendantsOf(store.library.entries, entry.id)]) : undefined;
      return entryIndex(store.entriesForBook(bookId), blocked);
    }
    if (page === 'info') return entryIndex(store.library.entries);
    return new Map<string, Entry>();
  }, [page, transfer, bookId, entry.id, store.library.entries, store.entriesForBook]);
  const parentOptions = useMemo(() => {
    if (!transfer) return [];
    return [{ value: '', label: '根目录', icon: <YuqueIcon name="group" /> }, ...Array.from(targets.values(), target => ({
      value: target.id, label: entryPath(targets, target.id).join(' / '), icon: <YuqueIcon name={target.kind === 'folder' ? 'group' : 'document'} />,
    }))];
  }, [targets, transfer]);
  const versions = page === 'history' ? store.versionsFor(entry.id) : [];
  const version = versions.find(item => item.id === versionId);
  const heading = page === 'info' ? '文档信息' : actions.find(action => action.page === page)?.label;
  const update = (patch: Settings) => store.setDocumentSettings(entry.id, patch);
  const back = () => setPage('home');

  return <>
    <div className="dp-tabs" role="tablist" aria-label="文档面板选项">{(['actions', 'style'] as const).map((key, index) => <button type="button" key={key} id={`${prefix}-${key}`} role="tab" aria-selected={tab === key} tabIndex={tab === key ? 0 : -1} aria-controls={`${prefix}-body`} onClick={() => setTab(key)} onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 'actions' : event.key === 'End' ? 'style' : index ? 'actions' : 'style';
      setTab(next);
      document.getElementById(`${prefix}-${next}`)?.focus();
    }}>{index ? '样式设置' : '操作与信息'}</button>)}</div>
    <div ref={body} id={`${prefix}-body`} className="dp-scroll" role="tabpanel" aria-labelledby={`${prefix}-${tab}`} aria-busy={busy}>
      {tab === 'style' ? <StyleFields settings={entry.settings} update={update} /> : page === 'home' ? <>
        <button className="dp-graph" onClick={onGraph}><span><GraphIcon /></span>知识网络</button>
        <button className="dp-info" data-page="info" onClick={() => open('info')}><InfoIcon /><span><strong>文档信息</strong><small data-tooltip={`${store.book.title} 更新于${dateText(entry.updatedAt)}`}>{store.book.title} 更新于{dateText(entry.updatedAt, true)}</small></span><ChevronRight size={14} aria-hidden="true" /></button>
        <div className="dp-actions">{actions.map(({ page: key, label, ...action }) => <button key={key} data-page={key} onClick={() => open(key)}><YuqueIcon name={key} />{label}{'more' in action && '...'}</button>)}</div>
      </> : <>
        <div className="dp-subhead"><button className="dp-back" onClick={back} aria-label="返回操作与信息"><ChevronLeft size={18} /></button><h2>{heading}</h2></div>
        {page === 'info' && <dl className="dp-details"><dt>文档标题</dt><dd>{entry.title}</dd><dt>目录路径</dt><dd>{[store.book.title, ...entryPath(targets, entry.parentId)].join(' / ')}</dd><dt>字数</dt><dd>{words.toLocaleString('zh-CN')} 字</dd>{entry.createdAt != null && <><dt>创建时间</dt><dd>{dateText(entry.createdAt)}</dd></>}<dt>更新时间</dt><dd>{dateText(entry.updatedAt)}</dd></dl>}
        {(page === 'settings' || page === 'template') && <form noValidate className="dp-form" onSubmit={event => {
          event.preventDefault();
          if (!name.trim()) return;
          void run(() => {
            if (page === 'template' && !store.saveTemplate(entry.id, name.trim())) { onNotice('保存模板失败'); return; }
            if (page === 'settings') store.rename(entry.id, name.trim());
            onNotice(page === 'settings' ? '文档设置已保存' : '模板已保存');
            back();
          });
        }}>
          <label className="dp-field">{page === 'settings' ? '文档标题' : '模板名称'}<TextInput required value={name} onChange={event => setName(event.target.value)} /></label>
          {page === 'settings' && <Checkbox label="显示文档元信息" checked={entry.settings?.showMeta ?? true} onChange={showMeta => update({ showMeta })} />}
          <button className="dp-primary" disabled={busy || !name.trim()}>{page === 'settings' ? '保存设置' : '保存模板'}</button>
        </form>}
        {page === 'history' && <div className="dp-form"><button className="dp-primary" disabled={busy} onClick={() => void run(() => onNotice(store.checkpoint(entry.id) ? '已保存当前版本' : '未能保存当前版本'))}>保存当前版本</button>
          {!versions.length && <p className="dp-muted">暂无历史版本</p>}
          {versions.map(item => <div className="dp-version" key={item.id}><button aria-expanded={versionId === item.id} onClick={() => setVersionId(versionId === item.id ? '' : item.id)}><YuqueIcon name="history" /><span><strong>{item.label || item.title}</strong><small>{dateText(item.updatedAt)}</small></span><ChevronRight size={14} /></button>
            {version?.id === item.id && <div className="dp-version-body"><VersionPreview content={item.content} /><button className="dp-secondary" disabled={busy} onClick={() => void run(() => {
              if (!store.restoreVersion(entry.id, item.id)) { onNotice('恢复版本失败'); return; }
              onRestored(); onNotice('已恢复此版本'); back();
            })}>恢复此版本</button></div>}</div>)}
        </div>}
        {page === 'export' && <div className="dp-actions dp-formats">{([['text/markdown', 'Markdown (.md)'], ['text/html', 'HTML (.html)'], ['text/lake', 'Lake 原文 (.lake)']] as const).map(([format, label]) => <button key={format} disabled={busy} onClick={() => void run(() => onExport(format))}>{format === 'text/html' ? <FileCode2 size={16} /> : <YuqueIcon name="document" />}{label}</button>)}</div>}
        {transfer && <form noValidate className="dp-form" onSubmit={event => {
          event.preventDefault();
          void run(() => {
            if (!store.transferDocument(entry.id, bookId, folderId || null, page)) { onNotice(`${heading}失败，请检查目标位置`); return; }
            onNotice(`文档已${heading}`); back(); onDocumentOpen();
          });
        }}><Select label="目标知识库" value={bookId} options={store.books.map(book => ({ value: book.id, label: book.title, icon: <BookIcon icon={book.icon} size={16} /> }))}
            onChange={id => { setBookId(id); setFolderId(''); }} />
          <Select label="目标位置" value={folderId} options={parentOptions} onChange={setFolderId} />
          <button className="dp-primary" disabled={busy || (page === 'move' && bookId === store.book.id && (folderId || null) === entry.parentId)}>{heading}到此处</button>
        </form>}
        {page === 'delete' && <div className="dp-form"><p className="dp-question">确定删除《{entry.title}》{descendantsOf(store.library.entries, entry.id).size ? '？其中的子项也会一起删除' : '？'}</p><div className="dp-confirm"><button className="dp-secondary" onClick={back}>取消</button><button className="dp-danger" disabled={busy} onClick={() => void run(() => { store.remove(entry.id); onNotice('文档已删除'); back(); })}>确认删除</button></div></div>}
      </>}
    </div>
  </>;
}
