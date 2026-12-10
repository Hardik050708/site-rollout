import { useCallback, useState, type FormEvent } from 'react';
import { CalendarDays, Clipboard, PackageCheck, Plus, Users } from 'lucide-react';
import { useAction, useResource, useWorkspace } from '../app/workspace';
import { AttachmentLinks, PhotoUpload } from '../components/assets';
import { Badge, Button, Empty, ErrorNote, Field, Loading, Modal, PageHeader, Panel, Progress } from '../components/ui';
import { applyDailyProgress, copyText, dateToday, prettyDate, reportText, sum } from '../lib/workflows';
import { TRADES, type BoqLine, type DailyReport, type MaterialDelivery, type Project, type Vendor } from '../types';
import type { RecordWrite } from '../storage/StorageAdapter';

function DprForm({ project, lines, vendors, initial, close }: { project: Project; lines: BoqLine[]; vendors: Vendor[]; initial?: DailyReport; close: () => void }) {
  const { adapter } = useWorkspace();
  const { run, busy } = useAction();
  const [draft, setDraft] = useState<RecordWrite<DailyReport>>(() => initial ?? { projectId: project.id, date: dateToday(), summary: '', weather: '', blockers: '', labor: [], progress: [], deliveries: [], photoIds: [] });
  function updateDelivery(id: string, update: (entry: MaterialDelivery) => MaterialDelivery) {
    setDraft((current) => ({ ...current, deliveries: current.deliveries.map((entry) => entry.id === id ? update(entry) : entry) }));
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (await run(() => adapter.save('dailyReports', { ...draft, summary: draft.summary.trim(), labor: draft.labor.filter((entry) => entry.headcount > 0) }), 'Daily progress report saved.')) close();
  }
  return <Modal title={initial ? 'Edit daily progress report' : 'New daily progress report'} close={close} wide>
    <form className="stack" onSubmit={(event) => { void save(event); }}>
      <div className="form-grid">
        <Field label="Report date"><input type="date" required value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} /></Field>
        <Field label="Weather"><input value={draft.weather} onChange={(event) => setDraft({ ...draft, weather: event.target.value })} placeholder="Indoor / dry" /></Field>
        <Field label="Work summary" wide><textarea required value={draft.summary} onChange={(event) => setDraft({ ...draft, summary: event.target.value })} /></Field>
        <Field label="Weather and site blockers" wide><textarea rows={2} value={draft.blockers} onChange={(event) => setDraft({ ...draft, blockers: event.target.value })} /></Field>
      </div>
      <fieldset className="field-box form-grid">
        <legend>Labor headcount by trade</legend>
        {TRADES.map((trade) => <Field key={trade} label={trade}><input type="number" min="0" step="1" value={draft.labor.find((entry) => entry.trade === trade)?.headcount ?? ''}
          onChange={(event) => setDraft({ ...draft, labor: [...draft.labor.filter((entry) => entry.trade !== trade), { trade, headcount: Number(event.target.value) }] })} placeholder="0" /></Field>)}
      </fieldset>
      <fieldset className="field-box stack-tight">
        <legend>BOQ progress</legend>
        {lines.length ? <Field label="Add BOQ item"><select value="" onChange={(event) => {
          if (event.target.value) setDraft({ ...draft, progress: [...draft.progress, { boqLineId: event.target.value, percent: 0 }] });
        }}><option value="">Choose a BOQ item</option>{lines.filter((line) => !draft.progress.some((entry) => entry.boqLineId === line.id)).map((line) => <option key={line.id} value={line.id}>{line.itemCode} · {line.description}</option>)}</select></Field> :
          <p className="muted">Import a BOQ to measure item progress here.</p>}
        {draft.progress.map((entry) => {
          const line = lines.find(({ id }) => id === entry.boqLineId);
          return <div className="range-row" key={entry.boqLineId}>
            <Field label={(line?.itemCode ?? 'BOQ item') + ' · ' + (line?.description ?? entry.boqLineId)}><input type="range" min="0" max="100" value={entry.percent} onChange={(event) => setDraft({ ...draft, progress: draft.progress.map((value) => value.boqLineId === entry.boqLineId ? { ...value, percent: Number(event.target.value) } : value) })} /></Field>
            <strong>{entry.percent}%</strong><Button variant="ghost" onClick={() => setDraft({ ...draft, progress: draft.progress.filter((value) => value.boqLineId !== entry.boqLineId) })}>Remove</Button>
          </div>;
        })}
      </fieldset>
      <fieldset className="field-box stack-tight">
        <legend>Work photos</legend>
        <AttachmentLinks ids={draft.photoIds} label="DPR photo" />
        <PhotoUpload projectId={project.id} category="DPR" complete={(assets) => setDraft((current) => ({ ...current, photoIds: [...current.photoIds, ...assets.map(({ id }) => id)] }))} />
      </fieldset>
      <div className="action-row justify-between"><h3>Material deliveries</h3><Button onClick={() => setDraft({ ...draft, deliveries: [...draft.deliveries, { id: crypto.randomUUID(), reference: '', description: '', photoIds: [] }] })}><Plus size={16} />Add receipt (GRN)</Button></div>
      {draft.deliveries.map((delivery) => <fieldset key={delivery.id} className="field-box stack-tight">
        <legend>Receipt {delivery.reference}</legend>
        <div className="form-grid">
          <Field label="GRN / docket reference"><input required value={delivery.reference} onChange={(event) => updateDelivery(delivery.id, (entry) => ({ ...entry, reference: event.target.value }))} /></Field>
          <Field label="Vendor"><select value={delivery.vendorId ?? ''} onChange={(event) => updateDelivery(delivery.id, (entry) => ({ ...entry, vendorId: event.target.value || undefined }))}><option value="">Select vendor</option>{vendors.map((vendor) => <option value={vendor.id} key={vendor.id}>{vendor.name}</option>)}</select></Field>
          <Field label="Materials received" wide><input required value={delivery.description} onChange={(event) => updateDelivery(delivery.id, (entry) => ({ ...entry, description: event.target.value }))} /></Field>
        </div>
        <AttachmentLinks ids={delivery.photoIds} label="Receipt photo" />
        <PhotoUpload projectId={project.id} category="GRN/Material" zone={delivery.reference} label="Add GRN photos" complete={(assets) => updateDelivery(delivery.id, (entry) => ({ ...entry, photoIds: [...entry.photoIds, ...assets.map(({ id }) => id)] }))} />
        <Button className="self-start" variant="ghost" onClick={() => setDraft({ ...draft, deliveries: draft.deliveries.filter((entry) => entry.id !== delivery.id) })}>Remove receipt</Button>
      </fieldset>)}
      <div className="modal-actions"><Button onClick={close}>Cancel</Button><Button type="submit" variant="primary" disabled={busy}>Save daily report</Button></div>
    </form>
  </Modal>;
}

