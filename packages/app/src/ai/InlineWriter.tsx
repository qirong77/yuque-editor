import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { TextInput } from '@qirong7777/yuque-editor/ui';
import { createPortal } from 'react-dom';
import { AlignLeft, ArrowUp, BookOpen, BriefcaseBusiness, ChevronRight, CircleHelp, Feather, Heading, Languages, List, ListChecks, ListOrdered, MessageCircle, PanelRightOpen, Pencil, Quote, RotateCcw, Send, Settings, Sparkles, Square, Text, WrapText, X } from 'lucide-react';
import type { InlineOrigin } from './types';
import type { Turn } from './storage';
import './inline.css';

type Props = {
  origin: InlineOrigin;
  turn?: Turn;
  busy: boolean;
  configured: boolean;
  applying: boolean;
  onAsk: (prompt: string) => void;
  onStop: () => void;
  onRetry: () => void;
  onApply: (target: 'replace' | 'after') => void;
  onSide: (settings?: boolean) => void;
  onClose: () => void;
};
type Option = [label: string, icon: typeof Text, prompt: string];
const groups: { label: string; options: Option[] }[] = [
  { label: '编辑调整选中内容', options: [
    ['丰富内容', AlignLeft, '在保留原意的基础上丰富选中内容，补充必要的细节。'],
    ['精简内容', WrapText, '精简选中内容，保留核心信息，删除重复表达。'],
    ['修改标点符号', Quote, '校正选中内容的标点符号，保留原有措辞。'],
    ['翻译', Languages, '翻译'],
    ['继续写', Pencil, '紧接选中内容继续写，延续原有语气。只输出续写段落。'],
  ] },
  { label: '改写口吻', options: [
    ['正式专业', BriefcaseBusiness, '用正式、专业的口吻改写选中内容，保留原意。'],
    ['轻松自然', MessageCircle, '用轻松自然的口吻改写选中内容。'],
    ['通俗易懂', BookOpen, '用通俗易懂的语言改写选中内容，解释必要的术语。'],
  ] },
  { label: '整理选区内容', options: [
    ['提取要点', List, '将选中内容整理为简明的要点列表。'],
    ['生成大纲', ListOrdered, '根据选中内容生成结构清晰的分层大纲。'],
    ['整理待办', ListChecks, '提取选中内容中的待办事项，只使用原文提供的信息。'],
  ] },
  { label: '根据选区内容写', options: [
    ['拟写标题', Heading, '根据选中内容拟写三个简洁的标题。'],
    ['撰写摘要', Feather, '根据选中内容撰写一段简明摘要。'],
    ['生成问答', CircleHelp, '根据选中内容编写一组问题及对应答案。'],
  ] },
];

// Keep the input next to the selection. Its menus grow away from the selected text.
function usePlacement(origin: InlineOrigin, root: React.RefObject<HTMLDivElement>) {
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const { scroll, range } = origin;
    let frame = 0;
    function place() {
      if (!el) return;
      const box = scroll.getBoundingClientRect();
      const viewport = window.visualViewport;
      const vx = viewport?.offsetLeft ?? 0, vy = viewport?.offsetTop ?? 0;
      const left = Math.max(vx, box.left + scroll.clientLeft);
      const right = Math.min(vx + (viewport?.width ?? window.innerWidth), box.left + scroll.clientLeft + scroll.clientWidth);
      const top = Math.max(vy, box.top + scroll.clientTop) + 5;
      const bottom = Math.min(vy + (viewport?.height ?? window.innerHeight), box.top + scroll.clientTop + scroll.clientHeight) - 5;
      const selection = range.getBoundingClientRect();
      const inset = Math.min(64, Math.max(8, (right - left) * .03));
      const below = Math.max(top, Math.min(bottom, selection.bottom + 6));
      const above = Math.max(top, Math.min(bottom, selection.top - 6));
      const upwards = bottom - below < 274 && above - top > bottom - below;
      const minimum = Math.min(200, Math.max(0, bottom - top));
      const edge = upwards ? Math.max(above, top + minimum) : Math.min(below, bottom - minimum);
      const available = upwards ? edge - top : bottom - edge;
      el.dataset.upwards = String(upwards);
      Object.assign(el.style, {
        visibility: available > 0 && right - left > 2 * inset ? 'visible' : 'hidden',
        left: `${left + inset}px`, width: `${Math.max(0, right - left - 2 * inset)}px`,
        top: `${edge}px`, maxHeight: `${available}px`,
      });
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(() => { frame = 0; place(); }); }
    place();
    const observer = new ResizeObserver(place);
    observer.observe(scroll);
    const node = range.commonAncestorContainer;
    const anchor = node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement;
    if (anchor) observer.observe(anchor);
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', place);
    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', place);
    viewport?.addEventListener('scroll', schedule);
    return () => {
      observer.disconnect(); cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule, true); window.removeEventListener('resize', place);
      viewport?.removeEventListener('resize', place); viewport?.removeEventListener('scroll', schedule);
    };
  }, [origin, root]);
}

