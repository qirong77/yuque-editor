import type { Book, Entry, Library, Template, Version } from './model';

export const defaultBook: Book = { id: 'default', title: '产品设计手册', icon: 'book' };
export const MAX_VERSIONS = 24;
export const emptyLibrary = (): Library => ({ entries: [], collapsed: [], activeId: null });
export type BookRecord = Book & { order: string[]; activeId: string | null; collapsed: string[]; createdAt: number };
type StoredEntry = Entry & { bookId?: string };
export type StoredVersion = Version & { documentId: string };
export type Workspace = {
  books: Book[]; current: string; libraries: Map<string, Library>;
  templates: Template[]; histories: Map<string, StoredVersion[]>;
};
export function initialWorkspace(seed: Library): Workspace {
  return { books: [defaultBook], current: defaultBook.id, libraries: new Map([[defaultBook.id, seed]]), templates: [], histories: new Map() };
}

export function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('yuque-local-library', 2);
    let blocked = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of ['entries', 'meta', 'books', 'templates', 'versions']) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: name === 'meta' ? 'key' : 'id' });
      }
      request.transaction!.objectStore('versions').createIndex('byDocumentTime', ['documentId', 'updatedAt']);
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) { db.close(); return; }
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => { blocked = true; reject(new Error('请关闭其他正在使用旧版本编辑器的页面后重新打开')); };
  });
}

// Migration and first-open seeding are serialized across tabs. Legacy bodies stay in place.
export function readWorkspace(db: IDBDatabase, seed: Library): Promise<Workspace> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['entries', 'meta', 'books', 'templates', 'versions'], 'readwrite');
    const meta = tx.objectStore('meta');
    const docs = tx.objectStore('entries');
    const bookStore = tx.objectStore('books');
    const entries = docs.getAll();
    const books = bookStore.getAll();
    const templates = tx.objectStore('templates').getAll();
    const versions = tx.objectStore('versions').getAll();
    const legacy = meta.get('library');
    const current = meta.get('workspace');
    let records: BookRecord[];
    let all: StoredEntry[];
    current.onsuccess = () => {
      all = entries.result;
      records = books.result;
      if (records.length) return;
      const old = legacy.result as { order?: string[]; activeId: string | null; collapsed?: string[] } | undefined;
      if (!old && !all.length) {
        all = seed.entries;
        all.forEach(entry => docs.put(entry));
      }
      const ids = new Set(old?.order ?? all.map(entry => entry.id));
      all.forEach(entry => ids.add(entry.id));
      const record = { ...defaultBook, order: [...ids], activeId: old ? old.activeId : seed.activeId, collapsed: old?.collapsed ?? seed.collapsed, createdAt: 0 };
      records = [record];
      bookStore.put(record);
      meta.put({ key: 'workspace', current: record.id });
      if (old) meta.delete('library');
    };
    tx.onabort = () => reject(tx.error ?? new Error('读取本地数据库失败'));
    tx.oncomplete = () => {
      records.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
      const libraries = new Map<string, Library>();
      const groups = new Map<string, Map<string, Entry>>();
      for (const { bookId = defaultBook.id, ...entry } of all) {
        let group = groups.get(bookId);
        if (!group) groups.set(bookId, group = new Map());
        group.set(entry.id, entry);
      }
      for (const record of records) {
        const group = groups.get(record.id) ?? new Map<string, Entry>();
        const activeId = record.activeId && group.get(record.activeId)?.kind === 'doc' ? record.activeId : null;
        const ordered: Entry[] = [];
        for (const id of record.order) {
          const entry = group.get(id);
          if (entry) { ordered.push(entry); group.delete(id); }
        }
        libraries.set(record.id, { entries: ordered.concat([...group.values()]), activeId, collapsed: record.collapsed });
      }
      const histories = new Map<string, StoredVersion[]>();
      const newestFirst = (a: StoredVersion, b: StoredVersion) => b.updatedAt - a.updatedAt || b.id.localeCompare(a.id);
      for (const version of (versions.result as StoredVersion[]).sort(newestFirst)) {
        let history = histories.get(version.documentId);
        if (!history) histories.set(version.documentId, history = []);
        history.push(version);
      }
      const selected = current.result?.current;
      resolve({ books: records.map(({ id, title, icon }) => ({ id, title, icon })), libraries, current: libraries.has(selected) ? selected : records[0].id, templates: templates.result, histories });
    };
  });
}

