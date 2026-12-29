import { useState } from 'react';
import { useApp } from '../state';
import { db } from '../core/db';
import { uid, type CalendarEventKind } from '../core/types';
import { expandDaySchedules, fromISO, isoWeekday, toISO, resolveDayInfo } from '../core/calendar';
import { parseTime } from '../core/csvImport';
import { Modal, fmtRange } from './ui';

export function CalendarTools({date,close}:{date:string;close:()=>void}) {
  const {data,calendar,reload} = useApp();
  const [target,setTarget] = useState(date);
  const [replace,setReplace] = useState('');
  const [subject,setSubject] = useState('');
  const [start,setStart] = useState('09:00');
  const [end,setEnd] = useState('10:00');
  const [busy,setBusy] = useState(false);
  const [error,fail] = useState('');
  if(!data || !calendar) return null;
  const original = expandDaySchedules(calendar,data.records,date,date)[0].sessions.filter(s=>!s.cancelled && !s.record);
  const save = async()=>{
    const startMin=parseTime(start),endMin=parseTime(end);
    const old=original.find(s=>s.id===replace);
    const sub=data.subjects.find(s=>s.id===subject);
    if(!target || !sub || startMin===null || endMin===null || endMin<=startMin) return fail('Check subject, date and times.');
    if(calendar.termEnd && target>calendar.termEnd) return fail('Date is outside this semester.');
    if(sub.balance && target<=sub.balance.through) return fail('Already covered by official totals.');
    if(!resolveDayInfo(target,calendar).isWorkingDay) return fail('Add a special working day first.');
    const day=expandDaySchedules(calendar,data.records,target,target)[0];
    if(day.sessions.some(s=>s.id!==replace && !s.cancelled && s.startMin<endMin && startMin<s.endMin))
      return fail('Time overlaps another class.');
    if(old && target===date && subject===old.subjectId && startMin<old.endMin && endMin>old.startMin)
      return fail('Choose a different time or substitute subject.');
    const profileId=data.profile.id;
    if(calendar.cancellations.some(c=>c.date===target && (!c.subjectId || c.subjectId===subject) && c.startMin<=startMin && c.endMin>=endMin))
      return fail('This slot is cancelled. Remove the cancellation first.');
    setBusy(true);
    try {
      await db.transaction('rw',[db.timetable,db.cancellations],async()=>{
        if(old) await db.cancellations.add({id:uid(),profileId,date,startMin:old.startMin,endMin:old.endMin,
          subjectId:old.subjectId,reason:'Rescheduled or substituted'});
        await db.timetable.add({id:uid(),profileId,subjectId:subject,dayOfWeek:isoWeekday(fromISO(target)),
          effectiveFrom:target,effectiveTo:target,startMin,endMin,label:'Extra class'});
      });
      await reload(); close();
    } catch(e){fail((e as Error).message);}
    finally{setBusy(false);}
  };
  return <Modal title="Change a single class" onClose={close}>
    <label className="field"><span>Class on {date}</span>
      <select value={replace} onChange={e=>setReplace(e.target.value)}>
        <option value="">Add an extra class</option>
        {original.map(s=><option value={s.id} key={s.id}>Replace {s.subjectName} · {fmtRange(s.startMin,s.endMin)}</option>)}
      </select>
    </label>
    <label className="field"><span>New subject</span><select value={subject} onChange={e=>setSubject(e.target.value)}>
      <option value="">Select subject</option>{data.subjects.filter(s=>!s.archived).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select></label>
    <label className="field"><span>New date</span><input type="date" value={target} onChange={e=>setTarget(e.target.value)}/></label>
    <label className="field"><span>Start</span><input type="time" value={start} onChange={e=>setStart(e.target.value)}/></label>
    <label className="field"><span>End</span><input type="time" value={end} onChange={e=>setEnd(e.target.value)}/></label>
    {error && <p role="alert">{error}</p>}
    <button className="btn primary" disabled={busy} onClick={()=>void save()}>Save one-time change</button>
  </Modal>;
}

export function AcademicImport({close}:{close:()=>void}) {
  const {data,reload}=useApp();
  const [raw,setRaw]=useState('');
  const [error,fail]=useState('');
  const [busy,setBusy]=useState(false);
  if(!data) return null;
  const events = raw.split(/\r?\n/).filter(line=>line.trim()).map(line=>{
    const match=line.match(/\b(\d{4}-\d\d-\d\d)\b/);
    const date = match?.[1] ?? '';
    const kind:CalendarEventKind|null = /special working/i.test(line)?'special_working_day':/holiday/i.test(line)?'college_holiday':
      /exam/i.test(line)?'exam':/vacation/i.test(line)?'vacation':null;
    return {date,kind:date && toISO(fromISO(date))===date ? kind:null,line};
  });
  const save=async()=>{
    setBusy(true);
    try {
      const known=new Set(data.events.map(e=>e.date+e.kind));
      await db.transaction('rw',db.events,async()=>{
        for(const e of events) if(e.kind && !known.has(e.date+e.kind)){
          known.add(e.date+e.kind);
          await db.events.add({id:uid(),profileId:data.profile.id,date:e.date,kind:e.kind});
        }
      });
      await reload();close();
    }catch(e){fail((e as Error).message);}
    finally{setBusy(false);}
  };
  return <Modal title="Import academic calendar" onClose={close}>
    <p>Choose a text PDF or paste one date per line. Use YYYY-MM-DD followed by holiday, exam, vacation or special working day. Enter each date in a range separately.</p>
    <input aria-label="Calendar PDF" type="file" accept=".pdf" disabled={busy} onChange={e=>{
      const file=e.target.files?.[0]; if(!file) return;
      setBusy(true);
      void import('../core/documents').then(m=>m.readPdf(file)).then(setRaw).catch(e=>fail(e.message)).finally(()=>setBusy(false));
    }}/>
    <textarea aria-label="Calendar rows" rows={6} value={raw} onChange={e=>setRaw(e.target.value)}/>
    {events.map((e,i)=><p className="small" key={i}>{e.kind?e.date+' · '+e.kind:'Review · '+e.line}</p>)}
    <p className="hint">Holidays, exams and vacations exclude the entire day. Review before saving.</p>
    {error && <p role="alert">{error}</p>}
    <button className="btn primary" disabled={busy || !events.length || events.some(e=>!e.kind)} onClick={()=>void save()}>Apply dates</button>
  </Modal>;
}
