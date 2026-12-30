import {useLanguage,changeLanguage} from '../language';
/**
 * Settings (spec §8.5): profile, college info, attendance rules, working
 * days, notifications, theme, backup/restore, export, account management.
 */
import { android, nativePermission, nativeTest } from '../core/native';
import { useRef, useState } from 'react';
import { Cloud } from '../components/Cloud';
import { useApp } from '../state';
import { db } from '../core/db';
import { restoreBackup } from '../core/restore';
import { exportJSON, exportCSV, importBackup } from '../core/export';
import type { OverallMethod, Policy, UnitMode, Weekday } from '../core/types';
import { uid } from '../core/types';
import { weekdayName } from '../core/calendar';
import {
  notificationsSupported, permissionState, requestNotificationPermission,
  sendTestNotification, unmarkedToday,
} from '../core/notifications';
import { startTour } from '../components/Tour';
import { AISettings } from './AISettings';

const ALL_DAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

export function Settings() {
  const {t,lang}=useLanguage();
  const { data, reload, theme, setTheme, profiles, switchProfile, deleteProfile, updateConfig } = useApp();
  const [accent,setAccent]=useState(()=>localStorage.getItem('attendwise.accent')||'');
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [section,setSection] = useState('Overview');
  const [aiOpen, setAiOpen] = useState(false);

  const [profile, setProfile] = useState(() => ({
    name: data?.profile.name ?? '',
    college: data?.profile.college ?? '',
    university: data?.profile.university ?? '',
    course: data?.profile.course ?? '',
    department: data?.profile.department ?? '',
    semester: data?.profile.semester ?? '',
    academicYear: data?.profile.academicYear ?? '',
    section: data?.profile.section ?? '',
  }));
  const [policy, setPolicy] = useState(() => ({
    minPercent: String(data?.policy.minPercent ?? 75),
    warningPercent: String(data?.policy.warningPercent ?? 75),
    defaulterPercent: String(data?.policy.defaulterPercent ?? 65),
    unitMode: (data?.policy.unitMode ?? 'hours') as UnitMode,
    periodLengthMinutes: String(data?.policy.periodLengthMinutes ?? 60),
    overallMethod: (data?.policy.overallMethod ?? 'total_units') as OverallMethod,
    allowPartial: data?.policy.allowPartial ?? true,
  }));

  if (!data) return null;
  const cfg = data.config;

  const saveProfile = async () => {
    await db.profiles.update(data.profile.id, {...profile,name:profile.name.trim() || 'Student'});
    await reload();
    setMsg('Profile saved.');
  };

  const savePolicy = async () => {
    const mn = Number(policy.minPercent), wn = Number(policy.warningPercent), dn = Number(policy.defaulterPercent);
    if ([mn, wn, dn].some((v) => Number.isNaN(v) || v < 0 || v > 100)) { setErr('Percentages must be 0–100.'); return; }
    if (dn > wn || wn > mn) { setErr('Thresholds must satisfy defaulter ≤ warning ≤ required.'); return; }
    setErr(null);
    const row = await db.policies.where('profileId').equals(data.profile.id)
      .first() as (Policy & { id?: number }) | undefined;
    if (!row?.id) return;
    await db.policies.update(row.id, {
      minPercent: mn,
      warningPercent: wn,
      defaulterPercent: dn,
      unitMode: policy.unitMode,
      periodLengthMinutes: Math.max(1, Number(policy.periodLengthMinutes) || 60),
      overallMethod: policy.overallMethod,
      allowPartial: policy.allowPartial,
    });
    await reload();
    setMsg('Attendance rules saved. Thresholds are informational guidance, not an official college decision.');
  };

  const toggleDay = (d: Weekday) => {
    const days = cfg.workingDays.includes(d)
      ? cfg.workingDays.filter((x) => x !== d)
      : [...cfg.workingDays, d].sort((a, b) => a - b);
    if (days.length === 0) { setErr('Keep at least one working day.'); return; }
    setErr(null);
    void updateConfig({ workingDays: days });
  };

  const doImport = async (file: File) => {
    setMsg(null); setErr(null);
    const text = await file.text();
    const result = await importBackup(text, restoreBackup);
    if (result.ok) {
      setMsg(`Backup restored as a new profile — ${result.summary}. Switch to it via the profile list below.`);
      await reload();
    } else {
      setErr(result.error ?? 'Import failed.');
    }
  };

  return (
    <>
      <div className="page-title"><h1>Profile</h1></div>
      <section className="identity">
        <span>{data.profile.name[0]?.toUpperCase()}</span>
        <div><h2>{data.profile.name}</h2>
          <div>{data.profile.college || data.profile.course || 'Student'} · {data.policy.minPercent}% target</div></div>
      </section>
      <div className="day-filters">
        {['Overview','Rules','App','Data'].map(tab=>
          <button key={tab} onClick={()=>setSection(tab)} aria-pressed={section===tab}>{t(tab)}</button>)}
      </div>
      <div hidden={section!=='Overview'}>
      <p className="hint">AttendWise 3.0 · Open Source Edition · <a href="https://github.com/preet-prajapati/attendwise">Source code</a></p>
      <Cloud />

      <div className="card">
        <h2>Student profile</h2>
        <div className="form-grid">
          <label className="field"><span>Name</span>
            <input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} /></label>
          <label className="field"><span>College</span>
            <input value={profile.college} onChange={(e) => setProfile({ ...profile, college: e.target.value })} /></label>
          <label className="field"><span>University</span>
            <input value={profile.university} onChange={(e) => setProfile({ ...profile, university: e.target.value })} /></label>
          <label className="field"><span>Course</span>
            <input value={profile.course} onChange={(e) => setProfile({ ...profile, course: e.target.value })} /></label>
          <label className="field"><span>Department</span>
            <input value={profile.department} onChange={(e) => setProfile({ ...profile, department: e.target.value })} /></label>
          <label className="field"><span>Semester</span>
            <input value={profile.semester} onChange={(e) => setProfile({ ...profile, semester: e.target.value })} /></label>
          <label className="field"><span>Academic year</span>
            <input value={profile.academicYear} onChange={(e) => setProfile({ ...profile, academicYear: e.target.value })} /></label>
          <label className="field"><span>Section</span>
            <input value={profile.section} onChange={(e) => setProfile({ ...profile, section: e.target.value })} /></label>
        </div>
        <button className="btn primary small" onClick={() => void saveProfile()}>Save profile</button>
      </div>

      </div>
      <div hidden={section!=='Rules'}>
      <div className="card">
        <h2>Attendance rules</h2>
        <label className="field"><span>College policy template</span>
          <select value="" onChange={e=>{
            if(!e.target.value)return;
            const [unitMode,target,minutes]=e.target.value.split(',');
            setPolicy({...policy,unitMode:unitMode as UnitMode,minPercent:target,warningPercent:String(+target-5),
              defaulterPercent:String(+target-10),periodLengthMinutes:minutes});
          }}>
            <option value="">Choose an example</option>
            <option value="hours,75,60">Credit hours · 75%</option>
            <option value="periods,80,50">50-minute periods · 80%</option>
            <option value="sessions,75,60">Class count · 75%</option>
          </select>
        </label>
        <p className="hint">Examples only. Check the thresholds against your college rules before saving.</p>
        <p className="hint">Thresholds define colour bands in this app. They are informational —
          not an official college decision.</p>
        <div className="form-grid">
          <label className="field"><span>Required % (safe boundary)</span>
            <input type="number" min={0} max={100} value={policy.minPercent}
              onChange={(e) => setPolicy({ ...policy, minPercent: e.target.value })} /></label>
          <label className="field"><span>Warning / undertaking %</span>
            <input type="number" min={0} max={100} value={policy.warningPercent}
              onChange={(e) => setPolicy({ ...policy, warningPercent: e.target.value })} /></label>
          <label className="field"><span>Defaulter % (below)</span>
            <input type="number" min={0} max={100} value={policy.defaulterPercent}
              onChange={(e) => setPolicy({ ...policy, defaulterPercent: e.target.value })} /></label>
          <label className="field"><span>Unit mode</span>
            <select value={policy.unitMode} onChange={(e) => setPolicy({ ...policy, unitMode: e.target.value as UnitMode })}>
              <option value="hours">Hours</option>
              <option value="periods">Periods</option>
              <option value="sessions">Sessions / classes</option>
            </select></label>
          <label className="field"><span>Period length (min, for periods mode)</span>
            <input type="number" min={1} value={policy.periodLengthMinutes}
              onChange={(e) => setPolicy({ ...policy, periodLengthMinutes: e.target.value })} /></label>
          <label className="field"><span>Overall method</span>
            <select value={policy.overallMethod} onChange={(e) => setPolicy({ ...policy, overallMethod: e.target.value as OverallMethod })}>
              <option value="total_units">Total attended ÷ total conducted (default)</option>
              <option value="avg_subjects">Average of subject percentages</option>
            </select></label>
        </div>
        <label className="checkbox-row">
          <input type="checkbox" checked={policy.allowPartial}
            onChange={(e) => setPolicy({ ...policy, allowPartial: e.target.checked })} />
          Allow partial attendance (e.g. attended half a class)
        </label>
        <button className="btn primary small" onClick={() => void savePolicy()}>Save rules</button>
      </div>

      <div className="card">
        <h2>Working days</h2>
        <label className="field"><span>Last teaching day (optional)</span>
          <input type="date" value={cfg.termEnd ?? ''} onChange={e=>void updateConfig({termEnd:e.target.value || undefined})}/>
        </label>
        <div className="checkbox-row" style={{ flexWrap: 'wrap' }}>
          {ALL_DAYS.map((d) => (
            <label key={d}>
              <input type="checkbox" checked={cfg.workingDays.includes(d)} onChange={() => toggleDay(d)} />
              {' '}{weekdayName(d)}
            </label>
          ))}
        </div>
        <div className="form-grid mt">
          <label className="field"><span>College opens</span>
            <input type="time" value={`${String(Math.floor(cfg.collegeOpenMin / 60)).padStart(2, '0')}:${String(cfg.collegeOpenMin % 60).padStart(2, '0')}`}
              onChange={(e) => {
                const [h, m] = e.target.value.split(':').map(Number);
                void updateConfig({ collegeOpenMin: (h || 0) * 60 + (m || 0) });
              }} /></label>
          <label className="field"><span>College closes</span>
            <input type="time" value={`${String(Math.floor(cfg.collegeCloseMin / 60)).padStart(2, '0')}:${String(cfg.collegeCloseMin % 60).padStart(2, '0')}`}
              onChange={(e) => {
                const [h, m] = e.target.value.split(':').map(Number);
                void updateConfig({ collegeCloseMin: (h || 0) * 60 + (m || 0) });
              }} /></label>
          <label className="field"><span>Default lecture length (min)</span>
            <input type="number" min={15} step={15} value={cfg.defaultLectureMinutes}
              onChange={(e) => void updateConfig({ defaultLectureMinutes: Math.max(15, Number(e.target.value) || 60) })} /></label>
        </div>
      </div>

      </div>
      <div hidden={section!=='App'}>
      <div className="card">
        <h2>Appearance & notifications</h2>
        <label className="field"><span>Language · भाषा · ભાષા</span>
          <select value={lang} onChange={e=>changeLanguage(e.target.value)}>
            <option value="en">English</option><option value="hi">हिन्दी</option><option value="gu">ગુજરાતી</option>
          </select>
        </label>
        <p className="hint">Navigation and daily marking controls are translated. Detailed tools remain in English.</p>
        {android && <p className="hint">Long-press your home screen → Widgets → AttendWise. Choose attendance totals or Next class. The latter shows subject names and times from the next 14 days. Open the app to refresh.</p>}
        <div className="field"><span>Color themes</span>
          <div className="swatches">{[['','Ocean','#394bdc','#85aeff'],['iris','Iris','#6931a1','#e2aafa'],['forest','Forest','#07514b','#2aa888'],['sunset','Sunset','#982844','#ff9355'],['aurora','Aurora','#143568','#32d8ca'],['plum','Plum','#51144f','#f45b9b']].map(([id,name,a,b])=>
            <button key={id} aria-pressed={accent===id} onClick={()=>{
              setAccent(id);localStorage.setItem('attendwise.accent',id);
              window.dispatchEvent(new Event('accent'));
            }}><i style={{background:'linear-gradient(125deg,'+a+','+b+')'}}/>{name}</button>)}</div>
        </div>
        <div className="flex-between">
          <span>Theme</span>
          <div className="mark-toggle">
            <button className={'mark-btn' + (theme === 'light' ? ' active present' : '')} onClick={() => setTheme('light')}>☀ Light</button>
            <button className={'mark-btn' + (theme === 'dark' ? ' active absent' : '')} onClick={() => setTheme('dark')}>☾ Dark</button>
            <button className={'mark-btn'+(theme==='amoled'?' active present':'')} aria-pressed={theme==='amoled'} onClick={()=>setTheme('amoled')}>AMOLED</button>
          </div>
        </div>
        <label className="checkbox-row mt">
          <input type="checkbox" checked={cfg.notificationsEnabled}
            onChange={(e) => {
              const on = e.target.checked;
              if(!on) { void updateConfig({notificationsEnabled:false}); return; }
              void (android ? nativePermission(true) : requestNotificationPermission().then(p=>p==='granted'))
                .then(ok=>ok ? updateConfig({notificationsEnabled:true}) : setErr('Allow notifications in device settings first.'))
                .catch(()=>setErr('Notification access unavailable.'));
            }} />
          {android ? 'Class actions and evening reviews' : 'Daily reminder while the app is active'}
        </label>
        {cfg.notificationsEnabled && (
          <label className="field mt">
            <span>Weekly summary reminder</span>
            <select
              value={cfg.weeklyReminderDay ?? 0}
              onChange={(e) => {
                const v = Number(e.target.value);
                void updateConfig({ weeklyReminderDay: v === 0 ? 0 : (v as Weekday) });
              }}
            >
              <option value={0}>Off</option>
              {ALL_DAYS.map((d) => (
                <option key={d} value={d}>{weekdayName(d)}</option>
              ))}
            </select>
          </label>
        )}
        {android && cfg.notificationsEnabled && <p>Schedules the next 14 days locally. Open the app regularly to refresh. Class names appear in notifications. <button className="btn small" onClick={()=>void nativeTest().catch(()=>setErr('Test failed. Check permissions.'))}>Test</button></p>}
        {!android && cfg.notificationsEnabled && (
          <p className="hint mt">
            {permissionState() === 'granted'
              ? `✅ Enabled — you'll get one nudge per day while sessions are unmarked today${unmarkedToday(data) > 0 ? ` (${unmarkedToday(data)} pending now)` : ''}.`
              : permissionState() === 'denied'
                ? '🚫 Your browser has blocked notifications for this site — re-enable them in browser settings.'
                : 'Permission not granted yet — toggle the switch again or allow notifications when prompted.'}
          </p>
        )}
        {!android && notificationsSupported() && permissionState() === 'granted' && (
          <button className="btn small mt" onClick={() => {
            if (!sendTestNotification()) setMsg('Could not show the notification.');
          }}>Send test notification</button>
        )}
        {!android && <p className="hint mt">Browser reminders require an active app.</p>}
      </div>

      <div className="card">
        <h2>AI &amp; smart tools</h2>
        <div className="btn-row">
          <button className="btn" onClick={() => setAiOpen(true)}>✦ AI provider settings…</button>
          <a className="btn" href="#/assistant">✦ Assistant</a>
          <a className="btn" href="#/whatif">◔ What-if simulator</a>
        </div>
        <p className="hint" style={{ marginTop: 8 }}>
          Optional. The app is fully functional offline with no AI configured — the built-in
          rule engine and deterministic engine do the heavy lifting either way.
        </p>
      </div>

      <div className="card">
        <h2>Help</h2>
        <p><a href="./privacy.html" target="_blank" rel="noreferrer">Privacy policy</a></p>
        <button className="btn" onClick={() => startTour()}>▶ Show the app tour again</button>
        <p className="hint" style={{ marginTop: 8 }}>
          Replays the 5-step introduction for first-time users. Nothing is sent anywhere.
        </p>
      </div>

      </div>
      <div hidden={section!=='Data' && section!=='Overview'}>
      <div className="card">
        <h2>Data</h2>
        <div className="btn-row">
          <button className="btn" onClick={() => exportJSON(data)}>⬇ Backup JSON</button>
          <button className="btn" onClick={() => exportCSV(data.records)}>⬇ CSV export</button>
          <button className="btn" onClick={() => fileRef.current?.click()}>⬆ Restore backup</button>
        </div>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void doImport(f);
            e.target.value = '';
          }} />
        <p className="hint">Everything is stored locally on this device (IndexedDB). A backup is a
          plain JSON file you control — restoring it creates a new profile.</p>
      </div>

      <div className="card">
        <h2>New semester</h2>
        <button className="btn" onClick={()=>{location.hash='#/';switchProfile('');}}>Create another profile</button>
      </div>
      {profiles.length > 1 && (
        <div className="card">
          <h2>Profiles</h2>
          {profiles.map((p) => (
            <div className="flex-between" key={p.id} style={{ padding: '6px 0' }}>
              <span>{p.name}{p.id === data.profile.id ? ' (active)' : ''}</span>
              {p.id !== data.profile.id && (
                <button className="btn small" onClick={() => switchProfile(p.id)}>Switch</button>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <h2>Danger zone</h2>
        <button className="btn danger" onClick={() => {
          if (window.confirm(`Delete profile "${data.profile.name}" and ALL its attendance data? This cannot be undone.`)) {
            void deleteProfile();
          }
        }}>Delete this profile & all data</button>
      </div>

      </div>
      {msg && <p role="status" className="small safe">{msg}</p>}
      {err && <p className="error-text" role="alert">{err}</p>}

      {aiOpen && <AISettings onClose={() => setAiOpen(false)} />}
    </>
  );
}