type Change = { patch: Partial<StoredEntry>; insert?: boolean } | null;
export type BookEdit = (record: BookRecord | undefined) => BookRecord | undefined;
export class Batch {
  entries = new Map<string, Change>();
  books = new Map<string, BookEdit[]>();
  templates = new Map<string, Template>();
  versions = new Map<string, StoredVersion | null>();
  current?: string;

  entry(id: string, change: Change) {
    const previous = this.entries.get(id);
    if (previous && change) {
      const patch = { ...previous.patch, ...change.patch };
      if (change.patch.settings) patch.settings = { ...previous.patch.settings, ...change.patch.settings };
      this.entries.set(id, { insert: previous.insert || change.insert, patch });
    } else this.entries.set(id, change);
  }
  book(id: string, edit: BookEdit) {
    const edits = this.books.get(id);
    if (edits) edits.push(edit); else this.books.set(id, [edit]);
  }
  append(newer: Batch) {
    newer.entries.forEach((change, id) => this.entry(id, change));
    newer.books.forEach((edits, id) => edits.forEach(edit => this.book(id, edit)));
    newer.templates.forEach((value, id) => this.templates.set(id, value));
    newer.versions.forEach((value, id) => this.versions.set(id, value));
    this.current = newer.current ?? this.current;
  }
}

export function writeBatch(db: IDBDatabase, batch: Batch): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['entries', 'books', 'meta', 'templates', 'versions'], 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('保存失败'));
    try {
      const docs = tx.objectStore('entries');
      batch.entries.forEach((change, id) => {
        if (!change) docs.delete(id);
        else if (change.insert) docs.put(change.patch);
        else {
          const request = docs.get(id);
          request.onsuccess = () => {
            if (!request.result) return;
            const next = { ...request.result, ...change.patch };
            if (change.patch.settings) next.settings = { ...request.result.settings, ...change.patch.settings };
            docs.put(next);
          };
        }
      });
      const books = tx.objectStore('books');
      let remaining = batch.books.size;
      let removedBook = false;
      batch.books.forEach((edits, id) => {
        const request = books.get(id);
        request.onsuccess = () => {
          let record: BookRecord | undefined = request.result;
          for (const edit of edits) record = edit(record);
          if (record) books.put(record);
          else { books.delete(id); removedBook = true; }
          if (--remaining === 0 && removedBook) {
            const count = books.count();
            count.onsuccess = () => { if (!count.result) tx.abort(); };
          }
        };
      });
      if (batch.current) tx.objectStore('meta').put({ key: 'workspace', current: batch.current });
      batch.templates.forEach(value => tx.objectStore('templates').put(value));
      const versions = tx.objectStore('versions');
      const changedHistories = new Set<string>();
      batch.versions.forEach((version, id) => {
        if (version) { versions.put(version); changedHistories.add(version.documentId); }
        else versions.delete(id);
      });
      // Other tabs may have added checkpoints since this tab opened. Trim using keys only.
      for (const id of changedHistories) {
        const range = IDBKeyRange.bound([id, 0], [id, Infinity]);
        const request = versions.index('byDocumentTime').openKeyCursor(range, 'prev');
        let skipped = false;
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) return;
          if (!skipped) { skipped = true; cursor.advance(MAX_VERSIONS); }
          else { versions.delete(cursor.primaryKey); cursor.continue(); }
        };
      }
    } catch (error) { tx.abort(); reject(error); }
  });
}
