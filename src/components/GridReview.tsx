import { useState } from 'react';
import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import { parseCsvLines, type CsvRow } from '../core/csvImport';
import { asCsv } from '../core/grid';
import { weekdayName } from '../core/calendar';
import type { Weekday } from '../core/types';
import type { Position } from '../core/scan';

export function GridReview({text,rows,positions,change}:{
  text:string;rows:CsvRow[];positions:Position[];
  change:(text:string,positions:Position[])=>void;
}){
  const [shared,setShared]=useState(true);
  const [newId,setNewId]=useState<number>();
  const lines=parseCsvLines(text);
  function edit(i:number,col:number,value:string){
    const pos=positions[i];
    change(lines.map((fields,j)=>{
      const other=positions[j];
      if(i===j || (shared && pos && other && (
        (col===0 && pos.row===other.row) ||
        (col===1 && pos.first===other.first) ||
        (col===2 && pos.last===other.last)
      ))) fields[col]=value;
      return asCsv(fields);
    }).join('\n'),positions);
  }
  return <section className="grid-review">
    <button className="btn small" type="button" onClick={()=>{
      const seen=new Set<string>();
      const keep=lines.map(fields=>{
        const key=JSON.stringify(fields.map(v=>v.trim().toLowerCase()));
        const unique=!seen.has(key);seen.add(key);return unique;
      });
      change(lines.filter((_,i)=>keep[i]).map(asCsv).join('\n'),positions.filter((_,i)=>keep[i]));
    }}>Remove duplicate rows</button>
    <label className="checkbox-row small">
      <input type="checkbox" checked={shared} onChange={e=>setShared(e.target.checked)}/>
      Apply weekday and time corrections to all cells sharing that heading
    </label>
    <div className="grid-list">
      {rows.map((r,i)=>{
        const fields=lines[i];
        const p=positions[i];
        return <details open={p?.row===newId && newId!==undefined?true:undefined} key={p?p.row+'-'+p.first+'-'+i:i}>
          <summary>
            <span>{r.dayOfWeek?weekdayName(r.dayOfWeek).slice(0,3):'Day?'} · {fields[1]||'?'}–{fields[2]||'?'}</span>
            <b>{fields[3]||'Subject?'}</b><ChevronDown size={16}/>
            {r.error?<small className="defaulter">{r.error}</small>:p?.check?<small className="warning">Check spelling · {fields[5]}</small>:<small>{fields[5]}</small>}
          </summary>
          <label className="field"><span>Day</span>
            <select value={fields[0]} onChange={e=>edit(i,0,e.target.value)}>
              <option value="">Choose weekday</option>
              {[1,2,3,4,5,6,7].map(d=><option key={d} value={d}>{weekdayName(d as Weekday)}</option>)}
            </select>
          </label>
          <div style={{display:'flex',gap:8}}>
            {[1,2].map(col=><label className="field" key={col} style={{flex:1,minWidth:0}}><span>{col===1?'Start':'End'}</span>
              <input type="time" value={fields[col]} onChange={e=>edit(i,col,e.target.value)}/>
            </label>)}
          </div>
          {[3,5].map(col=><label key={col} className="field"><span>{col===3?'Subject':'Room and faculty'}</span>
            <input value={fields[col]} onChange={e=>edit(i,col,e.target.value)}/>
          </label>)}
          <button className="btn small danger" onClick={()=>change(lines.filter((_,j)=>j!==i).map(asCsv).join('\n'),positions.filter((_,j)=>j!==i))}>
            <Trash2 size={14}/>Remove slot
          </button>
        </details>;
      })}
    </div>
    <button className="btn small mt" onClick={()=>{
      const id=Math.min(0,...positions.map(p=>p.row))-1;
      setNewId(id);
      const added=asCsv(['1','','','','','']);
      change(text?added+'\n'+text:added,[{row:id,first:id,last:id,check:false},...positions]);
    }}><Plus size={15}/>Add missing class</button>
  </section>;
}
