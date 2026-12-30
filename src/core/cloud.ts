import { type ProfileData } from './db';
import { db,loadProfileData } from './db';
import { reconcile } from './markSync';
import { buildBackup,type BackupFile } from './export';

const url = import.meta.env.VITE_SUPABASE_URL || '';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
export const cloud = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) && key.startsWith('sb_publishable_');
let token = '';
export const signedIn = () => !!token;
export function signOut(){ token=''; stopAuto(); }
async function request(path:string,method:string,body?:object,publicRequest=false) {
  if(!cloud || (!publicRequest && !token)) throw Error('Sign in from Profile first.');
  const response = await fetch(url+path,{method,cache:'no-store',redirect:'error',
    headers:{apikey:key,'Content-Type':'application/json',
      ...(publicRequest ? {} : {Authorization:'Bearer '+token,Prefer:'return=representation'})},
    body:body ? JSON.stringify(body) : undefined,signal:AbortSignal.timeout(20000)});
  if(response.status===401) signOut();
  if(!response.ok) throw Error(response.status===409?'Backup changed on another device. Refresh first.':'Request failed. Check access and retry.');
  const result = await response.text();
  return result ? JSON.parse(result) : null;
}
export async function sendCode(email:string){
  await request('/auth/v1/otp','POST',{email,create_user:false},true);
}
export async function verify(email:string,code:string) {
  const result = await request('/auth/v1/verify','POST',{email,token:code,type:'email'},true);
  if(!result.access_token) throw Error('Invalid email code.');
  token=result.access_token;
}
const channel = '/rest/v1/attendwise_classes';
export async function publish(snapshot:string) {
  const [row] = await request(channel+'?select=code','GET');
  const result = await request(row?channel+'?code=eq.'+row.code:channel,row?'PATCH':'POST',{snapshot});
  return result[0].code as string;
}
export async function unpublish() { await request(channel+'?code=not.is.null','DELETE'); }
export async function readChannel(invite:string):Promise<string> {
  const result = await request('/rest/v1/rpc/attendwise_schedule','POST',{invite},true);
  if(!result) throw Error('Class not found.');
  return result;
}

function base64(bytes:Uint8Array) {
  let chars='';
  for(let i=0;i<bytes.length;i+=8192) chars+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(chars);
}
function decode(value:string) {return Uint8Array.from(atob(value),c=>c.charCodeAt(0));}
async function secret(pass:string,salt:Uint8Array<ArrayBuffer>) {
  if(pass.length<12) throw Error('Use a passphrase of at least 12 characters.');
  const k = await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},k,
    {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function seal(text:string,pass:string){
  const salt=crypto.getRandomValues(new Uint8Array(16)), iv=crypto.getRandomValues(new Uint8Array(12));
  const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv},await secret(pass,salt),new TextEncoder().encode(text));
  return ['v1',base64(salt),base64(iv),base64(new Uint8Array(bytes))].join('.');
}
export async function openBackup(payload:string,pass:string){
  const [v,salt,iv,data] = payload.split('.');
  if(v!=='v1') throw Error('Unknown backup format.');
  const bytes = await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(iv)},await secret(pass,decode(salt)),decode(data));
  return new TextDecoder().decode(bytes);
}
const table='/rest/v1/attendwise_backups';
export interface Remote {revision:string;saved_at:string;payload:string}
export async function latest():Promise<Remote|null> {
  return (await request(table,'GET'))[0] ?? null;
}
export async function upload(profile:ProfileData,pass:string,previous:Remote|null):Promise<Remote>{
  return saveSnapshot(buildBackup(profile),pass,previous);
}
async function saveSnapshot(snapshot:BackupFile,pass:string,previous:Remote|null,valid=()=>true):Promise<Remote>{
  const payload = await seal(JSON.stringify(snapshot),pass);
  if(!valid()) throw Error('Sync stopped.');
  const [updated] = await request(table+(previous?'?revision=eq.'+previous.revision:''),
    previous?'PATCH':'POST',{revision:crypto.randomUUID(),payload,saved_at:new Date().toISOString()});
  if(!updated) throw Error('Remote backup changed. Refresh before saving.');
  return updated;
}
export async function erase(remote:Remote){
  stopAuto();
  await request(table+'?revision=eq.'+remote.revision,'DELETE');
}
let auto:{pid:string;pass:string;remote:Remote}|undefined;
let timer:number|undefined;
export function stopAuto(){
  window.clearTimeout(timer);auto=undefined;
  window.clearTimeout(poll);session=undefined;
  window.dispatchEvent(new Event('sync-state'));
}
export function isAuto(){return !!auto||!!session;}
export function enableAuto(pid:string,pass:string,remote:Remote){auto={pid,pass,remote};}
export function scheduleBackup(data:ProfileData|null){
  window.clearTimeout(timer);
  if(session){
    if(data?.profile.id!==session.pid) stopAuto();
    else if(!session.busy) queueSync(session,4000);
    return;
  }
  const job = auto;
  if(!data || !job || data.profile.id!==job.pid){stopAuto();return;}
  timer = window.setTimeout(async()=>{
    try {
      if(!navigator.onLine){scheduleBackup(data);return;}
      job.remote = await saveSnapshot(buildBackup(data),job.pass,job.remote,()=>auto===job);
      if(auto!==job)return;
      window.dispatchEvent(new Event('backup-saved'));
    } catch {
      if(auto!==job)return;
      stopAuto();
      window.alert('Auto-backup paused. Local records are safe. Check cloud status in Profile.');
    }
  },4000);
}

