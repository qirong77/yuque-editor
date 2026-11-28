import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { TextInput } from '@qirong7777/yuque-editor/ui';
import { ChevronDown, ChevronRight, ChevronLeft, Crosshair, FileUp, List, ListTree } from 'lucide-react';
import { YuqueIcon } from '@qirong7777/yuque-editor/ui';
import type { Entry, TreeEntry, useLibrary } from './model';
import LibrarySearch from './LibrarySearch';
import { asset } from '../assets';
import BookIcon from './BookIcon';
import { Dialog } from '@qirong7777/yuque-editor/ui';
import BookDialog from './Books';
import './sidebar.css';

type Props = {
  store: ReturnType<typeof useLibrary>;
  onClose: () => void;
  beforeSwitch: () => Promise<boolean>;
  onHome: () => void;
  home?: boolean;
  onImport?: () => void;
  onOpenDocument?: () => void;
  onBookChange?: () => void;
};
type Drop = { id: string; position: 'before' | 'inside' | 'after' };
type Menu = { kind: 'add' | 'more' | 'view' | 'books' | 'templates'; entry?: TreeEntry; anchor: HTMLElement; rect: DOMRect };
const widthKey = 'yuque.panel.directory.width';
const clampWidth = (width: number) => Math.min(520, Math.max(200, Math.round(width)));
const previews = new WeakMap<Entry, string>();

