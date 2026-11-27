import { useLayoutEffect, useRef, type AriaAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import './Dialog.css';

type Props = Pick<AriaAttributes, 'aria-label' | 'aria-labelledby'> & {
  children: ReactNode;
  className: string;
  onClose: () => void;
  dismissOnBackdrop?: boolean;
  restoreFocus?: () => void;
};

type Layer = { panel: HTMLDivElement; opener: Element | null };
const layers: Layer[] = [];

function tabStops(panel: HTMLElement) {
  return Array.from(panel.querySelectorAll<HTMLElement>('button, input, textarea, select, a[href], [tabindex], [contenteditable="true"]'))
    .filter(item => item.tabIndex >= 0 && !item.matches(':disabled') && item.getClientRects().length > 0);
}

export default function Dialog({ children, className, onClose, dismissOnBackdrop, restoreFocus, ...label }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const restore = useRef(restoreFocus);
  const startedOutside = useRef(false);
  useLayoutEffect(() => { restore.current = restoreFocus; }, [restoreFocus]);
  useLayoutEffect(() => {
    const element = panel.current!;
    const layer = { panel: element, opener: document.activeElement };
    const previous = layers.at(-1);
    const root = document.getElementById('root');
    layers.push(layer);
    if (previous) previous.panel.inert = true;
    if (root) root.inert = true;
    const focusFirst = () => (tabStops(element)[0] ?? element).focus({ preventScroll: true });
    focusFirst();

    const containFocus = (event: FocusEvent) => {
      if (layers.at(-1) === layer && !element.contains(event.target as Node)) focusFirst();
    };
    document.addEventListener('focusin', containFocus);
    return () => {
      document.removeEventListener('focusin', containFocus);
      const index = layers.indexOf(layer);
      const above = layers[index + 1];
      layers.splice(index, 1);
      if (above) {
        if (element.contains(above.opener)) above.opener = layer.opener;
        return;
      }
      const next = layers.at(-1);
      if (next) next.panel.inert = false;
      else if (root) root.inert = false;
      if (restore.current) restore.current();
      else if (layer.opener instanceof HTMLElement && layer.opener.isConnected) layer.opener.focus({ preventScroll: true });
      else if (next) (tabStops(next.panel)[0] ?? next.panel).focus();
    };
  }, []);

  function keyDown(event: KeyboardEvent) {
    event.stopPropagation();
    const element = panel.current;
    if (!element || layers.at(-1)?.panel !== element || event.defaultPrevented || event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape') { event.preventDefault(); onClose(); }
    if (event.key === 'Tab') {
      const stops = tabStops(element);
      const active = document.activeElement as HTMLElement;
      if (active === (event.shiftKey ? stops[0] : stops.at(-1)) || !stops.includes(active)) {
        event.preventDefault();
        ((event.shiftKey ? stops.at(-1) : stops[0]) ?? element).focus();
      }
    }
  }
  return createPortal(<div className="ui-dialog-overlay"
    onKeyDown={keyDown}
    onPointerDown={event => {
      startedOutside.current = event.target === event.currentTarget;
      if (startedOutside.current) event.preventDefault();
    }}
    onClick={event => {
      event.stopPropagation();
      if (dismissOnBackdrop && startedOutside.current && event.target === event.currentTarget) onClose();
    }}>
    <div ref={panel} className={className} role="dialog" aria-modal="true" tabIndex={-1} {...label}>{children}</div>
  </div>, document.body);
}
