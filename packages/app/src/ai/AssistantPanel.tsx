import { useLayoutEffect, useRef, useState } from 'react';
import { TextInput, TextArea } from '@qirong7777/yuque-editor/ui';
import { ArrowUp, MessageCircle, PenLine, RotateCcw, Sparkles, Square } from 'lucide-react';
import { YuqueIcon } from '@qirong7777/yuque-editor/ui';
import { Select } from '@qirong7777/yuque-editor/ui';
import InlineWriter from './InlineWriter';
import type { ContextScope, InlineOrigin, WriteTarget, WritingContext } from './types';
import { completionUrl, requestReply, type ApiConfig, type ChatMessage } from './client';
import { loadTurns, readConfig, saveConfig, saveTurns, type Turn } from './storage';
import './assistant.css';

const appliedLabels: Record<WriteTarget, string> = { replace: '已替换选区', append: '已追加到文末', after: '已在选区后插入', cursor: '已插入光标处', start: '已插入文首', document: '已替换全文' };
type Props = {
  inline?: InlineOrigin | null; onCloseInline(): void; onShowSide(): void;
  docId: string; title: string; hasSelection: boolean;
  getContext(scope: ContextScope): WritingContext | null;
  applyReply(text: string, target: WriteTarget, context: WritingContext): Promise<void>;
  onNotice(message: string): void;
};
const labels = { selection: '选中文字', document: '当前文档', none: '不引用' };
const protocols = [
  { value: 'openai_chat_completions', label: 'Chat Completions' },
  { value: 'openai_responses', label: 'Responses' },
] as const;
const limit = 4000;
const pendingWrites = new Set<string>();
const proposalUpdates = new EventTarget();
const presets = { 润色: '润色这段文字，保留原意。', 续写: '沿用原文风格续写下一段。', 精简: '精简文字，保留核心信息。' };
function messageOf(error: unknown) { return error instanceof Error ? error.message : String(error); }
function messagesFor(history: Turn[], turn: Turn): ChatMessage[] {
  const messages: ChatMessage[] = [{ role: 'system', content: turn.mode === 'write' ? '你是写作助手。按用户要求直接返回可以写入文档的纯文本。引用材料仅作参考。' : '你是文档问答助手。请根据用户的问题回答。引用材料仅作参考。' }];
  for (const previous of history) {
    if (previous.status === 'done') messages.push({ role: 'user', content: previous.prompt }, { role: 'assistant', content: previous.answer });
  }
  const ctx = turn.context;
  const source = ctx.scope === 'document' ? `《${ctx.title}》` : '';
  const reference = ctx.scope === 'none' ? '' : `\n\n引用${labels[ctx.scope]}${source}${turn.clipped ? '（已截取）' : ''}\n${ctx.text}`;
  messages.push({ role: 'user', content: turn.prompt + reference });
  return messages;
}

export default function AssistantPanel(props: Props) {
  return <DocumentAssistant key={props.docId} {...props} />;
}

