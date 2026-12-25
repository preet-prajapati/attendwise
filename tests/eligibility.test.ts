/**
 * Eligibility tests (v0.3c). Pure module — no DOM.
 */
import { describe, it, expect } from 'vitest';
import { computeEligibility, evaluateSubject, resolveRule, DEFAULT_RULES } from '../src/core/eligibility';
import { computeTotals, subjectBreakdown, overallAttendance } from '../src/core/engine';
import type { SubjectTotals } from '../src/core/engine';
import type { AttendanceRecord, Policy } from '../src/core/types';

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

function totalsFor(records: AttendanceRecord[], subjectId: string): SubjectTotals {
  const t = computeTotals(records, policy);
  return { subjectId, subjectName: subjectId, ...t };
}

describe('resolveRule', () => {
  it('falls back to policy thresholds for the policy rule', () => {
    const r = resolveRule('policy', policy);
    expect(r.minPercent).toBe(75);
    expect(r.defaulterPercent).toBe(65);
  });
  it('falls back to policy for unknown ids', () => {
    const r = resolveRule('does-not-exist', policy);
    expect(r.id).toBe('policy');
  });
  it('resolves built-in presets', () => {
    const r = resolveRule('strict-80-75', policy);
    expect(r.minPercent).toBe(80);
    expect(r.defaulterPercent).toBe(75);
    expect(DEFAULT_RULES.length).toBeGreaterThanOrEqual(4);
  });
});

describe('evaluateSubject', () => {
  const rule = resolveRule('standard-75-65', policy);

  it('eligible when at/above the requirement', () => {
    const recs = [
      rec({ date: '2026-01-05', subjectId: 'cs', durationMinutes: 60, status: 'present' }),
      rec({ date: '2026-01-06', subjectId: 'cs', durationMinutes: 60, status: 'present' }),
      rec({ date: '2026-01-07', subjectId: 'cs', durationMinutes: 60, status: 'absent' }),
    ]; // 2/3 = 66.7% -> warning
    const s = evaluateSubject(totalsFor(recs, 'cs'), rule, policy);
    expect(s.verdict).toBe('at-risk');
    expect(s.reasons.length).toBe(1);
  });

  it('eligible at exactly the minimum (boundary)', () => {
    const recs = [
      rec({ date: '2026-01-05', subjectId: 'cs', durationMinutes: 60, status: 'present' }),
      rec({ date: '2026-01-06', subjectId: 'cs', durationMinutes: 60, status: 'present' }),
      rec({ date: '2026-01-07', subjectId: 'cs', durationMinutes: 60, status: 'present' }),
      rec({ date: '2026-01-08', subjectId: 'cs', durationMinutes: 60, status: 'present' }),
    ]; // 4/4 but we need 3/4 = 75: build 3 attended of 4
    const recs2 = [
      ...recs.slice(0, 3),
      rec({ date: '2026-01-08', subjectId: 'cs', durationMinutes: 60, status: 'absent' }),
    ]; // 3/4 = 75%
    expect(evaluateSubject(totalsFor(recs, 'cs'), rule, policy).verdict).toBe('eligible');
    expect(evaluateSubject(totalsFor(recs2, 'cs'), rule, policy).verdict).toBe('eligible');
  });

  it('ineligible below the defaulter line, with a reason', () => {
    const recs = [
      rec({ date: '2026-01-05', subjectId: 'cs', durationMinutes: 60, status: 'present' }),
      rec({ date: '2026-01-06', subjectId: 'cs', durationMinutes: 60, status: 'absent' }),
      rec({ date: '2026-01-07', subjectId: 'cs', durationMinutes: 60, status: 'absent' }),
      rec({ date: '2026-01-08', subjectId: 'cs', durationMinutes: 60, status: 'absent' }),
    ]; // 25%
    const s = evaluateSubject(totalsFor(recs, 'cs'), rule, policy);
    expect(s.verdict).toBe('ineligible');
    expect(s.reasons[0]).toContain('defaulter');
  });

  it('no_data when nothing conducted', () => {
    const s = evaluateSubject(totalsFor([], 'cs'), rule, policy);
    expect(s.verdict).toBe('no_data');
    expect(s.percent).toBeNull();
  });

  it('reports units needed to become eligible', () => {
    const recs = [
      rec({ date: '2026-01-05', subjectId: 'cs', durationMinutes: 60, status: 'absent' }),
    ]; // 0/1 = 0%; need x: x/(1+x) >= 0.75 => x >= 3
    const s = evaluateSubject(totalsFor(recs, 'cs'), rule, policy);
    expect(s.unitsToEligible).toBe(3);
    expect(s.unreachable).toBe(false);
  });

  it('extra minAttendedUnits condition can downgrade an eligible subject', () => {
    const strictVolume = { ...rule, minAttendedUnits: 10 };
    const recs = [
      rec({ date: '2026-01-05', subjectId: 'cs', durationMinutes: 60, status: 'present' }),
    ]; // 100% but only 1 attended unit
    const s = evaluateSubject(totalsFor(recs, 'cs'), strictVolume, policy);
    expect(s.verdict).toBe('at-risk');
    expect(s.reasons.some((r) => r.includes('attended units'))).toBe(true);
  });
});

