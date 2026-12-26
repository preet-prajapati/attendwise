/**
 * Opt-in AI timetable recognition (v0.3). The plain OCR parser handles simple
 * line/grid layouts, but dense official grids (time columns, abbreviation
 * legends) need a vision model. This module is deliberately split:
 *   - parseAiSlots / aiSlotsToRows: PURE and unit-tested, turn the model's
 *     JSON answer into the same validated CsvRow[] pipeline as CSV/OCR import
 *     (buildRow -> parseTimetableCSV), so nothing bypasses validation;
 *   - recognizeWithGemini: the only network call, bring-your-own key, called
 *     solely when the user presses "Recognise with AI".
 */
import {
  buildRow, importableRows, type CsvRow, type SubjectForMatch,
} from './csvImport';

export { importableRows };

/** Default model; users can bring any Gemini model name via the dialog.
 *  Google retires models from time to time (gemini-2.0-flash went away in
 *  late 2026), so keep this in sync with the current GA flash model. */
export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';

/** Models tried in order when the requested one no longer exists (HTTP 404). */
export const GEMINI_MODEL_FALLBACKS = ['gemini-3.8-flash', 'gemini-3.5-flash'];

/** Key is stored ONLY in this browser's localStorage, never sent anywhere
 *  except the Gemini API call the user explicitly triggers. */
export const AI_KEY_STORAGE = 'attendwise.ai.geminiKey';

export const AI_PROMPT = `You are reading a photo of a college class timetable.
Extract every class slot and reply with STRICT JSON only, no prose, exactly:
{"slots":[{"day":"Monday","start":"09:00","end":"10:00","subject":"Data Structures","code":"CS201","room":"Room 101"}]}
Rules:
- day: full weekday name (Monday..Sunday). Use the column headers.
- start/end: 24h "HH:MM". Convert times like "9.00 AM" or "2:00 to 3.00 PM".
- subject: FULL name. Expand abbreviations using any legend on the page
  (e.g. "AP" -> "Android Programming"), e.g. "AP-LAB" -> "Android Programming - Practical".
- code: subject code from a legend if present (e.g. IMCA13601), else empty string.
- room: the room column value (e.g. "L-06", "LAB-5"), else empty string.
- One object per filled cell. Skip breaks, empty cells and page furniture
  (college name, faculty lists, signatures, W.E.F dates).
- If the timetable spans weeks, still return the weekly pattern once.`;

/**
 * Pull the slot array out of a model reply. Tolerates markdown fences and
 * surrounding prose; throws a friendly Error when the reply is unusable.
 */
export function parseAiSlots(raw: string): unknown[] {
  const src = String(raw ?? '').trim();
  if (src === '') throw new Error('The AI returned an empty answer.');
  // Strip ```json ... ``` fences if present.
  const fenced = src.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced ? fenced[1] : src).trim();
  // Find the outermost JSON array or {"slots": [...]} object.
  const start = body.search(/[\[{]/);
  if (start === -1) throw new Error('The AI reply contained no JSON. Try again or use a clearer photo.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(body.slice(start));
  } catch {
    throw new Error('The AI reply was not valid JSON. Try again.');
  }
  const arr = Array.isArray(parsed)
    ? parsed
    : (parsed as { slots?: unknown }).slots;
  if (!Array.isArray(arr)) throw new Error('The AI reply had no "slots" array.');
  return arr;
}

/**
 * Validate each AI slot through the SAME tested row pipeline the CSV dialog
 * uses. Invalid entries are collected as human-readable reasons instead of
 * being silently dropped.
 */
export function aiSlotsToRows(
  slots: unknown[],
  subjects: SubjectForMatch[],
): { rows: CsvRow[]; rejected: string[] } {
  const rows: CsvRow[] = [];
  const rejected: string[] = [];
  slots.forEach((raw, i) => {
    const label = `Slot ${i + 1}`;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      rejected.push(`${label}: not an object`);
      return;
    }
    const s = raw as Record<string, unknown>;
    const str = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
    const r = buildRow({
      day: str(s.day),
      start: str(s.start),
      end: str(s.end),
      subject: str(s.subject) || str(s.name),
      code: str(s.code) || str(s.subjectCode) || undefined,
      room: str(s.room) || str(s.venue) || undefined,
    }, subjects);
    if (r.error) {
      rejected.push(`${label}: ${r.error}`);
      return;
    }
    rows.push({ ...r, lineNo: i + 1 });
  });
  return { rows, rejected };
}

