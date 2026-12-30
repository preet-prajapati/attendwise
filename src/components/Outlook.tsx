import {ForecastDetails} from './ForecastDetails';
import {impact} from '../core/impact';
import {useState} from 'react';
import {useApp} from '../state';
import {todayISO} from '../core/calendar';
import {forecastSlots,horizon} from '../core/planner';
import {outlook} from '../core/outlook';
import {fmtRange} from './ui';

const pct=(x:number|null)=>x===null?'—':x.toFixed(1)+'%';
export function Outlook(){
  const {data}=useApp();
  const [id,choose]=useState('');
  const [skip,set]=useState(new Set<string>());
  if(!data) return null;
  const subjects=data.subjects.filter(s=>!s.archived);
  const subject=subjects.find(s=>s.id===id)||subjects[0];
  if(!subject) return <p>Add a subject to start planning.</p>;
  const today=todayISO();
  const now=new Date();
  const r=outlook(data,subject,forecastSlots(data,today,now),today,skip);
  const info=impact(data,subject,r,today,now.getHours()*60+now.getMinutes());
  const risk=r.estimate!==null && r.estimate+1e-9<r.target;
  return <section className="card">
    <h2>Four-week outlook</h2>
    <label className="field"><span>Choose a subject</span>
      <select value={subject.id} onChange={e=>{choose(e.target.value);set(new Set())}}>
        {subjects.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}
      </select>
    </label>
    <div className="flex-between"><b>Now {pct(r.current)}</b><b className={risk?'warning':''}>Projected {pct(r.estimate)}</b></div>
    <p className="hint">Target {r.target}% · {r.window.length} upcoming classes. Offline model · {r.prediction.model}. The recent history window is 42 days. It uses {r.sample} dated marks and excludes pending past classes.</p>
    {r.sample<3 && <p>Record at least three recent classes for an estimate.</p>}
    {risk && <p className="warning">Your projected rate is below target. Prioritize the next classes and review any pending marks.</p>}
    <ForecastDetails r={r} info={info}/>
    <h3>Smart bunk planner</h3>
    {!r.window.length?<p>No upcoming classes in the next four weeks.</p>:<>
      <p>{r.buffer?'Consecutive classes you can miss starting now while staying at target or above · '+r.buffer:'Attend the next class to protect your target.'}</p>
      <p className="hint">Select classes to miss. This simulation assumes you attend all others and leaves your records unchanged.</p>
      <div style={{maxHeight:215,overflowY:'auto'}}>{r.window.map(s=>
        <label key={s.id} className="checkbox-row"><input type="checkbox" checked={skip.has(s.id)} onChange={()=>{
          const next=new Set(skip); if(!next.delete(s.id))next.add(s.id);set(next);
        }}/>{s.date} · {fmtRange(s.startMin,s.endMin)}</label>)}</div>
      <div aria-live="polite">
        {r.low!==null && <p>After last miss <b>{pct(r.after)}</b> · Lowest <b className={r.low+1e-9<r.target?'defaulter':'safe'}>{pct(r.low)}</b></p>}
        {r.after!==null && (r.after+1e-9>=r.target?<p>At or above target.</p>:!r.possible?
          <p>Target unreachable on this schedule through {horizon(data)}.</p>:
          <><b>Recover by {r.recovery[r.recovery.length-1]?.date}</b>{r.recovery.map(s=><p className="small" key={s.id}>Attend {s.date} · {fmtRange(s.startMin,s.endMin)}</p>)}</>)}
      </div>
      <button className="btn small" disabled={!skip.size} onClick={()=>set(new Set())}>Reset simulation</button>
    </>}
  </section>;
}
