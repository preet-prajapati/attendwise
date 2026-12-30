import {it,expect} from 'vitest';
import {predict} from '../src/core/prediction';
import {addDaysISO} from '../src/core/calendar';
import type {AttendanceRecord,Policy} from '../src/core/types';
const policy={unitMode:'hours',periodLengthMinutes:60} as Policy;
const day=(i:number)=>addDaysISO('2026-01-05',i);
function mark(i:number,minutes:number){
  return {date:day(i),durationMinutes:60,attendedMinutes:minutes,status:minutes===60?'present':minutes?'partial':'absent'} as AttendanceRecord;
}

it('does not train on future, cancelled, missing or imported observations',()=>{
  const rows=[mark(1,60),mark(3,30),mark(7,0),{...mark(4,0),cancelled:true},
    {...mark(2,60),balance:{through:day(2),conducted:1,attended:1}}];
  const result=predict(rows,[mark(7,0)],day(6),policy);
  expect(result.sample).toBe(2);
  expect(result.expected).toBeNull();
  const valid=predict([...rows,mark(5,0)],[mark(7,0)],day(6),policy);
  expect(valid.expected).toBe(50);
  expect(valid.weeks).toBe(0);
});

it('compares four-week forward errors on synthetic semesters with missing marks',()=>{
  for(const missing of [0,20,40]){
    let baseline=0,adaptive=0,n=0,baseFour=0,modelFour=0;
    for(let seed=0;seed<12;seed++){
      // Three classes each week. Monday attendance is lower than Wed/Fri.
      const semester=Array.from({length:16},(_,w)=>[0,2,4].map(d=>mark(7*w+d,d?60:0))).flat();
      const observed=semester.slice(0,36).filter((_,i)=>(i*37+seed*13)%100>=missing);
      const held=semester.slice(36);
      const result=predict(observed,held,day(83),policy);
      expect(result.expected).not.toBeNull();
      const truth=held.reduce((a,r)=>a+r.attendedMinutes,0)*100/(held.length*60);
      baseFour+=Math.abs(result.baseline!-truth);
      modelFour+=Math.abs(result.expected!-truth);
      for(const row of held){
        const actual=row.attendedMinutes*100/60;
        baseline+=Math.abs(result.baseline!-actual);
        adaptive+=Math.abs(result.expectedOn(row.date)!-actual);
        n++;
      }
    }
    console.log('Synthetic weekday semester',missing,'percent masked, MAE in points',baseline/n,adaptive/n,'four-week MAE',baseFour/12,modelFour/12);
    expect(adaptive).toBeLessThanOrEqual(baseline);
  }
});
it('uses weekday history when weekday mix changes, with a baseline for steady attendance',()=>{
  const rows=Array.from({length:12},(_,i)=>mark(7*i+(i%2?2:0),i%2?60:0));
  const r=predict(rows,[mark(84,0)],day(83),policy);
  expect(r.weeks).toBe(8);
  expect(r.model).toBe('Weekday pattern');
  expect(r.expected!).toBeLessThan(r.baseline!);
  expect(predict(rows.map((_,i)=>mark(7*i,60)),[mark(84,0)],day(83),policy).model).toBe('Six weeks');
});
