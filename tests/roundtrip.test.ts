import 'fake-indexeddb/auto';
import {it,expect} from 'vitest';
import { db,createProfile, loadProfileData } from '../src/core/db';
import { buildBackup } from '../src/core/export';
import { restoreBackup } from '../src/core/restore';
import { quickMark,undoQuickMark } from '../src/core/quick';
import { expandDaySchedules } from '../src/core/calendar';
import { toCalendarConfig } from '../src/core/db';
import { askAssistant } from '../src/ai/assistant';

it('handles double taps, cancelled days, backup rollback and target-specific recovery',async()=>{
  const p=await createProfile({name:'Test'},{
    policy:{minPercent:75,warningPercent:70,defaulterPercent:60,allowPartial:true,overallMethod:'total_units',unitMode:'sessions',periodLengthMinutes:60},
    config:{workingDays:[1],collegeOpenMin:500,collegeCloseMin:1000,defaultLectureMinutes:60,notificationsEnabled:true}
  });
  const profileId=p.id;
  await db.subjects.add({id:'math',name:'Math',type:'lecture',profileId,color:'blue',archived:false,createdAt:'',defaultDurationMinutes:60});
  await db.timetable.add({id:'t',profileId,subjectId:'math',dayOfWeek:1,startMin:600,endMin:660,effectiveFrom:'2024-01-01'});
  const original=await loadProfileData(profileId);
  const day=expandDaySchedules(toCalendarConfig(original),[],'2024-01-01','2024-01-01')[0];
  const [first,second]=await Promise.all([quickMark(profileId,day.sessions,'present'),quickMark(profileId,day.sessions,'absent')]);
  expect(first.length+second.length).toBe(1);
  expect(await db.records.count()).toBe(1);
  await undoQuickMark([...first,...second]);
  expect(await db.records.count()).toBe(0);
  await quickMark(profileId,day.sessions,'absent');
  await db.events.add({id:'leave',date:day.date,profileId,kind:'medical_leave'});
  const closed=await loadProfileData(profileId);
  expect(closed.records[0].cancelled).toBe(true);
  const backup=buildBackup(closed);
  expect(backup.records[0].cancelled).toBe(false);
  await expect(restoreBackup({...backup,records:[{...backup.records[0],subjectId:'missing'}]})).rejects.toThrow();
  expect(await db.profiles.count()).toBe(1);
  await restoreBackup(backup);
  const other=(await db.profiles.toArray()).find(s=>s.id!==profileId)!;
  const restored=await loadProfileData(other.id);
  expect(restored.records[0].subjectId).toBe(restored.subjects[0].id);
  expect(restored.config.notificationsEnabled).toBe(false);
  await db.events.delete('leave');
  const current=await loadProfileData(profileId);
  const answer=await askAssistant({question:'How many classes must I attend to reach 80%?',profile:current});
  expect(answer.text).toContain('attend the next 4');
});
