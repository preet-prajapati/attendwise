/**
 * Deterministic fact packet: every number the assistant is allowed to mention
 * is computed HERE from the attendance engine — an AI provider only explains
 * them. If a number isn't in this packet, the assistant must not state it.
 */
import type { ProfileData } from '../../core/db';
import { toCalendarConfig } from '../../core/db';
import { addDaysISO, todayISO, upcomingSessions } from '../../core/calendar';
import {
  computeTotals, overallAttendance, policyForSubject, recoveryPlan,
  shortfallPoints, statusFor, subjectBreakdown, unitLabel,
} from '../../core/engine';
import { computeEligibility, resolveRule } from '../../core/eligibility';
import { computeStreaks } from '../../core/streaks';
import type { Policy, ScheduledSession, StatusLevel } from '../../core/types';

const round1 = (x: number): number => Math.round(x * 10) / 10;

export interface SessionFact {
  name: string;
  subjectId: string;
  date: string;
  start: string;
  end: string;
  durationMinutes: number;
}

export interface SubjectFact {
  id: string;
  name: string;
  percent: number | null;
  conductedUnits: number;
  attendedUnits: number;
  absences: number;
  status: StatusLevel;
  threshold: number;
  sessionsUpcoming: number;
}

export interface RecoveryFact {
  id: string;
  name: string;
  unitsNeeded: number;
  sessionsNeeded: number;
  achievable: boolean;
  percentIfAttendAll: number | null;
  percentIfMissNext: number | null;
}

export interface FactsPacket {
  today: string;
  profileName: string;
  policy: {
    minPercent: number; warningPercent: number; defaulterPercent: number; unitLabel: string;
  };
  overall: {
    percent: number | null; attendedUnits: number; conductedUnits: number;
    absences: number; sessionsPending: number; status: StatusLevel;
    threshold: number; shortfallPoints: number;
  };
  subjects: SubjectFact[];
  atRisk: Array<{ name: string; percent: number; threshold: number }>;
  todaySessions: SessionFact[];
  tomorrowSessions: SessionFact[];
  nextSessions: SessionFact[];
  recovery: RecoveryFact[];
  eligibility: {
    ruleName: string;
    allEligible: boolean;
    overallVerdict: string;
    perSubject: Array<{
      name: string; verdict: string; percent: number | null;
      unitsNeeded: number; unreachable: boolean;
    }>;
  };
  streak: { current: number; longest: number };
  trend: Array<{ date: string; percent: number | null; attended: number; conducted: number }>;
}

function sessionFact(s: ScheduledSession): SessionFact {
  return {
    name: s.subjectName,
    subjectId: s.subjectId,
    date: s.date,
    start: fmtMinOfDay(s.startMin),
    end: fmtMinOfDay(s.endMin),
    durationMinutes: s.durationMinutes,
  };
}