type Session={pid:string;pass:string;reload:()=>Promise<void>;base?:Map<string,string>;busy:boolean};
let session:Session|undefined;
let poll:number|undefined;
export function syncing(){return !!session;}
export function startSync(pid:string,pass:string,reload:()=>Promise<void>){
  stopAuto();
  session={pid,pass,reload,busy:false};
  queueSync(session,0);
  window.dispatchEvent(new Event('sync-state'));
}
function queueSync(job:Session,delay:number){
  window.clearTimeout(poll);
  poll=window.setTimeout(()=>void syncMarks(job),delay);
}
async function syncMarks(job:Session){
  if(job!==session || job.busy)return;
  if(!navigator.onLine || document.hidden){queueSync(job,10000);return;}
  job.busy=true;
  try{
    const remote=await latest();
    if(!remote) throw Error('Cloud copy missing.');
    const snapshot:BackupFile=JSON.parse(await openBackup(remote.payload,job.pass));
    if(snapshot.app!=='attendwise'||snapshot.version!==1)throw Error('Unsupported cloud copy.');
    if(session!==job)return;
    const {incoming,outgoing}=await db.transaction('rw',db.tables,async()=>{
      const local=buildBackup(await loadProfileData(job.pid));
      const incoming=reconcile(local,snapshot,job.base);
      const outgoing=reconcile(snapshot,local,job.base);
      if(session!==job)throw Error('Stopped.');
      if(incoming.writes.length) await db.records.bulkPut(incoming.writes);
      return {incoming,outgoing};
    });
    if(session!==job)return;
    if(incoming.writes.length) await job.reload();
    if(outgoing.writes.length){
      const rows=new Map(snapshot.records.map(r=>[r.id,r]));
      for(const row of outgoing.writes) rows.set(row.id,row);
      await saveSnapshot({...snapshot,exportedAt:new Date().toISOString(),records:[...rows.values()]},
        job.pass,remote,()=>session===job);
    }
    if(session!==job)return;
    job.base=incoming.values;
    window.dispatchEvent(new Event('backup-saved'));
    queueSync(job,30000);
  }catch(e){
    if(session!==job)return;
    if(e instanceof TypeError || (e instanceof DOMException && e.name==='TimeoutError')){
      queueSync(job,30000);return;
    }
    stopAuto();
    window.alert('Attendance sync paused. '+(e as Error).message);
  }finally{job.busy=false;}
}
