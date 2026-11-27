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
export type WriteTarget = 'replace' | 'append' | 'after';
