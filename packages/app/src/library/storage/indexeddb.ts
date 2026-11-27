import type { Library } from '../model';
import type { WorkspaceAdapter } from './adapter';
import { applyBookPatch, defaultBook, MAX_VERSIONS, type Batch, type BookRecord, type StoredEntry, type StoredVersion, type Workspace } from './types';

export const DATABASE_NAME = 'yuque-local-library';

export function openDatabase(name = DATABASE_NAME): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 2);
    let blocked = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const store of ['entries', 'meta', 'books', 'templates', 'versions']) {
        if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath: store === 'meta' ? 'key' : 'id' });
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
      const record: BookRecord = { ...defaultBook, order: [...ids], activeId: old ? old.activeId : seed.activeId, collapsed: old?.collapsed ?? seed.collapsed, createdAt: 0 };
      records = [record];
      bookStore.put(record);
      meta.put({ key: 'workspace', current: record.id });
      if (old) meta.delete('library');
    };
    tx.onabort = () => reject(tx.error ?? new Error('读取本地数据库失败'));
    tx.oncomplete = () => {
      records.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
      const libraries = new Map<string, Library>();
      const groups = new Map<string, Map<string, Library['entries'][number]>>();
      for (const { bookId = defaultBook.id, ...entry } of all) {
        let group = groups.get(bookId);
        if (!group) groups.set(bookId, group = new Map());
        group.set(entry.id, entry);
      }
      for (const record of records) {
        const group = groups.get(record.id) ?? new Map<string, Library['entries'][number]>();
        const activeId = record.activeId && group.get(record.activeId)?.kind === 'doc' ? record.activeId : null;
        const ordered: Library['entries'] = [];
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
      resolve({ books: records.map(({ id, title, icon }) => ({ id, title, icon })), libraries, current: libraries.has(selected as string) ? selected as string : records[0].id, templates: templates.result, histories });
    };
  });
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
      batch.bookInserts.forEach(record => books.put(record));
      batch.bookDeletes.forEach(id => books.delete(id));
      const patches = [...batch.bookPatches];
      const guardEmpty = () => {
        const count = books.count();
        count.onsuccess = () => { if (!count.result) tx.abort(); };
      };
      if (patches.length) {
        let remaining = patches.length;
        for (const [id, patch] of patches) {
          const request = books.get(id);
          request.onsuccess = () => {
            const record = request.result as BookRecord | undefined;
            if (record) books.put(applyBookPatch(record, patch));
            if (--remaining === 0 && batch.bookDeletes.size) guardEmpty();
          };
        }
      } else if (batch.bookDeletes.size) guardEmpty();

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

/** The default adapter: everything stays in this browser, in IndexedDB. */
export function createIndexedDBAdapter(name = DATABASE_NAME): WorkspaceAdapter {
  let db: IDBDatabase | null = null;
  let opening: Promise<IDBDatabase> | null = null;
  const open = () => {
    if (db) return Promise.resolve(db);
    opening ??= openDatabase(name).then(value => { db = value; return value; });
    return opening;
  };
  return {
    async load(seed) {
      return readWorkspace(await open(), seed);
    },
    async commit(batch) {
      await writeBatch(await open(), batch);
    },
    close() {
      db?.close();
      db = null;
      opening = null;
    },
  };
}
