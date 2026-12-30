interface Subscription {
  subscriptionState?:string;
  lineItems?:Array<{productId?:string;expiryTime?:string;offerDetails?:{basePlanId?:string}}>;
}
export function expiryFor(purchase:Subscription,product:string,now=Date.now()){
  const valid=['SUBSCRIPTION_STATE_ACTIVE','SUBSCRIPTION_STATE_IN_GRACE_PERIOD','SUBSCRIPTION_STATE_CANCELED'];
  if(!valid.includes(purchase.subscriptionState||''))return 0;
  let expiry=0;
  for(const item of purchase.lineItems||[]){
    if(item.productId!==product || !['monthly','annual'].includes(item.offerDetails?.basePlanId||'')) continue;
    const end=Date.parse(item.expiryTime||'');
    if(end>now && end>expiry) expiry=end;
  }
  return expiry;
}
