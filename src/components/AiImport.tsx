/**
 * Opt-in AI timetable import (v0.3). For dense official grids the on-device
 * OCR parser struggles (time-column layouts, abbreviation legends), so this
 * dialog sends the photo to Google Gemini USING THE USER'S OWN API KEY and
 * turns the JSON answer into the same validated rows as CSV/OCR import
 * (core/aiImport -> useRowImport).
 *
 * Privacy: clearly opt-in, key stored only in this browser's localStorage,
 * image sent only for this request, never stored by the app. The offline
 * OCR path remains the default; this button is additive.
 */
import { useMemo, useRef, useState } from 'react';
import { useApp } from '../state';
import {
  AI_KEY_STORAGE, DEFAULT_GEMINI_MODEL, aiSlotsToRows, dataUrlToBase64,
  importableRows, parseAiSlots, recognizeWithGemini,
} from '../core/aiImport';
import type { CsvRow } from '../core/csvImport';
import { todayISO, weekdayName } from '../core/calendar';
import { fmtMin } from '../core/types';
import { Modal } from './ui';
import { useRowImport } from './useRowImport';

/** Re-encode an image at max 1600px on the long edge (JPEG q0.85) so the
 *  upload stays small and the model responds quickly; falls back to the
 *  original data URL if canvas decoding fails. */
async function downscaleImage(srcUrl: string): Promise<{ url: string; mimeType: string }> {
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode failed'));
      el.src = srcUrl;
    });
    const MAX = 1600;
    const scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { url: canvas.toDataURL('image/jpeg', 0.85), mimeType: 'image/jpeg' };
  } catch {
    const res = await fetch(srcUrl);
    const blob = await res.blob();
    return await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve({ url: String(fr.result), mimeType: blob.type || 'image/jpeg' });
      fr.onerror = () => reject(new Error('Could not read the photo.'));
      fr.readAsDataURL(blob);
    });
  }
}

