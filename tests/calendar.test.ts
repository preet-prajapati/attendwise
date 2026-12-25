/** Calendar tests: working days, special Saturdays, holidays, cancellations. */
import { describe, it, expect } from 'vitest';
import {
  expandDaySchedules, expandSessions, resolveDayInfo, findOverlaps,
  isoWeekday, fromISO, addDaysISO, upcomingSessions, weekStartOf, weekStats,
} from '../src/core/calendar';
import type { CalendarConfig, AttendanceRecord, Subject, TimetableEntry } from '../src/core/types';

// 2026-01-05 is a Monday. 2026-01-09 is the following Friday.
// 2026-01-10 Sat, 2026-01-11 Sun (weekly holidays by default config).

const subject: Subject = {
  id: 'py', profileId: 'p1', name: 'Python', type: 'lecture', color: '#4f8ef7',
  defaultDurationMinutes: 60, archived: false, createdAt: '',
};

const tt: TimetableEntry[] = [
  { id: 't1', profileId: 'p1', dayOfWeek: 1, startMin: 540, endMin: 600, subjectId: 'py', effectiveFrom: '2026-01-01' }, // Mon 9-10
  { id: 't2', profileId: 'p1', dayOfWeek: 5, startMin: 600, endMin: 780, subjectId: 'py', effectiveFrom: '2026-01-01' }, // Fri 10-12 lab
];

const baseConfig: CalendarConfig = {
  workingDays: [1, 2, 3, 4, 5], // Mon–Fri
  timetable: tt,
  events: [],
  cancellations: [],
  subjects: [subject],
};

describe('Working days', () => {
  it('weekday sessions expand correctly', () => {
    const days = expandSessions(baseConfig, '2026-01-05', '2026-01-09');
    const mon = days.find((d) => d.date === '2026-01-05')!;
    const fri = days.find((d) => d.date === '2026-01-09')!;
    expect(mon.isWorkingDay).toBe(true);
    expect(mon.sessions).toHaveLength(1);
    expect(mon.sessions[0].durationMinutes).toBe(60);
    expect(fri.sessions[0].durationMinutes).toBe(180);
  });

  it('weekends produce no sessions (Scenario D)', () => {
    const days = expandSessions(baseConfig, '2026-01-10', '2026-01-11');
    for (const d of days) {
      expect(d.isWorkingDay).toBe(false);
      expect(d.sessions).toHaveLength(0);
    }
  });
});

describe('Scenario E: special working Saturday', () => {
  it('only the declared Saturday becomes a working day', () => {
    const config: CalendarConfig = {
      ...baseConfig,
      events: [{ id: 'e1', profileId: 'p1', date: '2026-01-10', kind: 'special_working_day', note: 'Extra lecture' }],
    };
    const days = expandSessions(config, '2026-01-10', '2026-01-17');
    const sat1 = days.find((d) => d.date === '2026-01-10')!;
    const sat2 = days.find((d) => d.date === '2026-01-17')!;
    expect(sat1.isSpecialWorkingDay).toBe(true);
    expect(sat1.isWorkingDay).toBe(true);
    // No Saturday entries exist in the weekly template, so the special day
    // is working but has no sessions until one is configured (next test).
    expect(sat1.sessions).toHaveLength(0);
    // Crucially, the NEXT Saturday is unaffected:
    expect(sat2.isWorkingDay).toBe(false);
    expect(sat2.sessions).toHaveLength(0);
  });

  it('special Saturday with its own timetable entry expands only that date', () => {
    const config: CalendarConfig = {
      ...baseConfig,
      events: [{ id: 'e1', profileId: 'p1', date: '2026-01-10', kind: 'special_working_day' }],
      timetable: [
        ...tt,
        // single-date override: effectiveFrom == effectiveTo == the special day
        { id: 't3', profileId: 'p1', dayOfWeek: 6, startMin: 540, endMin: 600, subjectId: 'py', effectiveFrom: '2026-01-10', effectiveTo: '2026-01-10', label: 'Special lab' },
      ],
    };
    const days = expandSessions(config, '2026-01-10', '2026-01-17');
    const sat1 = days.find((d) => d.date === '2026-01-10')!;
    const sat2 = days.find((d) => d.date === '2026-01-17')!;
    expect(sat1.sessions).toHaveLength(1);
    expect(sat1.sessions[0].subjectName).toBe('Python');
    expect(sat2.sessions).toHaveLength(0); // other Saturdays stay holidays
  });
});

