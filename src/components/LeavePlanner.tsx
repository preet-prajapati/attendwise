import { useState } from 'react';
import { usePro } from './Pro';
import { useApp } from '../state';
import { todayISO, addDaysISO } from '../core/calendar';
import { planLeave, alternative, forecastSlots, horizon } from '../core/planner';
import { fmtRange } from './ui';

export function LeavePlanner() {
  const { data } = useApp();
  const pro = usePro();
  const today = todayISO();
  const [from,setFrom] = useState(addDaysISO(today,1));
  const [to,setTo] = useState(addDaysISO(today,1));
  const [saturday,toggle] = useState(false);
  if(!data) return null;
  const end = horizon(data);
  const locked = !pro && (from!==to || saturday);
  const valid = !locked && !!from && from>=today && to>=from && to<=end;
  const slots = forecastSlots(data);
  const rows = valid ? planLeave(data,slots,from,to,saturday) : [];
  const other = pro && valid && !saturday && alternative(slots,from,to,end);
  return <section className="card">
    <h2>Leave planner</h2>
    <p className="hint">Forecast through {end}. Assumes attendance at all other upcoming classes. Past pending classes are excluded. Nothing is recorded.</p>
    <div className="form-grid">
      <label className="field"><span>First day</span><input type="date" value={from} min={today} max={end} onChange={e=>{setFrom(e.target.value); if(e.target.value>to) setTo(e.target.value);}}/></label>
      <label className="field"><span>Last day</span><input type="date" value={to} min={from} max={end} onChange={e=>setTo(e.target.value)}/></label>
    </div>
    <label className="checkbox-row"><input type="checkbox" checked={saturday} onChange={e=>toggle(e.target.checked)}/>Miss Saturdays only</label>
    {locked ? <p>Single days are free. <a href="#/settings">Explore Pro for longer trips.</a></p> : !valid ? <p role="alert">Select dates between today and {end}. Change your semester end in Profile.</p> :
    !rows.length ? <p>No upcoming classes affected.</p> : rows.map(r=><div key={r.id} className="lesson">
      <div><strong>{r.name} · {r.missed.length} missed</strong>
        <p>Now {r.before===null?'—':r.before.toFixed(1)+'%'} → <b className={r.after+1e-9>=r.threshold?'safe':'defaulter'}>{r.after.toFixed(1)}%</b> after leave · target {r.threshold}%</p>
        {r.lowest+1e-9<r.threshold && <p className="warning">Falls to {r.lowest.toFixed(1)}% during leave.</p>}
        {!r.achievable ? <p>Cannot recover by {end} on this schedule.</p> :
         r.dates.length>0 ? <details><summary>Recover by {r.dates[r.dates.length-1].date} · attend next {r.dates.length}</summary>
          {r.dates.map(s=><p key={s.id}>{s.date} · {fmtRange(s.startMin,s.endMin)}</p>)}</details> : <p>At or above target after leave.</p>}
        <details><summary>View affected classes</summary>{r.missed.map(s=><p key={s.id}>{s.date} · {fmtRange(s.startMin,s.endMin)}</p>)}</details>
      </div>
    </div>)}
    {other && <button className="btn mt" onClick={()=>{setFrom(other.start);setTo(other.finish);}}>Try {other.start} – {other.finish} · {other.count} missed</button>}
  </section>;
}
