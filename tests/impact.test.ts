import {it,expect} from 'vitest';
import {impact} from '../src/core/impact';
import {outlook} from '../src/core/outlook';
import {forecastSlots} from '../src/core/planner';
import type {ProfileData} from '../src/core/db';

it('accounts for a new lab, a holiday, a cancellation, partial credit and unresolved marks',()=>{
  const data={
    subjects:[{id:'a',name:'Math'}],policy:{unitMode:'hours',minPercent:75},
    config:{workingDays:[1,2],termEnd:'2026-02-01'},
    timetable:[{dayOfWeek:1,subjectId:'a',startMin:540,endMin:600,effectiveFrom:'2025-12-08'},
      {dayOfWeek:2,subjectId:'a',startMin:540,endMin:660,effectiveFrom:'2026-01-13'}],
    events:[{date:'2026-01-12',kind:'public_holiday'}],
    cancellations:[{date:'2026-01-20',subjectId:'a',startMin:540,endMin:660}],
    records:['08','15','22'].map((d,i)=>({subjectId:'a',date:'2025-12-'+d,startMin:540,endMin:600,
      durationMinutes:60,attendedMinutes:i?60:30,status:i?'present':'partial'}))
  } as unknown as ProfileData;
  const today='2026-01-05';
  const slots=forecastSlots(data,today,new Date(2026,0,5,8));
  const r=outlook(data,data.subjects[0],slots,today,new Set());
  const info=impact(data,data.subjects[0],r,today,480);
  expect(info.steps.map(x=>x.count)).toEqual([4,7,6,5]);
  expect(info.steps.map(x=>x.minutes)).toEqual([240,600,540,420]);
  expect(info.partial).toBe(1);
  expect(info.credit).toBe(.5);
  expect(info.pending.map(x=>x.date)).toEqual(['2025-12-29']);
  expect(info.low!).toBeLessThan(r.estimate!);
  expect(info.high!).toBeGreaterThan(r.estimate!);
  expect(info.steps[3].estimate).toBeCloseTo(r.estimate!);
});
