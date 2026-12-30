import {useLanguage} from '../language';
import { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDaysISO, fromISO, todayISO } from '../core/calendar';
import type { DaySchedule } from '../core/types';

export function WeekAtGlance({days,picked,select}:{
  days:DaySchedule[];picked:string;select:(date:string)=>void;
}){
  const {t,lang}=useLanguage();
  const today=todayISO();
  const touch=useRef<number[]>();
  const shift=(weeks:number)=>select(addDaysISO(picked,weeks*7));
  const total=days.flatMap(d=>d.sessions).filter(s=>!s.cancelled);
  const marked=total.filter(s=>s.record && s.record.status!=='unmarked').length;
  const fmt=(i:number)=>fromISO(days[i].date).toLocaleDateString(lang==='en'?undefined:lang,{day:'numeric',month:'short'});
  return <div className="week"
    onTouchStart={e=>{touch.current=[e.touches[0].clientX,e.touches[0].clientY];}}
    onTouchCancel={()=>{touch.current=undefined;}}
    onTouchEnd={e=>{
      if(!touch.current)return;
      const dx=e.changedTouches[0].clientX-touch.current[0],dy=e.changedTouches[0].clientY-touch.current[1];
      touch.current=undefined;
      if(Math.abs(dx)>60 && Math.abs(dx)>Math.abs(dy)*1.4) shift(dx<0?1:-1);
    }}>
    <div className="week-top">
      <h2>{fmt(0)} – {fmt(6)}</h2>
      {picked!==today && <button className="text-link" onClick={()=>select(today)}>{t('Today')}</button>}
      <span className="header-spacer"/>
      <button className="round" onClick={()=>shift(-1)} aria-label={t('Previous week')}><ChevronLeft/></button>
      <button className="round" onClick={()=>shift(1)} aria-label={t('Next week')}><ChevronRight/></button>
    </div>
    <div className="week-strip" key={days[0].date}>
      {days.map(d=>{
        const scheduled=d.sessions.filter(s=>!s.cancelled);
        const count=scheduled.filter(s=>s.record && s.record.status!=='unmarked').length;
        const name=fromISO(d.date).toLocaleDateString(lang==='en'?undefined:lang,{weekday:'short'});
        return <button key={d.date} aria-pressed={picked===d.date} aria-current={today===d.date?'date':undefined}
          aria-label={name+' '+d.date+', '+count+' of '+scheduled.length+' marked'}
          className={'week-day'+(scheduled.length===0?' empty':count===scheduled.length?' done':'')}
          onClick={()=>select(d.date)}>
          <span>{name}</span><b>{fromISO(d.date).getDate()}</b><i/>
        </button>;
      })}
    </div>
    <div className="week-detail"><span>{marked} of {total.length} marked this week</span><a href="#/history">{t('History')}</a></div>
  </div>;
}
