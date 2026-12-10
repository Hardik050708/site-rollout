import { useCallback, useState, type FormEvent } from 'react';
import { ClipboardCheck, Plus } from 'lucide-react';
import { useAction, useResource, useWorkspace } from '../app/workspace';
import { AttachmentLinks, PhotoUpload } from '../components/assets';
import { Badge, Button, Empty, ErrorNote, Field, Loading, Modal, PageHeader, Panel } from '../components/ui';
import { dateToday, prettyDate } from '../lib/workflows';
import { RECCE_AREAS, type Project, type RecceCheck, type RecceChecklist, type RecceResult } from '../types';

const labels = [
  'Slab levels, floor condition, and finishes',
  'Electrical load, DB, and service points',
  'Duct routing, fresh air, and landlord connection',
  'Storefront dimensions and sign band clearance',
  'Work permits, access, and mall rules',
];
const results = ['Pending', 'Pass', 'Fail', 'NA'] as const;

function RecceForm({ project, initial, close }: { project: Project; initial?: RecceChecklist; close: () => void }) {
  const { adapter, actor } = useWorkspace();
  const { run, busy } = useAction();
  const [draft, setDraft] = useState(() => initial ?? {
    projectId: project.id, surveyedOn: dateToday(), surveyedBy: actor,
    checks: RECCE_AREAS.map((area, index): RecceCheck => ({ id: crypto.randomUUID(), area, label: labels[index] ?? area, result: 'Pending', measurement: '', notes: '', photoIds: [] })),
  });
  const update = (id: string, change: Partial<RecceCheck>) =>
    setDraft((current) => ({ ...current, checks: current.checks.map((item) => item.id === id ? { ...item, ...change } : item) }));
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await run(() => adapter.save('recce', draft), 'Site survey saved.')) close();
  }
  return <Modal title={initial ? 'Edit site survey' : 'New site survey'} close={close} wide>
    <form className="stack" onSubmit={(event) => { void submit(event); }}>
      <div className="form-grid">
        <Field label="Survey date"><input type="date" required value={draft.surveyedOn} onChange={(event) => setDraft({ ...draft, surveyedOn: event.target.value })} /></Field>
        <Field label="Surveyed by"><input required value={draft.surveyedBy} onChange={(event) => setDraft({ ...draft, surveyedBy: event.target.value })} /></Field>
      </div>
      {draft.checks.map((check) => <fieldset key={check.id} className="field-box stack-tight">
        <legend>{check.area}</legend>
        <p className="muted">{check.label}</p>
        <div className="toggle-row" aria-label={check.area + ' result'}>{results.map((result) => <Button key={result} aria-pressed={check.result === result} onClick={() => update(check.id, { result: result as RecceResult })}>{result}</Button>)}</div>
        <div className="form-grid">
          <Field label="Measurement"><input value={check.measurement} onChange={(event) => update(check.id, { measurement: event.target.value })} placeholder="e.g. 32 kW or 12 TR" /></Field>
          <Field label="Notes"><textarea value={check.notes} rows={2} onChange={(event) => update(check.id, { notes: event.target.value })} /></Field>
        </div>
        <AttachmentLinks ids={check.photoIds} label="Survey photo" />
        <PhotoUpload projectId={project.id} category="Recce" zone={check.area} label={'Add ' + check.area + ' photos'} complete={(assets) => {
          setDraft((current) => ({ ...current, checks: current.checks.map((item) => item.id === check.id ? { ...item, photoIds: [...item.photoIds, ...assets.map(({ id }) => id)] } : item) }));
        }} />
      </fieldset>)}
      <div className="modal-actions"><Button onClick={close}>Cancel</Button><Button type="submit" variant="primary" disabled={busy}>Save survey</Button></div>
    </form>
  </Modal>;
}

export function Recce({ project }: { project: Project }) {
  const { adapter } = useWorkspace();
  const [selected, setSelected] = useState('');
  const [editing, setEditing] = useState<RecceChecklist | 'new'>();
  const resource = useResource(useCallback(() => adapter.list('recce', project.id), [adapter, project.id]));
  const surveys = [...(resource.data ?? [])].sort((a, b) => b.surveyedOn.localeCompare(a.surveyedOn));
  const survey = surveys.find((entry) => entry.id === selected) ?? surveys[0];
  const count = (result: RecceResult) => survey?.checks.filter((check) => check.result === result).length ?? 0;
  return <div className="stack page-stack">
    <PageHeader title="Recce & Site Survey" description={project.siteCode + ' · Verify site conditions before releasing construction.'} actions={<Button variant="primary" onClick={() => setEditing('new')}><Plus size={16} />New survey</Button>} />
    <ErrorNote message={resource.error} />
    {resource.loading && !resource.data ? <Loading /> : survey ? <>
      <div className="mini-stat-grid">
        {results.map((status) => <div key={status}><span>{status === 'NA' ? 'Not applicable' : status}</span><strong>{count(status)}</strong></div>)}
      </div>
      <Panel title="Readiness checklist" description={prettyDate(survey.surveyedOn) + ' · Surveyed by ' + survey.surveyedBy}
        actions={<div className="action-row"><select aria-label="Select survey" value={survey.id} onChange={(event) => setSelected(event.target.value)}>{surveys.map((entry) => <option key={entry.id} value={entry.id}>{prettyDate(entry.surveyedOn)} · {entry.surveyedBy}</option>)}</select><Button onClick={() => setEditing(survey)}>Edit survey</Button></div>}>
        <ul className="detail-list recce-list">{survey.checks.map((check) => <li key={check.id}>
          <span className="list-icon"><ClipboardCheck size={17} /></span>
          <div><strong>{check.area}</strong><small>{check.label}</small>{check.measurement && <span className="measurement">{check.measurement}</span>}{check.notes && <p>{check.notes}</p>}<AttachmentLinks ids={check.photoIds} label="Survey photo" /></div>
          <Badge value={check.result} />
        </li>)}</ul>
      </Panel>
    </> : <Panel><Empty>No survey yet. Create one to verify the five readiness areas.</Empty></Panel>}
    {editing && <RecceForm project={project} initial={editing === 'new' ? undefined : editing} close={() => setEditing(undefined)} />}
  </div>;
}
