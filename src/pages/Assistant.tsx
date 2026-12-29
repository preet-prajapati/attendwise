/**
 * AI Attendance Assistant (spec §3). Answers come from askAssistant(): a
 * deterministic fact packet feeds either the configured AI provider or the
 * built-in rule engine, and AI text that invents numbers is refused.
 */
import { useEffect, useRef, useState } from 'react';
import { MarkPreview } from '../components/MarkPreview';
import { proposeMarks, type MarkProposal } from '../core/commands';
import { trips, dailyBrief, tripLength } from '../core/coach';
import { usePro } from '../components/Pro';
import { planLeave,forecastSlots,horizon } from '../core/planner';
import { todayISO,addDaysISO,toISO } from '../core/calendar';
import { useApp } from '../state';
import { askAssistant, localAnswer, buildFactsPacket } from '../ai/assistant';
import type { AssistantReply } from '../ai/assistant';

interface Msg {
  role: 'user' | 'assistant';
  text: string;
  local?: boolean;
  streaming?: boolean;
}

const SUGGESTIONS = [
  'Give me my daily briefing.',
  'Mark all completed classes present.',
  'Best dates for a 4-day trip?',
  'Can I miss tomorrow\u2019s classes?',
  'How many classes must I attend to reach 80%?',
  'Which subject is most at risk?',
  'What if I miss every Saturday?',
  'Can I take a 5-day vacation?',
  'Create a recovery plan.',
  'Explain my exam eligibility.',
  'Am I on a good attendance streak?',
];

/** Read ?q= from a hash route like #/assistant?q=hello */
export function hashQuery(key: string): string | null {
  const i = location.hash.indexOf('?');
  if (i < 0) return null;
  return new URLSearchParams(location.hash.slice(i + 1)).get(key);
}