describe('Holidays and events', () => {
  it('public holiday overrides a working weekday', () => {
    const config: CalendarConfig = {
      ...baseConfig,
      events: [{ id: 'e1', profileId: 'p1', date: '2026-01-05', kind: 'college_holiday', note: 'Founders day' }],
    };
    const info = resolveDayInfo('2026-01-05', config);
    expect(info.isWorkingDay).toBe(false);
    expect(info.holidayReason).toBe('college holiday');
    const days = expandSessions(config, '2026-01-05', '2026-01-05');
    expect(days[0].sessions).toHaveLength(0);
  });

  it('special working day overrides a weekly holiday (Sunday)', () => {
    const config: CalendarConfig = {
      ...baseConfig,
      events: [{ id: 'e1', profileId: 'p1', date: '2026-01-11', kind: 'special_working_day' }],
    };
    expect(resolveDayInfo('2026-01-11', config).isWorkingDay).toBe(true);
  });
});

describe('Scenario F: cancellations', () => {
  it('one session cancelled without cancelling the day', () => {
    const config: CalendarConfig = {
      ...baseConfig,
      timetable: [
        ...tt,
        { id: 't3', profileId: 'p1', dayOfWeek: 1, startMin: 600, endMin: 720, subjectId: 'py', effectiveFrom: '2026-01-01', label: 'Lab' },
      ],
      cancellations: [{ id: 'c1', profileId: 'p1', date: '2026-01-05', subjectId: 'py', startMin: 600, endMin: 720, reason: 'Guest lecture' }],
    };
    const day = expandSessions(config, '2026-01-05', '2026-01-05')[0];
    expect(day.sessions).toHaveLength(2);
    expect(day.sessions[0].cancelled).toBe(false);
    expect(day.sessions[1].cancelled).toBe(true);
    expect(day.sessions[1].cancellationReason).toBe('Guest lecture');
  });

  it('whole-day cancellation via subject-less entry', () => {
    const config: CalendarConfig = {
      ...baseConfig,
      cancellations: [{ id: 'c1', profileId: 'p1', date: '2026-01-05', startMin: 0, endMin: 1440 }],
    };
    const day = expandSessions(config, '2026-01-05', '2026-01-05')[0];
    expect(day.sessions.every((s) => s.cancelled)).toBe(true);
  });
});

describe('Scenario G (calendar side): unmarked sessions', () => {
  it('sessions without records surface as unmarked in upcomingSessions', () => {
    const rec: AttendanceRecord = {
      id: 'r1', profileId: 'p1', date: '2026-01-05', subjectId: 'py',
      subjectNameSnapshot: 'Python', startMin: 540, endMin: 600, durationMinutes: 60,
      attendedMinutes: 60, status: 'present', cancelled: false, updatedAt: '', editedCount: 0, audit: [],
    };
    // window Jan 5..10: Monday's class is marked; Friday's lab is not
    const up = upcomingSessions(baseConfig, [rec], '2026-01-05', 5);
    expect(up).toHaveLength(1);
    expect(up[0].date).toBe('2026-01-09');
  });
});

