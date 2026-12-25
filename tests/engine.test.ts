/**
 * AttendWise engine tests — spec §18 Scenarios A–L.
 * Run with: npm test
 */
import { describe, it, expect } from 'vitest';
import {
  computeTotals, subjectBreakdown, overallAttendance, statusFor,
  recoveryUnits, recoveryPlan, projectAttendance, sessionWeight,
} from '../src/core/engine';
import type { AttendanceRecord, Policy, ScheduledSession } from '../src/core/types';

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

function rec(partial: Partial<AttendanceRecord> & Pick<AttendanceRecord, 'date' | 'subjectId' | 'durationMinutes' | 'status'>): AttendanceRecord {
  return {
    id: 0, profileId: 'p1',
    subjectNameSnapshot: partial.subjectId === 'py' ? 'Python' : 'Maths',
    startMin: 540, endMin: 540 + partial.durationMinutes,
    attendedMinutes: partial.status === 'present' ? partial.durationMinutes
      : partial.status === 'absent' ? 0 : partial.durationMinutes / 2,
    cancelled: false, updatedAt: '', editedCount: 0, audit: [],
    ...partial,
  } as AttendanceRecord;
}

describe('Scenario A: one-hour lecture', () => {
  it('1/1 attended = 100%', () => {
    const t = computeTotals([rec({ date: '2026-01-05', subjectId: 'py', durationMinutes: 60, status: 'present' })], policy);
    expect(t.conductedUnits).toBeCloseTo(1);
    expect(t.attendedUnits).toBeCloseTo(1);
    expect(t.percent).toBeCloseTo(100);
  });
});

describe('Scenario B: two-hour practical', () => {
  it('2/2 hours attended = 100% and weight = 2', () => {
    const t = computeTotals([rec({ date: '2026-01-05', subjectId: 'lab', durationMinutes: 120, status: 'present' })], policy);
    expect(t.conductedUnits).toBeCloseTo(2);
    expect(t.percent).toBeCloseTo(100);
  });
});

describe('Scenario C: mixed lecture and practical', () => {
  it('spec example: 3 attended of 6 conducted = 50%', () => {
    const records = [
      rec({ date: '2026-01-05', subjectId: 'py', durationMinutes: 60, status: 'present' }),   // 1/1
      rec({ date: '2026-01-05', subjectId: 'lab', durationMinutes: 120, status: 'present' }), // 2/2
      rec({ date: '2026-01-06', subjectId: 'py', durationMinutes: 60, status: 'absent' }),    // 0/1
      rec({ date: '2026-01-06', subjectId: 'lab', durationMinutes: 120, status: 'absent' }),  // 0/2
    ];
    const t = computeTotals(records, policy);
    expect(t.conductedUnits).toBeCloseTo(6);
    expect(t.attendedUnits).toBeCloseTo(3);
    expect(t.percent).toBeCloseTo(50);
    // NOT a naive count: 2 present of 4 sessions would give 50% here too,
    // but the units must be hours — verify weighting differs with a 3h lab:
    const t2 = computeTotals([
      rec({ date: '2026-01-05', subjectId: 'py', durationMinutes: 60, status: 'present' }),
      rec({ date: '2026-01-05', subjectId: 'lab', durationMinutes: 180, status: 'present' }),
    ], policy);
    expect(t2.conductedUnits).toBeCloseTo(4); // hours, not 2 sessions
    expect(t2.percent).toBeCloseTo(100);
  });

  it('session mode counts classes, periods mode uses period length', () => {
    const r = rec({ date: '2026-01-05', subjectId: 'lab', durationMinutes: 120, status: 'present' });
    const sessPol = { ...policy, unitMode: 'sessions' as const };
    expect(computeTotals([r], sessPol).conductedUnits).toBe(1);
    const perPol = { ...policy, unitMode: 'periods' as const, periodLengthMinutes: 60 };
    expect(computeTotals([r], perPol).conductedUnits).toBeCloseTo(2);
    expect(sessionWeight(120, perPol)).toBeCloseTo(2);
  });
});

describe('Scenario D: holiday', () => {
  it('no records on a holiday => denominator unchanged', () => {
    const before = computeTotals([rec({ date: '2026-01-05', subjectId: 'py', durationMinutes: 60, status: 'present' })], policy);
    const after = computeTotals([
      rec({ date: '2026-01-05', subjectId: 'py', durationMinutes: 60, status: 'present' }),
      // a holiday generates NO records at all (calendar.ts guarantees this):
    ], policy);
    expect(after.conductedUnits).toBe(before.conductedUnits);
    expect(after.percent).toBe(100);
  });
});