function documentPreview(entry: Entry) {
  const cached = previews.get(entry);
  if (cached !== undefined) return cached;
  // Collect a short text prefix. Attachments can occupy megabytes inside a single Lake tag.
  const tokens = /<!--[\s\S]*?-->|<(head|style|script)\b[^>]*>[\s\S]*?<\/\1\s*>|<(?:[^<>"']|"[^"]*"|'[^']*')*>|([^<]+)/gi;
  let prefix = '';
  for (const token of entry.content.matchAll(tokens)) {
    if (!token[2]) continue;
    const text = token[2].trimStart().slice(0, 200).replace(/\s+/g, ' ').trim();
    if (text) prefix += `${text} `;
    if (prefix.length >= 150) break;
  }
  if (prefix.includes('&')) {
    const decoder = document.createElement('textarea');
    decoder.innerHTML = prefix;
    prefix = decoder.value;
  }
  const result = prefix.trim().slice(0, 150);
  previews.set(entry, result);
  return result;
}

function initialWidth() {
  try {
    const raw = localStorage.getItem(widthKey);
    if (raw && Number.isFinite(Number(raw))) return clampWidth(Number(raw));
  } catch { /* Storage can be disabled. */ }
  return 282;
}

export default function Sidebar({ store, onClose, beforeSwitch, onHome, home, onImport, onOpenDocument, onBookChange }: Props) {
  const { library, treeEntries, book } = store;
  const [bookDialog, setBookDialog] = useState<'create' | 'edit' | null>(null);
  const bookButton = useRef<HTMLButtonElement>(null);
  const [width, setWidth] = useState(initialWidth);
  const resize = useRef<{ start: number; width: number } | null>(null);
  const [searching, setSearching] = useState(false);
  const [flat, setFlat] = useState(false);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [confirm, setConfirm] = useState<TreeEntry | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const [scrollId, setScrollId] = useState<string | null>(null);
  const tree = useRef<HTMLDivElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const editRef = useRef<HTMLInputElement>(null);
  const children = useMemo(() => {
    const groups = new Map<string | null, TreeEntry[]>();
    for (const entry of treeEntries) {
      const siblings = groups.get(entry.parentId);
      if (siblings) siblings.push(entry); else groups.set(entry.parentId, [entry]);
    }
    return groups;
  }, [treeEntries]);
  const parents = useMemo(() => new Set(treeEntries.map(entry => entry.parentId)), [treeEntries]);
  const expandable = useCallback((entry: TreeEntry) => entry.kind === 'folder' || parents.has(entry.id), [parents]);
  const collapsed = useMemo(() => new Set(library.collapsed), [library.collapsed]);
  const flatEntries = flat ? library.entries : null;
  const rows = useMemo(() => {
    const visible: { entry: TreeEntry; depth: number; preview?: string }[] = [];
    if (flatEntries) {
      const documents = flatEntries.filter(entry => entry.kind === 'doc').sort((a, b) => b.updatedAt - a.updatedAt);
      for (const entry of documents) visible.push({ entry, depth: 0, preview: documentPreview(entry) });
      return visible;
    }
    const seen = new Set<string>();
    const visit = (parent: string | null, depth: number) => {
      for (const entry of children.get(parent) || []) {
        if (seen.has(entry.id)) continue;
        seen.add(entry.id);
        visible.push({ entry, depth });
        // Groups and notes both hold children; a leaf simply contributes nothing.
        if (!collapsed.has(entry.id)) visit(entry.id, depth + 1);
      }
    };
    visit(null, 0);
    return visible;
  }, [children, flatEntries, collapsed]);
  const collapsible = useMemo(() => treeEntries.filter(expandable), [treeEntries, expandable]);
  const allCollapsed = collapsible.length > 0 && collapsible.every(entry => collapsed.has(entry.id));
  const collapseLabel = allCollapsed ? '全部展开' : '全部折叠';
  useLayoutEffect(() => {
    if (!scrollId) return;
    tree.current?.querySelector(`[data-entry-id="${CSS.escape(scrollId)}"]`)?.scrollIntoView({ block: 'nearest' });
    setScrollId(null);
  }, [scrollId]);
  useEffect(() => {
    if (store.searchRequest) { setMenu(null); setSearching(true); store.acknowledgeSearch(); }
  }, [store.searchRequest, store.acknowledgeSearch]);
  useEffect(() => { if (editing) { editRef.current?.focus(); editRef.current?.select(); } }, [editing]);
  useEffect(() => {
    if (!menu) return;
    const dismiss = (event: PointerEvent) => {
      if (!menu.anchor.contains(event.target as Node) && !popup.current?.contains(event.target as Node)) setMenu(null);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setMenu(null); menu.anchor.focus(); } };
    const close = () => setMenu(null);
    window.addEventListener('pointerdown', dismiss);
    window.addEventListener('keydown', escape);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('pointerdown', dismiss);
      window.removeEventListener('keydown', escape);
      window.removeEventListener('resize', close);
    };
  }, [menu]);
  useLayoutEffect(() => { if (menu) popup.current?.querySelector('button')?.focus(); }, [menu]);

  const showMenu = (kind: Menu['kind'], anchor: HTMLElement, entry?: TreeEntry) => {
    setMenu(menu?.anchor === anchor ? null : { kind, anchor, entry, rect: anchor.getBoundingClientRect() });
  };
  const locate = (id: string) => { setFlat(false); store.reveal(id); setScrollId(id); };
  const openDocument = async (id: string) => {
    if (!await beforeSwitch() || !store.select(id)) return;
    if (searching) { locate(id); setSearching(false); }
    onOpenDocument?.();
  };
  const create = async (kind: TreeEntry['kind']) => {
    const entry = menu?.entry;
    setMenu(null);
    if (kind === 'doc' && !await beforeSwitch()) return;
    const title = kind === 'doc' ? '未命名文档' : '未命名分组';
    // From a row's plus button the new entry lands inside that row, which is how
    // a note gains its own sub-notes.
    const id = store.create(kind, entry?.id ?? null, title);
    if (!id) return;
    locate(id); setDraft(title); setEditing(id);
    if (kind === 'doc') onOpenDocument?.();
  };
  const openTemplate = async (templateId: string) => {
    const entry = menu?.entry;
    setMenu(null);
    if (!await beforeSwitch()) return;
    const id = store.createFromTemplate(templateId, entry?.id ?? null);
    if (id) { locate(id); onOpenDocument?.(); }
  };
  const selectBook = async (id: string) => {
    setMenu(null);
    bookButton.current?.focus();
    if (id !== book.id && await beforeSwitch() && store.selectBook(id)) onBookChange?.();
  };
  const editBook = (mode: 'create' | 'edit') => { bookButton.current?.focus(); setMenu(null); setBookDialog(mode); };
  const finishRename = () => { if (editing) store.rename(editing, draft); setEditing(null); };
  const finishDrag = () => { setDragId(null); setDrop(null); };
  const move = (target: TreeEntry, position: Drop['position']) => {
    if (!dragId) return;
    if (position === 'inside') store.move(dragId, target.id);
    else {
      const siblings = children.get(target.parentId) || [];
      const next = siblings[siblings.findIndex(item => item.id === target.id) + 1];
      store.move(dragId, target.parentId, position === 'before' ? target.id : next?.id);
    }
    finishDrag();
  };
  const getDrop = (event: React.DragEvent<HTMLElement>, entry: TreeEntry): Drop['position'] => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientY - rect.top) / rect.height;
    // The middle band nests under any entry; the top and bottom quarters reorder.
    if (ratio > .25 && ratio < .75) return 'inside';
    return ratio < .5 ? 'before' : 'after';
  };
  const rememberWidth = (value: number) => {
    setWidth(value);
    try { localStorage.setItem(widthKey, String(value)); } catch { /* Use the width for this session. */ }
  };
  const menuRect = menu?.rect;
  const menuWidth = menu?.kind === 'books' ? Math.min(width - 20, 320) : menu?.kind === 'templates' ? 210 : menu?.kind === 'add' ? 164 : 144;
  const menuSizes = { books: store.books.length + 2, templates: store.templates.length, view: 2, more: 2, add: 3 + Number(!!onImport && !menu?.entry) };
  const menuHeight = menu ? Math.min(menuSizes[menu.kind] * 32 + 20, window.innerHeight * 0.58) : 0;

  return <aside className="library-sidebar" aria-label="知识库目录" style={{ '--library-width': `${width}px` } as CSSProperties}>
    <header className="library-header"><div className="library-space"><img src={asset('yuque.svg')} alt="语雀" /><ChevronRight size={14} />本地知识库</div><h2><button ref={bookButton} className="library-book-trigger" disabled={!store.isReady} aria-label={`切换知识库，当前为${book.title}`} aria-haspopup="menu" aria-expanded={menu?.kind === 'books'} onClick={event => showMenu('books', event.currentTarget)}><BookIcon icon={book.icon} /><span>{book.title}</span><ChevronDown size={14} /></button></h2></header>
    <div className="library-tools"><button className="library-search-trigger" onClick={() => setSearching(true)}><YuqueIcon name="search" size={15} /><span>搜索</span><kbd>⌘ + J</kbd></button><button className="library-add" aria-label="新建" data-tooltip="新建" disabled={!store.isReady} onClick={event => showMenu('add', event.currentTarget)}><YuqueIcon name="plus" size={17} /></button></div>
    <button className={`library-home${home ? ' is-active' : ''}`} onClick={onHome}><YuqueIcon name="home" size={16} />首页</button>
    <div className="library-section-heading"><button className="library-view" aria-haspopup="true" aria-expanded={menu?.kind === 'view'} onClick={event => showMenu('view', event.currentTarget)}>{flat ? <List size={14} /> : <ListTree size={14} />}{flat ? '全部文档' : '目录'}</button>{!flat && <><button className="library-icon-button" disabled={home || !library.activeId} data-tooltip="定位当前文档在目录的位置" aria-label="定位到当前文档" onClick={() => library.activeId && locate(library.activeId)}><Crosshair size={15} /></button><button className="library-icon-button" disabled={!collapsible.length} aria-label={allCollapsed ? '展开全部' : '折叠全部'} data-tooltip={collapseLabel} onClick={() => store.setAllCollapsed(!allCollapsed)}>{allCollapsed ? <YuqueIcon name="unfold" size={15} /> : <YuqueIcon name="fold" size={15} />}</button></>}</div>
    <div ref={tree} className={`library-tree${flat ? ' is-flat' : ''}`} onScroll={() => { if (menu) setMenu(null); }} onDragOver={event => { if (dragId && event.target === event.currentTarget) { event.preventDefault(); setDrop(null); } }} onDrop={event => { if (dragId && event.target === event.currentTarget) { event.preventDefault(); store.move(dragId, null); finishDrag(); } }}>
      {store.loading ? <div className="library-skeleton" aria-label="正在打开知识库"><i /><i /><i /></div> : !store.isReady ? <div className="library-hint">知识库打开失败：{store.error || '请刷新页面重试'}</div> : !rows.length ? <div className="library-hint">{flat ? '暂无文档' : '目录为空'}</div> : rows.map(({ entry, depth, preview }) => {
        const folder = entry.kind === 'folder';
        const active = !home && library.activeId === entry.id;
        const nested = !collapsed.has(entry.id);
        const canExpand = expandable(entry);
        // A note with sub-notes gets an arrow of its own: the arrow folds the
        // branch, the title still opens the note.
        const activate = () => folder ? store.toggleCollapsed(entry.id) : void openDocument(entry.id);
        return <div key={entry.id} className="library-row-wrap"><div className={`library-row${active ? ' is-active' : ''}${drop?.id === entry.id ? ` drop-${drop.position}` : ''}`} data-entry-id={entry.id} style={{ paddingLeft: flat ? 8 : 10 + depth * 24 }} draggable={!editing && !flat}
          onDragStart={event => { setMenu(null); setDragId(entry.id); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', entry.id); }} onDragEnd={finishDrag}
          onDragOver={event => { if (dragId && dragId !== entry.id) { event.preventDefault(); const position = getDrop(event, entry); if (drop?.id !== entry.id || drop.position !== position) setDrop({ id: entry.id, position }); } }}
          onDrop={event => { if (dragId && dragId !== entry.id) { event.preventDefault(); move(entry, getDrop(event, entry)); } }}>
          {editing === entry.id ? <TextInput ref={editRef} className="library-rename" aria-label="名称" value={draft} onChange={event => setDraft(event.target.value)} onBlur={finishRename} onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Enter') finishRename();
            if (event.key === 'Escape') setEditing(null);
          }} /> : <>{!flat && (canExpand
            ? <button type="button" className="library-chevron" aria-expanded={nested} aria-label={`${nested ? '折叠' : '展开'}「${entry.title}」`} onClick={() => store.toggleCollapsed(entry.id)}><i className={nested ? 'expanded' : ''} /></button>
            : <span className="library-chevron" aria-hidden="true" />)}
            <button className="library-row-main" aria-current={active ? 'page' : undefined} onClick={activate} data-tooltip={entry.title} aria-label={entry.title}>
            <span className="library-row-heading"><YuqueIcon name={folder ? 'group' : 'document'} size={flat ? 20 : 16} /><span className="library-title">{entry.title}</span></span>
            {preview && <span className="library-preview">{preview}</span>}
          </button><div className={`library-row-actions${menu?.entry?.id === entry.id ? ' is-open' : ''}`}><button className="library-icon-button" aria-label={`${entry.title}的操作`} data-tooltip="更多操作" onClick={event => showMenu('more', event.currentTarget, entry)}><YuqueIcon name="more" size={16} /></button>{!flat && <button className="library-icon-button" aria-label={`${entry.title}处新建`} data-tooltip="新建" onClick={event => showMenu('add', event.currentTarget, entry)}><YuqueIcon name="plus" size={15} /></button>}</div></>}
        </div></div>;
      })}
    </div>
    <div className="library-resize" role="separator" aria-orientation="vertical" aria-label="调整目录宽度" aria-valuenow={width} aria-valuemin={200} aria-valuemax={520} tabIndex={0}
      onPointerDown={event => { if (event.button !== 0) return; event.preventDefault(); resize.current = { start: event.clientX, width }; event.currentTarget.setPointerCapture(event.pointerId); }}
      onPointerMove={event => { if (resize.current) setWidth(clampWidth(resize.current.width + event.clientX - resize.current.start)); }}
      onPointerUp={event => { if (resize.current) rememberWidth(clampWidth(resize.current.width + event.clientX - resize.current.start)); resize.current = null; }} onLostPointerCapture={() => { resize.current = null; }}
      onKeyDown={event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); rememberWidth(clampWidth(width + (event.key === 'ArrowLeft' ? -8 : 8))); } }} />
    <button className="library-close" onClick={onClose} aria-label="收起目录" data-tooltip="收起目录（⌘⌥,）"><ChevronLeft size={13} /></button>
    {menu && menuRect && <div ref={popup} className="library-menu" role="menu" aria-label={{ books: '知识库', templates: '从模板新建', view: '目录视图', add: '新建', more: '更多操作' }[menu.kind]}
      style={{ width: menuWidth, left: Math.max(6, Math.min(window.innerWidth - menuWidth - 6, menu.kind === 'view' || menu.kind === 'books' ? menuRect.left : menuRect.right - menuWidth)), top: menuRect.bottom + menuHeight + 4 < window.innerHeight ? menuRect.bottom + 4 : Math.max(4, menuRect.top - menuHeight - 4) }}
      onBlur={event => { if (event.relatedTarget && !menu.anchor.contains(event.relatedTarget) && !event.currentTarget.contains(event.relatedTarget)) setMenu(null); }}
      onKeyDown={event => {
        const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
        if (!keys.includes(event.key)) return;
        event.preventDefault();
        const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'));
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[next]?.focus();
      }}>
      {menu.kind === 'books' && <>{store.books.map(item => <button key={item.id} className="library-book-option" role="menuitemradio" aria-checked={item.id === book.id} onClick={() => void selectBook(item.id)}><BookIcon icon={item.icon} size={16} /><span>{item.title}</span>{item.id === book.id && <YuqueIcon name="check" size={15} />}</button>)}<hr />
        <button role="menuitem" className="library-book-option" onClick={() => editBook('create')}><YuqueIcon name="plus" size={16} />新建知识库</button>
        <button role="menuitem" className="library-book-option" onClick={() => editBook('edit')}><YuqueIcon name="edit" size={15} />编辑当前知识库</button></>}
      {menu.kind === 'templates' && store.templates.map(template => <button className="library-menu-command" role="menuitem" key={template.id} data-tooltip={template.title} onClick={() => void openTemplate(template.id)}><YuqueIcon name="document" /><span>{template.title}</span></button>)}
      {menu.kind === 'view' && [false, true].map(value => <button role="menuitem" key={String(value)} onClick={() => { setFlat(value); setMenu(null); }}>{value ? '全部文档' : '目录'}{flat === value && <YuqueIcon name="check" size={14} />}</button>)}
      {menu.kind === 'add' && <>
        <button className="library-menu-command" role="menuitem" onClick={() => void create('doc')}><YuqueIcon name="document" />新建文档</button>
        <button className="library-menu-command" role="menuitem" onClick={() => void create('folder')}><YuqueIcon name="group" />新建分组</button>
        <button className="library-menu-command" role="menuitem" disabled={!store.templates.length} data-tooltip={store.templates.length ? undefined : '暂无模板'} onClick={() => setMenu({ ...menu, kind: 'templates' })}><YuqueIcon name="template" /><span>从模板新建</span><ChevronRight size={14} /></button>
        {!menu.entry && onImport && <button className="library-menu-command" role="menuitem" onClick={() => { setMenu(null); onImport(); }}><FileUp size={16} />导入文档</button>}
      </>}
      {menu.kind === 'more' && menu.entry && <>
        <button className="library-menu-command" role="menuitem" onClick={() => { const entry = menu.entry!; setMenu(null); setDraft(entry.title); setEditing(entry.id); }}><YuqueIcon name="edit" />重命名</button>
        <button role="menuitem" className="library-menu-command is-danger" onClick={() => { menu.anchor.focus(); setConfirm(menu.entry!); setMenu(null); }}><YuqueIcon name="delete" />删除</button>
      </>}
    </div>}
    {bookDialog && <BookDialog mode={bookDialog} store={store} beforeSwitch={beforeSwitch} onChange={() => onBookChange?.()} onClose={() => setBookDialog(null)} />}
    {searching && <LibrarySearch entries={treeEntries} bookTitle={book.title} onClose={() => setSearching(false)} onOpen={openDocument} />}
    {confirm && <Dialog className="library-dialog" aria-labelledby="library-delete-title" onClose={() => setConfirm(null)}
      restoreFocus={() => {
        const row = tree.current?.querySelector(`[data-entry-id="${CSS.escape(confirm.id)}"]`);
        if (row) {
          row.querySelector<HTMLButtonElement>('.library-row-main')?.focus();
          row.querySelector<HTMLButtonElement>('.library-row-actions button')?.focus();
        } else bookButton.current?.focus();
      }}><h3 id="library-delete-title">删除{confirm.kind === 'folder' ? '分组' : '文档'}？</h3><p>确定删除「{confirm.title}」{parents.has(confirm.id) ? '及其中所有子项' : ''}？删除后无法恢复。</p><div><button onClick={() => setConfirm(null)}>取消</button><button className="library-delete-button" onClick={() => { store.remove(confirm.id); setConfirm(null); }}>删除</button></div></Dialog>}
  </aside>;
}
