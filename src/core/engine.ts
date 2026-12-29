/**
 * AttendWise attendance calculation engine.
 * PURE module: no React, no DOM, no I/O. Every percentage, status, recovery
 * figure and projection in the app is computed here (spec §7).
 */
import type {
  AttendanceRecord, Policy, ScheduledSession, StatusLevel, Subject, UnitMode,
} from './types';

const EPS = 1e-9;

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** Weight (in policy units) of one conducted session of `durationMinutes`. */
export function sessionWeight(durationMinutes: number, policy: Pick<Policy, 'unitMode' | 'periodLengthMinutes'>): number {
  switch (policy.unitMode) {
    case 'hours':
      return durationMinutes / 60;
    case 'periods':
      return durationMinutes / Math.max(1, policy.periodLengthMinutes);
    case 'sessions':
      return 1;
  }
}

/** Conducted weight of a session, if it is eligible to be conducted at all. */
export function conductedWeightOf(
  s: Pick<ScheduledSession, 'durationMinutes' | 'cancelled'>,
  policy: Policy,
): number {
  if (s.cancelled) return 0;
  return sessionWeight(s.durationMinutes, policy);
}

/** Attended weight of a saved record (fractional for partial attendance). */
export function attendedWeightOf(record: AttendanceRecord, policy: Policy): number {
  if (record.cancelled) return 0;
  if (record.status === 'unmarked') return 0;
  const cw = sessionWeight(record.durationMinutes, policy);
  const frac = record.durationMinutes > 0
    ? clamp01(record.attendedMinutes / record.durationMinutes)
    : 0;
  if (record.status === 'present') return cw;
  if (record.status === 'absent') return 0;
  return cw * frac; // partial
}

export interface UnitTotals {
  conductedUnits: number;
  attendedUnits: number;
  /** null when nothing was conducted yet (no denominator). */
  percent: number | null;
  sessionsMarked: number;
  sessionsPending: number;   // scheduled-but-unmarked (informational)
  absences: number;          // fully-absent marked sessions
}

/**
 * Core aggregation over saved attendance records.
 * - Cancelled records are excluded entirely (never conducted).
 * - Unmarked records are excluded from the denominator (pending, Test G).
 */
export function computeTotals(
  records: AttendanceRecord[],
  policy: Policy,
): UnitTotals {
  let conductedUnits = 0;
  let attendedUnits = 0;
  let sessionsMarked = 0;
  let absences = 0;
  for (const r of records) {
    if (r.cancelled || r.status === 'unmarked') continue;
    if (r.balance) {
      const {attended,conducted} = r.balance;
      const weight = sessionWeight(r.durationMinutes / conducted,policy);
      attendedUnits += attended * weight;
      conductedUnits += conducted * weight;
      sessionsMarked += conducted;
      absences += conducted - attended;
      continue;
    }
    const cw = sessionWeight(r.durationMinutes, policy);
    conductedUnits += cw;
    attendedUnits += attendedWeightOf(r, policy);
    sessionsMarked += 1;
    if (r.status === 'absent') absences += 1;
  }
  const percent = conductedUnits > EPS ? (attendedUnits / conductedUnits) * 100 : null;
  return { conductedUnits, attendedUnits, percent, sessionsMarked, sessionsPending: 0, absences };
}

export interface SubjectTotals extends UnitTotals {
  subjectId: string;
  subjectName: string;
  /** The policy this subject was calculated with (profile policy merged
   *  with any per-subject override). v0.3: per-subject policies. */
  effectivePolicy?: Policy;
}

/**
 * Merge a subject's optional policy override (v0.3) on top of the profile
 * policy. Only DEFINED override keys win, so a partial override can never
 * blank out profile values. Pure.
 */
export function policyForSubject(
  subject: Pick<Subject, 'policyOverride'> | undefined,
  policy: Policy,
): Policy {
  const o = subject?.policyOverride;
  if (!o) return policy;
  const merged: Policy = { ...policy };
  if (o.unitMode !== undefined) merged.unitMode = o.unitMode;
  if (o.periodLengthMinutes !== undefined) merged.periodLengthMinutes = o.periodLengthMinutes;
  if (o.minPercent !== undefined) merged.minPercent = o.minPercent;
  if (o.warningPercent !== undefined) merged.warningPercent = o.warningPercent;
  if (o.defaulterPercent !== undefined) merged.defaulterPercent = o.defaulterPercent;
  if (o.allowPartial !== undefined) merged.allowPartial = o.allowPartial;
  return merged;
}

/**
 * Subject-wise attendance (Test H). Archived subjects included if they have
 * records. Pass `subjects` to apply per-subject policy overrides (v0.3):
 * each subject is then computed with the profile policy merged with its own
 * override (e.g. labs counting in sessions, lectures in hours).
 */
