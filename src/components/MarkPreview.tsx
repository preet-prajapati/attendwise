import { useState } from 'react';
import { useApp } from '../state';
import { loadProfileData, getActiveProfileId } from '../core/db';
import { todayISO } from '../core/calendar';
import { quickMark, undoQuickMark } from '../core/quick';
import { proposeMarks, type MarkProposal } from '../core/commands';
import type { AttendanceRecord } from '../core/types';
import { fmtRange } from './ui';

export function MarkPreview({proposal,question,finish}:{
  proposal:MarkProposal;question:string;finish:(message:string)=>void;
}){
  const {reload}=useApp();
  const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState<AttendanceRecord[]>([]);
  const [error,setError]=useState('');
  const run=async()=>{
    if(busy) return;
    setBusy(true);setError('');
    try{
      const pid=proposal.profile;
      if(getActiveProfileId()!==pid) throw Error('Profile changed. Please reopen your schedule.');
      if(saved.length){
        await undoQuickMark(saved);
        await reload();
        finish('Undone. The previous marks were restored.');
        return;
      }
      const fresh=await loadProfileData(pid);
      if(!fresh) throw Error('Profile unavailable.');
      const draft=JSON.parse(localStorage.getItem('attendwise.drafts.'+pid) || '{}');
      const check=proposeMarks(question,fresh,draft[pid]?.[todayISO()]||{});
      if(!check || typeof check==='string' || JSON.stringify(check)!==JSON.stringify(proposal)){
        finish('The schedule or marks changed. Review your classes and try again.');
        return;
      }
      const records=await quickMark(pid,proposal.rows,proposal.status);
      if(!records.length){finish('No classes were changed.');return;}
      setSaved(records);
      await reload();
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  };
  const result=saved.length+' marked '+proposal.status;
  return <section className="card mark-review" aria-label="Attendance review">
    <h2>{saved.length?result:'Review today’s marks'}</h2>
    {!saved.length && <>
      <p className="hint">Only the listed classes will be marked {proposal.status}. Other classes stay unchanged.</p>
      {proposal.rows.map(s=><div key={s.id} className="lesson"><strong>{s.subjectName}</strong><span>{fmtRange(s.startMin,s.endMin)}</span></div>)}
    </>}
    {error && <p role="alert">{error}</p>}
    <div className="btn-row">
      <button disabled={busy} className="btn primary" onClick={()=>void run()}>{saved.length?'Undo':'Confirm '+proposal.rows.length+' '+proposal.status}</button>
      <button disabled={busy} className="btn" onClick={()=>finish(saved.length?result:'Cancelled. No marks were saved.')}>{saved.length?'Done':'Cancel'}</button>
    </div>
  </section>;
}
