import { useCallback, useState, type FormEvent, type MouseEvent } from 'react';
import { Crosshair, MapPin, MessageSquare, Plus } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import planSample from '../assets/sample-floor-plan.svg';
import { useAction, useResource, useWorkspace } from '../app/workspace';
import { FileDrop, PhotoCompare, PhotoPicker, PhotoUpload, useAssetUrl } from '../components/assets';
import { Badge, Button, Empty, ErrorNote, Field, Loading, Modal, PageHeader, Panel } from '../components/ui';
import { openSnag, prettyDate } from '../lib/workflows';
import { SNAG_PRIORITIES, SNAG_STATUSES, TRADES, type Asset, type PlanPoint, type Project, type Snag, type Vendor } from '../types';

type NewSnag = { position?: PlanPoint; beforePhotoId?: string };
function SnagForm({ project, vendors, photos, initial, created, number, close }: {
  project: Project; vendors: Vendor[]; photos: Asset[]; initial?: Snag; created?: NewSnag; number?: number; close: () => void;
}) {
  const { adapter, actor } = useWorkspace();
  const { run, busy } = useAction();
  const [draft, setDraft] = useState<Omit<Snag, 'id' | 'revision'> & { id?: string; revision?: string }>(() => initial ?? {
    projectId: project.id, title: '', description: '', trade: 'Civil', priority: 'Medium', status: 'Open',
    openedAt: new Date().toISOString(), comments: [], ...created,
  });
  const [comment, setComment] = useState('');
  const [pair] = useState(() => initial?.id ?? crypto.randomUUID());
  function set<K extends keyof Snag>(key: K, value: Snag[K]) { setDraft((current) => ({ ...current, [key]: value })); }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await run(async () => {
      if (!draft.title.trim()) throw new Error('Enter a snag title.');
      const body = { ...draft, title: draft.title.trim(), comments: comment.trim()
        ? [...draft.comments, { id: crypto.randomUUID(), author: actor, postedAt: new Date().toISOString(), text: comment.trim() }]
        : draft.comments };
      if (draft.id && draft.revision) return adapter.save('snags', { ...body, id: draft.id, revision: draft.revision });
      const { id, revision, ...fields } = body;
      if (id || revision) throw new Error('Reload the snag before saving.');
      return adapter.save('snags', fields);
    }, 'Snag saved.')) close();
  }
  return <Modal title={initial ? (number ? 'Snag ' + number : 'Edit snag') : 'New snag'} close={close} drawer>
    <form className="stack" onSubmit={(event) => { void submit(event); }}>
      <div className="form-grid">
        <Field label="Snag title" wide><input required autoFocus value={draft.title} onChange={(event) => set('title', event.target.value)} /></Field>
        <Field label="Description" wide><textarea value={draft.description} onChange={(event) => set('description', event.target.value)} /></Field>
        <Field label="Trade"><select value={draft.trade} onChange={(event) => set('trade', event.target.value as Snag['trade'])}>{TRADES.map((value) => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Contractor"><select value={draft.contractorId ?? ''} onChange={(event) => set('contractorId', event.target.value || undefined)}><option value="">Unassigned</option>{vendors.map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name}</option>)}</select></Field>
        <Field label="Priority"><select value={draft.priority} onChange={(event) => set('priority', event.target.value as Snag['priority'])}>{SNAG_PRIORITIES.map((value) => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Status"><select value={draft.status} onChange={(event) => set('status', event.target.value as Snag['status'])}>{SNAG_STATUSES.map((value) => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Due date"><input type="date" value={draft.dueDate ?? ''} onChange={(event) => set('dueDate', event.target.value || undefined)} /></Field>
      </div>
      {draft.position && <p className="icon-label"><MapPin size={16} />Pinned to {draft.position.floorPlanAssetId ? 'uploaded floor plan' : 'sample floor plan'}</p>}
      <fieldset className="field-box stack-tight">
        <legend>Before and closure evidence</legend>
        <PhotoCompare before={draft.beforePhotoId} after={draft.afterPhotoId} />
        <PhotoPicker name="Before photo" value={draft.beforePhotoId} photos={photos} onChange={(id) => set('beforePhotoId', id)} />
        <PhotoUpload projectId={project.id} category="Snag" comparisonStage="Before" comparisonKey={pair} single label="Upload before photo" complete={([entry]) => { if (entry) set('beforePhotoId', entry.id); }} />
        <PhotoPicker name="After photo" value={draft.afterPhotoId} photos={photos} onChange={(id) => set('afterPhotoId', id)} />
        <PhotoUpload projectId={project.id} category="Snag" comparisonStage="After" comparisonKey={pair} single label="Upload closure photo" complete={([entry]) => { if (entry) set('afterPhotoId', entry.id); }} />
      </fieldset>
      <fieldset className="field-box stack-tight">
        <legend>Comments</legend>
        {draft.comments.map((entry) => <div className="comment" key={entry.id}><strong>{entry.author}</strong><small>{prettyDate(entry.postedAt)}</small><p>{entry.text}</p></div>)}
        <Field label="Add comment"><textarea rows={2} value={comment} onChange={(event) => setComment(event.target.value)} /></Field>
      </fieldset>
      <div className="modal-actions"><Button onClick={close}>Cancel</Button><Button type="submit" variant="primary" disabled={busy}>Save snag</Button></div>
    </form>
  </Modal>;
}

type Editor = { existing: Snag; number: number } | { draft: NewSnag };
const pinColor = (status: Snag['status']) => status === 'Open' ? 'pin-red' : status === 'In Progress' ? 'pin-amber' : 'pin-green';

export function Snags({ project }: { project: Project }) {
  const { adapter } = useWorkspace();
  const { run, busy } = useAction();
  const [params, setParams] = useSearchParams();
  const [editor, setEditor] = useState<Editor>();
  const [status, setStatus] = useState('');
  const [pinMode, setPinMode] = useState(false);
  const asset = useAssetUrl(project.floorPlanAssetId);
  const resource = useResource(useCallback(async () => {
    const [snags, vendors, photos] = await Promise.all([
      adapter.list('snags', project.id), adapter.listVendors().catch(() => []), adapter.listAssets({ projectId: project.id, kind: 'photo' }),
    ]);
    return { snags: snags.sort((a, b) => a.openedAt.localeCompare(b.openedAt) || a.id.localeCompare(b.id)), vendors, photos };
  }, [adapter, project.id]));
  const data = resource.data;
  const photoId = params.get('photo');
  const snagId = params.get('snag');
  const entries = (data?.snags ?? []).map((snag, index) => ({ snag, number: index + 1 }));
  const selected = entries.find(({ snag }) => snag.id === snagId);
  const fromPhoto = data?.photos.find(({ id }) => id === photoId);
  const current = editor ?? (selected ? { existing: selected.snag, number: selected.number } : fromPhoto ? { draft: { beforePhotoId: fromPhoto.id } } : undefined);
  const visible = entries.filter(({ snag }) => !status || status === snag.status);
  const pinned = visible.filter(({ snag }) => snag.position && snag.position.floorPlanAssetId === project.floorPlanAssetId);
  const open = entries.filter(({ snag }) => openSnag(snag)).length;
  const ready = !project.floorPlanAssetId || Boolean(asset.url);
  const close = () => {
    setEditor(undefined);
    if (photoId || snagId) setParams({}, { replace: true });
  };
  function createPin(x: number, y: number) {
    if (!ready || !data) return;
    setPinMode(false);
    setEditor({ draft: { position: { x, y, floorPlanAssetId: project.floorPlanAssetId } } });
  }
  function drop(event: MouseEvent<HTMLDivElement>) {
    if (!pinMode) return;
    const rect = event.currentTarget.getBoundingClientRect();
    createPin(Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)), Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)));
  }
  async function upload(file: File) {
    await run(async () => {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 15 * 1024 * 1024 || !file.size) throw new Error('Upload a PNG, JPEG, or WebP floor plan under 15 MB.');
      const bitmap = await createImageBitmap(file);
      bitmap.close();
      const saved = await adapter.uploadAsset({ projectId: project.id, kind: 'floorPlan', fileName: file.name, capturedAt: new Date().toISOString(), blob: file });
      await adapter.save('projects', { ...project, floorPlanAssetId: saved.id });
    }, 'Floor plan uploaded.');
  }
  return <div className="stack page-stack">
    <PageHeader title="Floor Plan & Snags" description={project.siteCode + ' · Pin punch-list items, assign trades, and verify closure.'}
      actions={<Button variant="primary" disabled={!data} onClick={() => setEditor({ draft: {} })}><Plus size={16} />New snag</Button>} />
    <ErrorNote message={resource.error} />
    <div className="plan-layout">
      <Panel title="Retail floor plan" description={project.floorPlanAssetId ? 'Uploaded floor plan' : 'Sample retail layout'}
        actions={<Button aria-pressed={pinMode} disabled={!ready || !data} onClick={() => setPinMode(!pinMode)}><Crosshair size={16} />{pinMode ? 'Cancel pin' : 'Drop pin'}</Button>}>
        <div className="panel-pad stack-tight">
          <div className="plan-toolbar"><div className="action-row"><Badge value="Open" /><Badge value="In Progress" /><Badge value="Verified" /></div>
            {pinMode && <Button variant="ghost" onClick={() => createPin(.5, .5)}>Add centered pin</Button>}</div>
          {pinMode && <p className="muted">Click the plan to position a new snag.</p>}
          {ready ? <div className={'floor-plan ' + (pinMode ? 'pin-placement' : '')} onClick={drop}>
            <img src={asset.url ?? planSample} alt="Retail floor plan with stockroom, sales floor, cash wrap, and mall entrance" />
            {pinned.map(({ snag, number }) => snag.position && <button key={snag.id} className={'plan-pin ' + pinColor(snag.status)}
              style={{ left: 100 * snag.position.x + '%', top: 100 * snag.position.y + '%' }}
              title={snag.title} aria-label={'Pin ' + number + ': ' + snag.title} onClick={(event) => {
                event.stopPropagation(); setPinMode(false); setEditor({ existing: snag, number });
              }}>{number}</button>)}
          </div> : asset.error ? <ErrorNote message={asset.error} /> : <Loading>Loading floor plan…</Loading>}
          <div className="action-row">
            <FileDrop accept="image/png,image/jpeg,image/webp" disabled={busy} text="Upload floor plan" onFiles={([file]) => { if (file) void upload(file); }} />
            {project.floorPlanAssetId && <Button disabled={busy} onClick={() => { void run(() => adapter.save('projects', { ...project, floorPlanAssetId: undefined }), 'Sample plan selected.'); }}>Use sample plan</Button>}
          </div>
        </div>
      </Panel>
      <Panel title="Snag register" description={open + ' open or in progress'}>
        <div className="table-filters"><select aria-label="Filter snag status" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option>{SNAG_STATUSES.map((value) => <option key={value}>{value}</option>)}</select></div>
        {resource.loading && !data ? <Loading /> : visible.length ? <ul className="detail-list snag-list">
          {visible.map(({ snag, number }) => <li key={snag.id}>
            <span className={'number-chip ' + pinColor(snag.status)}>{number}</span>
            <div><button className="text-link text-left" onClick={() => setEditor({ existing: snag, number })}>{snag.title}</button>
              <small>{snag.trade} · Due {prettyDate(snag.dueDate)}</small>
              <div className="action-row mt-2"><Badge value={snag.status} /><Badge value={snag.priority} />{snag.comments.length > 0 && <span className="icon-label"><MessageSquare size={13} />{snag.comments.length}</span>}</div>
            </div>
          </li>)}
        </ul> : <Empty>No snags match this view.</Empty>}
      </Panel>
    </div>
    {current && data && <SnagForm key={'existing' in current ? current.existing.id : 'new'} project={project} vendors={data.vendors} photos={data.photos}
      initial={'existing' in current ? current.existing : undefined} number={'existing' in current ? current.number : undefined} created={'draft' in current ? current.draft : undefined} close={close} />}
  </div>;
}
