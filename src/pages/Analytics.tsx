import { Outlook } from '../components/Outlook';
import { Awards, Heatmap } from '../components/Activity';
/**
 * Analytics (spec §8.4): trends, subject comparison, distribution, projections.
 * All charts come from the shared, dependency-free chart components.
 */
import { forecastSlots } from '../core/planner';
import { LeavePlanner } from '../components/LeavePlanner';
import { useState } from 'react';
import { useApp, useDerived } from '../state';
import { toCalendarConfig } from '../core/db';
import { todayISO, upcomingSessions } from '../core/calendar';
import { computeTotals, projectAttendance, subjectBreakdown } from '../core/engine';
import { DEFAULT_RULES, resolveRule, computeEligibility } from '../core/eligibility';
import { BarChart, LineChart } from '../components/charts';
import { Empty } from '../components/ui';

function Stat({ value, label, color }: { value: string | number; label: string; color?: string }) {
  return (
    <div className="stat">
      <div className="value" style={color ? { color } : undefined}>{value}</div>
      <div className="label">{label}</div>
    </div>
  );
}

export function Analytics() {
  const { data } = useApp();
  const d = useDerived();
  if (!data || !d) return null;
  const { totals, subjectTotals } = d;
  const policy = data.policy;

  // Monthly trend
  const months = new Map<string, typeof data.records>();
  for (const r of data.records) {
    if (r.balance || r.cancelled) continue;
    const key = r.date.slice(0, 7);
    if (!months.has(key)) months.set(key, []);
    months.get(key)!.push(r);
  }
  const monthKeys = [...months.keys()].sort();
  const monthlyPercents = monthKeys.map((k) => computeTotals(months.get(k)!, policy).percent ?? 0);
  const monthLabels = monthKeys.map((k) => {
    const [y, m] = k.split('-');
    return `${m}/${String(y).slice(2)}`;
  });

  // Absence distribution by subject
  const absBySubject = subjectBreakdown(data.records, policy, data.subjects)
    .map((s) => ({ label: s.subjectName.slice(0, 8), value: s.absences }))
    .filter((x) => x.value > 0);

  // Status distribution
  const statusCounts = {
    present: data.records.filter((r) => !r.balance && !r.cancelled && r.status === 'present').length,
    absent: data.records.filter((r) => !r.balance && !r.cancelled && r.status === 'absent').length,
    partial: data.records.filter((r) => !r.balance && !r.cancelled && r.status === 'partial').length,
  };
  const imported=data.records.filter(r=>r.balance && !r.cancelled && r.status!=='unmarked');
  for(const row of imported){
    statusCounts.present+=row.balance!.attended;
    statusCounts.absent+=row.balance!.conducted-row.balance!.attended;
  }
  const statusTotal = statusCounts.present + statusCounts.absent + statusCounts.partial;

  // Exam eligibility (v0.3c): user picks a defaulter-rule preset; defaults to their policy.
  const [section,setSection]=useState(location.hash.endsWith('/leave')?'Plan leave':'Trends');
  const [ruleId, setRuleId] = useState('policy');
  const rule = resolveRule(ruleId, policy);
  const elig = computeEligibility(subjectTotals, totals, rule, policy);

  const cfg = toCalendarConfig(data);
  const upcoming = forecastSlots(data);
  const attendAll = projectAttendance(totals, upcoming, policy, 'attend_all');
  const missOne = projectAttendance(totals, upcoming, policy, 'miss_first_n', 1);
  const missTwo = projectAttendance(totals, upcoming, policy, 'miss_first_n', 2);

  return (
    <>
      <div className="flex-between page-title"><h1>Insights</h1><a href="#/whatif" className="btn small">Simulator ↗</a></div>
      <div className="day-filters">
        {['Trends','Plan leave','Eligibility','Activity','Outlook'].map(tab=>
          <button key={tab} onClick={()=>setSection(tab)} aria-pressed={section===tab}>{tab}</button>)}
      </div>
      {section==='Outlook' && <Outlook/>}
      {section==='Activity' && <><Heatmap data={data}/><Awards data={data}/></>}
      <div hidden={section!=='Plan leave'}><LeavePlanner/></div>
      <div hidden={section!=='Trends'} className="trends">
      <div className="card">
        <div className="flex-between"><h2>Logged classes</h2><a href="#/history">History ↗</a></div>
        {statusTotal>0 && <div className="segments" aria-hidden="true">
          {([['present','green'],['absent','red'],['partial','amber']] as const).map(([key,color])=>
            <i key={key} style={{width:statusCounts[key]/statusTotal*100+'%',background:'var(--'+color+')'}}/>)}
        </div>}
        <div className="stat-grid">
          <Stat value={statusCounts.present} label={`Present (${Math.round((statusCounts.present / (statusTotal || 1)) * 100)}%)`} color="var(--green)" />
          <Stat value={statusCounts.absent} label={`Absent (${Math.round((statusCounts.absent / (statusTotal || 1)) * 100)}%)`} color="var(--red)" />
          <Stat value={statusCounts.partial} label="Partial" color="var(--amber)" />
        </div>
        {imported.length>0 && <p className="hint">Includes imported totals. Monthly trends use dated marks only.</p>}
      </div>

      <div className="card">
        <h2>Overall monthly trend</h2>
        {monthKeys.length < 2
          ? <Empty text="At least two months of data are needed for a trend line." />
          : <LineChart target={policy.minPercent}
              labels={monthLabels}
              series={[{ name: 'Attendance %', values: monthlyPercents, color: 'var(--primary)' }]}
              height={220}
            />}
      </div>

      <div className="card">
        <h2>Subject comparison</h2>
        {subjectTotals.length === 0
          ? <Empty text="No subject data yet." />
          : <BarChart target={policy.minPercent}
              data={subjectTotals.map((s) => ({ label: s.subjectName.slice(0, 8), value: s.percent ?? 0 }))}
              height={220}
              color="var(--primary)"
            />}

      </div>

      <div className="card">
        <h2>Absences by subject</h2>
        {absBySubject.length === 0
          ? <Empty text="No absences recorded — great job!" />
          : <BarChart target={null} formatValue={v=>v+' missed'} data={absBySubject} height={200} color="var(--red)" />}
      </div>

      </div>
      <div hidden={section!=='Eligibility'} className="card">
        <h2>Exam eligibility</h2>
        <div className="flex-between mb">
          <label className="small muted" htmlFor="rule-select">Defaulter rule</label>
          <select
            id="rule-select"
            value={ruleId}
            onChange={(e) => setRuleId(e.target.value)}
            style={{ maxWidth: '60%' }}
          >
            {DEFAULT_RULES.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </div>
        <p className="hint">{rule.description}</p>
        <div className="stat-grid mb">
          <Stat
            value={`${elig.eligibleCount}/${elig.totalCount}`}
            label="Subjects eligible"
            color={elig.allEligible ? 'var(--green)' : elig.eligibleCount < elig.totalCount ? 'var(--amber)' : undefined}
          />
          <Stat
            value={elig.overall.percent === null ? '—' : `${elig.overall.percent.toFixed(1)}%`}
            label="Overall attendance"
          />
        </div>
        {elig.totalCount === 0 ? (
          <Empty text="No subject data yet — eligibility appears once you have marked sessions." />
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr><th>Subject</th><th>Attendance</th><th>Verdict</th><th>Needs</th></tr>
              </thead>
              <tbody>
                {elig.perSubject.map((s) => (
                  <tr key={s.subjectId}>
                    <td>
                      {s.subjectName}
                      {s.reasons.length > 0 && (
                        <div className="small muted">{s.reasons.join(' ')}</div>
                      )}
                    </td>
                    <td>{s.percent === null ? '—' : `${s.percent.toFixed(1)}%`}</td>
                    <td>
                      <span className={'badge ' + (s.verdict === 'eligible' ? 'safe'
                        : s.verdict === 'at-risk' ? 'warning'
                        : s.verdict === 'ineligible' ? 'defaulter' : 'neutral')}>
                        {s.verdict === 'no_data' ? 'No data' : s.verdict}
                      </span>
                    </td>
                    <td>
                      {s.verdict === 'eligible' ? '—'
                        : s.unreachable ? <span className="badge defaulter">not reachable</span>
                        : s.unitsToEligible === 0 ? '—'
                        : `${s.unitsToEligible} more units`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="hint">
          Informational only — your college’s own defaulter list decides. Rules are
          presets; set your own thresholds in Settings.
        </p>
      </div>

      {section==='Plan leave' && upcoming.length>0 && policy.overallMethod === 'total_units' && <div className="card">
        <h2>Projection scenarios <span className="badge info">informational</span></h2>
        <div className="stat-grid">
          <Stat value={totals.percent === null ? '—' : `${totals.percent.toFixed(1)}%`} label="Current" />
          <Stat
            value={attendAll.percent === null ? '—' : `${attendAll.percent.toFixed(1)}%`}
            label="Attend all upcoming"
            color={attendAll.percent !== null && attendAll.percent >= policy.minPercent ? 'var(--green)' : 'var(--amber)'}
          />
          <Stat
            value={missOne.percent === null ? '—' : `${missOne.percent.toFixed(1)}%`}
            label="Miss next 1"
            color="var(--amber)"
          />
          <Stat
            value={missTwo.percent === null ? '—' : `${missTwo.percent.toFixed(1)}%`}
            label="Miss next 2"
            color={missTwo.percent !== null && missTwo.percent < policy.defaulterPercent ? 'var(--red)' : 'var(--amber)'}
          />
        </div>
      </div>}
    </>
  );
}
