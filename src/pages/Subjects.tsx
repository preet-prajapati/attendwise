/**
 * Subject management + per-subject dashboards (spec §7.2, §8.2).
 */
import { useState } from 'react';
import { useApp } from '../state';
import { toCalendarConfig } from '../core/db';
import { todayISO, upcomingSessions } from '../core/calendar';
import { forecastSlots } from '../core/planner';
import { computeTotals, policyForSubject, recoveryPlan, unitLabel } from '../core/engine';
import type { Subject, SubjectPolicyOverride, SubjectType, UnitMode } from '../core/types';
import { Ring, StatusBadge, Modal, Empty, fmtRange } from '../components/ui';
import { SUBJECT_COLORS } from './Onboarding';
import { statusFor } from '../core/engine';

const TYPES: SubjectType[] = ['lecture', 'practical', 'tutorial', 'seminar', 'other'];

export function SubjectForm({ initial, onSave, onClose }: {
  initial?: Subject;
  onSave: (patch: Omit<Subject, 'id' | 'profileId' | 'createdAt'>, id?: string) => Promise<void>;
  onClose: () => void;
}) {
  const { data } = useApp();
  const policy = data?.policy;
  const [f, setF] = useState({
    name: initial?.name ?? '',
    code: initial?.code ?? '',
    type: initial?.type ?? ('lecture' as SubjectType),
    color: initial?.color ?? SUBJECT_COLORS[0],
    defaultDurationMinutes: initial?.defaultDurationMinutes ?? 60,
    teacher: initial?.teacher ?? '',
  });
  // Per-subject policy override (v0.3). Empty threshold boxes = keep profile value.
  const [ov, setOv] = useState({
    enabled: !!initial?.policyOverride,
    unitMode: initial?.policyOverride?.unitMode ?? ('inherit' as UnitMode | 'inherit'),
    periodLengthMinutes: String(initial?.policyOverride?.periodLengthMinutes ?? policy?.periodLengthMinutes ?? 60),
    minPercent: initial?.policyOverride?.minPercent !== undefined ? String(initial.policyOverride.minPercent) : '',
    warningPercent: initial?.policyOverride?.warningPercent !== undefined ? String(initial.policyOverride.warningPercent) : '',
    defaulterPercent: initial?.policyOverride?.defaulterPercent !== undefined ? String(initial.policyOverride.defaulterPercent) : '',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!f.name.trim()) { setError('Subject name is required.'); return; }
    let policyOverride: SubjectPolicyOverride | undefined;
    if (ov.enabled) {
      const o: SubjectPolicyOverride = {};
      if (ov.unitMode !== 'inherit') o.unitMode = ov.unitMode;
      if (ov.unitMode === 'periods') {
        const pl = Number(ov.periodLengthMinutes);
        if (!(pl > 0)) { setError('Period length must be a positive number.'); return; }
        o.periodLengthMinutes = pl;
      }
      const min = Number(ov.minPercent);
      const warn = Number(ov.warningPercent);
      const def = Number(ov.defaulterPercent);
      if (ov.minPercent.trim()) o.minPercent = min;
      if (ov.warningPercent.trim()) o.warningPercent = warn;
      if (ov.defaulterPercent.trim()) o.defaulterPercent = def;
      const effMin = o.minPercent ?? policy?.minPercent ?? 0;
      const effWarn = o.warningPercent ?? policy?.warningPercent ?? 0;
      const effDef = o.defaulterPercent ?? policy?.defaulterPercent ?? 0;
      const nums = [o.minPercent, o.warningPercent, o.defaulterPercent].filter((x) => x !== undefined) as number[];
      if (nums.some((x) => Number.isNaN(x))) { setError('Thresholds must be numbers.'); return; }
      if (effMin < effDef) { setError('Minimum % cannot be below the defaulter %.'); return; }
      if (o.minPercent !== undefined && o.warningPercent !== undefined && o.minPercent < o.warningPercent) {
        setError('Minimum % cannot be below the warning %.');
        return;
      }
      if (Object.keys(o).length > 0) policyOverride = o;
    }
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
        policyOverride,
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
      <div className="field" style={{ marginTop: 8 }}>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
          <input type="checkbox" checked={ov.enabled}
            onChange={(e) => setOv({ ...ov, enabled: e.target.checked })} />
          <span>Custom policy for this subject
            <span className="muted small"> (e.g. labs count per session, lectures per hour)</span></span>
        </label>
        {ov.enabled && (
          <div className="form-grid mt">
            <label className="field"><span>Unit mode</span>
              <select value={ov.unitMode} onChange={(e) => setOv({ ...ov, unitMode: e.target.value as UnitMode | 'inherit' })}>
                <option value="inherit">Same as profile{policy ? ` (${policy.unitMode})` : ''}</option>
                <option value="hours">hours</option>
                <option value="periods">periods</option>
                <option value="sessions">sessions</option>
              </select></label>
            {ov.unitMode === 'periods' && (
              <label className="field"><span>Period length (min)</span>
                <input type="number" min={15} step={5} value={ov.periodLengthMinutes}
                  onChange={(e) => setOv({ ...ov, periodLengthMinutes: e.target.value })} /></label>
            )}
            <label className="field"><span>Minimum % (requirement)</span>
              <input type="number" min={0} max={100} placeholder={policy ? String(policy.minPercent) : '75'}
                value={ov.minPercent} onChange={(e) => setOv({ ...ov, minPercent: e.target.value })} /></label>
            <label className="field"><span>Warning %</span>
              <input type="number" min={0} max={100} placeholder={policy ? String(policy.warningPercent) : ''}
                value={ov.warningPercent} onChange={(e) => setOv({ ...ov, warningPercent: e.target.value })} /></label>
            <label className="field"><span>Defaulter %</span>
              <input type="number" min={0} max={100} placeholder={policy ? String(policy.defaulterPercent) : ''}
                value={ov.defaulterPercent} onChange={(e) => setOv({ ...ov, defaulterPercent: e.target.value })} /></label>
          </div>
        )}
        <p className="hint small" style={{ margin: '4px 0 0' }}>
          {policy
            ? `Empty boxes keep your profile values (min ${policy.minPercent}%, warning ${policy.warningPercent}%, defaulter ${policy.defaulterPercent}%).`
            : 'Empty boxes keep your profile policy values.'}
        </p>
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
        const eff = policyForSubject(s, data.policy);
        const totals = computeTotals(data.records.filter((r) => r.subjectId === s.id), eff);
        const level = statusFor(totals.percent, eff);
        return (
          <a key={s.id} href={`#/subjects/${s.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
            <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span className="dot" style={{ background: s.color, width: 12, height: 12, borderRadius: 6, flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <strong>{s.name}</strong>{s.code ? <span className="muted small"> · {s.code}</span> : ''}
                {s.policyOverride && <span className="muted small" title="Custom policy for this subject"> ⚙ custom policy</span>}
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

/** One-line description of a subject's policy override, for the detail card. */
function describeOverride(o: SubjectPolicyOverride): string {
  const bits: string[] = [];
  if (o.unitMode) bits.push(`counts in ${o.unitMode}`);
  if (o.periodLengthMinutes) bits.push(`${o.periodLengthMinutes} min periods`);
  if (o.minPercent !== undefined) bits.push(`min ${o.minPercent}%`);
  if (o.warningPercent !== undefined) bits.push(`warning ${o.warningPercent}%`);
  if (o.defaulterPercent !== undefined) bits.push(`defaulter ${o.defaulterPercent}%`);
  if (o.allowPartial !== undefined) bits.push(o.allowPartial ? 'partial allowed' : 'no partial');
  return bits.join(' · ') || 'same as profile policy';
}

export function SubjectDetail({ id }: { id: string }) {
  const { data, updateSubject, deleteSubject } = useApp();
  const [editing, setEditing] = useState(false);
  if (!data) return null;
  const subject = data.subjects.find((s) => s.id === id);
  if (!subject) return <div className="card"><Empty text="Subject not found. It may have been deleted." /></div>;

  const recs = data.records.filter((r) => r.subjectId === id);
  const eff = policyForSubject(subject, data.policy);
  const totals = computeTotals(recs, eff);
  const level = statusFor(totals.percent, eff);
  const cfg = toCalendarConfig(data);
  const upcoming = forecastSlots(data).filter((s) => s.subjectId === id);
  const plan = recoveryPlan(totals, upcoming, eff);
  const u = unitLabel(eff);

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
          <Ring percent={totals.percent} size={96} color={level==='safe'?'var(--green)':level==='warning'?'var(--amber)':'var(--red)'} />
          <div style={{ flex: 1 }}>
            <StatusBadge level={level} />
            {subject.policyOverride && Object.keys(subject.policyOverride).length > 0 && (
              <p className="small muted" style={{ margin: '4px 0 0' }}>
                ⚙ Custom policy: {describeOverride(subject.policyOverride)}
              </p>
            )}
            <p className="small muted" style={{ marginTop: 6 }}>
              {totals.percent === null
                ? 'No attendance recorded for this subject yet.'
                : `${+totals.attendedUnits.toFixed(2)} of ${+totals.conductedUnits.toFixed(2)} ${u} attended.`}
            </p>
            {totals.percent !== null && plan.unitsNeeded > 0 && (
              <p className="small warning" style={{ margin: '4px 0 0' }}>
                {plan.achievable ? 'Attend the next '+plan.sessionsNeeded.length+' to reach '+eff.minPercent+'%.' :
                  'Not achievable within the upcoming schedule.'}
              </p>
            )}
          </div>
        </div>
        <div className="stat-grid mt">
          <div className="stat"><div className="value">{+totals.attendedUnits.toFixed(1)}</div><div className="label">Attended ({u})</div></div>
          <div className="stat"><div className="value">{+totals.conductedUnits.toFixed(1)}</div><div className="label">Conducted ({u})</div></div>
          <div className="stat"><div className="value">{totals.absences}</div><div className="label">Absences</div></div>
          <div className="stat"><div className="value">{recs.filter((r) => !r.balance && !r.cancelled && r.status === 'partial').length}</div><div className="label">Partial</div></div>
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
                      <td>{r.balance ? 'Opening balance' : fmtRange(r.startMin, r.endMin)}</td>
                      <td>
                        <span className={'badge ' + (r.status === 'present' ? 'safe' : r.status === 'absent' ? 'defaulter' : 'warning')}>
                          {r.balance ? r.balance.attended+'/'+r.balance.conducted : r.status}{r.cancelled ? ' (cancelled)' : ''}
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
