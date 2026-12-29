/** Lightweight, accessible SVG charts. No chart dependency. */

export function BarChart({ data, height = 150, color = 'var(--primary)', formatValue, target=75 }: {
  target?: number | null;
  data: Array<{ label: string; value: number | null }>;
  height?: number;
  color?: string;
  formatValue?: (v: number) => string;
}) {
  const W = 320;
  const max = Math.max(target===null ? 1 : 100, ...data.map((d) => d.value ?? 0));
  const bw = W / data.length;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${height + 20}`} width="100%" role="img" aria-label="Bar chart">
        {data.map((d, i) => {
          const v = d.value;
          const h = v === null ? 0 : (v / max) * height;
          const x = i * bw + bw * 0.18;
          return (
            <g key={i}>
              <rect x={x} y={height - h} width={bw * 0.64} height={h} rx={4} fill={v === null ? 'var(--grey-soft)' : color}>
                <title>{`${d.label}: ${v === null ? 'no data' : (formatValue ? formatValue(v) : `${v.toFixed(1)}%`)}`}</title>
              </rect>
              <text x={x + bw * 0.32} y={height + 13} textAnchor="middle" fontSize={9} fill="var(--text-2)">
                {d.label}
              </text>
            </g>
          );
        })}
        {target!==null && <line x1={0} x2={W} y1={height - (target / max) * height} y2={height - (target / max) * height}
          stroke="var(--amber)" strokeDasharray="4 4" strokeWidth={1} />}
      </svg>
      {target!==null && <div className="legend"><span style={{ color: 'var(--amber)' }}>Target {target}%</span></div>}
    </div>
  );
}

export function LineChart({ series, labels, height = 150, target=75 }: {
  target?: number;
  series: Array<{ name: string; color: string; values: Array<number | null> }>;
  labels: string[];
  height?: number;
}) {
  const W = 320;
  const n = labels.length;
  if (n === 0) return <p className="muted small">No data yet.</p>;
  const x = (i: number) => (n === 1 ? W / 2 : (i / (n - 1)) * (W - 16) + 8);
  const y = (v: number) => height - (v / 100) * (height - 14) - 7;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${height + 18}`} width="100%" role="img" aria-label="Trend chart">
        <line x1={0} x2={W} y1={y(target)} y2={y(target)} stroke="var(--amber)" strokeDasharray="4 4" strokeWidth={1} />
        {series.map((s) => {
          const pts = s.values
            .map((v, i) => (v === null ? null : `${x(i)},${y(v)}`))
            .filter(Boolean)
            .join(' L');
          return (
            <path key={s.name} d={`M ${pts}`} fill="none" stroke={s.color} strokeWidth={2.2}
              strokeLinecap="round" strokeLinejoin="round" />
          );
        })}
        {labels.map((l, i) => i % Math.ceil(n/7) === 0 && (
          <text key={i} x={x(i)} y={height + 13} textAnchor="middle" fontSize={9} fill="var(--text-2)">{l}</text>
        ))}
      </svg>
      <div className="legend">
        {series.map((s) => (
          <span key={s.name}><span className="dot" style={{ background: s.color, display: 'inline-block', width: 8, height: 8, borderRadius: 4, marginRight: 4 }} />{s.name}</span>
        ))}
      </div>
    </div>
  );
}
