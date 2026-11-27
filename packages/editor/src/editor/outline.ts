// Lake owns the outline tree, scroll tracking, folding, and hover preview in both renderers.
// The enclosing workspace supplies its width, saved pin preference, and keyboard controls.
const storageKey = 'yuque.panel.outline';
const fullWidth = 905;

export function outlinePreference() {
  try { return localStorage.getItem(storageKey) !== 'closed'; }
  catch { return true; }
}

export function fitsOutline(scroll: HTMLElement) {
  return scroll.clientWidth >= fullWidth;
}

function labelButton(element: HTMLElement | null, label: string) {
  if (!element) return;
  element.setAttribute('role', 'button');
  element.setAttribute('aria-label', label);
  element.tabIndex = 0;
}

function labelHeading(row: Element) {
  const text = row.querySelector<HTMLElement>('.ne-toc-item-text');
  if (!text) return;
  const anchor = text.querySelector('a') ?? text;
  if (anchor === text) labelButton(text, text.title);
  if (row.classList.contains('ne-toc-selected')) anchor.setAttribute('aria-current', 'location');
  else anchor.removeAttribute('aria-current');
  const fold = row.querySelector<HTMLElement>('.ne-toc-fold-btn');
  if (fold) {
    const expanded = !fold.querySelector('.ne-rotate-270');
    labelButton(fold, `${expanded ? '折叠' : '展开'}${text.title}`);
    fold.setAttribute('aria-expanded', String(expanded));
  }
}

export function connectOutline(root: HTMLElement, scroll: HTMLElement, onChange: (pinned: boolean | null) => void) {
  const view = root.querySelector<HTMLElement>('.ne-toc-view');
  const pin = view?.querySelector<HTMLElement>('.ne-toc-pin-wrap');
  if (!view || !pin) { onChange(null); return; }

  let preferred = outlinePreference();
  let wide = fitsOutline(scroll);
  let pinned = view.classList.contains('ne-toc-normal-view');
  let automatic = false;
  const listeners = new AbortController();
  const { signal } = listeners;
  view.setAttribute('role', 'navigation');
  view.setAttribute('aria-label', '文档大纲');
  const labelHeader = () => {
    labelButton(pin, pinned ? '隐藏大纲' : '显示大纲');
    pin.tabIndex = pinned ? 0 : -1;
    pin.setAttribute('aria-expanded', String(pinned));
    view.tabIndex = pinned ? -1 : 0;
    const fold = view.querySelector<HTMLElement>('.ne-toc-fold-wrap');
    labelButton(fold, fold?.querySelector('.ne-icon-toc-unfold') ? '全部展开' : '全部折叠');
    if (fold) fold.tabIndex = pinned ? 0 : -1;
  };
  const setMode = (next: boolean) => {
    if (next === pinned) return;
    automatic = true;
    try { pin.click(); } finally { automatic = false; }
  };

  view.addEventListener('click', event => {
    const target = event.target as Element;
    if (pin.contains(target)) {
      pinned = !pinned;
      if (!automatic) {
        preferred = pinned;
        try { localStorage.setItem(storageKey, pinned ? 'open' : 'closed'); } catch { /* Session preference still applies. */ }
      }
      labelHeader();
      onChange(pinned);
      if (!pinned && document.activeElement === pin) view.focus({ preventScroll: true });
    } else if (!wide && target.closest('.ne-toc-item-text')) {
      queueMicrotask(() => { if (!signal.aborted) setMode(false); });
    }
  }, { capture: true, signal });
  view.addEventListener('keydown', event => {
    const target = event.target as HTMLElement;
    if (event.key === 'Escape' && !wide && pinned) { setMode(false); view.focus(); }
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (target === view && !pinned) { event.preventDefault(); pin.click(); pin.focus(); }
    else if (target.getAttribute('role') === 'button') { event.preventDefault(); target.click(); }
  }, { signal });
  view.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || pinned) return;
    event.preventDefault();
    pin.click();
  }, { signal });

  // React in Lake replaces outline rows as headings change. Decorate only the affected rows.
  view.querySelectorAll('.ne-toc-item').forEach(labelHeading);
  const observer = new MutationObserver(records => {
    const rows = new Set<Element>();
    for (const record of records) {
      const target = record.target instanceof Element ? record.target : record.target.parentElement;
      const row = target?.closest('.ne-toc-item');
      if (row) rows.add(row);
      else {
        if (target?.closest('.ne-toc-pin') || target === view) labelHeader();
        record.addedNodes.forEach(node => {
          if (!(node instanceof Element)) return;
          if (node.matches('.ne-toc-item')) rows.add(node);
          else node.querySelectorAll('.ne-toc-item').forEach(item => rows.add(item));
        });
      }
    }
    rows.forEach(labelHeading);
  });
  observer.observe(view, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'title'] });
  const resize = new ResizeObserver(() => {
    const next = fitsOutline(scroll);
    if (next !== wide) {
      wide = next;
      scroll.classList.toggle('outline-overlay', !wide);
      setMode(wide && preferred);
    }
  });
  scroll.classList.toggle('outline-overlay', !wide);
  resize.observe(scroll, { box: 'border-box' });
  labelHeader();
  setMode(wide && preferred);
  onChange(pinned);
  return {
    toggle: () => pin.click(),
    destroy() { resize.disconnect(); observer.disconnect(); listeners.abort(); scroll.classList.remove('outline-overlay'); },
  };
}
