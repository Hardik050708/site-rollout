import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { ImagePlus, Paperclip, Upload, Images } from 'lucide-react';
import { errorText, useWorkspace } from '../app/workspace';
import { photoUpload } from '../lib/photos';
import type { Asset, PhotoCategory, ComparisonStage } from '../types';
import { Button, ErrorNote, Field } from './ui';

export function useAssetUrl(id?: string) {
  const { adapter } = useWorkspace();
  const [state, setState] = useState<{ id?: string; url?: string; error?: string }>({});
  useEffect(() => {
    if (!id) return;
    let active = true;
    let url: string | undefined;
    void adapter.getAssetBlob(id).then((blob) => {
      if (!active) return;
      url = URL.createObjectURL(blob);
      setState({ id, url });
    }).catch((error: unknown) => { if (active) setState({ id, error: errorText(error) }); });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [adapter, id]);
  return id && state.id === id ? state : {};
}

export function AssetImage({ id, label, className = '' }: { id?: string; label: string; className?: string }) {
  const { url, error } = useAssetUrl(id);
  if (!url) return <div className={'asset-placeholder ' + className} title={error}><Images size={21} /><span>{error ? 'Photo unavailable' : id ? 'Loading photo…' : 'No photo'}</span></div>;
  return <img className={className} src={url} alt={label} loading="lazy" />;
}

export function AttachmentLinks({ ids, label = 'Attachment' }: { ids: string[]; label?: string }) {
  return ids.length ? <div className="attachment-links">{ids.map((id, index) => <AttachmentLink key={id} id={id} label={label + ' ' + (index + 1)} />)}</div> : null;
}
function AttachmentLink({ id, label }: { id: string; label: string }) {
  const { url } = useAssetUrl(id);
  return url ? <a className="attachment-link" href={url} target="_blank" rel="noreferrer"><Paperclip size={13} />{label}</a> : null;
}

export function FileDrop({ accept, multiple = false, disabled, text, icon = 'file', onFiles }: {
  accept: string; multiple?: boolean; disabled?: boolean; text: string; icon?: 'file' | 'photo'; onFiles: (files: File[]) => void;
}) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const handle = (files: FileList | null) => {
    if (!disabled && files?.length) onFiles(Array.from(files).slice(0, multiple ? undefined : 1));
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    handle(event.dataTransfer.files);
  };
  return <div className={'file-drop ' + (over ? 'drag-active' : '')}
    onDragOver={(event) => { event.preventDefault(); if (!disabled) setOver(true); }}
    onDragLeave={() => setOver(false)} onDrop={drop}>
    <Button disabled={disabled} variant="ghost" onClick={() => input.current?.click()}>
      {icon === 'photo' ? <ImagePlus size={17} /> : <Upload size={17} />}{text}
    </Button>
    <input ref={input} type="file" aria-label={text} tabIndex={-1} className="sr-only" accept={accept} multiple={multiple} disabled={disabled}
      onChange={(event: ChangeEvent<HTMLInputElement>) => { handle(event.target.files); event.target.value = ''; }} />
  </div>;
}

export function PhotoUpload({ projectId, category, zone, comparisonStage, comparisonKey, single = false, complete, label }: {
  projectId: string; category: PhotoCategory; zone?: string; comparisonStage?: ComparisonStage; comparisonKey?: string; single?: boolean;
  complete: (assets: Asset[]) => void; label?: string;
}) {
  const { adapter, refresh } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  async function save(source: File[]) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    const successes: Asset[] = [];
    const failures: string[] = [];
    for (const file of source) {
      try {
        const photo = await photoUpload(file, { projectId, category, zone: zone?.trim() || undefined, capturedAt: new Date().toISOString(), comparisonStage, comparisonKey });
        successes.push(await adapter.uploadAsset(photo));
      } catch (failure) {
        failures.push(file.name + ' · ' + errorText(failure));
      }
    }
    if (successes.length) { complete(successes); refresh(); }
    if (failures.length) setError(failures.join(' / '));
    lock.current = false;
    setBusy(false);
  }
  return <div className="stack-tight">
    <FileDrop accept="image/jpeg,image/png,image/webp,image/gif,image/avif" text={busy ? 'Compressing and saving…' : label ?? 'Drop photos or browse'}
      icon="photo" multiple={!single} onFiles={(files) => { void save(files); }} disabled={busy} />
    <ErrorNote message={error} />
  </div>;
}

export function PhotoPicker({ name, value, photos, onChange }: {
  name: string; value?: string; photos: Asset[]; onChange: (value: string | undefined) => void;
}) {
  return <Field label={name}><select value={value ?? ''} onChange={(event) => onChange(event.target.value || undefined)}>
    <option value="">Choose a site photo</option>
    {photos.map((photo) => <option key={photo.id} value={photo.id}>{photo.fileName}{photo.zone ? ' · ' + photo.zone : ''}</option>)}
  </select></Field>;
}

export function PhotoCompare({ before, after }: { before?: string; after?: string }) {
  return <div className="compare-grid">
    <figure><AssetImage id={before} label="Before photo" /><figcaption>Before</figcaption></figure>
    <figure><AssetImage id={after} label="After photo" /><figcaption>After</figcaption></figure>
  </div>;
}