export function subjectBreakdown(
  records: AttendanceRecord[],
  policy: Policy,
  subjects?: Subject[],
): SubjectTotals[] {
  const bySubject = new Map<string, { name: string; recs: AttendanceRecord[] }>();
  for (const r of records) {
    if (!bySubject.has(r.subjectId)) {
      bySubject.set(r.subjectId, { name: r.subjectNameSnapshot, recs: [] });
    }
    bySubject.get(r.subjectId)!.recs.push(r);
  }
  const byId = subjects ? new Map(subjects.map((s) => [s.id, s])) : undefined;
  const out: SubjectTotals[] = [];
  for (const [subjectId, { name, recs }] of bySubject) {
    const effectivePolicy = policyForSubject(byId?.get(subjectId), policy);
    const t = computeTotals(recs, effectivePolicy);
    out.push({ subjectId, subjectName: name, effectivePolicy, ...t });
  }
  return out.sort((a, b) => a.subjectName.localeCompare(b.subjectName));
}

/**
 * Overall attendance (Test I). Default: total attended / total conducted.
 * 'avg_subjects' averages subject percentages and is only used when explicitly
 * selected (spec §7.3).
 */
export function overallAttendance(records: AttendanceRecord[], policy: Policy, subjects?: Subject[]): UnitTotals {
  const total = computeTotals(records, policy);
  if (policy.overallMethod === 'avg_subjects') {
    const subs = subjectBreakdown(records, policy, subjects).filter((s) => s.percent !== null);
    const percent = subs.length
      ? subs.reduce((acc, s) => acc + (s.percent as number), 0) / subs.length
      : null;
    return { ...total, percent };
  }
  return total;
}

/** Configurable status categories (Test: thresholds editable). */
export function statusFor(percent: number | null, policy: Policy): StatusLevel {
  if (percent === null) return 'no_data';
  if (percent + EPS >= policy.minPercent) return 'safe';
  if (percent + EPS >= policy.defaulterPercent) return 'warning';
  return 'defaulter';
}

/** How far (in percentage points) below the requirement we are, if below. */
export function shortfallPoints(percent: number | null, policy: Policy): number {
  if (percent === null) return 0;
  return Math.max(0, policy.minPercent - percent);
}

/**
 * Smallest number of additional attended units x with
 * (attended + x) / (conducted + x) >= target%.
 * Returns 0 if already at target, Infinity if mathematically impossible
 * (target = 100 and attended < conducted... still finite only when attended==0? no:
 *  with target 100 you can never exceed a miss unless x is infinite — we return
 *  Infinity so the UI can say "not achievable").
 */
export function recoveryUnits(
  attendedUnits: number,
  conductedUnits: number,
  targetPercent: number,
): number {
  const t = targetPercent / 100;
  if (conductedUnits <= EPS) return 0; // nothing conducted; attending anything is fine
  if (attendedUnits / conductedUnits + EPS >= t) return 0;
  if (t >= 1 - EPS) return Infinity;   // 100% unreachable once a miss exists
  const x = (t * conductedUnits - attendedUnits) / (1 - t);
  return Math.ceil(x - EPS);
}

export interface RecoveryPlan {
  unitsNeeded: number;               // abstract units required (may be 0/Infinity)
  sessionsNeeded: { durationMinutes: number; cancelled?: boolean }[]; // upcoming sessions to attend
  sessionsAvailable: number;
  achievable: boolean;               // can the remaining timetable get us there?
  projectedPercent: number | null;   // percent if we attend all `sessionsNeeded`
  /** Percent if the very next upcoming session is missed instead. */
  percentIfMissNext: number | null;
}

/**
 * Session-aware recovery calculator (spec §7.5, Test J).
 * Accounts for the duration of each future session rather than assuming
 * equal-length classes.
 */
export function recoveryPlan(
  totals: UnitTotals,
  futureSessions: { durationMinutes: number; cancelled?: boolean }[],
  policy: Policy,
  targetPercent?: number,
): RecoveryPlan {
  const target = targetPercent ?? policy.minPercent;
  const unitsNeeded = recoveryUnits(totals.attendedUnits, totals.conductedUnits, target);
  const live = futureSessions.filter((s) => !s.cancelled);
  const sessionsNeeded: { durationMinutes: number; cancelled?: boolean }[] = [];
  let acc = totals.conductedUnits;
  let attendedAcc = totals.attendedUnits;
  for (const s of live) {
    const w = sessionWeight(s.durationMinutes, policy);
    if (acc > EPS && attendedAcc / acc + EPS >= target / 100) break;
    sessionsNeeded.push(s);
    acc += w;
    attendedAcc += w;
  }
  // Feasibility: attending ALL remaining scheduled sessions must reach target.
  const finalPercent = acc > EPS ? (attendedAcc / acc) * 100 : null;
  const achievable = unitsNeeded === 0
    ? true
    : finalPercent !== null && finalPercent + EPS >= target;
  let percentIfMissNext: number | null = totals.percent;
  if (live.length > 0) {
    const w0 = sessionWeight(live[0].durationMinutes, policy);
    const a2 = totals.conductedUnits + w0;
    percentIfMissNext = a2 > EPS ? (totals.attendedUnits / a2) * 100 : totals.percent;
  }
  return {
    unitsNeeded,
    sessionsNeeded,
    sessionsAvailable: live.length,
    achievable,
    projectedPercent: achievable && finalPercent !== null ? finalPercent : null,
    percentIfMissNext,
  };
}

