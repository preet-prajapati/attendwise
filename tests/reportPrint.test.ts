/**
 * Report-print tests (v0.3d). Pure string builder — no DOM needed.
 */
import { describe, it, expect } from 'vitest';
import { buildSemesterReportHtml, reportFilename } from '../src/core/reportPrint';
import { computeTotals, subjectBreakdown, overallAttendance } from '../src/core/engine';
import type { AttendanceRecord, Policy, Profile } from '../src/core/types';

const policy: Policy = {
  profileId: 'p1',
  unitMode: 'hours',
  minPercent: 75,
  warningPercent: 75,
  defaulterPercent: 65,
  periodLengthMinutes: 60,
  overallMethod: 'total_units',
  allowPartial: true,
};

const profile: Profile = {
  id: 'p1',
  name: 'Aisha <Khan> & Co',
  college: 'State College',
  course: 'B.Tech',
  department: 'CSE',
  semester: '4',
  academicYear: '2026-27',
  section: 'A',
  createdAt: '',
};

function rec(p: Partial<AttendanceRecord> & Pick<AttendanceRecord, 'date' | 'subjectId' | 'durationMinutes' | 'status'>): AttendanceRecord {
  return {
    id: 0, profileId: 'p1',
    subjectNameSnapshot: p.subjectId,
    startMin: 540, endMin: 540 + p.durationMinutes,
    attendedMinutes: p.status === 'present' ? p.durationMinutes : 0,
    cancelled: false, updatedAt: '', editedCount: 0, audit: [],
    ...p,
  } as AttendanceRecord;
}

const records = [
  rec({ date: '2026-01-05', subjectId: 'Maths', durationMinutes: 60, status: 'present' }),
  rec({ date: '2026-01-06', subjectId: 'Maths', durationMinutes: 60, status: 'present' }),
  rec({ date: '2026-01-07', subjectId: 'Maths', durationMinutes: 60, status: 'absent' }),
  rec({ date: '2026-01-08', subjectId: 'Maths', durationMinutes: 60, status: 'present' }),
];

function build(over = {}) {
  return buildSemesterReportHtml({
    profile, policy,
    subjectTotals: subjectBreakdown(records, policy),
    overall: overallAttendance(records, policy),
    records,
    generatedAt: '2026-12-25T00:00:00.000Z',
    ...over,
  });
}

describe('buildSemesterReportHtml', () => {
  it('produces a full standalone HTML document', () => {
    const html = build();
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('Attendance Report');
    expect(html).toContain('</html>');
  });

  it('includes student identity and range', () => {
    const html = build({ from: '2026-01-01', to: '2026-05-31' });
    expect(html).toContain('Aisha &lt;Khan&gt; &amp; Co'); // escaped
    expect(html).toContain('B.Tech');
    expect(html).toContain('CSE');
    expect(html).toContain('Semester 4');
    expect(html).toContain('2026-01-01 to 2026-05-31');
  });

  it('shows the correct percentages and status', () => {
    const html = build();
    expect(html).toContain('75.0%'); // 3/4
    expect(html).toContain('Safe');
  });

  it('shows Defaulter status when below the line', () => {
    const bad = [
      rec({ date: '2026-01-05', subjectId: 'Maths', durationMinutes: 60, status: 'absent' }),
      rec({ date: '2026-01-06', subjectId: 'Maths', durationMinutes: 60, status: 'absent' }),
      rec({ date: '2026-01-07', subjectId: 'Maths', durationMinutes: 60, status: 'absent' }),
      rec({ date: '2026-01-08', subjectId: 'Maths', durationMinutes: 60, status: 'present' }),
    ];
    const html = buildSemesterReportHtml({
      profile, policy,
      subjectTotals: subjectBreakdown(bad, policy),
      overall: overallAttendance(bad, policy),
      records: bad,
    });
    expect(html).toContain('25.0%');
    expect(html).toContain('Defaulter');
  });

  it('renders subject rows and a signature block', () => {
    const html = build();
    expect(html).toContain('Maths');
    expect(html).toContain('Student signature');
  });

  it('handles the no-data case gracefully', () => {
    const html = buildSemesterReportHtml({
      profile, policy,
      subjectTotals: [],
      overall: computeTotals([], policy),
      records: [],
    });
    expect(html).toContain('No subject data');
    expect(html).toContain('—'); // em dash for null percent
  });

  it('escapes HTML in user-provided strings', () => {
    const html = build({
      profile: { ...profile, college: '<script>alert(1)</script>' },
    });
    expect(html).not.toContain('<script>alert');
    expect(html).toContain('&lt;script&gt;');
  });
});

describe('reportFilename', () => {
  it('slugs the profile name', () => {
    expect(reportFilename('Aisha Khan')).toBe('attendwise-report-aisha-khan.html');
  });
  it('includes the range when given', () => {
    expect(reportFilename('A K', { from: '2026-01-01', to: '2026-06-01' }))
      .toBe('attendwise-report-a-k-2026-01-01_2026-06-01.html');
  });
  it('falls back for empty names', () => {
    expect(reportFilename('  ')).toBe('attendwise-report-student.html');
  });
});
