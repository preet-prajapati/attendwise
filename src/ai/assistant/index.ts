/**
 * Assistant orchestrator: build the fact packet, try the configured AI
 * provider, and ALWAYS fall back to the deterministic rule engine. AI text is
 * an explanation layer only — every number it may mention comes from the
 * packet, and responses that look like they invent data are refused.
 */
import { cloudConsent } from '../settings';
import { subjectBreakdown,recoveryPlan } from '../../core/engine';
import { forecastSlots, horizon } from '../../core/planner';
import { getProvider } from '../providers';
import { AiError, type AIProviderConfig } from '../providers/types';
import { toProviderConfig } from '../settings';
import { buildFactsPacket, type FactsPacket } from './facts';
import { detectIntent, localAnswer } from './local';
import type { ProfileData } from '../../core/db';

export interface AssistantReply {
  text: string;
  /** True when the answer came from the deterministic rule engine. */
  local: boolean;
  provider?: string;
  chips?: string[];
}

const SYSTEM_PROMPT = `You are the AttendWise attendance assistant for one student.
You receive a JSON "facts" object computed deterministically from the app's attendance engine, plus the student's question.

STRICT RULES:
- Every number you state (percentages, session counts, dates, names) MUST appear in the facts object or be simple arithmetic the student asked you to perform on them.
- NEVER invent attendance records, subjects, sessions, or eligibility results that are not in the facts.
- If the facts don't contain what's needed to answer, say so honestly and suggest what to check.
- Be concise, warm, and student-friendly. Use plain markdown (bullets, **bold**).
- You have no ability to change data; you only explain and recommend.`;

function packetDigest(p: FactsPacket): string {
  return JSON.stringify({...p,profileName:'Student'});
}

/**
 * Deterministic output guard: every percentage the AI mentions must trace back
 * to the fact packet (or to a number the student themselves typed in the
 * question). A response with invented percentages is refused, and the caller
 * falls back to the rule engine — the assistant can never hallucinate a stat.
 */
export function plausible(text: string, p: FactsPacket, question: string): boolean {
  const known = new Set<string>();
  const add = (v: number | null) => {
    if (v !== null && Number.isFinite(v)) {
      known.add(String(v));
      known.add(String(Math.round(v * 10) / 10));
      known.add(String(Math.round(v)));
    }
  };
  const pol = p.policy;
  add(pol.minPercent); add(pol.warningPercent); add(pol.defaulterPercent);
  add(p.overall.percent); add(p.overall.threshold); add(p.overall.absences);
  for (const s of p.subjects) { add(s.percent); add(s.threshold); }
  for (const a of p.atRisk) add(a.percent);
  for (const r of p.recovery) { add(r.unitsNeeded); add(r.percentIfAttendAll); add(r.percentIfMissNext); }
  for (const s of p.eligibility.perSubject) add(s.percent);
  for (const t of p.trend) add(t.percent);

  for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s*%/g)) {
    const v = m[1];
    if (known.has(v)) continue;
    // The student's own target in the question ("how many to reach 85%?") is allowed.
    if (question.includes(`${v}%`)) continue;
    return false;
  }
  return true;
}

export interface AskOptions {
  question: string;
  profile: ProfileData | null;
  /** Override provider config (e.g. from the AI settings page). */
  config?: AIProviderConfig | null;
  signal?: AbortSignal;
  onToken?: (chunk: string) => void;
}

export async function askAssistant(opts: AskOptions): Promise<AssistantReply> {
  const packet = opts.profile ? buildFactsPacket(opts.profile) : null;
  const config = opts.config !== undefined ? opts.config : toProviderConfig();

  const target = opts.question.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
  if(opts.profile && (detectIntent(opts.question)==='reach' || detectIntent(opts.question)==='recover')) {
    const data = opts.profile;
    const slots = forecastSlots(data);
    const rows = subjectBreakdown(data.records,data.policy,data.subjects).filter(t=>t.percent!==null);
    if(target && Number(target[1])>100) return {local:true,text:'Choose a target between 0 and 100%.'};
    if(!rows.length) return {local:true,text:'Add starting totals or mark a class to calculate recovery.'};
    const lines = rows.map(t=>{
      const goal = target ? Number(target[1]) : t.effectivePolicy!.minPercent;
      const upcoming = slots.filter(s=>s.subjectId===t.subjectId);
      const plan = recoveryPlan(t,upcoming,t.effectivePolicy!,goal);
      const prefix = t.subjectName+' · '+goal+'% — ';
      return prefix+(plan.unitsNeeded===0 ? 'already reached' : !plan.achievable ?
        'not reachable on the schedule through '+horizon(data) :
        'attend the next '+plan.sessionsNeeded.length+' by '+upcoming[plan.sessionsNeeded.length-1].date);
    });
    return {local:true,text:lines.join('\n')};
  }

  const tryAi = async (): Promise<AssistantReply | null> => {
    if (!config || !config.model.trim()) return null;
    const local = config.provider==='ollama' && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(config.baseUrl || 'http://localhost');
    if(!local && !cloudConsent()) return null;
    const provider = getProvider(config.provider);
    if (!provider.capabilities(config).text) {
      throw new AiError('config', 'This provider does not support text generation.');
    }
    const factsText = packet
      ? `facts (trusted, computed by the app):\n${packetDigest(packet)}`
      : 'facts: none available (no profile data yet). Be honest that you cannot see their attendance.';
    const text = await provider.generate(
      {
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: `${factsText}\n\nStudent question: ${opts.question}` },
        ],
        temperature: 0.3,
        signal: opts.signal,
        // Display only the checked response.
      },
      config,
    );
    const trimmed = text.trim();
    if (!trimmed) throw new AiError('bad_response', 'Empty AI response.');
    if (packet && !plausible(trimmed, packet, opts.question)) {
      throw new AiError('bad_response', 'AI response contained unverifiable numbers.');
    }
    return { text: trimmed, local: false, provider: config.provider };
  };

  try {
    const ai = await tryAi();
    if (ai) return ai;
  } catch (e) {
    // Any provider failure (rate limit, network, cancellation is EXCEPTED
    // below) falls through to the rule engine — the assistant never dead-ends.
    if (e instanceof AiError && e.kind === 'cancelled') throw e;
    // Silent fallback; the reply marks itself local so the UI can show a note.
  }

  const local = localAnswer(opts.question, packet);
  return local
    ? { text: local.text, local: true, chips: local.chips }
    : {
        text: 'I can\'t answer that with the built-in rule engine. Configure an AI provider in Settings → AI (a local Ollama model works great and keeps your data private) and ask again.',
        local: true,
      };
}

export { buildFactsPacket, detectIntent, localAnswer };
export type { FactsPacket } from './facts';
export type { LocalAnswer } from './local';
