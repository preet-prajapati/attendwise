import {useLanguage} from '../language';
import React from 'react';

export function Ring({ percent, size = 92, stroke = 9, color, label }: {
  percent: number | null; size?: number; stroke?: number; color?: string; label?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = percent ?? 0;
  const col = color ?? (percent === null
    ? 'var(--grey)'
    : percent >= 75 ? 'var(--green)' : percent >= 65 ? 'var(--amber)' : 'var(--red)');
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img"
      aria-label={label ?? (percent === null ? 'No data' : `${percent.toFixed(1)}%`)}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--grey-soft)" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={col} strokeWidth={stroke}
        strokeLinecap="round" strokeDasharray={`${(p / 100) * c} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: 'stroke-dasharray 0.4s ease' }} />
      <text x="50%" y={percent === null ? '50%' : '47%'} textAnchor="middle" dominantBaseline="middle"
        fill="var(--text)" fontSize={size * 0.2} fontWeight={800}>
        {percent === null ? '—' : `${percent.toFixed(percent % 1 === 0 ? 0 : 1)}%`}
      </text>
      {label && (
        <text x="50%" y="70%" textAnchor="middle" fill="var(--text-2)" fontSize={size * 0.11}>{label}</text>
      )}
    </svg>
  );
}

export function StatusBadge({ level }: { level: 'safe' | 'warning' | 'defaulter' | 'no_data' }) {
  const text = { safe: 'Safe', warning: 'Warning', defaulter: 'Defaulter', no_data: 'No data yet' }[level];
  const cls = level === 'no_data' ? 'neutral' : level;
  return <span className={`badge ${cls}`}>● {text}</span>;
}

export function fmtTime(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m.toString().padStart(2, '0')} ${ampm}`;
}

export function fmtRange(startMin: number, endMin: number): string {
  return `${fmtTime(startMin)} – ${fmtTime(endMin)}`;
}

export function fmtHours(mins: number): string {
  const h = mins / 60;
  return Number.isInteger(h) ? `${h} h` : `${h.toFixed(2).replace(/\.?0+$/, '')} h`;
}

export function Modal({ title, children, onClose }: {
  title: string; children: React.ReactNode; onClose: () => void;
}) {
  const {t}=useLanguage();
  const panel=React.useRef<HTMLDivElement>(null);
  React.useEffect(()=>{
    const trigger=document.activeElement;
    const dialog=panel.current;
    dialog?.focus({preventScroll:true});
    return ()=>{if(trigger instanceof HTMLElement && trigger.isConnected)trigger.focus({preventScroll:true});};
  },[]);
  return (
    <div ref={panel} tabIndex={-1} onKeyDown={e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onClose();return;}
      if(e.key!=='Tab')return;
      const items=Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button,input,a[href],textarea,select,summary,[tabindex="0"]'))
        .filter(n=>!n.matches(':disabled') && n.getClientRects().length>0 && n.tabIndex>=0);
      const first=items[0],last=items[items.length-1];
      if(e.target===panel.current || e.target===(e.shiftKey?first:last)){
        e.preventDefault();(e.shiftKey?last:first)?.focus();
      }
    }} className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="flex-between">
          <h2 style={{ margin: 0 }}>{title}</h2>
          <button className="btn small" onClick={onClose} aria-label={t('Close')}>✕</button>
        </div>
        <div className="mt">{children}</div>
      </div>
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return <p className="muted small" style={{ padding: '8px 0' }}>{text}</p>;
}
