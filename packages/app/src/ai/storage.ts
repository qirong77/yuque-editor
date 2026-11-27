import type { ApiConfig } from './client';
import type { WriteTarget, WritingContext } from './types';

export type Turn = {
  id: string; mode: 'chat' | 'write'; prompt: string; context: WritingContext; clipped: boolean;
  answer: string; status: 'pending' | 'done' | 'stopped' | 'error'; error?: string; applied?: WriteTarget;
};
const prefix = 'yuque.assistant.v1.';
const configKey = `${prefix}config`;
const secretKey = `${prefix}credential`;

export function readConfig(): ApiConfig {
  const config: ApiConfig = { protocol: 'openai_chat_completions', baseUrl: '', model: '', apiKey: '' };
  try {
    const prefs = JSON.parse(localStorage.getItem(configKey) || '{}');
    if (prefs.protocol === 'openai_responses') config.protocol = prefs.protocol;
    config.baseUrl = typeof prefs.baseUrl === 'string' ? prefs.baseUrl : '';
    config.model = typeof prefs.model === 'string' ? prefs.model : '';
    const secret = JSON.parse(sessionStorage.getItem(secretKey) || '{}');
    if (secret.url === config.baseUrl && typeof secret.key === 'string') config.apiKey = secret.key;
  } catch { /* Browser storage may be unavailable. */ }
  return config;
}

export function saveConfig(config: ApiConfig) {
  sessionStorage.removeItem(secretKey);
  localStorage.setItem(configKey, JSON.stringify({ protocol: config.protocol ?? 'openai_chat_completions', baseUrl: config.baseUrl, model: config.model }));
  if (config.apiKey) sessionStorage.setItem(secretKey, JSON.stringify({ url: config.baseUrl, key: config.apiKey }));
}

export function loadTurns(docId: string): Turn[] {
  try {
    const saved = JSON.parse(localStorage.getItem(prefix + 'doc.' + docId) || '{}');
    if (!Array.isArray(saved.turns) || !Array.isArray(saved.contexts)) return [];
    return saved.turns.flatMap((turn: Turn & { ref: number }) => {
      const context = saved.contexts[turn.ref];
      if (context?.docId !== docId || typeof turn.prompt !== 'string' || typeof turn.answer !== 'string') return [];
      return [{ ...turn, context, status: turn.status === 'pending' ? 'stopped' : turn.status }];
    });
  } catch { return []; }
}

export function saveTurns(docId: string, turns: Turn[]) {
  if (!turns.length) { localStorage.removeItem(prefix + 'doc.' + docId); return; }
  const refs = new Map<string, number>();
  const contexts: WritingContext[] = [];
  const records = turns.map(({ context, ...turn }) => {
    const serialized = JSON.stringify(context);
    let ref = refs.get(serialized);
    if (ref === undefined) { ref = contexts.length; contexts.push(context); refs.set(serialized, ref); }
    return { ...turn, ref };
  });
  localStorage.setItem(prefix + 'doc.' + docId, JSON.stringify({ turns: records, contexts }));
}
