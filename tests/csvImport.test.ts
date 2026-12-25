/** v0.3: CSV timetable import parser tests. */
import { describe, expect, it } from 'vitest';
import {
  CSV_TEMPLATE, importableRows, parseCsvLines, parseDay, parseTime,
  parseTimetableCSV, type SubjectForMatch,
} from '../src/core/csvImport';

const SUBJECTS: SubjectForMatch[] = [
  { id: 's1', name: 'Data Structures', code: 'CS201' },
  { id: 's2', name: 'Operating Systems', code: 'CS202' },
  { id: 's3', name: 'DBMS Lab' },
];

describe('parseTime', () => {
  it('parses plain 24h and zero-padded times', () => {
    expect(parseTime('9:00')).toBe(540);
    expect(parseTime('09:00')).toBe(540);
    expect(parseTime('13:30')).toBe(810);
    expect(parseTime('9')).toBe(540);
  });
  it('parses am/pm', () => {
    expect(parseTime('9:00 AM')).toBe(540);
    expect(parseTime('9:00 pm')).toBe(1260);
    expect(parseTime('12:00 AM')).toBe(0);
    expect(parseTime('12:30 PM')).toBe(750);
    expect(parseTime('9am')).toBe(540);
  });
  it('rejects invalid times', () => {
    expect(parseTime('25:00')).toBeNull();
    expect(parseTime('9:75')).toBeNull();
    expect(parseTime('noon')).toBeNull();
    expect(parseTime('')).toBeNull();
  });
});

describe('parseDay', () => {
  it('accepts names, abbreviations and numbers', () => {
    expect(parseDay('Mon')).toBe(1);
    expect(parseDay('MONDAY')).toBe(1);
    expect(parseDay('Fri')).toBe(5);
    expect(parseDay('7')).toBe(7);
    expect(parseDay('sunday')).toBe(7);
  });
  it('rejects out-of-range and unknown', () => {
    expect(parseDay('0')).toBeNull();
    expect(parseDay('8')).toBeNull();
    expect(parseDay('Funday')).toBeNull();
  });
});

describe('parseCsvLines', () => {
  it('handles quoted commas and CRLF', () => {
    const rows = parseCsvLines('a,b\r\n"x, y",z\r\n');
    expect(rows).toEqual([['a', 'b'], ['x, y', 'z']]);
  });
  it('handles "" escapes', () => {
    expect(parseCsvLines('a\n"say ""hi"""')[1]).toEqual(['say "hi"']);
  });
  it('skips blank lines', () => {
    expect(parseCsvLines('a\n\n\nb\n')).toEqual([['a'], ['b']]);
  });
});

describe('parseTimetableCSV', () => {
  it('parses the shipped template end to end', () => {
    const rows = parseTimetableCSV(CSV_TEMPLATE, SUBJECTS);
    // rows: header + 5 data lines
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({ dayOfWeek: 1, startMin: 540, endMin: 600, matchedSubjectId: 's1' });
    expect(rows[1]).toMatchObject({ dayOfWeek: 1, startMin: 615, endMin: 675, matchedSubjectId: 's2' });
    expect(rows[2]).toMatchObject({ dayOfWeek: 2, startMin: 540, endMin: 720, matchedSubjectId: 's3' });
    expect(rows[3].dayOfWeek).toBe(3);
    expect(rows[3].room).toBeUndefined();              // room col empty -> absent
    expect(rows[3].matchedSubjectId).toBeUndefined();  // Maths is not an existing subject
    expect(rows[3].subjectName).toBe('Maths');
    expect(rows[4]).toMatchObject({ dayOfWeek: 5, startMin: 540, endMin: 600 }); // '9:00 AM' parses
    expect(rows.every((r) => !r.error)).toBe(true);
  });

  it('matches by code when name differs', () => {
    const rows = parseTimetableCSV('Monday,9:00,10:00,DSA,CS201,', SUBJECTS);
    expect(rows[0].matchedSubjectId).toBe('s1');
  });

  it('works without a header row (positional)', () => {
    const rows = parseTimetableCSV('Tuesday,09:00,10:00,DBMS Lab,,Room 5', SUBJECTS);
    expect(rows[0]).toMatchObject({ dayOfWeek: 2, startMin: 540, endMin: 600, matchedSubjectId: 's3' });
  });

  it('supports alternate header names', () => {
    const rows = parseTimetableCSV(
      'weekday,from,to,course,code,venue\nWed, 14:00, 15:00, Maths , ,Hall', SUBJECTS);
    expect(rows[0]).toMatchObject({ dayOfWeek: 3, startMin: 840, endMin: 900 });
  });

  it('flags invalid rows without dropping good ones', () => {
    const rows = parseTimetableCSV(
      ['day,start,end,subject,code,room',
       'Funday,9:00,10:00,Maths,,',           // unknown day
       'Monday,10:00,9:00,Maths,,',           // end before start
       'Monday,noon,10:00,Maths,,',           // bad time
       ',9:00,10:00,,,',                      // no day, no subject
       'Monday,9:00,10:00,Operating Systems,,' // good
      ].join('\n'), SUBJECTS);
    expect(rows.map((r) => !!r.error)).toEqual([true, true, true, true, false]);
    expect(importableRows(rows)).toHaveLength(1);
    expect(rows[0].error).toContain('unknown day');
  });

  it('returns empty for empty/blank input', () => {
    expect(parseTimetableCSV('', SUBJECTS)).toEqual([]);
    expect(parseTimetableCSV('  \n \n', SUBJECTS)).toEqual([]);
  });

  it('preserves line numbers for error reporting', () => {
    const rows = parseTimetableCSV('day,start,end,subject\nMon,9,10,Maths\nMon,x,10,Maths', SUBJECTS);
    expect(rows[0].lineNo).toBe(2);
    expect(rows[1].lineNo).toBe(3);
  });
});
