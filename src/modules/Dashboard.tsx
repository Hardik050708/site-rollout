import { useCallback, useState, type FormEvent } from 'react';
import { Activity, ArrowDownRight, ArrowRight, ArrowUpRight, Building2, CalendarDays, CircleGauge, Plus, Search, TriangleAlert, Wallet } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAction, useResource, useWorkspace } from '../app/workspace';
import { Badge, Button, Empty, ErrorNote, Field, Loading, Modal, PageHeader, Panel, Progress } from '../components/ui';
import { actual, applyDailyProgress, baseline, committed, dateToday, money, openSnag, prettyDate, sum } from '../lib/workflows';
import { PROJECT_HEALTH, PROJECT_PHASES, PROJECT_STATUSES, type Project } from '../types';

function ProjectForm({ project, close }: { project?: Project; close: () => void }) {
  const { adapter, selectProject } = useWorkspace();
  const { run, busy } = useAction();
  const [draft, setDraft] = useState(() => project ?? {
    name: '', siteCode: '', city: '', brand: '', manager: '', company: '', currency: 'INR',
    carpetAreaSqft: 0, handoverTargetDate: dateToday(30), phase: 'Recce' as const, status: 'Open' as const,
    health: 'On Track' as const, readinessPercent: 0,
  });
  function set<K extends keyof Project>(key: K, value: Project[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    const saved = await run(async () => {
      if (!draft.name.trim() || !draft.siteCode.trim() || !draft.company.trim()) throw new Error('Enter the project name, site code, and company.');
      const record = await adapter.save('projects', { ...draft, name: draft.name.trim(), siteCode: draft.siteCode.trim(), currency: draft.currency.trim().toUpperCase() });
      selectProject(record.id);
    }, project ? 'Project updates saved.' : 'Project created.');
    if (saved) close();
  }
  return <Modal title={project ? 'Edit project' : 'New fit-out project'} close={close} wide>
    <form className="stack" onSubmit={(event) => { void submit(event); }}>
      <div className="form-grid">
        <Field label="Project name"><input required value={draft.name} onChange={(event) => set('name', event.target.value)} /></Field>
        <Field label="Site code"><input required value={draft.siteCode} onChange={(event) => set('siteCode', event.target.value)} /></Field>
        <Field label="City"><input required value={draft.city} onChange={(event) => set('city', event.target.value)} /></Field>
        <Field label="Brand"><input required value={draft.brand} onChange={(event) => set('brand', event.target.value)} /></Field>
        <Field label="Project manager"><input required value={draft.manager} onChange={(event) => set('manager', event.target.value)} /></Field>
        <Field label="Company"><input required value={draft.company} onChange={(event) => set('company', event.target.value)} /></Field>
        <Field label="Currency (ISO code)"><input value={draft.currency} pattern="[A-Za-z]{3}" required maxLength={3} onChange={(event) => set('currency', event.target.value)} /></Field>
        <Field label="Carpet area (sqft)"><input type="number" min="0" value={draft.carpetAreaSqft} onChange={(event) => set('carpetAreaSqft', Number(event.target.value))} /></Field>
        <Field label="Target handover"><input type="date" required value={draft.handoverTargetDate} onChange={(event) => set('handoverTargetDate', event.target.value)} /></Field>
        <Field label="Phase"><select value={draft.phase} onChange={(event) => set('phase', event.target.value as Project['phase'])}>{PROJECT_PHASES.map((value) => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Project status"><select value={draft.status} onChange={(event) => set('status', event.target.value as Project['status'])}>{PROJECT_STATUSES.map((value) => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Health"><select value={draft.health} onChange={(event) => set('health', event.target.value as Project['health'])}>{PROJECT_HEALTH.map((value) => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Readiness %"><input type="number" min="0" max="100" value={draft.readinessPercent} onChange={(event) => set('readinessPercent', Number(event.target.value))} /></Field>
      </div>
      <div className="modal-actions"><Button onClick={close}>Cancel</Button><Button type="submit" variant="primary" disabled={busy}>Save project</Button></div>
    </form>
  </Modal>;
}

export function Dashboard() {
  const { projects, adapter, selectProject } = useWorkspace();
  const navigate = useNavigate();
  const [city, setCity] = useState('');
  const [brand, setBrand] = useState('');
  const [manager, setManager] = useState('');
  const [search, setSearch] = useState('');
  const [currency, setCurrency] = useState('');
  const [editing, setEditing] = useState<Project | 'new'>();
  const [filter, setFilter] = useState<'all' | 'delayed'>('all');
  const detail = useResource(useCallback(async () => Promise.all(projects.map(async (project) => {
    const [boq, reports, snags, orders, financial] = await Promise.allSettled([
      adapter.getBoq(project.id), adapter.list('dailyReports', project.id), adapter.list('snags', project.id),
      adapter.listPurchaseOrders(project.id), adapter.getPostedPurchaseCost(project.id),
    ]);
    const lines = applyDailyProgress(boq.status === 'fulfilled' ? boq.value?.lines ?? [] : [], reports.status === 'fulfilled' ? reports.value : []);
    return {
      id: project.id, budget: sum(lines, baseline),
      actual: financial.status === 'fulfilled' && financial.value !== undefined ? financial.value : sum(lines, actual),
      committed: orders.status === 'fulfilled' ? committed(orders.value) : 0,
      snags: snags.status === 'fulfilled' ? snags.value.filter(openSnag) : [],
      incomplete: [boq, reports, snags, orders, financial].some((result) => result.status === 'rejected'),
    };
  })), [adapter, projects]));
  const options = (key: 'city' | 'brand' | 'manager') => [...new Set(projects.map((project) => project[key]).filter(Boolean))].sort();
  const cities = options('city');
  const brands = options('brand');
  const managers = options('manager');
  const checked = projects.filter((project) => (!city || project.city === city) && (!brand || project.brand === brand) && (!manager || project.manager === manager)
    && [project.name, project.siteCode, project.brand, project.city].some((part) => part.toLowerCase().includes(search.trim().toLowerCase())));
  const active = checked.filter((project) => project.status === 'Open' || project.status === 'On hold');
  const isDelayed = (project: Project) => active.includes(project) && (project.health === 'Schedule Delay' || Boolean(project.handoverTargetDate && project.handoverTargetDate < dateToday()));
  const delayed = active.filter(isDelayed);
  const currencies = [...new Set(checked.map((project) => project.currency))];
  const budgetCurrency = currencies.includes(currency) ? currency : currencies[0] ?? 'INR';
  const shown = checked.filter((project) => filter !== 'delayed' || isDelayed(project));
  const snapshots = (detail.data ?? []).filter((entry) => checked.some((project) => project.id === entry.id));
  const financials = snapshots.filter((entry) => checked.some((project) => project.id === entry.id && project.currency === budgetCurrency));
  const readiness = active.length ? sum(active, (site) => site.readinessPercent) / active.length : 0;
  const critical = snapshots.flatMap((entry) => entry.snags.filter((snag) => snag.priority === 'Critical'));
  const overdue = [...active].sort((a, b) => a.handoverTargetDate.localeCompare(b.handoverTargetDate)).slice(0, 4);
  const open = (id: string, path = '/boq') => { selectProject(id); navigate(path); };
  const metric = (value: number) => detail.loading && !detail.data ? '—' : money(value, budgetCurrency, true);
  return <div className="stack page-stack">
    <PageHeader title="Control Tower" description="Track site readiness, construction costs, and handovers across your portfolio."
      actions={<Button variant="primary" onClick={() => setEditing('new')}><Plus size={17} />New project</Button>} />
    <div className="metric-grid">
      <div className="metric"><span className="metric-icon"><Building2 size={18} /></span><div><span>Active sites</span><strong>{active.length}</strong></div><small>{checked.length} in portfolio view</small></div>
      <div className="metric"><span className="metric-icon metric-amber"><CalendarDays size={18} /></span><div><span>Delayed sites</span><strong>{delayed.length}</strong></div><button className="text-link" onClick={() => setFilter(filter === 'delayed' ? 'all' : 'delayed')}>{filter === 'delayed' ? 'Show all sites' : 'View delays'}<ArrowDownRight size={14} /></button></div>
      <div className="metric"><span className="metric-icon metric-red"><TriangleAlert size={18} /></span><div><span>Open critical snags</span><strong>{detail.loading && !detail.data ? '—' : critical.length}</strong></div><small>Open or in progress</small></div>
      <div className="metric"><span className="metric-icon metric-green"><CircleGauge size={18} /></span><div><span>Rollout readiness</span><strong>{Math.round(readiness)}%</strong></div><div className="metric-progress"><Progress value={readiness} /></div></div>
    </div>
    <Panel title="Portfolio financials" description={adapter.mode === 'demo' ? 'Measured BOQ cost and submitted purchase orders.' : 'Posted purchase cost and submitted purchase orders.'}
      actions={currencies.length > 1 ? <select aria-label="Financial currency" value={budgetCurrency} onChange={(event) => setCurrency(event.target.value)}>{currencies.map((value) => <option key={value}>{value}</option>)}</select> : <Badge value={budgetCurrency} tone="blue" />}>
      <div className="financial-grid">
        <div><span><Wallet size={17} />BOQ budget</span><strong>{metric(sum(financials, (entry) => entry.budget))}</strong></div>
        <div><span><Building2 size={17} />Committed POs</span><strong>{metric(sum(financials, (entry) => entry.committed))}</strong></div>
        <div><span><Activity size={17} />Actual spend</span><strong>{metric(sum(financials, (entry) => entry.actual))}</strong></div>
      </div>
      {(detail.error || snapshots.some((entry) => entry.incomplete)) && <ErrorNote message={detail.error ?? 'Some portfolio figures are unavailable. Check ERPNext record access.'} />}
    </Panel>
    <Panel title="Site portfolio" description={shown.length + ' of ' + projects.length + ' projects'}>
      <div className="table-filters">
        <label className="search-box"><Search size={16} /><span className="sr-only">Search projects</span><input placeholder="Search sites" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <select aria-label="Filter by city" value={city} onChange={(event) => setCity(event.target.value)}><option value="">All cities</option>{cities.map((value) => <option key={value}>{value}</option>)}</select>
        <select aria-label="Filter by brand" value={brand} onChange={(event) => setBrand(event.target.value)}><option value="">All brands</option>{brands.map((value) => <option key={value}>{value}</option>)}</select>
        <select aria-label="Filter by manager" value={manager} onChange={(event) => setManager(event.target.value)}><option value="">All managers</option>{managers.map((value) => <option key={value}>{value}</option>)}</select>
      </div>
      {!shown.length ? <Empty>No projects match these filters.</Empty> : <div className="table-wrap">
        <table><thead><tr><th>Project</th><th>Manager</th><th>Health</th><th>Phase</th><th>Readiness</th><th>Handover</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{shown.map((project) => <tr key={project.id}>
            <td><button className="site-name text-link" onClick={() => open(project.id)}>{project.name}</button><small>{project.siteCode} · {project.city} · {project.brand}</small></td>
            <td>{project.manager || '—'}</td><td><Badge value={isDelayed(project) ? 'Schedule Delay' : project.health} /></td><td>{project.phase}</td>
            <td><Progress value={project.readinessPercent} label={project.name + ' readiness'} /></td><td className="nowrap">{prettyDate(project.handoverTargetDate)}</td>
            <td><Button variant="ghost" aria-label={'Edit ' + project.name} title="Edit project" onClick={() => setEditing(project)}><ArrowUpRight size={16} /></Button></td>
          </tr>)}</tbody>
        </table>
      </div>}
    </Panel>
    <div className="dashboard-bottom">
      <Panel title="Critical snags" description="Open items requiring site attention">
        {detail.loading && !detail.data ? <Loading /> : critical.length ? <ul className="detail-list">{critical.slice(0, 5).map((snag) => <li key={snag.id}><div><strong>{snag.title}</strong><small>{projects.find((entry) => entry.id === snag.projectId)?.siteCode} · Due {prettyDate(snag.dueDate)}</small></div><Button variant="ghost" aria-label={'Open ' + snag.title} onClick={() => open(snag.projectId, '/snags?snag=' + encodeURIComponent(snag.id))}><ArrowRight size={17} /></Button></li>)}</ul> : <Empty>No open critical snags.</Empty>}
      </Panel>
      <Panel title="Handover schedule" description="Next target dates across active fit-outs">
        {overdue.length ? <ul className="detail-list">{overdue.map((project) => <li key={project.id}><div><strong>{project.name}</strong><small>{project.siteCode} · {prettyDate(project.handoverTargetDate)}</small></div><Badge value={isDelayed(project) ? 'Schedule Delay' : project.phase} /></li>)}</ul> : <Empty>No active handovers.</Empty>}
      </Panel>
    </div>
    {editing && <ProjectForm project={editing === 'new' ? undefined : editing} close={() => setEditing(undefined)} />}
  </div>;
}
