import {addDaysISO,expandDaySchedules} from './calendar';
import {toCalendarConfig,type ProfileData} from './db';
import {computeTotals,policyForSubject,sessionWeight} from './engine';
import type {outlook} from './outlook';
import type {CalendarConfig,ScheduledSession,Subject} from './types';

export function impact(data:ProfileData,sub:Subject,r:ReturnType<typeof outlook>,today:string,minute:number){
  const start=addDaysISO(today,-41),end=addDaysISO(today,27);
  const p=policyForSubject(sub,data.policy);
  const rows=data.records.filter(x=>x.subjectId===sub.id && (x.balance || x.date<=today));
  const total=computeTotals(rows,p);
  const partial=rows.filter(x=>!x.cancelled && !x.balance && x.status==='partial' && x.date>=start);
  const partialTotals=computeTotals(partial,p);
  const calendar={...toCalendarConfig(data),timetable:data.timetable.filter(x=>x.subjectId===sub.id)};
  const open=(s:ScheduledSession)=>!s.cancelled && (!s.record || s.record.status==='unmarked');
  const pending=expandDaySchedules(calendar,rows,start,today).flatMap(d=>d.sessions)
    .filter(s=>open(s) && (s.date<today || s.endMin<=minute));
  const weight=(s:ScheduledSession)=>sessionWeight(s.durationMinutes,p);
  const sum=(slots:ScheduledSession[])=>slots.reduce((a,s)=>a+weight(s),0);
  const unresolved=sum(pending);
  const upcoming=(c:CalendarConfig)=>expandDaySchedules(c,data.records,today,end).flatMap(d=>d.sessions)
    .filter(s=>open(s) && (s.date>today || s.endMin>minute));
  const regular={...calendar,events:[],cancellations:[]};
  const template=upcoming(regular);
  const frozen=upcoming({...regular,timetable:regular.timetable
    .filter(t=>t.effectiveFrom<=today && (!t.effectiveTo || t.effectiveTo>=today))
    .map(t=>({...t,effectiveTo:undefined}))});
  const adjusted=upcoming({...calendar,cancellations:[]});
  function forecast(slots:ScheduledSession[],missing?:number){
    if(r.sample<3)return null;
    const expected=slots.reduce((a,s)=>a+weight(s)*r.prediction.expectedOn(s.date)!,0);
    const conducted=total.conductedUnits+sum(slots)+(missing===undefined?0:unresolved);
    return conducted?(100*total.attendedUnits+expected+(missing??0)*unresolved)/conducted:null;
  }
  const steps=[['Today’s timetable repeated',frozen],['With scheduled changes',template],
    ['With holidays and special days',adjusted],['After cancellations',r.window]] as const;
  const diff=(a:ScheduledSession[],b:ScheduledSession[])=>a.filter(x=>!b.some(y=>x.id===y.id && x.endMin===y.endMin));
  return {pending,low:forecast(r.window,0),high:forecast(r.window,100),
    partial:partial.length,credit:partialTotals.attendedUnits,possible:partialTotals.conductedUnits,mode:p.unitMode,
    steps:steps.map(([label,slots],i)=>({label,count:slots.length,minutes:slots.reduce((a,s)=>a+s.durationMinutes,0),
      estimate:forecast(slots),added:i?diff(slots,steps[i-1][1]):[],removed:i?diff(steps[i-1][1],slots):[]}))};
}
