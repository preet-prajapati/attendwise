/**
 * Weekly timetable editor (spec §4). Overlap detection warns before saving
 * (spec §4.6) but never blocks a deliberate choice.
 */
import { CalendarPlus2, FileSpreadsheet, ScanLine, WandSparkles, ArrowUpRight, ChartPie, NotebookPen, Pencil, Trash2 } from 'lucide-react';
import { DeskCalendar } from '../components/DeskCalendar';
import { ClassShare } from '../components/ClassShare';
import { Balances } from '../components/Balances';
import { useState } from 'react';
import { useApp } from '../state';
import { findOverlaps, weekdayName, todayISO, fromISO } from '../core/calendar';
import type { TimetableEntry, Weekday } from '../core/types';
import { Modal } from '../components/ui';
import { CsvImportDialog } from '../components/CsvImport';
import { OcrImportDialog } from '../components/OcrImport';
import { AiImportDialog } from '../components/AiImport';

const toTimeInput = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const fromTimeInput = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

function EntryForm({ initial, onSave, onClose }: {
  initial?: TimetableEntry;
  onSave: (e: Omit<TimetableEntry, 'id' | 'profileId'>, id?: string) => Promise<void>;
  onClose: () => void;
}) {
  const { data } = useApp();
  const subjects = data?.subjects.filter((s) => !s.archived) ?? [];
  const [f, setF] = useState({
    dayOfWeek: (initial?.dayOfWeek ?? 1) as Weekday,
    start: toTimeInput(initial?.startMin ?? 540),
    end: toTimeInput(initial?.endMin ?? 600),
    subjectId: initial?.subjectId ?? subjects[0]?.id ?? '',
    effectiveFrom: initial?.effectiveFrom ?? todayISO(),
    effectiveTo: initial?.effectiveTo ?? '',
    label: initial?.label ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(null);
    const startMin = fromTimeInput(f.start);
    const endMin = fromTimeInput(f.end);
    if (endMin <= startMin) { setError('End time must be after start time.'); return; }
    if (!f.subjectId) { setError('Choose a subject (add subjects first if the list is empty).'); return; }
    const candidate = {
      dayOfWeek: f.dayOfWeek, startMin, endMin,
      effectiveFrom: f.effectiveFrom,
      effectiveTo: f.effectiveTo || undefined,
    };
    const overlaps = findOverlaps(data!.timetable, candidate, initial?.id);
    if (overlaps.length > 0) {
      const names = overlaps.map(([e]) => {
        const subj = data!.subjects.find((s) => s.id === e.subjectId);
        return `${subj?.name ?? 'slot'} ${toTimeInput(e.startMin)}–${toTimeInput(e.endMin)}`;
      }).join(', ');
      if (!window.confirm(`This overlaps existing entries: ${names}.\nSave anyway?`)) return;
    }
    setBusy(true);
    try {
      await onSave({
        dayOfWeek: f.dayOfWeek,
        startMin, endMin,
        subjectId: f.subjectId,
        effectiveFrom: f.effectiveFrom,
        effectiveTo: f.effectiveTo || undefined,
        label: f.label.trim() || undefined,
      }, initial?.id);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={initial ? 'Edit slot' : 'Add weekly slot'} onClose={onClose}>
      <div className="form-grid">
        <label className="field"><span>Day</span>
          <select value={f.dayOfWeek} onChange={(e) => setF({ ...f, dayOfWeek: Number(e.target.value) as Weekday })}>
            {([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((w) => (
              <option key={w} value={w}>{weekdayName(w)}</option>
            ))}
          </select></label>
        <label className="field"><span>Subject</span>
          <select value={f.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value })}>
            <option value="">— choose —</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
        <label className="field"><span>Start</span>
          <input type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></label>
        <label className="field"><span>End</span>
          <input type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></label>
        <label className="field"><span>Effective from</span>
          <input type="date" value={f.effectiveFrom} onChange={(e) => setF({ ...f, effectiveFrom: e.target.value })} /></label>
        <label className="field"><span>Effective until (optional)</span>
          <input type="date" value={f.effectiveTo} onChange={(e) => setF({ ...f, effectiveTo: e.target.value })} /></label>
      </div>
      <label className="field"><span>Label (optional, e.g. room)</span>
        <input value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></label>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="btn-row">
        <button className="btn primary" disabled={busy} onClick={() => void submit()}>
          {busy ? 'Saving…' : initial ? 'Save changes' : 'Add slot'}
        </button>
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}

export function Timetable() {
  const [filter,setFilter] = useState<number>(0);
  const [balances,setBalances] = useState(false);
  const { data, addTimetableEntry, updateTimetableEntry, deleteTimetableEntry } = useApp();
  const [showForm, setShowForm] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showOcrImport, setShowOcrImport] = useState(false);
  const [showAiImport, setShowAiImport] = useState(false);
  const [editing, setEditing] = useState<TimetableEntry | null>(null);
  if (!data) return null;

  const subjName = (id: string) => data.subjects.find((s) => s.id === id)?.name ?? 'Unknown subject';
  const subjColor = (id: string) => data.subjects.find((s) => s.id === id)?.color ?? 'var(--grey)';

  const byDay = new Map<Weekday, TimetableEntry[]>();
  for (const e of data.timetable) {
    if (!byDay.has(e.dayOfWeek)) byDay.set(e.dayOfWeek, []);
    byDay.get(e.dayOfWeek)!.push(e);
  }
  for (const list of byDay.values()) list.sort((a, b) => a.startMin - b.startMin);

  return (
    <>
      <div className="flex-between page-title">
        <h1>Schedule</h1>
        <a className="tiny-link" href="#/subjects">Manage subjects <ArrowUpRight size={17}/></a>
      </div>
      {!data.timetable.length && <div className="stage setup-stage">
        <div className="orbit"/>
        <div className="hero-copy">
          <div className="kicker">Your week</div>
          <div className="fresh">Add your timetable</div>
          <span className="count-note">Import a file or start with one class.</span>
        </div>
        <DeskCalendar title="My target" value={data.policy.minPercent+'%'} percent={data.policy.minPercent} good/>
      </div>}
      <div className="imports">
        <button onClick={()=>setShowOcrImport(true)}><ScanLine/>Scan photo / PDF</button>
        <button onClick={()=>setShowImport(true)}><FileSpreadsheet/>CSV / Excel</button>
        <button onClick={()=>setShowAiImport(true)} title="Optional image import with your Gemini key"><WandSparkles/>Advanced AI</button>
        {data.subjects.some(s=>!s.archived)?
          <button onClick={()=>{setEditing(null);setShowForm(true);}}><CalendarPlus2/>Add slot</button>:
          <a href="#/subjects"><NotebookPen/>Add subject</a>}
      </div>
      <div className="schedule-tools">
        <ClassShare/>
        <button className="btn small" onClick={()=>setBalances(true)}><ChartPie size={16}/>Import college attendance</button>
      </div>
      {balances && <Balances close={() => setBalances(false)}/>}
      {!data.timetable.length?<div className="card instructions">
        <h2>Three ways to start</h2>
        <p><b>1</b>Import your timetable and check the preview.</p>
        <p><b>2</b>Join a class using a link from a classmate.</p>
        <p><b>3</b>{data.subjects.some(s=>!s.archived)?'Tap Add slot to set a time for a subject.':'Create a subject, then come back to add a slot.'}</p>
      </div>:<>
        <div className="week-top"><h2>Weekly timetable</h2><span className="header-spacer"/><span className="hint">{data.timetable.length} slots</span></div>
        <div className="day-filters">
          {[0,...Array.from(byDay.keys()).sort()].map(w=>
            <button key={w} aria-pressed={(byDay.has(filter as Weekday)?filter:0)===w} onClick={()=>setFilter(w)}>
              {w?weekdayName(w as Weekday).slice(0,3):'All'}</button>)}
        </div>
      </>}

      {([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((w) => {
        const entries = byDay.get(w);
        if (!entries || (byDay.has(filter as Weekday) && w!==filter) || entries.length === 0) return null;
        return (
          <div className="card timetable-day" key={w}>
            <h2>{weekdayName(w)}</h2>
            {entries.map((e) => (
              <div className="session-row" key={e.id}>
                <span className="session-name" style={{borderColor:subjColor(e.subjectId)}}>
                  <strong>{subjName(e.subjectId)}</strong>
                  <span className="type">{toTimeInput(e.startMin)} – {toTimeInput(e.endMin)}{e.label ? ' · '+e.label : ''}</span>
                  {e.effectiveFrom && <span className="type">From {fromISO(e.effectiveFrom).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'})}
                    {e.effectiveTo ? ' to '+fromISO(e.effectiveTo).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}) : ''}</span>}
                </span>
                <span className="btn-row" style={{ marginTop: 0 }}>
                  <button className="round" aria-label={'Edit '+subjName(e.subjectId)+' at '+toTimeInput(e.startMin)} onClick={()=>{setEditing(e);setShowForm(true);}}><Pencil size={17}/></button>
                  <button className="round remove-slot" aria-label={'Delete '+subjName(e.subjectId)+' at '+toTimeInput(e.startMin)} onClick={() => {
                    if (window.confirm('Delete this weekly slot? Existing attendance records are kept.')) void deleteTimetableEntry(e.id);
                  }}><Trash2 size={17}/></button>
                </span>
              </div>
            ))}
          </div>
        );
      })}

      {showForm && (
        <EntryForm
          initial={editing ?? undefined}
          onClose={() => { setShowForm(false); setEditing(null); }}
          onSave={async (patch, id) => {
            if (id) await updateTimetableEntry(id, patch);
            else await addTimetableEntry(patch);
          }}
        />
      )}

      {showImport && <CsvImportDialog onClose={() => setShowImport(false)} />}
      {showOcrImport && <OcrImportDialog onClose={() => setShowOcrImport(false)} />}
      {showAiImport && <AiImportDialog onClose={() => setShowAiImport(false)} />}
    </>
  );
}
