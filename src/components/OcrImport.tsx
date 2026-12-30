import {reviewConflicts,selectBatch} from '../core/templates';
/**
 * Photo timetable import dialog (v0.3). The image never leaves the device:
 * tesseract.js runs entirely in a web worker (WASM OCR) and the resulting
 * text goes through the SAME pure, tested parser and row-import pipeline as
 * the CSV dialog (core/imageImport -> useRowImport).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../state';
import { importableRows, parseOcrText } from '../core/imageImport';
import { parseTimetableCSV, type CsvRow } from '../core/csvImport';
import { todayISO, weekdayName } from '../core/calendar';
import { fmtMin } from '../core/types';
import { Modal } from './ui';
import { GridReview } from './GridReview';
import type { Position } from '../core/scan';
import { useRowImport } from './useRowImport';

export function OcrImportDialog({ onClose }: { onClose: () => void }) {
  const { data } = useApp();
  const { run: runImport } = useRowImport();
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null); // null = idle
  const [positions,setPositions]=useState<Position[]>([]);
  const [grid,setGrid]=useState(false);
  const [notes,setNotes]=useState<string[]>([]);
  const job=useRef<AbortController>();
  useEffect(()=>()=>{job.current?.abort();},[]);
  useEffect(()=>()=>{if(imageUrl)URL.revokeObjectURL(imageUrl);},[imageUrl]);
  const [text, setText] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(todayISO());
  const [unresolvedMode, setUnresolvedMode] = useState<'create' | 'skip'>('create');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const rows = useMemo(
    () => (text.trim() ? (grid?parseTimetableCSV:parseOcrText)(text, data?.subjects ?? []) : []),
    [grid,text, data?.subjects],
  );
  const [batch,pickBatch]=useState('');
  const {options,ready,filtered}=selectBatch(rows,batch,data?.subjects.filter(s=>!s.archived));
  const warnings=reviewConflicts(filtered);
  const good = importableRows(filtered);
  const errors = rows.filter((r) => r.error);
  const unresolved = Array.from(new Set(good.filter(r=>!r.matchedSubjectId).map(r=>r.subjectName?.toLowerCase())));
  const count=unresolvedMode==='create'?good.length:good.filter(r=>r.matchedSubjectId).length;

  const onPickFile = async (file: File) => {
    setErr(null);
    pickBatch('');setGrid(false);setNotes([]);setEffectiveFrom(todayISO());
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
      const controller=new AbortController();
      job.current=controller;
      const {scan}=await import('../core/scan');
      const result=await scan(file,setProgress,controller.signal);
      setPositions(result.positions||[]);setGrid(result.grid);setText(result.text);setNotes(result.notes);
      if(result.effective) setEffectiveFrom(result.effective);
    } catch (e) {
      setErr('Could not read this file. '+(e as Error).message);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const doImport = async () => {
    setErr(null);
    if(!effectiveFrom || (grid && errors.length)) return;
    if(!ready || !effectiveFrom)return;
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
    <Modal title="Scan timetable" onClose={onClose}>
      <p className="hint">Choose a straight screenshot with weekday rows and time columns, or a text PDF. English OCR runs on this device without an API key. Check all times and subjects before saving.</p>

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

      {grid && <div className="notice info">Grid detected · {good.length} slots · {Number((good.reduce((n,r)=>n+r.endMin!-r.startMin!,0)/60).toFixed(2))} hours
        <div className="small">Tap any slot to correct it. Check the start date below.</div></div>}
      {notes.map(note=><p className="hint" key={note}>{note}</p>)}
      {ready && warnings.length>0 && <details className="notice warning" open>
        <summary>Review {warnings.length} possible timetable conflicts</summary>
        {warnings.slice(0,12).map(w=><p className="small" key={w}>{w}</p>)}
      </details>}
      {options.length>0 && <label className="field"><span>Choose your batch or division · common lectures included</span>
        <select value={ready?batch:''} onChange={e=>pickBatch(e.target.value)}>
          <option value="">Choose a group</option>
          {options.map(o=><option key={o}>{o}</option>)}
        </select>
      </label>}
      {grid && <GridReview text={text} rows={rows} positions={positions}
        change={(value,next)=>{setPositions(next);setText(value);}}/>}
      {grid && errors.length>0 && <p className="error-text" role="alert">Correct or remove {errors.length} incomplete slots to continue.</p>}
      {grid && !errors.length && <p style={{marginTop:8}} className="hint">{unresolved.length} new subjects · {count} slots selected</p>}
      {!grid && !busy && (imageUrl || text || notes.length>0) && (
        <textarea
          rows={5} placeholder="Monday,09:00,10:00,Math"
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

      {!grid && rows.length > 0 && (
        <div className="card" style={{ maxHeight: 240, overflowY: 'auto', padding: 8 }}>
          <p className="small muted" style={{ margin: '0 0 6px' }}>
            Preview: {good.length} row{good.length === 1 ? '' : 's'} ready
            {errors.length > 0 && ' · '+errors.length+(grid?' need correction':' skipped')}
            {unresolved.length > 0 && ` · ${unresolved.length} new subject${unresolved.length === 1 ? '' : 's'}`}
          </p>
          <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.lineNo} style={{ opacity: r.error ? 0.55 : 1 }}>
                  <td style={{ padding: '2px 6px', whiteSpace: 'nowrap' }}>
                    {r.dayOfWeek && r.startMin!==undefined && r.endMin!==undefined ? `${weekdayName(r.dayOfWeek).slice(0, 3)} ${fmtMin(r.startMin!)}–${fmtMin(r.endMin!)}` : `line ${r.lineNo}`}
                  </td>
                  <td style={{ padding: '2px 6px' }}>{r.subjectName ?? r.subjectCode ?? '—'}<div className="hint">{r.room}</div></td>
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
          disabled={busy || !ready || !effectiveFrom || good.length===0 || count===0 || (grid && errors.length>0)}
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