function fmtMinOfDay(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function trendOf(profile: ProfileData, policy: Policy): FactsPacket['trend'] {
  const byDate = new Map<string, { attended: number; conducted: number }>();
  for (const r of profile.records) {
    if (r.cancelled || r.balance) continue;
    const slot = byDate.get(r.date) ?? { attended: 0, conducted: 0 };
    // attendedMinutes already encodes present/partial weights (engine math).
    slot.conducted += r.durationMinutes;
    slot.attended += r.attendedMinutes;
    byDate.set(r.date, slot);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-14)
    .map(([date, s]) => ({
      date,
      percent: s.conducted > 0 ? round1((s.attended / s.conducted) * 100) : null,
      attended: round1(s.attended),
      conducted: round1(s.conducted),
    }));
}

/**
 * Build the complete fact packet from a profile. Pure + synchronous: the
 * assistant calls this, then hands a JSON view of it to the AI (or reads it
 * itself in rule-based mode).
 */
export function buildFactsPacket(profile: ProfileData): FactsPacket {
  const policy = profile.policy;
  const cal = toCalendarConfig(profile);
  const today = todayISO();
  const records = profile.records;

  const overall = overallAttendance(records, policy,profile.subjects);
  const subjTotals = subjectBreakdown(records, policy, profile.subjects);
  const rule = resolveRule('policy', policy);
  const elig = computeEligibility(subjTotals, overall, rule, policy);

  const upcoming = upcomingSessions(cal, records, today, 60);
  const live = upcoming.filter((s) => !s.cancelled && !s.record);
  const upcomingBySubject = new Map<string, ScheduledSession[]>();
  for (const s of live) {
    const arr = upcomingBySubject.get(s.subjectId) ?? [];
    arr.push(s);
    upcomingBySubject.set(s.subjectId, arr);
  }

  const subjects: SubjectFact[] = subjTotals.map((t) => {
    const eff = policyForSubject(
      profile.subjects.find((x) => x.id === t.subjectId), policy,
    );
    return {
      id: t.subjectId,
      name: t.subjectName,
      percent: t.percent === null ? null : round1(t.percent),
      conductedUnits: round1(t.conductedUnits),
      attendedUnits: round1(t.attendedUnits),
      absences: t.absences,
      status: statusFor(t.percent, eff),
      threshold: eff.minPercent,
      sessionsUpcoming: (upcomingBySubject.get(t.subjectId) ?? []).length,
    };
  });

  const atRisk = subjects
    .filter((s) => s.percent !== null && (s.status === 'defaulter' || s.status === 'warning'))
    .map((s) => ({ name: s.name, percent: s.percent as number, threshold: s.threshold }))
    .sort((a, b) => a.percent - b.percent)
    .slice(0, 5);

  const recovery: RecoveryFact[] = subjTotals
    .filter((t) => (upcomingBySubject.get(t.subjectId) ?? []).length > 0)
    .map((t) => {
      const eff = policyForSubject(
        profile.subjects.find((x) => x.id === t.subjectId), policy,
      );
      const plan = recoveryPlan(t, upcomingBySubject.get(t.subjectId) ?? [], eff);
      return {
        id: t.subjectId,
        name: t.subjectName,
        unitsNeeded: Number.isFinite(plan.unitsNeeded) ? round1(plan.unitsNeeded) : Infinity,
        sessionsNeeded: plan.sessionsNeeded.length,
        achievable: plan.achievable,
        percentIfAttendAll: plan.projectedPercent === null ? null : round1(plan.projectedPercent),
        percentIfMissNext: plan.percentIfMissNext === null ? null : round1(plan.percentIfMissNext),
      };
    })
    .sort((a, b) => (a.unitsNeeded ?? 0) - (b.unitsNeeded ?? 0));

  const nextSessions = [...live]
    .sort((a, b) => (a.date === b.date ? a.startMin - b.startMin : a.date.localeCompare(b.date)))
    .slice(0, 5)
    .map(sessionFact);

  return {
    today,
    profileName: profile.profile.name || 'student',
    policy: {
      minPercent: policy.minPercent,
      warningPercent: policy.warningPercent,
      defaulterPercent: policy.defaulterPercent,
      unitLabel: unitLabel(policy),
    },
    overall: {
      percent: overall.percent === null ? null : round1(overall.percent),
      attendedUnits: round1(overall.attendedUnits),
      conductedUnits: round1(overall.conductedUnits),
      absences: overall.absences,
      sessionsPending: overall.sessionsPending,
      status: statusFor(overall.percent, policy),
      threshold: policy.minPercent,
      shortfallPoints: round1(shortfallPoints(overall.percent, policy)),
    },
    subjects,
    atRisk,
    todaySessions: live.filter((s) => s.date === today).map(sessionFact),
    tomorrowSessions: live.filter((s) => s.date === addDaysISO(today, 1)).map(sessionFact),
    nextSessions,
    recovery,
    eligibility: {
      ruleName: elig.rule.name,
      allEligible: elig.allEligible,
      overallVerdict: elig.overallVerdict,
      perSubject: elig.perSubject.map((s) => ({
        name: s.subjectName,
        verdict: s.verdict,
        percent: s.percent === null ? null : round1(s.percent),
        unitsNeeded: Number.isFinite(s.unitsToEligible) ? round1(s.unitsToEligible) : Infinity,
        unreachable: s.unreachable,
      })),
    },
    streak: computeStreaks(records, today),
    trend: trendOf(profile, policy),
  };
}

/** Totals for one subject — the What-if simulator's input shape. */
export function subjectComputeTotals(
  records: Parameters<typeof computeTotals>[0],
  policy: Policy,
) {
  return computeTotals(records, policy);
}
