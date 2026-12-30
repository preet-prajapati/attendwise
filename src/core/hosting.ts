// Only public client credentials belong in a frontend build.
export function cloudConfig(origin:string,key:string){
  try{
    const url=new URL(origin);
    if(url.protocol!=='https:' || url.username || url.password || url.href!==url.origin+'/')return null;
    if(!/^sb_publishable_[\w-]+$/.test(key)){
      // Self-hosted gateways may still use an anon JWT. This only checks the
      // configuration format. The gateway verifies credentials on each request.
      const parts=key.split('.');
      if(parts.length!==3 || JSON.parse(atob(parts[1].replace(/-/g,'+').replace(/_/g,'/'))).role!=='anon')return null;
    }
    return {url:url.origin,key};
  }catch{return null;}
}

export function classLink(base:string,payload:string){
  const site=new URL(base);
  if(site.protocol!=='https:' || site.username || site.password || site.search || site.hash)
    throw Error('Configure an HTTPS class site without credentials, query or fragment.');
  site.hash='/join/'+payload;
  return site.href;
}
