import { useCallback, useEffect, useRef, useState } from 'react';
import { Batch, MAX_VERSIONS, emptyLibrary, initialWorkspace, type BookPatch, type StoredVersion, type WorkspaceAdapter } from './storage';

export type Book = { id: string; title: string; icon: string };
export type DocumentSettings = { font?: 'sans' | 'serif'; fontSize?: 14 | 16 | 18; width?: 'standard' | 'wide'; lineHeight?: 'normal' | 'relaxed'; showMeta?: boolean };
export type Entry = { id: string; parentId: string | null; kind: 'doc' | 'folder'; title: string; content: string; format: 'html' | 'lake'; updatedAt: number; createdAt?: number; settings?: DocumentSettings; relatedIds?: string[] };
export type Version = Pick<Entry, 'title' | 'content' | 'format' | 'updatedAt'> & { id: string; label?: string };
export type Template = Pick<Entry, 'id' | 'title' | 'content' | 'format' | 'settings'>;
export type Library = { entries: Entry[]; activeId: string | null; collapsed: string[] };
export type SaveStatus = 'saving' | 'saved' | 'error';
export type TreeEntry = Pick<Entry, 'id' | 'parentId' | 'kind' | 'title'>;
type Change = Entry | { id: string; deleted: true };
const treeOf = (library: Library): TreeEntry[] => library.entries.map(({ id, parentId, kind, title }) => ({ id, parentId, kind, title }));
const newId = () => globalThis.crypto?.randomUUID?.() ?? `entry-${Date.now()}-${Math.random().toString(36).slice(2)}`;

// Both groups and documents can hold sub-entries: a note may nest its own notes
// without being promoted to a group first.
const validParent = (library: Library, id: string | null) => id === null || library.entries.some(entry => entry.id === id);

/** Whether `id` sits somewhere below `parentId`, walking parent links upward. */
export function isInside(entries: readonly TreeEntry[], id: string, parentId: string | null) {
  const seen = new Set<string>();
  let current = parentId;
  while (current) {
    if (current === id || seen.has(current)) return true;
    seen.add(current);
    current = entries.find(entry => entry.id === current)?.parentId ?? null;
  }
  return false;
}

/** Every entry below `id`, `id` itself excluded. */
export function descendantsOf(entries: readonly TreeEntry[], id: string) {
  const found = new Set([id]);
  let size = 0;
  while (size !== found.size) {
    size = found.size;
    for (const entry of entries) if (entry.parentId && found.has(entry.parentId)) found.add(entry.id);
  }
  found.delete(id);
  return found;
}

/** Ancestors of `id`, outermost first. */
export function ancestorsOf(entries: readonly TreeEntry[], id: string | null) {
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const path: TreeEntry[] = [];
  const seen = new Set<string>();
  let parent = id ? byId.get(id)?.parentId ?? null : null;
  while (parent && !seen.has(parent)) {
    seen.add(parent);
    const entry = byId.get(parent);
    if (!entry) break;
    path.push(entry);
    parent = entry.parentId;
  }
  return path.reverse();
}

// Describe just this action's changes as data, so an adapter can replay them
// against the stored view without this tab having to resend the whole order.
function viewEdit(previous: Library, next: Library, reordered: string[]): BookPatch | null {
  const activeChanged = previous.activeId !== next.activeId;
  const activeId = next.activeId;
  const collapsedChanged = previous.collapsed !== next.collapsed;
  if (!activeChanged && !collapsedChanged && !reordered.length) return null;
  const added = collapsedChanged ? next.collapsed.filter(id => !previous.collapsed.includes(id)) : [];
  const expanded = new Set(collapsedChanged ? previous.collapsed.filter(id => !next.collapsed.includes(id)) : []);
  const touched = new Set(reordered);
  const insertions: { id: string; before?: string }[] = [];
  if (touched.size) {
    let before: string | undefined;
    for (let i = next.entries.length - 1; i >= 0; i--) {
      const id = next.entries[i].id;
      if (touched.has(id)) insertions.push({ id, before });
      before = id;
    }
  }
  return {
    ...(activeChanged ? { activeId } : {}),
    ...(collapsedChanged ? { collapsedAdd: added, collapsedRemove: [...expanded] } : {}),
    ...(insertions.length ? { reorder: insertions } : {}),
  };
}

