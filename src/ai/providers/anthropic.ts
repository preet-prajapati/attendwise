/** Anthropic Messages API (cloud). */
import {
  AiError, dataUrlParts, timeoutOf,
  type AIProvider, type AIProviderConfig, type ConnectionTestResult,
  type GenerateOptions, type ProviderCapabilities,
} from './types';
import { requestJson } from './fetcher';

export const anthropicProvider: AIProvider = {
  id: 'anthropic',
  label: 'Anthropic Claude (cloud)',
  isCloud: true,
  capabilities: (): ProviderCapabilities => ({
    text: true, vision: true, structured: false, streaming: false,
  }),

  async generate(options, config) {
    if (!config.apiKey) throw new AiError('config', 'No Anthropic API key configured.');
    const baseUrl = (config.baseUrl || 'https://api.anthropic.com').replace(/\/+$/, '');
    const msgs = options.messages ?? [];
    const system = msgs.filter((m) => m.role === 'system').map((m) => m.content).join('\n').trim();
    const userMsgs = msgs.filter((m) => m.role !== 'system');

    let content: unknown;
    if (options.blocks) {
      content = options.blocks.map((b) => {
        if (b.type === 'text') return { type: 'text', text: b.text };
        const p = dataUrlParts(b.dataUrl);
        return { type: 'image', source: { type: 'base64', media_type: p.mimeType, data: p.base64 } };
      });
    } else if (userMsgs.length === 1) {
      content = userMsgs[0].content;
    } else {
      content = userMsgs.map((m) => ({ role: m.role, content: m.content }));
    }

    const systemPrompt = [system, options.json ? 'Respond with only valid JSON.' : '']
      .filter(Boolean).join('\n');

    const res = await requestJson<{ content?: Array<{ type?: string; text?: string }> }>({
      url: `${baseUrl}/v1/messages`,
      headers: { 'x-api-key': config.apiKey, 'anthropic-version': '2023-06-01' },
      body: {
        model: config.model.trim(),
        max_tokens: options.maxTokens ?? 1024,
        ...(systemPrompt ? { system: systemPrompt } : {}),
        messages: [{ role: 'user', content }],
        temperature: options.temperature ?? 0.2,
      },
      timeoutMs: timeoutOf(config),
      signal: options.signal,
      provider: 'anthropic',
    });
    const text = (res?.content ?? []).map((c) => c.text ?? '').join('').trim();
    if (!text) throw new AiError('bad_response', 'Anthropic returned an empty response.', { provider: 'anthropic' });
    return text;
  },

  async testConnection(config) {
    if (!config.apiKey) return { ok: false, detail: 'No API key set.' };
    const baseUrl = (config.baseUrl || 'https://api.anthropic.com').replace(/\/+$/, '');
    try {
      const res = await requestJson<{ data?: Array<{ id?: string }> }>({
        url: `${baseUrl}/v1/models`,
        method: 'GET',
        headers: { 'x-api-key': config.apiKey, 'anthropic-version': '2023-06-01' },
        timeoutMs: Math.min(timeoutOf(config), 15_000),
        maxAttempts: 1,
        provider: 'anthropic',
      });
      const models = (res.data ?? []).map((m) => String(m.id ?? '')).filter(Boolean);
      return { ok: true, detail: `Connected — ${models.length} models available.`, models: models.slice(0, 80) };
    } catch (e) {
      if (e instanceof AiError && (e.kind === 'not_found' || e.kind === 'bad_response')) {
        return { ok: true, detail: 'Endpoint reachable (model list not exposed by this API).' };
      }
      return { ok: false, detail: e instanceof Error ? e.message : String(e) };
    }
  },
};
