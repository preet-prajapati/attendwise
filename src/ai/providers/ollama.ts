/** Ollama — local AI as a first-class citizen. Model IDs come from the user's server. */
import {
  AiError, timeoutOf,
  type AIProvider, type AIProviderConfig, type ConnectionTestResult,
  type GenerateOptions, type ProviderCapabilities,
} from './types';
import { dataUrlParts } from './types';
import { requestJson, streamResponse } from './fetcher';

interface OllamaMsg { role: string; content: string; images?: string[] }

/** Parse one ndjson line of an Ollama /api/chat stream (exported for tests). */
export function parseOllamaStreamLine(line: string): { text?: string; done?: boolean; error?: string } | null {
  const t = line.trim();
  if (!t) return null;
  try {
    const obj = JSON.parse(t) as {
      message?: { content?: string }; done?: boolean; error?: string;
    };
    return {
      text: typeof obj.message?.content === 'string' ? obj.message.content : undefined,
      done: Boolean(obj.done),
      error: typeof obj.error === 'string' ? obj.error : undefined,
    };
  } catch {
    return null;
  }
}

function messagesOf(options: GenerateOptions): OllamaMsg[] {
  const msgs: OllamaMsg[] = (options.messages ?? []).map((m) => ({ role: m.role, content: m.content }));
  if (options.blocks) {
    const images = options.blocks
      .filter((b): b is { type: 'image'; dataUrl: string } => b.type === 'image')
      .map((b) => dataUrlParts(b.dataUrl).base64);
    const text = options.blocks
      .filter((b): b is { type: 'text'; text: string } => b.type === 'text')
      .map((b) => b.text)
      .join('\n');
    const last = msgs[msgs.length - 1];
    if (last && last.role === 'user') {
      if (images.length) last.images = images;
      if (text) last.content = `${last.content}\n${text}`.trim();
    } else {
      msgs.push({ role: 'user', content: text, ...(images.length ? { images } : {}) });
    }
  }
  return msgs;
}

export const ollamaProvider: AIProvider = {
  id: 'ollama',
  label: 'Ollama (local)',
  isCloud: false,
  capabilities: (config): ProviderCapabilities => ({
    text: true,
    // Vision depends on the specific model (e.g. llava, qwen-vl) — user declares it.
    vision: config.vision ?? false,
    structured: false, // Ollama has a format option but it varies by version; we validate manually
    streaming: true,
  }),

  async generate(options, config) {
    if (!config.model.trim()) {
      throw new AiError('config', 'No model configured. Type the exact name your Ollama server exposes (`ollama list`).');
    }
    const baseUrl = (config.baseUrl || 'http://localhost:11434').replace(/\/+$/, '');
    const body = {
      model: config.model.trim(),
      messages: messagesOf(options),
      stream: Boolean(options.onToken),
      ...(options.json ? { format: 'json' } : {}),
      options: { temperature: options.temperature ?? 0.2 },
    };

    if (options.onToken) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutOf(config));
      const relay = () => ctrl.abort();
      options.signal?.addEventListener('abort', relay, { once: true });
      try {
        const res = await fetch(`${baseUrl}/api/chat`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        });
        if (!res.ok) {
          throw new AiError('server', `Ollama responded with ${res.status}. Is the model pulled?`, { provider: 'ollama' });
        }
        const text = await streamResponse(res, parseOllamaStreamLine, options.onToken, ctrl.signal);
        if (!text.trim()) throw new AiError('bad_response', 'Ollama streamed an empty response.', { provider: 'ollama' });
        return text;
      } catch (e) {
        if (e instanceof AiError) throw e;
        throw new AiError('network', `Could not reach Ollama at ${baseUrl}. Is it running?`, { provider: 'ollama' });
      } finally {
        clearTimeout(timer);
        options.signal?.removeEventListener('abort', relay);
      }
    }

    const res = await requestJson<{ message?: { content?: string } }>({
      url: `${baseUrl}/api/chat`,
      headers: { 'content-type': 'application/json' },
      body,
      timeoutMs: timeoutOf(config),
      signal: options.signal,
      provider: 'ollama',
    });
    const text = (res?.message?.content ?? '').trim();
    if (!text) throw new AiError('bad_response', 'Ollama returned an empty response.', { provider: 'ollama' });
    return text;
  },

  async testConnection(config) {
    const baseUrl = (config.baseUrl || 'http://localhost:11434').replace(/\/+$/, '');
    try {
      const res = await requestJson<{ models?: Array<{ name?: string }> }>({
        url: `${baseUrl}/api/tags`,
        method: 'GET',
        timeoutMs: Math.min(timeoutOf(config), 10_000),
        maxAttempts: 1,
        provider: 'ollama',
      });
      const models = (res.models ?? []).map((m) => String(m.name ?? '')).filter(Boolean);
      return { ok: true, detail: `Connected — ${models.length} models available.`, models: models.slice(0, 80) };
    } catch (e) {
      return { ok: false, detail: e instanceof Error ? e.message : String(e) };
    }
  },
};
