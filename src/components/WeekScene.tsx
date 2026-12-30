import {useState} from 'react';
import {Box,ArrowUpRight} from 'lucide-react';
import {fromISO} from '../core/calendar';
import type {DaySchedule} from '../core/types';
import {useLanguage} from '../language';

export function WeekScene({days,picked}:{days:DaySchedule[];picked:string}){
  const [selected,select]=useState(picked);
  const [mode,setMode]=useState<'Scheduled'|'Attended'>('Scheduled');
  const [angle,rotate]=useState(-14);
  const {lang}=useLanguage();
  const rows=days.map(day=>{
    const sessions=day.sessions.filter(s=>!s.cancelled);
    const scheduled=sessions.reduce((n,s)=>n+s.durationMinutes,0);
    const attended=sessions.reduce((n,s)=>n+(!s.record||s.record.status==='unmarked'||s.record.cancelled?0:
      s.record.status==='present'?s.durationMinutes:s.record.status==='partial'?s.record.attendedMinutes:0),0);
    const marked=sessions.filter(s=>s.record && s.record.status!=='unmarked').length;
    return {day,scheduled,attended,marked,count:sessions.length,value:mode==='Scheduled'?scheduled:attended};
  });
  const scale=Math.max(60,...rows.map(r=>r.scheduled));
  const active=rows.find(r=>r.day.date===selected)??rows[0];
  const total=rows.reduce((sum,r)=>sum+r.value,0);
  const format=(min:number)=>Math.floor(min/60)+'h '+min%60+'m';
  return <section className="card skyline" aria-label="Interactive weekly chart">
    <div className="flex-between"><h2><Box size={19}/> Week in 3D</h2><b>{format(total)}</b></div>
    <div className="sky-options">{(['Scheduled','Attended'] as const).map(m=>
      <button key={m} aria-pressed={mode===m} onClick={()=>setMode(m)}>{m}</button>)}</div>
    <div className="city"><div className="blocks">
      {rows.map(({day,value})=>{
        const name=fromISO(day.date).toLocaleDateString(lang,{weekday:'short'});
        return <button key={day.date} aria-pressed={day.date===active.day.date}
          aria-label={day.date+' '+mode+' '+format(value)} onClick={()=>select(day.date)}>
          <span aria-hidden="true" className="tower" style={{height:6+value/scale*91,transform:'rotateX(17deg) rotateY('+angle+'deg)',pointerEvents:'none',filter:value?'none':'brightness(.55)'}}>
            <i/><i/><i/><i/>
          </span>
          <span>{name}</span>
        </button>;
      })}
    </div></div>
    <label className="camera">Rotate<input type="range" min="-28" max="28" value={angle} onChange={e=>rotate(+e.target.value)}/></label>
    <div className="sky-detail" aria-live="polite">
      <div className="flex-between"><strong>{fromISO(active.day.date).toLocaleDateString(lang,{weekday:'long',day:'numeric',month:'short'})}</strong>
      <a href={'#/calendar/'+active.day.date}>Open day <ArrowUpRight size={16}/></a></div>
      <p>{format(active.scheduled)} planned · {format(active.attended)} attended</p>
      <small>{active.day.holidayReason || (active.count?active.marked+' of '+active.count+' classes marked':'No classes')}</small>
    </div>
  </section>;
}
