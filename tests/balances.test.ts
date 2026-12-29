import { it, expect } from 'vitest';
import { withBalances, parseStatement, validBalance } from '../src/core/balances';
import { computeTotals } from '../src/core/engine';
import type { Subject, Policy, AttendanceRecord } from '../src/core/types';

it('checks statement rows and calendar dates',()=>{
  const result = parseStatement('Math 7/10\nDBMS,12,18\nML 21 20\nCS 60%');
  expect(result.rows.map(r=>r.attended)).toEqual([7,12]);
  expect(result.rejected.length).toBe(2);
  expect(validBalance({...result.rows[0],through:'2025-02-31'})).toBe(false);
});
it('keeps original rows and counts only marks after an official snapshot',()=>{
  const subject = { id:'s',defaultDurationMinutes:60,balance:{attended:7,conducted:10,through:'2024-01-01'} } as Subject;
  const raw = ['2024-01-01','2024-01-02'].map(date=>({subjectId:'s',date,status:'present',durationMinutes:120,attendedMinutes:120} as AttendanceRecord));
  const rows = withBalances(raw,[subject]);
  expect(computeTotals(rows,{unitMode:'sessions'} as Policy).attendedUnits).toBe(8);
  expect(computeTotals(rows,{unitMode:'hours'} as Policy).attendedUnits).toBe(9);
  expect(withBalances(raw,[])).toEqual(raw);
  expect(raw).toHaveLength(2);
});