/** Strip the data-URL prefix so we can send raw base64 to the API. */
export function dataUrlToBase64(dataUrl: string): string {
  const i = dataUrl.indexOf(',');
  return i === -1 ? dataUrl : dataUrl.slice(i + 1);
}

/**
 * v0.5: recognize a timetable photo through ANY configured AI provider, not
 * just Gemini. Same contract as recognizeWithGemini (returns the model's raw
 * text; the caller validates via parseAiSlots/aiSlotsToRows).
 *
 * Capability check matters: local servers (Ollama, llama.cpp) only handle
 * images when the user's specific model does AND they declared it. We never
 * assume — an undeclared local model gets a friendly error pointing at the
 * offline OCR path instead of a garbled reply.
 */
export async function recognizeWithProvider(opts: {
  dataUrl: string;
  config: import('../ai/providers/types').AIProviderConfig;
  model?: string;
  signal?: AbortSignal;
}): Promise<string> {
  const { getProvider } = await import('../ai/providers');
  const { AiError, dataUrlParts } = await import('../ai/providers/types');
  const provider = getProvider(opts.config.provider);
  const caps = provider.capabilities(opts.config);
  if (!caps.vision) {
    throw new AiError(
      'config',
      opts.config.provider === 'gemini'
        ? 'This provider does not accept images.'
        : 'Your local model is not marked as image-capable. Use the offline OCR button instead, or tick "this local model accepts images" in Settings → AI if it really does (e.g. llava, qwen-vl).',
    );
  }
  if (opts.config.provider === 'gemini') {
    // Reuse the hardened Gemini path (model fallbacks, overload retries,
    // thinkingConfig handling) — it already is the provider adapter for Gemini.
    const { mimeType, base64 } = dataUrlParts(opts.dataUrl);
    return recognizeWithGemini({
      apiKey: opts.config.apiKey ?? '',
      imageBase64: base64,
      mimeType,
      model: opts.model,
      signal: opts.signal,
    });
  }
  return provider.generate(
    {
      blocks: [
        { type: 'text', text: AI_PROMPT },
        { type: 'image', dataUrl: opts.dataUrl },
      ],
      temperature: 0,
      signal: opts.signal,
    },
    { ...opts.config, model: opts.model?.trim() || opts.config.model },
  );
}

/**
 * The ONLY network call in this feature: send the photo to Google Gemini with
 * the user's own API key and return the model's text answer.
 */
export async function recognizeWithGemini(opts: {
  apiKey: string;
  imageBase64: string;
  mimeType: string;
  model?: string;
  signal?: AbortSignal;
}): Promise<string> {
  const requested = opts.model?.trim() || DEFAULT_GEMINI_MODEL;
  // Candidate models in order: what the user asked for, then known-good
  // fallbacks. Retired (404) or overloaded (503/429) models roll to the
  // next candidate; each candidate gets two attempts with a short pause
  // because Google's "high demand" spikes usually clear in seconds.
  const candidates = [requested, ...GEMINI_MODEL_FALLBACKS.filter((m) => m !== requested)];
  let lastError: Error = new Error('Gemini request failed.');
  for (let i = 0; i < candidates.length; i++) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await callGemini(opts, candidates[i]);
      } catch (e) {
        lastError = e as Error;
        if (e instanceof GeminiRetiredError) break; // -> next model, no point retrying
        if (e instanceof GeminiOverloadedError && attempt === 0) {
          await sleep(2500, opts.signal);
          continue;
        }
        throw e;
      }
    }
  }
  throw lastError;
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('aborted', 'AbortError')); }, { once: true });
  });

