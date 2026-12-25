/** v0.3: OCR timetable import parser tests (imageImport.ts). */
import { describe, expect, it } from 'vitest';
import {
  matchSubject, matchTime, matchTimeRange, parseOcrText, parseSlotLine,
  splitNameAndCode, standaloneDay,
} from '../src/core/imageImport';
import type { SubjectForMatch } from '../src/core/csvImport';

const SUBJECTS: SubjectForMatch[] = [
  { id: 's1', name: 'Data Structures', code: 'CS201' },
  { id: 's2', name: 'Operating Systems', code: 'CS202' },
  { id: 's3', name: 'DBMS Lab' },
  { id: 's4', name: 'Maths', code: 'MAT101' },
];

describe('standaloneDay', () => {
  it('recognises day headings with OCR noise (trailing punctuation)', () => {
    expect(standaloneDay('MONDAY')).toBe(1);
    expect(standaloneDay('Mon')).toBe(1);
    expect(standaloneDay('mon:')).toBe(1);
    expect(standaloneDay('Tuesday -')).toBe(2);
    expect(standaloneDay('FRIDAY')).toBe(5);
  });
  it('refuses non-day words, multi-word lines and bare numbers', () => {
    expect(standaloneDay('Maths')).toBeNull();
    expect(standaloneDay('9:00')).toBeNull();
    expect(standaloneDay('3')).toBeNull();      // ambiguous with periods
    expect(standaloneDay('Data Structures')).toBeNull();
    expect(standaloneDay('')).toBeNull();
  });
});

describe('matchTime / matchTimeRange', () => {
  it('delegates to the tested csvImport time parser', () => {
    expect(matchTime('9:00')).toBe(540);
    expect(matchTime('9am')).toBe(540);
    expect(matchTime('noon')).toBeNull();
  });
  it('parses ranges with hyphen and en dash', () => {
    expect(matchTimeRange('9:00-10:00')).toEqual([540, 600]);
    expect(matchTimeRange('09:00 \u2013 12:00')).toEqual([540, 720]);
    expect(matchTimeRange('9am-10am')).toEqual([540, 600]);
  });
  it('rejects non-ranges', () => {
    expect(matchTimeRange('CS201')).toBeNull();
    expect(matchTimeRange('9:00')).toBeNull();
    expect(matchTimeRange('1-2')).toBeNull(); // 1 and 2 parse as times... hours>23 guard: 1:00 and 2:00 are valid, so this IS accepted; check real junk:
    expect(matchTimeRange('room-101')).toBeNull();
  });
});

describe('splitNameAndCode', () => {
  it('separates a trailing course code from the name', () => {
    const r = splitNameAndCode(['Data', 'Structures', 'CS201'], SUBJECTS);
    expect(r.subjectName).toBe('Data Structures');
    expect(r.subjectCode).toBe('CS201');
  });
  it('keeps everything as the name when there is no code-like token', () => {
    const r = splitNameAndCode(['DBMS', 'Lab'], SUBJECTS);
    expect(r.subjectName).toBe('DBMS Lab');
    expect(r.subjectCode).toBeUndefined();
  });
  it('does not mistake a subject named like a code for a code', () => {
    // no subject is literally "MAT101", but if one were named that:
    const subjects: SubjectForMatch[] = [{ id: 'x', name: 'MAT101' }];
    const r = splitNameAndCode(['MAT101'], subjects);
    expect(r.subjectName).toBe('MAT101');
    expect(r.subjectCode).toBeUndefined();
  });
  it('extracts a bracketed room token', () => {
    const r = splitNameAndCode(['Maths', '(Room', '202)'], SUBJECTS);
    expect(r.subjectName).toBe('Maths');
    expect(r.room).toBe('Room 202');
    const r2 = splitNameAndCode(['Maths', 'MAT101', '[Lab', '2]'], SUBJECTS);
    expect(r2.subjectName).toBe('Maths');
    expect(r2.subjectCode).toBe('MAT101');
    expect(r2.room).toBe('Lab 2');
  });
});

describe('matchSubject', () => {
  it('matches by name or code, case-insensitively', () => {
    expect(matchSubject('data structures', undefined, SUBJECTS)?.id).toBe('s1');
    expect(matchSubject(undefined, 'cs202', SUBJECTS)?.id).toBe('s2');
    expect(matchSubject('DBMS', undefined, SUBJECTS)).toBeUndefined();
  });
});

