/**
 * AI configuration persistence with an explicit privacy policy:
 * - Non-sensitive settings (provider, URL, model, timeout) → localStorage.
 * - API keys → sessionStorage by default (forgotten when the tab closes).
 *   They only move to localStorage when the user explicitly opts in.
 * - Cloud providers require explicit data-sharing consent before ANY request;
 *   local providers need no consent because data stays on this device.
 */
import type { AIProviderConfig, ProviderId } from './providers/types';

const CFG_KEY = 'attendwise.ai.config.v1';
const KEY_SESSION = 'attendwise.ai.key.v1';
const KEY_LOCAL = 'attendwise.ai.keyRemembered.v1';
const CONSENT_KEY = 'attendwise.ai.cloudConsent.v1';

export interface StoredAiConfig {
  provider: ProviderId;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  /** User-declared: "this local model accepts images". */
  vision: boolean;
  rememberKey: boolean;
}

export const DEFAULT_AI_CONFIG: StoredAiConfig = {
  provider: 'ollama',
  baseUrl: 'http://localhost:11434',
  model: '',
  timeoutMs: 60_000,
  vision: false,
  rememberKey: false,
};

function readJson<T>(store: Storage, key: string, fallback: T): T {
  try {
    const raw = store.getItem(key);
    return raw ? { ...fallback, ...(JSON.parse(raw) as T) } : fallback;
  } catch {
    return fallback;
  }
}

export function loadAiConfig(): StoredAiConfig {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_AI_CONFIG };
  return readJson(localStorage, CFG_KEY, DEFAULT_AI_CONFIG);
}

export function saveAiConfig(patch: Partial<StoredAiConfig>): StoredAiConfig {
  const next = { ...loadAiConfig(), ...patch };
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(CFG_KEY, JSON.stringify(next));
  }
  return next;
}

export function clearAiConfig(): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(CFG_KEY);
  localStorage.removeItem(KEY_LOCAL);
  localStorage.removeItem(CONSENT_KEY);
  sessionStorage.removeItem(KEY_SESSION);
}

export function getApiKey(): string {
  if (typeof sessionStorage === 'undefined') return '';
  return sessionStorage.getItem(KEY_SESSION) || localStorage.getItem(KEY_LOCAL) || '';
}

export function setApiKey(key: string, remember: boolean): void {
  if (typeof sessionStorage === 'undefined') return;
  sessionStorage.removeItem(KEY_SESSION);
  localStorage.removeItem(KEY_LOCAL);
  if (key) {
    if (remember) localStorage.setItem(KEY_LOCAL, key);
    else sessionStorage.setItem(KEY_SESSION, key);
  }
}

export function hasStoredKey(): boolean {
  return Boolean(getApiKey());
}

export function cloudConsent(): boolean {
  if (typeof localStorage === 'undefined') return false;
  return localStorage.getItem(CONSENT_KEY) === 'granted';
}

export function grantCloudConsent(): void {
  if (typeof localStorage !== 'undefined') localStorage.setItem(CONSENT_KEY, 'granted');
}

export function revokeCloudConsent(): void {
  if (typeof localStorage !== 'undefined') localStorage.removeItem(CONSENT_KEY);
}

/** Build a live provider config, or null when nothing is usable yet. */
export function toProviderConfig(): AIProviderConfig | null {
  const cfg = loadAiConfig();
  if (!cfg.model.trim()) return null;
  return {
    provider: cfg.provider,
    baseUrl: cfg.baseUrl.trim() || undefined,
    model: cfg.model.trim(),
    apiKey: getApiKey() || undefined,
    timeoutMs: cfg.timeoutMs,
    vision: cfg.vision,
  };
}