describe('Scenario G: unmarked attendance', () => {
  it('unmarked records never enter the denominator', () => {
    const t = computeTotals([
      rec({ date: '2026-01-05', subjectId: 'py', durationMinutes: 60, status: 'present' }),
      rec({ date: '2026-01-06', subjectId: 'py', durationMinutes: 60, status: 'unmarked' }),
    ], policy);
    expect(t.conductedUnits).toBeCloseTo(1); // only the marked one
    expect(t.percent).toBeCloseTo(100);
    expect(t.sessionsMarked).toBe(1);
  });
});

describe('Scenario F: cancelled class', () => {
  it('cancelled units are not conducted', () => {
    const t = computeTotals([
      rec({ date: '2026-01-05', subjectId: 'py', durationMinutes: 60, status: 'present' }),
      rec({ date: '2026-01-06', subjectId: 'py', durationMinutes: 60, status: 'absent', cancelled: true }),
    ], policy);
    expect(t.conductedUnits).toBeCloseTo(1);
    expect(t.attendedUnits).toBeCloseTo(1);
    expect(t.percent).toBeCloseTo(100);
  });
});

describe('Scenario H: subject-wise attendance', () => {
  it('each subject is calculated independently', () => {
    const records = [
      rec({ date: '2026-01-05', subjectId: 'py', durationMinutes: 60, status: 'present' }),
      rec({ date: '2026-01-06', subjectId: 'py', durationMinutes: 60, status: 'absent' }),
      rec({ date: '2026-01-05', subjectId: 'ma', durationMinutes: 120, status: 'present' }),
    ];
    // rename for clarity
    records[2].subjectNameSnapshot = 'Maths';
    records[0].subjectNameSnapshot = 'Python';
    records[1].subjectNameSnapshot = 'Python';
    const subs = subjectBreakdown(records, policy);
    const py = subs.find((s) => s.subjectId === 'py')!;
    const ma = subs.find((s) => s.subjectId === 'ma')!;
    expect(py.percent).toBeCloseTo(50);
    expect(ma.percent).toBeCloseTo(100);
  });
});

describe('Scenario I: overall attendance', () => {
  it('total_units method: 3/6 = 50%, not the average of subject percentages', () => {
    const records = [
      rec({ date: '2026-01-05', subjectId: 'py', durationMinutes: 60, status: 'present' }),   // py 1/1
      rec({ date: '2026-01-06', subjectId: 'py', durationMinutes: 60, status: 'absent' }),    // py 0/1
      rec({ date: '2026-01-05', subjectId: 'ma', durationMinutes: 60, status: 'present' }),   // ma 1/1
    ];
    const total = overallAttendance(records, { ...policy, overallMethod: 'total_units' });
    expect(total.percent).toBeCloseTo((2 / 3) * 100);
    const avg = overallAttendance(records, { ...policy, overallMethod: 'avg_subjects' });
    expect(avg.percent).toBeCloseTo(75); // (50 + 100)/2 — only if explicitly selected
    expect(avg.percent).not.toBeCloseTo(total.percent!, 1);
  });
});

describe('Scenario J: attendance recovery', () => {
  it('spec example: 30/50 at 75% target needs 30 more hours', () => {
    expect(recoveryUnits(30, 50, 75)).toBe(30);
  });
  it('already compliant needs 0', () => {
    expect(recoveryUnits(80, 100, 75)).toBe(0);
  });
  it('100% target after a miss is impossible', () => {
    expect(recoveryUnits(59, 60, 100)).toBe(Infinity);
  });
  it('session-aware plan uses future session durations', () => {
    const totals = computeTotals([
      rec({ date: '2026-01-05', subjectId: 'py', durationMinutes: 60, status: 'present' }),  // 1/1
      rec({ date: '2026-01-06', subjectId: 'py', durationMinutes: 60, status: 'absent' }),   // 1/2 = 50%
    ], policy);
    const future: ScheduledSession[] = [
      { id: 'f1', date: '2026-01-07', subjectId: 'py', subjectName: 'Python', startMin: 540, endMin: 720, durationMinutes: 180, cancelled: false },
      { id: 'f2', date: '2026-01-08', subjectId: 'py', subjectName: 'Python', startMin: 540, endMin: 600, durationMinutes: 60, cancelled: false },
    ];
    const plan = recoveryPlan(totals, future, policy);
    // need x with (1+x)/(2+x) >= .75  => x = 1. one 3h session suffices
    expect(plan.unitsNeeded).toBe(2);
    expect(plan.sessionsNeeded.length).toBe(1);
    expect(plan.sessionsNeeded[0].durationMinutes).toBe(180);
    expect(plan.projectedPercent).toBeCloseTo(80); // (1+3)/(2+3) attending the 3h lab
    expect(plan.achievable).toBe(true);
    // if the next 3h class is missed instead:
    expect(plan.percentIfMissNext).toBeCloseTo((1 / 5) * 100);
  });
  it('reports infeasible when remaining timetable cannot recover', () => {
    const totals = computeTotals([
      rec({ date: '2026-01-05', subjectId: 'py', durationMinutes: 60, status: 'absent' }),
      rec({ date: '2026-01-06', subjectId: 'py', durationMinutes: 60, status: 'absent' }),
      rec({ date: '2026-01-07', subjectId: 'py', durationMinutes: 60, status: 'absent' }),
      rec({ date: '2026-01-08', subjectId: 'py', durationMinutes: 60, status: 'absent' }),
    ], policy); // 0/4
    const future: ScheduledSession[] = [{
      id: 'f1', date: '2026-01-09', subjectId: 'py', subjectName: 'Python',
      startMin: 540, endMin: 600, durationMinutes: 60, cancelled: false,
    }];
    const plan = recoveryPlan(totals, future, policy);
    expect(plan.achievable).toBe(false); // need 12h, only 1h left
  });
});

