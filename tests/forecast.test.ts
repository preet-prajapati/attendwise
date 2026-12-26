/**
 * v0.5 What-if simulator tests — deterministic projections over upcoming
 * sessions. These numbers must match the engine exactly: the simulator is
 * only allowed to rearrange them, never redefine them.
 */
import { describe, it, expect } from 'vitest';
import {
  simulateSubject, combineScenarios, safeAbsences, sessionsToReach, forecastSeries,
  type ScenarioInput,
} from '../src/core/forecast';
import type { AttendanceRecord, Policy, ScheduledSession, Subject } from '../src/core/types';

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

function rec(partial: Partial<AttendanceRecord> & Pick<AttendanceRecord, 'date' | 'status'>): AttendanceRecord {
  return {
    id: 0, profileId: 'p1', subjectId: 'py', subjectNameSnapshot: 'Python',
    startMin: 540, endMin: 600, durationMinutes: 60,
    attendedMinutes: partial.status === 'present' ? 60 : partial.status === 'partial' ? 30 : 0,
    cancelled: false, updatedAt: '', editedCount: 0, audit: [],
    ...partial,
  } as AttendanceRecord;
}

function upcoming(n: number, opts: { minutes?: number; cancelled?: number[] } = {}): ScheduledSession[] {
  const minutes = opts.minutes ?? 60;
  return Array.from({ length: n }, (_, i) => ({
    id: `u${i}`, profileId: 'p1', subjectId: 'py', subjectName: 'Python',
    date: `2026-02-${String(10 + i).padStart(2, '0')}`,
    startMin: 540, endMin: 540 + minutes, durationMinutes: minutes,
    cancelled: (opts.cancelled ?? []).includes(i),
  })) as ScheduledSession[];
}

describe('simulateSubject', () => {
  it('projects attend-all: 1 of 3 history attended, 2 upcoming attended = 60%', () => {
    const r = simulateSubject({
      records: [rec({ date: '2026-02-01', status: 'present' }), rec({ date: '2026-02-02', status: 'absent' }), rec({ date: '2026-02-03', status: 'absent' })],
      upcoming: upcoming(2),
      policy,
      decisions: [],
    });
    expect(r.conductedNow).toBeCloseTo(3);
    expect(r.attendedNow).toBeCloseTo(1);
    expect(r.conductedAfter).toBeCloseTo(5);
    expect(r.attendedAfter).toBeCloseTo(3);
    expect(r.projectedPercent).toBeCloseTo(60);
    expect(r.sessionsSimulated).toBe(2);
  });

  it('projects miss-all: same history, both upcoming missed = 20%', () => {
    const r = simulateSubject({
      records: [rec({ date: '2026-02-01', status: 'present' }), rec({ date: '2026-02-02', status: 'absent' }), rec({ date: '2026-02-03', status: 'absent' })],
      upcoming: upcoming(2),
      policy,
      decisions: ['miss', 'miss'],
    });
    expect(r.projectedPercent).toBeCloseTo(20);
    expect(r.deltaPoints).toBeCloseTo(20 - 33.333, 2);
  });

  it('partial decisions count the attended fraction (default 0.5)', () => {
    const r = simulateSubject({
      records: [],
      upcoming: upcoming(2),
      policy,
      decisions: ['partial'],
    });
    // first session partial (60 * 0.5 = 0.5), second attended by default (1)
    expect(r.attendedAfter).toBeCloseTo(1.5);
    expect(r.conductedAfter).toBeCloseTo(2);
    expect(r.projectedPercent).toBeCloseTo(75);
  });

  it('custom partialFraction is honoured', () => {
    const r = simulateSubject({
      records: [],
      upcoming: upcoming(1),
      policy,
      decisions: ['partial'],
      partialFraction: 0.25,
    });
    expect(r.projectedPercent).toBeCloseTo(25);
  });

  it('cancelled upcoming sessions are excluded entirely', () => {
    const r = simulateSubject({
      records: [],
      upcoming: upcoming(3, { cancelled: [1] }),
      policy,
      decisions: [],
    });
    expect(r.sessionsSimulated).toBe(2);
    expect(r.conductedAfter).toBeCloseTo(2);
    expect(r.projectedPercent).toBeCloseTo(100);
  });

  it('weights sessions by duration (2-hour lab = 2 units)', () => {
    const r = simulateSubject({
      records: [],
      upcoming: upcoming(1, { minutes: 120 }),
      policy,
      decisions: ['miss'],
    });
    expect(r.conductedAfter).toBeCloseTo(2);
    expect(r.projectedPercent).toBeCloseTo(0);
  });

  it('no history + no conducted after = null percent, not NaN', () => {
    const r = simulateSubject({ records: [], upcoming: [], policy, decisions: [] });
    expect(r.currentPercent).toBeNull();
    expect(r.projectedPercent).toBeNull();
    expect(r.deltaPoints).toBeNull();
  });

  it('reports status transition when crossing the threshold', () => {
    // 6/9 = 66.7% (warning: >= defaulter line 65, < min 75);
    // missing 2 upcoming -> 6/11 = 54.5% (defaulter: < 65)
    const base = [
      ...Array.from({ length: 6 }, (_, i) => rec({ date: `2026-02-0${i + 1}`, status: 'present' })),
      ...Array.from({ length: 3 }, (_, i) => rec({ date: `2026-02-1${i + 1}`, status: 'absent' })),
    ];
    const r = simulateSubject({ records: base, upcoming: upcoming(2), policy, decisions: ['miss', 'miss'] });
    expect(r.projectedPercent).toBeCloseTo(54.545, 2);
    expect(r.statusBefore).toBe('warning');
    expect(r.statusAfter).toBe('defaulter');
  });

  it('respects per-subject policy overrides', () => {
    const subject = { id: 'py', profileId: 'p1', name: 'Python', type: 'lecture', color: '#f00', defaultDurationMinutes: 60, archived: false, createdAt: '', policyOverride: { minPercent: 90 } } as Subject;
    const r = simulateSubject({
      records: [rec({ date: '2026-02-01', status: 'present' }), rec({ date: '2026-02-02', status: 'absent' })],
      upcoming: upcoming(1),
      policy,
      subject,
      decisions: [],
    });
    expect(r.threshold).toBe(90);
    expect(r.statusBefore).toBe('defaulter'); // 50% < defaulter line 65
  });
});

