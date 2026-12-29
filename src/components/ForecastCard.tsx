import { useState } from 'react';
import { ArrowUpRight, CalendarRange, SlidersHorizontal, X } from 'lucide-react';
import type { ProfileData } from '../state';
import { fromISO } from '../core/calendar';
import type { ScheduledSession } from '../core/types';
import { policyForSubject, simulateSubject, type UnitTotals } from '../core/engine';
import { DeskCalendar } from './DeskCalendar';
import { fmtTime } from './ui';

const pct=(n:number|null)=>n===null?'—':n.toFixed(1)+'%';

export function ForecastCard({data,totals,slots,day}:{
  data:ProfileData;totals:UnitTotals;slots:ScheduledSession[];day:string;
}){
  const [preview,setPreview]=useState(false);
  const [count,setCount]=useState(1);
  const [miss,setMiss]=useState(false);
  const [subject,setSubject]=useState('');
  const choices=new Map(slots.map(s=>[s.subjectId,s.subjectName]));
  const id=choices.has(subject)?subject:slots[0]?.subjectId;
  const active=slots.filter(s=>s.subjectId===id).slice(0,12);
  const sim=preview && !!active.length;
  const n=Math.min(count,active.length);
  const policy=policyForSubject(data.subjects.find(s=>s.id===id),data.policy);
  const history=data.records.filter(r=>r.subjectId===id);
  const before=simulateSubject(history,policy,[],[]).percent;
  const projection=simulateSubject(history,policy,active.slice(0,n),Array(n).fill(miss?'absent':'present')).percent;
  const score=sim?projection:totals.percent;
  const target=sim?policy.minPercent:data.policy.minPercent;
  const good=score===null || score+1e-9>=target;
  const date=fromISO(day);
  return <section className="hero stage" aria-label="Attendance overview">
    <div className="orbit" aria-hidden="true"/>
    <div className="hero-copy">
      <span className="kicker">{sim?'Class forecast':'Overall attendance'}</span>
      {sim?<div className="big-score" aria-live="polite">{pct(projection)}</div>:
        totals.percent===null?<div className="fresh">Ready for<br/>class?</div>:
        <div key={totals.percent} className="big-score">{pct(totals.percent)}</div>}
      <div className="target-line"><span className={good?'':'low'}/>Target {target}%</div>
      {sim?<span className="count-note">Currently {pct(before)}</span>:
        <span className="count-note">{totals.sessionsMarked} {totals.sessionsMarked===1?'class':'classes'} logged</span>}
      {slots.length?<button className="forecast-btn" aria-expanded={sim} onClick={()=>setPreview(!sim)}>
        {sim?<><X size={16}/>Close forecast</>:<><SlidersHorizontal size={16}/>What if?</>}
      </button>:<a className="forecast-btn" href="#/timetable"><CalendarRange size={16}/>Schedule</a>}
    </div>
    <DeskCalendar marks={totals.sessionsMarked} title={sim?'After '+n:date.toLocaleDateString('en',{month:'long'})}
      value={sim?pct(projection):String(date.getDate()).padStart(2,'0')} percent={score??0} good={good}/>
    {sim && <section className="forecast-panel">
      <div className="flex-between">
        <label htmlFor="forecast-name">Try a scenario</label>
        <span>Preview only</span>
      </div>
      <select id="forecast-name" value={id} onChange={e=>{setSubject(e.target.value);setCount(1);}}>
        {Array.from(choices,([key,label])=><option key={key} value={key}>{label}</option>)}
      </select>
      <div className="flex-between">
        <div className="choice">
          <button aria-pressed={!miss} onClick={()=>setMiss(false)}>Attend</button>
          <button aria-pressed={miss} onClick={()=>setMiss(true)}>Miss</button>
        </div>
        <strong>Next {n} {n===1?'class':'classes'}</strong>
      </div>
      <input aria-label="Number of upcoming classes" type="range" min="1" max={active.length}
        disabled={active.length===1} value={n} onChange={e=>setCount(Number(e.target.value))}/>
      <div className="flex-between">
        <span>From {fromISO(active[0].date).toLocaleDateString(undefined,{month:'short',day:'numeric'})} · {fmtTime(active[0].startMin)}</span>
        <a href={'#/whatif?subject='+encodeURIComponent(id)}>Full simulator <ArrowUpRight size={16}/></a>
      </div>
    </section>}
  </section>;
}
