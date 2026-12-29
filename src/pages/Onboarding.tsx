/**
 * Guided onboarding (spec §6): profile → attendance rules → working days &
 * timings → quick subjects. Everything saved locally under one profile id.
 */
import { useState } from 'react';
import { useApp } from '../state';
import { createProfile, setActiveProfileId, db } from '../core/db';
import { uid } from '../core/types';
import type { SubjectType, UnitMode, OverallMethod, Weekday } from '../core/types';
import { weekdayName } from '../core/calendar';

export const SUBJECT_COLORS = ['#2563eb', '#16a34a', '#d97706', '#dc2626', '#7c3aed', '#0891b2', '#db2777', '#65a30d'];

const toMin = (t: string): number => {
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

interface QuickSubject { name: string; type: SubjectType; duration: number; }

export function Onboarding() {
  const { reload, switchProfile, profiles } = useApp();
  const [manual, setManual] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [p, setP] = useState({
    name: '', college: '', university: '', course: '',
    department: '', semester: '', academicYear: '', section: '',
  });
  const [rules, setRules] = useState({
    minPercent: '75', warningPercent: '75', defaulterPercent: '65',
    unitMode: 'hours' as UnitMode, periodLengthMinutes: '60',
    overallMethod: 'total_units' as OverallMethod,
  });
  const [days, setDays] = useState<Weekday[]>([1, 2, 3, 4, 5]);
  const [timings, setTimings] = useState({ open: '09:00', close: '16:30', lecture: '60' });
  const [subjects, setSubjects] = useState<QuickSubject[]>([]);
  const [draftName, setDraftName] = useState('');
  const [draftType, setDraftType] = useState<SubjectType>('lecture');
  const [draftDur, setDraftDur] = useState('60');

  const STEPS = ['Profile', 'Attendance rules', 'Working days', 'Subjects'];

  const next = () => {
    setError(null);
    if (step === 1) {
      const mn = Number(rules.minPercent), wn = Number(rules.warningPercent), dn = Number(rules.defaulterPercent);
      if ([mn, wn, dn].some((v) => Number.isNaN(v) || v < 0 || v > 100)) { setError('Percentages must be between 0 and 100.'); return; }
      if (dn > wn || wn > mn) { setError('Thresholds must satisfy defaulter ≤ warning ≤ required.'); return; }
    }
    if (step === 2 && days.length === 0) { setError('Select at least one working day.'); return; }
    setStep((s) => s + 1);
  };

  const addSubject = () => {
    if (!draftName.trim()) { setError('Subject name is required.'); return; }
    setSubjects((prev) => [...prev, {
      name: draftName.trim(), type: draftType,
      duration: Math.max(15, Number(draftDur) || 60),
    }]);
    setDraftName('');
    setError(null);
  };

  const finish = async (destination = '#/') => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const profile = await createProfile(
        { ...p, name: p.name.trim() || 'Student' },
        {
          policy: {
            unitMode: rules.unitMode,
            minPercent: Number(rules.minPercent),
            warningPercent: Number(rules.warningPercent),
            defaulterPercent: Number(rules.defaulterPercent),
            periodLengthMinutes: Math.max(1, Number(rules.periodLengthMinutes) || 60),
            overallMethod: rules.overallMethod,
            allowPartial: false,
          },
          config: {
            workingDays: days,
            collegeOpenMin: toMin(timings.open),
            collegeCloseMin: toMin(timings.close),
            defaultLectureMinutes: Math.max(15, Number(timings.lecture) || 60),
            notificationsEnabled: false,
          },
        },
      );
      // Add quick subjects directly (the state layer isn't pointed at the
      // new profile yet at this moment).
      for (let i = 0; i < subjects.length; i += 1) {
        const s = subjects[i];
        await db.subjects.add({
          id: uid(), profileId: profile.id,
          name: s.name, type: s.type,
          color: SUBJECT_COLORS[i % SUBJECT_COLORS.length],
          defaultDurationMinutes: s.duration,
          archived: false, createdAt: new Date().toISOString(),
        });
      }
      setActiveProfileId(profile.id);
      if(!location.hash.startsWith('#/join/')) window.location.hash = destination;
      await reload();
    } catch (e) {
      setError('Could not create profile: ' + (e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="app-shell" style={{ maxWidth: 560 }}>
      <header className="app-header">
        <img className="logo" src="./favicon.svg" alt="" />
        <div>
          <h1>AttendWise</h1>
          <div className="sub">Your attendance, understood — everything stays on this device.</div>
        </div>
      </header>

      {profiles.length > 0 && (
        <div className="card">
          <h2>Continue as…</h2>
          {profiles.map((pr) => (
            <div key={pr.id} className="btn-row">
              <button className="btn" onClick={() => void switchProfile(pr.id)}>
                {pr.name}{pr.college ? ` — ${pr.college}` : ''}
              </button>
            </div>
          ))}
          <p className="hint">Or start a fresh setup below (this replaces the selection above).</p>
        </div>
      )}

      {!manual ? <div className="card welcome">
        <span className="eyebrow">Set up your semester</span>
        <h1>{location.hash.startsWith('#/join/') ? 'Set your rules, then review the shared class.' : 'Start with your timetable.'}</h1>
        <p>Import a photo or spreadsheet, or add classes by hand. No sign-in needed.</p>
        <label className="field"><span>Attendance target</span>
          <select value={rules.minPercent} onChange={e => setRules({...rules,minPercent:e.target.value, warningPercent:e.target.value})}>
            {[65,70,75,80,85,90,95,100].map(n => <option key={n} value={n}>{n}%</option>)}
          </select>
        </label>
        <label className="field"><span>How does your college count attendance?</span>
          <select value={rules.unitMode} onChange={e => setRules({...rules,unitMode:e.target.value as UnitMode})}>
            <option value="hours">By duration</option><option value="sessions">By class</option>
          </select>
        </label>
        <p className="hint">Monday to Friday by default. You can adjust this in Profile.</p>
        <button className="btn primary" disabled={busy} onClick={() => void finish('#/timetable')}>Set up schedule →</button>
        <button className="btn" disabled={busy} onClick={() => setManual(true)}>Customize setup</button>
        {error && <p role="alert">{error}</p>}
      </div> : <>
      <div className="steps" aria-hidden="true">
        {STEPS.map((s, i) => (
          <div key={s} className={'step-dot' + (i <= step ? ' active' : '')} title={s} />
        ))}
      </div>
      <p className="small muted">Step {step + 1} of {STEPS.length} — {STEPS[step]}</p>

      {step === 0 && (
        <div className="card">
          <div className="form-grid">
            <label className="field"><span>Name (optional)</span>
              <input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} autoComplete="name" /></label>
            <label className="field"><span>College</span>
              <input value={p.college} onChange={(e) => setP({ ...p, college: e.target.value })} /></label>
            <label className="field"><span>University</span>
              <input value={p.university} onChange={(e) => setP({ ...p, university: e.target.value })} /></label>
            <label className="field"><span>Course / Degree</span>
              <input value={p.course} onChange={(e) => setP({ ...p, course: e.target.value })} /></label>
            <label className="field"><span>Department</span>
              <input value={p.department} onChange={(e) => setP({ ...p, department: e.target.value })} /></label>
            <label className="field"><span>Semester</span>
              <input value={p.semester} onChange={(e) => setP({ ...p, semester: e.target.value })} placeholder="e.g. 4" /></label>
            <label className="field"><span>Academic year</span>
              <input value={p.academicYear} onChange={(e) => setP({ ...p, academicYear: e.target.value })} placeholder="e.g. 2025–26" /></label>
            <label className="field"><span>Section</span>
              <input value={p.section} onChange={(e) => setP({ ...p, section: e.target.value })} /></label>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="card">
          <div className="form-grid">
            <label className="field"><span>Required attendance % (safe)</span>
              <input type="number" min={0} max={100} value={rules.minPercent}
                onChange={(e) => setRules({ ...rules, minPercent: e.target.value })} /></label>
            <label className="field"><span>Defaulter below %</span>
              <input type="number" min={0} max={100} value={rules.defaulterPercent}
                onChange={(e) => setRules({ ...rules, defaulterPercent: e.target.value })} /></label>
            <label className="field"><span>Count attendance in</span>
              <select value={rules.unitMode} onChange={(e) => setRules({ ...rules, unitMode: e.target.value as UnitMode })}>
                <option value="hours">Hours</option>
                <option value="periods">Periods</option>
                <option value="sessions">Sessions / classes</option>
              </select></label>
            {rules.unitMode === 'periods' && (
              <label className="field"><span>Minutes per period</span>
                <input type="number" min={1} value={rules.periodLengthMinutes}
                  onChange={(e) => setRules({ ...rules, periodLengthMinutes: e.target.value })} /></label>
            )}
            <label className="field"><span>Overall method</span>
              <select value={rules.overallMethod} onChange={(e) => setRules({ ...rules, overallMethod: e.target.value as OverallMethod })}>
                <option value="total_units">Total attended ÷ total conducted (recommended)</option>
                <option value="avg_subjects">Average of subject percentages</option>
              </select></label>
          </div>
          <div className="notice info">
            Warning band: {rules.defaulterPercent || 65}% – below {rules.minPercent || 75}%. These are
            configurable informational thresholds — not an official college decision.
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="card">
          <h3>Working days</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((w) => {
              const on = days.includes(w);
              return (
                <button
                  key={w}
                  type="button"
                  className={'btn small' + (on ? ' primary' : '')}
                  aria-pressed={on}
                  onClick={() => setDays(on ? days.filter((d) => d !== w) : [...days, w].sort())}
                >{weekdayName(w).slice(0, 3)}</button>
              );
            })}
          </div>
          <div className="form-grid mt">
            <label className="field"><span>College opens</span>
              <input type="time" value={timings.open} onChange={(e) => setTimings({ ...timings, open: e.target.value })} /></label>
            <label className="field"><span>College closes</span>
              <input type="time" value={timings.close} onChange={(e) => setTimings({ ...timings, close: e.target.value })} /></label>
            <label className="field"><span>Default lecture length (min)</span>
              <input type="number" min={15} value={timings.lecture}
                onChange={(e) => setTimings({ ...timings, lecture: e.target.value })} /></label>
          </div>
          <p className="hint">You can add holidays, exams and vacations later from the Calendar page.</p>
        </div>
      )}

      {step === 3 && (
        <div className="card">
          <p className="hint">Add your subjects now (optional — you can add them later under Timetable).</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input style={{ flex: 2, minWidth: 140 }} placeholder="Subject name" value={draftName}
              onChange={(e) => setDraftName(e.target.value)} />
            <select style={{ flex: 1, minWidth: 100 }} value={draftType} onChange={(e) => setDraftType(e.target.value as SubjectType)}>
              <option value="lecture">Lecture</option>
              <option value="practical">Practical</option>
              <option value="tutorial">Tutorial</option>
              <option value="seminar">Seminar</option>
              <option value="other">Other</option>
            </select>
            <input style={{ width: 84 }} type="number" min={15} step={15} value={draftDur}
              onChange={(e) => setDraftDur(e.target.value)} aria-label="Default duration minutes" />
            <button className="btn" onClick={addSubject}>Add</button>
          </div>
          <div className="mt" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {subjects.map((s, i) => (
              <span key={i} className="chip" style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                <span className="dot" style={{ background: SUBJECT_COLORS[i % SUBJECT_COLORS.length] }} />
                {s.name} · {s.type} · {s.duration}m
                <button className="btn small" onClick={() => setSubjects(subjects.filter((_, j) => j !== i))} aria-label={`Remove ${s.name}`}>✕</button>
              </span>
            ))}
            {subjects.length === 0 && <span className="muted small">No subjects added yet.</span>}
          </div>
        </div>
      )}

      {error && <p className="error-text" role="alert">{error}</p>}

      <div className="btn-row">
        {step > 0 && <button className="btn" onClick={() => { setError(null); setStep((s) => s - 1); }}>Back</button>}
        {step < STEPS.length - 1
          ? <button className="btn primary" onClick={next}>Continue</button>
          : <button className="btn primary" disabled={busy} onClick={() => void finish()}>
              {busy ? 'Creating…' : 'Finish setup'}
            </button>}
      </div>
      <p className="hint mt">
        AttendWise works fully offline. No account, no cloud, no tracking — your data lives in this
        browser only. Export a backup anytime from Settings.
      </p>
      </>}
    </div>
  );
}