export default function InlineWriter({ origin, turn, busy, configured, applying, onAsk, onStop, onRetry, onApply, onSide, onClose }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const primary = useRef<HTMLDivElement>(null);
  const secondary = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const [draft, setDraft] = useState('');
  const [group, setGroup] = useState(0);
  const [translate, setTranslate] = useState(false);
  const [language, setLanguage] = useState('英文');
  const [needsConfig, setNeedsConfig] = useState(false);
  usePlacement(origin, root);
  useLayoutEffect(() => { input.current?.focus({ preventScroll: true }); }, [origin.range]);
  useLayoutEffect(() => {
    const outside = (e: PointerEvent) => { if (!e.composedPath().includes(root.current!)) onClose(); };
    const escape = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); e.stopPropagation(); onClose(); } };
    document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', escape, true);
    return () => { document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', escape, true); };
  }, [onClose]);
  useLayoutEffect(() => { follow.current = true; }, [turn?.id, turn?.status === 'pending']);
  useLayoutEffect(() => { if (preview.current && follow.current) preview.current.scrollTop = preview.current.scrollHeight; }, [turn?.answer]);
  function ask(prompt: string) {
    if (!prompt.trim() || busy || applying) return;
    if (!configured) { setDraft(prompt.trim()); setNeedsConfig(true); return; }
    setNeedsConfig(false); setTranslate(false); setDraft(''); onAsk(prompt.trim());
  }
  function chooseGroup(index: number) { if (index !== group) { setGroup(index); setTranslate(false); } }
  function keyboard(e: KeyboardEvent<HTMLDivElement>, first: boolean) {
    const buttons = Array.from(e.currentTarget.querySelectorAll('button'));
    const index = buttons.indexOf(e.target as HTMLButtonElement);
    if (index < 0) return;
    let target: HTMLButtonElement | undefined;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') target = buttons[(index + buttons.length + (e.key === 'ArrowDown' ? 1 : -1)) % buttons.length];
    else if (e.key === 'Home' || e.key === 'End') target = buttons[e.key === 'Home' ? 0 : buttons.length - 1];
    else if (first && e.key === 'ArrowRight') target = secondary.current?.querySelector('button') ?? undefined;
    else if (!first && e.key === 'ArrowLeft') target = primary.current?.querySelectorAll('button')[group];
    if (target) { e.preventDefault(); target.focus(); }
  }
  const pending = busy || turn?.status === 'pending';
  const showConfig = !configured && (needsConfig || !!turn);
  return createPortal(<div className="inline-writer" ref={root} role="dialog" aria-label="选区智能助手">
    <form className="iw-query" onSubmit={e => { e.preventDefault(); ask(draft); }}>
      <Sparkles className="iw-spark" size={17} aria-hidden="true" />
      <TextInput plain ref={input} aria-label="向智能助手提问" placeholder="向智能助手提问…" value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => {
        if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229)) e.preventDefault();
        if (e.key === 'ArrowDown' && !turn) { e.preventDefault(); primary.current?.querySelectorAll('button')[group]?.focus(); }
      }} />
      {draft.trim() && <button className="iw-send" disabled={busy || applying} aria-label="发送提问" data-tooltip="发送提问"><ArrowUp size={16} /></button>}
      {!configured && <button type="button" onClick={() => draft.trim() ? onAsk(draft.trim()) : onSide(true)} aria-label="配置 AI 服务" data-tooltip="配置 AI 服务"><Settings size={15} /></button>}
      <button type="button" onClick={onClose} data-tooltip="关闭" aria-label="关闭选区智能助手"><X size={16} /></button>
    </form>
    <div className="iw-scroll">
      {showConfig && <div className="iw-config"><span role="status">请先配置 AI 服务</span><button onClick={() => draft.trim() ? onAsk(draft.trim()) : onSide(true)}>去配置</button></div>}
      {turn || busy ? <section className="iw-result" aria-label="选区写作回复">
        <div className="iw-result-head"><strong>{turn?.prompt || '写作回复'}</strong><button className="iw-link" onClick={() => onSide()}><PanelRightOpen size={14} />查看完整对话</button></div>
        {turn?.answer && <div className="iw-answer" ref={preview} tabIndex={0} aria-label="回复正文" onScroll={e => { const el = e.currentTarget; follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24; }}>{turn.answer}</div>}
        {pending && <span role="status" className="iw-status">正在生成…</span>}
        {turn?.status === 'error' && <p className="iw-error" role="alert">{turn.error || '生成失败，请重试。'}</p>}
        {turn?.status === 'stopped' && <span role="status" className="iw-status">已停止生成</span>}
        {turn?.applied && <span role="status" className="iw-status">{turn.applied === 'replace' ? '已替换选区' : turn.applied === 'append' ? '已追加到文末' : '已插入选区后'}</span>}
        <div className="iw-result-actions">{pending ? <button onClick={onStop}><Square size={13} />停止</button> : <>
          {turn?.status === 'done' && turn.answer.trim() && !turn.applied && <>{turn.clipped || !turn.context.bookmark ? <small>引用已截取或含有卡片，可在右侧对话将回复追加到文末。</small> : <><button className="iw-accent" disabled={applying} onClick={() => onApply('replace')}>替换选区</button><button disabled={applying} onClick={() => onApply('after')}>在选区后插入</button></>}</>}
          <button disabled={applying} onClick={() => configured ? onRetry() : setNeedsConfig(true)}><RotateCcw size={13} />{turn?.status === 'error' ? '重试' : '重新生成'}</button>
        </>}</div>
      </section> : <div className="iw-menus">
        <div className="iw-list iw-primary" ref={primary} role="group" aria-label="选区操作分类" onKeyDown={e => keyboard(e, true)}>{groups.map(({ label }, index) => <button key={label} aria-expanded={group === index} onPointerEnter={e => { if (e.pointerType === 'mouse') chooseGroup(index); }} onFocus={() => chooseGroup(index)} onClick={() => chooseGroup(index)}>{label}{index === group && <ChevronRight size={14} />}</button>)}</div>
        <div className="iw-list iw-secondary" ref={secondary} role="group" aria-label={groups[group].label} onKeyDown={e => keyboard(e, false)}>{groups[group].options.map(([label, Icon, prompt]) => <button key={label} aria-expanded={label === '翻译' ? translate : undefined} onClick={() => label === '翻译' ? setTranslate(!translate) : ask(prompt)}><Icon size={15} />{label}</button>)}
          {translate && <form noValidate className="iw-language" onSubmit={e => { e.preventDefault(); if (!language.trim()) return; ask(`将选中内容翻译成${language.trim()}，保留原意及原有段落结构。`); }}><label>目标语言<TextInput autoFocus required value={language} onFocus={e => e.target.select()} onChange={e => setLanguage(e.target.value)} /></label><button disabled={!language.trim()}><Send size={13} />开始翻译</button></form>}
        </div>
      </div>}
    </div>
  </div>, document.body);
}
