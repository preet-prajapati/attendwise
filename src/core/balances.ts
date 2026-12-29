import type { AttendanceRecord, Subject, Balance } from './types';
import { fromISO, toISO, todayISO } from './calendar';

export function validBalance(b: Balance) {
  return Number.isInteger(b.attended) && Number.isInteger(b.conducted) && b.attended >= 0 &&
    b.attended <= b.conducted && b.conducted > 0 && b.conducted <= 10000 &&
    /^\d{4}-\d{2}-\d{2}$/.test(b.through) && toISO(fromISO(b.through)) === b.through &&
    b.through <= todayISO();
}

/** One aggregate per subject, never persisted as individual lectures. Keep original marks for rollback. */
export function withBalances(records: AttendanceRecord[], subjects: Subject[]): AttendanceRecord[] {
  const balances = new Map(subjects.filter(s => s.balance && validBalance(s.balance)).map(s => [s.id,s]));
  const result = records.filter(r => r.date > (balances.get(r.subjectId)?.balance?.through ?? ''));
  for (const s of balances.values()) {
    const b = s.balance!;
    result.push({
      id:'balance:'+s.id, profileId:s.profileId, subjectId:s.id, subjectNameSnapshot:s.name,
      date:b.through, startMin:-1, endMin:-1, durationMinutes:s.defaultDurationMinutes*b.conducted,
      attendedMinutes:s.defaultDurationMinutes*b.attended, balance:b, status:'partial', cancelled:false,
      audit:[], editedCount:0, updatedAt:b.through,
    });
  }
  return result;
}

/** Accept one course per line. Never infer counts from percentages. */
export function parseStatement(raw: string) {
  const rows: {name:string;attended:number;conducted:number}[] = [];
  const rejected: string[] = [];
  for (const line of raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean)) {
    const m = line.match(/^(.+?)[\s,;|]+(\d+)\s*[,;|/\s]\s*(\d+)(?:\s+[\d.]+\s*%)?$/);
    if (!m || Number(m[2]) > Number(m[3]) || !Number(m[3]) || Number(m[3])>10000) rejected.push(line);
    else rows.push({name:m[1].trim(),attended:Number(m[2]),conducted:Number(m[3])});
  }
  return { rows,rejected };
}
