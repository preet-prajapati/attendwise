/**
 * Rule-based assistant brain (v0.5): answers common attendance questions
 * deterministically from the fact packet — no AI configured, no network, no
 * invented numbers. This is also the fallback whenever a cloud provider fails.
 */
import type { FactsPacket } from './facts';

export interface LocalAnswer {
  text: string;
  /** Suggested quick-question chips to show under the answer. */
  chips?: string[];
}

const has = (p: FactsPacket | null): p is FactsPacket => p !== null;

function pct(x: number | null): string {
  return x === null ? 'no data yet' : `${x}%`;
}

function statusLine(p: FactsPacket): string {
  const s = p.overall.status;
  if (s === 'defaulter') return 'defaulter zone';
  if (s === 'warning') return 'warning zone';
  if (s === 'safe') return 'safe zone';
  return 'no data yet';
}

/** Intent detection: keyword buckets, deterministic and testable. */
export function detectIntent(q: string): string {
  const s = q.toLowerCase();
  if (/\b(hi|hello|hey|yo)\b/.test(s) && s.length < 20) return 'greet';
  if (/how many.*(reach|get to|need).*(%|percent)/.test(s)) return 'reach';
  if (/\bcan i miss\b|skip.*(tomorrow|class)|missing.*(lab|lecture)/.test(s)) return 'miss';
  if (/what happens if|if i miss/.test(s)) return 'miss';
  if (/recover|fix|get back|improve my attendance/.test(s)) return 'recover';
  if (/eligib|defaulter|exam.*allow|allowed.*exam/.test(s)) return 'eligibility';
  if (/at risk|riskiest|most at risk|worst subject/.test(s)) return 'risk';
  if (/trend|this month|past.*week|recent/.test(s)) return 'trend';
  if (/streak/.test(s)) return 'streak';
  if (/today|tomorrow|next class|schedule|timetable/.test(s)) return 'schedule';
  if (/\b(who|what|how)\b.*(am i|my attendance)$/.test(s) || /my attendance/.test(s)) return 'overall';
  return 'general';
}

/**
 * Answer a question locally. Returns null when the question is outside the
 * rule engine's competence (the UI then suggests configuring an AI provider).
 */
