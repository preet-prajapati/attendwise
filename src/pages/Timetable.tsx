/**
 * Weekly timetable editor (spec §4). Overlap detection warns before saving
 * (spec §4.6) but never blocks a deliberate choice.
 */
import { db } from '../core/db';
import { uid } from '../core/types';
import { addDaysISO, weekStartOf } from '../core/calendar';
import { GripVertical, CalendarPlus2, FileSpreadsheet, ScanLine, WandSparkles, ArrowUpRight, ChartPie, NotebookPen, Pencil, Trash2 } from 'lucide-react';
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

function MoveSlot({entry,name,close}:{entry:TimetableEntry;name:string;close:()=>void}){
  const {data,reload}=useApp();
  const [day,setDay]=useState(entry.dayOfWeek);
  const [time,setTime]=useState(toTimeInput(entry.startMin));
  const [drag,track]=useState<{x:number;y:number;over?:Weekday}|null>(null);
  const [error,fail]=useState('');
  const [busy,setBusy]=useState(false);
  if(!data) return null;
  const monday=addDaysISO(weekStartOf(todayISO()),7);
  const effectiveFrom=entry.effectiveFrom>monday?entry.effectiveFrom:monday;
  const startMin=fromTimeInput(time),endMin=startMin+entry.endMin-entry.startMin;
  const next={...entry,startMin,endMin,dayOfWeek:day,effectiveFrom};
  const first=addDaysISO(weekStartOf(effectiveFrom),day-1);
  const date=first<effectiveFrom?addDaysISO(first,7):first;
  const conflict=findOverlaps(data.timetable,next,entry.id)[0]?.[0];
  const issue=!time || endMin>=1440?'Choose a time ending before midnight.':
    !data.config.workingDays.includes(day)?'Enable this working day in Profile first.':
    (entry.effectiveTo && date>entry.effectiveTo)||(data.config.termEnd && date>data.config.termEnd)?'This falls outside the schedule dates.':
    conflict?'Overlaps '+(data.subjects.find(s=>s.id===conflict.subjectId)?.name||'another slot')+' at '+toTimeInput(conflict.startMin):'';
  function target(e:React.PointerEvent) {
    return Number(document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('[data-drop]')?.dataset.drop) as Weekday;
  }
  async function save(){
    setBusy(true);
    try{
      await db.transaction('rw',db.timetable,async()=>{
        const current=await db.timetable.get(entry.id);
        const rows=await db.timetable.where('profileId').equals(entry.profileId).toArray();
        if(JSON.stringify(current)!==JSON.stringify(entry)||findOverlaps(rows,next,entry.id).length)
          throw Error('Schedule changed. Reopen this class to try again.');
        if(entry.effectiveFrom<monday){
          await db.timetable.update(entry.id,{effectiveTo:addDaysISO(monday,-1)});
          await db.timetable.add({...next,id:uid()});
        }else await db.timetable.put(next);
      });
      await reload();close();
    }catch(e){fail((e as Error).message);setBusy(false)}
  }
  return <Modal title="Move weekly class" onClose={()=>{if(!busy)close()}}>
    <p className="hint">Drag the class to a weekday or select a day below. Changes start next week. Earlier classes and marks stay in place.</p>
    <div className="drag-source" data-drag="" onPointerDown={e=>{
      if(!e.isPrimary||e.button!==0)return;
      e.currentTarget.setPointerCapture(e.pointerId);track({x:e.clientX,y:e.clientY});
    }} onPointerMove={e=>{
      if(e.currentTarget.hasPointerCapture(e.pointerId))track({x:e.clientX,y:e.clientY,over:target(e)});
    }} onPointerUp={e=>{
      if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
      const dest=target(e);if(dest)setDay(dest);track(null);
    }} onLostPointerCapture={()=>track(null)}>
      <GripVertical/>{name} · {weekdayName(entry.dayOfWeek)} {toTimeInput(entry.startMin)}
    </div>
    {drag && <span className="drag-float" style={{top:drag.y-42,left:drag.x}}>{name}</span>}
    <div className="drop-days">{([1,2,3,4,5,6,7] as Weekday[]).map(w=>
      <button key={w} data-drop={w} className={drag?.over===w?'hovered':''} aria-pressed={day===w}
        onClick={()=>setDay(w)}>{weekdayName(w).slice(0,3)}</button>)}</div>
    <label className="field"><span>New start</span><input type="time" value={time} onChange={e=>setTime(e.target.value)}/></label>
    {issue||error?<p className="error-text" role="alert">{issue||error}</p>:
      <p role="status">{weekdayName(day)} · {time} – {toTimeInput(endMin)} · from {date}</p>}
    <button className="btn primary" disabled={busy||!!issue||(entry.dayOfWeek===day&&entry.startMin===startMin)} onClick={()=>void save()}>Confirm move</button>
  </Modal>;
}

export function Timetable() {
  const [moving,move]=useState<TimetableEntry|null>(null);
  const [past,showPast]=useState(false);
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
    if(!past && e.effectiveTo && e.effectiveTo<todayISO()) continue;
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
      {moving && <MoveSlot entry={moving} name={subjName(moving.subjectId)} close={()=>{move(null);setFilter(0)}}/>}
      {balances && <Balances close={() => setBalances(false)}/>}
      {!data.timetable.length?<div className="card instructions">
        <h2>Three ways to start</h2>
        <p><b>1</b>Import your timetable and check the preview.</p>
        <p><b>2</b>Join a class using a link from a classmate.</p>
        <p><b>3</b>{data.subjects.some(s=>!s.archived)?'Tap Add slot to set a time for a subject.':'Create a subject, then come back to add a slot.'}</p>
      </div>:<>
        <div className="week-top"><h2>Weekly timetable</h2><span className="header-spacer"/><span className="hint">{Array.from(byDay.values()).flat().length} slots</span></div>
        {data.timetable.some(e=>e.effectiveTo && e.effectiveTo<todayISO()) && <label className="hint"><input type="checkbox" checked={past} onChange={e=>showPast(e.target.checked)}/> Include past slots</label>}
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
                {(!e.effectiveTo || e.effectiveTo>=addDaysISO(weekStartOf(todayISO()),7)) &&
                  <button className="round" title="Move weekly class" aria-label={'Move '+subjName(e.subjectId)+' at '+toTimeInput(e.startMin)} onClick={()=>move(e)}><GripVertical size={18}/></button>}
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
