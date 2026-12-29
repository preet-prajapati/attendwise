import { useEffect, useState } from 'react';
import { forecastSlots,horizon } from '../core/planner';
import { useApp, useDerived } from '../state';
import { expandDaySchedules, todayISO, upcomingSessions } from '../core/calendar';
import { recoveryPlan, sessionWeight, statusFor } from '../core/engine';
import { completed, quickMark, undoQuickMark } from '../core/quick';
import type { AttendanceRecord, ScheduledSession } from '../core/types';
import { Ring, fmtRange } from '../components/ui';
import { WeekAtGlance } from '../components/WeekAtGlance';
import { computeStreaks } from '../core/streaks';

export function Home() {
  const { calendar, reload, draft, addCancellation } = useApp();
  const d = useDerived();
  const [now,setNow] = useState(() => new Date());
  const [busy,setBusy] = useState(false);
  const [last,setLast] = useState<AttendanceRecord[]>([]);
  const [message,setMessage] = useState('');
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const id = setInterval(refresh,30000);
    window.addEventListener('focus',refresh);
    return () => { clearInterval(id); window.removeEventListener('focus',refresh); };
  },[]);
  if (!d || !calendar) return null;
  const { data, totals, status, subjectTotals } = d;
  const today = todayISO();
  const day = expandDaySchedules(calendar,data.records,today,today)[0];
  const pending = day.sessions.filter(s => completed(s,now) && !draft[today]?.[s.id]);
  const upcoming = forecastSlots(data,today,now);
  const risk = subjectTotals.filter(t => t.percent !== null && statusFor(t.percent,t.effectivePolicy!) !== 'safe');
  const subjects = [...subjectTotals].sort((a,b) => (a.percent ?? 101) - (b.percent ?? 101));
  const streak = computeStreaks(data.records,today);
  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    try { await fn(); await reload(); }
    catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  }
  const mark = (rows: ScheduledSession[], value: 'present'|'absent') => act(async () => {
    const saved = await quickMark(data.profile.id,rows,value);
    setLast(saved);
    setMessage(saved.length ? saved.length + ' marked ' + value : 'Already updated. Check Attendance.');
    if (saved.length) navigator.vibrate?.(12);
  });
  return <>
    <section className="overview">
      <div>
        <div className="eyebrow">{now.toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long'})}</div>
        <h1>{!totals.sessionsMarked ? 'Your first class awaits' : risk.length ?
          risk.length + (risk.length === 1 ? ' subject needs attention' : ' subjects need attention') : 'On track so far'}</h1>
        <div>Target {data.policy.minPercent}% · {totals.sessionsMarked} recorded</div>
        <a href="#/analytics">Plan leave →</a>
      </div>
      <Ring percent={totals.percent} size={106} label="overall" color={status === 'safe' ? '#6af3ce' : '#ffd390'}/>
    </section>
    <section className="card">
      <div className="flex-between"><h2>Today</h2><a href="#/calendar">Edit attendance</a></div>
      {!day.sessions.length && <p>{day.holidayReason || 'No classes scheduled.'} <a href="#/timetable">Open schedule</a></p>}
      {day.sessions.map(s => <div className="lesson" key={s.id}>
        <div><strong>{s.subjectName}</strong><div className="muted small">{fmtRange(s.startMin,s.endMin)}</div></div>
        {pending.includes(s) ? <div className="actions">
          <button className="mark-btn present" disabled={busy} onClick={() => void mark([s],'present')}>Present</button>
          <button className="mark-btn absent" disabled={busy} onClick={() => void mark([s],'absent')}>Absent</button>
          <button className="btn small" disabled={busy} onClick={() => {
            if (confirm('Cancel this class? You can restore it in Attendance.'))
              void act(() => addCancellation({ date:today,subjectId:s.subjectId,startMin:s.startMin,endMin:s.endMin }));
          }}>Cancel class</button>
        </div> : <span className="badge neutral">{s.cancelled ? 'Cancelled' : draft[today]?.[s.id] ? 'Draft' : s.record?.status || 'Upcoming'}</span>}
      </div>)}
      {pending.length > 1 && <button disabled={busy} className="btn primary" onClick={() => void mark(pending,'present')}>Mark all {pending.length} completed classes present</button>}
      <div role="status">{message} {last.length > 0 && <button className="btn small" disabled={busy} onClick={() => void act(async () => {
        await undoQuickMark(last); setLast([]); setMessage('Undone');
      })}>Undo</button>}</div>
    </section>
    <section className="card">
      <div className="flex-between"><h2>Subject health</h2><a href="#/subjects">All subjects</a></div>
      {!subjects.length && <p className="hint">Mark a class to see your recovery plan.</p>}
      {subjects.map(t => {
        const p = t.effectivePolicy!;
        const future = upcoming.filter(s => s.subjectId === t.subjectId);
        const plan = recoveryPlan(t,future,p);
        const level = statusFor(t.percent,p);
        let missed = 0, weight = t.conductedUnits;
        for (const s of future) {
          weight += sessionWeight(s.durationMinutes,p);
          if (t.attendedUnits * 100 / weight + 1e-9 < p.minPercent) break;
          missed++;
        }
        const advice = !future.length ? 'No upcoming classes' : level === 'safe' ?
          missed ? 'Can miss next ' + missed : 'Attend next class' :
          plan.achievable ? 'Attend next ' + plan.sessionsNeeded.length : 'Below target through forecast';
        return <a className="lesson" key={t.subjectId} href={'#/subjects/'+t.subjectId}>
          <div><strong>{t.subjectName}</strong><div className="small muted">{t.percent === null ? 'No marks' : advice}</div></div>
          <b className={level}>{t.percent === null ? '—' : t.percent.toFixed(1)+'%'}</b>
        </a>;
      })}
      <p className="hint">Based on confirmed marks and the schedule through {horizon(data)}. Pending classes can change your result.</p>
    </section>
    <WeekAtGlance />
    <p className="hint">Current streak · {streak.current} days · Best {streak.longest} days</p>
  </>;
}