export function AiImportDialog({ onClose }: { onClose: () => void }) {
  const { data } = useApp();
  const { run: runImport } = useRowImport();
  const [apiKey, setApiKey] = useState(
    () => localStorage.getItem(AI_KEY_STORAGE) ?? '',
  );
  const [rememberKey, setRememberKey] = useState(
    () => localStorage.getItem(AI_KEY_STORAGE) !== null,
  );
  const [model, setModel] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState('image/jpeg');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [rows, setRows] = useState<CsvRow[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const [effectiveFrom, setEffectiveFrom] = useState(todayISO());
  const [unresolvedMode, setUnresolvedMode] = useState<'create' | 'skip'>('create');
  const fileRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [elapsed, setElapsed] = useState(0);

  const good = useMemo(() => importableRows(rows), [rows]);
  const unresolved = good.filter((r) => !r.matchedSubjectId);

  const onPickFile = async (file: File) => {
    setErr(null);
    setRows([]);
    setRejected([]);
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    const url = URL.createObjectURL(file);
    setImageUrl(url);
    setMimeType(file.type || 'image/jpeg');
  };

  const recognise = async () => {
    setErr(null);
    if (!imageUrl) { setErr('Pick a photo first.'); return; }
    const key = apiKey.trim();
    if (!key) { setErr('Paste a Gemini API key (free at aistudio.google.com).'); return; }
    if (rememberKey) localStorage.setItem(AI_KEY_STORAGE, key);
    else localStorage.removeItem(AI_KEY_STORAGE);

    setBusy(true);
    setElapsed(0);
    const abort = new AbortController();
    abortRef.current = abort;
    const ticker = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    try {
      // Read the chosen photo into a base64 data URL, downscaled so the
      // upload stays small and the model responds quickly (a 12 MP phone
      // photo is ~8 MB and needlessly slow; 1600px is plenty to read cells).
      const dataUrl = await downscaleImage(imageUrl);
      const reply = await recognizeWithGemini({
        apiKey: key,
        imageBase64: dataUrlToBase64(dataUrl.url),
        mimeType: dataUrl.mimeType,
        model: model.trim() || undefined,
        signal: abort.signal,
      });
      const slots = parseAiSlots(reply);
      const result = aiSlotsToRows(slots, data?.subjects ?? []);
      setRows(result.rows);
      setRejected(result.rejected);
      if (result.rows.length === 0 && result.rejected.length === 0) {
        setErr('The AI found no class slots in this photo. Try a clearer, closer shot.');
      }
    } catch (e) {
      setErr((e as Error).name === 'AbortError'
        ? 'Cancelled.'
        : (e as Error).message);
    } finally {
      window.clearInterval(ticker);
      abortRef.current = null;
      setBusy(false);
    }
  };

  const doImport = async () => {
    setErr(null);
    setBusy(true);
    try {
      const added = await runImport({ rows: good, unresolvedMode, effectiveFrom });
      if (added > 0) onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const statusOf = (r: CsvRow) => {
    if (r.matchedSubjectId) {
      const s = data?.subjects.find((x) => x.id === r.matchedSubjectId);
      return <span className="small">→ {s?.name ?? 'existing'}</span>;
    }
    return unresolvedMode === 'create'
      ? <span className="small" style={{ color: 'var(--accent, #2563eb)' }}>+ create subject</span>
      : <span className="small muted">– skipped (unknown subject)</span>;
  };

  return (
    <Modal title="Import timetable with AI" onClose={onClose}>
      <p className="hint">
        Optional helper for dense printed timetables the on-device photo import
        can&apos;t read. <strong>You choose:</strong> the photo is sent to Google
        Gemini with <em>your own</em> API key and is not stored by the app or by
        AttendWise. Prefer staying offline? Use “Import photo” instead — it runs
        entirely on this device.
      </p>

      <label className="field">
        <span>Gemini API key (free at aistudio.google.com)</span>
        <input
          type="password"
          autoComplete="off"
          placeholder="AIza…"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
        />
        <label className="small" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input type="checkbox" checked={rememberKey}
            onChange={(e) => setRememberKey(e.target.checked)} />
          Remember key in this browser only
        </label>
      </label>

      <details>
        <summary className="small muted">Advanced: model</summary>
        <label className="field">
          <span>Model (default {DEFAULT_GEMINI_MODEL})</span>
          <input type="text" value={model} placeholder={DEFAULT_GEMINI_MODEL}
            onChange={(e) => setModel(e.target.value)} />
        </label>
      </details>

      <div className="btn-row">
        <button className="btn small" disabled={busy}
          onClick={() => fileRef.current?.click()}>📷 Take photo</button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onPickFile(f);
            e.target.value = '';
          }} />
        <button className="btn small" disabled={busy}
          onClick={() => galleryRef.current?.click()}>🖼️ From gallery</button>
        <input ref={galleryRef} type="file" accept="image/*" hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onPickFile(f);
            e.target.value = '';
          }} />
        <button className="btn primary small" disabled={busy || !imageUrl}
          onClick={() => void recognise()}>
          {busy
            ? `Recognising… ${elapsed}s`
            : '✨ Recognise with AI'}
        </button>
      </div>

      {imageUrl && (
        <img src={imageUrl} alt="Timetable photo preview"
          style={{ maxWidth: '100%', maxHeight: 200, borderRadius: 8, display: 'block' }} />
      )}

      {rejected.length > 0 && (
        <p className="small" style={{ color: 'var(--warn, #b45309)' }}>
          {rejected.length} slot{rejected.length === 1 ? '' : 's'} rejected by validation:
          {' '}{rejected.slice(0, 3).join('; ')}{rejected.length > 3 ? '…' : ''}
        </p>
      )}

      {rows.length > 0 && (
        <>
          <label className="field" style={{ maxWidth: 260 }}>
            <span>Effective from (applies to all imported rows)</span>
            <input type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} />
          </label>

          <label className="field">
            <span>Unknown subjects</span>
            <select value={unresolvedMode}
              onChange={(e) => setUnresolvedMode(e.target.value as 'create' | 'skip')}>
              <option value="create">Create them as new subjects</option>
              <option value="skip">Skip those rows</option>
            </select>
          </label>

          <div className="card" style={{ maxHeight: 240, overflowY: 'auto', padding: 8 }}>
            <p className="small muted" style={{ margin: '0 0 6px' }}>
              Preview: {good.length} row{good.length === 1 ? '' : 's'} ready
              {unresolved.length > 0 && ` · ${unresolved.length} new subject${unresolved.length === 1 ? '' : 's'}`}
            </p>
            <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.lineNo}>
                    <td style={{ padding: '2px 6px', whiteSpace: 'nowrap' }}>
                      {r.dayOfWeek ? `${weekdayName(r.dayOfWeek).slice(0, 3)} ${fmtMin(r.startMin!)}–${fmtMin(r.endMin!)}` : `row ${r.lineNo}`}
                    </td>
                    <td style={{ padding: '2px 6px' }}>{r.subjectName ?? r.subjectCode ?? '—'}</td>
                    <td style={{ padding: '2px 6px' }} className="small muted">{r.room ?? ''}</td>
                    <td style={{ padding: '2px 6px' }}>{statusOf(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="btn-row">
            <button className="btn primary"
              disabled={busy || (unresolvedMode === 'create' ? good.length : good.filter((r) => r.matchedSubjectId).length) === 0}
              onClick={() => void doImport()}>
              {busy ? 'Importing…'
                : `Import ${unresolvedMode === 'create' ? good.length : good.filter((r) => r.matchedSubjectId).length} slot(s)`}
            </button>
            <button className="btn" disabled={busy} onClick={() => { setRows([]); setRejected([]); }}>
              Start over
            </button>
          </div>
        </>
      )}

      {err && <p className="error-text" role="alert">{err}</p>}
      {busy && (
        <div className="btn-row">
          <button className="btn" onClick={() => abortRef.current?.abort()}>
            Cancel
          </button>
          {elapsed > 10 && (
            <p className="small muted" style={{ margin: 0 }}>
              Big photos can take a while — the model reads every cell. You can cancel and try a
              tighter crop if this keeps happening.
            </p>
          )}
        </div>
      )}
      {!rows.length && !busy && (
        <div className="btn-row">
          <button className="btn" onClick={onClose}>Cancel</button>
        </div>
      )}
    </Modal>
  );
}
