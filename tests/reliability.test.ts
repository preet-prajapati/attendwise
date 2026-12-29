import { expect, it } from 'vitest';
import { recoveryPlan, safeAbsences } from '../src/core/engine';
import { applyClosures } from '../src/core/calendar';
import { remapBackup } from '../src/core/restore';
import type { BackupFile } from '../src/core/export';

const backup = {
  profile: { name: 'Sam' }, config: { workingDays: [1] },
  policy: { id: 3, minPercent: 75, unitMode: 'sessions' },
  subjects: [{ id: 'math', name: 'Math' }],
  timetable: [{ subjectId: 'math' }], events: [],
  cancellations: [{ date:'2026-01-05', subjectId: 'math', startMin: 540, endMin: 600 }],
  records: [{ subjectId: 'math', date:'2026-01-05', startMin: 540, endMin: 600, durationMinutes: 60,
    attendedMinutes: 60, status: 'present', audit: [], cancelled: false }],
} as unknown as BackupFile;

it('counts each future class once and skips cancellations', () => {
  const totals = { attendedUnits: 7, conductedUnits: 10, percent: 70, sessionsMarked: 10, sessionsPending: 0, absences: 3 };
  const sessions = Array.from({length:5}, (_, i) => ({durationMinutes:60, cancelled: i === 1}));
  const plan = recoveryPlan(totals, sessions, backup.policy);
  expect(plan.sessionsNeeded).toEqual([sessions[0], sessions[2]]);
  expect(plan.projectedPercent).toBeCloseTo(75);
  expect(plan.achievable).toBe(true);
  expect(safeAbsences(10,10,100)).toBe(0);
});

it('restores a consistent independent profile and rejects orphan records', () => {
  const b = remapBackup(backup);
  expect(b.policy).not.toHaveProperty('id');
  expect(b.subjects[0].id).not.toBe('math');
  for (const row of [...b.records,...b.timetable,...b.cancellations]) {
    expect(row.subjectId).toBe(b.subjects[0].id);
    expect(row.profileId).toBe(b.profile.id);
  }
  expect(() => remapBackup({...backup, subjects:[]})).toThrow();
});

it('reverses a cancellation without modifying the original record', () => {
  const cfg = { ...backup, workingDays: backup.config.workingDays };
  expect(applyClosures(backup.records, cfg)[0].cancelled).toBe(true);
  expect(applyClosures(backup.records, {...cfg,cancellations:[]})[0].cancelled).toBe(false);
});
