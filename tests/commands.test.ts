import {it,expect} from 'vitest';
import {proposeMarks} from '../src/core/commands';
import {todayISO,isoWeekday} from '../src/core/calendar';
import type {ProfileData} from '../src/core/db';

const day=isoWeekday(new Date());
const profile={profile:{id:'student'},config:{workingDays:[day]},events:[],cancellations:[],records:[],
  subjects:[{id:'a',name:'Applied Math',code:'MA'},{id:'b',name:'DBMS'}],
  timetable:['a','b','b'].map((subjectId,i)=>({subjectId,startMin:540+i*60,endMin:600+i*60,
    effectiveFrom:todayISO(),dayOfWeek:day}))} as unknown as ProfileData;
const now=new Date();now.setHours(11,30,0,0);
it('proposes completed classes only, preserving the exception and all drafts',()=>{
  const q='Mark all completed classes present except DBMS.';
  expect(proposeMarks(q,profile,{},now)).toMatchObject({status:'present',rows:[{subjectId:'a'}]});
  expect(proposeMarks('Mark DBMS absent',profile,{},now)).toMatchObject({status:'absent',rows:[{startMin:600}]});
  expect(typeof proposeMarks(q,profile,{[todayISO()+'|a|540']:true},now)).toBe('string');
  expect(profile.records).toHaveLength(0);
});
it('does not act on ambiguous names, unknown exclusions or chat text',()=>{
  expect(typeof proposeMarks('mark all present except alien',profile,{},now)).toBe('string');
  expect(typeof proposeMarks('mark math present',profile,{},now)).toBe('string');
  expect(proposeMarks('what if I mark all present?',profile,{},now)).toBeNull();
  expect(proposeMarks('mark MA present',profile,{},now)).toMatchObject({rows:[{subjectId:'a'}]});
});