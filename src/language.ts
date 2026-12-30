import {useSyncExternalStore} from 'react';

const words:Record<string,[string,string]>={
  Home:['होम','હોમ'], Schedule:['समय सारणी','સમયપત્રક'], Attendance:['हाज़िरी','હાજરી'],
  Insights:['विश्लेषण','વિશ્લેષણ'], Profile:['प्रोफ़ाइल','પ્રોફાઇલ'], Subjects:['विषय','વિષયો'], Ask:['पूछें','પૂછો'],
  'Good morning':['सुप्रभात','સુપ્રભાત'],'Good afternoon':['नमस्ते','નમસ્તે'],'Good evening':['शुभ संध्या','શુભ સાંજ'],
  Today:['आज','આજે'],Present:['उपस्थित','હાજર'],Absent:['अनुपस्थित','ગેરહાજર'],Partial:['आंशिक','આંશિક'],
  'Cancel class':['कक्षा रद्द करें','વર્ગ રદ કરો'],Undo:['पूर्ववत करें','પાછું લો'],
  'Edit attendance':['हाज़िरी बदलें','હાજરી બદલો'],'Open schedule':['समय सारणी खोलें','સમયપત્રક ખોલો'],
  'Save attendance':['हाज़िरी सहेजें','હાજરી સાચવો'],'Discard draft':['ड्राफ़्ट हटाएँ','ડ્રાફ્ટ કાઢો'],
  'Saving…':['सहेज रहे हैं…','સાચવી રહ્યા છીએ…'],'Previous week':['पिछला सप्ताह','ગત અઠવાડિયું'],
  'Next week':['अगला सप्ताह','આવતું અઠવાડિયું'],History:['इतिहास','ઇતિહાસ'],
  'Customize dashboard':['डैशबोर्ड बदलें','ડેશબોર્ડ બદલો'],Overview:['सारांश','સારાંશ'],Rules:['नियम','નિયમો'],
  App:['ऐप','એપ'],Data:['डेटा','ડેટા'],Close:['बंद करें','બંધ કરો'],
  'No classes scheduled.':['कोई कक्षा नहीं है।','કોઈ વર્ગ નથી.'],
  'Marks stay in draft until you save. Unmarked classes remain pending.':['सहेजने तक हाज़िरी ड्राफ़्ट में रहेगी। बिना दर्ज कक्षाएँ लंबित रहेंगी।','સાચવો ત્યાં સુધી હાજરી ડ્રાફ્ટમાં રહેશે. બાકી વર્ગો આપમેળે ગણાશે નહીં.']
};
const key='attendwise.language';
const current=()=>localStorage.getItem(key)||'en';
function subscribe(update:()=>void){
  window.addEventListener('language-choice',update);
  return ()=>window.removeEventListener('language-choice',update);
}
export function changeLanguage(value:string){
  localStorage.setItem(key,value);
  window.dispatchEvent(new Event('language-choice'));
}
export function useLanguage(){
  const lang=useSyncExternalStore(subscribe,current);
  const t=(label:string)=>lang==='en'?label:words[label]?.[lang==='hi'?0:1]??label;
  return {lang,t};
}
