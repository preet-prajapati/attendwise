import { todayISO, expandDaySchedules } from './calendar';
import { completed } from './quick';
import { toCalendarConfig, type ProfileData } from './db';
import type { ScheduledSession } from './types';

export interface MarkProposal {
  profile:string;
  status:'present'|'absent';
  rows:ScheduledSession[];
}

const key=(s:string)=>s.trim().toLowerCase().replace(/\s+/g,' ');

// Only explicit, unambiguous instructions can create a preview. Model output
// is never used to construct actions or choose session IDs.
export function proposeMarks(text:string, data:ProfileData, drafts:Record<string,unknown>, now=new Date()):MarkProposal|string|null{
  const q=key(text).replace(/[.!]$/,'');
  if(!/^(?:please )?mark\b/.test(q)) return null;
  const parsed=q.match(/^(?:please )?mark (.+?) (present|absent)(?: except (.+))?$/);
  const hint='Try “Mark all completed classes present” or “Mark Math absent”. Only today’s finished, unmarked classes can be selected.';
  if(!parsed) return hint;
  const [,scope,status,except]=parsed;
  const all=/^all(?: completed)?(?: classes| lectures)?$/.test(scope);
  if(except && !all) return hint;
  const wanted=except || (!all?scope:'');
  const matches=data.subjects.filter(s=>!s.archived && [key(s.name),key(s.code||'')].includes(wanted));
  if(wanted && matches.length!==1) return 'I need one matching subject. Use its exact name or a unique code.';
  const date=todayISO();
  const sessions=expandDaySchedules(toCalendarConfig(data),data.records,date,date)[0].sessions;
  if(except && !sessions.some(s=>s.subjectId===matches[0].id)) return 'The exception does not match a class today. Check your schedule.';
  const rows=sessions.filter(s=>completed(s,now) && !drafts[s.id] &&
    (all?(!except||s.subjectId!==matches[0].id):s.subjectId===matches[0].id));
  if(!rows.length) return 'No matching completed classes today. Saved marks, cancellations and drafts are left alone.';
  return {profile:data.profile.id,status:status as MarkProposal['status'],rows};
}
