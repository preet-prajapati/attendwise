/**
 * AttendWise app shell: hash-based routing + mobile-first bottom navigation.
 */
import { useEffect, useState } from 'react';
import { android, listenNative, syncNative } from './core/native';
import { scheduleBackup } from './core/cloud';
import { BillingSync, usePro } from './components/Pro';
import { useApp } from './state';
import { maybeNotifyToday, maybeWeeklySummary } from './core/notifications';
import { Tour, isTourDone } from './components/Tour';
import { Onboarding } from './pages/Onboarding';
import { Home } from './pages/Home';
import { Subjects, SubjectDetail } from './pages/Subjects';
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
  if (path.startsWith('join/')) return { page:'timetable', param:path.slice(5) };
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
  { route: { page: 'home' }, href: '#/', icon: 'M3 10L12 3L21 10V21H15V14H9V21H3Z', label: 'Home' },
  { route: { page: 'timetable' }, href: '#/timetable', icon: 'M3 5H21V21H3ZM7 3V7M17 3V7M3 10H21M8 14H10M14 14H16M8 17H10', label: 'Schedule' },
  { route: { page: 'calendar' }, href: '#/calendar', icon: 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M8 12L11 15L16 9', label: 'Attendance' },
  { route: { page: 'analytics' }, href: '#/analytics', icon: 'M4 20H21M6 16V11M12 16V4M18 16V8', label: 'Insights' },
  { route: { page: 'settings' }, href: '#/settings', icon: 'M16 7A4 4 0 1 1 8 7A4 4 0 1 1 16 7M4 21V19C4 12 20 12 20 19V21Z', label: 'Profile' },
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
  const { ready, data, theme, reload } = useApp();
  const pro = usePro();
  useEffect(()=>scheduleBackup(pro ? data : null),[data,pro]);
  useEffect(()=>{
    const apply = () => { document.documentElement.dataset.accent = pro ? localStorage.getItem('attendwise.accent') || '' : ''; };
    apply();
    window.addEventListener('accent',apply);
    return ()=>window.removeEventListener('accent',apply);
  },[pro]);
  const [nativeProblem,setNativeProblem] = useState(false);
  useEffect(() => listenNative(reload),[reload]);
  useEffect(() => {
    if(!android || !ready) return;
    const fail = () => setNativeProblem(true);
    const refresh = () => { if(!document.hidden) syncNative(data); };
    window.addEventListener('attendwise:reminder-error',fail);
    document.addEventListener('visibilitychange',refresh);
    syncNative(data);
    return () => {
      window.removeEventListener('attendwise:reminder-error',fail);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[ready,data]);
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));

  useEffect(() => {
    const onHash = () => { setRoute(parseRoute(window.location.hash)); window.scrollTo(0,0); };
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
    // Help is available on demand in Profile.
    const restart = () => setTourOpen(true);
    window.addEventListener('attendwise:tour-restart', restart);
    return () => window.removeEventListener('attendwise:tour-restart', restart);
  }, [data]);

  useEffect(() => {
    if (!data) return;
    if(android) return;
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
    if (hash && !hash.startsWith('#/join/') && hash !== '#/' && hash !== '#' && hash !== '') return <ProfilePicker />;
    return <Onboarding />;
  }

  const page = (() => {
    switch (route.page) {
      case 'subjects': return <Subjects />;
      case 'subject': return <SubjectDetail key={route.param} id={route.param!} />;
      case 'timetable': return <Timetable key={route.param} />;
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
      <BillingSync />
      <header className="app-header">
        <img className="logo" src="./favicon.svg" alt="" />
        <div>
          <h1>AttendWise</h1>
          <div className="sub">{data.profile.name}{data.profile.college ? ` · ${data.profile.college}` : ''}</div>
        </div>
        <div className="header-spacer" />
        <a className="btn small" href="#/assistant">Ask</a>
        <a className="btn small" href="#/subjects">Subjects</a>
      </header>

      {nativeProblem && <p role="alert">Could not schedule reminders. Check notification access in Profile.</p>}
      <main key={data.profile.id} style={{ flex: 1 }}>{page}</main>

      {tourOpen && <Tour onClose={() => setTourOpen(false)} />}

      <nav className="bottom-nav" aria-label="Main navigation">
        {NAV.map((n) => {
          const active = n.route.page === route.page ||
            (['subjects','subject'].includes(route.page) && n.route.page === 'timetable') ||
            (route.page === 'history' && n.route.page === 'calendar') ||
            (route.page === 'whatif' && n.route.page === 'analytics');
          return (
            <a key={n.href} href={n.href} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={n.icon}/></svg>
              <span>{n.label}</span>
            </a>
          );
        })}
      </nav>
    </div>
  );
}
