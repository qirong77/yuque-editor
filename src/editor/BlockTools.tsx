import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Scissors } from 'lucide-react';
import YuqueIcon from '../ui/YuqueIcon';
import type { Lake } from './lake';
import { moveBlock, trackBlockDrag } from './blockDrag';
import './block-tools.css';

type Props = { editor: Lake; scroll: HTMLElement; onNotice: (message: string) => void };
type Action = 'up' | 'down' | 'copy' | 'cut' | 'delete' | 'add';
const actions = [
  ['up', '上移', <ArrowUp size={16} />], ['down', '下移', <ArrowDown size={16} />],
  ['copy', '复制', <YuqueIcon name="copy" />], ['cut', '剪切', <Scissors size={16} />],
  ['delete', '删除', <YuqueIcon name="delete" />], ['add', '在下方添加段落', <YuqueIcon name="plus" />],
] as const;

export default function BlockTools({ editor, scroll, onNotice }: Props) {
  const [block, setBlock] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const tools = useRef<HTMLDivElement>(null), grip = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null), line = useRef<HTMLDivElement>(null);
  const drag = useRef<(() => void) | null>(null), suppressClick = useRef(false);
  const menuId = useId();

  useEffect(() => {
    const listeners = new AbortController(), { signal } = listeners;
    const engine = scroll.querySelector('.ne-engine');
    function follow(target: EventTarget | null) {
      if (drag.current || open || !(target instanceof Element)) return;
      const next = target.closest<HTMLElement>('.ne-engine > [id]');
      if (next && next.parentElement === engine) setBlock(next);
      else if (target === engine || target.closest('.document-front, .ne-toc-view')) setBlock(null);
    }
    scroll.addEventListener('pointerover', event => { if (!event.buttons) follow(event.target); }, { signal });
    scroll.addEventListener('pointerdown', event => follow(event.target), { signal });
    scroll.addEventListener('keyup', () => follow(window.getSelection()?.focusNode?.parentElement ?? null), { signal });
    scroll.addEventListener('pointerleave', event => {
      if (event.pointerType !== 'touch' && !open && !drag.current && !tools.current?.contains(event.relatedTarget as Node)) setBlock(null);
    }, { signal });
    document.addEventListener('pointerdown', event => {
      if (!tools.current?.contains(event.target as Node)) {
        setOpen(false);
        if (!scroll.contains(event.target as Node)) setBlock(null);
      }
    }, { capture: true, signal });
    return () => listeners.abort();
  }, [scroll, open]);
  useEffect(() => () => drag.current?.(), []);

  useLayoutEffect(() => {
    if (!block?.parentElement || !tools.current) return;
    const target = block, bar = tools.current, button = grip.current!;
    function place() {
      const pane = scroll.getBoundingClientRect(), box = target.getBoundingClientRect();
      if (!target.isConnected || !box.height || box.bottom <= pane.top || box.top >= pane.bottom) {
        bar.hidden = true;
        if (!drag.current) { setBlock(null); setOpen(false); }
        return;
      }
      bar.hidden = false;
      // Leave the heading fold arrow and the table's row rail in their own gutter.
      const gap = target.matches('ne-table-hole,ne-h1,ne-h2,ne-h3,ne-h4,ne-h5,ne-h6') ? 24 : 6;
      const top = Math.min(pane.bottom - 24, Math.max(pane.top, box.top + Math.min(6, Math.max(0, (box.height - 24) / 2))));
      bar.style.left = `${Math.max(pane.left + 1, box.left - button.offsetWidth - gap)}px`;
      bar.style.top = `${top}px`;
      if (menu.current) {
        const below = pane.bottom - top - 28, above = top - pane.top - 4;
        const upwards = below < menu.current.scrollHeight + 2 && above > below;
        menu.current.dataset.above = String(upwards);
        menu.current.style.maxHeight = `${Math.max(32, upwards ? above : below)}px`;
      }
    }
    place();
    const resize = new ResizeObserver(place);
    resize.observe(scroll); resize.observe(block); resize.observe(block.parentElement);
    scroll.addEventListener('scroll', place, { passive: true });
    return () => { resize.disconnect(); scroll.removeEventListener('scroll', place); };
  }, [block, open, scroll]);

  useLayoutEffect(() => {
    if (open) menu.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [open]);

  function run(action: Action) {
    setOpen(false);
    if (!block?.isConnected) return;
    const node = editor.kernel.document.getNodeById(block.id), parent = node?.parentNode;
    if (!node || !parent?.isRootNode()) return;
    if (action === 'up' || action === 'down') {
      const neighbor = action === 'up' ? block.previousElementSibling : block.nextElementSibling;
      if (neighbor) moveBlock(editor, block, { block: neighbor, after: action === 'down' });
    } else {
      block.parentElement!.focus({ preventScroll: true });
      if (action === 'copy' || action === 'cut') {
        const range = document.createRange();
        range.selectNode(block);
        if (!editor.execCommand('copy', range)) { onNotice('未能复制内容块'); return; }
        if (action === 'copy') { onNotice('已复制内容块'); return; }
      }
      const editing = editor.kernel.editing, job = editing.newJob();
      // Keep a writable paragraph when the last block is cut or deleted.
      const paragraph = action === 'add' || parent.childCount === 1 ? job.createElement('p') : null;
      if (paragraph) job.insertAfter(parent, paragraph, node);
      const offset = node.offset;
      if (action !== 'add') job.removeChild(parent, node);
      const caret = paragraph ? job.newPosition(paragraph, 0) : job.newPosition(parent, offset);
      job.setSelection([job.newRange(caret)]);
      editing.commitJob(job);
    }
    setBlock(null);
  }

  return <>
    <div ref={tools} className="block-tools" hidden={!block} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }} onKeyDown={event => {
      if (event.key === 'Escape' && open) { event.preventDefault(); setOpen(false); grip.current?.focus(); }
      if (!open || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const buttons = Array.from(menu.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 :
        (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next]?.focus();
    }}>
      <button type="button" ref={grip} className="block-grip" aria-label="内容块操作" data-tooltip="可拖拽和点击"
        aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
        onPointerDown={event => {
          if (!block || !event.isPrimary || event.button !== 0) return;
          event.preventDefault(); suppressClick.current = false;
          drag.current = trackBlockDrag(event.nativeEvent, event.currentTarget, scroll, block, line.current!, (dragged, drop) => {
            drag.current = null; suppressClick.current = dragged;
            if (dragged) { setOpen(false); if (drop) moveBlock(editor, block, drop); setBlock(null); }
          });
        }} onClick={() => { if (!suppressClick.current) setOpen(value => !value); suppressClick.current = false; }}>
        <YuqueIcon name="drag" size={16} />
      </button>
      {open && block && <div ref={menu} id={menuId} className="doc-menu block-menu" role="menu" aria-label="内容块操作">
        {actions.map(([action, label, icon]) => <button type="button" key={action} role="menuitem"
          disabled={action === 'up' && !block.previousElementSibling || action === 'down' && !block.nextElementSibling}
          onClick={() => run(action)}>{icon}{label}</button>)}
      </div>}
    </div>
    <div className="block-drop-line" ref={line} hidden aria-hidden="true" />
  </>;
}
