/**
 * OCR timetable import (v0.3, ROADMAP). Turns raw text coming back from
 * tesseract.js into the SAME validated rows the CSV importer produces.
 *
 * Two layouts are supported:
 *  1. LINE - one slot per line, fields in flexible order:
 *       "Mon 9:00-10:00 Data Structures CS201 Room 101"
 *       "Tuesday 09:00 AM - 12:00 PM DBMS Lab"
 *       "Wednesday, 14:00-15:00, Maths, MAT101"
 *  2. GRID - a day-heading table: "MONDAY" on its own line, slot lines under
 *     it, and the day label often repeated on every row.
 *
 * Pure and unit-tested; the tesseract.js plumbing lives in
 * components/OcrImport.tsx so nothing DOM-related leaks into the parser.
 */
import {
  importableRows, parseDay, parseTime, parseTimetableCSV,
  type CsvRow, type SubjectForMatch,
} from './csvImport';

export { importableRows };

/** OCR text -> validated rows, in line order (reuses csvImport validation). */
export function parseOcrText(raw: string, subjects: SubjectForMatch[]): CsvRow[] {
  const src = String(raw ?? '').replace(/\r/g, '');
  const lines = src.split('\n');
  const out: CsvRow[] = [];
  let currentDay: number | null = null; // GRID: day of the section we are in
  let lineNo = 0;

  for (const ln of lines) {
    lineNo++;
    const trimmed = ln.trim();
    if (trimmed === '') continue;

    // 1) Day-heading line ("MONDAY", "Mon:", "TUESDAY -") switches section.
    const heading = standaloneDay(trimmed);
    if (heading !== null) { currentDay = heading; continue; }

    // 2) Slot line.
    const parsed = parseSlotLine(trimmed, subjects, currentDay);
    if (!parsed) continue; // title, junk, page furniture -> ignore
    out.push({ ...parsed, lineNo });
  }
  return out;
}

/**
 * A whole-line day heading: a single short word that parseDay understands.
 * Bare digits are refused ("7" is ambiguous with period numbers / times).
 * Trailing punctuation that OCR loves to invent ("MON:", "Mon -") is tolerated.
 */
export function standaloneDay(line: string): number | null {
  const t = line.trim().replace(/[\s:._\-]+$/, '').replace(/^[\-:.\s]+/, '').trim();
  if (t === '' || t.length > 14) return null;
  if (/\s/.test(t)) return null;                      // must be one token
  if (/^\d+$/.test(t)) return null;                   // bare number: ambiguous
  return parseDay(t);
}

/**
 * Parse one candidate slot line into a validated row (lineNo assigned by the
 * caller), or null when the line is not recognisable as a timetable slot.
 */
export function parseSlotLine(
  line: string,
  subjects: SubjectForMatch[],
  fallbackDay: number | null = null,
): Omit<CsvRow, 'lineNo'> | null {
  // CSV-ish line (>= 2 commas): let the well-tested CSV parser do the work.
  const commaCount = (line.match(/,/g) ?? []).length;
  if (commaCount >= 2) {
    const r = parseTimetableCSV(line, subjects)[0];
    if (r) { const { lineNo: _ln, ...rest } = r; return rest; }
  }

  // Pre-join ranges that OCR spreads over tokens: "9:00 AM - 10:00 PM"
  // or "9:00 - 10:00" becomes one "start-end" token before splitting.
  const glued = line.replace(
    /(\d{1,2}:\d{2}(?:\s*[ap]\.?m\.?)?)\s*[-\u2013\u2014]\s*(\d{1,2}:\d{2}(?:\s*[ap]\.?m\.?)?)/gi,
    (m) => m.replace(/\s+/g, '').toLowerCase(),
  );
  const toks: string[] = glued.split(/\s+/).filter(Boolean);
  if (toks.length < 2) return null;

  let day: number | null = null;
  const times: number[] = [];              // start & end, in order found
  const rest: string[] = [];               // candidate subject/code/room tokens

  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];

    const range = matchTimeRange(t);
    if (range) { times.push(range[0], range[1]); continue; }

    // Bare time: only when it clearly looks like a clock time (contains ':',
    // or carries am/pm) - never a stray "3" or "5" from a room number.
    if (times.length < 2 && /[:]/.test(t)) {
      const single = matchTime(t);
      if (single !== null) { times.push(single); continue; }
    }
    if (times.length < 2 && /^(\d{1,2})(am|pm)$/i.test(t)) {
      const single = matchTime(t);
      if (single !== null) { times.push(single); continue; }
    }

    if (day === null) {
      const d = standaloneDay(t);
      if (d !== null) { day = d; continue; }
    }
    rest.push(t);
  }

  if (times.length < 2) return null;
  const [startMin, endMin] = times;

  // Remaining tokens: name + optional code (letters+digits) + optional room.
  // Room words are pulled out even when not bracketed ("Room 101", "Hall A").
  const { subjectName, subjectCode, room } = splitNameAndCode(rest, subjects);
  const effDay = day ?? fallbackDay;
  if (effDay === null) return null;        // no day on the line and no section
  if (!subjectName && !subjectCode) return null; // no subject => junk

  const row: Omit<CsvRow, 'lineNo'> = {
    dayOfWeek: effDay as CsvRow['dayOfWeek'],
    startMin, endMin, subjectName, subjectCode, room,
  };

  if (endMin <= startMin) {
    // OCR may have mangled the range; flag rather than silently swap.
    row.error = 'end time must be after start time';
    return row;
  }

  const match = matchSubject(subjectName, subjectCode, subjects);
  if (match) row.matchedSubjectId = match.id;
  return row;
}

