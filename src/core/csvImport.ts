/**
 * CSV timetable import (v0.3, ROADMAP). Pure parsing + validation, no React
 * and no I/O, so it is unit-testable. The UI layer resolves unresolved
 * subjects (create vs skip) and persists through the normal state mutations.
 *
 * Template columns (header row optional — if missing, columns are positional):
 *   day, start, end, subject, code, room
 * Flexible inputs: day = "Mon"/"Monday"/1; times = "9:00", "09:00",
 * "9:00 AM", "9am". Quoted cells with commas are supported.
 */
import type { Weekday } from './types';

export const CSV_TEMPLATE = [
  'day,start,end,subject,code,room',
  'Monday,09:00,10:00,Data Structures,CS201,Room 101',
  'Monday,10:15,11:15,Operating Systems,CS202,Room 102',
  'Tuesday,09:00,12:00,DBMS Lab,CS203,Lab 2',
  'Wednesday,14:00,15:00,Maths,MAT101,',
  'Friday,09:00 AM,10:00 AM,Seminar,,Hall A',
  '',
].join('\n');

export interface CsvRow {
  lineNo: number;          // 1-based line in the source text (header = 1)
  dayOfWeek?: Weekday;
  startMin?: number;
  endMin?: number;
  subjectName?: string;
  subjectCode?: string;
  room?: string;
  /** id of an existing subject matched by name or code (case-insensitive). */
  matchedSubjectId?: string;
  error?: string;          // set when the row cannot be imported
}

export interface SubjectForMatch { id: string; name: string; code?: string }

const DAY_MAP: Record<string, Weekday> = {
  mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, weds: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6,
  sun: 7, sunday: 7,
};

/** "9:00", "09:00", "9:00 AM", "9am", "13:30" -> minutes from midnight, or null. */
export function parseTime(s: string): number | null {
  const m = String(s ?? '').trim().toLowerCase().match(/^(\d{1,2})(?::(\d{1,2}))?\s*(am|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  const ampm = m[3];
  if (h > 23 || min > 59) return null;
  if (ampm === 'pm' && h < 12) h += 12;
  if (ampm === 'am' && h === 12) h = 0;
  if (h === 24 && min === 0) return null;
  return h * 60 + min;
}

/** "Mon"/"MONDAY"/"1".."7" -> ISO weekday, or null. */
export function parseDay(s: string): Weekday | null {
  const t = String(s ?? '').trim().toLowerCase();
  if (DAY_MAP[t]) return DAY_MAP[t];
  const n = Number(t);
  if (Number.isInteger(n) && n >= 1 && n <= 7) return n as Weekday;
  return null;
}

/** Minimal RFC-4180-ish parser: quotes, embedded commas, "" escapes, CRLF. */
export function parseCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const src = text.replace(/\r\n?/g, '\n');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; }
        else inQuotes = false;
      } else cell += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length > 0) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const norm = (s: string) => String(s ?? '').trim().toLowerCase();

/** Locate a column index by candidate header names, or -1. */
function col(headers: string[], ...names: string[]): number {
  for (const n of names) {
    const i = headers.findIndex((h) => norm(h) === n);
    if (i !== -1) return i;
  }
  return -1;
}

/**
 * Parse timetable CSV against existing subjects. Rows that fail validation
 * get an `error`; rows whose subject is unknown get neither error nor
 * matchedSubjectId (the caller decides: create or skip).
 */
export function parseTimetableCSV(
  text: string,
  subjects: SubjectForMatch[],
): CsvRow[] {
  const rows = parseCsvLines(text);
  if (rows.length === 0) return [];

  // Header detection: first row containing at least 2 known header names.
  const HEADER_NAMES = {
    day: ['day', 'weekday', 'date'],
    start: ['start', 'from', 'start_time', 'start time'],
    end: ['end', 'to', 'end_time', 'end time'],
    subject: ['subject', 'course', 'name', 'subject name'],
    code: ['code', 'course code', 'subject code', 'id'],
    room: ['room', 'venue', 'location', 'hall'],
  };
  const first = rows[0].map(norm);
  let idx = {
    day: col(first, ...HEADER_NAMES.day),
    start: col(first, ...HEADER_NAMES.start),
    end: col(first, ...HEADER_NAMES.end),
    subject: col(first, ...HEADER_NAMES.subject),
    code: col(first, ...HEADER_NAMES.code),
    room: col(first, ...HEADER_NAMES.room),
  };
  const hasHeader = Object.values(idx).filter((i) => i !== -1).length >= 2;
  if (!hasHeader) {
    // positional: day,start,end,subject[,code,room]
    idx = { day: 0, start: 1, end: 2, subject: 3, code: 4, room: 5 };
  }

  const body = hasHeader ? rows.slice(1) : rows;
  const out: CsvRow[] = [];
  body.forEach((cells, i) => {
    const lineNo = hasHeader ? i + 2 : i + 1;
    const get = (n: number) => (n >= 0 && n < cells.length ? cells[n].trim() : '');
    const r: CsvRow = { lineNo };

    const day = parseDay(get(idx.day));
    if (!get(idx.day)) r.error = 'missing day';
    else if (day === null) r.error = `unknown day "${get(idx.day)}"`;
    else r.dayOfWeek = day;

    const startMin = parseTime(get(idx.start));
    if (!get(idx.start)) r.error ??= 'missing start time';
    else if (startMin === null) r.error ??= `bad start time "${get(idx.start)}"`;
    else r.startMin = startMin;

    const endMin = parseTime(get(idx.end));
    if (!get(idx.end)) r.error ??= 'missing end time';
    else if (endMin === null) r.error ??= `bad end time "${get(idx.end)}"`;
    else r.endMin = endMin;

    if (r.startMin !== undefined && r.endMin !== undefined && r.endMin <= r.startMin) {
      r.error ??= 'end time must be after start time';
    }

    const name = get(idx.subject);
    const code = get(idx.code);
    if (name) r.subjectName = name;
    if (code) r.subjectCode = code;
    const room = get(idx.room);
    if (room) r.room = room;
    if (!name && !code) r.error ??= 'missing subject';

    if (name || code) {
      const match = subjects.find((s) =>
        (name && norm(s.name) === norm(name)) || (code && norm(s.code ?? '') === norm(code) && !!code));
      if (match) r.matchedSubjectId = match.id;
    }
    out.push(r);
  });
  return out;
}

/** Rows that can be imported (no error). */
export const importableRows = (rows: CsvRow[]): CsvRow[] => rows.filter((r) => !r.error);

/**
 * Build a single CSV row from already-extracted fields and run it through
 * the SAME validation/matching the file path uses, so OCR-extracted rows and
 * typed rows behave identically. Newlines inside fields are collapsed so one
 * row can never spill into the next.
 */
export function buildRow(fields: {
  day: string; start: string; end: string;
  subject: string; code?: string; room?: string;
}, subjects: SubjectForMatch[]): CsvRow {
  const cells = [fields.day, fields.start, fields.end, fields.subject, fields.code ?? '', fields.room ?? ''];
  const text = cells
    .map((c) => String(c ?? '').replace(/[\r\n]+/g, ' ').trim())
    .join(',');
  const rows = parseTimetableCSV(text, subjects);
  return rows[0] ?? { lineNo: 1, error: 'internal: row lost' };
}
