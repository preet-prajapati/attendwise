import { predict } from './prediction';
import { addDaysISO } from './calendar';
import type { ProfileData } from './db';
import { computeTotals, policyForSubject, recoveryPlan, sessionWeight } from './engine';
import type { ScheduledSession, Subject } from './types';

export function outlook(data:ProfileData,subject:Subject,slots:ScheduledSession[],today:string,skip:Set<string>){
  const policy=policyForSubject(subject,data.policy);
  const marks=data.records.filter(r=>r.subjectId===subject.id && !r.cancelled && r.status!=='unmarked' && (r.balance || r.date<=today));
  const current=computeTotals(marks,policy);
  const future=slots.filter(s=>!s.cancelled && s.subjectId===subject.id);
  const window=future.filter(s=>s.date<=addDaysISO(today,27));
  const units=window.reduce((sum,s)=>sum+sessionWeight(s.durationMinutes,policy),0);
  const prediction=predict(marks,window,today,policy);
  const estimate=prediction.expected===null ? null :
    (100*current.attendedUnits+units*prediction.expected)/(current.conductedUnits+units);
  const target=policy.minPercent;
  // Hold the four-week denominator fixed. A class is essential if losing it
  // alone makes the target unreachable even with perfect attendance otherwise.
  const denominator=current.conductedUnits+units;
  const needed=Math.max(0,denominator*target/100-current.attendedUnits);
  const missedUnits=window.reduce((sum,s)=>sum+(skip.has(s.id)?sessionWeight(s.durationMinutes,policy):0),0);
  const best=units?100*(current.attendedUnits+units-missedUnits)/denominator:null;
  const essential=window.filter(s=>units+1e-9>=needed && units-sessionWeight(s.durationMinutes,policy)+1e-9<needed);
  const goal={needed,units,best,essential,mode:policy.unitMode,partial:policy.allowPartial,missedUnits,
    required:units?100*needed/units:null};
  // Simulate only through the last selected absence, then find the first recovery.
  const last=window.reduce((index,s,i)=>skip.has(s.id)?i:index,-1);
  const after={...current};
  let low=100;
  for(const s of window.slice(0,last+1)){
    const weight=sessionWeight(s.durationMinutes,policy);
    after.conductedUnits+=weight;
    if(!skip.has(s.id)) after.attendedUnits+=weight;
    after.percent=100*after.attendedUnits/after.conductedUnits;
    low=Math.min(low,after.percent);
  }
  const remaining=future.slice(last+1);
  const plan=recoveryPlan(after,remaining,policy);
  const recovery=remaining.slice(0,plan.sessionsNeeded.length);
  let conducted=current.conductedUnits,buffer=0;
  for(const s of window){
    conducted+=sessionWeight(s.durationMinutes,policy);
    if(100*current.attendedUnits/conducted+1e-9<target) break;
    buffer++;
  }
  return {window,goal,estimate,prediction,sample:prediction.sample,current:current.percent,after:after.percent,
    target,buffer,low:last<0?null:low,recovery,possible:plan.achievable};
}
