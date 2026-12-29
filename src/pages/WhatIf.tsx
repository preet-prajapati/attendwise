/**
 * What-if attendance simulator (spec §6). Fully deterministic: every number
 * comes from core/engine (simulateSubject / safeAbsences / recoveryUnits /
 * forecastCurve) over the same session list the calendar generates, honouring
 * duration weighting, per-subject policy overrides, cancellations and the
 * "only unmarked sessions" rule.
 */
import { DeskCalendar } from '../components/DeskCalendar';
import { useEffect, useMemo, useState } from 'react';
import { useApp, useDerived } from '../state';
import { forecastSlots } from '../core/planner';
import { policyForSubject, computeTotals } from '../core/engine';
import { todayISO, upcomingSessions } from '../core/calendar';
import {
  simulateSubject, recoveryPlan, sessionWeight, forecastCurve,
  subjectBreakdown, type SessionDecision, type UnitTotals,
} from '../core/engine';
import { StatusBadge, Empty } from '../components/ui';
import { LineChart } from '../components/charts';

export function WhatIf() {
  const { data } = useApp();
  const d = useDerived();
  const [subjectId, setSubjectId] = useState(()=>new URLSearchParams(location.hash.split('?')[1]).get('subject') || '');
  const [clock,tick]=useState(0);
  useEffect(()=>{
    const refresh=()=>tick(v=>v+1);
    const timer=setInterval(refresh,30000);
    window.addEventListener('focus',refresh);
    return ()=>{clearInterval(timer);window.removeEventListener('focus',refresh);};
  },[]);
  const [choices,saveChoices]=useState<Record<string,SessionDecision>>({});
  const [target, setTarget] = useState<number | null>(null);

  const today = todayISO();

  const derived = useMemo(() => {
    if (!data) return null;
    const upcoming = forecastSlots(data);
    const breakdown = subjectBreakdown(data.records, data.policy, data.subjects);
    const known=new Set(breakdown.map(b=>b.subjectId));
    for(const slot of upcoming){
      if(known.has(slot.subjectId)) continue;
      known.add(slot.subjectId);
      const policy=policyForSubject(data.subjects.find(s=>s.id===slot.subjectId),data.policy);
      breakdown.push({...computeTotals([],policy),subjectId:slot.subjectId,subjectName:slot.subjectName,effectivePolicy:policy});
    }
    return { upcoming, breakdown };
  }, [data, today, clock]);

  if (!data || !d || !derived) return null;

  const subjectsWithFuture = new Set(derived.upcoming.map((s) => s.subjectId));
  const options = derived.breakdown.filter((b) => subjectsWithFuture.has(b.subjectId));
  const activeId = subjectId && options.some((o) => o.subjectId === subjectId)
    ? subjectId
    : (options.find((o) => o.percent !== null && (o.effectivePolicy?.minPercent ?? 0) > (o.percent ?? 0))?.subjectId
        ?? options[0]?.subjectId ?? '');

  const sessions = derived.upcoming.filter((s) => s.subjectId === activeId)
    .sort((a, b) => `${a.date}${String(a.startMin).padStart(4, '0')}`.localeCompare(`${b.date}${String(b.startMin).padStart(4, '0')}`));
  const totals = derived.breakdown.find((b) => b.subjectId === activeId);
  const policy = totals?.effectivePolicy ?? data.policy;
  const threshold = target ?? policy.minPercent;

  // Keep decisions attached to session IDs as the forecast window moves.
  const effectiveDecisions=sessions.map(s=>choices[s.id]??'present');
  const setDecisions=(items:SessionDecision[])=>saveChoices(Object.fromEntries(items.map((v,i)=>[sessions[i].id,v])));
  const recordsForSubject = data.records.filter((r) => r.subjectId === activeId);
  const simulated = simulateSubject(recordsForSubject, policy, sessions, effectiveDecisions);
  const current = totals?.percent ?? null;
  const projected = simulated.percent;

  const currentTotals = {
    attendedUnits: totals?.attendedUnits ?? 0,
    conductedUnits: totals?.conductedUnits ?? 0,
  };
  const baseTotals: UnitTotals = {
    attendedUnits: currentTotals.attendedUnits,
    conductedUnits: currentTotals.conductedUnits,
    percent: current,
    sessionsMarked: totals?.sessionsMarked ?? 0,
    sessionsPending: totals?.sessionsPending ?? 0,
    absences: totals?.absences ?? 0,
  };
  const recovery = recoveryPlan(baseTotals,sessions,policy,threshold);
  const needed = recovery.achievable ? recovery.sessionsNeeded.length : Infinity;
  let safe = 0, conducted = currentTotals.conductedUnits;
  for(const s of sessions) {
    conducted += sessionWeight(s.durationMinutes,policy);
    if(currentTotals.attendedUnits*100/conducted+1e-9<threshold) break;
    safe++;
  }
  const curve = forecastCurve(baseTotals, sessions, effectiveDecisions, policy);
  const curveLabels = sessions.map((s) => s.date.slice(5));

  const setDecision = (i: number, v: SessionDecision) => {
    const next = [...effectiveDecisions];
    next[i] = v;
    setDecisions(next);
  };
  const setAll = (v: SessionDecision) => setDecisions(sessions.map(() => v));

  if (!activeId || sessions.length === 0) {
    return (
      <div className="page-wrap">
        <h1>What-if simulator</h1>
        <Empty text="No upcoming unmarked sessions to simulate. Add a timetable or mark today's classes first." />
      </div>
    );
  }

  return (
    <div className="page-wrap" style={{ maxWidth: 860 }}>
      <h1>What-if simulator</h1>
      <div className="stage setup-stage">
        <div className="orbit"/>
        <div className="hero-copy">
          <span className="kicker">Current</span>
          <div className="big-score">{current===null?'—':current.toFixed(1)+'%'}</div>
          <p className="count-note">Change future classes to see the forecast. Your marks stay saved.</p>
        </div>
        <DeskCalendar title="Forecast" value={projected===null?'—':projected.toFixed(1)+'%'} percent={projected??0} good={projected===null || projected+1e-9>=threshold}/>
      </div>

      <div className="card">
        <div className="flex-between" style={{ gap: 12, flexWrap: 'wrap' }}>
          <label className="field" style={{ margin: 0, minWidth: 220 }}>
            <span>Subject</span>
            <select value={activeId} onChange={(e) => { setSubjectId(e.target.value); setTarget(null); setDecisions([]); }}>
              {options.map((o) => (
                <option key={o.subjectId} value={o.subjectId}>{o.subjectName}</option>
              ))}
            </select>
          </label>
          <label className="field" style={{ margin: 0, width: 150 }}>
            <span>Target %</span>
            <input
              type="number" min={0} max={100} value={threshold}
              onChange={(e) => setTarget(Math.min(100, Math.max(0, +e.target.value || 0)))}
            />
          </label>
          <div className="btn-row" style={{ margin: 0 }}>
            <button className="btn small" onClick={() => setAll('present')}>Attend all</button>
            <button className="btn small" onClick={() => setAll('absent')}>Miss all</button>
            <button className="btn small" onClick={() => setDecisions(sessions.map((_, i) => (i % 4 === 3 ? 'absent' : 'present')))}>Miss ~25%</button>
          </div>
        </div>
      </div>

      <div className="stat-grid mt">
        <div className="stat">
          <div className="value">{current === null ? '—' : `${current.toFixed(1)}%`}</div>
          <div className="label">Current</div>
        </div>
        <div className="stat">
          <div className="value" style={projected !== null && projected + 1e-9 >= threshold ? { color: 'var(--ok, #16a34a)' } : { color: 'var(--bad, #dc2626)' }}>
            {projected === null ? '—' : `${projected.toFixed(1)}%`}
          </div>
          <div className="label">With these decisions</div>
        </div>
        <div className="stat">
          <div className="value">{needed === 0 ? '0' : needed === Infinity ? '∞' : `+${needed}`}</div>
          <div className="label">Attends needed to reach {threshold}%</div>
        </div>
        <div className="stat">
          <div className="value">{safe === 0 ? '0' : safe === Infinity ? '∞' : safe}</div>
          <div className="label">Next classes you can miss consecutively</div>
        </div>
      </div>

      {curve.length > 1 && (
        <div className="card mt">
          <h3 style={{ marginTop: 0 }}>Forecast — after each upcoming class</h3>
          <LineChart target={threshold}
            labels={curveLabels}
            series={[{ name: 'Projected %', color: 'var(--primary)', values: curve }]}
          />
        </div>
      )}

      <div className="card mt">
        <div className="flex-between">
          <h3 style={{ margin: 0 }}>Your {sessions.length} upcoming session{sessions.length === 1 ? '' : 's'}</h3>
          <StatusBadge level={
            projected === null ? 'no_data'
              : projected + 1e-9 >= threshold ? 'safe'
              : projected + 1e-9 >= policy.defaulterPercent ? 'warning'
              : 'defaulter'
          } />
        </div>
        <div className="sim-list">
          {sessions.map((s, i) => (
            <div key={s.id} className="sim-row">
              <span className="small" style={{ minWidth: 110 }}>
                {s.date} · {String(Math.floor(s.startMin / 60)).padStart(2, '0')}:{String(s.startMin % 60).padStart(2, '0')}
              </span>
              <span className="small muted" style={{ flex: 1 }}>
                {s.subjectName} · {s.durationMinutes} min
              </span>
              <div className="seg" role="group" aria-label={`Decision for ${s.date}`}>
                {(['present', 'partial', 'absent'] as const).map((v) => (
                  <button
                    key={v} aria-label={v}
                    className={`seg-btn ${effectiveDecisions[i] === v ? 'on' : ''} ${v}`}
                    aria-pressed={effectiveDecisions[i] === v}
                    onClick={() => setDecision(i, v)}
                  >
                    {v === 'present' ? '✓' : v === 'partial' ? '½' : '✗'}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <p className="small muted" style={{ marginTop: 8 }}>
        Assumptions: duration-weighted ({policy.unitMode}); cancelled sessions excluded;
        sessions already marked are treated as fixed; “½” gives half credit.
        Projections are informational only — AttendWise never writes records from here.
      </p>
    </div>
  );
}
