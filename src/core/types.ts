/** AttendWise domain types. Pure data — no React, no DOM. */

export type SubjectType = 'lecture' | 'practical' | 'tutorial' | 'seminar' | 'other';
export type UnitMode = 'hours' | 'periods' | 'sessions';
export type OverallMethod = 'total_units' | 'avg_subjects';
export type SessionStatus = 'present' | 'absent' | 'partial' | 'unmarked';
export type StatusLevel = 'safe' | 'warning' | 'defaulter' | 'no_data';

/** ISO weekday: 1 = Monday … 7 = Sunday (used everywhere; never JS 0=Sun). */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface Profile {
  syncId?: string;
  id: string;
  name: string;
  college?: string;
  university?: string;
  course?: string;
  department?: string;
  semester?: string;
  academicYear?: string;
  section?: string;
  createdAt: string;
}

export interface Policy {
  profileId: string;
  unitMode: UnitMode;
  minPercent: number;          // required attendance (safe boundary)
  warningPercent: number;      // undertaking notice boundary (informational)
  defaulterPercent: number;    // below this => defaulter
  periodLengthMinutes: number; // used when unitMode = 'periods'
  overallMethod: OverallMethod;
  allowPartial: boolean;       // offer partial attendance UI
}

/**
 * v0.3: optional per-subject overrides on top of the profile policy —
 * e.g. labs count in sessions while lectures count in hours, or one subject
 * has a stricter minimum. Only keys that differ from the profile policy are
 * stored; everything else falls back to the profile policy at calculation time.
 */
export interface SubjectPolicyOverride {
  unitMode?: UnitMode;
  periodLengthMinutes?: number;
  minPercent?: number;
  warningPercent?: number;
  defaulterPercent?: number;
  allowPartial?: boolean;
}

export interface Balance { attended: number; conducted: number; through: string }

export interface Subject {
  syncId?: string;
  balance?: Balance;
  id: string;
  profileId: string;
  name: string;
  code?: string;
  type: SubjectType;
  policyOverride?: SubjectPolicyOverride;
  color: string;
  defaultDurationMinutes: number;
  teacher?: string;
  archived: boolean;
  createdAt: string;
}

/** Weekly template entry. effectiveFrom/effectiveTo ('YYYY-MM-DD') scope it in time. */
export interface TimetableEntry {
  sharedGroup?: string;
  id: string;
  profileId: string;
  dayOfWeek: Weekday;          // ISO weekday of the recurring slot
  startMin: number;            // minutes from midnight
  endMin: number;
  subjectId: string;
  effectiveFrom: string;
  effectiveTo?: string;        // inclusive; omit = open-ended
  label?: string;
}

export type CalendarEventKind =
  | 'weekly_holiday' | 'special_working_day' | 'public_holiday'
  | 'college_holiday' | 'exam' | 'vacation' | 'note' | 'medical_leave' | 'duty_leave';

export interface CalendarEvent {
  sharedGroup?: string;
  id: string;
  profileId: string;
  date: string;                // 'YYYY-MM-DD' (single date)
  kind: CalendarEventKind;
  note?: string;
}

export interface SessionCancellation {
  sharedGroup?: string;
  id: string;
  profileId: string;
  date: string;
  subjectId?: string;          // undefined = whole day cancelled
  startMin: number;
  endMin: number;
  reason?: string;
}

/** Persisted attendance. Snapshots name/duration so timetable edits never rewrite history. */
export interface AttendanceRecord {
  balance?: Balance;
  id: string;
  profileId: string;
  date: string;
  subjectId: string;
  subjectNameSnapshot: string;
  startMin: number;
  endMin: number;
  durationMinutes: number;
  attendedMinutes: number;
  status: SessionStatus;       // present | absent | partial (unmarked => no record)
  cancelled: boolean;          // cancelled sessions never count as conducted
  updatedAt: string;
  editedCount: number;
  audit: { at: string; from: string; to: string }[];
}

/** A concrete session materialized for one date. */
export interface ScheduledSession {
  id: string;                  // deterministic: date|subjectId|startMin
  date: string;
  subjectId: string;
  subjectName: string;
  startMin: number;
  endMin: number;
  durationMinutes: number;
  cancelled: boolean;
  cancellationReason?: string;
  record?: AttendanceRecord;   // present only if attendance was saved
}

export interface DaySchedule {
  date: string;
  weekday: Weekday;
  isWorkingDay: boolean;
  isSpecialWorkingDay: boolean;
  holidayReason?: string;
  sessions: ScheduledSession[];
}

/** Everything the calendar engine needs — assembled from the DB layer. */
export interface CalendarConfig {
  termEnd?: string;
  workingDays: Weekday[];      // normal working days (ISO)
  timetable: TimetableEntry[];
  events: CalendarEvent[];
  cancellations: SessionCancellation[];
  subjects: Subject[];         // for name snapshots (incl. archived)
}

export function fmtMin(min: number): string {
  const h24 = Math.floor(min / 60) % 24;
  const m = min % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h}:${String(m).padStart(2, '0')} ${ampm}`;
}

export function uid(): string {
  return (globalThis.crypto?.randomUUID?.() ??
    `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
}
