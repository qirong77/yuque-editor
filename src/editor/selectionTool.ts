export function trackSelection(body: HTMLElement, scroll: HTMLElement, button: HTMLButtonElement, change: (range: Range | null) => void) {
  let range: Range | null = null;
  let frame = 0;
  let dragging = false;
  const listeners = new AbortController();
  const { signal } = listeners;

  function position() {
    frame = 0;
    if (!range || dragging || !body.contains(range.commonAncestorContainer) ||
      (!body.contains(document.activeElement) && document.activeElement !== button)) { button.hidden = true; return; }
    const bounds = scroll.getBoundingClientRect();
    const line = Array.from(range.getClientRects()).find(rect => rect.width > 0 && rect.height > 0 && rect.bottom > bounds.top && rect.top < bounds.bottom);
    if (!line) { button.hidden = true; return; }
    const left = Math.max(bounds.left + 4, Math.min(line.left, bounds.right - 42));
    const top = line.top - 40 >= bounds.top ? line.top - 40 : Math.min(line.bottom + 4, bounds.bottom - 36);
    button.style.left = `${left}px`; button.style.top = `${top}px`; button.hidden = false;
  }
  function schedule() { if (range && !frame) frame = requestAnimationFrame(position); }
  function read() {
    const selected = window.getSelection();
    if (!selected?.rangeCount || !body.contains(selected.anchorNode) || !body.contains(selected.focusNode)) { button.hidden = true; return; }
    // Input fields in the assistant may take focus without changing the quoted text.
    if (selected.isCollapsed && !body.contains(document.activeElement)) { button.hidden = true; return; }
    const next = selected.getRangeAt(0);
    const container = next.commonAncestorContainer;
    const inCard = (container instanceof Element ? container : container.parentElement)?.closest('ne-card');
    range = selected.isCollapsed || inCard ? null : next.cloneRange();
    change(range);
    if (range) schedule(); else button.hidden = true;
  }
  document.addEventListener('selectionchange', read, { signal });
  body.addEventListener('pointerdown', () => { dragging = true; button.hidden = true; }, { signal });
  const release = () => { if (dragging) { dragging = false; read(); } };
  document.addEventListener('pointerup', release, { signal });
  document.addEventListener('pointercancel', release, { signal });
  document.addEventListener('focusin', schedule, { signal });
  scroll.addEventListener('scroll', schedule, { passive: true, capture: true, signal });
  window.addEventListener('resize', schedule, { signal });
  const observer = new ResizeObserver(schedule);
  observer.observe(scroll);
  return () => { listeners.abort(); observer.disconnect(); cancelAnimationFrame(frame); button.hidden = true; };
}