export function Assistant() {
  const { data,draft } = useApp();
  const [review,setReview]=useState<{proposal:MarkProposal;question:string}|null>(null);
  const pro=usePro();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Deep-link support: #/assistant?q=… pre-fills and asks once.
  useEffect(() => {
    const q = hashQuery('q');
    if (q && msgs.length === 0) {
      setInput('');
      void send(q);
    }
    inputRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [msgs]);

  async function send(question: string) {
    const q = question.trim();
    if (!q || busy || review || !data) return;
    setInput('');
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setMsgs((m) => [...m, { role: 'user', text: q }, { role: 'assistant', text: '', streaming: true }]);
    try {
      const local=(text:string)=>setMsgs(m=>[...m.slice(0,-1),{role:'assistant',text,local:true}]);
      const proposal=proposeMarks(q,data,draft[todayISO()]||{});
      if(proposal){
        if(typeof proposal==='string') local(proposal);
        else {
          local('Review the selected classes below. Nothing has been saved yet.');
          setReview({proposal,question:q});
        }
        return;
      }
      const length=tripLength(q);
      if(length!==null){
        if(!pro){local('Trip comparisons are available with Pro.');return;}
        if(length<1 || length>31){local('Choose a trip of 1 to 31 days.');return;}
        const slots=forecastSlots(data);
        if(!slots.length){local('Add upcoming classes before comparing trips.');return;}
        const month=/next month|agle mahine/i.test(q);
        const now=new Date();
        const first=month?toISO(new Date(now.getFullYear(),now.getMonth()+1,1)):addDaysISO(todayISO(),1);
        const last=month?toISO(new Date(now.getFullYear(),now.getMonth()+2,0)):horizon(data);
        const end=last<horizon(data)?last:horizon(data);
        const results=trips(data,slots,first,end,length);
        local(results.length?'Comparing departures '+(month?'next month':'over the next 31 days')+', excluding recorded exams. Assumes you attend other classes.\n'+
          results.map(r=>r.start+' – '+r.finish+' · '+r.missed+' missed ('+r.minutes+' min), '+r.below+' affected subjects below target, '+r.unreachable+' unable to recover in the forecast.').join('\n'):
          'No matching dates within the forecast. Check your semester end date.');
        return;
      }
      if(/daily brief|aaj ka schedule|aaj ki class/i.test(q)){
        const now=new Date();
        const b=dailyBrief(data,forecastSlots(data),todayISO(),now.getHours()*60+now.getMinutes());
        local([b.sessions.length+' classes scheduled today. '+b.open.length+' unmarked over the last 7 days.',
          ...b.priorities.map(p=>p.text)].join('\n'));
        return;
      }
      const saturday = /every saturday|all saturdays/i.test(q);
      const vacation = q.match(/(\d+)\s*[- ]?day[s]?\s+(?:vacation|holiday|leave)/i);
      if (saturday || vacation || (/tomorrow|\bkal\b/i.test(q) && /skip|miss|leave|nahi|chhutti/i.test(q))) {
        const first = addDaysISO(todayISO(),1);
        const last = saturday ? horizon(data) : addDaysISO(first,Math.max(0,Number(vacation?.[1] ?? 1)-1));
        const rows = planLeave(data,forecastSlots(data),first,last,saturday);
        const answer = last>horizon(data) || last<first ? 'Outside your forecast. Check semester dates in Profile.' :
          'From '+first+' to '+last+(saturday?' (Saturdays only)':'')+', assuming you attend other future classes. '+
          (rows.length ? rows.map(r=>r.name+' · '+r.missed.length+' missed, '+r.after.toFixed(1)+'% at the end, lowest '+r.lowest.toFixed(1)+'% against '+r.threshold+'% required.').join(' ') : 'No upcoming classes affected.');
        setMsgs(m=>[...m.slice(0,-1),{role:'assistant',text:answer,local:true}]);
        return;
      }
      const reply: AssistantReply = await askAssistant({
        question: q,
        profile: data,
        signal: controller.signal,
        onToken: (chunk) => {
          setMsgs((m) => {
            const copy = [...m];
            const last = copy[copy.length - 1];
            if (last?.role === 'assistant' && last.streaming) {
              copy[copy.length - 1] = { ...last, text: last.text + chunk };
            }
            return copy;
          });
        },
      });
      setMsgs((m) => {
        const copy = [...m];
        const last = copy[copy.length - 1];
        if (last?.role === 'assistant') {
          copy[copy.length - 1] = { role: 'assistant', text: reply.text || last.text, local: reply.local };
        }
        return copy;
      });
    } catch (e) {
      const cancelled = (e as Error).name === 'AbortError';
      setMsgs((m) => {
        const copy = [...m];
        const last = copy[copy.length - 1];
        if (last?.role === 'assistant') {
          copy[copy.length - 1] = {
            role: 'assistant',
            text: cancelled && last.text ? last.text : cancelled ? '(cancelled)' : `Sorry — ${(e as Error).message}. The built-in answer: ${localAnswer(q, data ? buildFactsPacket(data) : null)?.text ?? 'no rule-based answer available.'}`,
            local: cancelled ? undefined : true,
          };
        }
        return copy;
      });
    } finally {
      abortRef.current = null;
      setBusy(false);
      inputRef.current?.focus();
    }
  }


  return (
    <div className="page-wrap assistant-page" style={{ maxWidth: 760 }}>
      <div className="flex-between" style={{ marginBottom: 4 }}>
        <h1 style={{ margin: 0 }}>✦ Assistant</h1>
        {busy && (
          <button className="btn small" onClick={() => abortRef.current?.abort()}>Stop</button>
        )}
      </div>
      <p className="hint">
        Trip suggestions and daily briefings are calculated on your device. Check AI explanations against your records.
      </p>

      <div className="card chat-log" aria-live="polite">
        {msgs.length === 0 && (
          <div className="small muted" style={{ padding: '6px 2px' }}>
            Ask me anything about your attendance — try a suggestion below.
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`chat-bubble ${m.role}`}
            style={m.role === 'assistant' && m.local ? { borderLeft: '3px solid var(--ok, #16a34a)' } : undefined}>
            {m.text || (m.streaming ? <span className="muted">thinking…</span> : m.text)}
            {m.role === 'assistant' && m.local === false && (
              <span className="small muted" style={{ display: 'block', marginTop: 4 }}>
                AI explanation · check important details
              </span>
            )}
            {m.role === 'assistant' && m.local === true && (
              <span className="small muted" style={{ display: 'block', marginTop: 4 }}>
                Built-in rule engine
              </span>
            )}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {review?<MarkPreview {...review} finish={text=>{
        setReview(null);
        setMsgs(m=>[...m.slice(0,-1),{role:'assistant',text,local:true}]);
      }}/>:<>
      <div className="chip-row" style={{ flexWrap: 'wrap', margin: '8px 0' }}>
        {SUGGESTIONS.map((s) => (
          <button key={s} className="chip small" disabled={busy} onClick={() => void send(s)}>
            {s}
          </button>
        ))}
      </div>

      <form className="btn-row" style={{ gap: 8 }}
        onSubmit={(e) => { e.preventDefault(); void send(input); }}>
        <input
          ref={inputRef}
          style={{ flex: 1 }}
          placeholder={busy ? 'Answering…' : 'Ask about your attendance…'}
          value={input}
          disabled={busy}
          onChange={(e) => setInput(e.target.value)}
          aria-label="Ask the assistant"
        />
        <button className="btn primary" type="submit" disabled={busy || !input.trim()}>
          Ask
        </button>
      </form></>}
    </div>
  );
}
