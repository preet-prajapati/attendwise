/**
 * Attendance history: month browser + CSV / text report export (spec §12).
 */
import { useState } from 'react';
import { useApp } from '../state';
import { toCalendarConfig } from '../core/db';
import { todayISO, fromISO } from '../core/calendar';
import { computeTotals } from '../core/engine';
import { exportCSV, download, reportText } from '../core/export';
import { printSemesterReport } from '../core/reportPrint';
import { overallAttendance, subjectBreakdown } from '../core/engine';
import { MonthCalendar } from '../components/MonthCalendar';
import { Empty, fmtRange } from '../components/ui';

export function History() {
  const { data } = useApp();
  const today = todayISO();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState<string | null>(null);
  if (!data) return null;

  const cfg = toCalendarConfig(data);
  const monthRecords = data.records
    .filter((r) => !r.balance && r.date.startsWith(month))
    .sort((a, b) => b.date.localeCompare(a.date) || b.startMin - a.startMin);
  const monthTotals = computeTotals(monthRecords, data.policy);
  const subjName = (id: string) => data.subjects.find((s) => s.id === id)?.name ?? 'Unknown';

  const shiftMonth = (delta: number) => {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const shown = selected ? monthRecords.filter((r) => r.date === selected) : monthRecords;

  return (
    <>
      <h1 style={{ fontSize: '1.2rem' }}>History</h1>
      {data.subjects.filter(s => s.balance).map(s => <p key={s.id} className="hint">{s.name} through {s.balance!.through} · {s.balance!.attended}/{s.balance!.conducted} included in totals</p>)}

      <div className="card">
        <div className="flex-between mb">
          <button className="btn small" onClick={() => shiftMonth(-1)} aria-label="Previous month">←</button>
          <strong>{fromISO(`${month}-01`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong>
          <button className="btn small" onClick={() => shiftMonth(1)} aria-label="Next month">→</button>
        </div>
        <MonthCalendar
          cfg={cfg}
          records={data.records}
          month={month}
          selected={selected}
          onSelect={setSelected}
          today={today}
        />
      </div>

      <div className="card">
        <div className="flex-between">
          <h2 style={{ margin: 0 }}>
            {selected ? `Records on ${selected}` : `All records in ${month}`}
          </h2>
          <span className="small muted">
            {monthTotals.percent === null ? 'no data' : `month: ${monthTotals.percent.toFixed(1)}%`}
          </span>
        </div>
        {shown.length === 0 ? (
          <Empty text="No attendance records for this selection." />
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Date</th><th>Subject</th><th>Time</th><th>Status</th><th>Attended</th></tr></thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id}>
                    <td>{r.date}</td>
                    <td>{subjName(r.subjectId)}</td>
                    <td>{fmtRange(r.startMin, r.endMin)}</td>
                    <td>
                      <span className={'badge ' + (r.status === 'present' ? 'safe' : r.status === 'absent' ? 'defaulter' : 'warning')}>
                        {r.status}{r.cancelled ? ' (cancelled)' : ''}
                      </span>
                    </td>
                    <td>{r.attendedMinutes}/{r.durationMinutes} min{r.editedCount > 0 ? ' · edited' : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Export</h2>
        <div className="btn-row">
          <button className="btn" onClick={() => exportCSV(data.records)}>⬇ CSV export</button>
          <button className="btn" onClick={() => download(`attendwise-report-${today}.txt`, reportText(data, overallAttendance(data.records,data.policy,data.subjects).percent), 'text/plain')}>
            ⬇ Text report
          </button>
          <button
            className="btn primary"
            onClick={() => printSemesterReport({
              profile: data.profile,
              policy: data.policy,
              subjectTotals: subjectBreakdown(data.records, data.policy, data.subjects),
              overall: overallAttendance(data.records, data.policy,data.subjects),
              records: data.records,
            })}
          >
            🖨 Print / PDF report
          </button>
        </div>
        <p className="hint">
          CSV opens in Excel / Google Sheets. The print report is a formatted semester sheet
          (choose “Save as PDF” in the print dialog) — suitable for records submission.
          Full JSON backup lives under Settings → Data.
        </p>
      </div>
    </>
  );
}
