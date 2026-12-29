import { strFromU8, strToU8, zlibSync, unzlibSync } from 'fflate';
import { db, type ProfileData } from './db';
import { todayISO, addDaysISO, fromISO, toISO } from './calendar';
import { uid, type Weekday, type CalendarEventKind } from './types';

type Slot = [string,string,Weekday,number,number,string,string,string];
type Closure = [string,CalendarEventKind];
type Cancel = [string,string,number,number];
export type Schedule = { version:2; group:string; slots:Slot[]; events:Closure[]; cancelled:Cancel[] };
const kinds = ['public_holiday','college_holiday','exam','vacation','special_working_day','weekly_holiday'];
const validDate = (s:string)=>typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && toISO(fromISO(s))===s;
const time = (start:number,end:number)=>Number.isInteger(start)&&Number.isInteger(end)&&start>=0&&end<=1440&&start<end;
const label = (v:string)=>typeof v==='string' && v.length<=100 && !/[\r\n]/.test(v);

export function makeSchedule(data:ProfileData, group:string, today=todayISO()):Schedule {
  const active = data.subjects.filter(s=>!s.archived);
  const slots:Slot[] = [];
  for(const t of data.timetable) {
    const s = active.find(s=>s.id===t.subjectId);
    if(!s || (t.effectiveTo && t.effectiveTo<today) || !data.config.workingDays.includes(t.dayOfWeek)) continue;
    const end = [t.effectiveTo,data.config.termEnd].filter(Boolean).sort()[0] || '';
    if(end && (end<today || end<t.effectiveFrom)) continue;
    slots.push([s.name,s.code||'',t.dayOfWeek,t.startMin,t.endMin,t.effectiveFrom,end,t.label||'']);
  }
  return {version:2,group,slots,
    events:data.events.filter(e=>e.date>=today && kinds.includes(e.kind)).map(e=>[e.date,e.kind]),
    cancelled:data.cancellations.filter(c=>c.date>=today).flatMap<Cancel>(c=>{
      const s = active.find(s=>s.id===c.subjectId);
      if(c.subjectId && !s) return [];
      return [[c.date,s?.code||s?.name||'',c.startMin,c.endMin]];
    })};
}
export function encodeSchedule(s:Schedule) {
  return 'AW2-'+btoa(String.fromCharCode(...zlibSync(strToU8(JSON.stringify(s))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
export function decodeSchedule(input:string):Schedule {
  const code = input.trim().split('#/join/').pop()!;
  if(!/^AW2-[a-zA-Z0-9_-]{5,16000}$/.test(code)) throw Error('Paste a complete AttendWise code or link.');
  const bytes = Uint8Array.from(atob(code.slice(4).replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  const payload = unzlibSync(bytes,{out:new Uint8Array(64001)});
  if(payload.length>=64000) throw Error('Schedule too large.');
  const s:Schedule = JSON.parse(strFromU8(payload));
  if(!s || s.version!==2 || typeof s.group!=='string' || !/^[a-zA-Z0-9-]{8,64}$/.test(s.group) ||
    !Array.isArray(s.slots)||!Array.isArray(s.events)||!Array.isArray(s.cancelled) ||
    s.slots.length>200 || s.events.length>200 || s.cancelled.length>200 ||
    !s.slots.every(([name,code,day,start,end,from,to,room])=>label(name) && name.trim() && label(code) &&
      Number.isInteger(day) && day>=1 && day<=7 && time(start,end) && validDate(from) &&
      (to==='' || (validDate(to) && from<=to)) && label(room)) ||
    !s.events.every(([date,kind])=>validDate(date)&&kinds.includes(kind)) ||
    !s.cancelled.every(([date,name,start,end])=>validDate(date)&&label(name)&&time(start,end)))
      throw Error('Check the shared schedule format.');
  return s;
}

/** Only replace upcoming entries previously joined from this group. */
export async function joinSchedule(profileId:string, shared:Schedule) {
  const today = todayISO();
  const sharedGroup = shared.group;
  await db.transaction('rw',db.tables,async()=>{
    const config = await db.configs.get(profileId);
    if(!config) throw Error('Choose a profile.');
    const subjects = await db.subjects.where('profileId').equals(profileId).toArray();
    const slots = await db.timetable.where('profileId').equals(profileId).toArray();
    const days = new Set(config.workingDays);
    for(const old of slots.filter(t=>t.sharedGroup===sharedGroup)){
      if(old.effectiveFrom>=today) await db.timetable.delete(old.id);
      else if(!old.effectiveTo || old.effectiveTo>=today) await db.timetable.update(old.id,{effectiveTo:addDaysISO(today,-1)});
    }
    await db.events.where('profileId').equals(profileId).filter(e=>e.sharedGroup===sharedGroup && e.date>=today).delete();
    await db.cancellations.where('profileId').equals(profileId).filter(e=>e.sharedGroup===sharedGroup && e.date>=today).delete();
    const find = (name:string,code:string) => subjects.find(s=>!s.archived &&
      (code && s.code ? code.toLowerCase()===s.code.toLowerCase() : s.name.toLowerCase()===name.toLowerCase()));
    for (const [name,code,dayOfWeek,startMin,endMin,from,to,label] of shared.slots) {
      if(to && to<today) continue;
      let subject = find(name,code);
      if(!subject) {
        subject = {id:uid(),profileId,name,code,type:/lab/i.test(name)?'practical':'lecture',color:'#2557c5',
          defaultDurationMinutes:endMin-startMin,archived:false,createdAt:new Date().toISOString()};
        await db.subjects.add(subject);
        subjects.push(subject);
      }
      const effectiveFrom = from<today ? today : from;
      if(slots.some(t=>t.sharedGroup!==sharedGroup && t.subjectId===subject!.id && t.startMin===startMin &&
        t.dayOfWeek===dayOfWeek && (!t.effectiveTo || t.effectiveTo>=effectiveFrom) && (!to || t.effectiveFrom<=to))) continue;
      days.add(dayOfWeek);
      await db.timetable.add({id:uid(),profileId,subjectId:subject.id,sharedGroup,dayOfWeek,startMin,endMin,label,effectiveFrom,effectiveTo:to||undefined});
    }
    for(const [date,kind] of shared.events) if(date>=today)
      await db.events.add({id:uid(),profileId,sharedGroup,date,kind});
    for(const [date,name,startMin,endMin] of shared.cancelled) if(date>=today){
      const sub = name ? find(name,name) : undefined;
      if(name && !sub) continue;
      await db.cancellations.add({id:uid(),profileId,sharedGroup,date,subjectId:sub?.id,startMin,endMin});
    }
    await db.configs.update(profileId,{workingDays:[...days].sort()});
  });
}
