/**
 * IndexedDB persistence via Dexie. The ONLY module that performs I/O.
 * All queries are scoped by profileId (data isolation between profiles).
 */
import { withBalances } from './balances';
import { applyClosures } from './calendar';
import Dexie, { type Table } from 'dexie';
import type {
  AttendanceRecord, CalendarEvent, CalendarConfig, Policy, Profile,
  SessionCancellation, Subject, TimetableEntry, Weekday,
} from './types';
import { uid } from './types';

export interface AppConfig {
  termEnd?: string;
  profileId: string;
  workingDays: Weekday[];
  collegeOpenMin: number;
  collegeCloseMin: number;
  defaultLectureMinutes: number;
  notificationsEnabled: boolean;
  /** v0.2: ISO weekday (1=Mon..7=Sun) for the weekly summary reminder; 0/absent = off. */
  weeklyReminderDay?: Weekday | 0;
}

export class AttendWiseDB extends Dexie {
  profiles!: Table<Profile, string>;
  policies!: Table<Policy, number>;
  subjects!: Table<Subject, string>;
  timetable!: Table<TimetableEntry, string>;
  events!: Table<CalendarEvent, string>;
  cancellations!: Table<SessionCancellation, string>;
  records!: Table<AttendanceRecord, string>;
  configs!: Table<AppConfig, string>; // key = profileId

  constructor() {
    super('attendwise');
    // v1 used numeric auto-increment keys; v2 uses out-of-line string ids (uid()).
    this.version(1).stores({
      profiles: 'id',
      policies: '++id, profileId',
      subjects: '++id, profileId, name',
      timetable: '++id, profileId, subjectId, effectiveFrom',
      events: '++id, profileId, date',
      cancellations: '++id, profileId, date',
      records: '++id, [profileId+date+subjectId], profileId, date, updatedAt',
      configs: 'profileId',
    });
    this.version(2)
      .stores({
        profiles: 'id',
        policies: '++id, profileId',
        subjects: 'id, profileId, name',
        timetable: 'id, profileId, subjectId, effectiveFrom',
        events: 'id, profileId, date',
        cancellations: 'id, profileId, date',
        records: 'id, [profileId+date+subjectId], profileId, date, subjectId, updatedAt',
        configs: 'profileId',
      })
      .upgrade(async (tx) => {
        const rekey = async (name: string) => {
          const table = tx.table(name);
          const rows = (await table.toArray()) as Array<{ id?: unknown }>;
          for (const row of rows) {
            const oldKey = row.id as string | number | undefined;
            row.id = uid();
            await table.put(row);
            if (oldKey !== undefined) await table.delete(oldKey);
          }
        };
        await rekey('subjects');
        await rekey('timetable');
        await rekey('events');
        await rekey('cancellations');
        await rekey('records');
      });
  }
}

export const db = typeof indexedDB !== 'undefined'
  ? new AttendWiseDB()
  : (null as unknown as AttendWiseDB); // tests may run without IndexedDB

/** Pure scoping helper (used by UI and by Test L). */
export function scopeByProfile<T extends { profileId: string }>(
  rows: T[], profileId: string,
): T[] {
  return rows.filter((r) => r.profileId === profileId);
}

export async function createProfile(
  data: Omit<Profile, 'id' | 'createdAt'>,
  defaults: { policy: Omit<Policy, 'profileId'>; config: Omit<AppConfig, 'profileId'> },
): Promise<Profile> {
  const profile: Profile = { ...data, id: uid(), createdAt: new Date().toISOString() };
  await db.transaction('rw', [db.profiles, db.policies, db.configs], async () => {
    await db.profiles.add(profile);
    await db.policies.add({ profileId: profile.id, ...defaults.policy });
    await db.configs.add({ profileId: profile.id, ...defaults.config });
  });
  return profile;
}

export function getActiveProfileId(): string | null {
  try {
    return localStorage.getItem('attendwise.activeProfile');
  } catch {
    return null;
  }
}

export function setActiveProfileId(id: string | null): void {
  try {
    if (id) localStorage.setItem('attendwise.activeProfile', id);
    else localStorage.removeItem('attendwise.activeProfile');
  } catch { /* private mode */ }
}

