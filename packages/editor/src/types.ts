/**
 * Public types of the editor package.
 *
 * The editor itself never owns storage. A host application passes an
 * `EditorDocument` in, receives content back through `onSave`, and decides
 * where that content lives (IndexedDB, a REST API, a file, ...).
 */

export type EditorFormat = 'html' | 'lake';

export type DocumentSettings = {
  font?: 'sans' | 'serif';
  fontSize?: 14 | 16 | 18;
  width?: 'standard' | 'wide';
  lineHeight?: 'normal' | 'relaxed';
  showMeta?: boolean;
};

/** Everything the editor needs to render one document. */
export type EditorDocument = {
  id: string;
  title: string;
  content: string;
  format: EditorFormat;
  updatedAt: number;
  createdAt?: number;
  settings?: DocumentSettings;
};

export type ContextScope = 'selection' | 'document' | 'none';

export type WritingContext = {
  docId: string;
  title: string;
  scope: ContextScope;
  text: string;
  bookmark?: string;
};

export type InlineOrigin = { context: WritingContext; range: Range; scroll: HTMLElement };
/**
 * Where a reply is written.
 *
 * - `replace` / `after`: relative to the quoted selection (needs its bookmark).
 * - `cursor`: at the caret position last seen inside the document.
 * - `append` / `start`: new blocks at the end / beginning of the document.
 * - `document`: replace the whole document body.
 */
export type WriteTarget = 'replace' | 'append' | 'after' | 'cursor' | 'start' | 'document';

/** Markdown is rendered into Lake blocks (headings, lists, code cards, tables). */
export type WriteOptions = { markdown?: boolean };

export type EditorOutlineItem = { level: number; text: string };

/**
 * A read-only view of the open document. Assistants use it to ground answers
 * in the document the user is actually editing, and to decide where to write.
 */
export type EditorSnapshot = {
  docId: string;
  title: string;
  /** Markdown export: headings, lists, fenced code and tables survive. */
  text: string;
  words: number;
  outline: EditorOutlineItem[];
  selection: { text: string; bookmark?: string } | null;
  /** Bookmark of the last caret inside the document, for `cursor` writes. */
  caret: string | null;
  reading: boolean;
  updatedAt: number;
};
