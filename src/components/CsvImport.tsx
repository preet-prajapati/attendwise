import {reviewConflicts,selectBatch,templates} from '../core/templates';
/**
 * CSV timetable import dialog (v0.3). Parses via core/csvImport (pure +
 * tested), previews every row, and only persists through the same state
 * mutations the manual form uses — no new data paths.
 */
import { useMemo, useRef, useState } from 'react';
import { useApp } from '../state';
import {
  CSV_TEMPLATE, importableRows, parseTimetableCSV, type CsvRow,
} from '../core/csvImport';
import { todayISO, weekdayName } from '../core/calendar';
import { fmtMin } from '../core/types';
import { Modal } from './ui';
import { useRowImport } from './useRowImport';

export function CsvImportDialog({ onClose }: { onClose: () => void }) {
  const { data } = useApp();
  const { run: runImport } = useRowImport();
  const [text, setText] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(todayISO());
  const [unresolvedMode, setUnresolvedMode] = useState<'create' | 'skip'>('create');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const rows = useMemo(
    () => (text.trim() ? parseTimetableCSV(text, data?.subjects ?? []) : []),
    [text, data?.subjects],
  );
  const [batch,pickBatch]=useState('');
  const {options,ready,filtered}=selectBatch(rows,batch,data?.subjects.filter(s=>!s.archived));
  const warnings=reviewConflicts(filtered);
  const good = importableRows(filtered);
  const errors = filtered.filter((r) => r.error);
  const unresolved = Array.from(new Set(good.filter(r=>!r.matchedSubjectId).map(r=>(r.subjectName||r.subjectCode)?.toLowerCase())));

  const readFile = (file: File) => {
    pickBatch('');
    if (/\.xlsx$/i.test(file.name)) {
      setBusy(true);
      setErr(null);
      void import('../core/documents').then(m => m.readSheet(file)).then(setText)
        .catch(e => setErr(e.message)).finally(() => setBusy(false));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setText(String(reader.result ?? ''));
    reader.onerror = () => setErr('Could not read that file.');
    reader.readAsText(file);
  };

  const doImport = async () => {
    setErr(null);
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
    <Modal title="Spreadsheet · first sheet" onClose={onClose}>
      <label className="field"><span>Community templates · editable examples</span>
        <select value="" disabled={busy} onChange={e=>{
          const item=templates.find(t=>t.name===e.target.value);
          if(item && (!text.trim() || confirm('Replace the current draft?'))){pickBatch('');setText(item.csv);setErr(null);}
        }}>
          <option value="">Start from a template</option>
          {templates.map(t=><option key={t.name}>{t.name}</option>)}
        </select>
      </label>
      <p className="hint">Use A1: Math Lab or Division B: Economics for separate groups.</p>
      <p className="hint">One row per weekly slot. Download the template, fill it in,
        then paste or upload. Times accept 24h or AM/PM; days accept Mon…Sun or 1–7.</p>

      <div className="btn-row">
        <button className="btn small" onClick={() => {
          const blob = new Blob([CSV_TEMPLATE], { type: 'text/csv' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = 'attendwise-timetable-template.csv';
          a.click();
          URL.revokeObjectURL(a.href);
        }}>⬇ Template</button>
        <button className="btn small" onClick={() => fileRef.current?.click()}>📂 Upload CSV or XLSX</button>
        <input ref={fileRef} type="file" accept=".csv,.xlsx,text/csv,text/plain" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) readFile(f); e.target.value = ''; }} />
      </div>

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
      <textarea
        rows={5}
        placeholder="Paste CSV rows here…"
        value={text}
        onChange={(e) => setText(e.target.value)}
        style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }}
      />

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
              {filtered.map((r) => (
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
        <button className="btn primary" disabled={busy || !ready || !effectiveFrom || good.length===0 || (unresolvedMode==='skip' && !good.some(r=>r.matchedSubjectId))}
          onClick={() => void doImport()}>
          {busy ? 'Importing…'
            : `Import ${unresolvedMode === 'create' ? good.length : good.filter((r) => r.matchedSubjectId).length} slot(s)`}
        </button>
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}
