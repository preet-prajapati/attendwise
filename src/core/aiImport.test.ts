/**
 * Unit tests for the opt-in AI import (v0.3). Only the PURE half is tested:
 * parseAiSlots (model-reply -> slot array) and aiSlotsToRows (slots -> the
 * same validated CsvRow[] pipeline the CSV/OCR dialogs use).
 */
import { describe, expect, it } from 'vitest';
import { aiSlotsToRows, parseAiSlots } from './aiImport';
import type { SubjectForMatch } from './csvImport';

describe('parseAiSlots', () => {
  it('parses a plain JSON object with a slots array', () => {
    const slots = parseAiSlots('{"slots":[{"day":"Monday","start":"09:00","end":"10:00","subject":"AP"}]}');
    expect(slots).toHaveLength(1);
  });

  it('parses a bare JSON array', () => {
    const slots = parseAiSlots('[{"day":"Tue","start":"9","end":"10","subject":"X"}]');
    expect(slots).toHaveLength(1);
  });

  it('tolerates markdown fences and surrounding prose', () => {
    const raw = 'Here you go:\n```json\n{"slots":[{"day":"Mon","start":"09:00","end":"09:45","subject":"Y"}]}\n```\nHope that helps!';
    expect(parseAiSlots(raw)).toHaveLength(1);
  });

  it('throws a friendly error on empty replies', () => {
    expect(() => parseAiSlots('   ')).toThrow(/empty answer/);
  });

  it('throws when the reply has no JSON at all', () => {
    expect(() => parseAiSlots('Sorry, I cannot read this image.')).toThrow(/no JSON/);
  });

  it('throws on malformed JSON', () => {
    expect(() => parseAiSlots('{"slots": [oops')).toThrow(/not valid JSON/);
  });

  it('throws when there is no slots array', () => {
    expect(() => parseAiSlots('{"result": 42}')).toThrow(/no "slots" array/);
  });
});

describe('aiSlotsToRows', () => {
  const subjects: SubjectForMatch[] = [
    { id: 's1', name: 'Data Structures', code: 'CS201' },
  ];

  it('validates well-formed slots through the shared pipeline', () => {
    const { rows, rejected } = aiSlotsToRows([
      { day: 'Monday', start: '09:00', end: '10:00', subject: 'Data Structures', code: 'CS201', room: 'L-06' },
    ], subjects);
    expect(rejected).toEqual([]);
    expect(rows).toHaveLength(1);
    expect(rows[0].dayOfWeek).toBe(1);
    expect(rows[0].startMin).toBe(540);
    expect(rows[0].endMin).toBe(600);
    expect(rows[0].matchedSubjectId).toBe('s1'); // matched by name AND code
    expect(rows[0].room).toBe('L-06');
  });

  it('accepts 12h times and "name"/"venue" aliases', () => {
    const { rows, rejected } = aiSlotsToRows([
      { day: 'Wed', start: '2:00 PM', end: '3:00 PM', name: 'Maths', venue: 'Hall A' },
    ], subjects);
    expect(rejected).toEqual([]);
    expect(rows[0].startMin).toBe(840);
    expect(rows[0].subjectName).toBe('Maths');
    expect(rows[0].room).toBe('Hall A');
  });

  it('rejects slots with a bad day, time or missing subject (no silent drops)', () => {
    const { rows, rejected } = aiSlotsToRows([
      { day: 'Someday', start: '09:00', end: '10:00', subject: 'X' },
      { day: 'Monday', start: '09:00', end: '08:00', subject: 'X' },
      { day: 'Monday', start: '09:00', end: '10:00', subject: '' },
      'not an object',
    ], subjects);
    expect(rows).toHaveLength(0);
    expect(rejected).toHaveLength(4);
    expect(rejected[0]).toMatch(/Slot 1: unknown day/);
    expect(rejected[1]).toMatch(/Slot 2: end time must be after/);
    expect(rejected[2]).toMatch(/Slot 3: missing subject/);
    expect(rejected[3]).toMatch(/Slot 4: not an object/);
  });

  it('matches existing subjects by code alone', () => {
    const { rows } = aiSlotsToRows([
      { day: 'Friday', start: '11:15', end: '12:15', subject: 'Completely Different Name', code: 'CS201' },
    ], subjects);
    expect(rows[0].matchedSubjectId).toBe('s1');
  });

  it('leaves unknown subjects unresolved for the dialog to create or skip', () => {
    const { rows } = aiSlotsToRows([
      { day: 'Monday', start: '09:00', end: '10:00', subject: 'Quantum Computing', code: 'QC101' },
    ], subjects);
    expect(rows[0].matchedSubjectId).toBeUndefined();
    expect(rows[0].subjectName).toBe('Quantum Computing');
  });
});