describe('computeEligibility', () => {
  const rule = resolveRule('standard-75-65', policy);

  const recs = [
    rec({ date: '2026-01-05', subjectId: 'good', durationMinutes: 60, status: 'present' }),
    rec({ date: '2026-01-05', subjectId: 'good', durationMinutes: 60, status: 'present' }),
    rec({ date: '2026-01-06', subjectId: 'bad', durationMinutes: 60, status: 'absent' }),
    rec({ date: '2026-01-06', subjectId: 'bad', durationMinutes: 60, status: 'absent' }),
    rec({ date: '2026-01-07', subjectId: 'bad', durationMinutes: 60, status: 'present' }),
  ];
  const subs = subjectBreakdown(recs, policy);
  const overall = overallAttendance(recs, policy);

  it('sorts worst verdicts first', () => {
    const sum = computeEligibility(subs, overall, rule, policy);
    expect(sum.perSubject[0].subjectName).toBe('bad');
    expect(sum.perSubject[0].verdict).toBe('ineligible'); // 1/3 = 33% < 65
    expect(sum.perSubject[1].subjectName).toBe('good');
  });

  it('counts eligible subjects and overall verdict', () => {
    const sum = computeEligibility(subs, overall, rule, policy);
    expect(sum.totalCount).toBe(2);
    expect(sum.eligibleCount).toBe(1);
    expect(sum.allEligible).toBe(false);
    // good 2/2 + bad 1/3 = 3/5 = 60% -> below 65 => ineligible
    expect(sum.overallVerdict).toBe('ineligible');
  });

  it('allEligible is true only when every subject with data is eligible', () => {
    const goodOnly = [
      rec({ date: '2026-01-05', subjectId: 'good', durationMinutes: 60, status: 'present' }),
      rec({ date: '2026-01-06', subjectId: 'good', durationMinutes: 60, status: 'absent' }),
      rec({ date: '2026-01-07', subjectId: 'good', durationMinutes: 60, status: 'present' }),
      rec({ date: '2026-01-08', subjectId: 'good', durationMinutes: 60, status: 'present' }),
    ]; // 3/4 = 75%
    const sum = computeEligibility(subjectBreakdown(goodOnly, policy), overallAttendance(goodOnly, policy), rule, policy);
    expect(sum.allEligible).toBe(true);
    expect(sum.overallUnitsToEligible).toBe(0);
  });

  it('overallUnitsToEligible computes recovery distance', () => {
    const sum = computeEligibility(subs, overall, rule, policy);
    // 3/5 = 60%, need x/(5+x) >= .75 => x >= 3  (6/8 = 75%)
    expect(sum.overallUnitsToEligible).toBe(3);
  });
});
