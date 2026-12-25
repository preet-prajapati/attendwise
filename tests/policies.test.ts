/**
 * Per-subject policy overrides (v0.3) — spec: "Multiple policies per subject
 * (e.g. labs vs lectures weighted differently)".
 */
import { describe, it, expect } from 'vitest';
import {
  computeTotals, subjectBreakdown, overallAttendance, policyForSubject, statusFor,
} from '../src/core/engine';
import type { AttendanceRecord, Policy, Subject } from '../src/core/types';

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
    id: '', profileId: 'p1',
    subjectNameSnapshot: partial.subjectId === 'lab' ? 'Lab' : 'Lecture',
    startMin: 540, endMin: 540 + partial.durationMinutes,
    attendedMinutes: partial.status === 'present' ? partial.durationMinutes
      : partial.status === 'absent' ? 0 : partial.durationMinutes / 2,
    cancelled: false, updatedAt: '', editedCount: 0, audit: [],
    ...partial,
  } as AttendanceRecord;
}

function subj(id: string, name: string, override?: Subject['policyOverride']): Subject {
  return {
    id, profileId: 'p1', name, type: 'lecture', color: '#000',
    defaultDurationMinutes: 60, archived: false, createdAt: '',
    policyOverride: override,
  } as Subject;
}

describe('policyForSubject', () => {
  it('returns the profile policy when no override', () => {
    expect(policyForSubject(undefined, policy)).toBe(policy);
    expect(policyForSubject(subj('a', 'A'), policy)).toBe(policy);
  });

  it('merges only defined override keys', () => {
    const merged = policyForSubject(subj('a', 'A', { unitMode: 'sessions' }), policy);
    expect(merged.unitMode).toBe('sessions');
    expect(merged.minPercent).toBe(75); // untouched
    expect(merged.defaulterPercent).toBe(65);
  });

  it('undefined values in the override never blank profile values', () => {
    const merged = policyForSubject(
      subj('a', 'A', { minPercent: undefined, unitMode: 'sessions' }), policy,
    );
    expect(merged.minPercent).toBe(75);
    expect(merged.unitMode).toBe('sessions');
  });
});

describe('subjectBreakdown with per-subject overrides', () => {
  const subjects = [
    subj('lec', 'Lecture'),
    subj('lab', 'Lab', { unitMode: 'sessions' }),
  ];
  const records = [
    // Lecture: 2 hours present, 1 hour absent -> 66.7% under hours mode.
    rec({ date: '2026-01-05', subjectId: 'lec', durationMinutes: 120, status: 'present' }),
    rec({ date: '2026-01-06', subjectId: 'lec', durationMinutes: 60, status: 'absent' }),
    // Lab: two 2-hour sessions, one attended one missed -> 50% under BOTH modes.
    rec({ date: '2026-01-05', subjectId: 'lab', durationMinutes: 120, status: 'present' }),
    rec({ date: '2026-01-07', subjectId: 'lab', durationMinutes: 120, status: 'absent' }),
  ];

  it('weights a sessions-mode lab per session, not per hour', () => {
    const subs = subjectBreakdown(records, policy, subjects);
    const lab = subs.find((s) => s.subjectId === 'lab')!;
    expect(lab.conductedUnits).toBeCloseTo(2);   // 2 sessions (would be 4 hours)
    expect(lab.attendedUnits).toBeCloseTo(1);
    expect(lab.percent).toBeCloseTo(50);
  });

  it('keeps lectures on the profile policy', () => {
    const subs = subjectBreakdown(records, policy, subjects);
    const lec = subs.find((s) => s.subjectId === 'lec')!;
    expect(lec.conductedUnits).toBeCloseTo(3);   // hours: 2 + 1
    expect(lec.percent).toBeCloseTo(66.67, 1);
  });

  it('changes the percentage when the override changes the weighting', () => {
    // Lab: 3h present + 1h absent. Hours mode: 75%. Sessions mode: 3 of 4 = 75%... 
    // make durations unequal so the modes disagree:
    const recs = [
      rec({ date: '2026-01-05', subjectId: 'lab', durationMinutes: 180, status: 'present' }),
      rec({ date: '2026-01-06', subjectId: 'lab', durationMinutes: 60, status: 'absent' }),
    ];
    const noOverride = subjectBreakdown(recs, policy); // hours: 3/4 = 75
    const withOverride = subjectBreakdown(recs, policy, [subj('lab', 'Lab', { unitMode: 'sessions' })]);
    expect(noOverride[0].percent).toBeCloseTo(75);
    expect(withOverride[0].percent).toBeCloseTo(50);   // 1 of 2 sessions
  });

  it('exposes the effective policy on each subject', () => {
    const subs = subjectBreakdown(records, policy, subjects);
    expect(subs.find((s) => s.subjectId === 'lab')!.effectivePolicy!.unitMode).toBe('sessions');
    expect(subs.find((s) => s.subjectId === 'lec')!.effectivePolicy).toBe(policy);
  });

  it('threshold overrides feed statusFor', () => {
    const strict = subj('lab', 'Lab', { minPercent: 80, defaulterPercent: 70 });
    const subs = subjectBreakdown(
      [rec({ date: '2026-01-05', subjectId: 'lab', durationMinutes: 60, status: 'present' })],
      policy, [strict],
    );
    // 100% attendance: 'warning' under the 75% profile policy but still safe under 80/70.
    expect(statusFor(subs[0].percent, policy)).toBe('safe');
    expect(statusFor(subs[0].percent, subs[0].effectivePolicy!)).toBe('safe');
    // 72% attendance: defaulter under profile (75/65 boundary at 65) -> warning; strict 80/70 -> warning too. Pick 68%:
    const recs = [
      rec({ date: '2026-01-05', subjectId: 'lab', durationMinutes: 100, status: 'present' }),
      rec({ date: '2026-01-06', subjectId: 'lab', durationMinutes: 100, status: 'absent' }),
    ];
    const s2 = subjectBreakdown(recs, policy, [strict])[0];
    expect(s2.percent).toBeCloseTo(50);
    expect(statusFor(s2.percent, strict as unknown as Policy)).toBe('defaulter'); // 50 < 70
    expect(statusFor(s2.percent, policy)).toBe('defaulter');                      // 50 < 65
  });

  it('legacy two-arg call still works (no subjects)', () => {
    const subs = subjectBreakdown(records, policy);
    expect(subs).toHaveLength(2);
    expect(subs.every((s) => s.effectivePolicy !== undefined)).toBe(true);
  });
});

describe('overall attendance is unaffected by per-subject overrides', () => {
  it('overall still uses the profile policy (mixed units cannot be summed)', () => {
    const records = [
      rec({ date: '2026-01-05', subjectId: 'lec', durationMinutes: 120, status: 'present' }),
      rec({ date: '2026-01-06', subjectId: 'lec', durationMinutes: 60, status: 'absent' }),
    ];
    const subjects = [subj('lec', 'Lecture', { unitMode: 'sessions' })];
    const withOverride = subjectBreakdown(records, policy, subjects)[0];
    expect(withOverride.percent).toBeCloseTo(50); // 1 of 2 sessions
    const overall = overallAttendance(records, policy);
    expect(overall.percent).toBeCloseTo(66.67, 1); // 2h of 3h, profile policy
  });
});
