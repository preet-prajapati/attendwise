import {splitCell} from './templates';
import { PSM } from 'tesseract.js';
import { detectGrid, ignored, readDay, period, subjectText, asCsv, timeText, type Rect } from './grid';
import { localWorker } from './localOcr';

export type Position={row:number;first:number;last:number;check:boolean};
export type Scan={positions?:Position[];text:string;grid:boolean;notes:string[];effective?:string};

function canvas(w:number,h:number){
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  if(!ctx) throw Error('Cannot open image.');
  ctx.fillStyle='white';ctx.fillRect(0,0,w,h);
  return ctx;
}

export async function scan(file:File,progress:(n:number)=>void,signal:AbortSignal):Promise<Scan>{
  if(file.size>16*1024*1024) throw Error('Choose an image under 16 MB.');
  const image=await createImageBitmap(file);
  const ratio=Math.min(1,2600/image.width,2600/image.height);
  const w=Math.round(image.width*ratio),h=Math.round(image.height*ratio);
  const ctx=canvas(w,h);
  ctx.drawImage(image,0,0,w,h);
  image.close();
  const pixels=ctx.getImageData(0,0,w,h).data;
  const ink=new Uint8Array(w*h);
  for(let i=0;i<ink.length;i++) ink[i]=pixels[4*i+1]<190?1:0;
  const grid=detectGrid(ink,w,h);
  progress(.04);
  signal.throwIfAborted();
  const worker=await localWorker(n=>{if(!grid) progress(.1+n*.88);});
  try {
    signal.throwIfAborted();
    if(!grid){
      const result=await worker.recognize(ctx.canvas);
      return {text:result.data.text,grid:false,notes:['No ruled table detected. Check the text rows or crop to the grid and retry.']};
    }
    const notes:string[]=[];
    const widths=grid.headers.map(r=>r.right-r.left).sort((a,b)=>a-b);
    const typical=widths[Math.floor(widths.length/2)];
    let step=0;
    const total=grid.headers.length+grid.rows.reduce((n,r)=>n+1+r.cells.length,0);
    async function read(r:Rect,single=false){
      signal.throwIfAborted();
      const inset=Math.max(2,Math.round(w/850));
      const left=r.left+inset,right=r.right-inset,top=r.top+inset,bottom=r.bottom-inset;
      const width=right-left,height=bottom-top;
      let dark=0;
      for(let y=top;y<bottom;y++) for(let x=left;x<right;x++) dark+=ink[y*w+x];
      if(dark<Math.max(9,width*height*.0015)) return null;
      const k=Math.min(4,Math.max(1.25,1000/Math.max(width,height)));
      const out=canvas(Math.ceil(width*k)+32,Math.ceil(height*k)+32);
      out.imageSmoothingQuality='high';
      out.drawImage(ctx.canvas,left,top,width,height,16,16,width*k,height*k);
      await worker.setParameters({tessedit_pageseg_mode:single?PSM.SINGLE_LINE:PSM.SINGLE_BLOCK});
      const {data}=await worker.recognize(out.canvas);
      return {lines:data.text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean),confidence:data.confidence};
    }
    let effective:string|undefined;
    const headerY=grid.headers[0].top; // a date may appear above the table
    if(headerY>15){
      let titleEnd=headerY;
      for(let y=0;y<headerY;y++){
        let count=0;
        for(let x=0;x<w;x++) count+=ink[y*w+x];
        if(count>w*.56){titleEnd=y;break;}
      }
      const title=titleEnd>15?await read({top:0,left:0,right:w,bottom:titleEnd},true):null;
      const date=title?.lines.join(' ').match(/w\.?\s*e\.?\s*f\.?[\s:.-]*(\d{1,2})[-./](\d{1,2})[-./](20\d\d)/i);
      if(date){
        const iso=[date[3],date[2].padStart(2,'0'),date[1].padStart(2,'0')].join('-');
        const stamp=new Date(iso);
        if(Number.isFinite(+stamp)&&stamp.toISOString().startsWith(iso)) effective=iso;
      }
    }
    const times:Array<[number,number]|null>=[];
    let last=0;
    for(const col of grid.headers){
      progress(.1+.89*step++/total);
      if(col.right-col.left<typical*.36){times.push(null);continue;}
      const head=await read(col,true);
      let raw=head?.lines.join(' ')||'';
      let range=period(raw,last);
      if(!range && !ignored.test(raw)){
        const retry=await read(col);
        const alternative=retry?.lines.join(' ')||'';
        if(period(alternative,last)){raw=alternative;range=period(raw,last);}
      }
      times.push(range);
      if(range) last=range[1];
      else if(!ignored.test(raw)) notes.push('Check time column '+times.length+' ('+(raw||'unreadable')+').');
    }
    const result:string[]=[];
    const positions:Position[]=[];
    let uncertain=0;
    for(const [i,row] of grid.rows.entries()){
      progress(.1+.89*step++/total);
      const day=readDay((await read(row.day,true))?.lines[0]||'');
      if(!day) notes.push('Enter the weekday for row '+(i+1)+'.');
      for(const cell of row.cells){
        progress(.1+.89*step++/total);
        const block=await read(cell);
        if(!block) continue;
        for(const [first='',...detail] of splitCell(block.lines)){
        const name=subjectText(first);
        if(ignored.test(name)) continue;
        const valid=/[A-Za-z]/.test(name) && !/^\(|^(?:lab|l)-?\d+$/i.test(name);
        const start=times[cell.first],end=times[cell.last];
        const complete=times.slice(cell.first,cell.last+1).every(Boolean);
        const room=detail.map(s=>s.replace(/^\[(?=[a-z]+-\d+$)/i,'')).join(' ');
        if(block.confidence<65) uncertain++;
        positions.push({row:i,first:cell.first,last:cell.last,check:block.confidence<65});
        result.push(asCsv([day?String(day):'',start?timeText(start[0]):'',
          end && complete?timeText(end[1]):'',valid?name:'','',room]));
        }
      }
    }
    if(uncertain) notes.push('Check spelling carefully. '+uncertain+' cells had low OCR confidence.');
    if(!result.length) notes.push('No classes detected. Try a clear, straight screenshot.');
    return {text:result.join('\n'),grid:true,notes,effective,positions};
  } finally { await worker.terminate(); }
}