export function Dpr({ project }: { project: Project }) {
  const { adapter } = useWorkspace();
  const { busy, run } = useAction();
  const [editing, setEditing] = useState<DailyReport | 'new'>();
  const resource = useResource(useCallback(async () => {
    const [reports, boq, snags, vendors] = await Promise.all([
      adapter.list('dailyReports', project.id), adapter.getBoq(project.id), adapter.list('snags', project.id), adapter.listVendors().catch(() => []),
    ]);
    return { reports, lines: boq?.lines ?? [], snags, vendors };
  }, [adapter, project.id]));
  const data = resource.data;
  const reports = [...(data?.reports ?? [])].sort((a, b) => b.date.localeCompare(a.date));
  return <div className="stack page-stack">
    <PageHeader title="Daily Progress Reports" description={project.siteCode + ' · Log work, labor, blockers, and material deliveries from site.'}
      actions={<><Button disabled={!data || busy} onClick={() => { if (data) void run(() => copyText(reportText(project, applyDailyProgress(data.lines, reports), reports, data.snags)), 'WhatsApp summary copied.', false); }}><Clipboard size={16} />Generate WhatsApp DPR/BOQ Summary</Button><Button variant="primary" disabled={!data} onClick={() => setEditing('new')}><Plus size={16} />New daily report</Button></>} />
    <ErrorNote message={resource.error} />
    {resource.loading && !data ? <Loading /> : reports.length ? reports.map((report) => <Panel key={report.id} title={prettyDate(report.date)} description={report.weather || 'Daily site update'} actions={<Button onClick={() => setEditing(report)}>Edit report</Button>}>
      <div className="panel-pad stack">
        <p className="report-summary">{report.summary}</p>
        <div className="action-row"><span className="icon-label"><Users size={16} />{sum(report.labor, (entry) => entry.headcount)} people</span><span className="icon-label"><PackageCheck size={16} />{report.deliveries.length} material receipts</span><span className="icon-label"><CalendarDays size={16} />{report.progress.length} BOQ updates</span></div>
        {report.blockers && <div className="notice"><Badge value="Blocker" tone="amber" />{report.blockers}</div>}
        {report.labor.length > 0 && <div className="action-row">{report.labor.map((entry) => <Badge key={entry.trade} value={entry.trade + ' · ' + entry.headcount} />)}</div>}
        {report.progress.map((entry) => <div className="report-progress" key={entry.boqLineId}><span>{data?.lines.find(({ id }) => id === entry.boqLineId)?.description ?? entry.boqLineId}</span><Progress value={entry.percent} /></div>)}
        <AttachmentLinks ids={report.photoIds} label="DPR photo" />
        {report.deliveries.map((delivery) => <div className="receipt" key={delivery.id}><strong>{delivery.reference}</strong><p>{delivery.description}</p><AttachmentLinks ids={delivery.photoIds} label="GRN photo" /></div>)}
      </div>
    </Panel>) : <Panel><Empty>No daily progress reports for this site.</Empty></Panel>}
    {editing && <DprForm project={project} lines={data?.lines ?? []} vendors={data?.vendors ?? []} initial={editing === 'new' ? undefined : editing} close={() => setEditing(undefined)} />}
  </div>;
}