/** Internal marker for "this model name no longer exists" so the wrapper
 *  above can auto-retry with a fallback model. */
export class GeminiRetiredError extends Error {
  constructor(message: string) { super(message); this.name = 'GeminiRetiredError'; }
}

/** Internal marker for Google being overloaded (503) or rate-limited (429);
 *  the wrapper retries after a pause, then tries the next model. */
export class GeminiOverloadedError extends Error {
  constructor(message: string) { super(message); this.name = 'GeminiOverloadedError'; }
}

/** Hard cap so the request can never hang forever: on a slow connection or
 *  with a giant photo the model can take minutes. 3 minutes is generous. */
const REQUEST_TIMEOUT_MS = 3 * 60 * 1000;

async function callGemini(
  opts: { apiKey: string; imageBase64: string; mimeType: string; signal?: AbortSignal },
  model: string,
  withThinking = true,
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), REQUEST_TIMEOUT_MS);
  const onOuterAbort = () => timeout.abort();
  opts.signal?.addEventListener('abort', onOuterAbort);
  try {
    return await postGemini(url, opts, model, withThinking, timeout.signal);
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onOuterAbort);
  }
}

async function postGemini(
  url: string,
  opts: { apiKey: string; imageBase64: string; mimeType: string; signal?: AbortSignal },
  model: string,
  withThinking: boolean,
  signal: AbortSignal,
): Promise<string> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': opts.apiKey },
      body: JSON.stringify({
        contents: [{
          role: 'user',
          parts: [
            { text: AI_PROMPT },
            { inline_data: { mime_type: opts.mimeType, data: opts.imageBase64 } },
          ],
        }],
        generationConfig: withThinking && /^gemini-3/i.test(model)
          // Gemini 3.x thinks by default, which can take minutes on a photo.
          // Timetable extraction is simple enough for low effort and much faster.
          ? { responseMimeType: 'application/json', temperature: 0, thinkingConfig: { thinkingLevel: 'low' } }
          : { responseMimeType: 'application/json', temperature: 0 },
      }),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') {
      if (signal.aborted && !opts.signal?.aborted) {
        throw new Error('Gemini took too long to respond (over 3 minutes). Try a tighter, closer photo of the timetable.');
      }
      throw e;
    }
    throw new Error('Could not reach the Gemini API. Check your connection.');
  }
  if (!res.ok) {
    if (res.status === 400) {
      const body400 = await res.text().catch(() => '');
      // Older/third-party models may not accept thinkingConfig — retry once plain.
      if (withThinking && /thinking/i.test(body400)) {
        return postGemini(url, opts, model, false, signal);
      }
      throw new Error(`Gemini rejected the request (400). ${body400.slice(0, 160)}`);
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error('Gemini rejected the API key. Create one at aistudio.google.com (free) and paste it above.');
    }
    if (res.status === 429) {
      throw new GeminiOverloadedError('Gemini rate limit reached for this key. Wait a minute and try again.');
    }
    if (res.status === 503 || res.status === 502 || res.status === 500) {
      throw new GeminiOverloadedError(`Google's Gemini servers are busy right now (${res.status}) — this is usually temporary. AttWise will retry automatically, or tap Recognise again in a moment.`);
    }
    if (res.status === 404) {
      throw new GeminiRetiredError('That Gemini model no longer exists (Google retires models regularly). Open “Advanced: model” and try “gemini-3.8-flash”.');
    }
    const body = await res.text().catch(() => '');
    throw new Error(`Gemini API error ${res.status}. ${body.slice(0, 160)}`);
  }
  const json = await res.json() as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = (json.candidates?.[0]?.content?.parts ?? [])
    .map((p) => p.text ?? '').join('');
  if (!text.trim()) {
    throw new Error('Gemini returned an empty answer. Try a clearer, closer photo.');
  }
  return text;
}
