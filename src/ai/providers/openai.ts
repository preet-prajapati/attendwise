/**
 * OpenAI chat-completions clients. The 'compatible' variant targets
 * OpenAI-compatible local servers (llama.cpp server, LM Studio, vLLM, Ollama's
 * OpenAI shim, …). Model IDs come from the user — never guessed.
 */
import {
  AiError, dataUrlParts, timeoutOf,
  type AIProvider, type AIProviderConfig, type ConnectionTestResult,
  type GenerateOptions, type ProviderCapabilities,
} from './types';
import { httpError as httpErr, requestJson, streamResponse } from './fetcher';

type OpenAiContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

/** Parse one SSE line of an OpenAI-style stream (exported for tests). */
export function parseOpenAiStreamLine(line: string): { text?: string; done?: boolean } | null {
  if (!line.startsWith('data:')) return null;
  const data = line.slice(5).trim();
  if (data === '[DONE]') return { done: true };
  try {
    const obj = JSON.parse(data) as { choices?: Array<{ delta?: { content?: string } }> };
    const delta = obj.choices?.[0]?.delta?.content;
    return typeof delta === 'string' ? { text: delta } : { done: false };
  } catch {
    return null; // keep-alive / comment lines
  }
}

function messagesOf(options: GenerateOptions): Array<{ role: string; content: unknown }> {
  if (options.blocks) {
    const content: OpenAiContentPart[] = options.blocks.map((b) => {
      if (b.type === 'text') return { type: 'text', text: b.text };
      dataUrlParts(b.dataUrl); // fail early on garbage before sending
      return { type: 'image_url', image_url: { url: b.dataUrl } };
    });
    return [{ role: 'user', content }];
  }
  return (options.messages ?? []).map((m) => ({ role: m.role, content: m.content }));
}

export function makeOpenAiProvider(id: 'openai' | 'compatible'): AIProvider {
  const isCloud = id === 'openai';
  const base = (config: AIProviderConfig): string =>
    (config.baseUrl || (isCloud ? 'https://api.openai.com' : 'http://localhost:8080')).replace(/\/+$/, '');
  const headers = (config: AIProviderConfig): Record<string, string> => {
    const h: Record<string, string> = {};
    if (config.apiKey) h.authorization = `Bearer ${config.apiKey}`;
    return h;
  };

  return {
    id,
    label: isCloud ? 'OpenAI (cloud)' : 'OpenAI-compatible local server',
    isCloud,
    capabilities: (config): ProviderCapabilities => ({
      text: true,
      // Never assume a local model handles images — the user must declare it.
      vision: isCloud ? true : (config.vision ?? false),
      structured: true,
      streaming: true,
    }),

    async generate(options, config) {
      if (!config.model.trim()) throw new AiError('config', 'No model configured for this provider.');
      const body: Record<string, unknown> = {
        model: config.model.trim(),
        messages: messagesOf(options),
        temperature: options.temperature ?? 0.2,
        ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
        ...(options.json && isCloud ? { response_format: { type: 'json_object' } } : {}),
        stream: Boolean(options.onToken),
      };

      // Streaming path: single attempt (partial output is already visible to
      // the user, so blind retries would duplicate text).
      if (options.onToken) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), timeoutOf(config));
        const relay = () => ctrl.abort();
        options.signal?.addEventListener('abort', relay, { once: true });
        try {
          const res = await fetch(`${base(config)}/v1/chat/completions`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', ...headers(config) },
            body: JSON.stringify(body),
            signal: ctrl.signal,
          });
          if (!res.ok) throw await httpErr(res, id);
          const text = await streamResponse(res, parseOpenAiStreamLine, options.onToken, ctrl.signal);
          if (!text.trim()) throw new AiError('bad_response', 'The server streamed an empty response.', { provider: id });
          return text;
        } catch (e) {
          if (e instanceof AiError) throw e;
          throw new AiError('network', `Could not reach ${base(config)}. Is the local server running?`, { provider: id });
        } finally {
          clearTimeout(timer);
          options.signal?.removeEventListener('abort', relay);
        }
      }

      const res = await requestJson<{ choices?: Array<{ message?: { content?: string } }> }>({
        url: `${base(config)}/v1/chat/completions`,
        headers: headers(config),
        body,
        timeoutMs: timeoutOf(config),
        signal: options.signal,
        provider: id,
      });
      const text = (res?.choices?.[0]?.message?.content ?? '').trim();
      if (!text) throw new AiError('bad_response', 'The server returned an empty response.', { provider: id });
      return text;
    },

    async testConnection(config) {
      try {
        const res = await requestJson<{ data?: Array<{ id?: string }> }>({
          url: `${base(config)}/v1/models`,
          method: 'GET',
          headers: headers(config),
          timeoutMs: Math.min(timeoutOf(config), 15_000),
          maxAttempts: 1,
          provider: id,
        });
        const models = (res.data ?? []).map((m) => String(m.id ?? '')).filter(Boolean);
        return { ok: true, detail: `Connected — ${models.length} models available.`, models: models.slice(0, 80) };
      } catch (e) {
        return { ok: false, detail: e instanceof Error ? e.message : String(e) };
      }
    },
  };
}
