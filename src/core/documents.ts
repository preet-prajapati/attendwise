/** Extract locally. Limit the scope to tabular sheets and text PDFs. */
export async function readPdf(file: File) {
  if (file.size > 12_000_000) throw Error('Choose a PDF under 12 MB.');
  const pdf = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false});
  try {
    const doc = await task.promise;
    if (doc.numPages > 20) throw Error('Choose a document with at most 20 pages.');
    const lines:string[] = [];
    for(let page=1;page<=doc.numPages;page++){
      const result = await (await doc.getPage(page)).getTextContent();
      const rows = new Map<number, {x:number;value:string}[]>();
      for(const item of result.items) {
        if (!('str' in item)) continue;
        const y = Math.round(item.transform[5]/3);
        if(!rows.has(y)) rows.set(y,[]);
        rows.get(y)!.push({x:item.transform[4],value:item.str});
      }
      for (const [,row] of [...rows].sort((a,b)=>b[0]-a[0])) {
        lines.push(row.sort((a,b)=>a.x-b.x).map(c=>c.value).join(' ').trim());
      }
    }
    const text = lines.join('\n').trim();
    if (!text) throw Error('No text layer. Import a screenshot of the page instead.');
    return text;
  } finally { await task.destroy(); }
}

export async function readSheet(file: File) {
  if(file.size>4_000_000) throw Error('Choose a sheet under 4 MB.');
  const {unzipSync,strFromU8} = await import('fflate');
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()),{
    filter: entry => ['xl/sharedStrings.xml','xl/worksheets/sheet1.xml'].includes(entry.name)
      && entry.originalSize <= 8_000_000,
  });
  const xml = (path:string) => {
    const doc = new DOMParser().parseFromString(strFromU8(files[path]),'application/xml');
    if(doc.querySelector('parsererror')) throw Error('Invalid workbook.');
    return doc;
  };
  if(!files['xl/worksheets/sheet1.xml']) throw Error('Missing or oversized first sheet. Export a CSV instead.');
  const names = files['xl/sharedStrings.xml'] ? Array.from(xml('xl/sharedStrings.xml').querySelectorAll('si'),s=>s.textContent || '') : [];
  const rows = Array.from(xml('xl/worksheets/sheet1.xml').querySelectorAll('row'));
  if(rows.length > 1500) throw Error('Choose a timetable with at most 1,500 rows.');
  return rows.map(row=>{
    const cells:string[] = [];
    for(const cell of row.querySelectorAll('c')){
      const coord = cell.getAttribute('r') || '';
      if(!/^[A-Z]\d+$/.test(coord)) continue;
      const index = coord.charCodeAt(0)-65;
      let value = cell.querySelector('v, is')?.textContent || '';
      if (cell.getAttribute('t')==='s') value = names[Number(value)] || '';
      else if ((index===1 || index===2) && value && Number(value)>=0 && Number(value)<1) {
        const m = Math.round(Number(value)*1440);
        value = Math.floor(m/60)+':'+String(m%60).padStart(2,'0');
      }
      cells[index] = '"'+value.replace(/[\r\n]/g,' ').replace(/"/g,'""')+'"';
    }
    return cells.join(',');
  }).join('\n');
}
