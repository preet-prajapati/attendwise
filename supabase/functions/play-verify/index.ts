// Keep publisher credentials only in the Edge Function secret store.
import { GoogleAuth } from 'npm:google-auth-library@9.15.1';

const app = 'com.preetprajapati.attendwise';
const product = 'attendwise_pro';
const root = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/'+app+'/purchases/';
const headers = {
  'Access-Control-Allow-Origin':'https://localhost',
  'Access-Control-Allow-Headers':'content-type',
  'Access-Control-Allow-Methods':'POST, OPTIONS',
  'Cache-Control':'no-store',
};
const reply = (expires=0,status=200) => Response.json({expires},{status,headers});
Deno.serve(async req=>{
  if(req.method==='OPTIONS') return new Response(null,{headers});
  if(req.method!=='POST' || Number(req.headers.get('content-length'))>8192) return reply(0,400);
  try {
    const {token} = await req.json();
    if(typeof token!=='string' || !/^[A-Za-z0-9_.-]{10,4096}$/.test(token)) return reply(0,400);
    const auth = new GoogleAuth({
      credentials: JSON.parse(Deno.env.get('GOOGLE_PLAY_SERVICE_ACCOUNT')!),
      scopes:['https://www.googleapis.com/auth/androidpublisher'],
    });
    const options = {headers:{Authorization:'Bearer '+await auth.getAccessToken()}};
    const id = encodeURIComponent(token);
    const response = await fetch(root+'subscriptionsv2/tokens/'+id,options);
    if(response.status===404 || response.status===410) return reply();
    if(!response.ok) return reply(0,503);
    const purchase = await response.json();
    const valid = ['SUBSCRIPTION_STATE_ACTIVE','SUBSCRIPTION_STATE_IN_GRACE_PERIOD','SUBSCRIPTION_STATE_CANCELED'];
    const item = purchase.lineItems?.find((i:{productId:string})=>i.productId===product);
    const expiry = Date.parse(item?.expiryTime);
    if(!valid.includes(purchase.subscriptionState) || !(expiry>Date.now())) return reply();
    if(purchase.acknowledgementState==='ACKNOWLEDGEMENT_STATE_PENDING'){
      const ack = await fetch(root+'subscriptions/'+product+'/tokens/'+id+':acknowledge',
        {method:'POST',headers:{...options.headers,'Content-Type':'application/json'},body:'{}'});
      if(!ack.ok) return reply(0,503);
    }
    return reply(expiry);
  } catch { return reply(0,503); }
});
