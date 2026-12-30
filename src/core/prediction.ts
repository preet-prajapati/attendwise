import {addDaysISO,fromISO} from './calendar';
import {computeTotals,sessionWeight} from './engine';
import type {AttendanceRecord,Policy} from './types';

export const models=['Six weeks','Recent fortnight','Weekday pattern'] as const;
type Model=typeof models[number];
type Slot={date:string;durationMinutes:number};
const weekday=(date:string)=>fromISO(date).getDay();

function train(rows:AttendanceRecord[],end:string,p:Policy){
  const start=addDaysISO(end,-41),short=addDaysISO(end,-13);
  const history=rows.filter(r=>r.date>=start && r.date<=end);
  const all=computeTotals(history,p);
  const recent=computeTotals(history.filter(r=>r.date>=short),p);
  const days=Array.from({length:7},(_,i)=>computeTotals(history.filter(r=>weekday(r.date)===i),p));
  return {sample:all.sessionsMarked,rate(model:Model,date:string){
    const base=all.percent??0;
    if(model==='Six weeks')return base;
    const group=model==='Recent fortnight'?recent:days[weekday(date)];
    // Shrink sparse groups toward the overall six-week rate.
    const n=group.sessionsMarked;
    return (n*(group.percent??base)+3*base)/(n+3);
  }};
}

export function predict(rows:AttendanceRecord[],slots:Slot[],end:string,p:Policy){
  const past=rows.filter(r=>!r.balance && !r.cancelled && r.status!=='unmarked' && r.date<=end);
  const fit=train(past,end,p);
  const errors=models.map(()=>0);
  let weeks=0;
  function rate(model:Model,trained:ReturnType<typeof train>,list:Slot[]){
    let attended=0,weight=0;
    for(const s of list){
      const w=sessionWeight(s.durationMinutes,p);
      weight+=w;attended+=w*trained.rate(model,s.date);
    }
    return weight?attended/weight:null;
  }
  // Each held-out week sees only observations up to its preceding day.
  for(let i=0;i<8;i++){
    const last=addDaysISO(end,-7*i),cut=addDaysISO(last,-7);
    const held=past.filter(r=>r.date>cut && r.date<=last);
    const actual=computeTotals(held,p).percent;
    if(actual===null)continue;
    const trained=train(past,cut,p);
    if(trained.sample<3)continue;
    weeks++;
    models.forEach((model,j)=>{errors[j]+=Math.abs(actual-rate(model,trained,held)!);});
  }
  const scores=models.map((model,i)=>({model,error:weeks?errors[i]/weeks:null}));
  let best=0;
  if(weeks>=4){
    const winner=errors.indexOf(Math.min(...errors));
    if(errors[0]-errors[winner]>=weeks)best=winner;
  }
  const model=models[best];
  const ready=fit.sample>=3;
  return {weeks,scores,model,sample:fit.sample,
    expected:ready?rate(model,fit,slots):null,
    baseline:ready?rate(models[0],fit,slots):null,
    expectedOn:(date:string)=>ready?fit.rate(model,date):null};
}
