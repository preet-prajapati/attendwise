/**
 * Multi-provider AI abstraction (v0.5). Pure logic — no React. Providers are
 * stateless; configuration is passed per call so the assistant can honour
 * explicit provider choice and consent. Model identifiers for local servers
 * are never guessed: the user types what their server exposes.
 */
export type ProviderId = 'gemini' | 'openai' | 'anthropic' | 'ollama' | 'compatible';

export interface AIProviderConfig {
  provider: ProviderId;
  /** Base URL for self-hosted servers (Ollama, llama.cpp, OpenAI-compatible). Cloud providers ignore this. */
  baseUrl?: string;
  /** Model ID exactly as the server exposes it. */
  model: string;
  /** Optional API key. Storage policy lives in ai/settings.ts (session-only by default). */
  apiKey?: string;
  /** Per-request timeout in ms (clamped to [1s, 5min]). */
  timeoutMs?: number;
  /** User-declared: "this local model accepts images". Conservative default: no. */
  vision?: boolean;
}

export interface ProviderCapabilities {
  text: boolean;
  /** Accepts image content. For local servers the user must declare it. */
  vision: boolean;
  /** Can request structured JSON output (best-effort; responses are always validated afterwards). */
  structured: boolean;
  streaming: boolean;
}

export const DEFAULT_TIMEOUT_MS = 60_000;
export const MAX_TIMEOUT_MS = 300_000;

export type AiErrorKind =
  | 'config' | 'auth' | 'rate_limit' | 'overloaded' | 'not_found'
  | 'timeout' | 'network' | 'server' | 'bad_response' | 'cancelled';

const RETRYABLE: ReadonlySet<AiErrorKind> = new Set([
  'rate_limit', 'overloaded', 'timeout', 'network', 'server',
]);

export class AiError extends Error {
  readonly kind: AiErrorKind;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
  readonly provider?: ProviderId;

  constructor(
    kind: AiErrorKind,
    message: string,
    opts: { retryable?: boolean; retryAfterMs?: number; provider?: ProviderId } = {},
  ) {
    super(message);
    this.name = 'AiError';
    this.kind = kind;
    this.provider = opts.provider;
    this.retryable = opts.retryable ?? RETRYABLE.has(kind);
    this.retryAfterMs = opts.retryAfterMs;
  }
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** Multimodal content blocks for a single user turn (text + images as data: URLs). */
export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; dataUrl: string };

export interface GenerateOptions {
  /** Plain text conversation. Ignored when `blocks` is given. */
  messages?: ChatMessage[];
  /** Multimodal single-turn alternative (used by timetable import). */
  blocks?: ContentBlock[];
  temperature?: number;
  maxTokens?: number;
  /** Ask for JSON output (best-effort per provider; always validated afterwards). */
  json?: boolean;
  signal?: AbortSignal;
  onToken?: (chunk: string) => void;
}

export interface ConnectionTestResult {
  ok: boolean;
  detail: string;
  /** Model IDs the server reports, when the endpoint exposes a list. */
  models?: string[];
}

export interface AIProvider {
  readonly id: ProviderId;
  readonly label: string;
  readonly isCloud: boolean;
  capabilities(config: AIProviderConfig): ProviderCapabilities;
  generate(options: GenerateOptions, config: AIProviderConfig): Promise<string>;
  testConnection(config: AIProviderConfig): Promise<ConnectionTestResult>;
}

export function timeoutOf(config: AIProviderConfig): number {
  const t = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return Math.min(Math.max(1000, t), MAX_TIMEOUT_MS);
}

/** Split a data: URL into mime + bare base64 (Gemini/Anthropic wire formats). */
export function dataUrlParts(dataUrl: string): { mimeType: string; base64: string } {
  const m = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl);
  if (!m) throw new AiError('bad_response', 'Image data is not a valid base64 data URL.');
  return { mimeType: m[1], base64: m[2] };
}