export function localAnswer(question: string, packet: FactsPacket | null): LocalAnswer | null {
  if (!has(packet)) {
    return {
      text: 'I need your attendance data first — set up a profile and mark a few sessions, then ask me again.',
      chips: ['What is my attendance?', 'Create a recovery plan'],
    };
  }
  const p = packet;
  const intent = detectIntent(question);

  switch (intent) {
    case 'greet':
      return {
        text: `Hi ${p.profileName}! You're at ${pct(p.overall.percent)} overall — ${statusLine(p)}. Ask me anything about your attendance, or tap a suggestion below.`,
        chips: ['Which subject is most at risk?', 'Can I miss tomorrow\'s classes?', 'Create a recovery plan'],
      };

    case 'overall': {
      const o = p.overall;
      if (o.percent === null) {
        return { text: 'Nothing has been marked yet, so there is no percentage to show. Mark your first session and I can start helping.', chips: ['What is my attendance?'] };
      }
      return {
        text: `You're at ${o.percent}% (${o.attendedUnits} of ${o.conductedUnits} ${p.policy.unitLabel} attended), which puts you in the ${statusLine(p)}. Your requirement is ${o.threshold}% — you're ${o.shortfallPoints > 0 ? `${o.shortfallPoints} points short` : 'clear of it'}. You have ${o.absences} marked absence${o.absences === 1 ? '' : 's'} and ${o.sessionsPending} unmarked session${o.sessionsPending === 1 ? '' : 's'}.`,
        chips: ['Which subject is most at risk?', 'How many classes must I attend to reach my minimum?', 'Show my trend'],
      };
    }

    case 'risk': {
      if (p.atRisk.length === 0) {
        return { text: `No subject is at risk right now — everything is at or above its threshold. Nice work. Current streak: ${p.streak.current} clean day${p.streak.current === 1 ? '' : 's'}.` };
      }
      const worst = p.atRisk[0];
      const others = p.atRisk.slice(1, 3).map((s) => `${s.name} (${s.percent}%)`).join(', ');
      return {
        text: `${worst.name} is your most at-risk subject at ${worst.percent}% (minimum ${worst.threshold}%).${others ? ` Also below threshold: ${others}.` : ''} Ask "create a recovery plan" and I'll show exactly what it takes.`,
        chips: ['Create a recovery plan', `What happens if I miss ${worst.name}?`],
      };
    }

    case 'miss': {
      const target = /tomorrow/.test(question) ? p.tomorrowSessions : p.todaySessions;
      if (target.length === 0) {
        const when = /tomorrow/.test(question) ? 'tomorrow' : 'today';
        return { text: `Nothing is scheduled ${when}, so missing "it" costs you nothing attendance-wise. Enjoy the breather!` };
      }
      const lines = target.map((s) => {
        const subj = p.subjects.find((x) => x.id === s.subjectId);
        const cur = subj?.percent ?? null;
        const need = p.recovery.find((r) => r.id === s.subjectId);
        const risk = need && need.percentIfMissNext !== null && cur !== null
          ? ` — missing it would move ${subj?.name ?? s.name} to about ${need.percentIfMissNext}%`
          : '';
        return `• ${s.name} ${s.start}–${s.end} (${s.durationMinutes} min): currently ${pct(cur)}${risk}`;
      });
      return {
        text: `If you skip ${/tomorrow/.test(question) ? 'tomorrow' : 'today'}'s classes:\n${lines.join('\n')}\nWhether that's *safe* depends on how close each subject is to its threshold — check the What-if simulator for exact numbers.`,
        chips: ['Open the What-if simulator', 'Can I miss tomorrow\'s classes? (all subjects)'],
      };
    }

    case 'reach': {
      const m = /(\d+(?:\.\d+)?)\s*%/.exec(question);
      const target = m ? Number(m[1]) : p.policy.minPercent;
      const need = p.recovery.filter((r) => r.unitsNeeded > 0 && Number.isFinite(r.unitsNeeded));
      if (need.length === 0) {
        return { text: `Every subject with upcoming classes is already at or above ${target}% — nothing to chase. 🎉` };
      }
      const lines = need.slice(0, 4).map((r) => {
        if (!r.achievable) return `• ${r.name}: mathematically out of reach this semester — talk to your coordinator`;
        return `• ${r.name}: attend ${r.sessionsNeeded} more session${r.sessionsNeeded === 1 ? '' : 's'} to reach ${target}%`;
      });
      return {
        text: `To reach ${target}%, here's the shortest honest path (using your real timetable):\n${lines.join('\n')}`,
        chips: ['Create a recovery plan', 'Open the What-if simulator'],
      };
    }

    case 'recover': {
      const need = p.recovery.filter((r) => r.unitsNeeded > 0 && Number.isFinite(r.unitsNeeded));
      if (need.length === 0) {
        return { text: 'You\'re already where you need to be — no recovery plan required. Keep the streak going! 🔥' };
      }
      const lines = need.slice(0, 4).map((r) =>
        r.achievable
          ? `• ${r.name}: ${r.sessionsNeeded} attendance${r.sessionsNeeded === 1 ? '' : 's'} needed → ${r.percentIfAttendAll}% if you do`
          : `• ${r.name}: not reachable with the remaining timetable — consider speaking to faculty`,
      );
      return {
        text: `Recovery plan (from today, ${p.today}):\n${lines.join('\n')}\nPriority: fix the subject with the fewest needed sessions first — that's the quickest win.`,
        chips: ['Open the What-if simulator', 'Which subject is most at risk?'],
      };
    }

    case 'eligibility': {
      const e = p.eligibility;
      const bad = e.perSubject.filter((s) => s.verdict !== 'eligible' && s.verdict !== 'no_data');
      if (e.allEligible && bad.length === 0) {
        return { text: `Good news: under "${e.ruleName}" you're eligible in every subject with data. Overall verdict: ${e.overallVerdict}.` };
      }
      const lines = bad.slice(0, 5).map((s) =>
        `• ${s.name}: ${s.verdict}${s.percent !== null ? ` (${s.percent}%)` : ''}${Number.isFinite(s.unitsNeeded) && s.unitsNeeded > 0 ? ` — needs ${s.unitsNeeded} more units` : ''}`,
      );
      return {
        text: `Under "${e.ruleName}":\n${lines.join('\n')}\nOverall verdict: ${e.overallVerdict}.${bad.some((s) => s.verdict === 'ineligible') ? '\n⚠️ At least one subject is below the defaulter line — recovery plan time.' : ''}`,
        chips: ['Create a recovery plan'],
      };
    }

    case 'trend': {
      if (p.trend.length === 0) return { text: 'No marked history yet — the trend will appear once you mark some sessions.' };
      const first = p.trend[0];
      const last = p.trend[p.trend.length - 1];
      const delta = first.percent !== null && last.percent !== null ? last.percent - first.percent : null;
      const words = delta === null ? '' : delta >= 0 ? ' trending up 📈' : ' trending down 📉';
      return {
        text: `Last ${p.trend.length} marked day${p.trend.length === 1 ? '' : 's'}: from ${pct(first.percent)} to ${pct(last.percent)}.${words} Your clean-day streak is ${p.streak.current} (longest ever: ${p.streak.longest}).`,
        chips: ['Create a recovery plan'],
      };
    }

    case 'streak':
      return {
        text: `Current clean-day streak: ${p.streak.current} day${p.streak.current === 1 ? '' : 's'}. Longest ever: ${p.streak.longest}. A "clean day" means no marked absences.`,
      };

    case 'schedule': {
      if (p.nextSessions.length === 0) return { text: 'No upcoming classes in your timetable — add one in Settings if that\'s wrong.' };
      const lines = p.nextSessions.map((s) => `• ${s.date} ${s.name} ${s.start}–${s.end}`);
      return {
        text: `Your next classes:\n${lines.join('\n')}`,
        chips: ['Can I miss tomorrow\'s classes?'],
      };
    }

    default:
      return null; // outside the rule engine — suggest configuring an AI provider
  }
}
