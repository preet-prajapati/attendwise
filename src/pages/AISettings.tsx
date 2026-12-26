/**
 * AI settings (spec §4): provider choice, server URL, model id, timeout,
 * vision declaration, key handling with an explicit privacy policy, cloud
 * consent, and a real connection test. Everything here is optional — the app
 * is fully functional without any AI provider configured.
 */
import { useState } from 'react';
import {
  loadAiConfig, saveAiConfig, clearAiConfig, setApiKey, getApiKey,
  cloudConsent, grantCloudConsent, revokeCloudConsent,
  type StoredAiConfig,
} from '../ai/settings';
import {
  PROVIDER_META, testProviderConnection,
} from '../ai/providers';
import type { ProviderId } from '../ai/providers/types';

export function AISettings({ onClose }: { onClose: () => void }) {
  const [cfg, setCfg] = useState<StoredAiConfig>(() => loadAiConfig());
  const [key, setKey] = useState(() => getApiKey());
  const [consent, setConsent] = useState(() => cloudConsent());
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const meta = PROVIDER_META.find((m) => m.id === cfg.provider)!;
  const isCloud = meta.isCloud;

  const patch = (p: Partial<StoredAiConfig>) => {
    setCfg((c) => ({ ...c, ...p }));
    setSaved(false);
  };

  const save = () => {
    saveAiConfig(cfg);
    setApiKey(key.trim(), cfg.rememberKey && !isCloud);
    if (isCloud && consent) grantCloudConsent();
    if (!isCloud) revokeCloudConsent();
    setSaved(true);
    setTestResult(null);
  };

  const clearAll = () => {
    clearAiConfig();
    setKey('');
    setConsent(false);
    setCfg(loadAiConfig());
    setTestResult(null);
    setSaved(false);
  };

  const test = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testProviderConnection({
        provider: cfg.provider,
        baseUrl: cfg.baseUrl.trim() || undefined,
        model: cfg.model.trim() || 'test',
        apiKey: key.trim() || undefined,
        timeoutMs: Math.min(cfg.timeoutMs, 30_000),
        vision: cfg.vision,
      });
      setTestResult(res.ok
        ? `✓ Connected. ${res.detail}${res.models?.length ? `\nModels seen: ${res.models.slice(0, 6).join(', ')}` : ''}`
        : `✗ ${res.detail}`);
    } catch (e) {
      setTestResult(`✗ ${(e as Error).message}`);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="page-wrap" style={{ maxWidth: 620 }}>
      <div className="flex-between" style={{ marginBottom: 8 }}>
        <h1 style={{ margin: 0 }}>AI settings</h1>
        <button className="btn small" onClick={onClose}>Close</button>
      </div>
      <p className="hint">
        Optional. AttendWise works fully offline without AI. When you do enable a
        provider, your attendance data is sent <strong>only</strong> to the
        provider you choose here — never to a different one, never stored by the
        app, and never used for training by AttendWise.
      </p>

      <div className="card">
        <label className="field">
          <span>Provider</span>
          <select
            value={cfg.provider}
            onChange={(e) => {
              const id = e.target.value as ProviderId;
              const m = PROVIDER_META.find((x) => x.id === id)!;
              patch({ provider: id, baseUrl: isCloud ? cfg.baseUrl : (cfg.baseUrl || m.defaultBaseUrl) });
            }}
          >
            {PROVIDER_META.map((m) => (
              <option key={m.id} value={m.id}>{m.label}</option>
            ))}
          </select>
        </label>

        {!isCloud && (
          <label className="field">
            <span>Server URL</span>
            <input
              type="text" value={cfg.baseUrl}
              placeholder={meta.defaultBaseUrl}
              onChange={(e) => patch({ baseUrl: e.target.value })}
            />
            <span className="small muted">
              Ollama: <code>ollama serve</code> on :11434 · llama.cpp server: <code>./llama-server -m model.gguf</code> on :8080
            </span>
          </label>
        )}

        <label className="field">
          <span>Model</span>
          <input
            type="text" value={cfg.model} placeholder={meta.modelHint}
            onChange={(e) => patch({ model: e.target.value })}
          />
          <span className="small muted">{meta.modelHint}</span>
        </label>

        {(isCloud || meta.id === 'compatible' || meta.id === 'ollama') && key !== '' && (
          <label className="field">
            <span>{isCloud ? 'API key' : 'Server key (if your server needs one)'}</span>
            <input
              type="password" autoComplete="off" value={key}
              placeholder={meta.keyHint}
              onChange={(e) => setKey(e.target.value)}
            />
            {!isCloud && (
              <label className="small" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  type="checkbox" checked={cfg.rememberKey}
                  onChange={(e) => patch({ rememberKey: e.target.checked })}
                />
                Remember on this device (local server keys only)
              </label>
            )}
            {isCloud && (
              <span className="small muted">
                Cloud keys are kept in this tab's memory only and are forgotten
                when you close it. Nothing is written to disk.
              </span>
            )}
          </label>
        )}

        <label className="field" style={{ maxWidth: 220 }}>
          <span>Request timeout (seconds)</span>
          <input
            type="number" min={5} max={300} value={Math.round(cfg.timeoutMs / 1000)}
            onChange={(e) => patch({ timeoutMs: Math.min(Math.max(5, +e.target.value || 60), 300) * 1000 })}
          />
        </label>

        {!isCloud && (
          <label className="small" style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 8 }}>
            <input
              type="checkbox" checked={cfg.vision}
              onChange={(e) => patch({ vision: e.target.checked })}
            />
            This local model accepts images (e.g. llava, qwen-vl, gemma-3).
            <span className="muted">Unchecked = timetable import offers OCR instead.</span>
          </label>
        )}

        {isCloud && (
          <label className="small" style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 8 }}>
            <input
              type="checkbox" checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            I consent to sending my attendance summary {isCloud ? 'to this cloud provider' : ''}.
          </label>
        )}

        <div className="btn-row">
          <button className="btn" disabled={testing || !cfg.model.trim()}
            onClick={() => void test()}>
            {testing ? 'Testing…' : 'Test connection'}
          </button>
          <button className="btn primary" disabled={isCloud && consent === false && key.trim() !== '' ? !consent : false}
            onClick={save}>
            {saved ? '✓ Saved' : 'Save'}
          </button>
          <button className="btn small" onClick={clearAll}>Clear AI config</button>
        </div>

        {isCloud && !consent && key.trim() !== '' && (
          <p className="small warning" style={{ marginBottom: 0 }}>
            Tick the consent box above to allow cloud requests with this key.
          </p>
        )}

        {testResult && (
          <pre className="small" style={{
            whiteSpace: 'pre-wrap', margin: '8px 0 0', padding: 8,
            background: 'rgba(127,127,127,0.08)', borderRadius: 8,
          }}>
            {testResult}
          </pre>
        )}
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Privacy model</h3>
        <ul className="small muted" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
          <li><strong>Local providers first:</strong> Ollama / llama.cpp / LM Studio keep
            everything on your machine. Your Qwen GGUF model works here — just type
            the exact model name your server exposes.</li>
          <li><strong>Cloud keys:</strong> session memory only, never bundled in the app,
            never persisted, never sent to another provider.</li>
          <li><strong>Assistant data:</strong> only a small fact packet (percentages,
            subject names, upcoming sessions) is sent — never your full database.</li>
          <li><strong>Images:</strong> timetable photos are sent only to the provider you
            chose, only when you tap recognise, and are not stored.</li>
          <li><strong>Validation:</strong> every AI answer is checked; responses with
            invented numbers are rejected and replaced by the built-in rule engine.</li>
        </ul>
      </div>
    </div>
  );
}
