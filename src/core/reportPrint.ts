/**
 * Printable semester report (v0.3d). PURE HTML builder — no dependencies.
 * The app writes the HTML into a hidden iframe and calls its print dialog,
 * which yields a clean printout or "Save as PDF" on every platform.
 */
import type { AttendanceRecord, Policy, Profile } from './types';
import type { SubjectTotals, UnitTotals } from './engine';
import { statusFor } from './engine';

export interface ReportData {
  profile: Profile;
  policy: Policy;
  subjectTotals: SubjectTotals[];
  overall: UnitTotals;
  records: AttendanceRecord[];
  from?: string;   // 'YYYY-MM-DD' optional range start
  to?: string;     // optional range end (inclusive)
  generatedAt?: string;
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const pct = (p: number | null): string => (p === null ? '—' : `${p.toFixed(1)}%`);

/** Status word for the report (plain text — prints fine in black & white). */
function statusWord(percent: number | null, policy: Policy): string {
  const level = statusFor(percent, policy);
  return { safe: 'Safe', warning: 'Warning', defaulter: 'Defaulter', no_data: 'No data' }[level];
}

/**
 * Build a complete, standalone, print-ready HTML document for the semester
 * attendance report. Suitable for window.print() / Save-as-PDF and for
 * emailing as-is (records submission).
 */
export function buildSemesterReportHtml(d: ReportData): string {
  const { profile, policy, subjectTotals, overall, records } = d;
  const generatedAt = d.generatedAt ?? new Date().toISOString();

  const range = d.from && d.to
    ? `${d.from} to ${d.to}`
    : d.from
      ? `from ${d.from}`
      : 'full period';

  const counts = records.reduce((c,r) => {
    if (r.cancelled || r.status === 'unmarked') return c;
    if (r.balance) {
      c.present += r.balance.attended;
      c.absent += r.balance.conducted - r.balance.attended;
    } else c[r.status]++;
    return c;
  }, { present:0, absent:0, partial:0 });
  const { present, absent, partial } = counts;
  const conducted = present + absent + partial;

  const unitWord = policy.unitMode === 'hours' ? 'attended hours'
    : policy.unitMode === 'periods' ? 'attended periods' : 'attended classes';

  const subjectRows = subjectTotals.map((s) => `
      <tr>
        <td>${esc(s.subjectName)}</td>
        <td class="num">${s.conductedUnits.toFixed(1)}</td>
        <td class="num">${s.attendedUnits.toFixed(1)}</td>
        <td class="num">${pct(s.percent)}</td>
        <td>${s.absences}</td>
        <td>${statusWord(s.percent, policy)}</td>
      </tr>`).join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Attendance Report — ${esc(profile.name)}</title>
<style>
  /* Print-first styling: black on white, A4/Letter friendly. */
  * { box-sizing: border-box; }
  body { font-family: Georgia, 'Times New Roman', serif; color: #111; margin: 0; padding: 24px; font-size: 12px; }
  h1 { font-size: 20px; margin: 0 0 2px; }
  h2 { font-size: 14px; margin: 22px 0 6px; border-bottom: 1px solid #999; padding-bottom: 3px; }
  .sub { color: #444; margin: 0 0 4px; }
  .meta { color: #666; font-size: 10.5px; margin-bottom: 14px; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th, td { border: 1px solid #999; padding: 5px 7px; text-align: left; }
  th { background: #eee; font-size: 11px; text-transform: uppercase; letter-spacing: .03em; }
  td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
  .summary td { border: none; padding: 3px 0; }
  .summary td:first-child { color: #444; width: 45%; }
  .sig { margin-top: 48px; display: flex; gap: 40px; }
  .sig div { flex: 1; border-top: 1px solid #111; padding-top: 4px; color: #444; font-size: 10.5px; }
  .foot { margin-top: 26px; color: #888; font-size: 9.5px; }
  @page { margin: 18mm; }
  @media print { body { padding: 0; } .no-print { display: none; } }
</style>
</head>
<body>
  <h1>Attendance Report</h1>
  <p class="sub"><strong>${esc(profile.name)}</strong>${profile.college ? ` — ${esc(profile.college)}` : ''}</p>
  <p class="sub">${esc(profile.course ?? '')}${profile.department ? `, ${esc(profile.department)}` : ''}${profile.semester ? ` · Semester ${esc(profile.semester)}` : ''}${profile.section ? ` · Section ${esc(profile.section)}` : ''}</p>
  <p class="meta">Period: ${esc(range)} · Academic year ${esc(profile.academicYear ?? '—')} · Generated ${esc(generatedAt.slice(0, 10))} by AttendWise</p>

  <h2>Summary</h2>
  <table class="summary">
    <tr><td>Overall attendance</td><td><strong>${pct(overall.percent)}</strong></td></tr>
    <tr><td>Requirement (this profile)</td><td>${policy.minPercent}% minimum, defaulter below ${policy.defaulterPercent}%</td></tr>
    <tr><td>Status</td><td>${statusWord(overall.percent, policy)}</td></tr>
    <tr><td>Sessions conducted (marked)</td><td>${conducted}</td></tr>
    <tr><td>Present / Absent / Partial</td><td>${present} / ${absent} / ${partial}</td></tr>
    <tr><td>Total ${esc(unitWord)}</td><td>${overall.attendedUnits.toFixed(1)}</td></tr>
  </table>

  <h2>Subject-wise attendance</h2>
  ${subjectTotals.length === 0
    ? '<p>No subject data.</p>'
    : `<table>
    <thead>
      <tr><th>Subject</th><th class="num">Conducted</th><th class="num">Attended</th><th class="num">Percent</th><th class="num">Absences</th><th>Status</th></tr>
    </thead>
    <tbody>${subjectRows}
    </tbody>
  </table>`}

  <h2>Declaration</h2>
  <p>I declare that the above attendance particulars are true and correct to the best of my knowledge.</p>
  <div class="sig">
    <div>Student signature &amp; date</div>
    <div>Class teacher / mentor</div>
    <div>Head of department</div>
  </div>

  <p class="foot">Units: ${esc(policy.unitMode)}. Attendance computed with duration-weighted sessions
  (see AttendWise engine). This report is informational; the college's official records govern.</p>
</body>
</html>`;
}

/**
 * Print the report via a hidden iframe (works on mobile browsers too;
 * no popup blockers involved). The print dialog offers "Save as PDF".
 */
export function printSemesterReport(d: ReportData): void {
  const html = buildSemesterReportHtml(d);
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;width:0;height:0;border:0;';
  document.body.appendChild(iframe);
  const cleanup = () => { setTimeout(() => iframe.remove(), 1000); };
  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  };
  iframe.srcdoc = html;
}

/** Convenience filename for a saved report. */
export function reportFilename(profileName: string, d?: { from?: string; to?: string }): string {
  const slug = profileName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'student';
  const range = d?.from && d?.to ? `-${d.from}_${d.to}` : '';
  return `attendwise-report-${slug}${range}.html`;
}
