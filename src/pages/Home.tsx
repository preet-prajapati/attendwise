/**
 * Main dashboard (spec §8.1): overall %, status, today's timetable & marking,
 * subject summary, recovery info, projections and warnings.
 */
import { useApp, useDerived } from '../state';
import { toCalendarConfig } from '../core/db';
import {
  todayISO, upcomingSessions, expandDaySchedules,
} from '../core/calendar';
import {
  recoveryPlan, projectAttendance, unitLabel, shortfallPoints,
} from '../core/engine';
import { Ring, StatusBadge, Empty } from '../components/ui';
import { DayMarking } from '../components/DayMarking';
import { WeekAtGlance } from '../components/WeekAtGlance';
import { buildNudges, computeStreaks } from '../core/streaks';

function fmtUnits(u: number, mode: string): string {
  if (mode === 'hours') return `${+u.toFixed(2)} h`;
  if (mode === 'periods') return `${+u.toFixed(1)} periods`;
  return `${+u.toFixed(1)} sessions`;
}

export function Home() {
  const { data } = useApp();
  const d = useDerived();
  if (!data || !d) return null;
  const { totals, status, subjectTotals } = d;
  const policy = data.policy;
  const today = todayISO();

  const cfg = toCalendarConfig(data);
  const upcoming = upcomingSessions(cfg, data.records, today, 90);
  const plan = recoveryPlan(totals, upcoming, policy);
  const attendAll = projectAttendance(totals, upcoming, policy, 'attend_all');
  const missTwo = projectAttendance(totals, upcoming, policy, 'miss_first_n', 2);
  const shortfall = shortfallPoints(totals.percent, policy);

  const todayCount = expandDaySchedules(cfg, data.records, today, today)[0]?.sessions.length ?? 0;

  // v0.3: streaks & gentle nudges — computed locally, nothing stored or sent.
  const streak = computeStreaks(data.records, today);
  const markedToday = new Set(
    data.records.filter((r) => r.date === today && !r.cancelled).map((r) => r.subjectId),
  );
  const unmarkedToday = todayCount > 0 && expandDaySchedules(cfg, data.records, today, today)[0]
    ?.sessions.some((s) => !markedToday.has(s.subjectId)) === true;
  const nudges = buildNudges(streak, subjectTotals, policy, today, unmarkedToday);
  const showStreak = streak.current > 0 || streak.longest > 0 || nudges.length > 0;

  return (
    <>
      {/* Overall */}
      <div className="card">
        <div className="ring-wrap">
          <Ring percent={totals.percent} size={110} label="overall" />
          <div style={{ flex: 1, minWidth: 180 }}>
            <div className="flex-between">
              <h2 style={{ margin: 0 }}>Overall attendance</h2>
              <StatusBadge level={status} />
            </div>
            <p className="small muted" style={{ marginTop: 6 }}>
              {totals.percent === null
                ? 'No attendance recorded yet — mark today’s sessions below.'
                : `${fmtUnits(totals.attendedUnits, policy.unitMode)} attended of ${fmtUnits(totals.conductedUnits, policy.unitMode)} conducted`}
            </p>
            {totals.percent !== null && shortfall > 0 && (
              <p className="small warning" style={{ margin: '4px 0 0' }}>
                {shortfall.toFixed(1)} points below your {policy.minPercent}% requirement.
              </p>
            )}
          </div>
        </div>
        <div className="stat-grid mt">
          <div className="stat"><div className="value">{fmtUnits(totals.attendedUnits, policy.unitMode)}</div><div className="label">Attended</div></div>
          <div className="stat"><div className="value">{fmtUnits(totals.conductedUnits, policy.unitMode)}</div><div className="label">Conducted</div></div>
          <div className="stat"><div className="value">{totals.absences}</div><div className="label">Absences</div></div>
          <div className="stat"><div className="value">{todayCount}</div><div className="label">Sessions today</div></div>
        </div>
      </div>

      {/* Warnings */}
      {status === 'defaulter' && (
        <div className="notice danger" role="alert">
          Below your defaulter threshold ({policy.defaulterPercent}%). Use the recovery plan below —
          informational guidance, not an official college decision.
        </div>
      )}
      {status === 'warning' && (
        <div className="notice warn" role="alert">
          You are in the warning / undertaking band (below {policy.minPercent}%). Attending the next
          few sessions should recover it.
        </div>
      )}

      {/* Streaks & nudges (v0.3) — hidden entirely for brand-new users */}
      {showStreak && (
        <div className="card">
          <div className="flex-between">
            <h2 style={{ margin: 0 }}>Streak & nudges</h2>
            <span className="small muted">🌙 local only</span>
          </div>
          <div className="stat-grid mt">
            <div className="stat">
              <div className="value">🔥 {streak.current}</div>
              <div className="label">Clean day{streak.current === 1 ? '' : 's'} running</div>
            </div>
            <div className="stat">
              <div className="value">🏆 {streak.longest}</div>
              <div className="label">Best run</div>
            </div>
          </div>
          {nudges.length > 0 && (
            <ul className="small" style={{ margin: '10px 0 0', paddingLeft: 18, listStyle: 'none' }}>
              {nudges.map((nu) => (
                <li key={nu.id} style={{ margin: '4px 0' }}>{nu.icon} {nu.text}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Today */}
      <DayMarking date={today} />

      {/* Recovery */}
      <div className="card">
        <div className="flex-between">
          <h2 style={{ margin: 0 }}>Recovery plan</h2>
          <a className="small" href="#/analytics">Analytics →</a>
        </div>
        {totals.percent === null ? (
          <Empty text="Record some attendance first and a recovery plan will appear here." />
        ) : plan.unitsNeeded === 0 ? (
          <p className="safe small" style={{ margin: '8px 0 0' }}>
            ✓ You are at or above your {policy.minPercent}% requirement. Keep it up!
          </p>
        ) : (
          <>
            <p style={{ margin: '8px 0' }}>
              Attend the next <strong>{plan.sessionsNeeded.length}</strong> of your next{' '}
              {plan.sessionsAvailable} scheduled session(s)
              {' '}({fmtUnits(plan.unitsNeeded, policy.unitMode)} — {unitLabel(policy)})
              {' '}to reach <strong>{policy.minPercent}%</strong>.
            </p>
            {!plan.achievable && (
              <div className="notice danger">
                Not achievable within the next {plan.sessionsAvailable} scheduled sessions — even
                attending every one of them would leave you below {policy.minPercent}%.
                Check remaining-semester sessions in your timetable.
              </div>
            )}
            {plan.percentIfMissNext !== null && totals.percent !== null && (
              <p className="small muted">
                If you miss just the very next session: {plan.percentIfMissNext.toFixed(1)}%
                {' '}(currently {totals.percent.toFixed(1)}%).
              </p>
            )}
            {plan.sessionsNeeded.length > 0 && upcoming.length > 0 && (
              <div className="table-wrap mt">
                <table className="data">
                  <thead><tr><th>Date</th><th>Subject</th><th>Time</th></tr></thead>
                  <tbody>
                    {upcoming.slice(0, Math.min(plan.sessionsNeeded.length, 8)).map((s) => (
                      <tr key={`${s.date}-${s.subjectName}-${s.startMin}`}>
                        <td>{s.date}</td><td>{s.subjectName}</td>
                        <td>{Math.round(s.durationMinutes / 6) / 10} h</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {plan.sessionsNeeded.length > 8 && (
                  <p className="hint">+ {plan.sessionsNeeded.length - 8} more…</p>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Projections */}
      <div className="card">
        <h2>What-if projections <span className="badge info">informational</span></h2>
        <p className="hint">These are simulations only — no attendance is recorded.</p>
        <div className="stat-grid">
          <div className="stat">
            <div className="value safe">{attendAll.percent === null ? '—' : `${attendAll.percent.toFixed(1)}%`}</div>
            <div className="label">If I attend all upcoming sessions</div>
          </div>
          <div className="stat">
            <div className="value warning">{missTwo.percent === null ? '—' : `${missTwo.percent.toFixed(1)}%`}</div>
            <div className="label">If I miss the next 2 sessions</div>
          </div>
        </div>
      </div>

      {/* Subjects */}
      <div className="card">
        <div className="flex-between">
          <h2 style={{ margin: 0 }}>Subject-wise</h2>
          <a className="small" href="#/subjects">All subjects →</a>
        </div>
        {subjectTotals.length === 0 ? (
          <Empty text="No attendance recorded yet." />
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Subject</th><th>Attended</th><th>Conducted</th><th>%</th></tr></thead>
              <tbody>
                {subjectTotals.slice(0, 6).map((s) => (
                  <tr key={s.subjectId}>
                    <td><a href={`#/subjects/${s.subjectId}`}>{s.subjectName}</a></td>
                    <td>{fmtUnits(s.attendedUnits, policy.unitMode)}</td>
                    <td>{fmtUnits(s.conductedUnits, policy.unitMode)}</td>
                    <td className={s.percent === null ? 'muted'
                      : s.percent >= policy.minPercent ? 'safe'
                      : s.percent >= policy.defaulterPercent ? 'warning' : 'defaulter'}>
                      {s.percent === null ? '—' : `${s.percent.toFixed(1)}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Week at a glance (v0.2): swipeable week strip + inline marking */}
      <WeekAtGlance />
    </>
  );
}
