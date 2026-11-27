import type { WriteTarget, WritingContext } from '../types';
import type { EditorDocument } from '../types';
import type { Lake, LakeRange } from './lake';

type SavedPoint = { id: string; path: number[]; offset: number };
type Bookmark = { start: SavedPoint; end: SavedPoint; updatedAt: number };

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
  const point = ({ node, offset }: LakeRange['start']): SavedPoint => ({ id: node.id, path: node.getPath(), offset });
  const bookmark = model && !containsCard ? JSON.stringify({ start: point(model.start), end: point(model.end), updatedAt: doc.updatedAt }) : undefined;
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

export function insertReply(editor: Lake, body: HTMLElement, text: string, target: WriteTarget, context: WritingContext, updatedAt: number) {
  if (!text.trim()) throw new Error('回复中没有可以写入的文字');
  let range: LakeRange | null;
  if (target !== 'append') {
    range = originalRange(editor, context, updatedAt);
    if (!range) throw new Error('原选区已变化，请重新选择文字并生成改写');
    if (target === 'after') range = { start: range.end, end: range.end };
  } else {
    const end = document.createRange();
    end.selectNodeContents(body);
    end.collapse(false);
    range = editor.engine.transformDOMRange(end);
    if (!range) throw new Error('无法定位文末，请重新打开文档后再试');
    const last = body.lastElementChild;
    if (last && (!last.matches('ne-p') || last.textContent?.trim() || last.querySelector('ne-card'))) text = `\n${text}`;
  }
  // A single Lake paste is undoable and inherits marks at the replacement point.
  body.focus({ preventScroll: true });
  const selected = editor.kernel.execCommand('selection', { ranges: [range], anchor: 'start', focus: 'end' });
  const payload = { types: ['text/plain'], getData: (type: string) => type === 'text/plain' ? text : '' };
  if (!selected || !editor.kernel.execCommand('paste', payload, false, true)) throw new Error('编辑器未能写入这段文字');
}
