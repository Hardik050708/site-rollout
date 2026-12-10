import { lazy, StrictMode, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Shell } from './app/Shell';
import { useWorkspace, WorkspaceProvider } from './app/workspace';
import { Empty, Panel } from './components/ui';
import { Dashboard } from './modules/Dashboard';
import type { Project } from './types';
import './styles.css';

const Boq = lazy(() => import('./modules/Boq').then(({ Boq }) => ({ default: Boq })));
const Recce = lazy(() => import('./modules/Recce').then(({ Recce }) => ({ default: Recce })));
const Dpr = lazy(() => import('./modules/Dpr').then(({ Dpr }) => ({ default: Dpr })));
const Snags = lazy(() => import('./modules/Snags').then(({ Snags }) => ({ default: Snags })));
const Gallery = lazy(() => import('./modules/Gallery').then(({ Gallery }) => ({ default: Gallery })));
const Drawings = lazy(() => import('./modules/Drawings').then(({ Drawings }) => ({ default: Drawings })));
const Procurement = lazy(() => import('./modules/Procurement').then(({ Procurement }) => ({ default: Procurement })));
const Docs = lazy(() => import('./modules/Docs'));

function ProjectPage({ View }: { View: ComponentType<{ project: Project }> }) {
  const { project } = useWorkspace();
  return project ? <View project={project} key={project.id} /> : <Panel><Empty>Create a project in Control Tower to open this workflow.</Empty></Panel>;
}

const container = document.getElementById('root');
if (!container) throw new Error('Missing application root.');

createRoot(container).render(<StrictMode><HashRouter><WorkspaceProvider>
    <Routes><Route element={<Shell />}>
      <Route index element={<Dashboard />} />
      <Route path="recce" element={<ProjectPage View={Recce} />} />
      <Route path="boq" element={<ProjectPage View={Boq} />} />
      <Route path="snags" element={<ProjectPage View={Snags} />} />
      <Route path="dpr" element={<ProjectPage View={Dpr} />} />
      <Route path="gallery" element={<Gallery />} />
      <Route path="drawings" element={<ProjectPage View={Drawings} />} />
      <Route path="procurement" element={<ProjectPage View={Procurement} />} />
      <Route path="docs" element={<Docs />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Route></Routes>
</WorkspaceProvider></HashRouter></StrictMode>);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const base = new URL(import.meta.env.BASE_URL, document.baseURI);
  void navigator.serviceWorker.register(new URL('sw.js', base), { scope: base.pathname }).catch((error: unknown) => {
    console.warn('Offline app cache could not be registered.', error);
  });
}