describe('Week helpers (v0.2 week-at-a-glance + weekly reminder)', () => {
  it('weekStartOf returns the Monday of the week', () => {
    expect(weekStartOf('2026-01-05')).toBe('2026-01-05'); // Monday
    expect(weekStartOf('2026-01-09')).toBe('2026-01-05'); // Friday
    expect(weekStartOf('2026-01-11')).toBe('2026-01-05'); // Sunday
    expect(weekStartOf('2026-01-12')).toBe('2026-01-12'); // next Monday
  });

  it('weekStats aggregates scheduled, marked and attended minutes', () => {
    const recs: AttendanceRecord[] = [
      { id: 'r1', profileId: 'p1', date: '2026-01-05', subjectId: 'py', subjectNameSnapshot: 'Python', startMin: 540, endMin: 600, durationMinutes: 60, attendedMinutes: 60, status: 'present', cancelled: false, updatedAt: '', editedCount: 0, audit: [] },
      { id: 'r2', profileId: 'p1', date: '2026-01-09', subjectId: 'py', subjectNameSnapshot: 'Python', startMin: 600, endMin: 780, durationMinutes: 180, attendedMinutes: 0, status: 'absent', cancelled: false, updatedAt: '', editedCount: 0, audit: [] },
    ];
    const st = weekStats(baseConfig, recs, '2026-01-05');
    expect(st.scheduled).toBe(2);
    expect(st.marked).toBe(2);
    expect(st.attendedMinutes).toBe(60);
    expect(st.conductedMinutes).toBe(240);
    expect(st.percent).toBe(25);
  });

  it('weekStats ignores unmarked days and reports null percent when nothing is marked', () => {
    const st = weekStats(baseConfig, [], '2026-01-05');
    expect(st.scheduled).toBe(2);
    expect(st.marked).toBe(0);
    expect(st.percent).toBeNull();
  });
});

describe('Timetable effective dates (semester change)', () => {
  it('old timetable stops and new one starts on effectiveFrom', () => {
    const config: CalendarConfig = {
      ...baseConfig,
      timetable: [
        { id: 'tOld', profileId: 'p1', dayOfWeek: 1, startMin: 540, endMin: 600, subjectId: 'py', effectiveFrom: '2026-01-01', effectiveTo: '2026-01-31' },
        { id: 'tNew', profileId: 'p1', dayOfWeek: 1, startMin: 600, endMin: 660, subjectId: 'py', effectiveFrom: '2026-02-01' },
      ],
    };
    const jan = expandSessions(config, '2026-01-12', '2026-01-12')[0];
    const feb = expandSessions(config, '2026-02-02', '2026-02-02')[0];
    expect(jan.sessions[0].startMin).toBe(540);
    expect(feb.sessions[0].startMin).toBe(600);
  });
});

describe('Overlap validation', () => {
  it('detects overlapping slots on the same day', () => {
    const overlaps = findOverlaps(tt, { dayOfWeek: 1, startMin: 570, endMin: 630, effectiveFrom: '2026-01-01' });
    expect(overlaps).toHaveLength(1); // overlaps Mon 9-10 (t1)
    const none = findOverlaps(tt, { dayOfWeek: 1, startMin: 600, endMin: 660, effectiveFrom: '2026-01-01' });
    expect(none).toHaveLength(0);     // starts exactly when t1 ends: OK
  });
});

describe('Date helpers', () => {
  it('isoWeekday and addDays', () => {
    expect(isoWeekday(fromISO('2026-01-05'))).toBe(1); // Monday
    expect(isoWeekday(fromISO('2026-01-11'))).toBe(7); // Sunday
    expect(addDaysISO('2026-01-05', 5)).toBe('2026-01-10');
    expect(addDaysISO('2026-01-31', 1)).toBe('2026-02-01');
  });
});

describe('Records attach to expanded days', () => {
  it('a saved record is linked to its session', () => {
    const rec: AttendanceRecord = {
      id: 'r1', profileId: 'p1', date: '2026-01-05', subjectId: 'py',
      subjectNameSnapshot: 'Python', startMin: 540, endMin: 600, durationMinutes: 60,
      attendedMinutes: 0, status: 'absent', cancelled: false, updatedAt: '', editedCount: 0, audit: [],
    };
    const day = expandDaySchedules(baseConfig, [rec], '2026-01-05', '2026-01-05')[0];
    expect(day.sessions[0].record?.status).toBe('absent');
  });
});
