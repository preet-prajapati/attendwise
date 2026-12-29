import { addDaysISO, fromISO, isoWeekday, todayISO, expandDaySchedules } from './calendar';
import { toCalendarConfig, type ProfileData } from './db';
import { computeTotals, policyForSubject, recoveryPlan, sessionWeight } from './engine';
import type { ScheduledSession } from './types';

export function horizon(data:ProfileData, today=todayISO()) {
  return data.config.termEnd || addDaysISO(today,120);
}

export function forecastSlots(data:ProfileData, today=todayISO(), now=new Date()) {
  return expandDaySchedules(toCalendarConfig(data),data.records,today,horizon(data,today))
    .flatMap(d=>d.sessions).filter(s=>!s.cancelled && (!s.record || s.record.status==='unmarked')
      && (s.date>today || s.endMin>now.getHours()*60+now.getMinutes()));
}

export function planLeave(data:ProfileData, slots:ScheduledSession[], from:string, to:string, saturdays=false) {
  const skip = (s:ScheduledSession) => s.date>=from && s.date<=to &&
    (!saturdays || isoWeekday(fromISO(s.date))===6);
  return data.subjects.filter(sub=>!sub.archived).flatMap(sub=>{
    const sessions = slots.filter(s=>s.subjectId===sub.id && !s.cancelled);
    const missed = sessions.filter(skip);
    if(!missed.length) return [];
    const p = policyForSubject(sub,data.policy);
    const totals = computeTotals(data.records.filter(r=>r.subjectId===sub.id),p);
    const before = totals.percent;
    let lowest = 100;
    for(const s of sessions) {
      if(s.date>to) break;
      const w = sessionWeight(s.durationMinutes,p);
      totals.conductedUnits += w;
      if(!skip(s)) totals.attendedUnits += w;
      totals.percent = totals.attendedUnits*100/totals.conductedUnits;
      if(skip(s)) lowest = Math.min(lowest,totals.percent);
    }
    const after = totals.percent!;
    const remaining = sessions.filter(s=>s.date>to);
    const recovery = recoveryPlan(totals,remaining,p);
    const dates = remaining.slice(0,recovery.sessionsNeeded.length);
    return [{name:sub.name,id:sub.id,missed,before,after,lowest,threshold:p.minPercent,
      achievable:recovery.achievable,dates}];
  });
}

export function alternative(slots:ScheduledSession[],from:string,to:string,end:string) {
  const count = (a:string,b:string) => slots.filter(s=>!s.cancelled && s.date>=a && s.date<=b).length;
  let best = count(from,to);
  let result: {start:string;finish:string;count:number}|undefined;
  for(let i=1;i<=14;i++) {
    const start = addDaysISO(from,i), finish = addDaysISO(to,i);
    if(finish>end) break;
    const classes = count(start,finish);
    if(classes<best) { best=classes; result={start,finish,count:classes}; }
  }
  return result;
}
