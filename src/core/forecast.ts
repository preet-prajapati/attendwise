/**
 * What-if simulator (v0.5): deterministic forward projections over upcoming
 * sessions, built on the same engine primitives the dashboards use. Pure math
 * — no React, no I/O, nothing here is ever "recorded". Simulations are
 * hypothetical; the saved history stays untouched.
 */
import {
  clamp01, computeTotals, policyForSubject, sessionWeight, statusFor,
} from './engine';
import type {
  AttendanceRecord, Policy, ScheduledSession, StatusLevel, Subject,
} from './types';

const EPS = 1e-9;

export type SessionDecision = 'attend' | 'miss' | 'partial';

export interface ScenarioInput {
  /** All saved records for ONE subject (history). */
  records: AttendanceRecord[];
  /** Upcoming sessions for that subject, chronological. */
  upcoming: ScheduledSession[];
  policy: Policy;
  /** Subject carries per-subject policy overrides (e.g. labs weighted differently). */
  subject?: Subject;
  /** One decision per upcoming session, index-aligned. Missing entries = 'attend'. */
  decisions: SessionDecision[];
  /** Attended fraction used for 'partial' decisions (default 0.5). */
  partialFraction?: number;
}

export interface ScenarioResult {
  currentPercent: number | null;
  projectedPercent: number | null;
  deltaPoints: number | null;
  threshold: number;
  statusBefore: StatusLevel;
  statusAfter: StatusLevel;
  conductedNow: number;
  attendedNow: number;
  conductedAfter: number;
  attendedAfter: number;
  sessionsSimulated: number;
}

function effPolicy(input: ScenarioInput): Policy {
  return policyForSubject(input.subject, input.policy);
}

/** Project one subject through a per-session decision list. */
export function simulateSubject(input: ScenarioInput): ScenarioResult {
  const eff = effPolicy(input);
  const totals = computeTotals(input.records, eff);
  let conducted = totals.conductedUnits;
  let attended = totals.attendedUnits;
  let simulated = 0;
  for (let i = 0; i < input.upcoming.length; i++) {
    const s = input.upcoming[i];
    if (s.cancelled) continue; // cancelled sessions never count as conducted
    const w = sessionWeight(s.durationMinutes, eff);
    conducted += w;
    const decision = input.decisions[i] ?? 'attend';
    if (decision === 'attend') attended += w;
    else if (decision === 'partial') attended += w * clamp01(input.partialFraction ?? 0.5);
    simulated++;
  }
  const projected = conducted > EPS ? (attended / conducted) * 100 : totals.percent;
  return {
    currentPercent: totals.percent,
    projectedPercent: projected,
    deltaPoints:
      totals.percent !== null && projected !== null ? projected - totals.percent : null,
    threshold: eff.minPercent,
    statusBefore: statusFor(totals.percent, eff),
    statusAfter: statusFor(projected, eff),
    conductedNow: totals.conductedUnits,
    attendedNow: totals.attendedUnits,
    conductedAfter: conducted,
    attendedAfter: attended,
    sessionsSimulated: simulated,
  };
}

/**
 * Overall = attended units / conducted units across subjects (the profile's
 * default method). Callers group upcoming sessions per subject, run
 * simulateSubject on each, and combine the results here.
 */
export function combineScenarios(
  results: ScenarioResult[],
  policy: Policy,
): ScenarioResult | null {
  if (results.length === 0) return null;
  const sum = (f: (r: ScenarioResult) => number): number =>
    results.reduce((a, r) => a + f(r), 0);
  const conductedNow = sum((r) => r.conductedNow);
  const attendedNow = sum((r) => r.attendedNow);
  const conducted = sum((r) => r.conductedAfter);
  const attended = sum((r) => r.attendedAfter);
  const cur = conductedNow > EPS ? (attendedNow / conductedNow) * 100 : null;
  const proj = conducted > EPS ? (attended / conducted) * 100 : null;
  return {
    currentPercent: cur,
    projectedPercent: proj,
    deltaPoints: cur !== null && proj !== null ? proj - cur : null,
    threshold: policy.minPercent,
    statusBefore: statusFor(cur, policy),
    statusAfter: statusFor(proj, policy),
    conductedNow,
    attendedNow,
    conductedAfter: conducted,
    attendedAfter: attended,
    sessionsSimulated: sum((r) => r.sessionsSimulated),
  };
}

/**
 * Safe absence allowance: the maximum number of EARLIEST upcoming sessions you
 * could miss while still finishing at/above the threshold (attending all the
 * rest). Binary search over a monotone property — conservative worst-case
 * ordering, so it is always a genuinely safe answer.
 */
export function safeAbsences(input: ScenarioInput, thresholdPercent?: number): number {
  const eff = effPolicy(input);
  const target = thresholdPercent ?? eff.minPercent;
  const holds = (k: number): boolean => {
    const r = simulateSubject({
      ...input,
      decisions: input.upcoming.map((_, i) => (i < k ? 'miss' : 'attend')),
    });
    return r.projectedPercent === null || r.projectedPercent + EPS >= target;
  };
  let low = 0;
  let high = input.upcoming.length;
  let best = 0;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (holds(mid)) { best = mid; low = mid + 1; } else { high = mid - 1; }
  }
  return best;
}

/**
 * Minimum number of upcoming sessions to attend (conservatively: missing every
 * session after them) to finish at/above the threshold. Mirrors the engine's
 * recovery model but keeps the missed tail in the denominator, so it answers
 * "how many of my NEXT classes must I sit through".
 */
export function sessionsToReach(
  input: ScenarioInput,
  thresholdPercent?: number,
): { sessions: number; achievable: boolean } {
  const eff = effPolicy(input);
  const target = thresholdPercent ?? eff.minPercent;
  const baseline = simulateSubject({ ...input, decisions: [] });
  if (baseline.projectedPercent !== null && baseline.projectedPercent + EPS >= target) {
    return { sessions: 0, achievable: true };
  }
  for (let k = 1; k <= input.upcoming.length; k++) {
    const r = simulateSubject({
      ...input,
      decisions: input.upcoming.map((_, i) => (i < k ? 'attend' : 'miss')),
    });
    if (r.projectedPercent !== null && r.projectedPercent + EPS >= target) {
      return { sessions: k, achievable: true };
    }
  }
  return { sessions: input.upcoming.length, achievable: false };
}

/** Cumulative percent if every upcoming session is attended — for the chart. */
export function forecastSeries(
  input: ScenarioInput,
): Array<{ label: string; percent: number | null }> {
  const eff = effPolicy(input);
  const totals = computeTotals(input.records, eff);
  let conducted = totals.conductedUnits;
  let attended = totals.attendedUnits;
  const out: Array<{ label: string; percent: number | null }> = [];
  for (const s of input.upcoming) {
    if (s.cancelled) continue;
    const w = sessionWeight(s.durationMinutes, eff);
    conducted += w;
    attended += w;
    out.push({
      label: s.date.slice(5), // MM-DD, compact for charts
      percent: conducted > EPS ? (attended / conducted) * 100 : null,
    });
  }
  return out;
}
