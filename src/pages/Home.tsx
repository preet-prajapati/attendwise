import {WeekScene} from '../components/WeekScene';
import {useLanguage} from '../language';
import { ArrowDown, ArrowUp, SlidersHorizontal } from 'lucide-react';
import { Modal } from '../components/ui';
import { Awards, Heatmap } from '../components/Activity';
import { ArrowRight, Ban, Check, ChevronRight, CircleCheck, Clock3, X } from 'lucide-react';
import { Briefing } from '../components/Coach';
import { ForecastCard } from '../components/ForecastCard';
import { useEffect, useState } from 'react';
import { forecastSlots,horizon } from '../core/planner';
import { useApp, useDerived } from '../state';
import { addDaysISO, expandDaySchedules, fromISO, todayISO, weekStartOf } from '../core/calendar';
import { recoveryPlan, sessionWeight, statusFor } from '../core/engine';
import { completed, quickMark, undoQuickMark } from '../core/quick';
import type { AttendanceRecord, ScheduledSession } from '../core/types';
import { fmtRange, fmtTime } from '../components/ui';
import { WeekAtGlance } from '../components/WeekAtGlance';
import { computeStreaks } from '../core/streaks';

export function Home() {
  const {t,lang}=useLanguage();
  const { calendar, reload, draft, addCancellation } = useApp();
  const d = useDerived();
  const [now,setNow] = useState(() => new Date());
  const [selected,select] = useState<string|null>(null);
  const [busy,setBusy] = useState(false);
  const [last,setLast] = useState<AttendanceRecord[]>([]);
  const [message,setMessage] = useState('');
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const id = setInterval(refresh,30000);
    window.addEventListener('focus',refresh);
    return () => { clearInterval(id); window.removeEventListener('focus',refresh); };
  },[]);
  if (!d || !calendar) return null;
  const { data, totals, subjectTotals } = d;
  const today = todayISO();
  const picked=selected||today;
  const start=weekStartOf(picked);
  const week=expandDaySchedules(calendar,data.records,start,addDaysISO(start,6));
  const day=week.find(d=>d.date===picked)!;
  const pending = day.sessions.filter(s => completed(s,now) && !draft[picked]?.[s.id]);
  const upcoming = forecastSlots(data,today,now);
  const next=upcoming[0];
  const minutes=now.getHours()*60+now.getMinutes();
  const live=next && next.date===today && next.startMin<=minutes;
  const eta=next?.date===today?next.startMin-minutes:null;
  const hour=now.getHours();
  const name=data.profile.name.split(' ')[0];
  const subjects = [...subjectTotals].sort((a,b) => (a.percent ?? 101) - (b.percent ?? 101));
  const streak = computeStreaks(data.records,today);
  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    try { await fn(); await reload(); }
    catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  }
  const mark = (rows: ScheduledSession[], value: 'present'|'absent') => act(async () => {
    const saved = await quickMark(data.profile.id,rows,value);
    setLast(saved);
    setMessage(saved.length ? saved.length + ' marked ' + value : 'Already updated. Check Attendance.');
    if (saved.length) navigator.vibrate?.(12);
  });
  return <>
    <div className="greeting">
      <div><div className="kicker">{now.toLocaleDateString(lang==='en'?undefined:lang,{weekday:'long',day:'numeric',month:'long'})}</div>
        <h1>{t(hour<12?'Good morning':hour<17?'Good afternoon':'Good evening')}{name && name!=='Student'?', '+name:''}</h1>
      </div>
      <Briefing data={data} slots={upcoming} minute={minutes}/>
    </div>
    <div className={'dashboard'+(day.sessions.length?' has-agenda':'')}>
    <div className="overview-col">
      <ForecastCard data={data} totals={totals} slots={upcoming} day={picked}/>
      {next && <a className="up-next" href={'#/subjects/'+next.subjectId}>
        <span className="square"><Clock3/></span>
        <div><span className="kicker">{live?'In class':eta!==null && eta<60?'In '+eta+' min':'Up next'}</span>
          <strong>{next.subjectName}</strong>
          <span>{next.date===today?t('Today'):fromISO(next.date).toLocaleDateString(lang==='en'?undefined:lang,{weekday:'short',month:'short',day:'numeric'})} · {fmtRange(next.startMin,next.endMin)}</span>
        </div><ChevronRight/>
      </a>}
    </div>
    <section className="card agenda">
      <WeekAtGlance days={week} picked={picked} select={date=>{select(date===today?null:date);setMessage('');}}/>
      <div className="flex-between"><h2>{picked===today?t('Today'):fromISO(picked).toLocaleDateString(lang==='en'?undefined:lang,{weekday:'long',day:'numeric',month:'short'})}</h2>
        <a className="tiny-link" href={'#/calendar/'+picked}>{t("Edit attendance")} <ArrowRight size={15}/></a>
      </div>
      {!day.sessions.length && <div className="empty-day">{day.holidayReason || t('No classes scheduled.')} <a href="#/timetable">{t("Open schedule")}</a></div>}
      <div key={picked} className="day-list">
      {day.sessions.map(s => {
        const color=data.subjects.find(sub=>sub.id===s.subjectId)?.color || 'var(--primary)';
        const state=s.cancelled?'Cancelled':draft[picked]?.[s.id]?'Draft':s.record?.status || (picked===today && s.startMin<=minutes && s.endMin>minutes?'Live':'Upcoming');
        return <div className="class-item" key={s.id}>
          <span className="class-time">{fmtTime(s.startMin).split(' ')[0]}<small>{fmtTime(s.startMin).split(' ')[1]}</small></span>
          <div className="class-info" style={{borderColor:color}}>
            <strong>{s.subjectName}</strong><span>{s.durationMinutes} min · Ends {fmtTime(s.endMin)}</span>
          </div>
          {pending.includes(s) ? <div className="actions" role="group" lang={lang} aria-label={s.subjectName+" · "+fmtRange(s.startMin,s.endMin)}>
            <button className="mark-btn present" disabled={busy} onClick={() => void mark([s],'present')}><Check size={17}/>{t('Present')}</button>
            <button className="mark-btn absent" disabled={busy} onClick={() => void mark([s],'absent')}><X size={17}/>{t('Absent')}</button>
            <button className="round" aria-label={t('Cancel class')} title="Cancel class" disabled={busy} onClick={() => {
              if (confirm('Cancel this class? You can restore it in Attendance.'))
                void act(() => addCancellation({ date:picked,subjectId:s.subjectId,startMin:s.startMin,endMin:s.endMin }));
            }}><Ban size={17}/></button>
          </div> : <span className={'badge '+(state==='present'?'safe':state==='absent'?'defaulter':state==='Live'?'info':'neutral')}>
            {state==='present' && <CircleCheck size={15}/>}{state==='present'?t('Present'):state==='absent'?t('Absent'):state}</span>}
        </div>;
      })}
      </div>
      {pending.length > 1 && <button disabled={busy} className="btn primary all-done" onClick={() => void mark(pending,'present')}>Mark all {pending.length} completed classes present</button>}
      {message && <div className="confirmation" role="status"><span>{message}</span> {last.length > 0 && <button className="btn small" disabled={busy} onClick={() => void act(async () => {
        await undoQuickMark(last); setLast([]); setMessage('Undone');
      })}>{t('Undo')}</button>}</div>}
    </section>
    <Widgets key={data.profile.id} profile={data.profile.id} cards={{
      'Subject health':<section className="card performance">
      <div className="flex-between"><h2>Subject health</h2><a className="tiny-link" href="#/subjects">All subjects <ArrowRight size={15}/></a></div>
      {!subjects.length && <p className="hint">Mark a class to see your recovery plan.</p>}
      {subjects.map(t => {
        const p = t.effectivePolicy!;
        const future = upcoming.filter(s => s.subjectId === t.subjectId);
        const plan = recoveryPlan(t,future,p);
        const level = statusFor(t.percent,p);
        let missed = 0, weight = t.conductedUnits;
        for (const s of future) {
          weight += sessionWeight(s.durationMinutes,p);
          if (t.attendedUnits * 100 / weight + 1e-9 < p.minPercent) break;
          missed++;
        }
        const advice = !future.length ? 'No upcoming classes' : level === 'safe' ?
          missed ? 'Can miss next ' + missed : 'Attend next class' :
          plan.achievable ? 'Attend next ' + plan.sessionsNeeded.length : 'Below target through forecast';
        return <a className="lesson" key={t.subjectId} href={'#/subjects/'+t.subjectId}>
          <div><strong>{t.subjectName}</strong>
            <div className={'meter '+level}><i style={{width:(t.percent??0)+'%'}}/><em style={{left:p.minPercent+'%'}}/></div><div className="small muted">{t.percent === null ? 'No marks' : advice}</div></div>
          <b className={level}>{t.percent === null ? '—' : t.percent.toFixed(1)+'%'}</b>
        </a>;
      })}
      <p className="hint">Based on confirmed marks and the schedule through {horizon(data)}. Pending classes can change your result.</p>
    </section>,
      'Shortcuts':<div className="shortcuts">
      <a href="#/analytics/leave">Plan leave <ArrowRight size={17}/></a>
      <a href="#/whatif">Simulator <ArrowRight size={17}/></a>
      <span className="hint">Current streak · {streak.current} days · Best {streak.longest} days</span>
    </div>,
      'Heatmap':<Heatmap data={data}/>,
      'Achievements':<Awards data={data}/>,
      'Week in 3D':<WeekScene key={picked} days={week} picked={picked}/>
    }}/>
    </div>
  </>;
}

