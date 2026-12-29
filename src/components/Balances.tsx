import { useState } from 'react';
import { useApp } from '../state';
import { db } from '../core/db';
import { parseStatement, validBalance } from '../core/balances';
import { todayISO } from '../core/calendar';
import { computeTotals, policyForSubject } from '../core/engine';
import { uid } from '../core/types';
import { Modal } from './ui';

export function Balances({close}:{close:()=>void}) {
  const { data, reload, updateSubject } = useApp();
  const [through,setDate] = useState(todayISO());
  const [raw,setRaw] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  if (!data) return null;
  const { rows, rejected } = parseStatement(raw);
  const normalize = (s?:string) => s?.trim().toLowerCase();
  const preview = rows.map(row => {
    const sub = data.subjects.find(s => !s.archived && [normalize(s.code),normalize(s.name)].includes(normalize(row.name)));
    const local = computeTotals(data.records.filter(r => r.subjectId === sub?.id && r.date <= through),policyForSubject(sub,data.policy));
    return { ...row, sub, local };
  });
  const duplicates = new Set(preview.map(r => r.sub?.id ?? normalize(r.name))).size !== rows.length;
  const scan = async (file:File) => {
    setBusy(true); setError('');
    try {
      if (file.size > 12*1024*1024) throw Error('Select a screenshot under 12 MB.');
      const {createWorker} = await import('tesseract.js');
      const worker = await createWorker('eng');
      try { setRaw((await worker.recognize(file)).data.text); }
      finally { await worker.terminate(); }
    } catch(e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const save = async () => {
    setBusy(true); setError('');
    try {
      await db.transaction('rw',db.subjects,async () => {
        for (const row of preview) {
          const balance = { through, attended:row.attended, conducted:row.conducted };
          if (!validBalance(balance)) throw Error('Choose a valid date up to today.');
          if (row.sub) await db.subjects.update(row.sub.id,{balance});
          else await db.subjects.add({id:uid(),profileId:data.profile.id,name:row.name,
            color:'#2365c9',type:'lecture',defaultDurationMinutes:data.config.defaultLectureMinutes,
            archived:false,createdAt:new Date().toISOString(),balance});
        }
      });
      await reload(); close();
    } catch(e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return <Modal title="College attendance" onClose={close}>
    <p>Paste totals or scan a screenshot on this device. Review each row before applying. The first scan needs internet to load OCR.</p>
    <input type="file" aria-label="Attendance screenshot" accept="image/*" disabled={busy}
      onChange={e => { const f=e.target.files?.[0]; if(f) void scan(f); }}/>
    <label className="field mt"><span>Subject, attended, conducted</span>
      <textarea value={raw} rows={4} placeholder={'DBMS 18/25\nMachine Learning,24,30'} disabled={busy} onChange={e => setRaw(e.target.value)}/>
    </label>
    <label className="field"><span>Official totals through the end of</span>
      <input type="date" value={through} max={todayISO()} onChange={e => setDate(e.target.value)}/>
    </label>
    {preview.map((r,i) => <div className="lesson" key={i}>
      <div><strong>{r.sub?.name ?? r.name+' · New'}</strong><div className="hint">Local through date · {r.local.percent?.toFixed(1) ?? '—'}%</div></div>
      <b>{r.attended}/{r.conducted} · {(100*r.attended/r.conducted).toFixed(1)}%</b>
    </div>)}
    {rejected.length>0 && <p role="alert">Correct or remove these lines · {rejected.join(' · ')}</p>}
    {duplicates && <p role="alert">Only one row per subject.</p>}
    <p className="hint">These totals replace earlier counts for each listed subject. Old marks remain on device. Duration mode estimates each past class using its subject’s default length. Use class mode for exact class counts.</p>
    {error && <p role="alert">{error}</p>}
    <button className="btn primary" disabled={busy || !rows.length || !!rejected.length || duplicates || !through || through>todayISO()} onClick={() => void save()}>{busy?'Working…':'Use reviewed totals'}</button>
    {data.subjects.filter(s => s.balance).map(s => <div className="lesson" key={s.id}>
      {s.name} · {s.balance!.attended}/{s.balance!.conducted} through {s.balance!.through}
      <button className="btn small" disabled={busy} onClick={() => { if(confirm('Remove this balance and count original marks again?')) void updateSubject(s.id,{balance:undefined}); }}>Remove balance</button>
    </div>)}
  </Modal>;
}
