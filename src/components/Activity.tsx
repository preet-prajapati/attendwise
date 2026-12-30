import { useState } from 'react';
import { Award, ChevronLeft, ChevronRight, Flame, FlaskConical, Sunrise, Trophy, Zap } from 'lucide-react';
import type { ProfileData } from '../state';
import { addDaysISO, fromISO, todayISO, weekStartOf } from '../core/calendar';
import { computeStreaks } from '../core/streaks';
import { fmtTime } from './ui';

function dated(data:ProfileData) {
  const today=todayISO();
  return data.records.filter(r=>!r.balance && !r.cancelled && r.status!=='unmarked' && r.date<=today);
}

export function Heatmap({data}:{data:ProfileData}) {
  const today=todayISO();
  const [date,select]=useState(today);
  const [offset,shift]=useState(0);
  const [subject,filter]=useState('');
  const start=addDaysISO(weekStartOf(today),offset-63);
  const byDate=new Map<string,ProfileData['records']>();
  for(const r of dated(data)){
    if(subject && subject!==r.subjectId) continue;
    if(!byDate.has(r.date)) byDate.set(r.date,[]);
    byDate.get(r.date)!.push(r);
  }
  function move(n:number){
    shift(offset+n);
    const next=addDaysISO(date,n);
    select(next>today?today:next);
  }
  const label=(d:string)=>fromISO(d).toLocaleDateString(undefined,{month:'short',day:'numeric'});
  const rows=byDate.get(date)||[];
  return <section className="card">
    <div className="flex-between"><h2>Attendance heatmap</h2>
      <button className="tiny-link" onClick={()=>{shift(0);select(today)}}>Today</button></div>
    <label className="field"><select aria-label="Heatmap subject" value={subject} onChange={e=>filter(e.target.value)}>
      <option value="">All subjects</option>{data.subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select></label>
    <div className="flex-between">
      <button className="round" aria-label="Previous ten weeks" onClick={()=>move(-70)}><ChevronLeft/></button>
      <b>{label(start)} – {label(addDaysISO(start,69))}</b>
      <button className="round" aria-label="Next ten weeks" disabled={!offset} onClick={()=>move(70)}><ChevronRight/></button>
    </div>
    <div className="heat">{Array.from('MTWTFSS',(day,i)=><small key={i}>{day}</small>)}
      {Array.from({length:70},(_,i)=>{
        const iso=addDaysISO(start,i), list=byDate.get(iso)||[];
        const level=!list.length?'No marks':list.every(r=>r.status==='present')?'Full':list.every(r=>r.status==='absent')?'Missed':'Mixed';
        return <button key={iso} aria-label={iso+' '+level} data-level={level} disabled={iso>today}
          aria-pressed={iso===date} onClick={()=>select(iso)}/>;
      })}
    </div>
    <div className="heat-key">{['No marks','Missed','Mixed','Full'].map(l=><span key={l}><i data-level={l}/>{l}</span>)}</div>
    <div className="flex-between"><b>{date}</b><a className="tiny-link" href={'#/calendar/'+date}>Open day ↗</a></div>
    {!rows.length && <p className="hint">No dated marks here. Imported totals are excluded.</p>}
    {rows.sort((a,b)=>a.startMin-b.startMin).map(r=><p className="small" key={r.id}>{fmtTime(r.startMin)} · {r.subjectNameSnapshot} · <b>{r.status}</b></p>)}
  </section>;
}

export function Awards({data}:{data:ProfileData}) {
  const [active,pick]=useState(0);
  const marks=dated(data);
  const full=marks.filter(r=>r.status==='present');
  const labs=new Set(data.subjects.filter(s=>s.type==='practical').map(s=>s.id));
  const badges=[
    {name:'First step',Icon:Award,count:full.length,target:1,goal:'Attend your first full class'},
    {name:'Early bird',Icon:Sunrise,count:full.filter(r=>r.startMin<600).length,target:3,goal:'Attend three full classes starting before 10 am'},
    {name:'On fire',Icon:Flame,count:computeStreaks(marks,todayISO()).longest,target:5,goal:'Build a five-day streak'},
    {name:'Lab pro',Icon:FlaskConical,count:full.filter(r=>labs.has(r.subjectId)).length,target:5,goal:'Attend five full practicals'},
    {name:'Momentum',Icon:Zap,count:full.length,target:25,goal:'Attend 25 full classes'},
    {name:'Century',Icon:Trophy,count:full.length,target:100,goal:'Attend 100 full classes'}
  ];
  const current=badges[active];
  return <section className="card">
    <div className="flex-between"><h2>Achievements</h2><b>{badges.filter(b=>b.count>=b.target).length} / 6</b></div>
    <div className="medals">{badges.map(({name,Icon,count,target},i)=>{
      const earned=count>=target;
      return <button key={name+earned} className={earned?'earned':''} aria-pressed={active===i} onClick={()=>pick(i)}>
        <span><Icon/></span>{name}<small>{earned?'Unlocked':count+' / '+target}</small>
      </button>;
    })}</div>
    <div key={active} className="award-detail" role="status"><b>{current.name}</b> · {current.goal}
      <progress aria-label={current.name} max={current.target} value={Math.min(current.count,current.target)}/></div>
  </section>;
}
