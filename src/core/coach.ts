import type { ProfileData } from './db';
import { addDaysISO, expandDaySchedules } from './calendar';
import { toCalendarConfig } from './db';
import { policyForSubject, computeTotals, recoveryPlan } from './engine';
import { horizon, planLeave } from './planner';
import type { ScheduledSession } from './types';

/** Compare equal-length windows, preferring recoverable, above-target schedules. */
export function trips(data:ProfileData, slots:ScheduledSession[], earliest:string, latest:string, length:number) {
  if(!Number.isInteger(length)||length<1||length>31) return [];
  const results=[];
  for(let i=0;i<31;i++){
    const start=addDaysISO(earliest,i),finish=addDaysISO(start,length-1);
    if(finish>latest) break;
    if(data.events.some(e=>e.kind==='exam'&&e.date>=start&&e.date<=finish)) continue;
    const rows=planLeave(data,slots,start,finish);
    const missed=rows.flatMap(r=>r.missed);
    results.push({start,finish,missed:missed.length,
      minutes:missed.reduce((sum,s)=>sum+s.durationMinutes,0),
      below:rows.filter(r=>r.lowest+1e-9<r.threshold).length,
      unreachable:rows.filter(r=>!r.achievable).length,
      recovery:rows.reduce((sum,r)=>sum+r.dates.length,0)});
  }
  return results.sort((a,b)=>a.unreachable-b.unreachable || a.below-b.below ||
    a.recovery-b.recovery || a.minutes-b.minutes || a.missed-b.missed || a.start.localeCompare(b.start)).slice(0,3);
}

export function dailyBrief(data:ProfileData, slots:ScheduledSession[], today:string, minute:number) {
  const week=expandDaySchedules(toCalendarConfig(data),data.records,addDaysISO(today,-6),today);
  const open=week.flatMap(d=>d.sessions).filter(s=>!s.cancelled && !s.record &&
    (s.date<today || s.endMin<=minute));
  const sessions=week[6].sessions.filter(s=>!s.cancelled);
  const priorities=data.subjects.filter(s=>!s.archived).flatMap(sub=>{
    const policy=policyForSubject(sub,data.policy);
    const totals=computeTotals(data.records.filter(r=>r.subjectId===sub.id),policy);
    if(totals.percent===null || totals.percent+1e-9>=policy.minPercent) return [];
    const next=slots.filter(s=>s.subjectId===sub.id);
    const plan=recoveryPlan(totals,next,policy);
    const n=plan.sessionsNeeded.length;
    return [{id:sub.id,today:next.some(s=>s.date===today),gap:policy.minPercent-totals.percent,
      text:sub.name+' · '+totals.percent.toFixed(1)+'% → '+policy.minPercent+'%. '+
      (plan.achievable && n?'Attend the next '+n+' by '+next[n-1].date+'.':
      'Target out of reach on the current schedule through '+horizon(data,today)+'.')}];
  }).sort((a,b)=>Number(b.today)-Number(a.today)||b.gap-a.gap);
  return {open,sessions,priorities};
}

export function tripLength(q:string){
  const match=q.match(/\b(\d+)\s*[- ]?(?:days?|din)(?:\s+(?:ki|ka|ke))?\s+(?:trip|break|vacation|leave|chhutti)\b/i);
  return match && /best|suggest|recommend|when|least|kab|dates|trip/i.test(q)?Number(match[1]):null;
}
