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
import { findOverlaps, todayISO, weekdayName } from '../core/calendar';
import { fmtMin, type TimetableEntry } from '../core/types';
import { Modal } from './ui';
import { SUBJECT_COLORS } from '../pages/Onboarding';

export function CsvImportDialog({ onClose }: { onClose: () => void }) {
  const { data, addSubject, addTimetableEntry } = useApp();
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
  const good = importableRows(rows);
  const errors = rows.filter((r) => r.error);
  const unresolved = good.filter((r) => !r.matchedSubjectId);

  const readFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => setText(String(reader.result ?? ''));
    reader.onerror = () => setErr('Could not read that file.');
    reader.readAsText(file);
  };

  const doImport = async () => {
    setErr(null);
    const importable = unresolvedMode === 'create'
      ? good
      : good.filter((r) => r.matchedSubjectId);
    if (importable.length === 0) { setErr('Nothing to import.'); return; }

    // Warn about overlaps against the existing timetable and within the batch.
    let overlapCount = 0;
    const batch: TimetableEntry[] = [];
    for (const r of importable) {
      const candidate: Pick<TimetableEntry, 'dayOfWeek' | 'startMin' | 'endMin' | 'effectiveFrom' | 'effectiveTo'> = {
        dayOfWeek: r.dayOfWeek!, startMin: r.startMin!, endMin: r.endMin!,
        effectiveFrom, effectiveTo: undefined,
      };
      const clashes = [
        ...findOverlaps(data!.timetable, candidate),
        ...findOverlaps(batch, candidate),
      ];
      if (clashes.length > 0) overlapCount++;
      batch.push({ ...candidate, id: `import-${r.lineNo}`, profileId: '', subjectId: '' } as TimetableEntry);
    }
    if (overlapCount > 0 &&
        !window.confirm(`${overlapCount} of ${importable.length} rows overlap existing or imported slots.\nImport anyway?`)) {
      return;
    }

    setBusy(true);
    try {
      // Create missing subjects first so timetable rows can reference them.
      const idByLine = new Map<number, string>();
      for (const r of good) {
        if (r.matchedSubjectId) { idByLine.set(r.lineNo, r.matchedSubjectId); continue; }
        if (unresolvedMode !== 'create') continue;
        const subject = await addSubject({
          name: r.subjectName ?? r.subjectCode ?? 'Untitled',
          code: r.subjectCode || undefined,
          type: 'lecture',
          color: SUBJECT_COLORS[idByLine.size % SUBJECT_COLORS.length],
          defaultDurationMinutes: data!.config.defaultLectureMinutes || 60,
          teacher: undefined,
        });
        idByLine.set(r.lineNo, subject);
      }
      for (const r of importable) {
        await addTimetableEntry({
          dayOfWeek: r.dayOfWeek!,
          startMin: r.startMin!,
          endMin: r.endMin!,
          subjectId: idByLine.get(r.lineNo)!,
          effectiveFrom,
          label: r.room || undefined,
        });
      }
      onClose();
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
    <Modal title="Import timetable from CSV" onClose={onClose}>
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
        <button className="btn small" onClick={() => fileRef.current?.click()}>📂 Upload CSV…</button>
        <input ref={fileRef} type="file" accept=".csv,text/csv,text/plain" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) readFile(f); e.target.value = ''; }} />
      </div>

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
        <button className="btn primary" disabled={busy || importableRows(rows).length === 0}
          onClick={() => void doImport()}>
          {busy ? 'Importing…'
            : `Import ${unresolvedMode === 'create' ? good.length : good.filter((r) => r.matchedSubjectId).length} slot(s)`}
        </button>
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}