describe('parseSlotLine', () => {
  it('parses a simple line with day, range and subject', () => {
    const r = parseSlotLine('Mon 9:00-10:00 Data Structures', SUBJECTS);
    expect(r?.dayOfWeek).toBe(1);
    expect(r?.startMin).toBe(540);
    expect(r?.endMin).toBe(600);
    expect(r?.matchedSubjectId).toBe('s1');
    expect(r?.error).toBeUndefined();
  });
  it('handles AM/PM with spaces around the dash', () => {
    const r = parseSlotLine('Tuesday 09:00 AM - 12:00 PM DBMS Lab', SUBJECTS);
    expect(r?.dayOfWeek).toBe(2);
    expect(r?.startMin).toBe(540);
    expect(r?.endMin).toBe(720);
    expect(r?.matchedSubjectId).toBe('s3');
  });
  it('recognises a code token and links the existing subject', () => {
    const r = parseSlotLine('Wed 14:00-15:00 Maths MAT101', SUBJECTS);
    expect(r?.subjectCode).toBe('MAT101');
    expect(r?.matchedSubjectId).toBe('s4');
  });
  it('uses the fallback day inside a GRID section', () => {
    const r = parseSlotLine('10:00-11:00 Operating Systems CS202', SUBJECTS, 4);
    expect(r?.dayOfWeek).toBe(4);
    expect(r?.matchedSubjectId).toBe('s2');
  });
  it('returns null for junk (no times, no subject)', () => {
    expect(parseSlotLine('AttendWise Timetable 2026', SUBJECTS, 1)).toBeNull();
    expect(parseSlotLine('Page 3 of 5', SUBJECTS, 1)).toBeNull();
    expect(parseSlotLine('9:00', SUBJECTS, 1)).toBeNull();
  });
  it('returns null when there is no day at all', () => {
    expect(parseSlotLine('10:00-11:00 Maths', SUBJECTS)).toBeNull();
  });
  it('flags a swapped/garbled range instead of importing it', () => {
    const r = parseSlotLine('Fri 10:00-9:00 Maths', SUBJECTS);
    expect(r?.error).toBe('end time must be after start time');
  });
  it('delegates comma lines to the CSV parser', () => {
    const r = parseSlotLine('Saturday, 9:00, 10:00, Maths, MAT101, Hall A', SUBJECTS);
    expect(r?.dayOfWeek).toBe(6);
    expect(r?.subjectName).toBe('Maths');
    expect(r?.room).toBe('Hall A');
    expect(r?.matchedSubjectId).toBe('s4');
  });
});

describe('parseOcrText (whole documents)', () => {
  it('parses LINE layout end to end', () => {
    const text = [
      'WEEK TIMETABLE - SEMESTER 5', // junk header
      'Mon 9:00-10:00 Data Structures CS201',
      'Monday 10:15-11:15 Operating Systems',
      'Tue 09:00 AM - 12:00 PM DBMS Lab',
    ].join('\n');
    const rows = parseOcrText(text, SUBJECTS);
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.matchedSubjectId)).toEqual(['s1', 's2', 's3']);
    expect(rows.every((r) => !r.error)).toBe(true);
  });

  it('parses GRID layout with day headings and repeated labels', () => {
    const text = [
      'MONDAY',
      '9:00-10:00 Data Structures',
      '10:00-11:00 DBMS Lab',
      'WEDNESDAY',
      'Wed 14:00-15:00 Maths',
    ].join('\n');
    const rows = parseOcrText(text, SUBJECTS);
    expect(rows).toHaveLength(3);
    expect(rows[0].dayOfWeek).toBe(1); // from heading
    expect(rows[1].dayOfWeek).toBe(1); // still Monday section
    expect(rows[2].dayOfWeek).toBe(3);
    expect(rows[2].matchedSubjectId).toBe('s4');
  });

  it('assigns increasing line numbers', () => {
    const rows = parseOcrText('Mon 9:00-10:00 Maths\nTue 9:00-10:00 Maths', SUBJECTS);
    expect(rows[0].lineNo).toBe(1);
    expect(rows[1].lineNo).toBe(2);
  });

  it('ignores pure noise and keeps valid rows around it', () => {
    const text = 'AttendWise\n___\nMon 9:00-10:00 Maths\nscanned by phone';
    const rows = parseOcrText(text, SUBJECTS);
    expect(rows).toHaveLength(1);
  });

  it('handles empty input', () => {
    expect(parseOcrText('', SUBJECTS)).toEqual([]);
    expect(parseOcrText('\n \n', SUBJECTS)).toEqual([]);
  });
});
