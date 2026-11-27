import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';
import YuqueIcon from './YuqueIcon';
import './controls.css';

type Option<T extends string> = { value: T; label: string; disabled?: boolean; icon?: ReactNode };
type Props<T extends string> = {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  compact?: boolean;
};

function positionList(anchor: HTMLElement, list: HTMLElement, compact: boolean) {
  const rect = anchor.getBoundingClientRect();
  const viewport = window.visualViewport;
  const left = viewport?.offsetLeft ?? 0;
  const top = viewport?.offsetTop ?? 0;
  const width = viewport?.width ?? document.documentElement.clientWidth;
  const height = viewport?.height ?? document.documentElement.clientHeight;
  const gutter = 8, gap = 4;
  const listWidth = Math.min(compact ? Math.max(136, rect.width) : rect.width, width - 2 * gutter);
  list.style.width = `${listWidth}px`;
  list.style.left = `${Math.max(left + gutter, Math.min(compact ? rect.right - listWidth : rect.left, left + width - listWidth - gutter))}px`;
  const above = rect.top - top - gap - gutter;
  const below = top + height - rect.bottom - gap - gutter;
  const naturalHeight = Math.min(280, list.scrollHeight + list.offsetHeight - list.clientHeight);
  const upwards = below < naturalHeight && above > below;
  list.style.maxHeight = `${Math.max(0, Math.min(280, upwards ? above : below))}px`;
  list.style.top = `${upwards ? rect.top - gap - list.offsetHeight : rect.bottom + gap}px`;
}

export default function Select<T extends string>({ label, value, options, onChange, compact = false }: Props<T>) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [highlight, setHighlight] = useState<T | null>(null);
  const keyboard = useRef(true);
  const search = useRef({ text: '', time: 0 });
  const enabled = useMemo(() => options.filter(option => !option.disabled), [options]);
  const selected = options.find(option => option.value === value);
  const current = enabled.find(option => option.value === highlight) ?? enabled.find(option => option.value === value) ?? enabled[0];
  const open = highlight !== null && !!current;
  const listId = `${id}-list`, labelId = `${id}-label`;
  const currentIndex = open ? options.indexOf(current) : -1;

  useLayoutEffect(() => {
    if (!open) return;
    const anchor = trigger.current!, popup = list.current!;
    const place = () => positionList(anchor, popup, compact);
    const scroll = (event: Event) => { if (event.target !== popup && !popup.contains(event.target as Node)) place(); };
    const outside = (event: PointerEvent) => {
      if (!anchor.contains(event.target as Node) && !popup.contains(event.target as Node)) setHighlight(null);
    };
    place();
    const controller = new AbortController();
    const { signal } = controller;
    const resize = new ResizeObserver(place);
    resize.observe(anchor);
    resize.observe(popup);
    const visibility = new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) setHighlight(null); });
    visibility.observe(anchor);
    document.addEventListener('pointerdown', outside, { capture: true, signal });
    document.addEventListener('scroll', scroll, { capture: true, passive: true, signal });
    window.addEventListener('resize', place, { signal });
    window.visualViewport?.addEventListener('resize', place, { signal });
    window.visualViewport?.addEventListener('scroll', place, { signal });
    return () => { controller.abort(); resize.disconnect(); visibility.disconnect(); };
  }, [open, compact, options.length]);

  useLayoutEffect(() => {
    if (open && keyboard.current) list.current?.children[currentIndex]?.scrollIntoView({ block: 'nearest' });
  }, [open, currentIndex]);

  function choose(option: Option<T>) {
    if (option.disabled) return;
    setHighlight(null);
    if (option.value !== value) onChange(option.value);
    trigger.current?.focus({ preventScroll: true });
  }
  function keyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.nativeEvent.isComposing || event.metaKey || event.ctrlKey || !current) return;
    keyboard.current = true;
    if (event.key === 'Tab') { setHighlight(null); return; }
    if (event.key === 'Escape') {
      if (open) { event.preventDefault(); event.stopPropagation(); setHighlight(null); }
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (open) choose(current); else setHighlight(current.value);
      return;
    }
    const index = enabled.indexOf(current);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setHighlight(open ? enabled[(index + step + enabled.length) % enabled.length].value : current.value);
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      setHighlight(enabled[event.key === 'Home' ? 0 : enabled.length - 1].value);
    } else if (event.key.length === 1 && !event.altKey) {
      event.preventDefault();
      const now = performance.now(), key = event.key.toLocaleLowerCase();
      const prefix = now - search.current.time < 650 ? search.current.text + key : key;
      search.current = { time: now, text: prefix };
      const matches = (option: Option<T>) => option.label.toLocaleLowerCase().startsWith(prefix);
      const start = index + Number(prefix.length === 1);
      const match = enabled.slice(start).find(matches) ?? enabled.slice(0, start).find(matches);
      if (match) setHighlight(match.value);
    }
  }

  return <div className={`ui-select${compact ? ' ui-select-compact' : ''}`}>
    <label id={labelId} htmlFor={id}>{label}</label>
    <button type="button" id={id} ref={trigger} className="ui-select-trigger" role="combobox" aria-labelledby={labelId}
      aria-expanded={open} aria-controls={open ? listId : undefined} aria-haspopup="listbox" disabled={!enabled.length}
      aria-activedescendant={open ? `${listId}-${currentIndex}` : undefined}
      onBlur={() => setHighlight(null)} onKeyDown={keyDown} onClick={event => {
        event.currentTarget.focus({ preventScroll: true }); keyboard.current = true;
        setHighlight(open ? null : current?.value ?? null);
      }}><span className="ui-select-value">{selected?.icon}<span>{selected?.label}</span></span><ChevronDown size={14} aria-hidden="true" /></button>
    {open && createPortal(<div ref={list} id={listId} role="listbox" aria-labelledby={labelId} className="ui-select-list"
      onMouseDown={event => event.preventDefault()}>
      {options.map((option, index) => <div key={option.value} id={`${listId}-${index}`} role="option" aria-selected={option.value === value}
        aria-disabled={option.disabled || undefined} data-active={index === currentIndex || undefined}
        onPointerMove={event => {
          if (event.pointerType === 'mouse' && !option.disabled && index !== currentIndex) { keyboard.current = false; setHighlight(option.value); }
        }} onClick={() => choose(option)}>
        <span className="ui-select-value">{option.icon}<span>{option.label}</span></span>{option.value === value && <YuqueIcon name="check" size={15} />}
      </div>)}
    </div>, trigger.current?.closest('[aria-modal="true"]') ?? document.body)}
  </div>;
}
