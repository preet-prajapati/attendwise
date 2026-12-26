/** Provider registry: one entry point for the UI and the assistant. */
import {
  AiError, DEFAULT_TIMEOUT_MS, MAX_TIMEOUT_MS, dataUrlParts, timeoutOf,
  type AIProvider, type AIProviderConfig, type ChatMessage,
  type ConnectionTestResult, type ContentBlock, type GenerateOptions,
  type ProviderCapabilities, type ProviderId,
} from './types';
import { geminiProvider } from './gemini';
import { anthropicProvider } from './anthropic';
import { ollamaProvider } from './ollama';
import { makeOpenAiProvider } from './openai';

export const openaiProvider = makeOpenAiProvider('openai');
export const compatibleProvider = makeOpenAiProvider('compatible');

export const PROVIDERS: AIProvider[] = [
  geminiProvider, openaiProvider, anthropicProvider, ollamaProvider, compatibleProvider,
];

export function getProvider(id: ProviderId): AIProvider {
  const p = PROVIDERS.find((x) => x.id === id);
  if (!p) throw new AiError('config', `Unknown AI provider "${id}".`);
  return p;
}

export interface ProviderMeta {
  id: ProviderId;
  label: string;
  isCloud: boolean;
  defaultBaseUrl: string;
  keyHint: string;
  modelHint: string;
}

export const PROVIDER_META: ProviderMeta[] = [
  {
    id: 'gemini', label: 'Google Gemini', isCloud: true, defaultBaseUrl: '',
    keyHint: 'Free key at aistudio.google.com', modelHint: 'e.g. gemini-2.5-flash',
  },
  {
    id: 'openai', label: 'OpenAI', isCloud: true, defaultBaseUrl: 'https://api.openai.com',
    keyHint: 'Platform key (sk-…)', modelHint: 'e.g. gpt-4o-mini',
  },
  {
    id: 'anthropic', label: 'Anthropic Claude', isCloud: true, defaultBaseUrl: 'https://api.anthropic.com',
    keyHint: 'Platform key (sk-ant-…)', modelHint: 'e.g. claude-sonnet-4-5',
  },
  {
    id: 'ollama', label: 'Ollama (local)', isCloud: false, defaultBaseUrl: 'http://localhost:11434',
    keyHint: 'Not needed', modelHint: 'Exact name from `ollama list`',
  },
  {
    id: 'compatible', label: 'OpenAI-compatible local (llama.cpp / LM Studio)', isCloud: false,
    defaultBaseUrl: 'http://localhost:8080', keyHint: 'Usually not needed',
    modelHint: 'Model name your server exposes',
  },
];

export async function testProviderConnection(
  config: AIProviderConfig,
): Promise<ConnectionTestResult> {
  try {
    return await getProvider(config.provider).testConnection(config);
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}

export {
  AiError,
  DEFAULT_TIMEOUT_MS,
  MAX_TIMEOUT_MS,
  dataUrlParts,
  timeoutOf,
  type AIProvider,
  type AIProviderConfig,
  type ChatMessage,
  type ConnectionTestResult,
  type ContentBlock,
  type GenerateOptions,
  type ProviderCapabilities,
  type ProviderId,
};
export type { AiErrorKind } from './types';
