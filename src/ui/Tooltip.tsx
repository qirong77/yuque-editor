import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './controls.css';

const owner = (target: EventTarget | null) => target instanceof Element ? target.closest<HTMLElement>('[data-tooltip]') : null;

/** A single tooltip serves toolbar buttons, truncated names and dialog controls. */
export default function Tooltip() {
  const id = useId();
  const tip = useRef<HTMLDivElement>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  useEffect(() => {
    let candidate: HTMLElement | null = null;
    let timer: number | undefined;
    function show(next: HTMLElement | null) {
      if (candidate === next) return;
      candidate = next;
      window.clearTimeout(timer);
      setAnchor(null);
      if (next?.dataset.tooltip) timer = window.setTimeout(() => { if (next.isConnected) setAnchor(next); }, 350);
    }
    const hide = () => show(null);
    const controller = new AbortController(), { signal } = controller;
    document.addEventListener('pointerover', event => { if (event.pointerType === 'mouse') show(owner(event.target)); }, { signal });
    document.addEventListener('pointerout', event => { if (owner(event.target) !== owner(event.relatedTarget)) hide(); }, { signal });
    document.addEventListener('focusin', event => { const next = owner(event.target); show(next?.matches(':focus-visible') ? next : null); }, { signal });
    document.addEventListener('focusout', hide, { signal });
    document.addEventListener('pointerdown', hide, { capture: true, signal });
    document.addEventListener('keydown', hide, { capture: true, signal });
    document.addEventListener('scroll', hide, { capture: true, passive: true, signal });
    window.addEventListener('blur', hide, { signal });
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, []);

  useLayoutEffect(() => {
    if (!anchor || !tip.current) return;
    const element = tip.current;
    const place = () => {
      const rect = anchor.getBoundingClientRect();
      if (!anchor.isConnected || !rect.height) { setAnchor(null); return; }
      const width = element.offsetWidth, height = element.offsetHeight;
      element.style.left = `${Math.max(6, Math.min(rect.left + (rect.width - width) / 2, document.documentElement.clientWidth - width - 6))}px`;
      element.style.top = `${rect.top >= height + 12 ? rect.top - height - 6 : rect.bottom + 6}px`;
    };
    place();
    const resize = new ResizeObserver(place);
    resize.observe(anchor); resize.observe(element);
    const ids = anchor.getAttribute('aria-describedby')?.split(/\s+/).filter(Boolean) ?? [];
    anchor.setAttribute('aria-describedby', [...ids, id].join(' '));
    return () => {
      resize.disconnect();
      const rest = anchor.getAttribute('aria-describedby')?.split(/\s+/).filter(value => value && value !== id);
      if (rest?.length) anchor.setAttribute('aria-describedby', rest.join(' ')); else anchor.removeAttribute('aria-describedby');
    };
  }, [anchor, id]);

  return anchor && createPortal(<div id={id} ref={tip} className="ui-tooltip" role="tooltip">{anchor.dataset.tooltip}</div>,
    anchor.closest('[aria-modal="true"]') ?? document.body);
}
