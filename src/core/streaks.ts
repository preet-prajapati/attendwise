/**
 * Streaks & gentle nudges (v0.3, ROADMAP). Pure functions over existing
 * attendance records — nothing new is stored, nothing leaves the device.
 *
 * Definitions (deliberately gentle):
 *  - A day is "clean" if it has at least one conducted, non-cancelled session
 *    and zero absences (partial attendance counts as attended).
 *  - Days without any records (weekends, holidays, unmarked days) are
 *    NEUTRAL: they are invisible — they neither extend nor break a streak.
 *  - An absence day always breaks the streak (it is recorded, so it counts).
 *  - Today counts if it is already clean; an unmarked today simply isn't
 *    included yet and never breaks anything.
 */
import type { AttendanceRecord, Policy } from './types';
import type { SubjectTotals } from './engine';
import { statusFor } from './engine';

export interface DaySummary {
  date: string;
  conducted: number;   // non-cancelled sessions with a saved record
  absent: number;      // records with status 'absent'
}

/** Fold records into per-date summaries. Cancelled sessions are ignored. */
export function summarizeDays(records: AttendanceRecord[]): Map<string, DaySummary> {
  const days = new Map<string, DaySummary>();
  for (const r of records) {
    if (r.cancelled || r.balance) continue;
    let d = days.get(r.date);
    if (!d) { d = { date: r.date, conducted: 0, absent: 0 }; days.set(r.date, d); }
    d.conducted += 1;
    if (r.status === 'absent') d.absent += 1;
  }
  return days;
}

export const isCleanDay = (d: DaySummary): boolean => d.conducted > 0 && d.absent === 0;

export interface StreakInfo {
  current: number;            // consecutive clean days up to (excluding) today
  longest: number;            // best run ever recorded
  lastCleanDate: string | null;
}

/**
 * Current & longest clean-day streaks. `today` is accepted for API symmetry
 * and future refinements; current logic only needs the recorded days, since
 * unmarked days are neutral (invisible) either way.
 */
export function computeStreaks(records: AttendanceRecord[], _today: string): StreakInfo {
  const days = summarizeDays(records);
  const datesAsc = [...days.keys()].sort();

  // Longest: walk forward; clean days extend the run, absence days reset it.
  let longest = 0;
  let run = 0;
  let lastCleanDate: string | null = null;
  for (const d of datesAsc) {
    if (isCleanDay(days.get(d)!)) { run++; longest = Math.max(longest, run); lastCleanDate = d; }
    else run = 0;
  }

  // Current: walk backward from today; the first absence stops the count.
  let current = 0;
  for (let i = datesAsc.length - 1; i >= 0; i--) {
    if (isCleanDay(days.get(datesAsc[i])!)) current++;
    else break;
  }

  return { current, longest, lastCleanDate };
}

export interface Nudge {
  id: string;
  icon: string;
  text: string;
}

/**
 * Gentle, non-judgmental nudges (max 3, local-only, nothing stored).
 * Priority: encouragement > near-miss subjects > unmarked today.
 */
export function buildNudges(
  streak: StreakInfo,
  subjectTotals: SubjectTotals[],
  policy: Policy,
  today: string,
  hasUnmarkedToday: boolean,
): Nudge[] {
  const nudges: Nudge[] = [];

  if (streak.current >= 2) {
    nudges.push({
      id: 'streak',
      icon: '🔥',
      text: `${streak.current} clean days in a row — nicely done.`,
    });
  } else if (streak.longest >= 3) {
    nudges.push({
      id: 'best',
      icon: '🌱',
      text: `Your best run so far was ${streak.longest} clean days — a new one is closer than you think.`,
    });
  }

  // Near-miss subjects: warning zone (above defaulter, below requirement),
  // phrased as distance-to-goal, never as scolding.
  const nearMiss = subjectTotals
    .filter((s) => statusFor(s.percent, policy) === 'warning')
    .sort((a, b) => (b.percent ?? 0) - (a.percent ?? 0))[0];
  if (nearMiss && nearMiss.percent !== null) {
    const gap = policy.minPercent - nearMiss.percent;
    nudges.push({
      id: `near-${nearMiss.subjectId}`,
      icon: '🎯',
      text: `${nearMiss.subjectName} is ${gap.toFixed(1)} points from comfortable — a couple of classes will close it.`,
    });
  }

  if (hasUnmarkedToday) {
    nudges.push({
      id: 'mark-today',
      icon: '📝',
      text: 'A few sessions today still look unmarked — worth a quick check.',
    });
  }

  return nudges.slice(0, 3);
}

