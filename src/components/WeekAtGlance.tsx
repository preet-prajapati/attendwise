/**
 * Week-at-a-glance (v0.2 polish): Mon–Sun strip with per-day marking status.
 * Swipe (or arrows) to change weeks; tap a day to mark it inline.
 */
import { useMemo, useRef, useState } from 'react';
import { useApp } from '../state';
import { toCalendarConfig } from '../core/db';
import { addDaysISO, fromISO, todayISO, weekStartOf, expandDaySchedules } from '../core/calendar';
import { DayMarking } from './DayMarking';

const DOW_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function WeekAtGlance() {
  const { data } = useApp();
  const [weekStart, setWeekStart] = useState(() => weekStartOf(todayISO()));
  const [picked, setPicked] = useState<string | null>(null);
  const touchX = useRef<number | null>(null);

  const weekDays = useMemo(() => {
    if (!data) return [];
    const cfg = toCalendarConfig(data);
    return expandDaySchedules(cfg, data.records, weekStart, addDaysISO(weekStart, 6)).map((d) => {
      const sched = d.sessions.filter((s) => !s.cancelled);
      const marked = sched.filter((s) => s.record && s.record.status !== 'unmarked');
      return {
        date: d.date,
        weekday: d.weekday,
        scheduled: sched.length,
        marked: marked.length,
      };
    });
  }, [data, weekStart]);

  if (!data) return null;
  const today = todayISO();
  const thisWeek = weekStartOf(today);
  const totalSched = weekDays.reduce((a, d) => a + d.scheduled, 0);
  const totalMarked = weekDays.reduce((a, d) => a + d.marked, 0);

  const shift = (delta: number) => {
    setWeekStart((ws) => addDaysISO(ws, delta * 7));
    setPicked(null);
  };

  const label = (() => {
    const end = addDaysISO(weekStart, 6);
    const fmt = (iso: string) => fromISO(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    return `${fmt(weekStart)} – ${fmt(end)}`;
  })();

  return (
    <div
      className="card"
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        if (touchX.current === null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (Math.abs(dx) > 60) shift(dx < 0 ? 1 : -1);
      }}
      aria-label="Week at a glance"
    >
      <div className="flex-between">
        <button className="btn small" onClick={() => shift(-1)} aria-label="Previous week">‹</button>
        <strong style={{ fontSize: '0.95rem' }}>{label}{weekStart === thisWeek ? ' · this week' : ''}</strong>
        <button className="btn small" onClick={() => shift(1)} aria-label="Next week">›</button>
      </div>
      {weekStart !== thisWeek && (
        <button className="btn small mt" style={{ width: '100%' }} onClick={() => { setWeekStart(thisWeek); setPicked(null); }}>
          Jump to this week
        </button>
      )}
      <div className="week-strip mt" role="list">
        {weekDays.map((d, i) => {
          const isToday = d.date === today;
          const isPicked = d.date === picked;
          const allMarked = d.scheduled > 0 && d.marked === d.scheduled;
          const none = d.scheduled === 0;
          return (
            <button
              key={d.date}
              role="listitem"
              className={'week-day' + (isToday ? ' today' : '') + (isPicked ? ' picked' : '')
                + (allMarked ? ' done' : '') + (none ? ' empty' : '')}
              onClick={() => setPicked(isPicked ? null : d.date)}
              aria-pressed={isPicked}
              aria-label={`${DOW_SHORT[i]} ${d.date}: ${none ? 'no sessions' : `${d.marked} of ${d.scheduled} marked`}`}
            >
              <span className="dow">{DOW_SHORT[i]}</span>
              <span className="num">{fromISO(d.date).getDate()}</span>
              <span className="dot" aria-hidden="true">
                {none ? '·' : allMarked ? '✓' : `${d.marked}/${d.scheduled}`}
              </span>
            </button>
          );
        })}
      </div>
      <p className="small muted" style={{ marginTop: 8 }}>
        {totalMarked} of {totalSched} sessions marked.
        {' '}<a href="#/history">History & calendar →</a>
      </p>
      <p className="hint" style={{ marginTop: 2 }}>Swipe to change weeks · tap a day to mark it.</p>

      {picked && (
        <div className="mt">
          <div className="flex-between">
            <strong>{picked === today ? 'Today' : picked}</strong>
            <button className="btn small" onClick={() => setPicked(null)}>Close</button>
          </div>
          <DayMarking date={picked} />
        </div>
      )}
    </div>
  );
}