export interface ProjectionResult {
  conductedUnits: number;
  attendedUnits: number;
  percent: number | null;
}

/**
 * Informational projection (spec §7.6). Never writes attendance records.
 * mode 'attend_all': attend every upcoming session.
 * mode 'miss_first_n': miss the first n upcoming sessions, attend the rest.
 */
export function projectAttendance(
  totals: UnitTotals,
  futureSessions: { durationMinutes: number; cancelled?: boolean }[],
  policy: Policy,
  mode: 'attend_all' | 'miss_first_n',
  missCount = 1,
): ProjectionResult {
  let conducted = totals.conductedUnits;
  let attended = totals.attendedUnits;
  futureSessions.filter((s) => !s.cancelled).forEach((s, i) => {
    const w = sessionWeight(s.durationMinutes, policy);
    conducted += w;
    const miss = mode === 'miss_first_n' && i < missCount;
    if (!miss) attended += w;
  });
  return {
    conductedUnits: conducted,
    attendedUnits: attended,
    percent: conducted > EPS ? (attended / conducted) * 100 : null,
  };
}

/** A per-session decision for the What-if simulator (v0.5). */
export type SessionDecision = 'present' | 'absent' | 'partial';

/**
 * Deterministic what-if replay (spec §6). Starts from the recorded totals and
 * folds in a decision per upcoming session. Cancelled sessions never count.
 * Partial credit is half the session weight — the same convention the marking
 * UI uses — so simulations match what a real 'partial' mark would store.
 * Pure: never writes records.
 */
export function simulateSubject(
  records: AttendanceRecord[],
  policy: Policy,
  upcoming: { durationMinutes: number; cancelled?: boolean }[],
  decisions: Array<SessionDecision | undefined>,
): UnitTotals {
  const base = computeTotals(records, policy);
  let conducted = base.conductedUnits;
  let attended = base.attendedUnits;
  upcoming.forEach((s, i) => {
    if (s.cancelled) return;
    const w = sessionWeight(s.durationMinutes, policy);
    conducted += w;
    const d = decisions[i] ?? 'present';
    if (d === 'present') attended += w;
    else if (d === 'partial') attended += w / 2;
  });
  return {
    ...base,
    conductedUnits: conducted,
    attendedUnits: attended,
    percent: conducted > EPS ? (attended / conducted) * 100 : null,
  };
}

/**
 * Safe absence allowance: how many MORE sessions can be missed while staying
 * at/above minPercent? floor(attended/target − conducted); 0 when already
 * below the line; Infinity when nothing is conducted yet.
 */
export function safeAbsences(
  attendedUnits: number,
  conductedUnits: number,
  minPercent: number,
): number {
  const t = minPercent / 100;
  if (conductedUnits <= EPS || t <= EPS) return Infinity;
  if (attendedUnits / conductedUnits + EPS < t) return 0;
  if (t >= 1 - EPS) return 0;
  const x = attendedUnits / t - conductedUnits;
  return Math.max(0, Math.floor(x + EPS));
}

/**
 * Percent after each upcoming session, assuming every decision from that
 * point on is 'attend'. Feeds the simulator's forecast chart. Nulls appear
 * only when nothing has been conducted yet.
 */
export function forecastCurve(
  base: UnitTotals,
  upcoming: { durationMinutes: number; cancelled?: boolean }[],
  decisions: Array<SessionDecision | undefined>,
  policy: Policy,
): Array<number | null> {
  let conducted = base.conductedUnits;
  let attended = base.attendedUnits;
  const out: Array<number | null> = [];
  for (let i = 0; i < upcoming.length; i++) {
    const s = upcoming[i];
    if (s.cancelled) continue;
    const w = sessionWeight(s.durationMinutes, policy);
    conducted += w;
    const d = decisions[i] ?? 'present';
    attended += d === 'present' ? w : d === 'partial' ? w / 2 : 0;
    out.push(conducted > EPS ? (attended / conducted) * 100 : null);
  }
  return out;
}

/** Unit label used in UI copy. */
export function unitLabel(policy: Pick<Policy, 'unitMode'>): string {
  switch (policy.unitMode) {
    case 'hours': return 'hours';
    case 'periods': return 'periods';
    case 'sessions': return 'sessions/classes';
  }
}

export type { UnitMode };
