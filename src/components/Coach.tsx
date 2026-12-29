import { useMemo, useState } from 'react';
import { ArrowUpRight, ChevronDown, Compass, CalendarRange } from 'lucide-react';
import { addDaysISO, fromISO, todayISO } from '../core/calendar';
import { dailyBrief, trips } from '../core/coach';
import type { ProfileData } from '../core/db';
import type { ScheduledSession } from '../core/types';

type Props={data:ProfileData;slots:ScheduledSession[]};
export function Briefing({data,slots,minute}:Props & {minute:number}){
  const today=todayISO();
  const {open,sessions,priorities}=dailyBrief(data,slots,today,minute);
  const [expanded,setExpanded]=useState(false);
  const title=open.length?open.length+' to review':priorities.length?priorities.length+' at risk':'Daily brief';
  return <>
    <button className="brief-btn" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
      <Compass size={17}/>{title}<ChevronDown size={16}/>
    </button>
    {expanded && <div className="brief-body">
      <strong>Daily briefing</strong>
      <p>{sessions.length} scheduled today · {slots.filter(s=>s.date===today).length} ongoing or upcoming</p>
      {open.length>0 && <a href={'#/calendar/'+open[0].date}>Review {open.length} unmarked from the last 7 days, starting {open[0].date} <ArrowUpRight size={15}/></a>}
      {priorities.map(p=><a key={p.id} href={'#/subjects/'+p.id}>{p.text} <ArrowUpRight size={15}/></a>)}
      {!priorities.length && <p>{data.records.length?'No tracked subject below target.':'Mark a class or import totals to see recovery advice.'}</p>}
      <a href="#/analytics/leave">Find dates for a break <ArrowUpRight size={15}/></a>
    </div>}
  </>;
}

export function TripFinder({data,slots,end,choose}:Props & {end:string;choose:(a:string,b:string)=>void}){
  const [length,setLength]=useState(3);
  const first=addDaysISO(todayISO(),1);
  const [start,setStart]=useState(first);
  const [show,setShow]=useState(false);
  const results=useMemo(()=>show && start>=first && start<=end?trips(data,slots,start,end,length):[],[data,slots,start,end,length,show,first]);
  const fmt=(s:string)=>fromISO(s).toLocaleDateString(undefined,{day:'numeric',month:'short'});
  return <div className="trip-finder">
    <button className="brief-btn" aria-expanded={show} onClick={()=>setShow(!show)}><CalendarRange size={18}/>Find the best dates<ChevronDown size={17}/></button>
    {show && <>
      <p>Compare up to 31 start dates. Recorded exams are excluded. Recovery and subject targets come before missed minutes.</p>
      <label className="field"><span>Earliest departure</span><input type="date" min={first} max={end} value={start} onChange={e=>setStart(e.target.value)}/></label>
      <label className="field"><span>Break length · {length} {length===1?'day':'days'}</span>
        <input type="range" min={1} max={31} value={length} onChange={e=>setLength(+e.target.value)}/>
      </label>
      {!results.length && <p>No matching dates. Check the semester end and exam dates.</p>}
      {results.map(r=><button className="trip-option" key={r.start} onClick={()=>{choose(r.start,r.finish);setShow(false);}}>
        <strong>{fmt(r.start)} – {fmt(r.finish)} <ArrowUpRight size={16}/></strong>
        <span>{r.missed} missed · {r.minutes} min · {r.below} affected subjects below target</span>
        {r.unreachable>0 && <span className="defaulter">{r.unreachable} cannot recover by semester end</span>}
      </button>)}
      <p>Pick a date range to review. Check your timetable for missing classes before booking.</p>
    </>}
  </div>;
}
