/**
 * Shared import pipeline for CSV and OCR dialogs (v0.3): takes validated
 * CsvRow[] from either parser, creates missing subjects, checks overlaps,
 * and writes timetable entries through the normal state mutations.
 */
import { db } from '../core/db';
import { uid, type Subject } from '../core/types';
import { useApp } from '../state';
import { importableRows, type CsvRow } from '../core/csvImport';
import { findOverlaps } from '../core/calendar';
import type { TimetableEntry } from '../core/types';
import { SUBJECT_COLORS } from '../pages/Onboarding';

export function useRowImport() {
  const { data, reload } = useApp();

  const run = async (opts: {
    rows: CsvRow[];
    unresolvedMode: 'create' | 'skip';
    effectiveFrom: string;
  }): Promise<number> => {
    const { rows, unresolvedMode, effectiveFrom } = opts;
    const good = importableRows(rows);
    const importable = unresolvedMode === 'create'
      ? good
      : good.filter((r) => r.matchedSubjectId);
    if (importable.length === 0) throw new Error('Nothing to import.');

    // Warn about overlaps against the existing timetable and within the batch.
    let overlapCount = 0;
    type Cand = Pick<TimetableEntry, 'dayOfWeek' | 'startMin' | 'endMin' | 'effectiveFrom' | 'effectiveTo'>;
    const batch: Cand[] = [];
    for (const r of importable) {
      const candidate: Cand = {
        dayOfWeek: r.dayOfWeek!, startMin: r.startMin!, endMin: r.endMin!,
        effectiveFrom, effectiveTo: undefined,
      };
      const clashes = [
        ...findOverlaps(data!.timetable, candidate),
        ...findOverlaps(batch as unknown as TimetableEntry[], candidate),
      ];
      if (clashes.length > 0) overlapCount++;
      batch.push(candidate);
    }
    if (overlapCount > 0 &&
        !window.confirm(`${overlapCount} of ${importable.length} rows overlap existing or imported slots.\nImport anyway?`)) {
      return 0; // user cancelled
    }

    if (!data) throw Error('Select a profile first.');
    const profileId = data.profile.id;
    const count = await db.transaction('rw', [db.subjects, db.timetable, db.configs], async () => {
      const subjects = await db.subjects.where('profileId').equals(profileId).toArray();
      const slots = await db.timetable.where('profileId').equals(profileId).toArray();
      const norm = (s?: string) => s?.trim().toLowerCase();
      const additions: Subject[] = [];
      const entries: TimetableEntry[] = [];
      for (const row of importable) {
        const code = norm(row.subjectCode), name = norm(row.subjectName);
        let subject = subjects.find(s => !s.archived && (s.id === row.matchedSubjectId ||
          (code && norm(s.code) === code) ||
          (name && norm(s.name) === name && (!code || !s.code))));
        if (!subject) {
          if (unresolvedMode === 'skip') continue;
          subject = { id: uid(), profileId, name: row.subjectName || row.subjectCode || 'Untitled',
            code: row.subjectCode || undefined, type: /\blab\b/i.test(name ?? '') ? 'practical' : 'lecture',
            color: SUBJECT_COLORS[subjects.length % SUBJECT_COLORS.length],
            defaultDurationMinutes: row.endMin! - row.startMin!, archived: false, createdAt: new Date().toISOString() };
          subjects.push(subject);
          additions.push(subject);
        }
        const subjectId = subject.id;
        if (slots.some(s => s.subjectId === subjectId && s.dayOfWeek === row.dayOfWeek &&
            s.startMin === row.startMin && s.endMin === row.endMin && !s.effectiveTo && s.effectiveFrom <= effectiveFrom)) continue;
        const slot = { id: uid(), profileId, subjectId, dayOfWeek: row.dayOfWeek!,
          startMin: row.startMin!, endMin: row.endMin!, effectiveFrom, label: row.room || undefined };
        slots.push(slot);
        entries.push(slot);
      }
      const config = await db.configs.get(profileId);
      if (!config) throw Error('Missing profile configuration.');
      const workingDays = [...new Set([...config.workingDays,...entries.map(s => s.dayOfWeek)])].sort();
      await db.configs.update(profileId,{ workingDays });
      await db.subjects.bulkAdd(additions);
      await db.timetable.bulkAdd(entries);
      return entries.length;
    });
    await reload();
    if(!count) throw Error('These classes are already in your schedule.');
    return count;
  };

  return { run };
}
