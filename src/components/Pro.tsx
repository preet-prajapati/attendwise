import { useState, useEffect } from 'react';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

interface Play {
  restore(): Promise<{token?:string;pending?:boolean}>;
  offer(opts:{buy:boolean;price?:string}):Promise<{price:string}>;
  addListener(event:'changed',fn:(e:{code:number})=>void):Promise<PluginListenerHandle>;
}
const play = registerPlugin<Play>('PlaySubscriptions');
const endpoint = import.meta.env.VITE_PLAY_VERIFY_URL || '';
export const billingEnabled = Capacitor.getPlatform()==='android' && /^https:\/\/[a-z0-9-]+\.supabase\.co\/functions\/v1\/play-verify$/.test(endpoint);
const key = 'attendwise.pro.until';
const active = () => !billingEnabled || Number(localStorage.getItem(key))>Date.now();
export function usePro() {
  const [value,setValue] = useState(active);
  useEffect(()=>{
    const refresh = ()=>setValue(active());
    window.addEventListener('pro-update',refresh);
    const timer = setInterval(refresh,60000);
    return ()=> { clearInterval(timer); window.removeEventListener('pro-update',refresh); };
  },[]);
  return value;
}

async function restore() {
  const {token,pending} = await play.restore();
  let until = 0;
  if(token) {
    const res = await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({token}),redirect:'error',signal:AbortSignal.timeout(15000)});
    if(!res.ok) throw Error('Verification unavailable. Try Restore again.');
    const {expires} = await res.json();
    if(!Number.isFinite(expires)) throw Error('Verification failed.');
    until = Math.min(expires,Date.now()+86400000);
  }
  localStorage.setItem(key,String(until));
  window.dispatchEvent(new Event('pro-update'));
  return pending ? 'Payment pending. Google Play will confirm when complete.' :
    active() ? 'Pro is active.' : 'No active subscription found.';
}
export function BillingSync() {
  useEffect(()=>{
    if(!billingEnabled) return;
    const sync = () => { if(!document.hidden) void restore().catch(()=>undefined); };
    const listener = play.addListener('changed',event=>{
      if(event.code===0 || event.code===7) sync();
      window.dispatchEvent(new CustomEvent('play-result',{detail:event.code}));
    });
    sync();
    document.addEventListener('visibilitychange',sync);
    return ()=>{ void listener.then(l=>l.remove()); document.removeEventListener('visibilitychange',sync); };
  },[]);
  return null;
}
export function Pro() {
  const pro = usePro();
  const [price,setPrice] = useState('');
  const [msg,show] = useState('');
  const [busy,setBusy] = useState(false);
  useEffect(()=>{
    if(!billingEnabled) return;
    const changed = (e:Event)=>{
      const code = (e as CustomEvent).detail;
      show(code===1 ? 'Purchase cancelled.' : code===0 ? 'Check your plan status or restore your purchase.' : 'Purchase could not be completed.');
    };
    window.addEventListener('play-result',changed);
    void play.offer({buy:false}).then(r=>setPrice(r.price)).catch(e=>show(e.message));
    return ()=>window.removeEventListener('play-result',changed);
  },[]);
  if(!billingEnabled) return null;
  async function start(buy:boolean) {
    setBusy(true);
    try {
      if(buy) await play.offer({buy,price});
      else show(await restore());
    } catch(e) { show((e as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="card">
    <h2>AttendWise Pro {pro?'· Active':''}</h2>
    <p>Plan multi-day leave and recurring Saturdays, compare alternative dates and use premium themes. Core tracking stays free.</p>
    {!pro && price && <>
      <p>{price} per year. Renews automatically until cancelled in Google Play.</p>
      <button className="btn primary" disabled={busy} onClick={()=>void start(true)}>Subscribe for {price} / year</button>
    </>}
    <button className="btn" disabled={busy} onClick={()=>void start(false)}>Restore purchases</button>
    <p><a href="https://play.google.com/store/account/subscriptions?sku=attendwise_pro&amp;package=com.preetprajapati.attendwise">Manage or cancel in Google Play</a></p>
    <p role="status">{msg}</p>
  </section>;
}
