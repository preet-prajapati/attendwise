import { classLink } from '../core/hosting';
import { download } from '../core/export';
import { QrCode } from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../state';
import { cloud,publish,readChannel,signedIn } from '../core/cloud';
import { uid,fmtMin } from '../core/types';
import { weekdayName } from '../core/calendar';
import { makeSchedule,encodeSchedule,decodeSchedule,joinSchedule,type Schedule } from '../core/sharing';
import { Modal } from './ui';

export function ClassShare() {
  const { data,reload } = useApp();
  const incoming = location.hash.startsWith('#/join/') ? location.hash.slice(7) : '';
  const [open,setOpen] = useState(!!incoming);
  const [code,setCode] = useState(incoming);
  const [link,setLink] = useState('');
  const [file,setFile]=useState('');
  const [qr,setQr] = useState('');
  const [preview,setPreview] = useState<Schedule|null>(null);
  const [msg,setMsg] = useState('');
  const [busy,setBusy] = useState(false);
  if(!data) return null;
  const pid = data.profile.id;
  const close = () => {
    if(busy) return;
    setOpen(false); setMsg(''); setPreview(null); setLink(''); setFile(''); setQr(''); setCode('');
    if(incoming) location.hash='#/timetable';
  };
  const create = async (online=false) => {
    setMsg(''); setBusy(true);
    try {
      const key = 'attendwise.group.'+pid;
      const group = localStorage.getItem(key) || uid();
      localStorage.setItem(key,group);
      const snapshot = makeSchedule(data,group);
      const encoded = encodeSchedule(snapshot);
      decodeSchedule(encoded);
      const payload = online ? await publish(encoded) : encoded;
      const url = classLink(import.meta.env.VITE_CLASS_SITE || 'https://preet-prajapati.github.io/attendwise/',payload);
      setQr('');
      setFile(encoded);
      setLink(url);
      if(url.length<2100) setQr(await (await import('qrcode')).toDataURL(url,{width:480,margin:4}));
      else setMsg('Use the link for this large schedule.');
    } catch(e) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  };
  const join = async () => {
    if(!preview) return;
    setBusy(true);
    try {
      await joinSchedule(pid,preview);
      await reload();
      close();
    } catch(e) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  };
  return <>
    <button className="btn small" onClick={()=>setOpen(true)}><QrCode size={16}/>Join or share class</button>
    {open && <Modal title="Class timetable" onClose={close}>
      <p>Share subject names, codes, dates, times, room labels, calendar closures and cancellations. Check labels for private information first. Anyone with the link can read it.</p>
      <button disabled={busy} className="btn" onClick={()=>void create()}>Create link and QR</button>
      {cloud && signedIn() && <button className="btn" disabled={busy} onClick={()=>void create(true)}>Publish or update my class code</button>}
      {link && <>
        {qr && <img style={{width:'100%',maxWidth:310,display:'block'}} alt="Scan to open class schedule" src={qr}/>}
        <button className="btn" disabled={busy} onClick={()=>download('AttendWise-class.aw2.txt',file,'text/plain')}>Save or share offline file</button>
        <textarea readOnly aria-label="Class link" value={link} onFocus={e=>e.target.select()}/>
        <button className="btn" onClick={()=>void navigator.clipboard?.writeText(link).then(()=>setMsg('Copied.')).catch(()=>setMsg('Select the link and copy it.'))}>Copy link</button>
        {typeof navigator.share === 'function' && <button className="btn" onClick={()=>void navigator.share({title:'AttendWise schedule',url:link}).catch(()=>{})}>Share</button>}
        <p className="hint">For offline snapshots, send a fresh link after changes. For published codes, reopen the same link to review updates.</p>
      </>}
      <label className="field mt"><span>Open an offline class file</span>
        <input type="file" accept=".txt,.aw2,text/plain" disabled={busy} onChange={async e=>{
          const f=e.target.files?.[0];e.target.value='';
          if(!f) return;
          setBusy(true);setPreview(null);setCode('');
          try{
            if(f.size>20000) throw Error();
            const text=await f.text();
            setPreview(decodeSchedule(text));setCode(text);setMsg('');
          }catch{setMsg('Choose an AttendWise class file under 20 KB.')}
          finally{setBusy(false)}
        }}/>
      </label>
      <label className="field mt"><span>Join using a link or AW2 code</span>
        <textarea disabled={busy} value={code} onChange={e=>{setCode(e.target.value);setPreview(null);}}/>
      </label>
      <button className="btn" disabled={!code || busy} onClick={async()=>{
        setBusy(true);
        try {
          const invite=code.trim().split('#/join/').pop()!;
          const snapshot = cloud && /^[0-9a-f-]{36}$/i.test(invite) ? await readChannel(invite) : code;
          setPreview(decodeSchedule(snapshot)); setMsg('');
        }
        catch { setPreview(null);setMsg('Invalid schedule. Ask for a fresh link.'); }
        finally { setBusy(false); }
      }}>Preview schedule</button>
      {preview && <>
        <p>{preview.slots.length} slots · {preview.events.length} events · {preview.cancelled.length} cancellations</p>
        {preview.slots.map(([name,code,d,start,end,from,to,room],i)=><p className="small" key={i}>{weekdayName(d)} · {fmtMin(start)}–{fmtMin(end)} · {name} {code} {room} · {from}–{to||'ongoing'}</p>)}
        {preview.events.map(([date,kind],i)=><p key={i}>{date} · {kind}</p>)}
        {preview.cancelled.map(([date,name,a,b],i)=><p key={i}>Cancelled · {date} {name || 'All subjects'} {fmtMin(a)}–{fmtMin(b)}</p>)}
        <p>Apply from today. Replaces this group’s future schedule. Closures affect your whole profile. Personal marks stay saved.</p>
        <button className="btn primary" disabled={busy} onClick={()=>void join()}>Apply schedule</button>
      </>}
      {msg && <p role="status">{msg}</p>}
    </Modal>}
  </>;
}
