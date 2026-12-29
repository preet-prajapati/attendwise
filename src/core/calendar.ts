/**
 * Academic calendar: working-day resolution, special working days, holidays,
 * cancellations, and session expansion from weekly timetable templates.
 * PURE module. All dates are local 'YYYY-MM-DD' strings; all times are
 * minutes-from-midnight integers (no timezone/DST arithmetic — Test: DST).
 */
import type {
  AttendanceRecord, CalendarConfig, CalendarEvent, DaySchedule, ScheduledSession,
  TimetableEntry, Weekday,
} from './types';

const DAY_NAMES = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const weekdayName = (w: Weekday): string => DAY_NAMES[w];

/** JS Date.getDay() (0=Sun) -> ISO weekday (1=Mon..7=Sun). */
export function isoWeekday(d: Date): Weekday {
  return ((d.getDay() + 6) % 7 + 1) as Weekday;
}

export function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function fromISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDaysISO(iso: string, n: number): string {
  const d = fromISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

export function todayISO(): string {
  return toISO(new Date());
}

/** Each date from..to inclusive. */
export function eachDate(from: string, to: string): string[] {
  const out: string[] = [];
  let cur = from;
  let guard = 0;
  while (cur <= to && guard < 3700) {
    out.push(cur);
    cur = addDaysISO(cur, 1);
    guard += 1;
  }
  return out;
}

const NON_WORKING_KINDS = new Set([
  'weekly_holiday', 'public_holiday', 'college_holiday', 'exam', 'vacation', 'medical_leave', 'duty_leave',
]);

interface DayInfo {
  isWorkingDay: boolean;
  isSpecialWorkingDay: boolean;
  holidayReason?: string;
}

/** Resolve whether a date is a working day (Test E, Test: holidays). */
export function resolveDayInfo(date: string, config: CalendarConfig): DayInfo {
  const dow = isoWeekday(fromISO(date));
  const dayEvents = config.events.filter((e) => e.date === date);

  const leave = dayEvents.find(e=>e.kind==='medical_leave' || e.kind==='duty_leave');
  if(leave) return {isWorkingDay:false,isSpecialWorkingDay:false,holidayReason:leave.kind.replace('_',' ')};
  for (const e of dayEvents) {
    if (e.kind === 'special_working_day') {
      return { isWorkingDay: true, isSpecialWorkingDay: true, holidayReason: e.note };
    }
  }
  for (const e of dayEvents) {
    if (NON_WORKING_KINDS.has(e.kind)) {
      return { isWorkingDay: false, isSpecialWorkingDay: false, holidayReason: e.kind.replace(/_/g, ' ') };
    }
  }
  const working = config.workingDays.includes(dow);
  return {
    isWorkingDay: working,
    isSpecialWorkingDay: false,
    holidayReason: working ? undefined : `${weekdayName(dow)} is not a working day`,
  };
}

/** Timetable entries effective on a given date (effectiveFrom/To scoping). */
export function entriesForDate(entries: TimetableEntry[], date: string): TimetableEntry[] {
  const dow = isoWeekday(fromISO(date));
  return entries.filter((e) =>
    e.dayOfWeek === dow &&
    e.effectiveFrom <= date &&
    (!e.effectiveTo || e.effectiveTo >= date),
  );
}

/** Expand a date range into concrete day schedules (session materialization). */
export function expandSessions(config: CalendarConfig, from: string, to: string): DaySchedule[] {
  return eachDate(from, to).map((date) => expandOneDay(config, date));
}

/** Attach saved records to a single day's sessions. */
function attachRecords(day: DaySchedule, records: AttendanceRecord[]): void {
  for (const s of day.sessions) {
    const rec = records.find((r) =>
      r.date === s.date && r.subjectId === s.subjectId && r.startMin === s.startMin);
    if (rec) {
      s.record = rec;
      if (rec.cancelled) s.cancelled = true;
    }
  }
}

/** Derive cancellations without destroying marks when closures are reversed. */
export function applyClosures(records: AttendanceRecord[], cfg: CalendarConfig): AttendanceRecord[] {
  return records.map(r => {
    const closed = cfg.events.some(e => e.date === r.date && NON_WORKING_KINDS.has(e.kind)) &&
      !resolveDayInfo(r.date, cfg).isWorkingDay;
    const cancelled = cfg.cancellations.some(c => c.date === r.date &&
      (!c.subjectId || c.subjectId === r.subjectId) && c.startMin <= r.startMin && c.endMin >= r.endMin);
    return closed || cancelled ? { ...r, cancelled: true } : r;
  });
}

export function expandOneDay(
  config: CalendarConfig,
  date: string,
  _byDate: Map<string, AttendanceRecord[]> = new Map(),
): DaySchedule {
  const info = resolveDayInfo(date, config);
  const day: DaySchedule = {
    date,
    weekday: isoWeekday(fromISO(date)),
    isWorkingDay: info.isWorkingDay,
    isSpecialWorkingDay: info.isSpecialWorkingDay,
    holidayReason: info.holidayReason,
    sessions: [],
  };
  if (config.termEnd && date > config.termEnd) return { ...day, isWorkingDay:false,holidayReason:'Semester ended' };
  if (!info.isWorkingDay) return day;

  const entries = entriesForDate(config.timetable, date)
    .sort((a, b) => a.startMin - b.startMin);

  for (const e of entries) {
    const subj = config.subjects.find((s) => s.id === e.subjectId);
    if (subj?.balance && date <= subj.balance.through) continue;
    const session: ScheduledSession = {
      id: `${date}|${e.subjectId}|${e.startMin}`,
      date,
      subjectId: e.subjectId,
      subjectName: subj?.name ?? e.label ?? 'Unknown subject',
      startMin: e.startMin,
      endMin: e.endMin,
      durationMinutes: Math.max(0, e.endMin - e.startMin),
      cancelled: false,
    };
    // Cancellations: exact slot or whole day (Test F)
    const cancel = config.cancellations.find((c) =>
      c.date === date &&
      (!c.subjectId || c.subjectId === e.subjectId) &&
      c.startMin <= e.startMin && c.endMin >= e.endMin);
    if (cancel) {
      session.cancelled = true;
      session.cancellationReason = cancel.reason;
    }
    day.sessions.push(session);
  }
  attachRecords(day, []);
  return day;
}

/** Convenience: expand a range WITH saved records attached. */
export function expandDaySchedules(
  config: CalendarConfig,
  records: AttendanceRecord[],
  from: string,
  to: string,
): DaySchedule[] {
  return expandSessions(config, from, to).map((day) => {
    attachRecords(day, records.filter((r) => r.date === day.date));
    return day;
  });
}

/** Upcoming sessions (strictly after `afterDate` or on it incl. today). */
export function upcomingSessions(
  config: CalendarConfig,
  records: AttendanceRecord[],
  fromDate: string,
  days = 60,
): ScheduledSession[] {
  const to = addDaysISO(fromDate, days);
  const out: ScheduledSession[] = [];
  for (const day of expandDaySchedules(config, records, fromDate, to)) {
    for (const s of day.sessions) {
      if (!s.cancelled && (!s.record || s.record.status === 'unmarked')) out.push(s);
    }
  }
  return out;
}

/** ISO Monday of the week containing `iso`. */
export function weekStartOf(iso: string): string {
  return addDaysISO(iso, -((fromISO(iso).getDay() + 6) % 7));
}

export interface WeekStats {
  weekStart: string;
  scheduled: number;       // non-cancelled sessions Mon–Sun
  marked: number;          // saved, non-unmarked records
  attendedMinutes: number;
  conductedMinutes: number;
  percent: number | null;  // attended/conducted over conducted *marked* minutes
}

/** Aggregate marking status + attendance for one Mon–Sun week (v0.2 week-at-a-glance). */
export function weekStats(
  config: CalendarConfig,
  records: AttendanceRecord[],
  weekStartIso: string,
): WeekStats {
  const days = expandDaySchedules(config, records, weekStartIso, addDaysISO(weekStartIso, 6));
  let scheduled = 0, marked = 0, attended = 0, conducted = 0;
  for (const day of days) {
    for (const s of day.sessions) {
      if (s.cancelled) continue;
      scheduled += 1;
      if (s.record && s.record.status !== 'unmarked') {
        marked += 1;
        attended += s.record.attendedMinutes;
        conducted += s.record.durationMinutes;
      }
    }
  }
  return {
    weekStart: weekStartIso,
    scheduled, marked,
    attendedMinutes: attended,
    conductedMinutes: conducted,
    percent: conducted > 0 ? (attended / conducted) * 100 : null,
  };
}

/** Overlap validation for timetable editing (spec §4.6). */
export function findOverlaps(
  entries: TimetableEntry[],
  candidate: Pick<TimetableEntry, 'dayOfWeek' | 'startMin' | 'endMin' | 'effectiveFrom' | 'effectiveTo'>,
  ignoreId?: string,
): [TimetableEntry, TimetableEntry][] {
  const overlaps: [TimetableEntry, TimetableEntry][] = [];
  for (const e of entries) {
    if (ignoreId && e.id === ignoreId) continue;
    if (e.dayOfWeek !== candidate.dayOfWeek) continue;
    // date-range overlap: assume open-ended when effectiveTo missing
    const aStart = e.effectiveFrom;
    const aEnd = e.effectiveTo ?? '9999-12-31';
    const bStart = candidate.effectiveFrom;
    const bEnd = candidate.effectiveTo ?? '9999-12-31';
    if (aStart > bEnd || bStart > aEnd) continue;
    if (e.startMin < candidate.endMin && candidate.startMin < e.endMin) {
      overlaps.push([e, { ...candidate, id: ignoreId ?? 'candidate' } as TimetableEntry]);
    }
  }
  return overlaps;
}
