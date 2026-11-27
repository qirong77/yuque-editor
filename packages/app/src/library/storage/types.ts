import type { Book, Entry, Library, Template, Version } from '../model';

export const defaultBook: Book = { id: 'default', title: '产品设计手册', icon: 'book' };
export const MAX_VERSIONS = 24;
export const emptyLibrary = (): Library => ({ entries: [], collapsed: [], activeId: null });
export type BookRecord = Book & { order: string[]; activeId: string | null; collapsed: string[]; createdAt: number };
export type StoredEntry = Entry & { bookId?: string };
export type StoredVersion = Version & { documentId: string };
export type Workspace = {
  books: Book[]; current: string; libraries: Map<string, Library>;
  templates: Template[]; histories: Map<string, StoredVersion[]>;
};

export function initialWorkspace(seed: Library): Workspace {
  return { books: [defaultBook], current: defaultBook.id, libraries: new Map([[defaultBook.id, seed]]), templates: [], histories: new Map() };
}

/**
 * A book change expressed as data rather than a callback, so an adapter can
 * forward it over HTTP or apply it inside a database transaction.
 */
export type BookPatch = {
  title?: string;
  icon?: string;
  activeId?: string | null;
  collapsedAdd?: string[];
  collapsedRemove?: string[];
  reorder?: { id: string; before?: string }[];
};

/**
 * Applies a patch to the record as it exists in storage, not as this tab
 * remembers it. That keeps reorders and collapse changes from erasing
 * documents another tab added in the meantime.
 */
export function applyBookPatch(record: BookRecord, patch: BookPatch): BookRecord {
  const { reorder, collapsedAdd, collapsedRemove, ...rest } = patch;
  let order = record.order;
  if (reorder?.length) {
    const moved = new Set(reorder.map(item => item.id));
    order = record.order.filter(id => !moved.has(id));
    for (const { id, before } of reorder) {
      const index = before ? order.indexOf(before) : -1;
      if (index < 0) order.push(id); else order.splice(index, 0, id);
    }
  }
  const collapsed = collapsedAdd || collapsedRemove
    ? [...new Set([...record.collapsed.filter(id => !collapsedRemove?.includes(id)), ...(collapsedAdd ?? [])])]
    : record.collapsed;
  return { ...record, ...rest, order, collapsed };
}

export type Change = { patch: Partial<StoredEntry>; insert?: boolean } | null;

export class Batch {
  entries = new Map<string, Change>();
  bookPatches = new Map<string, BookPatch>();
  bookInserts = new Map<string, BookRecord>();
  bookDeletes = new Set<string>();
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
  patchBook(id: string, patch: BookPatch) {
    const merged = { ...(this.bookPatches.get(id) ?? {}), ...patch };
    if (patch.collapsedAdd || patch.collapsedRemove) {
      merged.collapsedAdd = [...(this.bookPatches.get(id)?.collapsedAdd ?? []), ...(patch.collapsedAdd ?? [])];
      merged.collapsedRemove = [...(this.bookPatches.get(id)?.collapsedRemove ?? []), ...(patch.collapsedRemove ?? [])];
    }
    if (patch.reorder) merged.reorder = [...(this.bookPatches.get(id)?.reorder ?? []), ...patch.reorder];
    this.bookPatches.set(id, merged);
  }
  insertBook(record: BookRecord) {
    this.bookDeletes.delete(record.id);
    this.bookInserts.set(record.id, record);
  }
  deleteBook(id: string) {
    this.bookInserts.delete(id);
    this.bookPatches.delete(id);
    this.bookDeletes.add(id);
  }
  append(newer: Batch) {
    newer.entries.forEach((change, id) => this.entry(id, change));
    newer.bookPatches.forEach((patch, id) => this.patchBook(id, patch));
    newer.bookInserts.forEach(record => this.insertBook(record));
    newer.bookDeletes.forEach(id => this.deleteBook(id));
    newer.templates.forEach((value, id) => this.templates.set(id, value));
    newer.versions.forEach((value, id) => this.versions.set(id, value));
    this.current = newer.current ?? this.current;
  }
}

/**
 * A JSON-safe view of a batch, for adapters that send changes over the wire.
 * Maps become entry arrays; everything else is already plain data.
 */
export function serializeBatch(batch: Batch) {
  return {
    entries: [...batch.entries],
    bookPatches: [...batch.bookPatches],
    bookInserts: [...batch.bookInserts.values()],
    bookDeletes: [...batch.bookDeletes],
    templates: [...batch.templates.values()],
    versions: [...batch.versions],
    current: batch.current,
  };
}
