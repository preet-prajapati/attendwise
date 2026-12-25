/** v0.3: streaks & gentle nudges. Pure-function tests, no DOM. */
import { describe, expect, it } from 'vitest';
import { buildNudges, computeStreaks, isCleanDay, summarizeDays } from '../src/core/streaks';
import type { AttendanceRecord, Policy } from '../src/core/types';
import type { SubjectTotals } from '../src/core/engine';

let n = 0;
function rec(date: string, status: AttendanceRecord['status'], cancelled = false): AttendanceRecord {
  return {
    id: `r${n++}`, profileId: 'p1', date, subjectId: `s${n}`,
    subjectNameSnapshot: 'S', startMin: 540, endMin: 600,
    durationMinutes: 60, attendedMinutes: status === 'absent' ? 0 : 60,
    status, cancelled, updatedAt: '', editedCount: 0, audit: [],
  };
}

const POLICY: Policy = {
  profileId: 'p1', unitMode: 'sessions', minPercent: 75, warningPercent: 70,
  defaulterPercent: 60, periodLengthMinutes: 60, overallMethod: 'total_units', allowPartial: true,
};

describe('summarizeDays', () => {
  it('ignores cancelled sessions', () => {
    const days = summarizeDays([rec('2026-01-05', 'present'), rec('2026-01-05', 'absent', true)]);
    expect(days.get('2026-01-05')).toMatchObject({ conducted: 1, absent: 0 });
  });
  it('counts absences', () => {
    const days = summarizeDays([rec('2026-01-05', 'present'), rec('2026-01-05', 'absent')]);
    expect(days.get('2026-01-05')).toMatchObject({ conducted: 2, absent: 1 });
  });
  it('treats partial as not-absent (clean)', () => {
    expect(isCleanDay({ date: 'x', conducted: 1, absent: 0 })).toBe(true);
    expect(isCleanDay({ date: 'x', conducted: 0, absent: 0 })).toBe(false); // nothing conducted
  });
});

describe('computeStreaks', () => {
  const today = '2026-01-10'; // Saturday

  it('no records -> no streak', () => {
    expect(computeStreaks([], today)).toEqual({ current: 0, longest: 0, lastCleanDate: null });
  });

  it('counts consecutive clean days back to yesterday; unmarked today does not break', () => {
    const recs = [rec('2026-01-08', 'present'), rec('2026-01-09', 'present')];
    expect(computeStreaks(recs, today).current).toBe(2);
  });

  it('an absence yesterday breaks the current streak', () => {
    const recs = [rec('2026-01-08', 'present'), rec('2026-01-09', 'absent')];
    expect(computeStreaks(recs, today).current).toBe(0);
  });

  it('unmarked days (weekends/holidays) are neutral, not breakers', () => {
    // clean Mon 05, blank Tue-Sat(06-08), clean Fri-ish 09 + today 10
    const recs = [rec('2026-01-05', 'present'), rec('2026-01-09', 'present'), rec('2026-01-10', 'present')];
    const s = computeStreaks(recs, today);
    expect(s.current).toBe(3);   // the blank gap is invisible, never a breaker
    expect(s.longest).toBe(3);
  });

  it('finds the longest run across history', () => {
    const recs = [
      rec('2026-01-01', 'present'), rec('2026-01-02', 'present'), rec('2026-01-03', 'present'),
      rec('2026-01-04', 'absent'),
      rec('2026-01-07', 'present'), rec('2026-01-08', 'partial'),
    ];
    const s = computeStreaks(recs, today);
    expect(s.longest).toBe(3);           // the 3-day run; the absence resets
    expect(s.current).toBe(2);           // walk back: 08 clean, 07 clean, 06-05 invisible, 04 absent stops
    expect(s.lastCleanDate).toBe('2026-01-08');
  });

  it('cancelled-only days are not clean days', () => {
    const recs = [rec('2026-01-09', 'present', true)];
    expect(computeStreaks(recs, today).current).toBe(0);
  });
});

describe('buildNudges', () => {
  const base = { current: 0, longest: 0, lastCleanDate: null };
  const totals = (pct: number | null): SubjectTotals[] => ([{ subjectId: 's1', subjectName: 'Maths', percent: pct, attendedUnits: 0, conductedUnits: 0 } as SubjectTotals]);

  it('celebrates a 2+ day streak', () => {
    const out = buildNudges({ ...base, current: 3 }, [], POLICY, '2026-01-10', false);
    expect(out[0].icon).toBe('🔥');
    expect(out[0].text).toContain('3 clean days');
  });

  it('encourages after a good past run', () => {
    const out = buildNudges({ ...base, longest: 5 }, [], POLICY, '2026-01-10', false);
    expect(out[0].icon).toBe('🌱');
  });

  it('near-miss subject gets a goal-distance nudge, defaulter zone does not', () => {
    const near = buildNudges(base, totals(70), POLICY, '2026-01-10', false);
    expect(near.some((x) => x.icon === '🎯' && x.text.includes('5.0 points'))).toBe(true);
    const defaulter = buildNudges(base, totals(50), POLICY, '2026-01-10', false);
    expect(defaulter.some((x) => x.icon === '🎯')).toBe(false);
  });

  it('mentions unmarked today gently and caps at 3 nudges', () => {
    const out = buildNudges(
      { ...base, current: 4, longest: 4 }, totals(70), POLICY, '2026-01-10', true);
    expect(out.length).toBe(3);
    expect(out.some((x) => x.id === 'mark-today')).toBe(true);
  });

  it('no data, no streak -> silent', () => {
    expect(buildNudges(base, [], POLICY, '2026-01-10', false)).toEqual([]);
  });
});