describe('combineScenarios', () => {
  it('aggregates unit-weighted totals across subjects', () => {
    const a = simulateSubject({
      records: [rec({ date: '2026-02-01', status: 'present' }), rec({ date: '2026-02-02', status: 'absent' })],
      upcoming: upcoming(1), policy, decisions: [],
    });
    const b = simulateSubject({
      records: [rec({ date: '2026-02-01', status: 'present' })],
      upcoming: upcoming(1), policy, decisions: ['miss'],
    });
    const c = combineScenarios([a, b], policy)!;
    // history: 2/3; after: 3/5 = 60%
    expect(c.conductedNow).toBeCloseTo(3);
    expect(c.attendedNow).toBeCloseTo(2);
    expect(c.conductedAfter).toBeCloseTo(5);
    expect(c.projectedPercent).toBeCloseTo(60);
    expect(c.sessionsSimulated).toBe(2);
  });

  it('returns null for an empty subject list', () => {
    expect(combineScenarios([], policy)).toBeNull();
  });
});

describe('safeAbsences', () => {
  it('finds the exact number of earliest skippable sessions at threshold', () => {
    // 3/3 attended (100%). Skip k of next m: 3/(3+k) >= 75 -> k <= 1.
    const input: ScenarioInput = {
      records: [rec({ date: '2026-02-01', status: 'present' }), rec({ date: '2026-02-02', status: 'present' }), rec({ date: '2026-02-03', status: 'present' })],
      upcoming: upcoming(4),
      policy,
      decisions: [],
    };
    expect(safeAbsences(input)).toBe(1);
  });

  it('honours an explicit higher target', () => {
    const input: ScenarioInput = {
      records: [rec({ date: '2026-02-01', status: 'present' }), rec({ date: '2026-02-02', status: 'present' }), rec({ date: '2026-02-03', status: 'present' })],
      upcoming: upcoming(4),
      policy,
      decisions: [],
    };
    // 3/(3+k) >= 60 -> k <= 2
    expect(safeAbsences(input, 60)).toBe(2);
    // 3/(3+k) >= 90 -> k = 0
    expect(safeAbsences(input, 90)).toBe(0);
  });

  it('returns 0 when already below threshold even attending everything', () => {
    const input: ScenarioInput = {
      records: [rec({ date: '2026-02-01', status: 'absent' }), rec({ date: '2026-02-02', status: 'absent' }), rec({ date: '2026-02-03', status: 'absent' })],
      upcoming: upcoming(2),
      policy,
      decisions: [],
    };
    expect(safeAbsences(input)).toBe(0);
  });

  it('never proposes more skippable sessions than exist', () => {
    const input: ScenarioInput = {
      records: Array.from({ length: 10 }, () => rec({ date: '2026-02-01', status: 'present' })),
      upcoming: upcoming(3),
      policy,
      decisions: [],
    };
    expect(safeAbsences(input, 70)).toBe(3); // 10/13 = 76.9 >= 70
  });
});