export function useLibrary(initial: Library, adapter: WorkspaceAdapter, onEntryRemoved?: (id: string) => void) {
  const [initialData] = useState(() => initialWorkspace(initial));
  const data = useRef(initialData);
  const state = useRef(initial);
  const [library, setLibrary] = useState(initial);
  const [treeEntries, setTreeEntries] = useState(() => treeOf(initial));
  const [, refresh] = useState(0);
  const [searchRequest, setSearchRequest] = useState(0);
  const [loading, setLoading] = useState(true);
  const [isReady, setIsReady] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saving');
  const [error, setError] = useState<string | null>(null);
  const initialRef = useRef(initial);
  const adapterRef = useRef(adapter);
  const ready = useRef(false);
  const pending = useRef<Batch | null>(null);
  const saveWaiters = useRef(new Set<() => void>());
  const busy = useRef(false);
  const scheduled = useRef(false);
  const mounted = useRef(true);
  const editTimes = useRef(new Map<string, { start: number; last: number }>());
  const batch = useCallback(() => pending.current ??= new Batch(), []);
  const flushRef = useRef<() => void>(() => {});
  const finishSave = () => {
    saveWaiters.current.forEach(resolve => resolve());
    saveWaiters.current.clear();
  };

  flushRef.current = () => {
    const changes = pending.current;
    if (!ready.current || busy.current || !changes) return;
    pending.current = null;
    busy.current = true;
    adapterRef.current.commit(changes).then(() => {
      busy.current = false;
      if (onEntryRemoved) changes.entries.forEach((change, id) => { if (!change) onEntryRemoved(id); });
      if (pending.current) flushRef.current();
      else {
        finishSave();
        if (mounted.current) { setSaveStatus('saved'); setError(null); } else adapterRef.current.close?.();
      }
    }).catch((reason: unknown) => {
      busy.current = false;
      if (pending.current) changes.append(pending.current);
      pending.current = changes;
      finishSave();
      if (mounted.current) { setSaveStatus('error'); setError(reason instanceof Error ? reason.message : '保存失败'); }
      else adapterRef.current.close?.();
    });
  };

  const settleSave = useCallback((): Promise<void> => {
    if (!ready.current || (!pending.current && !busy.current)) return Promise.resolve();
    return new Promise(resolve => { saveWaiters.current.add(resolve); flushRef.current(); });
  }, []);

  const publish = useCallback((treeChanged = false) => {
    const current = data.current;
    state.current = current.libraries.get(current.current)!;
    setLibrary(state.current);
    if (treeChanged) setTreeEntries(treeOf(state.current));
    refresh(value => value + 1);
  }, []);
  const schedule = useCallback(() => {
    setSaveStatus('saving'); setError(null);
    if (!scheduled.current) {
      scheduled.current = true;
      queueMicrotask(() => { scheduled.current = false; flushRef.current(); });
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    adapter.load(initialRef.current).then(restored => {
      if (cancelled) return;
      data.current = restored;
      publish(true);
      ready.current = true;
      setIsReady(true); setLoading(false); setSaveStatus('saved');
    }).catch((reason: unknown) => {
      if (cancelled) return;
      setLoading(false); setSaveStatus('error');
      setError(reason instanceof Error ? reason.message : '本地数据库加载失败');
    });
    const flushOnHide = () => flushRef.current();
    window.addEventListener('pagehide', flushOnHide);
    return () => {
      cancelled = true;
      mounted.current = false;
      window.removeEventListener('pagehide', flushOnHide);
      flushRef.current();
      if (!busy.current) adapterRef.current.close?.();
      ready.current = false;
    };
  }, [publish, adapter]);

  const updateView = useCallback((id: string, next: Library, reordered: string[]) => {
    const previous = data.current.libraries.get(id)!;
    const edit = viewEdit(previous, next, reordered);
    if (edit) batch().patchBook(id, edit);
    data.current.libraries.set(id, next);
  }, [batch]);
  const discardHistory = useCallback((id: string) => {
    data.current.histories.get(id)?.forEach(version => batch().versions.set(version.id, null));
    data.current.histories.delete(id);
    editTimes.current.delete(id);
  }, [batch]);
  const commit = useCallback((next: Library, changes: Change[] = [], treeChanged = false, orderChanged = false) => {
    if (!ready.current) return false;
    const bookId = data.current.current;
    for (const change of changes) {
      if ('deleted' in change) { batch().entry(change.id, null); discardHistory(change.id); continue; }
      const old = state.current.entries.find(item => item.id === change.id);
      if (!old) batch().entry(change.id, { insert: true, patch: { ...change, bookId } });
      else {
        const patch: Partial<Entry> = Object.fromEntries((Object.keys(change) as (keyof Entry)[]).filter(key => old[key] !== change[key]).map(key => [key, change[key]]));
        if (patch.settings) {
          const settings = patch.settings;
          patch.settings = Object.fromEntries((Object.keys(settings) as (keyof DocumentSettings)[]).filter(key => old.settings?.[key] !== settings[key]).map(key => [key, settings[key]]));
        }
        batch().entry(change.id, { patch });
      }
    }
    updateView(bookId, next, orderChanged ? changes.map(change => change.id) : []);
    publish(treeChanged); schedule();
    return true;
  }, [batch, discardHistory, updateView, publish, schedule]);
  const select = useCallback((id: string) => {
    const current = state.current;
    if (!ready.current || !current.entries.some(entry => entry.id === id && entry.kind === 'doc')) return false;
    return current.activeId === id || commit({ ...current, activeId: id });
  }, [commit]);
  const reveal = useCallback((id: string) => {
    const current = state.current;
    if (!current.collapsed.length) return;
    const ancestors = new Set(ancestorsOf(current.entries, id).map(entry => entry.id));
    const collapsed = current.collapsed.filter(entry => !ancestors.has(entry));
    if (collapsed.length !== current.collapsed.length) commit({ ...current, collapsed });
  }, [commit]);
  const setAllCollapsed = useCallback((collapse: boolean) => {
    const current = state.current;
    const parents = new Set(current.entries.map(entry => entry.parentId));
    const collapsed = collapse ? current.entries.filter(entry => parents.has(entry.id)).map(entry => entry.id) : [];
    if (collapsed.length || current.collapsed.length) commit({ ...current, collapsed });
  }, [commit]);
  const toggleCollapsed = useCallback((id: string) => {
    const current = state.current;
    if (!current.entries.some(entry => entry.id === id)) return;
    commit({ ...current, collapsed: current.collapsed.includes(id) ? current.collapsed.filter(item => item !== id) : [...current.collapsed, id] });
  }, [commit]);
  const create = useCallback((kind: Entry['kind'], parentId: string | null, title?: string) => {
    if (!ready.current) return null;
    const current = state.current;
    if (!validParent(current, parentId)) return null;
    const entry: Entry = { id: newId(), parentId, kind, title: title?.trim() || (kind === 'doc' ? '未命名文档' : '未命名分组'), content: '', format: 'html', createdAt: Date.now(), updatedAt: Date.now() };
    commit({ ...current, entries: [...current.entries, entry], activeId: kind === 'doc' ? entry.id : current.activeId, collapsed: current.collapsed.filter(id => id !== parentId) }, [entry], true, true);
    return entry.id;
  }, [commit]);
  const remove = useCallback((id: string) => {
    const current = state.current;
    if (!current.entries.some(entry => entry.id === id)) return;
    const removed = descendantsOf(current.entries, id);
    removed.add(id);
    const entries = current.entries.filter(entry => !removed.has(entry.id));
    const activeId = current.activeId && removed.has(current.activeId) ? entries.find(entry => entry.kind === 'doc')?.id ?? null : current.activeId;
    commit({ entries, activeId, collapsed: current.collapsed.filter(item => !removed.has(item)) }, [...removed].map(item => ({ id: item, deleted: true as const })), true, true);
  }, [commit]);
  const move = useCallback((id: string, parentId: string | null, beforeId?: string) => {
    const current = state.current;
    const entry = current.entries.find(item => item.id === id);
    if (!entry || id === parentId || id === beforeId) return;
    if (!validParent(current, parentId) || isInside(current.entries, id, parentId)) return;
    if (beforeId && !current.entries.some(item => item.id === beforeId && item.parentId === parentId)) return;
    const changed = { ...entry, parentId, updatedAt: Date.now() };
    const entries = current.entries.filter(item => item.id !== id);
    const index = beforeId ? entries.findIndex(item => item.id === beforeId) : -1;
    if (index < 0) entries.push(changed); else entries.splice(index, 0, changed);
    commit({ ...current, entries, collapsed: parentId ? current.collapsed.filter(item => item !== parentId) : current.collapsed }, [changed], true, true);
  }, [commit]);
  const remember = useCallback((entry: Entry, label?: string) => {
    const histories = data.current.histories;
    const old = histories.get(entry.id) ?? [];
    const version: StoredVersion = { id: newId(), documentId: entry.id, title: entry.title, content: entry.content, format: entry.format, updatedAt: Math.max(Date.now(), (old[0]?.updatedAt ?? 0) + 1), label };
    batch().versions.set(version.id, version);
    old.slice(MAX_VERSIONS - 1).forEach(item => batch().versions.set(item.id, null));
    histories.set(entry.id, [version, ...old.slice(0, MAX_VERSIONS - 1)]);
  }, [batch]);
  const rememberEdit = useCallback((entry: Entry) => {
    const time = Date.now();
    const edit = editTimes.current.get(entry.id);
    if (!edit || time - edit.last > 30_000 || time - edit.start > 300_000) {
      remember(entry);
      editTimes.current.set(entry.id, { start: time, last: time });
    } else edit.last = time;
  }, [remember]);
  const rename = useCallback((id: string, title: string) => {
    const current = state.current;
    const entry = current.entries.find(item => item.id === id);
    const value = title.trim();
    if (!ready.current || !entry || !value || value === entry.title) return;
    if (entry.kind === 'doc') rememberEdit(entry);
    const changed = { ...entry, title: value, updatedAt: Date.now() };
    commit({ ...current, entries: current.entries.map(item => item.id === id ? changed : item) }, [changed], true);
  }, [commit, rememberEdit]);
  const documentById = useCallback((id: string) => state.current.entries.find(item => item.id === id && item.kind === 'doc'), []);
  const patchDocument = useCallback((entry: Entry, patch: Partial<Entry>, treeChanged = false) => {
    const current = state.current;
    const changed = { ...entry, ...patch, updatedAt: Date.now() };
    return commit({ ...current, entries: current.entries.map(item => item.id === entry.id ? changed : item) }, [changed], treeChanged);
  }, [commit]);
  const saveDocument = useCallback((id: string, content: string, format: Entry['format']) => {
    const entry = documentById(id);
    if (!ready.current || !entry || (entry.content === content && entry.format === format)) return;
    rememberEdit(entry);
    patchDocument(entry, { content, format });
  }, [documentById, patchDocument, rememberEdit]);
  const checkpoint = useCallback((id: string) => {
    const entry = documentById(id);
    if (!ready.current || !entry) return false;
    remember(entry, '手动保存'); publish(); schedule();
    return true;
  }, [documentById, remember, publish, schedule]);
  const versionsFor = useCallback((id: string): Version[] => data.current.histories.get(id) ?? [], []);
  const restoreVersion = useCallback((id: string, versionId: string) => {
    const entry = documentById(id);
    const version = versionsFor(id).find(item => item.id === versionId);
    if (!ready.current || !entry || !version) return false;
    remember(entry, '恢复前');
    editTimes.current.delete(id);
    return patchDocument(entry, { title: version.title, content: version.content, format: version.format }, entry.title !== version.title);
  }, [documentById, versionsFor, remember, patchDocument]);
  const setDocumentSettings = useCallback((id: string, patch: DocumentSettings) => {
    const entry = documentById(id);
    return !!entry && patchDocument(entry, { settings: { ...entry.settings, ...patch } });
  }, [documentById, patchDocument]);
  const setRelatedIds = useCallback((id: string, ids: string[]) => {
    const entry = documentById(id);
    return !!entry && patchDocument(entry, { relatedIds: [...new Set(ids.filter(item => item !== id))] });
  }, [documentById, patchDocument]);

  const entriesForBook = useCallback((id: string): Entry[] => data.current.libraries.get(id)?.entries ?? [], []);
  const switchTo = useCallback((id: string) => {
    data.current.current = id;
    batch().current = id;
    publish(true); schedule();
  }, [batch, publish, schedule]);
  const selectBook = useCallback((id: string) => {
    if (!ready.current || !data.current.libraries.has(id)) return false;
    if (data.current.current !== id) switchTo(id);
    return true;
  }, [switchTo]);
  const createBook = useCallback((title: string, icon: string) => {
    if (!ready.current || !title.trim()) return null;
    const book = { id: newId(), title: title.trim(), icon };
    const createdAt = Date.now();
    data.current.books = [...data.current.books, book];
    data.current.libraries.set(book.id, emptyLibrary());
    batch().insertBook({ ...book, order: [], activeId: null, collapsed: [], createdAt });
    switchTo(book.id);
    return book.id;
  }, [batch, switchTo]);
  const updateBook = useCallback((id: string, title: string, icon: string) => {
    if (!ready.current || !data.current.libraries.has(id) || !title.trim()) return false;
    const book = { id, title: title.trim(), icon };
    data.current.books = data.current.books.map(item => item.id === id ? book : item);
    batch().patchBook(id, { title: book.title, icon: book.icon });
    publish(); schedule(); return true;
  }, [batch, publish, schedule]);
  const removeBook = useCallback((id: string) => {
    const workspace = data.current;
    const library = workspace.libraries.get(id);
    if (!ready.current || workspace.books.length <= 1 || !library) return false;
    library.entries.forEach(entry => { batch().entry(entry.id, null); discardHistory(entry.id); });
    batch().deleteBook(id);
    workspace.books = workspace.books.filter(item => item.id !== id);
    workspace.libraries.delete(id);
    if (workspace.current === id) switchTo(workspace.books[0].id);
    else { publish(); schedule(); }
    return true;
  }, [batch, discardHistory, publish, schedule, switchTo]);

  const transferDocument = useCallback((id: string, bookId: string, parentId: string | null, mode: 'copy' | 'move') => {
    const workspace = data.current;
    const source = state.current;
    const target = workspace.libraries.get(bookId);
    const entry = documentById(id);
    if (!ready.current || !entry || !target || !validParent(target, parentId)) return null;
    // Moving a note below itself would detach the whole subtree from the tree.
    if (mode === 'move' && isInside(source.entries, id, parentId)) return null;
    const now = Date.now();
    const copy = mode === 'copy';
    // Sub-notes travel with their note; leaving them behind would point at a
    // parent that no longer exists in their library.
    const below = descendantsOf(source.entries, id);
    const subtree = source.entries.filter(item => item.id === id || below.has(item.id));
    const ids = new Map(copy ? subtree.map(item => [item.id, newId()]) : subtree.map(item => [item.id, item.id]));
    const rootId = ids.get(id)!;
    const moved = subtree.map(item => item.id === id
      ? { ...item, id: rootId, parentId, updatedAt: now, ...(copy ? { title: `${item.title} 副本`, createdAt: now } : {}) }
      : { ...item, id: ids.get(item.id)!, parentId: ids.get(item.parentId ?? '') ?? item.parentId });
    let entries = target.entries;
    if (!copy) {
      const movedIds = new Set(moved.map(item => item.id));
      const remaining = source.entries.filter(item => !movedIds.has(item.id));
      if (workspace.current === bookId) entries = remaining;
      else {
        const activeId = source.activeId && movedIds.has(source.activeId) ? remaining.find(item => item.kind === 'doc')?.id ?? null : source.activeId;
        updateView(workspace.current, { ...source, entries: remaining, activeId }, [...movedIds]);
      }
    }
    const next = { ...target, activeId: rootId, entries: [...entries, ...moved], collapsed: target.collapsed.filter(folder => folder !== parentId) };
    updateView(bookId, next, moved.map(item => item.id));
    for (const item of moved) {
      const root = item.id === rootId;
      batch().entry(item.id, copy
        ? { insert: true, patch: { ...item, bookId } }
        : { patch: { bookId, ...(root ? { parentId, updatedAt: now } : {}) } });
    }
    switchTo(bookId);
    return rootId;
  }, [documentById, updateView, batch, switchTo]);

  const saveTemplate = useCallback((id: string, title: string) => {
    const entry = documentById(id);
    if (!ready.current || !entry || !title.trim()) return null;
    const template = { id: newId(), title: title.trim(), content: entry.content, format: entry.format, settings: entry.settings };
    data.current.templates = [...data.current.templates, template];
    batch().templates.set(template.id, template);
    publish(); schedule(); return template.id;
  }, [documentById, batch, publish, schedule]);
  const createFromTemplate = useCallback((id: string, parentId: string | null) => {
    const current = state.current;
    const template = data.current.templates.find(item => item.id === id);
    if (!ready.current || !template || !validParent(current, parentId)) return null;
    const now = Date.now();
    const entry: Entry = { ...template, id: newId(), parentId, kind: 'doc', updatedAt: now, createdAt: now };
    commit({ entries: [...current.entries, entry], activeId: entry.id, collapsed: current.collapsed.filter(item => item !== parentId) }, [entry], true, true);
    return entry.id;
  }, [commit]);
  const retrySave = useCallback(() => { if (ready.current && pending.current) schedule(); }, [schedule]);
  const requestSearch = useCallback(() => setSearchRequest(value => value + 1), []);
  const acknowledgeSearch = useCallback(() => setSearchRequest(0), []);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.isComposing && ((event.shiftKey && key === 'f') || (!event.shiftKey && key === 'j'))) {
        event.preventDefault();
        requestSearch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [requestSearch]);

  const workspace = data.current;
  return { library, treeEntries, book: workspace.books.find(item => item.id === workspace.current)!, books: workspace.books, entriesForBook, createBook, updateBook, selectBook, removeBook, transferDocument, setDocumentSettings, setRelatedIds, templates: workspace.templates, saveTemplate, createFromTemplate, versionsFor, checkpoint, restoreVersion, searchRequest, requestSearch, acknowledgeSearch, active: library.entries.find(entry => entry.id === library.activeId && entry.kind === 'doc') ?? null, select, reveal, setAllCollapsed, toggleCollapsed, create, rename, remove, move, saveDocument, settleSave, saveStatus, loading, isReady, error, retrySave };
}
