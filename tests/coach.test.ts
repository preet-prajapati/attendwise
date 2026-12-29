import { it, expect } from 'vitest';
import { dailyBrief, trips, tripLength } from '../src/core/coach';
import type { ProfileData } from '../src/core/db';
import type { ScheduledSession } from '../src/core/types';

const data={config:{workingDays:[1,2,3,4,5]},events:[],cancellations:[],timetable:[],
  subjects:[{id:'d',name:'DBMS'}],policy:{minPercent:75,unitMode:'hours'},
  records:[{status:'present',subjectId:'d',durationMinutes:180,attendedMinutes:180,date:'2026-01-01'}]} as unknown as ProfileData;
const slots=[120,60,60,60].map((durationMinutes,i)=>({date:'2026-01-0'+(i+5),durationMinutes,subjectId:'d'} as ScheduledSession));
it('ranks a shorter missed class ahead of a lab with the same count',()=>{
  const result=trips(data,slots,'2026-01-05','2026-01-08',1);
  expect(result[0].start).toBe('2026-01-06');
  expect(result[0].below).toBe(0);
  expect(result).toHaveLength(3);
});
it('skips exam windows, even if there are no classes',()=>{
  const exams={...data,events:[{kind:'exam',date:'2026-01-06'}]} as ProfileData;
  expect(trips(exams,slots,'2026-01-05','2026-01-08',2).map(t=>t.start)).toEqual(['2026-01-07']);
});
it('warns if there is no way back before term end',()=>{
  expect(trips(data,slots.slice(0,1),'2026-01-05','2026-01-05',1)[0].unreachable).toBe(1);
  expect(trips(data,slots,'2026-01-05','2026-01-05',2)).toEqual([]);
});
it('handles simple English and Hinglish comparison requests',()=>{
  expect(tripLength('Best dates for a 4-day trip?')).toBe(4);
  expect(tripLength('3 din ki chhutti kab lu?')).toBe(3);
  expect(tripLength('can I take a 5-day vacation?')).toBeNull();
});
it('does not create invented marks or warnings in an empty semester',()=>{
  expect(dailyBrief({...data,records:[]},slots,'2026-01-05',100)).toEqual({open:[],sessions:[],priorities:[]});
});