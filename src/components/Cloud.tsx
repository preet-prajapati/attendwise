import { useEffect,useState } from 'react';
import { useApp } from '../state';
import { usePro } from './Pro';
import { importBackup } from '../core/export';
import { restoreBackup } from '../core/restore';
import * as service from '../core/cloud';

export function Cloud() {
  const {data,reload} = useApp();
  const pro = usePro();
  const [email,setEmail] = useState('');
  const [otp,setOtp] = useState('');
  const [pass,setPass] = useState('');
  const [msg,setMsg] = useState('');
  const [busy,setBusy] = useState(false);
  const [automatic,toggle] = useState(service.isAuto);
  const [remote,setRemote] = useState<service.Remote|null|undefined>();
  const refresh = async()=>setRemote(await service.latest());
  useEffect(()=>{
    const update=()=>void refresh().catch(()=>setMsg('Refresh the cloud connection.'));
    if(service.signedIn()) update();
    window.addEventListener('backup-saved',update);
    return ()=>window.removeEventListener('backup-saved',update);
  },[]);
  if(!data || !service.cloud) return null;
  async function run(task:()=>Promise<string>) {
    setBusy(true);
    try { setMsg(await task()); }
    catch(e){setMsg((e as Error).message);}
    finally{setBusy(false);}
  }
  return <section className="card">
    <h2>Cloud connection</h2>
    <p>Optional, invitation only. Use your email to publish class updates or move a backup between devices. Sign-in expires when the session ends.</p>
    <fieldset disabled={busy} style={{border:0,padding:0,minWidth:0}}>
      {!service.signedIn() ? <>
        <label className="field"><span>Invited email</span><input type="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
        <button className="btn" onClick={()=>void run(async()=>{await service.sendCode(email.trim());return 'Check your email for a code.';})}>Send code</button>
        <label className="field mt"><span>Email code</span><input autoComplete="one-time-code" value={otp} onChange={e=>setOtp(e.target.value)}/></label>
        <button className="btn" onClick={()=>void run(async()=>{await service.verify(email.trim(),otp.trim());setOtp('');await refresh();return 'Connected.';})}>Connect</button>
      </> : <>
        <div className="btn-row">
          <button className="btn" onClick={()=>{service.signOut();setPass('');setRemote(undefined);toggle(false);setMsg('Disconnected.');}}>Disconnect</button>
          <button className="btn" onClick={()=>void run(async()=>{await refresh();return 'Refreshed.';})}>Refresh</button>
          <button className="btn" onClick={()=>{if(confirm('Revoke the published class code?')) void run(async()=>{await service.unpublish();return 'Class unpublished.';});}}>Unpublish class</button>
        </div>
        <h3 className="mt">Encrypted backup</h3>
        <p>One snapshot per account. Restore creates a separate profile. Save your passphrase somewhere safe. We cannot recover it.</p>
        <p>{remote ? 'Saved '+new Date(remote.saved_at).toLocaleString() : 'No snapshot loaded.'}</p>
        <label className="field"><span>Backup passphrase (12+ characters)</span><input type="password" autoComplete="off" value={pass} onChange={e=>setPass(e.target.value)}/></label>
        <div className="btn-row">
          {pro && <button className="btn primary" disabled={remote===undefined || pass.length<12 || service.isAuto()} onClick={()=>{
            if(remote===undefined) return;
            if(remote && !confirm('Replace the current remote snapshot with this profile?')) return;
            void run(async()=>{
              if(remote) await service.openBackup(remote.payload,pass);
              const saved=await service.upload(data,pass,remote);
              setRemote(saved);
              if(automatic) service.enableAuto(data.profile.id,pass,saved);
              setPass('');return 'Encrypted backup saved.';
            });
          }}>Back up this profile</button>}
          {remote && <>
            <button className="btn" onClick={()=>void run(async()=>{
              const result = await importBackup(await service.openBackup(remote.payload,pass),restoreBackup);
              if(!result.ok) throw Error(result.error);
              await reload();setPass('');return 'Restored. Switch profiles below.';
            })}>Restore as new profile</button>
            <button className="btn danger" onClick={()=>{if(confirm('Delete your encrypted cloud snapshot?')) void run(async()=>{
              await service.erase(remote);await refresh();toggle(false);return 'Cloud status refreshed.';
            });}}>Delete cloud copy</button>
          </>}
        </div>
        {service.isAuto() ? <button className="btn" onClick={()=>{service.stopAuto();toggle(false);}}>Stop auto-backup</button> :
          pro && <label className="checkbox-row"><input type="checkbox" checked={automatic} onChange={e=>toggle(e.target.checked)}/>After my next backup, save changes while this profile stays open and connected</label>}
      </>}
    </fieldset>
    <p role="status">{busy?'Working…':msg}</p>
  </section>;
}
