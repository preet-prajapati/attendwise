/**
 * Subject management + per-subject dashboards (spec §7.2, §8.2).
 */
import { useState } from 'react';
import { useApp } from '../state';
import { toCalendarConfig } from '../core/db';
import { todayISO, upcomingSessions } from '../core/calendar';
import { computeTotals, recoveryPlan, unitLabel } from '../core/engine';
import type { Subject, SubjectType } from '../core/types';
import { Ring, StatusBadge, Modal, Empty, fmtRange } from '../components/ui';
import { SUBJECT_COLORS } from './Onboarding';
import { statusFor } from '../core/engine';

const TYPES: SubjectType[] = ['lecture', 'practical', 'tutorial', 'seminar', 'other'];

export function SubjectForm({ initial, onSave, onClose }: {
  initial?: Subject;
  onSave: (patch: Omit<Subject, 'id' | 'profileId' | 'createdAt'>, id?: string) => Promise<void>;
  onClose: () => void;
}) {
  const [f, setF] = useState({
    name: initial?.name ?? '',
    code: initial?.code ?? '',
    type: initial?.type ?? ('lecture' as SubjectType),
    color: initial?.color ?? SUBJECT_COLORS[0],
    defaultDurationMinutes: initial?.defaultDurationMinutes ?? 60,
    teacher: initial?.teacher ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!f.name.trim()) { setError('Subject name is required.'); return; }
    setBusy(true);
    try {
      await onSave({
        name: f.name.trim(),
        code: f.code.trim() || undefined,
        type: f.type,
        color: f.color,
        defaultDurationMinutes: Math.max(15, Number(f.defaultDurationMinutes) || 60),
        teacher: f.teacher.trim() || undefined,
        archived: initial?.archived ?? false,
      }, initial?.id);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={initial ? 'Edit subject' : 'Add subject'} onClose={onClose}>
      <label className="field"><span>Name *</span>
        <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <div className="form-grid">
        <label className="field"><span>Code</span>
          <input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="e.g. CS301" /></label>
        <label className="field"><span>Type</span>
          <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as SubjectType })}>
            {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select></label>
        <label className="field"><span>Default duration (min)</span>
          <input type="number" min={15} step={15} value={f.defaultDurationMinutes}
            onChange={(e) => setF({ ...f, defaultDurationMinutes: Number(e.target.value) })} /></label>
        <label className="field"><span>Teacher</span>
          <input value={f.teacher} onChange={(e) => setF({ ...f, teacher: e.target.value })} /></label>
      </div>
      <div className="field">
        <span className="label">Colour</span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {SUBJECT_COLORS.map((c) => (
            <button key={c} type="button" aria-label={`Colour ${c}`}
              onClick={() => setF({ ...f, color: c })}
              style={{
                width: 26, height: 26, borderRadius: 13, background: c, cursor: 'pointer',
                border: f.color === c ? '3px solid var(--text)' : '1px solid var(--border)',
              }} />
          ))}
        </div>
      </div>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="btn-row">
        <button className="btn primary" disabled={busy} onClick={() => void submit()}>
          {busy ? 'Saving…' : initial ? 'Save changes' : 'Add subject'}
        </button>
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}

