import { Suspense, useEffect, useState } from 'react';
import { BookOpen, Building2, Camera, ChevronDown, ClipboardCheck, FileStack, LayoutDashboard, ListChecks, MapPinned, Menu, Moon, Settings2, Sun, Truck, X } from 'lucide-react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Settings } from '../components/Settings';
import { Button, ErrorNote, Loading } from '../components/ui';
import { useWorkspace } from './workspace';

const links = [
  { to: '/', title: 'Control Tower', icon: LayoutDashboard },
  { to: '/recce', title: 'Site Survey', icon: ClipboardCheck },
  { to: '/boq', title: 'BOQ & Variations', icon: ListChecks },
  { to: '/snags', title: 'Floor Plan & Snags', icon: MapPinned },
  { to: '/dpr', title: 'Daily Reports', icon: FileStack },
  { to: '/gallery', title: 'Photo Gallery', icon: Camera },
  { to: '/drawings', title: 'Design Revisions', icon: BookOpen },
  { to: '/procurement', title: 'Procurement', icon: Truck },
];

function initialDark() {
  try { return localStorage.getItem('site-rollout.theme') === 'dark'; } catch { return false; }
}

export function Shell() {
  const { adapter, project, projects, selectProject, loading, error, toast, refresh } = useWorkspace();
  const location = useLocation();
  const [settings, setSettings] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [dark, setDark] = useState(initialDark);
  const page = links.find((link) => link.to === location.pathname)?.title ?? 'Integration & Hosting';
  const demo = adapter.mode === 'demo';
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try { localStorage.setItem('site-rollout.theme', dark ? 'dark' : 'light'); } catch { /* Appearance still works in memory. */ }
  }, [dark]);
  useEffect(() => {
    if (!mobile) return;
    function escape(event: KeyboardEvent) { if (event.key === 'Escape') setMobile(false); }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [mobile]);

  return <div className="app-layout">
    <a className="skip-link" href="#main-content" onClick={(event) => { event.preventDefault(); document.getElementById('main-content')?.focus(); }}>Skip to main content</a>
    {mobile && <button className="mobile-scrim" aria-label="Close menu" onClick={() => setMobile(false)} />}
    <aside className={'sidebar ' + (mobile ? 'sidebar-open' : '')} aria-label="Main navigation">
      <NavLink className="brand" to="/" onClick={() => setMobile(false)}><span className="brand-icon"><Building2 size={22} /></span><span>Site Rollout<small>Fit-out workspace</small></span></NavLink>
      <Button variant="ghost" className="sidebar-close" aria-label="Close menu" onClick={() => setMobile(false)}><X size={20} /></Button>
      <nav className="main-nav">
        {links.map(({ to, title, icon: Icon }) => <NavLink key={to} to={to} end={to === '/'} onClick={() => setMobile(false)}><Icon size={17} />{title}</NavLink>)}
      </nav>
      <div className="sidebar-bottom">
        <NavLink to="/docs" onClick={() => setMobile(false)}><BookOpen size={17} />Integration & Hosting</NavLink>
        <button onClick={() => { setSettings(true); setMobile(false); }}><Settings2 size={17} />Settings</button>
        <div className="workspace-mode"><span className="mode-dot" /><div>{demo ? 'Local demo' : 'ERPNext live'}<small>{demo ? 'IndexedDB storage' : 'Connected workspace'}</small></div></div>
      </div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div className="topbar-location"><Button variant="ghost" className="mobile-menu" aria-label="Open navigation" aria-expanded={mobile} onClick={() => setMobile(true)}><Menu size={21} /></Button><span>Workspace</span><span className="divider">/</span><strong>{page}</strong></div>
        <div className="topbar-actions">
          {project && <label className="site-select"><Building2 size={15} /><span className="sr-only">Active site</span><select aria-label="Active site" value={project.id} onChange={(event) => selectProject(event.target.value)}>{projects.map((entry) => <option key={entry.id} value={entry.id}>{entry.siteCode} · {entry.name}</option>)}</select><ChevronDown size={13} /></label>}
          <Button variant="ghost" aria-label={dark ? 'Use light theme' : 'Use dark theme'} onClick={() => setDark(!dark)}>{dark ? <Sun size={18} /> : <Moon size={18} />}</Button>
          <Button variant="ghost" aria-label="Workspace settings" onClick={() => setSettings(true)}><Settings2 size={18} /></Button>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="main-area">
        {error && <div className="error-bar"><ErrorNote message={error} /><Button onClick={refresh}>Retry</Button><Button onClick={() => setSettings(true)}>Settings</Button></div>}
        {loading && !project && location.pathname !== '/docs' ? <Loading>Opening workspace…</Loading> : <Suspense fallback={<Loading>Opening workflow…</Loading>}><Outlet /></Suspense>}
      </main>
    </div>
    {settings && <Settings close={() => setSettings(false)} />}
    {toast && <div className={'toast ' + (toast.error ? 'toast-error' : '')} role={toast.error ? 'alert' : 'status'}>{toast.message}</div>}
  </div>;
}