/** Split leftover tokens into subject name / code / room. */
export function splitNameAndCode(
  toks: string[],
  subjects: SubjectForMatch[],
): { subjectName?: string; subjectCode?: string; room?: string } {
  const cleaned: string[] = [];
  const rooms: string[] = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const bracketed = t.match(/^(?:\((.*)\)|\[(.*)\])$/);
    if (bracketed) { rooms.push((bracketed[1] ?? bracketed[2]).trim()); continue; }
    // OCR splits brackets across tokens: "(Room" "202)" or "[Lab" "2]".
    if (/^[([]/.test(t)) {
      const buf = [t.replace(/^[([]/, '')];
      while (i + 1 < toks.length) {
        const nxt = toks[++i];
        buf.push(nxt);
        if (/[)\]]$/.test(nxt)) break;
      }
      rooms.push(buf.join(' ').replace(/[)\]]$/, '').trim());
      continue;
    }
    // Unbracketed room words: "Room 101" / "Hall A" / "Lab 2".
    if (/^(room|hall|lab)$/i.test(t) && i + 1 < toks.length) {
      rooms.push(`${t} ${toks[i + 1]}`);
      i++;
      continue;
    }
    cleaned.push(t);
  }
  const room = rooms.length > 0 ? rooms.join(' ') : undefined;
  let code: string | undefined;
  if (cleaned.length > 1) {
    const last = cleaned[cleaned.length - 1];
    const bare = last.replace(/[^A-Za-z0-9-]/g, '');
    // code = short token with letters AND digits that is NOT a subject name
    const looksLikeCode = /[A-Za-z]/.test(bare) && /\d/.test(bare) && bare.length <= 10
      && !subjects.some((s) => s.name.toLowerCase() === bare.toLowerCase());
    if (looksLikeCode) { code = last; cleaned.pop(); }
  }
  const name = cleaned.join(' ').replace(/\s+/g, ' ').trim();
  return { subjectName: name || undefined, subjectCode: code, room };
}

const ROOM_WORDS = /^(room|hall|lab|block|lt|rm)\b/i;

/** Same matching rule as csvImport: name or code, case-insensitive. */
export function matchSubject(
  name: string | undefined, code: string | undefined,
  subjects: SubjectForMatch[],
): SubjectForMatch | undefined {
  const norm = (s: string) => String(s ?? '').trim().toLowerCase();
  return subjects.find((s) =>
    (!!name && norm(s.name) === norm(name)) ||
    (!!code && !!s.code && norm(s.code) === norm(code)));
}

/** "9:00-10:00", "9am-10am", "09:00 \u2013 10:00" -> [startMin, endMin] or null. */
export function matchTimeRange(s: string): [number, number] | null {
  // Split on a dash that is NOT part of a time (AM-PM stays glued).
  const parts = s.split(/\s*[-\u2013\u2014]\s*/);
  if (parts.length !== 2) return null;
  // Guard: parseTime accepts bare numbers ("1" -> 1:00), but "9-10" in a
  // timetable line is more likely a room pair or junk. A real clock range
  // carries a colon or am/pm on BOTH sides.
  for (const p of parts) {
    if (!/[:]|(am|pm)$/i.test(p)) return null;
  }
  const a = parseTime(parts[0]);
  const b = parseTime(parts[1]);
  if (a === null || b === null) return null;
  return [a, b];
}

/** Single time token -> minutes, or null (reuses the tested csvImport parser). */
export const matchTime = (s: string): number | null => parseTime(s);
