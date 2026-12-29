export async function localWorker(progress?:(fraction:number)=>void) {
  const {createWorker}=await import('tesseract.js');
  const base=new URL('./ocr/',document.baseURI).href;
  return createWorker('eng',1,{
    workerPath:base+'worker.min.js',workerBlobURL:false,
    corePath:base+'core.wasm.js',langPath:base.slice(0,-1),
    cacheMethod:'none',
    logger:m=>{if(m.status==='recognizing text') progress?.(m.progress);}
  });
}