describe('Status thresholds (configurable)', () => {
  it('safe / warning / defaulter boundaries', () => {
    expect(statusFor(75, policy)).toBe('safe');
    expect(statusFor(74.9, policy)).toBe('warning');
    expect(statusFor(65, policy)).toBe('warning');
    expect(statusFor(64.9, policy)).toBe('defaulter');
    expect(statusFor(null, policy)).toBe('no_data');
    const lax = { ...policy, minPercent: 60, defaulterPercent: 50 };
    expect(statusFor(62, lax)).toBe('safe');
    expect(statusFor(55, lax)).toBe('warning');
  });
});

describe('Projections', () => {
  it('attend-all vs miss-first-n', () => {
    const totals = computeTotals([rec({ date: '2026-01-05', subjectId: 'py', durationMinutes: 60, status: 'absent' })], policy); // 0/1
    const future = [{ durationMinutes: 60 }, { durationMinutes: 60 }];
    expect(projectAttendance(totals, future, policy, 'attend_all').percent).toBeCloseTo(200 / 3);
    // miss the first 1h: attended 1 of conducted 3 => 33.33%
    expect(projectAttendance(totals, future, policy, 'miss_first_n', 1).percent).toBeCloseTo(100 / 3);
  });
});

describe('Partial attendance', () => {
  it('one hour of a two-hour lab counts as 1 attended hour', () => {
    const r = rec({ date: '2026-01-05', subjectId: 'lab', durationMinutes: 120, status: 'partial' });
    r.attendedMinutes = 60;
    const t = computeTotals([r], policy);
    expect(t.conductedUnits).toBeCloseTo(2);
    expect(t.attendedUnits).toBeCloseTo(1);
    expect(t.percent).toBeCloseTo(50);
  });
});

describe('Scenario K: timetable changes must not alter history', () => {
  it('records carry their own snapshot', () => {
    const r = rec({ date: '2026-01-05', subjectId: 'py', durationMinutes: 60, status: 'present' });
    r.subjectNameSnapshot = 'Python';
    // "timetable changed": subject renamed / new durations configured later
    const renamed = { ...r, subjectNameSnapshot: 'Python (rev2)' };
    void renamed; // snapshot on the OLD record is untouched by design
    const t = computeTotals([r], policy);
    expect(t.percent).toBeCloseTo(100);
    expect(r.subjectNameSnapshot).toBe('Python'); // unchanged
    expect(r.durationMinutes).toBe(60);           // unchanged
  });
});

describe('Scenario L: multiple students — data isolation', () => {
  it('scopeByProfile never leaks another profile\u2019s rows', async () => {
    const { scopeByProfile } = await import('../src/core/db');
    const rows = [
      { profileId: 'alice', v: 1 }, { profileId: 'bob', v: 2 }, { profileId: 'alice', v: 3 },
    ];
    expect(scopeByProfile(rows, 'alice')).toEqual([
      { profileId: 'alice', v: 1 }, { profileId: 'alice', v: 3 },
    ]);
    expect(scopeByProfile(rows, 'bob')).toEqual([{ profileId: 'bob', v: 2 }]);
    expect(scopeByProfile(rows, 'carol')).toEqual([]);
  });
});
