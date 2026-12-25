/**
 * Exam-eligibility calculator (v0.3). PURE module: no React, no DOM.
 *
 * A college "defaulter rule" is just a threshold set plus optional extra
 * conditions (e.g. a minimum number of attended sessions). Per subject we
 * decide eligible / not-eligible, explain WHY, and show what it takes to
 * become eligible. All numbers come from the shared engine.
 */
import { recoveryUnits, shortfallPoints } from './engine';
import type { SubjectTotals } from './engine';
import { statusFor } from './engine';
import type { UnitTotals } from './engine';
import type { Policy, StatusLevel } from './types';

/** A named, college-style attendance rule. Pure data — users could contribute more. */
export interface DefaulterRule {
  id: string;
  name: string;
  description: string;
  minPercent: number;         // attendance requirement (safe boundary)
  defaulterPercent: number;   // below this => defaulter (no exam)
  /** Optional: minimum number of attended sessions/units to count at all. */
  minAttendedUnits?: number;
}

/**
 * Built-in presets. `id: 'policy'` means "use the user's own policy
 * thresholds" (set during onboarding / Settings) rather than a preset.
 */
export const DEFAULT_RULES: DefaulterRule[] = [
  {
    id: 'policy',
    name: 'My policy (from Settings)',
    description: 'Use the thresholds configured for this profile.',
    minPercent: 0, // filled from policy at compute time
    defaulterPercent: 0,
  },
  {
    id: 'standard-75-65',
    name: 'Standard 75 / 65',
    description: 'Common university rule: 75% requirement, defaulter below 65%.',
    minPercent: 75,
    defaulterPercent: 65,
  },
  {
    id: 'strict-80-75',
    name: 'Strict 80 / 75',
    description: 'Stricter colleges: 80% requirement, defaulter below 75%.',
    minPercent: 80,
    defaulterPercent: 75,
  },
  {
    id: 'lenient-65-50',
    name: 'Lenient 65 / 50',
    description: 'Relaxed rules: 65% requirement, defaulter below 50%.',
    minPercent: 65,
    defaulterPercent: 50,
  },
];

/** Resolve a rule (by id) into concrete thresholds, falling back to the policy. */
export function resolveRule(
  ruleId: string,
  policy: Pick<Policy, 'minPercent' | 'defaulterPercent'>,
): DefaulterRule {
  const found = DEFAULT_RULES.find((r) => r.id === ruleId);
  if (!found || found.id === 'policy') {
    return {
      id: 'policy',
      name: 'My policy (from Settings)',
      description: 'Use the thresholds configured for this profile.',
      minPercent: policy.minPercent,
      defaulterPercent: policy.defaulterPercent,
    };
  }
  return { ...found };
}

export type EligibilityVerdict = 'eligible' | 'at-risk' | 'ineligible' | 'no_data';

export interface SubjectEligibility {
  subjectId: string;
  subjectName: string;
  percent: number | null;
  status: StatusLevel;
  verdict: EligibilityVerdict;
  /** Short human-readable reasons (empty for eligible). */
  reasons: string[];
  /** Attended units still needed to reach the requirement, 0 if already there. */
  unitsToEligible: number;
  /** True when recoveryUnits says it is mathematically impossible from now on. */
  unreachable: boolean;
}

export interface EligibilitySummary {
  rule: DefaulterRule;
  perSubject: SubjectEligibility[];
  eligibleCount: number;
  totalCount: number;
  /** True when every subject WITH data is eligible and at least one has data. */
  allEligible: boolean;
  overall: UnitTotals;
  overallVerdict: EligibilityVerdict;
  /** Overall attended units needed to reach the rule's minimum. */
  overallUnitsToEligible: number;
}

const EPS = 1e-9;

/** Decide one subject against a concrete rule. Pure. */
export function evaluateSubject(
  t: SubjectTotals,
  rule: DefaulterRule,
  policy: Policy,
): SubjectEligibility {
  const { percent } = t;
  const status = statusFor(percent, {
    ...policy,
    minPercent: rule.minPercent,
    defaulterPercent: rule.defaulterPercent,
  });

  const reasons: string[] = [];
  const unitsToEligible = recoveryUnits(
    t.attendedUnits, t.conductedUnits, rule.minPercent,
  );

  let verdict: EligibilityVerdict;
  if (percent === null) {
    verdict = 'no_data';
    reasons.push('No conducted sessions yet — nothing to judge.');
  } else if (percent + EPS >= rule.minPercent) {
    verdict = 'eligible';
  } else if (percent + EPS >= rule.defaulterPercent) {
    verdict = 'at-risk';
    reasons.push(
      `Below the ${rule.minPercent}% requirement (${shortfallPoints(percent, {
        ...policy, minPercent: rule.minPercent,
      }).toFixed(1)} points short) but above the ${rule.defaulterPercent}% defaulter line.`,
    );
  } else {
    verdict = 'ineligible';
    reasons.push(
      `Below the ${rule.defaulterPercent}% defaulter line — a defaulter under this rule.`,
    );
  }

  if (rule.minAttendedUnits !== undefined
      && verdict !== 'no_data'
      && t.attendedUnits + EPS < rule.minAttendedUnits) {
    // Extra college-style condition: minimum attendance volume.
    const need = Math.ceil(rule.minAttendedUnits - t.attendedUnits);
    if (verdict === 'eligible') verdict = 'at-risk';
    reasons.push(`Rule also requires at least ${rule.minAttendedUnits} attended units (${need} short).`);
  }

  return {
    subjectId: t.subjectId,
    subjectName: t.subjectName,
    percent,
    status,
    verdict,
    reasons,
    unitsToEligible,
    unreachable: !Number.isFinite(unitsToEligible),
  };
}

/**
 * Full eligibility summary for the semester. `overall` is the profile-wide
 * totals computed with the caller's policy (pass it in); per-subject verdicts
 * use the resolved rule.
 */
export function computeEligibility(
  subjectTotals: SubjectTotals[],
  overall: UnitTotals,
  rule: DefaulterRule,
  policy: Policy,
): EligibilitySummary {
  const perSubject = subjectTotals
    .map((t) => evaluateSubject(t, rule, policy))
    .sort((a, b) => {
      // Worst first: ineligible > at-risk > no_data > eligible
      const rank: Record<EligibilityVerdict, number> = {
        ineligible: 0, 'at-risk': 1, no_data: 2, eligible: 3,
      };
      return rank[a.verdict] - rank[b.verdict]
        || (a.percent ?? 101) - (b.percent ?? 101);
    });

  const withData = perSubject.filter((s) => s.verdict !== 'no_data');
  const eligibleCount = withData.filter((s) => s.verdict === 'eligible').length;

  const overallStatus = statusFor(overall.percent, {
    ...policy, minPercent: rule.minPercent, defaulterPercent: rule.defaulterPercent,
  });
  const overallVerdict: EligibilityVerdict = overall.percent === null
    ? 'no_data'
    : overallStatus === 'safe' ? 'eligible'
      : overallStatus === 'warning' ? 'at-risk' : 'ineligible';

  return {
    rule,
    perSubject,
    eligibleCount,
    totalCount: perSubject.length,
    allEligible: withData.length > 0 && eligibleCount === withData.length,
    overall,
    overallVerdict,
    overallUnitsToEligible: recoveryUnits(
      overall.attendedUnits, overall.conductedUnits, rule.minPercent,
    ),
  };
}
