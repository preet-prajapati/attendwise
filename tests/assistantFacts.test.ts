/**
 * v0.5 assistant fact-guard tests.
 * The contract: every number localAnswer() can state must come from
 * buildFactsPacket() — and buildFactsPacket must agree with the engine.
 */
import { describe, it, expect } from 'vitest';
import { buildFactsPacket, subjectComputeTotals } from '../src/ai/assistant/facts';
import { detectIntent, localAnswer } from '../src/ai/assistant/local';
import { computeTotals, overallAttendance, statusFor } from '../src/core/engine';
import type { ProfileData } from '../src/core/db';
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

function rec(partial: Partial<AttendanceRecord> & Pick<AttendanceRecord, 'date' | 'subjectId' | 'status'>): AttendanceRecord {
  return {
    id: 0, profileId: 'p1', subjectNameSnapshot: 'Maths',
    startMin: 540, endMin: 600, durationMinutes: 60,
    attendedMinutes: partial.status === 'present' ? 60 : partial.status === 'partial' ? 30 : 0,
    cancelled: false, updatedAt: '', editedCount: 0, audit: [],
    ...partial,
  } as AttendanceRecord;
}

function profileWith(records: AttendanceRecord[]): ProfileData {
  return {
    profile: { id: 'p1', name: 'Test Profile', createdAt: '' },
    policy,
    config: {
      profileId: 'p1', workingDays: [1, 2, 3, 4, 5],
      collegeOpenMin: 540, collegeCloseMin: 1020,
      defaultLectureMinutes: 60, notificationsEnabled: false,
    },
    subjects: [
      { id: 'maths', profileId: 'p1', name: 'Maths', type: 'lecture', color: '#888', defaultDurationMinutes: 60, archived: false, createdAt: '' },
    ],
    timetable: [],
    events: [],
    cancellations: [],
    records,
  } as ProfileData;
}

describe('buildFactsPacket', () => {
  it('overall numbers match the engine exactly', () => {
    const records = [
      rec({ date: '2026-02-01', subjectId: 'maths', status: 'present' }),
      rec({ date: '2026-02-02', subjectId: 'maths', status: 'absent' }),
      rec({ date: '2026-02-03', subjectId: 'maths', status: 'present' }),
    ];
    const packet = buildFactsPacket(profileWith(records));
    const engine = overallAttendance(records, policy);
    // The packet rounds to 1 decimal for display; the raw value must match
    // the engine to within that rounding.
    expect(packet.overall.percent).toBeCloseTo(Math.round((engine.percent as number) * 10) / 10, 6);
    expect(packet.overall.attendedUnits).toBeCloseTo(engine.attendedUnits);
    expect(packet.overall.conductedUnits).toBeCloseTo(engine.conductedUnits);
    expect(packet.overall.status).toBe(statusFor(engine.percent, policy));
  });

  it('empty profile reports null percent, not NaN or 0', () => {
    const packet = buildFactsPacket(profileWith([]));
    expect(packet.overall.percent).toBeNull();
    expect(packet.overall.status).toBe('no_data');
  });

  it('subjectComputeTotals agrees with computeTotals for one subject', () => {
    const records = [
      rec({ date: '2026-02-01', subjectId: 'maths', status: 'present' }),
      rec({ date: '2026-02-02', subjectId: 'maths', status: 'partial' }),
    ];
    const st = subjectComputeTotals(records, policy);
    const eng = computeTotals(records, policy);
    expect(st.attendedUnits).toBeCloseTo(eng.attendedUnits);
    expect(st.conductedUnits).toBeCloseTo(eng.conductedUnits);
  });

  it('carries the profile name for personal replies', () => {
    const packet = buildFactsPacket(profileWith([]));
    expect(packet.profileName).toBe('Test Profile');
  });
});

describe('detectIntent', () => {
  it.each([
    ['hi there', 'greet'],
    ['hello', 'greet'],
    ['how many classes do I need to reach 80%', 'reach'],
    ['can I miss tomorrow classes', 'miss'],
    ['what happens if I skip lab', 'miss'],
    ['create a recovery plan', 'recover'],
    ['am I eligible for exams', 'eligibility'],
    ['which subject is most at risk', 'risk'],
    ['show my attendance trend', 'trend'],
    ['what is my streak', 'streak'],
    ['what is my next class', 'schedule'],
    ['what is my attendance', 'overall'],
    ['write me a poem about rain', 'general'],
  ])('%s -> %s', (q, intent) => {
    expect(detectIntent(q)).toBe(intent);
  });
});

describe('localAnswer fact guard', () => {
  it('refuses to invent numbers without a packet', () => {
    const a = localAnswer('what is my attendance', null)!;
    expect(a.text).toMatch(/need your attendance data/i);
  });

  it('states engine-computed percentages only', () => {
    const records = [
      rec({ date: '2026-02-01', subjectId: 'maths', status: 'present' }),
      rec({ date: '2026-02-02', subjectId: 'maths', status: 'absent' }),
    ];
    const packet = buildFactsPacket(profileWith(records));
    const a = localAnswer('what is my attendance', packet)!;
    expect(a.text).toContain('50%');
    expect(a.text).toContain('1 of 2'); // attended/conducted units with unit label
  });

  it('greet uses the real profile name and status', () => {
    const records = [rec({ date: '2026-02-01', subjectId: 'maths', status: 'present' })];
    const a = localAnswer('hi', buildFactsPacket(profileWith(records)))!;
    expect(a.text).toContain('Test Profile');
    expect(a.text).toContain('safe zone');
  });

  it('returns null for questions outside the rule engine', () => {
    const packet = buildFactsPacket(profileWith([]));
    expect(localAnswer('write me a poem about rain', packet)).toBeNull();
  });

  it('never emits NaN or undefined in any answer it produces', () => {
    const packet = buildFactsPacket(profileWith([
      rec({ date: '2026-02-01', subjectId: 'maths', status: 'present' }),
      rec({ date: '2026-02-02', subjectId: 'maths', status: 'absent' }),
    ]));
    const questions = ['hi', 'what is my attendance', 'can I miss tomorrow classes', 'recover', 'trend', 'streak', 'eligibility', 'risk', 'schedule'];
    for (const q of questions) {
      const a = localAnswer(q, packet);
      if (!a) continue;
      expect(a.text).not.toMatch(/NaN|undefined|null/);
    }
  });
});
