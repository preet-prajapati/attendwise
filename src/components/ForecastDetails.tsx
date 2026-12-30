import type {impact} from '../core/impact';
import type {outlook} from '../core/outlook';
import {fmtRange} from './ui';

const pct=(x:number|null)=>x===null?'—':x.toFixed(1)+'%';
export function ForecastDetails({r,info}:{r:ReturnType<typeof outlook>;info:ReturnType<typeof impact>}){
  const {weeks,scores,model,expected}=r.prediction;
  return <div className="forecast-details">
    {info.pending.length>0 && <div className="missing-review">
      <strong>{info.pending.length} pending in the past 42 days</strong>
      {info.low!==null && <p>Projected total from {pct(info.low)} if all were missed to {pct(info.high)} if all were attended. This holds the predicted future rate fixed.</p>}
      <a className="tiny-link" href={'#/calendar/'+info.pending[0].date}>Review oldest · {info.pending[0].date} ↗</a>
    </div>}
    <details>
      <summary>How this prediction works</summary>
      <p>Expected attendance in upcoming classes · <b>{pct(expected)}</b>. The projected total combines this with your current units, including imported balances. Only dated marks train the model.</p>
      <p>{weeks} usable weeks out of eight. Each check predicts a past week using only earlier marks. Lower average error in percentage points is better.</p>
      {scores.map(s=><div key={s.model} className="flex-between">
        <span>{s.model}{model===s.model?' ✓':''}</span><b>{s.error===null?'—':s.error.toFixed(1)+' pts'}</b>
      </div>)}
      <p className="hint">The six-week rate stays selected unless a recent or weekday pattern cuts average error by at least one point over four or more checks. Missing marks may bias the result. Past errors are no guarantee of future accuracy.</p>
    </details>
    <details>
      <summary>What changed the forecast?</summary>
      <p>{info.partial} partial classes in 42 days · {info.credit.toFixed(2)} of {info.possible.toFixed(2)} {info.mode} credited. Credit scales with the fraction of each class attended.</p>
      <p className="hint">Each row adds one change to the previous row and shows your projected total. The semester end applies throughout. A moved class appears as a removal and an addition.</p>
      {info.steps.map(step=><div key={step.label} className="impact-step">
        <div className="flex-between"><strong>{step.label}</strong><b>{pct(step.estimate)}</b></div>
        <span>{step.count} classes · {step.minutes} min</span>
        {step.removed.map(s=><div key={s.id} className="small">− {s.date} · {fmtRange(s.startMin,s.endMin)}</div>)}
        {step.added.map(s=><div key={'+'+s.id} className="small">+ {s.date} · {fmtRange(s.startMin,s.endMin)}</div>)}
      </div>)}
      {!r.window.length && <p>No future classes means your confirmed total stays unchanged.</p>}
    </details>
  </div>;
}
