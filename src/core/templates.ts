import type {CsvRow,SubjectForMatch} from './csvImport';

// Fictional examples. Slot lengths come from each row, including merged labs.
export const templates=[
  {name:'Integrated computing · split labs',csv:`Mon,09:00,10:00,Algorithms
Mon,10:00,11:00,Networks
Mon,11:15,13:15,A1: Networks Lab,,Lab 3
Mon,11:15,13:15,A2: Algorithms Lab,,Lab 4
Tue,09:00,10:00,Data Science
Tue,10:00,11:00,Networks
Wed,09:00,10:00,Algorithms
Wed,11:15,13:15,A1: Algorithms Lab,,Lab 4
Wed,11:15,13:15,A2: Networks Lab,,Lab 3
Thu,09:00,10:00,Data Science
Thu,11:15,12:45,Data Science Lab
Fri,14:00,15:00,Seminar`},
  {name:'Engineering · workshop week',csv:`Mon,08:30,09:20,Mechanics
Mon,09:20,10:10,Calculus
Tue,10:30,13:00,Workshop
Wed,08:30,09:20,Calculus
Wed,10:30,12:10,Circuits Lab
Thu,11:20,12:10,Mechanics
Fri,09:20,10:10,Circuits
Sat,08:30,10:10,Drawing`},
  {name:'Arts and commerce · divisions',csv:`Mon,09:00,10:00,Economics
Tue,09:00,10:00,Division A: Statistics
Tue,10:00,11:00,Division B: Statistics
Wed,10:00,11:00,English
Thu,10:00,11:00,Accounting
Fri,09:00,10:30,Seminar`}
];

export function batchSubject(raw:string){
  const m=raw.trim().match(/^(?:(?:batch|division|div\.?|section|group)\s*[-:]?\s*([A-Z0-9]{1,4})|([A-Z]\d{1,2}))\s*[:–—-]\s*(.+)$/i);
  if(m)return {batch:(m[1]||m[2]).toUpperCase(),name:m[3].trim()};
  const suffix=raw.trim().match(/^(.+?)\s*[[(](?:batch\s+|div\.?\s+)?([A-Z]\d{1,2})[\])]$/i);
  return suffix?{name:suffix[1].trim(),batch:suffix[2].toUpperCase()}:{name:raw,batch:''};
}

export function splitCell(lines:string[]){
  const parts=lines.flatMap(line=>line.split(/\s*[|;/]\s*(?=(?:(?:batch|division|div|section|group)\s*)?[A-Z]\d?\s*[:–—-])/i));
  const groups:string[][]=[];
  for(const part of parts){
    if(!groups.length||batchSubject(part).batch)groups.push([part]);
    else groups[groups.length-1].push(part);
  }
  return groups.length?groups:[['']];
}

export function selectBatch(rows:CsvRow[],chosen:string,subjects:SubjectForMatch[]=[]){
  const tagged=rows.map(row=>({row,...batchSubject(row.subjectName||'')}));
  const options=[...new Set(tagged.map(t=>t.batch).filter(Boolean))].sort();
  const ready=!options.length||options.includes(chosen);
  const filtered=tagged.filter(t=>!t.batch||t.batch===chosen).map(({row,batch,name})=>batch?
    {...row,subjectName:name,matchedSubjectId:row.matchedSubjectId??subjects.find(s=>s.name.trim().toLowerCase()===name.toLowerCase())?.id,room:[row.room,'Batch '+batch].filter(Boolean).join(' · ')}:row);
  return {options,ready,filtered};
}

export function reviewConflicts(rows:CsvRow[]){
  const warnings:string[]=[];
  const byDay=new Map<number,CsvRow[]>();
  for(const r of rows){
    if(r.error||!r.dayOfWeek)continue;
    const list=byDay.get(r.dayOfWeek)||[];
    list.push(r);byDay.set(r.dayOfWeek,list);
  }
  for(const list of byDay.values()){
    let previous:CsvRow|undefined;
    for(const r of list.sort((a,b)=>a.startMin!-b.startMin!)){
      if(previous && previous.endMin!>r.startMin!){
        const same=r.startMin===previous.startMin && r.endMin===previous.endMin &&
          (r.subjectName||r.subjectCode)?.toLowerCase()===(previous.subjectName||previous.subjectCode)?.toLowerCase();
        warnings.push((same?'Duplicate':'Overlap')+' · rows '+previous.lineNo+' and '+r.lineNo+' · '+(r.subjectName||r.subjectCode));
      }
      if(!previous||r.endMin!>previous.endMin!)previous=r;
    }
  }
  return warnings;
}