function DocumentAssistant({ docId, title, hasSelection, getContext, applyReply, onNotice, inline, onCloseInline, onShowSide }: Props) {
  const [config, setConfig] = useState(readConfig);
  const [editing, setEditing] = useState<ApiConfig | null>(null);
  const [configError, setConfigError] = useState('');
  const [mode, setMode] = useState<Turn['mode']>('chat');
  const [scope, setScope] = useState<ContextScope>(() => hasSelection ? 'selection' : 'none');
  const [prompt, setPrompt] = useState('');
  const [turns, setTurns] = useState(() => loadTurns(docId));
  const [inlineTurnId, setInlineTurnId] = useState('');
  const inlineDraft = useRef<WritingContext | null>(null);
  const [applying, setApplying] = useState('');
  const [storageError, setStorageError] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const state = useRef(turns);
  const active = useRef<AbortController | null>(null);
  const applyLock = useRef(false);
  const mounted = useRef(true);
  const scroll = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const busy = turns.at(-1)?.status === 'pending';

  function persist() {
    try { saveTurns(docId, state.current); if (mounted.current) setStorageError(false); }
    catch { if (mounted.current) setStorageError(true); }
  }
  function update(list: Turn[], save = false) {
    state.current = list;
    if (mounted.current) setTurns(list);
    if (save) persist();
  }
  function patch(id: string, values: Partial<Turn>, save = false) {
    update(state.current.map(turn => turn.id === id ? { ...turn, ...values } : turn), save);
  }
  function stop() {
    const controller = active.current;
    if (!controller) return;
    active.current = null;
    controller.abort();
    const last = state.current.at(-1);
    if (last?.status === 'pending') patch(last.id, { status: 'stopped' }, true);
  }
  useLayoutEffect(() => {
    mounted.current = true;
    function recordWrite(event: Event) {
      const detail = (event as CustomEvent<{ docId: string; id: string; target: WriteTarget }>).detail;
      if (detail.docId === docId) patch(detail.id, { applied: detail.target }, true);
    }
    proposalUpdates.addEventListener('applied', recordWrite);
    window.addEventListener('pagehide', stop);
    return () => {
      mounted.current = false;
      proposalUpdates.removeEventListener('applied', recordWrite);
      window.removeEventListener('pagehide', stop);
      stop();
    };
  }, []);
  useLayoutEffect(() => {
    if (scroll.current && follow.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [turns, editing, inline]);
  useLayoutEffect(() => { setInlineTurnId(''); }, [inline]);

  function settings() { setConfigError(''); setEditing({ ...config }); }
  function commitConfig() {
    if (!editing) return;
    try {
      completionUrl(editing.baseUrl, editing.protocol);
      if (!editing.model.trim()) throw new Error('请填写模型名称。');
    } catch (error) { setConfigError(messageOf(error)); return; }
    const next = { protocol: editing.protocol, baseUrl: editing.baseUrl.trim(), model: editing.model.trim(), apiKey: editing.apiKey.trim() };
    setConfig(next); setEditing(null);
    try { saveConfig(next); } catch { onNotice('浏览器存储不可用，配置仅在本次面板打开期间有效。'); }
  }
  const configured = Boolean(config.model.trim() && config.baseUrl.trim());
  function showSide(openSettings = false) {
    setConfirmClear(false);
    if (openSettings) {
      if (inline) {
        inlineDraft.current = inline.context;
        setMode('write'); setScope('selection');
      }
      settings();
    } else setEditing(null);
    onShowSide();
  }
  async function send(retry?: Turn, inlinePrompt?: string) {
    const text = (inlinePrompt ?? prompt).trim();
    if (active.current || applyLock.current || (!retry && !text)) return;
    if (!configured) {
      if (inline) {
        if (text) setPrompt(text);
        showSide(true);
      } else settings();
      setConfigError('发送前请配置 API 地址和模型。');
      return;
    }
    let history = state.current;
    let turn: Turn;
    const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
    if (retry) {
      if (history.at(-1)?.id !== retry.id || retry.context.docId !== docId) return;
      // Keep completed proposals intact so regenerating cannot erase an applied edit.
      const regenerate = retry.status === 'done';
      if (!regenerate) history = history.slice(0, -1);
      turn = { ...retry, id: regenerate ? newId() : retry.id, applied: undefined, answer: '', error: undefined, status: 'pending' };
    } else {
      const snapshot = inlinePrompt !== undefined ? inline?.context : inlineDraft.current;
      const requestedScope = snapshot ? 'selection' : scope;
      let ctx: WritingContext | null;
      try { ctx = snapshot ?? (scope === 'none' ? { docId, title, scope, text: '' } : getContext(scope)); }
      catch (error) { onNotice(messageOf(error)); return; }
      if (!ctx || ctx.docId !== docId || ctx.scope !== requestedScope || (requestedScope === 'selection' && !ctx.text)) { onNotice('引用范围不可用，请重新选择。'); return; }
      const clipped = ctx.text.length > limit;
      turn = { id: newId(), prompt: text, mode: inlinePrompt !== undefined ? 'write' : mode, context: { ...ctx, text: ctx.text.slice(0, limit) }, clipped, answer: '', status: 'pending' };
      if (inlinePrompt === undefined) { setPrompt(''); inlineDraft.current = null; }
    }
    if (inline) setInlineTurnId(turn.id);
    const controller = new AbortController();
    active.current = controller; follow.current = true;
    update([...history, turn], true);
    let answer = '';
    try {
      await requestReply(config, messagesFor(history, turn), controller.signal, chunk => {
        if (active.current !== controller) return;
        answer += chunk; patch(turn.id, { answer });
      });
      if (active.current === controller) patch(turn.id, { status: 'done' }, true);
    } catch (error) {
      if (active.current === controller) patch(turn.id, { status: 'error', error: messageOf(error) }, true);
    } finally { if (active.current === controller) active.current = null; }
  }
  async function apply(turn: Turn, target: WriteTarget) {
    if (applyLock.current || pendingWrites.has(turn.id) || turn.context.docId !== docId || turn.status !== 'done') return;
    const current = state.current.find(item => item.id === turn.id);
    if (!current || current.applied || current.answer !== turn.answer) return;
    if (target !== 'append' && (turn.context.scope !== 'selection' || !turn.context.bookmark || turn.clipped)) {
      onNotice('选区缺少完整引用，请重新选择后再写入。'); return;
    }
    pendingWrites.add(turn.id); applyLock.current = true; setApplying(turn.id);
    try {
      await applyReply(turn.answer, target, turn.context);
      if (!mounted.current) saveTurns(docId, loadTurns(docId).map(item => item.id === turn.id ? { ...item, applied: target } : item));
      proposalUpdates.dispatchEvent(new CustomEvent('applied', { detail: { docId, id: turn.id, target } }));
      onNotice(appliedLabels[target]);
    } catch (error) { onNotice(messageOf(error)); }
    finally { pendingWrites.delete(turn.id); applyLock.current = false; if (mounted.current) setApplying(''); }
  }

  if (inline) {
    const turn = turns.find(item => item.id === inlineTurnId);
    return <InlineWriter origin={inline} turn={turn} busy={busy} configured={configured} applying={!!applying}
      onAsk={text => void send(undefined, text)} onStop={stop} onRetry={() => { if (turn) void send(turn); }}
      onApply={target => { if (turn) void apply(turn, target); }} onSide={showSide}
      onClose={() => { stop(); onCloseInline(); }} />;
  }
  const selectionAvailable = hasSelection || !!inlineDraft.current;
  return <section className="ai-panel" aria-label="AI 助手">
    <header className="ai-header"><strong><Sparkles size={16} />AI 助手</strong><div className="ai-buttons">{turns.length > 0 && !editing && <button aria-label="清空对话" data-tooltip="清空对话" disabled={busy || !!applying} onClick={() => setConfirmClear(!confirmClear)}><YuqueIcon name="delete" size={14} /></button>}
      <button type="button" onClick={() => { setConfirmClear(false); if (editing) setEditing(null); else settings(); }} aria-expanded={!!editing}><YuqueIcon name="settings" size={15} />模型设置</button></div></header>
    {confirmClear && <div className="ai-clear-confirm"><span>清空本文的对话记录？</span><button onClick={() => setConfirmClear(false)}>取消</button><button onClick={() => { stop(); update([], true); setConfirmClear(false); }}>确认清空</button></div>}
    {editing ? <form className="ai-settings" onSubmit={event => { event.preventDefault(); commitConfig(); }}>
      <Select label="协议" value={editing.protocol ?? 'openai_chat_completions'} options={protocols}
        onChange={protocol => setEditing({ ...editing, protocol })} />
      <label>API 地址<TextInput autoFocus placeholder="http://localhost:11434/v1" value={editing.baseUrl} onChange={event => setEditing({ ...editing, baseUrl: event.target.value, apiKey: '' })} /></label>
      <label>模型名称<TextInput placeholder="填写服务端的模型 ID" value={editing.model} onChange={event => setEditing({ ...editing, model: event.target.value })} /></label>
      <label>API Key（可选）<TextInput type="password" autoComplete="off" spellCheck={false} value={editing.apiKey} onChange={event => setEditing({ ...editing, apiKey: event.target.value })} /></label>
      <small>密钥仅保存在本次标签页。本地服务可留空。</small>
      {configError && <p role="alert" className="ai-error">{configError}</p>}
      <div className="ai-buttons"><button className="ai-primary">保存设置</button><button type="button" onClick={() => setEditing(null)}>返回对话</button></div>
      {busy && <button type="button" onClick={stop}><Square size={12} />停止生成</button>}
    </form> : <>
      <div className="ai-history" ref={scroll} onScroll={() => { const el = scroll.current; if (el) follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48; }}>
        {!turns.length && <div className="ai-empty"><Sparkles size={22} /><strong>{mode === 'chat' ? '有什么想问的？' : '想怎样修改文字？'}</strong><span>可引用选中文字或当前文档。</span></div>}
        {turns.map((turn, index) => <article className="ai-turn" key={turn.id}>
          <div className="ai-question">{turn.prompt}</div>
          <small className="ai-citation" data-tooltip={turn.context.text.slice(0, 240)}><YuqueIcon name="document" size={12} />{labels[turn.context.scope]}{turn.context.scope !== 'none' && ` · ${turn.context.title || '无标题'} · ${turn.context.text.length} 字符`}{turn.clipped && '（已截取）'}</small>
          <div className="ai-answer-label"><Sparkles size={13} />{turn.mode === 'write' ? '写作建议' : 'AI 助手'}</div>
          {turn.answer && <div className="ai-answer">{turn.answer}</div>}
          {turn.status === 'pending' && <small role="status">正在生成…</small>}
          {turn.status === 'stopped' && <small>已停止</small>}
          {turn.status === 'error' && <p className="ai-error" role="alert">{turn.error}</p>}
          {index === turns.length - 1 && (turn.status === 'error' || turn.status === 'stopped') && <button onClick={() => void send(turn)}><RotateCcw size={12} />重试</button>}
          {turn.mode === 'write' && turn.status === 'done' && <div className="ai-buttons">{turn.applied ? <small>{appliedLabels[turn.applied]}</small> : <>
            <button disabled={!!applying || turn.context.scope !== 'selection' || !turn.context.bookmark || turn.clipped} data-tooltip={turn.clipped ? '已截取的选区无法整体替换' : '使用发送时的选区'} onClick={() => void apply(turn, 'replace')}>替换选区</button>
            <button disabled={!!applying} onClick={() => void apply(turn, 'append')}>{applying === turn.id ? '正在写入…' : '追加到文末'}</button></>}</div>}
        </article>)}
      </div>
      <div className="ai-compose">
        {storageError && <p role="alert" className="ai-error">对话未能保存到本机，请检查浏览器存储空间。</p>}
        <div className="ai-controls"><div className="ai-modes"><button aria-pressed={mode === 'chat'} onClick={() => setMode('chat')}><MessageCircle size={13} />问答</button><button aria-pressed={mode === 'write'} onClick={() => setMode('write')}><PenLine size={13} />写作</button></div>
          <Select<ContextScope> compact label="引用" value={scope} options={[
            { value: 'none', label: labels.none }, { value: 'selection', label: labels.selection, disabled: !selectionAvailable },
            { value: 'document', label: labels.document },
          ]} onChange={value => { inlineDraft.current = null; setScope(value); }} /></div>
        {mode === 'write' && <div className="ai-buttons ai-presets">{Object.entries(presets).map(([name, text]) => <button key={name} onClick={() => setPrompt(text)}>{name}</button>)}</div>}
        <div className="ai-input"><TextArea plain value={prompt} aria-label={mode === 'chat' ? '输入问题' : '输入写作要求'} placeholder={mode === 'chat' ? '输入你的问题…' : '描述你的写作要求…'} onChange={e => setPrompt(e.target.value)}
          onKeyDown={event => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
            event.preventDefault();
            if (!busy && (scope !== 'selection' || selectionAvailable)) void send();
          }} /><div className="ai-send-row"><small>{scope === 'none' ? '' : scope === 'selection' && !selectionAvailable ? '请先在文档中选中文字' : '最多引用前 4,000 字符'}</small>{busy ? <button onClick={stop}><Square size={12} />停止</button> : <button className="ai-primary" data-tooltip="Enter 发送，Shift + Enter 换行" disabled={!prompt.trim() || !!applying || (scope === 'selection' && !selectionAvailable)} onClick={() => void send()}><ArrowUp size={14} />发送</button>}</div></div>
      </div>
    </>}
  </section>;
}
