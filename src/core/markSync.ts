import type { BackupFile } from './export';
import { uid, type AttendanceRecord } from './types';
import { remapBackup } from './restore';

const conflict='Conflicting attendance changes. Review the cloud copy as a separate profile before resuming.';
const mismatch='Use the same profile and timetable on both devices. Restore a fresh backup to pair them.';
type Base=Map<string,string>;
function index(file:BackupFile){
  const subjects=new Map(file.subjects.map(s=>[s.id,s.syncId||s.id]));
  if(new Set(subjects.values()).size!==subjects.size) throw Error(mismatch);
  const rows=new Map<string,AttendanceRecord>();
  const values:Base=new Map();
  for(const r of file.records){
    const subject=subjects.get(r.subjectId);
    if(!subject || r.balance) throw Error(mismatch);
    const key=JSON.stringify([subject,r.date,r.startMin]);
    if(rows.has(key)) throw Error(conflict);
    rows.set(key,r);
    values.set(key,JSON.stringify([r.endMin,r.durationMinutes,r.status,r.attendedMinutes,r.cancelled]));
  }
  const timetable=file.timetable.map(t=>JSON.stringify([subjects.get(t.subjectId),t.dayOfWeek,t.startMin,t.endMin,t.effectiveFrom,t.effectiveTo])).sort();
  const signature=JSON.stringify([file.profile.syncId||file.profile.id,[...subjects.values()].sort(),timetable]);
  return {rows,values,signature};
}

export function reconcile(local:BackupFile,remote:BackupFile,base?:Base){
  remapBackup(remote);
  const a=index(local),b=index(remote);
  if(a.signature!==b.signature) throw Error(mismatch);
  const writes:AttendanceRecord[]=[];
  let push=false;
  const values=new Map(a.values);
  for(const key of new Set([...a.rows.keys(),...b.rows.keys(),...(base?.keys()||[])])){
    const x=a.values.get(key),y=b.values.get(key),old=base?.get(key);
    if(x===y) continue;
    if(old && (!x||!y)) throw Error(conflict);
    if(x!==old && y!==old) throw Error(conflict);
    if(x!==old){push=true;continue;}
    const row=b.rows.get(key)!;
    const subject=remote.subjects.find(s=>s.id===row.subjectId)!;
    const match=local.subjects.find(s=>(s.syncId||s.id)===(subject.syncId||subject.id))!;
    writes.push({...row,id:a.rows.get(key)?.id||uid(),profileId:local.profile.id,subjectId:match.id});
    values.set(key,y!);
  }
  return {writes,push,values};
}
