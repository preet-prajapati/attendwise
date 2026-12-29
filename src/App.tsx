/**
 * AttendWise app shell: hash-based routing + mobile-first bottom navigation.
 */
import { useEffect, useState } from 'react';
import { useApp } from './state';
import { maybeNotifyToday, maybeWeeklySummary } from './core/notifications';
import { Tour, isTourDone } from './components/Tour';
import { Onboarding } from './pages/Onboarding';
import { Home } from './pages/Home';
import { Subjects } from './pages/Subjects';
import { Timetable } from './pages/Timetable';
import { CalendarPage } from './pages/CalendarPage';
import { History } from './pages/History';
import { Analytics } from './pages/Analytics';
import { Settings } from './pages/Settings';
import { WhatIf } from './pages/WhatIf';
import { Assistant } from './pages/Assistant';

interface Route {
  page: 'home' | 'subjects' | 'subject' | 'timetable' | 'calendar' | 'history' | 'analytics' | 'settings' | 'whatif' | 'assistant';
  param?: string;
}

function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, '');
  if (path === '' || path === 'home') return { page: 'home' };
  if (path.startsWith('subjects/')) return { page: 'subject', param: decodeURIComponent(path.slice('subjects/'.length)) };
  if (path.startsWith('subjects')) return { page: 'subjects' };
  if (path.startsWith('timetable')) return { page: 'timetable' };
  if (path.startsWith('calendar')) return { page: 'calendar' };
  if (path.startsWith('history')) return { page: 'history' };
  if (path.startsWith('analytics')) return { page: 'analytics' };
  if (path.startsWith('whatif') || path.startsWith('simulator')) return { page: 'whatif' };
  if (path.startsWith('assistant')) return { page: 'assistant' };
  if (path.startsWith('settings')) return { page: 'settings' };
  return { page: 'home' };
}

const NAV: { route: Route; href: string; icon: string; label: string }[] = [
  { route: { page: 'home' }, href: '#/', icon: '⌂', label: 'Home' },
  { route: { page: 'calendar' }, href: '#/calendar', icon: '✓', label: 'Mark' },
  { route: { page: 'subjects' }, href: '#/subjects', icon: '☰', label: 'Subjects' },
  { route: { page: 'analytics' }, href: '#/analytics', icon: '◔', label: 'Insights' },
  { route: { page: 'settings' }, href: '#/settings', icon: '⚙', label: 'Settings' },
];

function ProfilePicker() {
  const { profiles, switchProfile } = useApp();
  return (
    <div className="app-shell" style={{ maxWidth: 480 }}>
      <div className="card">
        <h1 style={{ fontSize: '1.3rem' }}>Welcome back</h1>
        <p className="muted small">Choose a profile, or create a new one.</p>
        {profiles.map((p) => (
          <button key={p.id} className="btn" style={{ width: '100%', marginBottom: 8, textAlign: 'left' }}
            onClick={() => switchProfile(p.id)}>
            {p.name} <span className="muted small">{p.course ?? ''} {p.semester ?? ''}</span>
          </button>
        ))}
        <a className="btn primary" href="#/" style={{ display: 'block', textAlign: 'center' }}>＋ New profile</a>
      </div>
    </div>
  );
}

export default function App() {
  const { ready, data, theme } = useApp();
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));

  useEffect(() => {
    const onHash = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Daily + weekly reminders: at most one of each per period per profile, and
  // only when the profile enabled notifications AND the browser granted permission.
  const [tourOpen, setTourOpen] = useState(false);
  useEffect(() => {
    if (!data) return;
    if (!isTourDone()) setTourOpen(true);
    const restart = () => setTourOpen(true);
    window.addEventListener('attendwise:tour-restart', restart);
    return () => window.removeEventListener('attendwise:tour-restart', restart);
  }, [data]);

  useEffect(() => {
    if (!data) return;
    maybeNotifyToday(data);
    maybeWeeklySummary(data);
    const onVisible = () => { if (document.visibilityState === 'visible') maybeNotifyToday(data); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [data]);


  if (!ready) {
    return <div className="app-shell" style={{ placeItems: 'center' }}><p className="muted">Loading…</p></div>;
  }

  // No active profile: onboarding / profile picker.
  if (!data) {
    const hash = window.location.hash;
    if (hash && hash !== '#/' && hash !== '#' && hash !== '') return <ProfilePicker />;
    return <Onboarding />;
  }

  const page = (() => {
    switch (route.page) {
      case 'subjects': return <Subjects />;
      case 'subject': return <Subjects />; // detail is a modal within the list page
      case 'timetable': return <Timetable />;
      case 'calendar': return <CalendarPage />;
      case 'history': return <History />;
      case 'analytics': return <Analytics />;
      case 'whatif': return <WhatIf />;
      case 'assistant': return <Assistant />;
      case 'settings': return <Settings key={data.profile.id} />;
      default: return <Home />;
    }
  })();

  return (
    <div className="app-shell">
      <header className="app-header">
        <img className="logo" src="/favicon.svg" alt="" />
        <div>
          <h1>AttendWise</h1>
          <div className="sub">{data.profile.name}{data.profile.college ? ` · ${data.profile.college}` : ''}</div>
        </div>
        <div className="header-spacer" />
        <a className="btn small" href="#/assistant">✦ Ask</a>
        <a className="btn small" href="#/timetable">Timetable</a>
        <a className="btn small" href="#/history">History</a>
      </header>

      <main style={{ flex: 1 }}>{page}</main>

      {tourOpen && <Tour onClose={() => setTourOpen(false)} />}

      <nav className="bottom-nav" aria-label="Main navigation">
        {NAV.map((n) => {
          const active = n.route.page === route.page ||
            (route.page === 'subject' && n.route.page === 'subjects');
          return (
            <a key={n.href} href={n.href} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined}>
              <span aria-hidden="true">{n.icon}</span>
              <span>{n.label}</span>
            </a>
          );
        })}
      </nav>
    </div>
  );
}
