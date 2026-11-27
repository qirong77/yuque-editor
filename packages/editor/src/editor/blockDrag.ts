import type { Lake } from './lake';

type Drop = { block: Element; after: boolean };

export function moveBlock(editor: Lake, source: HTMLElement, { block, after }: Drop) {
  const { document: doc, editing } = editor.kernel;
  const node = doc.getNodeById(source.id), reference = doc.getNodeById(block.id);
  const parent = node?.parentNode;
  if (!parent?.isRootNode() || !node || reference?.parentNode !== parent || node === reference) return;
  if (node.offset === reference.offset + (after ? 1 : -1)) return;
  // Move the existing Lake node in one history entry, including its card data and IDs.
  source.parentElement?.focus({ preventScroll: true });
  const job = editing.newJob();
  if (after) job.insertAfter(parent, node, reference);
  else job.insertBefore(parent, node, reference);
  editing.commitJob(job);
}

export function trackBlockDrag(start: PointerEvent, grip: HTMLElement, scroll: HTMLElement, source: HTMLElement,
  line: HTMLElement, finish: (dragged: boolean, drop: Drop | null) => void) {
  const body = source.parentElement!;
  const listeners = new AbortController(), { signal } = listeners;
  let x = start.clientX, y = start.clientY, frame = 0, dragged = false;
  let blocks: Element[] = [], drop: Drop | null = null;

  function position() {
    frame = 0;
    line.hidden = true;
    drop = null;
    const pane = scroll.getBoundingClientRect(), rect = body.getBoundingClientRect();
    if (x < Math.max(pane.left, rect.left - 52) || x > Math.min(pane.right, rect.right + 16) ||
      y < pane.top || y >= pane.bottom || y < rect.top - 12 || !source.isConnected || !blocks.length) return;
    const hit = document.elementFromPoint(x, y);
    if (!scroll.contains(hit) || hit?.closest('.ne-toc-view')) return;

    // Only read the blocks bordering the pointer, even in long documents.
    let low = 0, high = blocks.length;
    while (low < high) {
      const mid = (low + high) >>> 1, box = blocks[mid].getBoundingClientRect();
      if (y < box.top + box.height / 2) high = mid; else low = mid + 1;
    }
    const after = low === blocks.length, block = blocks[after ? low - 1 : low];
    if (block !== source && (after ? block.nextElementSibling : block.previousElementSibling) !== source) {
      const box = block.getBoundingClientRect();
      drop = { block, after };
      line.style.left = `${rect.left}px`;
      line.style.width = `${rect.width}px`;
      line.style.top = `${(after ? box.bottom : box.top) - 1}px`;
      line.hidden = false;
    }
    const edge = 36;
    const speed = Math.max(0, y - pane.bottom + edge) - Math.max(0, pane.top + edge - y);
    if (speed) {
      const was = scroll.scrollTop;
      scroll.scrollTop += Math.sign(speed) * Math.ceil(Math.abs(speed) / 3);
      if (scroll.scrollTop !== was) frame = requestAnimationFrame(position);
    }
  }

  function end(apply: boolean) {
    if (signal.aborted) return;
    listeners.abort();
    if (apply && dragged) { cancelAnimationFrame(frame); position(); }
    cancelAnimationFrame(frame);
    if (grip.hasPointerCapture(start.pointerId)) grip.releasePointerCapture(start.pointerId);
    source.classList.remove('ne-brick-source-shadow');
    grip.classList.remove('is-dragging');
    line.hidden = true;
    finish(dragged, apply ? drop : null);
  }
  grip.setPointerCapture(start.pointerId);
  grip.addEventListener('pointermove', e => {
    if (e.pointerId !== start.pointerId) return;
    x = e.clientX; y = e.clientY;
    if (!dragged) {
      if (Math.hypot(x - start.clientX, y - start.clientY) < 4) return;
      dragged = true;
      blocks = Array.from(body.children).filter(el => el.id && el.getBoundingClientRect().height > 0);
      source.classList.add('ne-brick-source-shadow');
      grip.classList.add('is-dragging');
    }
    if (!frame) frame = requestAnimationFrame(position);
  }, { signal });
  grip.addEventListener('pointerup', e => {
    if (e.pointerId === start.pointerId) { x = e.clientX; y = e.clientY; end(true); }
  }, { signal });
  const cancel = () => end(false);
  grip.addEventListener('lostpointercapture', cancel, { signal });
  grip.addEventListener('pointercancel', cancel, { signal });
  window.addEventListener('blur', cancel, { signal });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); cancel(); } }, { signal });
  return cancel;
}
