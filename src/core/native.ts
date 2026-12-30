import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications';
import { addDaysISO, expandDaySchedules, fromISO, isoWeekday, todayISO } from './calendar';
import { db, getActiveProfileId, loadProfileData, toCalendarConfig, type ProfileData } from './db';
import { completed, quickMark } from './quick';
import { uid } from './types';
import { overallAttendance } from './engine';

export const android = Capacitor.getPlatform() === 'android';
const widget = registerPlugin<{ update(options:{summary:string;slots:string}):Promise<void> }>('AttendanceWidget');
const key = 'attendwise.actions';
const reminders = LocalNotifications;
interface Action { pid:string; session:string; date:string; end:number; }
type Actions = Record<string,Action>;
function actions():Actions {
  return JSON.parse(localStorage.getItem(key) || '{}');
}

export async function nativePermission(request=false) {
  return (await (request ? reminders.requestPermissions() : reminders.checkPermissions())).display === 'granted';
}
export async function nativeTest() {
  await reminders.schedule({notifications:[{id:7,title:'AttendWise',body:'Class reminders are enabled.'}]});
}

export function listenNative(reload:()=>Promise<void>) {
  if(!android) return;
  const listener = reminders.addListener('localNotificationActionPerformed', async event => {
    const action = event.actionId;
    if(!['present','absent','cancel'].includes(action)) { window.location.hash='#/'; return; }
    const token = event.notification.extra?.token;
    const saved = actions();
    const item = saved[token];
    if(!item || item.pid!==getActiveProfileId()) return;
    try {
      const data = await loadProfileData(item.pid);
      const day = expandDaySchedules(toCalendarConfig(data),data.records,item.date,item.date)[0];
      const s = day.sessions.find(x=>x.id===item.session && x.endMin===item.end);
      const drafts = JSON.parse(localStorage.getItem('attendwise.drafts.'+item.pid) || '{}');
      if(!s || !data.config.notificationsEnabled || !completed(s,new Date()) || drafts[item.pid]?.[item.date]?.[item.session]) return;
      delete saved[token];
      localStorage.setItem(key,JSON.stringify(saved));
      if(action==='cancel') {
        await db.cancellations.add({ id:uid(),profileId:item.pid,date:s.date,subjectId:s.subjectId,
          startMin:s.startMin,endMin:s.endMin,reason:'Cancelled from reminder' });
      } else await quickMark(item.pid,[s],action==='present'?'present':'absent');
      await reload();
    } catch { window.alert('Could not apply reminder. Review this class in Attendance.'); }
  });
  return () => { void listener.then(h=>h.remove()); };
}

let queue = Promise.resolve();
export function syncNative(data:ProfileData|null) {
  if(!android) return;
  queue = queue.then(async () => {
    const total = data && overallAttendance(data.records,data.policy,data.subjects);
    const summary = total?.percent == null ? 'Open your schedule' :
      total.percent.toFixed(1)+'% overall · '+total.sessionsMarked+' marked';
    const today = todayISO();
    const slots=data?expandDaySchedules(toCalendarConfig(data),data.records,today,addDaysISO(today,13))
      .flatMap(day=>day.sessions).filter(s=>!s.cancelled && !s.record)
      .map(s=>({name:s.subjectName,start:fromISO(s.date).setMinutes(s.startMin),end:fromISO(s.date).setMinutes(s.endMin)})):[];
    await widget.update({summary,slots:JSON.stringify(slots)}).catch(()=>undefined);
    const pending = await reminders.getPending();
    if(pending.notifications.length) await reminders.cancel({notifications:pending.notifications.map(n=>({id:n.id}))});
    if(!data?.config.notificationsEnabled || !await nativePermission()) {
      localStorage.removeItem(key);
      await reminders.removeAllDeliveredNotifications();
      return;
    }
    await reminders.registerActionTypes({types:[{id:'attendance',actions:[
      {id:'present',title:'Present'},{id:'absent',title:'Absent'},{id:'cancel',title:'Cancelled'},
    ]}]});
    const saved:Actions = {};
    for(const [token,item] of Object.entries(actions())){
      if(item.pid===data.profile.id && item.date>=addDaysISO(today,-1) && item.date<=today &&
        fromISO(item.date).getTime()+item.end*60000 <= Date.now()) saved[token]=item;
    }
    const notifications: LocalNotificationSchema[] = [];
    let id=100;
    for(const day of expandDaySchedules(toCalendarConfig(data),data.records,today,addDaysISO(today,13))){
      const date = fromISO(day.date);
      for (const s of day.sessions) {
        const at = fromISO(day.date);
        at.setMinutes(s.endMin+1);
        if(s.cancelled || s.record || at.getTime()<=Date.now()) continue;
        const token = uid();
        saved[token] = {pid:data.profile.id, session:s.id,date:s.date,end:s.endMin};
        notifications.push({id:id++,title:s.subjectName,body:'Did you attend this class?',
          schedule:{at},actionTypeId:'attendance',extra:{token}});
      }
      const weekly = data.config.weeklyReminderDay===isoWeekday(date);
      date.setHours(19,0,0,0);
      if(date.getTime()>Date.now() && (weekly || day.sessions.some(s=>!s.cancelled && !s.record))) {
        notifications.push({id:id++,title:weekly?'Review this week':'Daily review',
          body:'Check your attendance and any pending classes.', schedule:{at:date}});
      }
    }
    localStorage.setItem(key,JSON.stringify(saved));
    if(notifications.length) await reminders.schedule({ notifications });
  }).catch(()=>{ window.dispatchEvent(new Event('attendwise:reminder-error')); });
}