describe('sessionsToReach', () => {
  // Semantics: attend the FIRST k upcoming sessions, miss every one after.
  // Missing later sessions only shrinks the numerator, so attending ALL
  // upcoming is always the best case — the function answers either
  // "you're fine if you attend everything" (0) or "not reachable".
  it('returns 0 when attending all remaining sessions clears the target', () => {
    const input: ScenarioInput = {
      records: [rec({ date: '2026-02-01', status: 'present' }), rec({ date: '2026-02-02', status: 'present' }), rec({ date: '2026-02-03', status: 'present' })],
      upcoming: upcoming(2),
      policy,
      decisions: [],
    };
    const r = sessionsToReach(input); // 5/5 = 100% >= 75
    expect(r.sessions).toBe(0);
    expect(r.achievable).toBe(true);
  });

  it('cancelled sessions cannot make an unreachable target reachable', () => {
    const input: ScenarioInput = {
      records: [rec({ date: '2026-02-01', status: 'absent' }), rec({ date: '2026-02-02', status: 'absent' })],
      upcoming: upcoming(3, { cancelled: [0] }),
      policy,
      decisions: [],
    };
    // conducted = 2 history + 2 live upcoming = 4; max attended = 2 -> 50% < 75
    const r = sessionsToReach(input);
    expect(r.achievable).toBe(false);
  });

  it('declares unachievable when even attending everything is not enough', () => {
    const input: ScenarioInput = {
      records: [rec({ date: '2026-02-01', status: 'absent' }), rec({ date: '2026-02-02', status: 'absent' }), rec({ date: '2026-02-03', status: 'absent' })],
      upcoming: upcoming(3),
      policy,
      decisions: [],
    };
    const r = sessionsToReach(input); // best case 3/6 = 50% < 75
    expect(r.achievable).toBe(false);
    expect(r.sessions).toBe(3);
  });

  it('a reachable example: one attended history session + three upcoming at 75%', () => {
    const input: ScenarioInput = {
      records: [rec({ date: '2026-02-01', status: 'present' })],
      upcoming: upcoming(3),
      policy,
      decisions: [],
    };
    const r = sessionsToReach(input); // 4/4 = 100% >= 75
    expect(r.sessions).toBe(0);
    expect(r.achievable).toBe(true);
  });
});

describe('forecastSeries', () => {
  it('rises with each attended session and skips cancelled ones', () => {
    const input: ScenarioInput = {
      records: [rec({ date: '2026-02-01', status: 'absent' })],
      upcoming: upcoming(3, { cancelled: [1] }),
      policy,
      decisions: [],
    };
    const s = forecastSeries(input);
    expect(s).toHaveLength(2); // 3 upcoming, 1 cancelled
    expect(s[0].percent).toBeCloseTo(50); // 1/2
    expect(s[1].percent).toBeCloseTo(66.7, 1); // 2/3
  });

  it('empty history and upcoming yields an empty series', () => {
    expect(forecastSeries({ records: [], upcoming: [], policy, decisions: [] })).toEqual([]);
  });
});
