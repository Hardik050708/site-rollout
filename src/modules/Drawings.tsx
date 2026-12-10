import { useCallback, useState, type FormEvent } from 'react';
import { Clock3, Download, FileStack, Plus } from 'lucide-react';
import { useAction, useResource, useWorkspace } from '../app/workspace';
import { FileDrop, useAssetUrl } from '../components/assets';
import { Badge, Button, Empty, ErrorNote, Field, Loading, Modal, PageHeader, Panel } from '../components/ui';
import { prettyDate } from '../lib/workflows';
import { DRAWING_STATUSES, type DrawingRevision, type Project } from '../types';

function DrawingEdit({ project, current, close, revisions }: { project: Project; current?: DrawingRevision; close: () => void; revisions: DrawingRevision[] }) {
  const { adapter, actor } = useWorkspace();
  const { busy, run } = useAction();
  const [code, setCode] = useState(current?.drawingCode ?? '');
  const [title, setTitle] = useState(current?.title ?? '');
  const [version, setVersion] = useState(current?.version ?? 'v1.0');
  const [status, setStatus] = useState<DrawingRevision['status']>(current?.status ?? 'Under Review');
  const [note, setNote] = useState('');
  const [source, setSource] = useState<File>();
  const [staged, setStaged] = useState<string>();
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await run(async () => {
      if (!code.trim() || !title.trim() || !version.trim()) throw new Error('Enter a drawing code, title, and version.');
      if (revisions.some((entry) => entry.id !== current?.id && entry.drawingCode.toLowerCase() === code.trim().toLowerCase() && entry.version.toLowerCase() === version.trim().toLowerCase())) {
        throw new Error('This drawing version already exists.');
      }
      const timestamp = new Date().toISOString();
      let assetId = current?.assetId ?? staged;
      if (!assetId) {
        if (!source || !source.size || source.size > 15 * 1024 * 1024 || !/\.(pdf|jpe?g|png|webp|dwg|dxf)$/i.test(source.name)) {
          throw new Error('Choose a PDF, PNG, JPEG, WebP, DWG, or DXF drawing under 15 MB.');
        }
        assetId = (await adapter.uploadAsset({ projectId: project.id, kind: 'drawing', fileName: source.name, capturedAt: timestamp, blob: source })).id;
        setStaged(assetId);
      }
      const auditTrail = [...(current?.auditTrail ?? [])];
      if (!current || current.status !== status || note.trim()) {
        auditTrail.push({ id: crypto.randomUUID(), actor, timestamp, status, note: note.trim() || (current ? 'Status updated.' : 'Revision uploaded.') });
      }
      const fields = {
        projectId: project.id, drawingCode: code.trim(), title: title.trim(), version: version.trim(),
        status, uploadedAt: current?.uploadedAt ?? timestamp, assetId, auditTrail,
      };
      return adapter.save('drawings', current ? { ...fields, id: current.id, revision: current.revision } : fields);
    }, 'Drawing revision saved.')) close();
  }
  return <Modal title={current ? 'Update drawing approval' : 'Upload drawing revision'} close={close} wide>
    <form className="stack" onSubmit={(event) => { void submit(event); }}>
      <div className="form-grid">
        <Field label="Drawing code"><input required readOnly={Boolean(current)} value={code} onChange={(event) => setCode(event.target.value)} placeholder="A-101" /></Field>
        <Field label="Revision"><input required readOnly={Boolean(current)} value={version} onChange={(event) => setVersion(event.target.value)} placeholder="v1.1 or GFC Approved" /></Field>
        <Field label="Title" wide><input required value={title} onChange={(event) => setTitle(event.target.value)} /></Field>
        <Field label="Approval status"><select value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>{DRAWING_STATUSES.map((value) => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Audit note" wide><textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} /></Field>
      </div>
      {!current && <><FileDrop accept=".pdf,.png,.jpg,.jpeg,.webp,.dwg,.dxf" text="Drop drawing or browse" disabled={busy} onFiles={([file]) => { setSource(file); setStaged(undefined); }} />{source && <span className="file-label"><FileStack size={16} />{source.name}</span>}</>}
      <div className="modal-actions"><Button onClick={close}>Cancel</Button><Button type="submit" variant="primary" disabled={busy || (!current && !source)}>Save revision</Button></div>
    </form>
  </Modal>;
}

function Audit({ drawing, close }: { drawing: DrawingRevision; close: () => void }) {
  const { adapter } = useWorkspace();
  const { url, error } = useAssetUrl(drawing.assetId);
  const attachment = useResource(useCallback(async () => {
    const assets = await adapter.listAssets({ projectId: drawing.projectId, kind: 'drawing' });
    return assets.find((asset) => asset.id === drawing.assetId);
  }, [adapter, drawing.projectId, drawing.assetId]));
  return <Modal title={drawing.drawingCode + ' · ' + drawing.version} close={close}>
    <div className="stack">
      <div className="action-row justify-between"><h3>Approval history</h3><Badge value={drawing.status} /></div>
      {drawing.auditTrail.length ? <ol className="audit-list">{drawing.auditTrail.map((entry) => <li key={entry.id}><Clock3 size={15} /><div><strong>{entry.status}</strong><p>{entry.note}</p><small>{entry.actor} · {new Date(entry.timestamp).toLocaleString('en-IN')}</small></div></li>)}</ol> : <Empty>No approval changes recorded.</Empty>}
      <ErrorNote message={error} />
      <div className="modal-actions">{url && <a className="btn btn-secondary" href={url} download={attachment.data?.fileName ?? drawing.drawingCode + '-' + drawing.version}><Download size={16} />Download drawing</a>}<Button variant="primary" onClick={close}>Done</Button></div>
    </div>
  </Modal>;
}

export function Drawings({ project }: { project: Project }) {
  const { adapter } = useWorkspace();
  const [editing, setEditing] = useState<DrawingRevision | 'new'>();
  const [audit, setAudit] = useState<DrawingRevision>();
  const [status, setStatus] = useState('');
  const resource = useResource(useCallback(() => adapter.list('drawings', project.id), [adapter, project.id]));
  const records = resource.data ?? [];
  const revisions = [...records].filter((entry) => !status || entry.status === status).sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  return <div className="stack page-stack">
    <PageHeader title="Design Revisions" description={project.siteCode + ' · Manage drawing versions and review the approval history.'}
      actions={<Button variant="primary" disabled={resource.loading && !resource.data} onClick={() => setEditing('new')}><Plus size={16} />Upload revision</Button>} />
    <ErrorNote message={resource.error} />
    <Panel title="Drawing register" description={records.length + ' revisions tracked'}>
      <div className="table-filters"><select aria-label="Filter drawing status" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All approval states</option>{DRAWING_STATUSES.map((value) => <option key={value}>{value}</option>)}</select></div>
      {resource.loading && !resource.data ? <Loading /> : revisions.length ? <div className="table-wrap"><table><thead><tr><th>Drawing</th><th>Version</th><th>Status</th><th>Uploaded</th><th>Actions</th></tr></thead><tbody>
        {revisions.map((drawing) => <tr key={drawing.id}><td><strong>{drawing.drawingCode}</strong><small>{drawing.title}</small></td><td>{drawing.version}</td><td><Badge value={drawing.status} /></td><td>{prettyDate(drawing.uploadedAt)}</td>
          <td><div className="action-row"><Button variant="ghost" onClick={() => setAudit(drawing)}><Clock3 size={15} />Audit trail</Button><Button onClick={() => setEditing(drawing)}>Update</Button></div></td></tr>)}
      </tbody></table></div> : <Empty>No drawing revisions match this view.</Empty>}
    </Panel>
    {editing && <DrawingEdit project={project} revisions={records} current={editing === 'new' ? undefined : editing} close={() => setEditing(undefined)} />}
    {audit && <Audit drawing={audit} close={() => setAudit(undefined)} />}
  </div>;
}