export interface ProfileData {
  profile: Profile;
  policy: Policy;
  config: AppConfig;
  subjects: Subject[];
  timetable: TimetableEntry[];
  events: CalendarEvent[];
  cancellations: SessionCancellation[];
  records: AttendanceRecord[];
  rawRecords?: AttendanceRecord[];
}

export async function loadProfileData(profileId: string): Promise<ProfileData> {
  const [profile, policy, config, subjects, timetable, events, cancellations, records] =
    await Promise.all([
      db.profiles.get(profileId),
      db.policies.where('profileId').equals(profileId).first(),
      db.configs.get(profileId),
      db.subjects.where('profileId').equals(profileId).toArray(),
      db.timetable.where('profileId').equals(profileId).toArray(),
      db.events.where('profileId').equals(profileId).toArray(),
      db.cancellations.where('profileId').equals(profileId).toArray(),
      db.records.where('profileId').equals(profileId).toArray(),
    ]);
  if (!profile || !policy || !config) throw new Error(`Profile ${profileId} incomplete`);
  const calendar = { workingDays: config.workingDays, subjects, timetable, events, cancellations };
  return { profile, policy, config, subjects, timetable, events, cancellations,
    rawRecords: records, records: withBalances(applyClosures(records, calendar), subjects) };
}

export function toCalendarConfig(d: {
  config: AppConfig; timetable: TimetableEntry[]; events: CalendarEvent[];
  cancellations: SessionCancellation[]; subjects: Subject[];
}): CalendarConfig {
  return {
    termEnd: d.config.termEnd,
    workingDays: d.config.workingDays,
    timetable: d.timetable,
    events: d.events,
    cancellations: d.cancellations,
    subjects: d.subjects,
  };
}

/**
 * Save attendance with duplicate protection: one record per
 * (profileId, date, subjectId, startMin). Editing increments editedCount and
 * appends to the audit trail (spec §5.2, §15).
 */
export async function saveRecord(
  profileId: string,
  input: Omit<AttendanceRecord, 'id' | 'updatedAt' | 'editedCount' | 'audit'> &
    { id?: string },
): Promise<string> {
  const existing = input.id
    ? await db.records.get(input.id)
    : await db.records
      .where('[profileId+date+subjectId]')
      .equals([profileId, input.date, input.subjectId])
      .filter((r) => r.startMin === input.startMin)
      .first();
  if (input.id && (!existing || existing.profileId!==profileId || existing.date!==input.date ||
      existing.subjectId!==input.subjectId || existing.startMin!==input.startMin))
    throw Error('This class changed. Reload and review before saving.');
  const now = new Date().toISOString();
  if (existing) {
    const audit = [...existing.audit, { at: now, from: existing.status, to: input.status }];
    await db.records.update(existing.id!, {
      ...existing,
      attendedMinutes: input.attendedMinutes,
      status: input.status,
      cancelled: input.cancelled,
      durationMinutes: input.durationMinutes,
      endMin: input.endMin,
      subjectNameSnapshot: input.subjectNameSnapshot,
      updatedAt: now,
      editedCount: existing.editedCount + 1,
      audit,
    });
    return existing.id!;
  }
  const record: AttendanceRecord = {
    id: uid(),
    profileId,
    date: input.date,
    subjectId: input.subjectId,
    subjectNameSnapshot: input.subjectNameSnapshot,
    startMin: input.startMin,
    endMin: input.endMin,
    durationMinutes: input.durationMinutes,
    attendedMinutes: input.attendedMinutes,
    status: input.status,
    cancelled: input.cancelled,
    updatedAt: now,
    editedCount: 0,
    audit: [],
  };
  return db.records.add(record);
}

export async function deleteProfileCascade(profileId: string): Promise<void> {
  await db.transaction('rw',
    [db.profiles, db.policies, db.subjects, db.timetable, db.events, db.cancellations, db.records, db.configs],
    async () => {
      await db.records.where('profileId').equals(profileId).delete();
      await db.cancellations.where('profileId').equals(profileId).delete();
      await db.events.where('profileId').equals(profileId).delete();
      await db.timetable.where('profileId').equals(profileId).delete();
      await db.subjects.where('profileId').equals(profileId).delete();
      await db.policies.where('profileId').equals(profileId).delete();
      await db.configs.delete(profileId);
      await db.profiles.delete(profileId);
    });
}
