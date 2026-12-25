/**
 * Shared import pipeline for CSV and OCR dialogs (v0.3): takes validated
 * CsvRow[] from either parser, creates missing subjects, checks overlaps,
 * and writes timetable entries through the normal state mutations.
 */
import { useApp } from '../state';
import { importableRows, type CsvRow } from '../core/csvImport';
import { findOverlaps } from '../core/calendar';
import type { TimetableEntry } from '../core/types';
import { SUBJECT_COLORS } from '../pages/Onboarding';

export function useRowImport() {
  const { data, addSubject, addTimetableEntry } = useApp();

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

    // Create missing subjects first so timetable rows can reference them.
    const idByLine = new Map<number, string>();
    for (const r of good) {
      if (r.matchedSubjectId) { idByLine.set(r.lineNo, r.matchedSubjectId); continue; }
      if (unresolvedMode !== 'create') continue;
      const subject = await addSubject({
        name: r.subjectName ?? r.subjectCode ?? 'Untitled',
        code: r.subjectCode || undefined,
        type: 'lecture',
        color: SUBJECT_COLORS[idByLine.size % SUBJECT_COLORS.length],
        defaultDurationMinutes: data!.config.defaultLectureMinutes || 60,
        teacher: undefined,
      });
      idByLine.set(r.lineNo, subject);
    }
    let added = 0;
    for (const r of importable) {
      await addTimetableEntry({
        dayOfWeek: r.dayOfWeek!,
        startMin: r.startMin!,
        endMin: r.endMin!,
        subjectId: idByLine.get(r.lineNo)!,
        effectiveFrom,
        label: r.room || undefined,
      });
      added++;
    }
    return added;
  };

  return { run };
}
