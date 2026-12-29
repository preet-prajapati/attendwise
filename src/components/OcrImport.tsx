/**
 * Photo timetable import dialog (v0.3). The image never leaves the device:
 * tesseract.js runs entirely in a web worker (WASM OCR) and the resulting
 * text goes through the SAME pure, tested parser and row-import pipeline as
 * the CSV dialog (core/imageImport -> useRowImport).
 */
import { useMemo, useRef, useState } from 'react';
import { useApp } from '../state';
import { importableRows, parseOcrText } from '../core/imageImport';
import type { CsvRow } from '../core/csvImport';
import { todayISO, weekdayName } from '../core/calendar';
import { fmtMin } from '../core/types';
import { Modal } from './ui';
import { useRowImport } from './useRowImport';

export function OcrImportDialog({ onClose }: { onClose: () => void }) {
  const { data } = useApp();
  const { run: runImport } = useRowImport();
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null); // null = idle
  const [text, setText] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(todayISO());
  const [unresolvedMode, setUnresolvedMode] = useState<'create' | 'skip'>('create');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const rows = useMemo(
    () => (text.trim() ? parseOcrText(text, data?.subjects ?? []) : []),
    [text, data?.subjects],
  );
  const good = importableRows(rows);
  const errors = rows.filter((r) => r.error);
  const unresolved = good.filter((r) => !r.matchedSubjectId);

  const onPickFile = async (file: File) => {
    setErr(null);
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    const isPdf = /\.pdf$/i.test(file.name);
    setImageUrl(isPdf ? null : URL.createObjectURL(file));
    setText('');
    setBusy(true);
    setProgress(0);
    try {
      if(isPdf) {
        setText(await (await import('../core/documents')).readPdf(file));
        return;
      }
      // Lazy-load so the OCR engine only ships to users who press the button.
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('eng', 1, {
        logger: (m: { progress: number; status: string }) => {
          if (m.status === 'recognizing text') setProgress(m.progress);
        },
      });
      try {
        const { data: result } = await worker.recognize(file);
        setText(result.text ?? '');
      } finally {
        await worker.terminate();
      }
    } catch (e) {
      setErr(
        /fetch|network|http/i.test((e as Error).message)
          ? 'Could not load the OCR engine. The first run needs an internet '
            + 'connection once (it is then cached offline); everything else '
            + 'stays on your device.'
          : `OCR failed: ${(e as Error).message}`,
      );
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const doImport = async () => {
    setErr(null);
    const importable = unresolvedMode === 'create'
      ? good
      : good.filter((r) => r.matchedSubjectId);
    if (importable.length === 0) { setErr('Nothing to import.'); return; }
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
    if (r.error) return <span className="error-text">✗ {r.error}</span>;
    if (r.matchedSubjectId) {
      const s = data?.subjects.find((x) => x.id === r.matchedSubjectId);
      return <span className="small">→ {s?.name ?? 'existing'}</span>;
    }
    return unresolvedMode === 'create'
      ? <span className="small" style={{ color: 'var(--accent, #2563eb)' }}>+ create subject</span>
      : <span className="small muted">– skipped (unknown subject)</span>;
  };

  return (
    <Modal title="Photo or text PDF" onClose={onClose}>
      <p className="hint">Take or choose a clear photo of the printed timetable.
        Recognition happens <strong>on this device</strong> — the image is never
        uploaded. Check the preview and fix any garbled rows before importing.</p>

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
          onClick={() => galleryRef.current?.click()}>Gallery or PDF</button>
        <input ref={galleryRef} type="file" accept="image/*,.pdf" hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onPickFile(f);
            e.target.value = '';
          }} />
      </div>

      {imageUrl && (
        <img src={imageUrl} alt="Timetable photo preview"
          style={{ maxWidth: '100%', maxHeight: 200, borderRadius: 8, display: 'block' }} />
      )}

      {progress !== null && (
        <div className="field">
          <div style={{ height: 6, background: 'rgba(0,0,0,.12)', borderRadius: 3 }}>
            <div style={{
              height: '100%', width: `${Math.round(progress * 100)}%`,
              background: 'var(--accent, #2563eb)', borderRadius: 3,
              transition: 'width .2s',
            }} />
          </div>
          <span className="small muted">
            Reading timetable… {Math.round(progress * 100)}%
          </span>
        </div>
      )}

      {text && (
        <textarea
          rows={5}
          aria-label="Recognised text (editable)"
          value={text}
          onChange={(e) => setText(e.target.value)}
          style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }}
        />
      )}

      <label className="field" style={{ maxWidth: 260 }}>
        <span>Effective from (applies to all imported rows)</span>
        <input type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} />
      </label>

      <label className="field" style={{ display: rows.length ? undefined : 'none' }}>
        <span>Unknown subjects</span>
        <select value={unresolvedMode} onChange={(e) => setUnresolvedMode(e.target.value as 'create' | 'skip')}>
          <option value="create">Create them as new subjects</option>
          <option value="skip">Skip those rows</option>
        </select>
      </label>

      {rows.length > 0 && (
        <div className="card" style={{ maxHeight: 240, overflowY: 'auto', padding: 8 }}>
          <p className="small muted" style={{ margin: '0 0 6px' }}>
            Preview: {good.length} row{good.length === 1 ? '' : 's'} ready
            {errors.length > 0 && `, ${errors.length} with errors (skipped)`}
            {unresolved.length > 0 && ` · ${unresolved.length} new subject${unresolved.length === 1 ? '' : 's'}`}
          </p>
          <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
            <tbody>
              {rows.map((r) => (
                <tr key={r.lineNo} style={{ opacity: r.error ? 0.55 : 1 }}>
                  <td style={{ padding: '2px 6px', whiteSpace: 'nowrap' }}>
                    {r.dayOfWeek ? `${weekdayName(r.dayOfWeek).slice(0, 3)} ${fmtMin(r.startMin!)}–${fmtMin(r.endMin!)}` : `line ${r.lineNo}`}
                  </td>
                  <td style={{ padding: '2px 6px' }}>{r.subjectName ?? r.subjectCode ?? '—'}</td>
                  <td style={{ padding: '2px 6px' }}>{statusOf(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {err && <p className="error-text" role="alert">{err}</p>}
      <div className="btn-row">
        <button className="btn primary"
          disabled={busy || (progress !== null) || importableRows(rows).length === 0}
          onClick={() => void doImport()}>
          {busy && progress !== null ? 'Reading…'
            : busy ? 'Importing…'
            : `Import ${unresolvedMode === 'create' ? good.length : good.filter((r) => r.matchedSubjectId).length} slot(s)`}
        </button>
        <button className="btn" onClick={onClose} disabled={progress !== null}>Cancel</button>
      </div>
    </Modal>
  );
}
