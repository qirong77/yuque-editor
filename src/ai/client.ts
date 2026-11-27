export type Protocol = 'openai_responses' | 'openai_chat_completions';
export type ApiConfig = { protocol?: Protocol; baseUrl: string; model: string; apiKey: string };
export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

export function completionUrl(input: string, protocol: Protocol = 'openai_chat_completions') {
  let url: URL;
  try { url = new URL(input.trim()); } catch { throw new Error('请输入完整的 API 地址。'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('API 地址须为 HTTP(S) 地址，请在 API Key 栏单独填写密钥。');
  }
  const path = url.pathname.replace(/\/+$/, '');
  const responses = protocol === 'openai_responses';
  const suffix = responses ? '/responses' : '/chat/completions';
  const base = path.replace(/\/(?:chat\/completions|responses)$/, '');
  const version = responses && !base.endsWith('/v1') ? '/v1' : '';
  url.pathname = path.endsWith(suffix) ? path : `${base}${version}${suffix}`;
  return url.href;
}

function content(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(part => typeof part?.text === 'string' ? part.text : '').join('');
  return '';
}

function serverError(payload: any, key: string) {
  const message = payload?.error?.message ?? payload?.error ?? payload?.message;
  if (typeof message !== 'string') return '';
  return (key ? message.split(key).join('••••') : message).slice(0, 400);
}

export async function requestReply(config: ApiConfig, messages: ChatMessage[], signal: AbortSignal, onText: (text: string) => void) {
  const endpoint = completionUrl(config.baseUrl, config.protocol);
  const responses = config.protocol === 'openai_responses';
  const input = responses ? {
    instructions: messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n'),
    input: messages.filter(m => m.role !== 'system'),
  } : { messages };
  if (!config.model.trim()) throw new Error('请在模型设置中填写模型名称。');
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST', signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json', ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}) },
      body: JSON.stringify({ model: config.model.trim(), ...input, stream: true }),
    });
  } catch (error) {
    if (signal.aborted) throw error;
    const reason = serverError(error, config.apiKey) || '网络错误';
    throw new Error(`无法连接 API（${reason}）。请检查地址、网络及服务端 CORS 设置。`);
  }
  if (!response.ok) {
    const body = await response.text();
    let detail: string;
    try { detail = serverError(JSON.parse(body), config.apiKey); } catch { detail = serverError({ message: body }, config.apiKey); }
    const statusText = serverError({ message: response.statusText }, config.apiKey);
    throw new Error(`HTTP ${response.status} ${statusText}${detail ? ` · ${detail}` : ''}${response.status === 401 ? '。请检查 API Key。' : ''}`);
  }
  let emitted = false;
  let complete = false;
  let responsesFinished = false;
  const parts = new Map<string, string>();
  let pendingPrefix = '';
  function emitText(text: string) {
    if (!text) return;
    emitted = true;
    const key = config.apiKey;
    if (!key) { onText(text); return; }
    const masked = (pendingPrefix + text).split(key).join('••••');
    // Hold only a possible key prefix when a provider echoes its credential across events.
    let length = Math.min(key.length - 1, masked.length);
    while (length > 0 && !masked.endsWith(key.slice(0, length))) length--;
    pendingPrefix = masked.slice(masked.length - length);
    const ready = masked.slice(0, masked.length - length);
    if (ready) onText(ready);
  }
  function emitPart(part: string, text: unknown, snapshot: boolean) {
    if (typeof text !== 'string') throw new Error('Responses 返回的文本格式无效。');
    const previous = parts.get(part) ?? '';
    if (snapshot && !text.startsWith(previous)) throw new Error('Responses 最终文本与流式内容不一致。');
    const delta = snapshot ? text.slice(previous.length) : text;
    parts.set(part, previous + delta);
    emitText(delta);
  }
  function emit(payload: any, stream: boolean, eventName = '') {
    if (responses) {
      const type = payload?.type || eventName;
      const result = payload?.response ?? payload;
      const status = result?.status;
      if (type === 'error' || type === 'response.failed' || type === 'response.incomplete' || result?.error || status === 'failed' || status === 'incomplete') {
        const detail = serverError(result, config.apiKey) || serverError({ message: result?.incomplete_details?.reason }, config.apiKey);
        throw new Error(`Responses 请求未完成${detail ? ` · ${detail}` : ''}`);
      }
      if (type === 'response.output_text.delta' || type === 'response.output_text.done') {
        const snapshot = type.endsWith('.done');
        emitPart(`${payload.output_index ?? 0}:${payload.content_index ?? 0}`, snapshot ? payload.text : payload.delta, snapshot);
      } else if (!stream || type === 'response.completed') {
        if (status && status !== 'completed') throw new Error('Responses 尚未完成。');
        if (Array.isArray(result?.output)) {
          result.output.forEach((item: any, index: number) => {
            if (item?.type !== 'message' || !Array.isArray(item.content)) return;
            item.content.forEach((part: any, partIndex: number) => {
              if (part?.type === 'output_text') emitPart(`${index}:${partIndex}`, part.text, true);
            });
          });
        }
        if (!emitted && typeof result?.output_text === 'string') emitText(result.output_text);
        responsesFinished = true;
        complete = true;
      }
      return;
    }
    if (payload?.error) throw new Error(serverError(payload, config.apiKey) || '上游返回错误。');
    const choice = payload?.choices?.[0];
    const text = content((stream ? choice?.delta?.content : undefined) ?? choice?.message?.content ?? choice?.text);
    emitText(text);
  }
  function parseJson(raw: string) {
    try { return JSON.parse(raw); } catch { throw new Error('上游返回了无法解析的 JSON。'); }
  }
  if (/\bjson\b/i.test(response.headers.get('content-type') ?? '')) {
    emit(parseJson(await response.text()), false);
  } else {
    if (!response.body) throw new Error('上游没有返回响应正文。');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let data: string[] = [];
    let eventName = '';
    let format: 'unknown' | 'json' | 'sse' = 'unknown';
    function dispatch() {
      const event = data.join('\n');
      data = [];
      if (event.trim() === '[DONE]') complete = true;
      else if (event.trim()) emit(parseJson(event), true, eventName);
      eventName = '';
    }
    function line(text: string) {
      if (!text) dispatch();
      else if (text.startsWith('event:')) eventName = text.slice(6).trim();
      else if (text.startsWith('data:')) data.push(text.slice(5).replace(/^ /, ''));
    }
    try {
      while (!complete) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        if (format === 'unknown' && buffer.trimStart()) format = buffer.trimStart().startsWith('{') ? 'json' : 'sse';
        if (format === 'sse') {
          let start = 0;
          for (let i = 0; i < buffer.length && !complete; i++) {
            if (buffer[i] !== '\r' && buffer[i] !== '\n') continue;
            if (!done && buffer[i] === '\r' && i === buffer.length - 1) break;
            line(buffer.slice(start, i));
            if (buffer[i] === '\r' && buffer[i + 1] === '\n') i++;
            start = i + 1;
          }
          buffer = buffer.slice(start);
        }
        if (done) {
          if (format === 'json') emit(parseJson(buffer), false);
          else if (!complete) { line(buffer); dispatch(); }
          break;
        }
      }
    } finally {
      try { await reader.cancel(); } finally { reader.releaseLock(); }
    }
  }
  if (responses && !responsesFinished) throw new Error('Responses 流已断开，未收到完成事件。');
  if (!emitted) throw new Error('上游未返回可显示的回复。');
  if (pendingPrefix) onText(pendingPrefix);
}
