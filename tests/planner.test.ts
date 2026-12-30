import { it, expect } from 'vitest';
import { planLeave, alternative } from '../src/core/planner';
import type { ProfileData } from '../src/core/db';
import type { ScheduledSession } from '../src/core/types';

const data = { subjects:[{id:'DB',name:'DBMS'}], policy:{unitMode:'hours',minPercent:75},
  records:[{subjectId:'DB',durationMinutes:180,status:'present',attendedMinutes:180}]
} as unknown as ProfileData;
const slots = [120,60,60,60].map((durationMinutes,i)=>({
  date:'2025-01-0'+(i+1),durationMinutes,subjectId:'DB',
} as ScheduledSession));

it('includes the duration of the missed lab and computes an actual recovery date',()=>{
  const [r] = planLeave(data,slots,'2025-01-01','2025-01-01');
  expect(r.after).toBe(60);
  expect(r.dates.map(s=>s.date)).toEqual(['2025-01-02','2025-01-03','2025-01-04']);
  expect(r.achievable).toBe(true);
  expect(planLeave(data,slots.slice(0,3),'2025-01-01','2025-01-01')[0].achievable).toBe(false);
});
it('finds a same-length alternative and respects end of term',()=>{
  expect(alternative(slots,'2025-01-01','2025-01-02','2025-01-06')?.count).toBe(0);
  expect(alternative(slots,'2025-01-01','2025-01-02','2025-01-04')).toBeUndefined();
});

import { outlook } from '../src/core/outlook';
it('uses recent weighted marks and shows recovery after a selected lab',()=>{
  const schedule=slots.map((s,i)=>({...s,id:String(i)}));
  const profile={...data,records:[1,2,3].map(()=>({...data.records[0],date:'2024-12-30',attendedMinutes:60,durationMinutes:60}))};
  const r=outlook(profile,data.subjects[0],schedule,'2025-01-01',new Set(['0']));
  expect(r.estimate).toBe(100);
  expect(r.buffer).toBe(0);
  expect(r.low).toBe(60);
  expect(r.recovery.map(s=>s.id)).toEqual(['1','2','3']);
  expect(outlook(data,data.subjects[0],schedule,'2025-01-01',new Set()).estimate).toBeNull();
});
