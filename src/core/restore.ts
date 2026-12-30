import { validBalance } from './balances';
import { db } from './db';
import type { BackupFile } from './export';
import { uid } from './types';

export function remapBackup(b: BackupFile) {
  if (!b.config || !Array.isArray(b.config.workingDays) || !b.profile.name ||
      !['hours','sessions','periods'].includes(b.policy.unitMode) ||
      !Number.isFinite(b.policy.minPercent)) throw Error('Invalid profile or rules.');
  const profileId = uid();
  const ids = new Map<string, string>();
  const copy = <T extends { id: string }>(row: T) => ({ ...row, id: uid(), profileId });
  const subjects = b.subjects.map(s => {
    if (s.balance && !validBalance(s.balance)) throw Error('Invalid starting totals.');
    if (!s.id || !s.name || ids.has(s.id)) throw Error('Invalid or duplicate subject.');
    const row = { ...copy(s), syncId:s.syncId||s.id };
    ids.set(s.id, row.id);
    return row;
  });
  function ref(id: string) {
    const result = ids.get(id);
    if (!result) throw Error('Missing subject in backup.');
    return result;
  }
  // The policy primary key is an auto-incremented local database ID.
  const { id: _oldKey, ...policy } = b.policy as BackupFile['policy'] & { id?: number };
  return {
    profile: { ...b.profile, syncId:b.profile.syncId||b.profile.id, id: profileId, createdAt: new Date().toISOString() },
    policy: { ...policy, profileId }, config: { ...b.config, profileId, notificationsEnabled:false }, subjects,
    timetable: b.timetable.map(t => ({ ...copy(t), subjectId: ref(t.subjectId) })),
    events: b.events.map(copy),
    cancellations: b.cancellations.map(c => ({ ...copy(c), subjectId: c.subjectId ? ref(c.subjectId) : undefined })),
    records: b.records.map(r => {
      if (r.balance || !Array.isArray(r.audit) || !Number.isFinite(r.durationMinutes) || r.durationMinutes <= 0 ||
          !Number.isFinite(r.attendedMinutes) || r.attendedMinutes < 0 || r.attendedMinutes > r.durationMinutes ||
          !['present','absent','partial','unmarked'].includes(r.status)) throw Error('Invalid attendance record.');
      return { ...copy(r), subjectId: ref(r.subjectId) };
    }),
  };
}

export async function restoreBackup(b: BackupFile) {
  const rows = remapBackup(b);
  await db.transaction('rw', db.tables, async () => {
    await db.profiles.add(rows.profile);
    await db.policies.add(rows.policy);
    await db.configs.add(rows.config);
    await db.subjects.bulkAdd(rows.subjects);
    await db.timetable.bulkAdd(rows.timetable);
    await db.events.bulkAdd(rows.events);
    await db.cancellations.bulkAdd(rows.cancellations);
    await db.records.bulkAdd(rows.records);
  });
}
