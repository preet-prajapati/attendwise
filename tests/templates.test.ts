import {expect,it} from 'vitest';
import {parseTimetableCSV} from '../src/core/csvImport';
import {reviewConflicts,splitCell,selectBatch,templates,batchSubject} from '../src/core/templates';
import {period} from '../src/core/grid';

it('separates parallel labs, preserving shared lectures and duration',()=>{
  const rows=parseTimetableCSV(templates[0].csv,[]);
  expect(selectBatch(rows,'').ready).toBe(false);
  const selected=selectBatch(rows,'A2');
  expect(selected.filtered).toHaveLength(10);
  expect(selected.filtered[2].subjectName).toBe('Algorithms Lab');
  expect(selected.filtered[2].endMin!-selected.filtered[2].startMin!).toBe(120);
  expect(splitCell(['A1: IoT Lab / A2: DB Lab','Room 4'])).toEqual([['A1: IoT Lab'],['A2: DB Lab','Room 4']]);
  expect(batchSubject('Lab (B2)').batch).toBe('B2');
  expect(batchSubject('Division A: English').name).toBe('English');
  expect(batchSubject('PE-T').batch).toBe('');
  for(const t of templates)expect(parseTimetableCSV(t.csv,[]).some(r=>r.error)).toBe(false);
});
it('normalizes whole hour headers and OCR zeroes',()=>{
  expect(period('9 AM - 11 AM')).toEqual([540,660]);
  expect(period('O9:0O - 10:00')).toEqual([540,600]);
});

it('reports overlaps and matches previously imported lab subjects',()=>{
  const rows=parseTimetableCSV('Mon,09:00,10:30,A1: Lab\nMon,10:00,11:00,Math\nMon,10:00,11:00,Math',[]);
  const selected=selectBatch(rows,'A1',[{name:'Lab',id:'existing'}]);
  expect(selected.filtered[0].matchedSubjectId).toBe('existing');
  expect(reviewConflicts(selected.filtered).map(w=>w.split(' ')[0])).toEqual(['Overlap','Duplicate']);
});
