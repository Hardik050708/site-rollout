import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { DemoLocalAdapter } from '../storage/DemoLocalAdapter';
import { ErpNextAdapter } from '../storage/ErpNextAdapter';
import { clearErpNextConnection, loadErpNextConnection, saveErpNextConnection, type ErpNextConnection } from '../storage/erpnext/connection';
import type { StorageAdapter } from '../storage/StorageAdapter';
import type { Project } from '../types';

const demo = new DemoLocalAdapter();
let seedPromise: Promise<void> | undefined;
function initializeDemo() {
  seedPromise ??= demo.hasInitialized().then(async (initialized) => {
    if (initialized) return;
    const { buildDemoSeed } = await import('../data/demoSeed');
    await demo.initialize(await buildDemoSeed());
  }).catch((error: unknown) => { seedPromise = undefined; throw error; });
  return seedPromise;
}

export const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Try again.';

type Toast = { message: string; error: boolean };
interface Workspace {
  adapter: StorageAdapter;
  projects: Project[];
  project?: Project;
  selectProject: (id: string) => void;
  loading: boolean;
  error?: string;
  epoch: number;
  refresh: () => void;
  toast: Toast | undefined;
  notify: (message: string, error?: boolean) => void;
  actor: string;
  activateLive: (connection: ErpNextConnection, backend: ErpNextAdapter, user: string) => void;
  activateDemo: () => void;
}
const Context = createContext<Workspace | undefined>(undefined);
const SELECTED_SITE = 'site-rollout.active-project';

function selectedSite() {
  try { return sessionStorage.getItem(SELECTED_SITE) ?? ''; } catch { return ''; }
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [adapter, setAdapter] = useState<StorageAdapter>(() => {
    const connection = loadErpNextConnection();
    return connection ? new ErpNextAdapter(connection) : demo;
  });
  const [actor, setActor] = useState(() => adapter.mode === 'demo' ? 'Site Coordinator' : 'ERPNext user');
  const [state, setState] = useState<{ source?: StorageAdapter; projects: Project[]; loading: boolean; error?: string }>({ projects: [], loading: true });
  const [selected, setSelected] = useState(selectedSite);
  const [epoch, setEpoch] = useState(0);
  const [toast, setToast] = useState<Toast>();
  const timeout = useRef<number | undefined>(undefined);
  const notify = useCallback((message: string, error = false) => {
    window.clearTimeout(timeout.current);
    setToast({ message, error });
    timeout.current = window.setTimeout(() => setToast(undefined), error ? 7500 : 4500);
  }, []);
  const refresh = useCallback(() => setEpoch((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    setState((previous) => ({ source: adapter, projects: previous.source === adapter ? previous.projects : [], loading: true }));
    async function load() {
      if (adapter.mode === 'demo') await initializeDemo();
      if (adapter instanceof ErpNextAdapter) {
        const user = await adapter.currentUser();
        if (active) setActor(user);
      }
      const projects = await adapter.list('projects');
      if (active) setState({ source: adapter, projects, loading: false });
    }
    void load().catch((error: unknown) => {
      if (active) setState((previous) => ({ ...previous, source: adapter, loading: false, error: errorText(error) }));
    });
    return () => { active = false; };
  }, [adapter, epoch]);

  const projects = state.source === adapter ? state.projects : [];
  const project = projects.find(({ id }) => id === selected) ?? projects[0];
  const selectProject = (id: string) => {
    setSelected(id);
    try { sessionStorage.setItem(SELECTED_SITE, id); } catch { /* The current selection remains in memory. */ }
  };
  const activateLive = (connection: ErpNextConnection, backend: ErpNextAdapter, user: string) => {
    saveErpNextConnection(connection);
    setActor(user);
    selectProject('');
    setAdapter(backend);
  };
  const activateDemo = () => {
    clearErpNextConnection();
    setActor('Site Coordinator');
    selectProject('');
    setAdapter(demo);
  };

  return <Context.Provider value={{
    adapter, projects, project, selectProject, loading: state.loading || state.source !== adapter, error: state.error,
    epoch, refresh, toast, notify, actor, activateLive, activateDemo,
  }}>{children}</Context.Provider>;
}

export function useWorkspace(): Workspace {
  const value = useContext(Context);
  if (!value) throw new Error('WorkspaceProvider is required.');
  return value;
}

export function useResource<T>(load: () => Promise<T>) {
  const { epoch } = useWorkspace();
  const [state, setState] = useState<{ source?: typeof load; data?: T; error?: string; loading: boolean }>({ loading: true });
  useEffect(() => {
    let active = true;
    setState((previous) => ({ source: load, data: previous.source === load ? previous.data : undefined, loading: true }));
    void Promise.resolve().then(load).then((data) => {
      if (active) setState({ source: load, data, loading: false });
    }).catch((error: unknown) => {
      if (active) setState((previous) => ({ ...previous, source: load, error: errorText(error), loading: false }));
    });
    return () => { active = false; };
  }, [load, epoch]);
  return state.source === load ? state : { loading: true, data: undefined, error: undefined };
}

export function useAction() {
  const { notify, refresh } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const run = async (action: () => Promise<unknown>, message?: string, reload = true) => {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    try {
      await action();
      if (reload) refresh();
      if (message) notify(message);
      return true;
    } catch (error) {
      notify(errorText(error), true);
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return { busy, run };
}
