import { useCallback, useState } from 'react';
import { Camera, Download, MapPin, Plus, TriangleAlert } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useResource, useWorkspace } from '../app/workspace';
import { AssetImage, PhotoCompare, PhotoUpload, useAssetUrl } from '../components/assets';
import { Badge, Button, Empty, ErrorNote, Field, Loading, Modal, PageHeader, Panel } from '../components/ui';
import { dateToday, prettyDate } from '../lib/workflows';
import { PHOTO_CATEGORIES, type Asset, type ComparisonStage, type PhotoCategory } from '../types';

type Photo = Extract<Asset, { kind: 'photo' }>;
function AddPhotos({ close }: { close: () => void }) {
  const { project, projects, notify } = useWorkspace();
  const [projectId, setProject] = useState(project?.id ?? '');
  const [category, setCategory] = useState<PhotoCategory>('DPR');
  const [zone, setZone] = useState('');
  const [stage, setStage] = useState<ComparisonStage | ''>('');
  const [pair, setPair] = useState('');
  const [count, setCount] = useState(0);
  return <Modal title="Upload site photos" wide close={close}>
    <div className="stack">
      <div className="form-grid">
        <Field label="Project"><select value={projectId} onChange={(event) => setProject(event.target.value)}>{projects.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></Field>
        <Field label="Category"><select value={category} onChange={(event) => setCategory(event.target.value as PhotoCategory)}>{PHOTO_CATEGORIES.map((value) => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Location / zone"><input value={zone} onChange={(event) => setZone(event.target.value)} placeholder="e.g. Cash wrap" /></Field>
        <Field label="Comparison stage"><select value={stage} onChange={(event) => setStage(event.target.value as typeof stage)}><option value="">No comparison</option><option>Before</option><option>After</option></select></Field>
        {stage && <Field label="Comparison label" wide><input value={pair} onChange={(event) => setPair(event.target.value)} placeholder="Use the same label for the before and after photos" /></Field>}
      </div>
      {projectId && (!stage || pair.trim()) && <PhotoUpload projectId={projectId} category={category} zone={zone} comparisonStage={stage || undefined} comparisonKey={stage ? pair.trim().toLowerCase() : undefined}
        complete={(assets) => { setCount((total) => total + assets.length); notify(assets.length + (assets.length === 1 ? ' photo saved.' : ' photos saved.')); }} />}
      {count > 0 && <p className="success">{count} {count === 1 ? 'photo' : 'photos'} saved in this upload session.</p>}
      <div className="modal-actions"><Button variant="primary" onClick={close}>Done</Button></div>
    </div>
  </Modal>;
}

function PhotoDetail({ photo, close }: { photo: Photo; close: () => void }) {
  const { adapter, selectProject } = useWorkspace();
  const navigate = useNavigate();
  const { url } = useAssetUrl(photo.id);
  const resource = useResource(useCallback(async () => {
    const [assets, snags] = await Promise.all([
      adapter.listAssets({ projectId: photo.projectId, kind: 'photo' }), adapter.list('snags', photo.projectId).catch(() => []),
    ]);
    const snag = snags.find((entry) => entry.beforePhotoId === photo.id || entry.afterPhotoId === photo.id);
    const pair = assets.filter((entry): entry is Photo => entry.kind === 'photo' && Boolean(photo.comparisonKey) && entry.comparisonKey === photo.comparisonKey);
    return {
      before: snag?.beforePhotoId ?? pair.find((entry) => entry.comparisonStage === 'Before')?.id,
      after: snag?.afterPhotoId ?? pair.find((entry) => entry.comparisonStage === 'After')?.id,
    };
  }, [adapter, photo.id, photo.projectId, photo.comparisonKey]));
  const pair = resource.data;
  return <Modal title={photo.fileName} wide close={close}>
    <div className="stack">
      <div className="action-row"><Badge value={photo.category} tone="blue" />{photo.zone && <span className="icon-label"><MapPin size={15} />{photo.zone}</span>}<span className="muted">{new Date(photo.capturedAt).toLocaleString('en-IN')}</span></div>
      {pair?.before && pair.after ? <PhotoCompare before={pair.before} after={pair.after} /> : <AssetImage id={photo.id} label={photo.fileName} className="photo-focus" />}
      <div className="modal-actions">
        {url && <a href={url} download={photo.fileName} className="btn btn-secondary"><Download size={16} />Download</a>}
        <Button variant="primary" onClick={() => { selectProject(photo.projectId); navigate('/snags?photo=' + encodeURIComponent(photo.id)); }}><TriangleAlert size={16} />Create snag from photo</Button>
      </div>
    </div>
  </Modal>;
}

export function Gallery() {
  const { adapter, projects } = useWorkspace();
  const [projectId, setProject] = useState('');
  const [category, setCategory] = useState<PhotoCategory | ''>('');
  const [from, setFrom] = useState('');
  const [through, setThrough] = useState('');
  const [upload, setUpload] = useState(false);
  const [detail, setDetail] = useState<Photo>();
  const resource = useResource(useCallback(() => adapter.listAssets({
    kind: 'photo', projectId: projectId || undefined, category: category || undefined, from: from || undefined, through: through || undefined,
  }), [adapter, projectId, category, from, through]));
  const photos = (resource.data ?? []).filter((asset): asset is Photo => asset.kind === 'photo');
  return <div className="stack page-stack">
    <PageHeader title="Photo Gallery" description="Browse site evidence across projects and compare before and after photos."
      actions={<Button variant="primary" disabled={!projects.length} onClick={() => setUpload(true)}><Plus size={16} />Upload photos</Button>} />
    <Panel title="Site photos" description={photos.length + (photos.length === 1 ? ' photo' : ' photos')}>
      <div className="table-filters gallery-filters">
        <Field label="Project"><select value={projectId} onChange={(event) => setProject(event.target.value)}><option value="">All projects</option>{projects.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></Field>
        <Field label="Module"><select value={category} onChange={(event) => setCategory(event.target.value as typeof category)}><option value="">All modules</option>{PHOTO_CATEGORIES.map((value) => <option key={value}>{value}</option>)}</select></Field>
        <Field label="From date"><input type="date" max={through || undefined} value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
        <Field label="Through date"><input type="date" min={from || undefined} max={dateToday(1)} value={through} onChange={(event) => setThrough(event.target.value)} /></Field>
        {(category || projectId || from || through) && <Button variant="ghost" onClick={() => { setFrom(''); setThrough(''); setCategory(''); setProject(''); }}>Clear filters</Button>}
      </div>
      <ErrorNote message={resource.error} />
      {resource.loading && !resource.data ? <Loading /> : photos.length ? <div className="photo-grid">
        {photos.map((photo) => <button key={photo.id} type="button" className="photo-card" onClick={() => setDetail(photo)}>
          <AssetImage id={photo.id} label={photo.fileName} className="photo-thumbnail" />
          <div className="photo-details"><div className="action-row justify-between"><Badge value={photo.category} tone="blue" />{photo.comparisonStage && <Badge value={photo.comparisonStage} />}</div>
            <strong>{photo.zone || photo.fileName}</strong><small>{projects.find((entry) => entry.id === photo.projectId)?.siteCode ?? photo.projectId} · {prettyDate(photo.capturedAt)}</small></div>
        </button>)}
      </div> : <Empty><Camera size={20} />No site photos match these filters.</Empty>}
    </Panel>
    {upload && <AddPhotos close={() => setUpload(false)} />}
    {detail && <PhotoDetail photo={detail} close={() => setDetail(undefined)} />}
  </div>;
}
