import 'fake-indexeddb/auto';
import {it,expect,vi} from 'vitest';
import {createProfile,loadProfileData,db,saveRecord} from '../src/core/db';
import {restoreBackup} from '../src/core/restore';
import {buildBackup} from '../src/core/export';

it('exchanges distinct marks between a restored device and encrypted cloud copy',async()=>{
  vi.stubEnv('VITE_SUPABASE_URL','https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY','sb_publishable_test');
  const events=Object.assign(new EventTarget(),{setTimeout,clearTimeout,alert:vi.fn()});
  vi.stubGlobal('window',events);
  vi.stubGlobal('document',{hidden:false});
  vi.stubGlobal('navigator',{onLine:true});
  let row={payload:'',revision:''};
  vi.stubGlobal('fetch',vi.fn(async(url:string,opts:RequestInit)=>{
    if(url.endsWith('/verify')) return Response.json({access_token:'test'});
    if(opts.method==='PATCH')expect(url).toContain('revision=eq.'+row.revision);
    if(opts.body)row=JSON.parse(String(opts.body));
    return Response.json([row]);
  }));
  const service=await import('../src/core/cloud');
  try{
    const p=await createProfile({name:'Student'},{
      policy:{minPercent:75,warningPercent:70,defaulterPercent:60,allowPartial:true,overallMethod:'total_units',unitMode:'sessions',periodLengthMinutes:60},
      config:{workingDays:[1],collegeOpenMin:500,collegeCloseMin:1000,defaultLectureMinutes:60,notificationsEnabled:false}
    });
    await db.subjects.add({id:'m',name:'Math',type:'lecture',profileId:p.id,color:'blue',archived:false,createdAt:'',defaultDurationMinutes:60});
    await restoreBackup(buildBackup(await loadProfileData(p.id)));
    const copy=(await db.profiles.toArray()).find(x=>x.id!==p.id)!;
    const mark={startMin:600,endMin:660,status:'present' as const,cancelled:false,subjectNameSnapshot:'Math',durationMinutes:60,attendedMinutes:60};
    await saveRecord(p.id,{...mark,profileId:p.id,subjectId:'m',date:'2026-01-05'});
    const other=await loadProfileData(copy.id);
    await saveRecord(copy.id,{...mark,profileId:copy.id,subjectId:other.subjects[0].id,date:'2026-01-12'});
    await service.verify('test@example.com','123456');
    const pass='sample passphrase';
    await service.upload(await loadProfileData(p.id),pass,null);
    const refreshed=vi.fn();
    events.addEventListener('backup-saved',refreshed);
    service.startSync(copy.id,pass,async()=>{});
    await vi.waitFor(()=>expect(refreshed).toHaveBeenCalled(),{timeout:10000});
    expect(events.alert).not.toHaveBeenCalled();
    expect((await loadProfileData(copy.id)).records).toHaveLength(2);
    expect(row.payload).not.toContain('Math');
    const result=JSON.parse(await service.openBackup(row.payload,pass));
    expect(result.records).toHaveLength(2);
    expect(result.records.every((r:{subjectId:string})=>r.subjectId==='m')).toBe(true);
  }finally{
    service.signOut();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
},15000);