function Widgets({profile,cards}:{profile:string;cards:Record<string,React.ReactNode>}) {
  const {t}=useLanguage();
  const key='attendwise.home.'+profile;
  const defaults=Object.keys(cards);
  const [open,show]=useState(false);
  const [layout,set]=useState(()=>{
    try {
      const saved=JSON.parse(localStorage.getItem(key)||'null');
      if(Array.isArray(saved?.order) && Array.isArray(saved?.hidden) &&
        saved.order.every((n:string)=>defaults.includes(n)) && new Set(saved.order).size===saved.order.length)
        return {order:[...saved.order as string[],...defaults.filter(n=>!saved.order.includes(n))],hidden:saved.hidden as string[]};
    } catch { /* Discard malformed preferences */ }
    return {order:defaults,hidden:[] as string[]};
  });
  const {order,hidden}=layout;
  function save(next:typeof layout){
    localStorage.setItem(key,JSON.stringify(next));set(next);
  }
  function move(i:number,j:number){
    const next=order.slice();
    [next[i],next[j]]=[next[j],next[i]];
    save({...layout,order:next});
  }
  return <div className="widgets">
    <button className="tiny-link" onClick={()=>show(true)}><SlidersHorizontal size={16}/>{t('Customize dashboard')}</button>
    {order.filter(n=>!hidden.includes(n)).map(n=><div key={n}>{cards[n]}</div>)}
    {open && <Modal title="Customize dashboard" onClose={()=>show(false)}>
      <p className="hint">Your overview and daily agenda stay pinned. Choose and arrange the cards below them for this profile.</p>
      {order.map((n,i)=><div className="widget-toggle" key={n}>
        <label><input type="checkbox" checked={!hidden.includes(n)} onChange={()=>save({order,hidden:hidden.includes(n)?hidden.filter(v=>v!==n):[...hidden,n]})}/> {n}</label>
        <button className="round" aria-label={'Move '+n+' up'} disabled={!i} onClick={()=>move(i,i-1)}><ArrowUp/></button>
        <button className="round" aria-label={'Move '+n+' down'} disabled={i===order.length-1} onClick={()=>move(i,i+1)}><ArrowDown/></button>
      </div>)}
      <div className="btn-row"><button className="btn" onClick={()=>save({order:defaults,hidden:[]})}>Reset layout</button>
      <button className="btn primary" onClick={()=>show(false)}>Done</button></div>
    </Modal>}
  </div>;
}
