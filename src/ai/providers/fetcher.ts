/**
 * Shared HTTP layer for AI providers: timeout + cancellation, bounded retries
 * with exponential backoff + jitter, and consistent error classification so
 * the UI can show useful messages ("busy", "bad key", "offline") instead of
 * raw stack traces.
 */
import { AiError, type ProviderId } from './types';

export interface RequestOptions {
  url: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs: number;
  signal?: AbortSignal;
  /** Total attempts including the first (default 3 = 1 try + 2 retries). */
  maxAttempts?: number;
  provider?: ProviderId;
}

const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => { clearTimeout(t); reject(new AiError('cancelled', 'Request cancelled.')); },
      { once: true },
    );
  });

/** Classify a non-OK HTTP response into an AiError with retry semantics. */
export async function httpError(res: Response, provider?: ProviderId): Promise<AiError> {
  let text = '';
  try { text = (await res.text()).slice(0, 600); } catch { /* body unreadable */ }
  const msg = /"message"\s*:\s*"([^"]{0,200})"/.exec(text)?.[1] ?? text.slice(0, 160);
  const busy = /high demand|overloaded|try again later|capacity|temporarily/i.test(text);
  if (res.status === 401 || res.status === 403) {
    return new AiError('auth', `Invalid API key or insufficient permission (${res.status}). ${msg}`, { provider });
  }
  if (res.status === 404) {
    return new AiError('not_found', `Model or endpoint not found (404). Check the model ID. ${msg}`, { provider });
  }
  if (res.status === 429) {
    return new AiError('rate_limit', `Rate limit reached — slowing down. ${msg}`, { provider, retryAfterMs: 4000 });
  }
  if (res.status === 503 || busy) {
    return new AiError('overloaded', `The AI service is busy right now. ${msg}`, { provider });
  }
  if (res.status >= 500) {
    return new AiError('server', `AI server error (${res.status}). ${msg}`, { provider });
  }
  return new AiError('bad_response', `Request rejected (${res.status}). ${msg}`, { provider });
}

export async function requestJson<T>(opts: RequestOptions): Promise<T> {
  const maxAttempts = Math.max(1, opts.maxAttempts ?? 3);
  let lastError: AiError = new AiError('network', 'AI request failed.', { provider: opts.provider });
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (attempt > 0) {
      const base = lastError.retryAfterMs ?? 900 * 2 ** (attempt - 1);
      await sleep(Math.min(base + Math.random() * 400, 15_000), opts.signal);
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs);
    const relay = () => ctrl.abort();
    opts.signal?.addEventListener('abort', relay, { once: true });
    try {
      const res = await fetch(opts.url, {
        method: opts.method ?? 'POST',
        headers: { 'content-type': 'application/json', ...opts.headers },
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        lastError = await httpError(res, opts.provider);
        if (!lastError.retryable) throw lastError;
        continue;
      }
      return (await res.json()) as T;
    } catch (e) {
      if (e instanceof AiError) {
        lastError = e;
        if (!e.retryable) throw e;
        continue;
      }
      if (opts.signal?.aborted) throw new AiError('cancelled', 'Request cancelled.');
      lastError = new AiError(
        'timeout',
        `The AI request timed out after ${Math.round(opts.timeoutMs / 1000)}s.`,
      );
    } finally {
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', relay);
    }
  }
  throw lastError;
}

export interface StreamEvent {
  text?: string;
  done?: boolean;
  error?: string;
}

/**
 * Consume an SSE/ndjson streaming response, invoking `onText` per chunk and
 * returning the concatenated text. Parsing lives in the caller's `parse` so
 * provider-specific line formats stay testable in isolation.
 */
export async function streamResponse(
  res: Response,
  parse: (line: string) => StreamEvent | null,
  onText?: (chunk: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) throw new AiError('bad_response', 'Streaming is not supported in this environment.');
  const decoder = new TextDecoder();
  let full = '';
  let buf = '';
  try {
    for (;;) {
      if (signal?.aborted) throw new AiError('cancelled', 'Request cancelled.');
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        const evt = parse(line);
        if (!evt) continue;
        if (evt.error) throw new AiError('server', evt.error);
        if (evt.text) {
          full += evt.text;
          onText?.(evt.text);
        }
      }
    }
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (signal?.aborted) throw new AiError('cancelled', 'Request cancelled.');
    throw new AiError('network', 'The AI stream failed mid-response.');
  } finally {
    reader.cancel().catch(() => undefined);
  }
  return full;
}
