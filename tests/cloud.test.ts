import {it,expect} from 'vitest';
import {seal,openBackup} from '../src/core/cloud';

it('round trips an encrypted student snapshot with a fresh nonce',async()=>{
  const message = JSON.stringify({name:'Sample student', note:'सप्ताह'});
  const pass = 'test backup passphrase';
  const first = await seal(message,pass);
  expect(first).not.toContain('student');
  expect(await openBackup(first,pass)).toBe(message);
  expect(await seal(message,pass)).not.toBe(first);
  await expect(openBackup(first,'wrong passphrase')).rejects.toThrow();
});

import { reconcile } from '../src/core/markSync';
import { remapBackup } from '../src/core/restore';
import type { BackupFile } from '../src/core/export';
const snapshot={app:'attendwise',version:1,profile:{id:'p',name:'Student'},subjects:[{id:'s',name:'Math'}],
  policy:{unitMode:'hours',minPercent:75},config:{workingDays:[1]},timetable:[],cancellations:[],events:[],
  records:[{id:'r',profileId:'p',date:'2026-01-05',subjectId:'s',startMin:540,endMin:600,status:'present',
    attendedMinutes:60,durationMinutes:60,audit:[]}]} as unknown as BackupFile;
it('pairs restored IDs, detects a simultaneous edit and rejects unrelated profiles',()=>{
  const other:BackupFile={...snapshot,...remapBackup(snapshot)};
  const base=reconcile(snapshot,other).values;
  const empty={...other,records:[]};
  const pull=reconcile(empty,snapshot);
  expect(pull.writes[0].subjectId).toBe(other.subjects[0].id);
  expect(pull.writes[0].profileId).toBe(other.profile.id);
  expect(()=>reconcile(empty,snapshot,base)).toThrow(/Conflicting/);
  other.records[0].status='absent';
  other.records[0].attendedMinutes=0;
  expect(reconcile(snapshot,other,base).writes[0].id).toBe('r');
  const partial={...snapshot,records:[{...snapshot.records[0],status:'partial' as const,attendedMinutes:20}]};
  expect(()=>reconcile(partial,other,base)).toThrow(/Conflicting/);
  expect(()=>reconcile({...snapshot,profile:{...snapshot.profile,id:'unexpected'}},other)).toThrow(/same profile/);
});
