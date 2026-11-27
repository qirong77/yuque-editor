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
