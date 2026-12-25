/**
 * Attendance history & calendar (spec §8.3).
 * - Month grid with status colours
 * - Day detail: scheduled sessions, holidays, cancellations, events
 * - Manage holidays/exams/vacations and cancellations
 */
import { useMemo, useState } from 'react';
import { useApp } from '../state';
import { toCalendarConfig } from '../core/db';
import {
  todayISO, expandDaySchedules, fromISO, weekdayName,
} from '../core/calendar';
import type { CalendarEvent, CalendarEventKind, Weekday } from '../core/types';
import { MonthCalendar } from '../components/MonthCalendar';
import { DayMarking } from '../components/DayMarking';
import { Modal, Empty, fmtRange } from '../components/ui';

const KIND_LABEL: Record<CalendarEventKind, string> = {
  public_holiday: 'Public holiday',
  college_holiday: 'College holiday',
  exam: 'Exam',
  vacation: 'Vacation',
  special_working_day: 'Special working day',
  weekly_holiday: 'Weekly holiday',
  note: 'Note',
};

export function CalendarPage() {
  const { data, addEvent, deleteEvent, addCancellation, deleteCancellation } = useApp();
  const today = todayISO();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState<string | null>(today);
  const [showEventForm, setShowEventForm] = useState(false);
  const [showCancelDay, setShowCancelDay] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const cfg = useMemo(() => (data ? toCalendarConfig(data) : null), [data]);

  if (!data || !cfg) return null;

  const shiftMonth = (delta: number) => {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const dayDetail = selected ? expandDaySchedules(cfg, data.records, selected, selected)[0] : null;
  const dayEvents = selected ? data.events.filter((e) => e.date === selected) : [];
  const dayCancellations = selected ? data.cancellations.filter((c) => c.date === selected) : [];
  const upcomingEvents = [...data.events]
    .filter((e) => e.date >= today && e.kind !== 'note')
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 12);

  return (
    <>
      <div className="flex-between">
        <h1 style={{ fontSize: '1.2rem' }}>Calendar</h1>
        <div className="btn-row" style={{ marginTop: 0 }}>
          <button className="btn small" onClick={() => setMonth(today.slice(0, 7))}>Today</button>
          <button className="btn small" onClick={() => { setMonth(today.slice(0, 7)); setSelected(today); }}>This month</button>
        </div>
      </div>

      <div className="card">
        <div className="flex-between mb">
          <button className="btn small" onClick={() => shiftMonth(-1)} aria-label="Previous month">←</button>
          <strong>{fromISO(`${month}-01`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong>
          <button className="btn small" onClick={() => shiftMonth(1)} aria-label="Next month">→</button>
        </div>
        {cfg && (
          <MonthCalendar
            cfg={cfg}
            records={data.records}
            month={month}
            selected={selected}
            onSelect={setSelected}
            today={today}
          />
        )}
      </div>

      {selected && (
        <div className="card">
          <div className="flex-between">
            <h2 style={{ margin: 0 }}>
              {selected}{' '}
              <span className="muted small">
                ({weekdayName(((fromISO(selected).getDay() + 6) % 7 + 1) as Weekday)})
              </span>
            </h2>
            <div className="btn-row" style={{ marginTop: 0 }}>
              <button className="btn small" onClick={() => setShowEventForm(true)}>+ Event</button>
              <button className="btn small danger" onClick={() => setShowCancelDay(true)}>Cancel day</button>
            </div>
          </div>

          {dayDetail && (
            <>
              {!dayDetail.isWorkingDay && (
                <div className="notice info mt">
                  Non-working day{dayDetail.holidayReason ? ` — ${dayDetail.holidayReason}` : ''}.
                </div>
              )}
              {dayDetail.isSpecialWorkingDay && <div className="notice info mt">Special working day.</div>}
              {dayDetail.sessions.length === 0 && (
                <p className="muted small mt">No sessions scheduled.</p>
              )}
              {dayDetail.sessions.map((s) => (
                <div className="session-row" key={s.id}>
                  <span className="session-time">{fmtRange(s.startMin, s.endMin)}</span>
                  <span className="session-name">
                    {s.subjectName}
                    {s.cancelled && <div className="type">Cancelled{s.cancellationReason ? ` — ${s.cancellationReason}` : ''}</div>}
                  </span>
                  {s.record ? (
                    <span className={'badge ' + (s.record.status === 'present' ? 'safe' : s.record.status === 'absent' ? 'defaulter' : 'warning')}>
                      {s.record.status} · {s.record.attendedMinutes}/{s.record.durationMinutes} min
                    </span>
                  ) : (
                    <span className="badge neutral">{s.cancelled ? 'cancelled' : 'not marked'}</span>
                  )}
                  {!s.cancelled && s.record && (
                    <a className="btn small" href="#/" title="Edit on the day view">Edit</a>
                  )}
                </div>
              ))}
            </>
          )}

          <DayMarking date={selected} />

          {dayEvents.length > 0 && (
            <div className="mt">
              <h3>Events this day</h3>
              {dayEvents.map((e) => (
                <div className="flex-between" key={e.id} style={{ padding: '4px 0' }}>
                  <span><span className="badge info">{KIND_LABEL[e.kind]}</span> {e.note ?? ''}</span>
                  <button className="btn small danger" onClick={() => void deleteEvent(e.id)} aria-label="Delete event">✕</button>
                </div>
              ))}
            </div>
          )}
          {dayCancellations.length > 0 && (
            <div className="mt">
              <h3>Cancellations</h3>
              {dayCancellations.map((c) => (
                <div className="flex-between" key={c.id} style={{ padding: '4px 0' }}>
                  <span className="small">
                    {fmtRange(c.startMin, c.endMin)}
                    {c.subjectId ? ` · ${data.subjects.find((s) => s.id === c.subjectId)?.name ?? 'subject'}` : ' · whole day'}
                    {c.reason ? ` — ${c.reason}` : ''}
                  </span>
                  <button className="btn small danger" onClick={() => void deleteCancellation(c.id)} aria-label="Remove cancellation">✕</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {upcomingEvents.length > 0 && (
        <div className="card">
          <h2>Upcoming holidays & events</h2>
          {upcomingEvents.map((e) => (
            <div className="flex-between" key={e.id} style={{ padding: '4px 0' }}>
              <span>
                <span className="badge info">{KIND_LABEL[e.kind]}</span>
                <strong style={{ marginLeft: 8 }}>{e.date}</strong>
                {e.note ? <span className="muted small"> — {e.note}</span> : ''}
              </span>
              <button className="btn small danger" onClick={() => void deleteEvent(e.id)} aria-label={`Delete ${e.date} event`}>✕</button>
            </div>
          ))}
        </div>
      )}

      {showEventForm && selected && (
        <EventForm
          date={selected}
          onSave={async (ev) => { await addEvent(ev); setShowEventForm(false); }}
          onClose={() => setShowEventForm(false)}
        />
      )}
      {showCancelDay && selected && (
        <Modal title={`Cancel all sessions on ${selected}`} onClose={() => setShowCancelDay(false)}>
          <p className="hint">The day is marked non-working; unmarked sessions stay uncounted.
            Marked attendance records are kept for auditing.</p>
          <label className="field"><span>Reason (optional)</span>
            <input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="e.g. college closed for maintenance" /></label>
          <div className="btn-row">
            <button className="btn danger" onClick={() => {
              void addCancellation({
                date: selected,
                startMin: 0, endMin: 24 * 60,
                subjectId: undefined,
                reason: cancelReason.trim() || 'Day cancelled',
              });
              setShowCancelDay(false);
              setCancelReason('');
            }}>Cancel day</button>
            <button className="btn" onClick={() => setShowCancelDay(false)}>Keep day</button>
          </div>
        </Modal>
      )}
    </>
  );
}

function EventForm({ date, onSave, onClose }: {
  date: string;
  onSave: (e: Omit<CalendarEvent, 'id' | 'profileId'>) => Promise<void>;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<CalendarEventKind>('college_holiday');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={`Add event on ${date}`} onClose={onClose}>
      <label className="field"><span>Type</span>
        <select value={kind} onChange={(e) => setKind(e.target.value as CalendarEventKind)}>
          {(Object.keys(KIND_LABEL) as CalendarEventKind[]).map((k) => (
            <option key={k} value={k}>{KIND_LABEL[k]}</option>
          ))}
        </select></label>
      <label className="field"><span>Note</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="optional" /></label>
      <p className="hint">Holidays, vacations and exams make the day non-working. A special working
        day overrides weekends.</p>
      <div className="btn-row">
        <button className="btn primary" disabled={busy} onClick={async () => {
          setBusy(true);
          await onSave({ date, kind, note: note.trim() || undefined });
          setBusy(false);
        }}>Add event</button>
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}
