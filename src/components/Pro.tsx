import { useState, useEffect } from 'react';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

type Plan='monthly'|'annual';
const plans:Plan[]=['monthly','annual'];
interface Play {
  restore(): Promise<{token?:string;pending?:boolean}>;
  offer(opts:{buy:boolean;plan:Plan;price?:string}):Promise<{price:string}>;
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

let generation=0;
async function restore() {
  const request=++generation;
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
  if(request!==generation)return 'Checking latest purchase…';
  localStorage.setItem(key,String(until));
  window.dispatchEvent(new Event('pro-update'));
  return pending ? 'Payment pending. Google Play will confirm when complete.' :
    active() ? 'Pro is active.' : 'No active subscription found.';
}
export function BillingSync() {
  useEffect(()=>{
    if(!billingEnabled) return;
    const sync = () => { if(!document.hidden) void restore().catch(()=>undefined); };
    window.addEventListener('online',sync);
    const retry=window.setInterval(sync,3600000);
    const listener = play.addListener('changed',event=>{
      if(event.code===0 || event.code===7) sync();
      window.dispatchEvent(new CustomEvent('play-result',{detail:event.code}));
    });
    sync();
    document.addEventListener('visibilitychange',sync);
    return ()=>{ window.clearInterval(retry);window.removeEventListener('online',sync);void listener.then(l=>l.remove()); document.removeEventListener('visibilitychange',sync); };
  },[]);
  return null;
}
export function Pro() {
  const pro = usePro();
  const [prices,setPrices]=useState<Partial<Record<Plan,string>>>({});
  const [attempt,retry]=useState(0);
  const [msg,show] = useState('');
  const [busy,setBusy] = useState(false);
  useEffect(()=>{
    if(!billingEnabled) return;
    const changed = (e:Event)=>{
      const code = (e as CustomEvent).detail;
      show(code===1 ? 'Purchase cancelled.' : code===0 ? 'Check your plan status or restore your purchase.' : 'Purchase could not be completed.');
    };
    window.addEventListener('play-result',changed);
    let disposed=false;
    void (async()=>{
      const available:Partial<Record<Plan,string>>={};
      for(const plan of plans){
        if(disposed)return;
        try{available[plan]=(await play.offer({buy:false,plan})).price;}catch{ /* A base plan may be unavailable in this region. */ }
      }
      if(disposed)return;
      setPrices(available);
      if(!Object.keys(available).length)show('Plans unavailable. Check Google Play and retry.');
    })();
    return ()=>{disposed=true;window.removeEventListener('play-result',changed);};
  },[attempt]);
  if(!billingEnabled) return null;
  async function start(plan?:Plan) {
    setBusy(true);
    try {
      if(plan) await play.offer({buy:true,plan,price:prices[plan]});
      else show(await restore());
    } catch(e) { show((e as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="card">
    <h2>AttendWise Pro {pro?'· Active':''}</h2>
    <p>Plan multi-day leave and recurring Saturdays, compare alternative dates and use premium themes. Configured cloud accounts also get backup and attendance sync. Core tracking stays free.</p>
    {!pro && <>
      <p>Each plan renews automatically at the displayed price until cancelled in Google Play.</p>
      {plans.map(plan=>prices[plan] && <div key={plan} className="lesson">
        <strong>{plan==='monthly'?'Monthly':'Annual'}</strong>
        <button className="btn primary" disabled={busy} onClick={()=>void start(plan)}>
          Subscribe · {prices[plan]} / {plan==='monthly'?'month':'year'}
        </button>
      </div>)}
      <button className="btn small" disabled={busy} onClick={()=>{show('');retry(attempt+1)}}>Refresh plans</button>
    </>}
    <button className="btn" disabled={busy} onClick={()=>void start()}>Restore purchases</button>
    <p><a href="https://play.google.com/store/account/subscriptions?sku=attendwise_pro&amp;package=com.preetprajapati.attendwise">Manage or cancel in Google Play</a></p>
    <p role="status">{msg}</p>
  </section>;
}
