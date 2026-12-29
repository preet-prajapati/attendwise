import 'fake-indexeddb/auto';
import {it,expect} from 'vitest';
import {createProfile,loadProfileData,db} from '../src/core/db';
import {makeSchedule,decodeSchedule,encodeSchedule,joinSchedule} from '../src/core/sharing';

it('shares only allowlisted fields and handles a repeated update',async()=>{
  const profile = await createProfile({name:'Private student'},{
    policy:{minPercent:75,warningPercent:70,defaulterPercent:60,allowPartial:true,overallMethod:'total_units',unitMode:'sessions',periodLengthMinutes:60},
    config:{workingDays:[1],collegeOpenMin:500,collegeCloseMin:1000,defaultLectureMinutes:60,notificationsEnabled:false}
  });
  const d = await loadProfileData(profile.id);
  d.subjects.push({id:'s',name:'Math',type:'lecture',teacher:'Private teacher',profileId:profile.id,color:'blue',archived:false,createdAt:'',defaultDurationMinutes:60});
  d.timetable.push({id:'t',profileId:profile.id,subjectId:'s',dayOfWeek:1,startMin:600,endMin:660,effectiveFrom:'2024-01-01'});
  const decoded = decodeSchedule(encodeSchedule(makeSchedule(d,'test-group')));
  expect(JSON.stringify(decoded)).not.toContain('Private');
  expect(JSON.stringify(decoded)).not.toContain(profile.id);
  await joinSchedule(profile.id,decoded);
  await joinSchedule(profile.id,decoded);
  expect(await db.timetable.count()).toBe(1);
  expect(await db.subjects.count()).toBe(1);
  expect(()=>decodeSchedule('AW2-bad')).toThrow();
});
