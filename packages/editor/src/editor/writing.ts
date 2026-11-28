import type { WriteTarget, WritingContext } from '../types';
import type { EditorDocument } from '../types';
import type { Lake, LakeRange } from './lake';

type SavedPoint = { id: string; path: number[]; offset: number };
type Bookmark = { start: SavedPoint; end: SavedPoint; updatedAt: number };

function pointOf({ node, offset }: LakeRange['start']): SavedPoint {
  return { id: node.id, path: node.getPath(), offset };
}

/**
 * Serialise a DOM range into a bookmark that survives re-renders. Collapsed
 * ranges (caret positions) are valid too, which is what `cursor` writes use.
 */
export function bookmarkRange(editor: Lake, range: Range, doc: EditorDocument): string | undefined {
  const model = editor.engine.transformDOMRange(range);
  if (!model) return undefined;
  return JSON.stringify({ start: pointOf(model.start), end: pointOf(model.end), updatedAt: doc.updatedAt });
}

function readSelection(range: Range) {
  const content = range.cloneContents();
  const containsCard = !!content.querySelector('ne-card,ne-table-hole');
  content.querySelectorAll('.ne-b-filler,.ne-t-filler,.ne-i-filler,[contenteditable="false"]').forEach(el => el.remove());
  content.querySelectorAll('br').forEach(el => el.replaceWith('\n'));
  content.querySelectorAll('ne-p,ne-h1,ne-h2,ne-h3,ne-h4,ne-h5,ne-h6,ne-oli,ne-uli,ne-tli').forEach(el => el.append('\n'));
  return { text: (content.textContent ?? '').replace(/\n$/, ''), containsCard };
}

export function quoteSelection(editor: Lake, range: Range, doc: EditorDocument): WritingContext | null {
  const { text, containsCard } = readSelection(range);
  if (!text.trim()) return null;
  const model = editor.engine.transformDOMRange(range);
  const bookmark = model && !containsCard ? JSON.stringify({ start: pointOf(model.start), end: pointOf(model.end), updatedAt: doc.updatedAt }) : undefined;
  return { scope: 'selection', docId: doc.id, title: doc.title, text, bookmark };
}

function originalRange(editor: Lake, context: WritingContext, updatedAt: number): LakeRange | null {
  if (!context.bookmark || context.scope !== 'selection') return null;
  try {
    const saved: Bookmark = JSON.parse(context.bookmark);
    const restore = ({ id, path, offset }: SavedPoint) => {
      const doc = editor.kernel.document;
      // Untouched imports acquire fresh Lake IDs on every open. Their saved structure
      // is a valid fallback only for the same document revision and matching text.
      const node = doc.getNodeById(id) ?? (saved.updatedAt === updatedAt && Array.isArray(path) ? doc.getNodeByPath(path) : null);
      if (!node || !Number.isInteger(offset) || offset < 0 || offset > (node.isTextNode() ? node.dataLength : node.childCount)) return null;
      return { node, offset };
    };
    const start = restore(saved.start), end = restore(saved.end);
    if (!start || !end) return null;
    const model = { start, end };
    const dom = editor.engine.viewRangeToDOMRange(editor.engine.modelRangeToViewRange(model));
    const current = readSelection(dom);
    return !current.containsCard && current.text === context.text ? model : null;
  } catch { return null; }
}

/** A collapsed position at the very start / end of the editable body. */
function bodyEdge(editor: Lake, body: HTMLElement, at: 'start' | 'end'): LakeRange | null {
  const range = document.createRange();
  range.setStart(body, at === 'start' ? 0 : body.childNodes.length);
  range.collapse(true);
  return editor.engine.transformDOMRange(range);
}

/** Everything inside the body, for whole-document replacement. */
function bodyContents(editor: Lake, body: HTMLElement): LakeRange | null {
  const range = document.createRange();
  range.selectNodeContents(body);
  return editor.engine.transformDOMRange(range);
}

export function insertReply(editor: Lake, body: HTMLElement, text: string, target: WriteTarget, context: WritingContext, updatedAt: number, html?: string) {
  if (!html && !text.trim()) throw new Error('回复中没有可以写入的文字');
  let range: LakeRange | null;
  if (target === 'document') {
    range = bodyContents(editor, body);
    if (!range) throw new Error('无法定位文档正文，请重新打开文档后再试');
  } else if (target === 'start') {
    range = bodyEdge(editor, body, 'start');
    if (!range) throw new Error('无法定位文首，请重新打开文档后再试');
  } else if (target === 'append') {
    range = bodyEdge(editor, body, 'end');
    if (!range) throw new Error('无法定位文末，请重新打开文档后再试');
  } else {
    range = originalRange(editor, context, updatedAt);
    if (!range) throw new Error(target === 'cursor' ? '光标位置已失效，请回到正文点一下再写入' : '原选区已变化，请重新选择文字并生成改写');
    if (target === 'after' || target === 'cursor') range = { start: range.end, end: range.end };
  }
  // A single Lake paste is undoable and inherits marks at the replacement point.
  body.focus({ preventScroll: true });
  const selected = editor.kernel.execCommand('selection', { ranges: [range], anchor: 'start', focus: 'end' });
  const payload = {
    types: html ? ['text/html', 'text/plain'] : ['text/plain'],
    getData: (type: string) => type === 'text/html' ? (html ?? '') : type === 'text/plain' ? text : '',
  };
  if (!selected) throw new Error('编辑器未能选中写入位置');
  // Lake's outline plugin can assert while the body is swapped wholesale even
  // though the paste already landed. Judge by the document, not by the throw.
  const before = editor.getDocument('text/lake');
  try {
    if (editor.kernel.execCommand('paste', payload, false, true)) return;
  } catch (error) {
    if (editor.getDocument('text/lake') === before) throw error;
    return;
  }
  if (editor.getDocument('text/lake') === before) throw new Error('编辑器未能写入这段文字');
}
