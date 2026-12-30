/**
 * AttendWise app shell: hash-based routing + mobile-first bottom navigation.
 */
import { useEffect, useState } from 'react';
import { BookOpen, MessageCircle, Sun, Moon, House, CalendarDays, ChartNoAxesColumn, CircleUserRound, CircleCheckBig, type LucideIcon } from 'lucide-react';
import { android, listenNative, syncNative } from './core/native';
import { scheduleBackup } from './core/cloud';
import { BillingSync, usePro } from './components/Pro';
import { useApp } from './state';
import { maybeNotifyToday, maybeWeeklySummary } from './core/notifications';
import { Tour } from './components/Tour';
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
  if (path.startsWith('calendar')) return { page: 'calendar',param:path.split('/')[1] };
  if (path.startsWith('history')) return { page: 'history' };
  if (path.startsWith('analytics')) return { page: 'analytics' };
  if (path.startsWith('whatif') || path.startsWith('simulator')) return { page: 'whatif' };
  if (path.startsWith('assistant')) return { page: 'assistant' };
  if (path.startsWith('settings')) return { page: 'settings' };
  return { page: 'home' };
}

const NAV: { page: Route['page']; href: string; Icon: LucideIcon; label: string }[] = [
  { page:'home', href:'#/', Icon:House, label:'Home' },
  { page:'timetable', href:'#/timetable', Icon:CalendarDays, label:'Schedule' },
  { page:'calendar', href:'#/calendar', Icon:CircleCheckBig, label:'Attendance' },
  { page:'analytics', href:'#/analytics', Icon:ChartNoAxesColumn, label:'Insights' },
  { page:'settings', href:'#/settings', Icon:CircleUserRound, label:'Profile' },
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
  const { ready, data, theme, setTheme, reload } = useApp();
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
    document.documentElement.dataset.theme = theme==='amoled'?'dark':theme;
    document.documentElement.dataset.amoled = String(theme==='amoled');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='amoled'?'#000000':theme==='dark'?'#11121b':'#f6f7fb');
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
      case 'calendar': return <CalendarPage key={route.param} date={route.param} />;
      case 'history': return <History />;
      case 'analytics': return <Analytics />;
      case 'whatif': return <WhatIf />;
      case 'assistant': return <Assistant />;
      case 'settings': return <Settings key={data.profile.id} />;
      default: return <Home />;
    }
  })();

  return (
    <div className="app-shell workspace">
      <BillingSync />
      <header className="app-header">
        <a className="brand" href="#/"><img className="logo" src="./favicon.svg" alt=""/>
          <strong className="wordmark">AttendWise</strong></a>
        <div className="header-spacer"/>
        <a className="shortcut" href="#/subjects" aria-label="Subjects"><BookOpen size={20}/><span>Subjects</span></a>
        <a className="shortcut" href="#/assistant" aria-label="Ask"><MessageCircle size={20}/><span>Ask</span></a>
        <button className="round" aria-label={theme==='light'?'Dark mode':'Light mode'}
          onClick={()=>setTheme(theme==='light'?'dark':'light')}>{theme==='light'?<Moon size={20}/>:<Sun size={20}/>}</button>
      </header>

      {nativeProblem && <p role="alert">Could not schedule reminders. Check notification access in Profile.</p>}
      <main key={data.profile.id+route.page} className={`page page-${route.page}`}>{page}</main>

      {tourOpen && <Tour onClose={() => setTourOpen(false)} />}

      <nav className="bottom-nav" aria-label="Main navigation">
        {NAV.map((n) => {
          const active = n.page === route.page ||
            (['subjects','subject'].includes(route.page) && n.page === 'timetable') ||
            (route.page === 'history' && n.page === 'calendar') ||
            (route.page === 'whatif' && n.page === 'analytics');
          return (
            <a key={n.href} href={n.href} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined}>
              <n.Icon size={22} strokeWidth={active?2.45:1.85} aria-hidden="true"/>
              <span>{n.label}</span>
            </a>
          );
        })}
      </nav>
    </div>
  );
}