export function Subjects() {
  const { data, addSubject, updateSubject } = useApp();
  const [showForm, setShowForm] = useState(false);
  if (!data) return null;

  const active = data.subjects.filter((s) => !s.archived);
  const archived = data.subjects.filter((s) => s.archived);

  return (
    <>
      <div className="flex-between">
        <h1 style={{ fontSize: '1.2rem' }}>Subjects</h1>
        <button className="btn primary small" onClick={() => setShowForm(true)}>+ Add subject</button>
      </div>
      {active.length === 0 && (
        <div className="card"><Empty text="No subjects yet. Add one, then set up your timetable." /></div>
      )}
      {active.map((s) => {
        const totals = computeTotals(data.records.filter((r) => r.subjectId === s.id), data.policy);
        const level = statusFor(totals.percent, data.policy);
        return (
          <a key={s.id} href={`#/subjects/${s.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
            <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span className="dot" style={{ background: s.color, width: 12, height: 12, borderRadius: 6, flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <strong>{s.name}</strong>{s.code ? <span className="muted small"> · {s.code}</span> : ''}
                <div className="small muted">{s.type} · {s.defaultDurationMinutes} min default</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontWeight: 800 }} className={totals.percent === null ? 'muted'
                  : totals.percent >= data.policy.minPercent ? 'safe'
                  : totals.percent >= data.policy.defaulterPercent ? 'warning' : 'defaulter'}>
                  {totals.percent === null ? '—' : `${totals.percent.toFixed(1)}%`}
                </div>
                <StatusBadge level={level} />
              </div>
            </div>
          </a>
        );
      })}
      {archived.length > 0 && (
        <div className="card">
          <h3>Archived</h3>
          {archived.map((s) => (
            <div key={s.id} className="flex-between" style={{ padding: '6px 0' }}>
              <span className="muted">{s.name} (archived)</span>
              <button className="btn small" onClick={() => void updateSubject(s.id, { archived: false })}>Restore</button>
            </div>
          ))}
        </div>
      )}
      {showForm && (
        <SubjectForm
          onClose={() => setShowForm(false)}
          onSave={async (patch) => { await addSubject(patch); }}
        />
      )}
    </>
  );
}

export function SubjectDetail({ id }: { id: string }) {
  const { data, updateSubject, deleteSubject } = useApp();
  const [editing, setEditing] = useState(false);
  if (!data) return null;
  const subject = data.subjects.find((s) => s.id === id);
  if (!subject) return <div className="card"><Empty text="Subject not found. It may have been deleted." /></div>;

  const recs = data.records.filter((r) => r.subjectId === id);
  const totals = computeTotals(recs, data.policy);
  const level = statusFor(totals.percent, data.policy);
  const cfg = toCalendarConfig(data);
  const upcoming = upcomingSessions(cfg, data.records, todayISO(), 90).filter((s) => s.subjectId === id);
  const plan = recoveryPlan(totals, upcoming, data.policy);
  const u = unitLabel(data.policy);

  return (
    <>
      <div className="flex-between">
        <h1 style={{ fontSize: '1.2rem' }}>
          <span className="dot" style={{ background: subject.color, display: 'inline-block', width: 12, height: 12, borderRadius: 6, marginRight: 8 }} />
          {subject.name}{subject.code ? ` (${subject.code})` : ''}
        </h1>
        <div className="btn-row" style={{ marginTop: 0 }}>
          <button className="btn small" onClick={() => setEditing(true)}>Edit</button>
          <button className="btn small" onClick={() => void updateSubject(id, { archived: !subject.archived })}>
            {subject.archived ? 'Unarchive' : 'Archive'}
          </button>
          <a className="btn small" href="#/subjects">Back</a>
        </div>
      </div>

      <div className="card">
        <div className="ring-wrap">
          <Ring percent={totals.percent} size={96} />
          <div style={{ flex: 1 }}>
            <StatusBadge level={level} />
            <p className="small muted" style={{ marginTop: 6 }}>
              {totals.percent === null
                ? 'No attendance recorded for this subject yet.'
                : `${+totals.attendedUnits.toFixed(2)} of ${+totals.conductedUnits.toFixed(2)} ${u} attended.`}
            </p>
            {totals.percent !== null && plan.unitsNeeded > 0 && (
              <p className="small warning" style={{ margin: '4px 0 0' }}>
                Attend the next {plan.sessionsNeeded.length} session(s) to reach {data.policy.minPercent}%
                {plan.achievable ? '.' : ' — not achievable within scheduled sessions.'}
              </p>
            )}
          </div>
        </div>
        <div className="stat-grid mt">
          <div className="stat"><div className="value">{+totals.attendedUnits.toFixed(1)}</div><div className="label">Attended ({u})</div></div>
          <div className="stat"><div className="value">{+totals.conductedUnits.toFixed(1)}</div><div className="label">Conducted ({u})</div></div>
          <div className="stat"><div className="value">{totals.absences}</div><div className="label">Absences</div></div>
          <div className="stat"><div className="value">{recs.filter((r) => r.status === 'partial').length}</div><div className="label">Partial</div></div>
        </div>
      </div>

      <div className="card">
        <h2>Upcoming sessions</h2>
        {upcoming.length === 0
          ? <Empty text="No upcoming sessions in the timetable for this subject." />
          : <div className="table-wrap">
              <table className="data">
                <thead><tr><th>Date</th><th>Time</th><th>Duration</th></tr></thead>
                <tbody>
                  {upcoming.slice(0, 10).map((s) => (
                    <tr key={s.id}>
                      <td>{s.date}</td>
                      <td>{fmtRange(s.startMin, s.endMin)}</td>
                      <td>{Math.round(s.durationMinutes / 6) / 10} h</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>}
      </div>

      <div className="card">
        <h2>Attendance history</h2>
        {recs.length === 0
          ? <Empty text="No sessions marked yet." />
          : <div className="table-wrap">
              <table className="data">
                <thead><tr><th>Date</th><th>Time</th><th>Status</th><th>Attended</th></tr></thead>
                <tbody>
                  {[...recs].sort((a, b) => b.date.localeCompare(a.date) || b.startMin - a.startMin).slice(0, 40).map((r) => (
                    <tr key={r.id}>
                      <td>{r.date}</td>
                      <td>{fmtRange(r.startMin, r.endMin)}</td>
                      <td>
                        <span className={'badge ' + (r.status === 'present' ? 'safe' : r.status === 'absent' ? 'defaulter' : 'warning')}>
                          {r.status}{r.cancelled ? ' (cancelled)' : ''}
                        </span>
                      </td>
                      <td>{r.attendedMinutes}/{r.durationMinutes} min</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {recs.length > 40 && <p className="hint">Showing latest 40 of {recs.length}. See History for all.</p>}
            </div>}
      </div>

      {editing && (
        <SubjectForm
          initial={subject}
          onClose={() => setEditing(false)}
          onSave={async (patch, sid) => { await updateSubject(sid!, patch); }}
        />
      )}
      {subject.archived && (
        <div className="notice warn">This subject is archived. Restore it to keep using it in the timetable.</div>
      )}
    </>
  );
}
