/**
 * Month calendar grid with attendance indicators (spec §8.3).
 * Pure presentation — callers supply month cursor + selection state.
 */
import { useMemo } from 'react';
import type { AttendanceRecord, CalendarConfig, ScheduledSession } from '../core/types';
import { expandDaySchedules, fromISO, isoWeekday, toISO } from '../core/calendar';

const DOW_HEADS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function dayClass(
  sessions: ScheduledSession[],
  isWorking: boolean,
  isToday: boolean,
  isSelected: boolean,
  recordsForDay: AttendanceRecord[],
): string {
  const cls: string[] = ['cal-cell'];
  if (isToday) cls.push('today');
  if (isSelected) cls.push('selected');
  if (!isWorking) {
    cls.push('holiday');
    return cls.join(' ');
  }
  const live = sessions.filter((s) => !s.cancelled);
  if (live.length > 0 && live.every((s) => recordsForDay.some((r) => r.date === s.date && r.subjectId === s.subjectId && r.startMin === s.startMin))) {
    const anyAbsent = recordsForDay.some((r) => r.date === sessions[0]?.date && (r.status === 'absent'));
    const anyPartial = recordsForDay.some((r) => r.status === 'partial');
    if (anyAbsent) cls.push('missed');
    else if (anyPartial) cls.push('partial-day');
    else cls.push('done-all');
  } else if (recordsForDay.length > 0) {
    cls.push('partial-day');
  } else {
    cls.push('working');
  }
  return cls.join(' ');
}

export function MonthCalendar({
  cfg, records, month, selected, onSelect, today,
}: {
  cfg: CalendarConfig;
  records: AttendanceRecord[];
  month: string;            // 'YYYY-MM'
  selected: string | null;  // 'YYYY-MM-DD'
  onSelect: (date: string) => void;
  today: string;
}) {
  const { from, last, cells } = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const first = toISO(new Date(y, m - 1, 1));
    const lastD = new Date(y, m, 0);
    const lastDate = toISO(lastD);
    const days = expandDaySchedules(cfg, records, first, lastDate);
    const lead = isoWeekday(fromISO(first)) - 1; // Mon-first
    const out: (typeof days[number] | null)[] = [
      ...Array<null>(lead).fill(null),
      ...days,
    ];
    return { from: first, last: lastDate, cells: out };
  }, [cfg, records, month]);

  const monthName = new Date(fromISO(from)).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  return (
    <div>
      <div className="cal-head">
        {DOW_HEADS.map((d) => <div key={d}>{d}</div>)}
      </div>
      <div className="cal-grid" role="grid" aria-label={`Calendar ${monthName}`}>
        {cells.map((day, i) => {
          if (!day) return <div key={`e${i}`} className="cal-cell empty" aria-hidden="true" />;
          const recs = records.filter((r) => !r.balance && !r.cancelled && r.status !== 'unmarked' && r.date === day.date);
          return (
            <button
              key={day.date}
              className={dayClass(day.sessions, day.isWorkingDay, day.date === today, day.date === selected, recs)}
              onClick={() => onSelect(day.date)}
              aria-label={day.date}
            >
              {Number(day.date.slice(8))}
            </button>
          );
        })}
      </div>
      <p className="legend mt">
        <span><span className="dot" style={{ background: 'var(--grey)' }} /> scheduled</span>
        <span><span className="dot" style={{ background: 'var(--green)' }} /> all marked</span>
        <span><span className="dot" style={{ background: 'var(--amber)' }} /> partial/unmarked mix</span>
        <span><span className="dot" style={{ background: 'var(--red)' }} /> absence</span>
        <span><span className="dot" style={{ background: 'var(--primary)' }} /> holiday</span>
      </p>
    </div>
  );
}
