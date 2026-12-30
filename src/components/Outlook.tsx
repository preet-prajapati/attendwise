import {ForecastDetails} from './ForecastDetails';
import {impact} from '../core/impact';
import {useEffect,useState} from 'react';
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
  const [now,refresh]=useState(()=>new Date());
  useEffect(()=>{
    const tick=()=>refresh(new Date());
    const timer=setInterval(tick,30000);
    window.addEventListener('focus',tick);
    return ()=>{clearInterval(timer);window.removeEventListener('focus',tick);};
  },[]);
  if(!data) return null;
  const subjects=data.subjects.filter(s=>!s.archived);
  const subject=subjects.find(s=>s.id===id)||subjects[0];
  if(!subject) return <p>Add a subject to start planning.</p>;
  const today=todayISO();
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
    {r.goal.required!==null && <div className="goal-panel">
      <div className="flex-between"><strong>Four-week target</strong><b>{r.target}%</b></div>
      {r.goal.required>100+1e-9?<p>Even perfect attendance cannot reach this target in four weeks. Check the recovery plan below.</p>:
        <p>Earn at least {r.goal.mode==='sessions' && !r.goal.partial?
          Math.ceil(r.goal.needed-1e-9)+' of '+r.goal.units+' sessions':
          (Math.ceil(r.goal.required*10-1e-8)/10)+'% of scheduled '+r.goal.mode} in the next four weeks to finish at or above target. Only full or permitted partial marks count.</p>}
      {r.goal.essential.length>0 && <details>
        <summary>{r.goal.essential.length} essential {r.goal.essential.length===1?'class':'classes'}</summary>
        <p>Missing any one of these puts the four-week target out of reach even if you attend every other class.</p>
        {r.goal.essential.map(s=><p key={s.id}>{s.date} · {fmtRange(s.startMin,s.endMin)}</p>)}
      </details>}
      <p className="hint">This checks the final total. Your rate may dip below target earlier.</p>
    </div>}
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
        <div className="goal-panel">
          <div className="flex-between"><strong>Best four-week result</strong>
            <b className={r.goal.best!+1e-9>=r.target?'safe':'defaulter'}>{pct(r.goal.best)}</b></div>
          <progress max={100} value={r.goal.best!} aria-label="Best four-week attendance"/>
          {r.goal.missedUnits>0 && <p>{r.goal.best!+1e-9>=r.target?'Attending all remaining classes keeps the final total on target.':'These choices leave the final total below target.'}</p>}
        </div>
        {r.low!==null && <p>After last miss <b>{pct(r.after)}</b> · Lowest <b className={r.low+1e-9<r.target?'defaulter':'safe'}>{pct(r.low)}</b></p>}
        {r.after!==null && (r.after+1e-9>=r.target?<p>At or above target.</p>:!r.possible?
          <p>Target unreachable on this schedule through {horizon(data)}.</p>:
          <><b>Recover by {r.recovery[r.recovery.length-1]?.date}</b>{r.recovery.map(s=><p className="small" key={s.id}>Attend {s.date} · {fmtRange(s.startMin,s.endMin)}</p>)}</>)}
      </div>
      <button className="btn small" disabled={!skip.size} onClick={()=>set(new Set())}>Reset simulation</button>
    </>}
  </section>;
}
