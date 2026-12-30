import {useLanguage} from '../language';
/**
 * Fast daily attendance marking UI (spec §5.1–5.2).
 * - Present / Absent (/ Partial when the policy allows it)
 * - Local draft autosave (localStorage via app state) so nothing is lost
 * - Explicit Save; unmarked sessions stay pending, never auto-counted (Test G)
 */
import { useMemo, useState } from 'react';
import { policyForSubject } from '../core/engine';
import { useApp } from '../state';
import { db, saveRecord, toCalendarConfig } from '../core/db';
import { expandDaySchedules, todayISO } from '../core/calendar';
import type { ScheduledSession } from '../core/types';
import { fmtRange } from './ui';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function DayMarking({ date, onSaved }: { date: string; onSaved?: () => void }) {
  const {t}=useLanguage();
  const { data, reload, draft, setDraft, clearDraft } = useApp();
  const [partialVals, setPartialVals] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const day = useMemo(() => {
    if (!data) return null;
    const cfg = toCalendarConfig(data);
    return expandDaySchedules(cfg, data.records, date, date)[0] ?? null;
  }, [data, date]);

  if (!data || !day) return null;
  const policy = data.policy;

  const draftFor = (s: ScheduledSession) => draft[date]?.[s.id];
  const statusOf = (s: ScheduledSession): string => {
    const d = draftFor(s);
    if (d) return d.status;
    return s.record ? s.record.status : 'unmarked';
  };

  const setMark = (s: ScheduledSession, status: 'present' | 'absent' | 'partial') => {
    const mins = status === 'present' ? s.durationMinutes
      : status === 'partial'
        ? clamp(Number(partialVals[s.id] ?? draftFor(s)?.attendedMinutes ?? (s.record?.status === 'partial' ? s.record.attendedMinutes : undefined) ?? Math.round(s.durationMinutes / 2)), 0, s.durationMinutes)
        : 0;
    setDraft(date, s.id, { status, attendedMinutes: mins });
  };

  const sessions = day.sessions;
  const markable = sessions.filter((s) => !s.cancelled && date <= todayISO());
  const markedCount = markable.filter((s) => statusOf(s) !== 'unmarked').length;
  const hasDraft = Object.keys(draft[date] ?? {}).length > 0;

  const save = async () => {
    const toSave = markable.filter((s) => draftFor(s));
    if (toSave.length === 0) { setMsg('Nothing to save — mark at least one session first.'); return; }
    const unmarked = markable.filter((s) => statusOf(s) === 'unmarked');
    if (unmarked.length > 0 &&
        !window.confirm(
          `${unmarked.length} session(s) are still unmarked. They will stay “pending” `
          + `(counted as neither present nor absent). Save anyway?`,
        )) return;
    setBusy(true);
    try {
      await db.transaction('rw', db.records, async () => {
        for (const s of toSave) {
          const d = draftFor(s)!;
          await saveRecord(data.profile.id,{
            id:s.record?.id, profileId:data.profile.id, date,
            subjectId:s.subjectId, subjectNameSnapshot:s.subjectName,
            startMin:s.startMin, endMin:s.endMin, durationMinutes:s.durationMinutes,
            attendedMinutes:clamp(d.attendedMinutes,0,s.durationMinutes),
            status:d.status, cancelled:false,
          });
        }
      });
      await reload();
      setPartialVals({});
      clearDraft(date);
      setMsg(`Saved ${toSave.length} session(s). Edits are recorded in the audit trail.`);
      onSaved?.();
    } catch (e) {
      setMsg('Save failed: ' + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <div className="flex-between">
        <h2 style={{ margin: 0 }}>{day.isSpecialWorkingDay ? 'Special working day' : 'Attendance'}</h2>
        <span className="small muted">{markedCount}/{markable.length} marked</span>
      </div>

      {!day.isWorkingDay && (
        <div className="notice info mt">
          Non-working day{day.holidayReason ? ` — ${day.holidayReason}` : ''}. No attendance expected.
        </div>
      )}
      {day.isSpecialWorkingDay && (
        <div className="notice info mt">This date was marked as a special working day.</div>
      )}
      {day.isWorkingDay && sessions.length === 0 && (
        <p className="muted small mt">
          No sessions scheduled for this day. Add one under <a href="#/timetable">Timetable</a>.
        </p>
      )}

      {markable.length > 0 && (
        <div className="progress mt" aria-hidden="true">
          <div style={{ width: `${(markedCount / markable.length) * 100}%` }} />
        </div>
      )}

      <div className="mt">
        {sessions.map((s) => {
          const st = statusOf(s);
          const rec = s.record;
          return (
            <div key={s.id} className={'session-row' + (s.cancelled ? ' session-cancelled' : '')}>
              <span className="session-time">{fmtRange(s.startMin, s.endMin)}</span>
              <span className="session-name">
                {s.subjectName}
                <div className="type">{Math.round(s.durationMinutes / 6) / 10} h session</div>
              </span>
              {date > todayISO() && !s.cancelled ? <span className="badge info">Upcoming</span> : s.cancelled ? (
                <span className="badge neutral">Cancelled{s.cancellationReason ? ` — ${s.cancellationReason}` : ''}</span>
              ) : (
                <span className="mark-toggle" role="group" aria-label={`${t("Attendance")} · ${s.subjectName} · ${fmtRange(s.startMin,s.endMin)}`}>
                  <button
                    className={'mark-btn present' + (st === 'present' ? ' active' : '')}
                    aria-pressed={st === 'present'}
                    onClick={() => setMark(s, 'present')}
                  >✓ {t('Present')}</button>
                  <button
                    className={'mark-btn absent' + (st === 'absent' ? ' active' : '')}
                    aria-pressed={st === 'absent'}
                    onClick={() => setMark(s, 'absent')}
                  >✗ {t('Absent')}</button>
                  {policyForSubject(data.subjects.find(sub => sub.id === s.subjectId), policy).allowPartial && (
                    <button
                      className={'mark-btn partial' + (st === 'partial' ? ' active' : '')}
                      aria-pressed={st === 'partial'}
                      onClick={() => setMark(s, 'partial')}
                    >◐ {t('Partial')}</button>
                  )}
                </span>
              )}
              {st === 'partial' && !s.cancelled && (
                <div className="partial-row small muted">
                  <input
                    className="partial-slider"
                    type="range" min={0} max={s.durationMinutes} step={5}
                    value={clamp(Number(partialVals[s.id] ?? draftFor(s)?.attendedMinutes ?? s.record?.attendedMinutes ?? Math.round(s.durationMinutes / 2)), 0, s.durationMinutes)}
                    onChange={(e) => {
                      const v = clamp(Number(e.target.value), 0, s.durationMinutes);
                      setPartialVals((prev) => ({ ...prev, [s.id]: String(v) }));
                      setDraft(date, s.id, { status: 'partial', attendedMinutes: v });
                    }}
                    aria-label={`Attended minutes for ${s.subjectName}`}
                  />
                  <input
                    className="partial-input"
                    type="number" min={0} max={s.durationMinutes}
                    value={partialVals[s.id] ?? String(draftFor(s)?.attendedMinutes ?? s.record?.attendedMinutes ?? Math.round(s.durationMinutes / 2))}
                    onChange={(e) => {
                      const v = e.target.value;
                      setPartialVals((prev) => ({ ...prev, [s.id]: v }));
                      setDraft(date, s.id, {
                        status: 'partial',
                        attendedMinutes: clamp(Number(v || 0), 0, s.durationMinutes),
                      });
                    }}
                    aria-label={`Attended minutes for ${s.subjectName} (exact)`}
                  />
                  <span>/ {s.durationMinutes} min</span>
                </div>
              )}
              {rec && !draftFor(s) && (
                <span className="badge neutral small" title={new Date(rec.updatedAt).toLocaleString()}>
                  saved{rec.editedCount > 0 ? ` · edited ×${rec.editedCount}` : ''}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {markable.length > 0 && (
        <div className="btn-row">
          <button className="btn primary" disabled={busy} onClick={() => void save()}>
            {busy ? t('Saving…') : hasDraft && t('Save attendance')==='Save attendance' ? 'Submit / Save attendance' : t('Save attendance')}
          </button>
          {hasDraft && (
            <button className="btn" onClick={() => { setPartialVals({}); clearDraft(date); }}>{t('Discard draft')}</button>
          )}
        </div>
      )}
      {msg && <p className="hint mt" role="status">{msg}</p>}
      <p className="hint mt">
        {t('Marks stay in draft until you save. Unmarked classes remain pending.')}
      </p>
    </div>
  );
}
