import { db, saveRecord } from './db';
import type { ScheduledSession, AttendanceRecord } from './types';
import { todayISO } from './calendar';

export function completed(s: ScheduledSession, now: Date) {
  const today = todayISO();
  return !s.cancelled && !s.record && (s.date < today ||
    (s.date === today && s.endMin <= now.getHours() * 60 + now.getMinutes()));
}

/** Only insert missing marks. A repeated notification action must never overwrite a correction. */
export async function quickMark(profileId: string, sessions: ScheduledSession[], status: 'present'|'absent') {
  return db.transaction('rw', [db.records,db.profiles,db.cancellations], async () => {
    if (!await db.profiles.get(profileId)) throw Error('Profile unavailable.');
    const changes: AttendanceRecord[] = [];
    const cancellations = await db.cancellations.where('profileId').equals(profileId).toArray();
    for (const s of sessions) {
      if (!completed(s,new Date()) || cancellations.some(c => c.date === s.date &&
        (!c.subjectId || c.subjectId === s.subjectId) && c.startMin <= s.startMin && c.endMin >= s.endMin)) continue;
      const existing = await db.records.where('[profileId+date+subjectId]')
        .equals([profileId,s.date,s.subjectId]).filter(r => r.startMin === s.startMin).first();
      if (existing) continue;
      const id = await saveRecord(profileId, { profileId, date:s.date, subjectId:s.subjectId,
        subjectNameSnapshot:s.subjectName, startMin:s.startMin, endMin:s.endMin,
        durationMinutes:s.durationMinutes, attendedMinutes:status === 'present' ? s.durationMinutes : 0,
        cancelled:false, status });
      changes.push((await db.records.get(id))!);
    }
    return changes;
  });
}

export async function undoQuickMark(changes: AttendanceRecord[]) {
  await db.transaction('rw', db.records, async () => {
    for (const r of changes) {
      const current = await db.records.get(r.id);
      if (!current || current.profileId !== r.profileId || current.editedCount !== r.editedCount ||
          current.updatedAt !== r.updatedAt) throw Error('These marks changed. Review them in Attendance.');
      await db.records.delete(r.id);
    }
  });
}
