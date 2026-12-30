import { parseDay,parseTime } from './csvImport';

export interface Rect { left:number; right:number; top:number; bottom:number }
export interface Cell extends Rect { first:number; last:number }
export interface DayRow { day:Rect; cells:Cell[] }
export interface Grid { headers:Rect[]; rows:DayRow[] }

// Collapse thick and anti-aliased rules into single centre lines.
function centres(points:number[]){
  const result:number[]=[];
  for(let i=0;i<points.length;i++){
    const start=points[i];
    while(i+1<points.length && points[i+1]-points[i]<=2) i++;
    result.push(Math.round((start+points[i])/2));
  }
  return result;
}

export function detectGrid(ink:Uint8Array,w:number,h:number):Grid|null {
  const lines:number[]=[];
  for(let y=0;y<h;y++){
    let count=0;
    for(let x=0;x<w;x++) count+=ink[y*w+x];
    if(count>w*.56) lines.push(y);
  }
  const ys=centres(lines);
  if(ys.length<4 || ys.length>20) return null;
  const bands=ys.slice(1).map((bottom,i)=>{
    const top=ys[i],xs:number[]=[];
    if(bottom-top>=12) for(let x=0;x<w;x++){
      let count=0;
      for(let y=top+1;y<bottom;y++) count+=ink[y*w+x];
      if(count>=(bottom-top-1)*.88) xs.push(x);
    }
    return {top,bottom,x:centres(xs)};
  });
  const index=bands.slice(0,-2).reduce((best,b,i)=>b.x.length>bands[best].x.length?i:best,0);
  const {top,bottom,x}=bands[index];
  if(x.length<4 || x.length>24 || x[x.length-1]-x[0]<w*.55) return null;
  const widths=x.slice(2).map((v,i)=>v-x[i+1]).sort((a,b)=>a-b);
  const typical=widths[Math.floor(widths.length/2)];
  const headers=x.slice(2).map((right,i)=>({left:x[i+1],right,top,bottom}));
  const rows:DayRow[]=[];
  for(const band of bands.slice(index+1)){
    const boundary=(pos:number)=>band.x.some(v=>Math.abs(v-pos)<=Math.max(3,w*.003));
    if(!boundary(x[1]) || band.bottom-band.top<14) continue;
    const span={top:band.top,bottom:band.bottom};
    const day={...span,left:x[0],right:x[1]};
    const cells:Cell[]=[];
    // Follow rules within this weekday only. A missing internal rule joins
    // adjacent periods. Narrow recess strips never contribute a class.
    for(let i=0;i<headers.length;i++){
      const first=i,left=headers[i].left;
      if(headers[i].right-left<typical*.36) continue;
      while(i+1<headers.length && !boundary(headers[i].right) &&
        headers[i+1].right-headers[i+1].left>=typical*.36) i++;
      cells.push({...span,left,right:headers[i].right,first,last:i});
    }
    rows.push({day,cells});
  }
  return rows.length>=2 && rows.length<=9?{headers,rows}:null;
}

export function readDay(raw:string) {
  const letters=raw.toLowerCase().replace(/[^a-z]/g,'');
  return parseDay(letters) ?? (letters.length>3 && letters.length<=10?parseDay(letters.slice(0,3)):null);
}

export function period(raw:string,previous=0):[number,number]|null{
  const text=raw.toLowerCase().replace(/[oO](?=\d[.:,])|(?<=[.:,\d])o(?=\d|\b)/g,'0')
    .replace(/(\d{1,2})\s*([ap])\.?m\b/g,(match,h,a,index,source)=>source[index-1] && /[.:,\d]/.test(source[index-1])?match:h+':00'+a+'m')
    .replace(/([0-9])[.,:]\s*([0-9]{2})/g,'$1:$2')
    .replace(/([ap])\.?\s*m\.?/g,'$1m');
  const matches=[...text.matchAll(/(\d{1,2}):(\d{2})\s*([ap]m)?/g)];
  if(matches.length!==2) return null;
  const pair:number[]=[];
  for(const [,hour,min,ampm] of matches){
    if(ampm && (+hour>12 || +hour===0)) return null;
    let v=parseTime(hour+':'+min+(ampm||''));
    if(v===null) return null;
    if(!ampm && v<720 && (v<previous || (pair.length && v===previous))) v+=720;
    if(v<previous) return null;
    pair.push(v); previous=v;
  }
  const [start,end]=pair;
  return end>start && end-start<=360?[start,end]:null;
}

export function subjectText(raw:string){
  return raw.trim().replace(/^[|_]+|[|_]+$/g,'').trim().replace(/\s*[-–—]\s*/g,'-')
    .replace(/^lot(?=-lab$|$)/i,'IoT').replace(/^iot$/i,'IoT');
}
export const ignored=/^(?:lunch|break|recess|free|lunch break|tea break|library break|[-–—]+)$/i;
export const timeText=(n:number)=>[Math.floor(n/60),n%60].map(v=>String(v).padStart(2,'0')).join(':');
export const asCsv=(cols:string[])=>cols.map(s=>'"'+s.replace(/"/g,'""')+'"').join(',');
