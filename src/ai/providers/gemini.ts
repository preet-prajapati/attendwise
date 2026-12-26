/** Google Gemini (cloud). Key sent via x-goog-api-key header — never in URLs or logs. */
import {
  AiError, dataUrlParts, timeoutOf,
  type AIProvider, type AIProviderConfig, type ConnectionTestResult,
  type GenerateOptions, type ProviderCapabilities,
} from './types';
import { requestJson } from './fetcher';

const API = 'https://generativelanguage.googleapis.com/v1beta';

interface GPart { text?: string; inlineData?: { mimeType: string; data: string } }

function contentsOf(options: GenerateOptions): { contents: unknown[]; system?: string } {
  const system = (options.messages ?? [])
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n')
    .trim();
  if (options.blocks) {
    const parts: GPart[] = options.blocks.map((b) => {
      if (b.type === 'text') return { text: b.text };
      const p = dataUrlParts(b.dataUrl);
      return { inlineData: { mimeType: p.mimeType, data: p.base64 } };
    });
    return { contents: [{ role: 'user', parts }] };
  }
  const contents = (options.messages ?? [])
    .filter((m) => m.role !== 'system')
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));
  return { contents, system: system || undefined };
}

export const geminiProvider: AIProvider = {
  id: 'gemini',
  label: 'Google Gemini (cloud)',
  isCloud: true,
  capabilities: (): ProviderCapabilities => ({
    text: true, vision: true, structured: true, streaming: false,
  }),

  async generate(options, config) {
    if (!config.apiKey) throw new AiError('config', 'No Gemini API key configured.');
    const { contents, system } = contentsOf(options);
    const res = await requestJson<{ candidates?: Array<{ content?: { parts?: GPart[] } }> }>({
      url: `${API}/models/${encodeURIComponent(config.model)}:generateContent`,
      headers: { 'x-goog-api-key': config.apiKey },
      body: {
        contents,
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        generationConfig: {
          temperature: options.temperature ?? 0.2,
          ...(options.maxTokens ? { maxOutputTokens: options.maxTokens } : {}),
          ...(options.json ? { responseMimeType: 'application/json' } : {}),
        },
      },
      timeoutMs: timeoutOf(config),
      signal: options.signal,
      provider: 'gemini',
    });
    const text = (res?.candidates?.[0]?.content?.parts ?? [])
      .map((p) => p.text ?? '')
      .join('')
      .trim();
    if (!text) throw new AiError('bad_response', 'Gemini returned an empty response.', { provider: 'gemini' });
    return text;
  },

  async testConnection(config) {
    if (!config.apiKey) return { ok: false, detail: 'No API key set.' };
    try {
      const res = await requestJson<{ models?: Array<{ name?: string }> }>({
        url: `${API}/models`,
        method: 'GET',
        headers: { 'x-goog-api-key': config.apiKey },
        timeoutMs: Math.min(timeoutOf(config), 15_000),
        maxAttempts: 1,
        provider: 'gemini',
      });
      const models = (res.models ?? [])
        .map((m) => String(m.name ?? '').replace(/^models\//, ''))
        .filter(Boolean);
      return { ok: true, detail: `Connected — ${models.length} models available.`, models: models.slice(0, 80) };
    } catch (e) {
      return { ok: false, detail: e instanceof Error ? e.message : String(e) };
    }
  },
};
