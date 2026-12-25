/**
 * In-app onboarding tour (v0.2 polish). Shown automatically to first-time
 * users; restartable from Settings. Purely local — no analytics of any kind.
 */
import { useEffect, useState } from 'react';

const TOUR_KEY = 'attendwise.tourDone';

const STEPS: { title: string; body: string }[] = [
  {
    title: 'Welcome to AttendWise 👋',
    body: 'Your personal attendance tracker. Everything lives on this device — no account, no cloud, no tracking. Ever.',
  },
  {
    title: 'Mark attendance in seconds',
    body: 'The Home screen shows today’s sessions. Tap ✓ Present / ✗ Absent (or ◐ Partial with a quick slider), then press Save. Unmarked sessions stay “pending” — never counted against you.',
  },
  {
    title: 'See where you stand',
    body: 'The ring on Home shows your overall percentage. Insights adds subject-wise breakdowns, a recovery plan and what-if projections. All thresholds are yours to configure in Settings.',
  },
  {
    title: 'Plan around your week',
    body: 'The week strip on Home lets you swipe between weeks and mark past days you forgot. The Calendar page manages holidays, exams and cancellations.',
  },
  {
    title: 'Back up & make it yours',
    body: 'Settings → Data exports a plain JSON backup you control. Restore it any time, switch themes, and enable optional reminders. That’s it — you’re ready!',
  },
];

export function isTourDone(): boolean {
  try { return localStorage.getItem(TOUR_KEY) === '1'; } catch { return true; }
}

/** Restartable from Settings: fires an app-level event that App listens for. */
export function startTour(): void {
  window.dispatchEvent(new Event('attendwise:tour-restart'));
}

export function Tour({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0);
  const step = STEPS[i];
  const last = i === STEPS.length - 1;

  const finish = () => {
    try { localStorage.setItem(TOUR_KEY, '1'); } catch { /* private mode */ }
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish();
      if (e.key === 'ArrowRight') setI((v) => Math.min(v + 1, STEPS.length - 1));
      if (e.key === 'ArrowLeft') setI((v) => Math.max(v - 1, 0));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="tour-overlay" role="dialog" aria-modal="true" aria-label="App tour">
      <div className="card tour-card">
        <div className="flex-between">
          <span className="badge info">Tour · {i + 1} / {STEPS.length}</span>
          <button className="btn small" onClick={finish} aria-label="Skip tour">✕</button>
        </div>
        <h2 style={{ margin: '10px 0 6px' }}>{step.title}</h2>
        <p style={{ margin: 0 }}>{step.body}</p>
        <div className="tour-dots" aria-hidden="true">
          {STEPS.map((_, k) => (
            <span key={k} className={'dot' + (k <= i ? ' on' : '')} />
          ))}
        </div>
        <div className="btn-row">
          {i > 0 && <button className="btn" onClick={() => setI(i - 1)}>← Back</button>}
          <button className="btn" onClick={finish}>Skip</button>
          <button className="btn primary" onClick={() => (last ? finish() : setI(i + 1))}>
            {last ? 'Got it!' : 'Next →'}
          </button>
        </div>
      </div>
    </div>
  );
}
