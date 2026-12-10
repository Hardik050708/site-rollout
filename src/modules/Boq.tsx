import { Fragment, useCallback, useRef, useState, type FormEvent } from 'react';
import { Clipboard, Download, Pencil, Plus, ShoppingCart, Upload } from 'lucide-react';
import { useAction, useResource, useWorkspace } from '../app/workspace';
import { PurchaseRequestForm } from '../components/PurchaseRequestForm';
import { Badge, Button, Empty, ErrorNote, Field, Loading, Modal, PageHeader, Panel } from '../components/ui';
import { downloadSampleBoq } from '../lib/boqWorkbook';
import { actual, applyDailyProgress, approvedScope, baseline, copyText, dateToday, money, prettyDate, quantity, reportText, sum, variance } from '../lib/workflows';
import { TRADES, VARIATION_STATUSES, type BoqLine, type Project, type Variation, type Vendor } from '../types';
import type { RecordWrite } from '../storage/StorageAdapter';
import { BoqImport } from './BoqImport';

function newLine(): BoqLine {
  return { id: crypto.randomUUID(), itemCode: '', description: '', trade: 'Civil', uom: '', boqQuantity: 0, executedQuantity: 0, boqRate: 0, actualRate: 0 };
}
function LineFields({ line, change, vendors, scopeOnly = false }: { line: BoqLine; change: (line: BoqLine) => void; vendors: Vendor[]; scopeOnly?: boolean }) {
  function set<K extends keyof BoqLine>(key: K, value: BoqLine[K]) { change({ ...line, [key]: value }); }
  const numberFields = [
    ['boqQuantity', 'BOQ quantity'], ['boqRate', 'BOQ rate'], ['executedQuantity', 'Measured quantity'], ['actualRate', 'Actual / PO rate'],
  ] as const;
  return <div className="form-grid">
    <Field label="Item code"><input required value={line.itemCode} onChange={(event) => set('itemCode', event.target.value)} /></Field>
    <Field label="Trade"><select value={line.trade} onChange={(event) => set('trade', event.target.value as BoqLine['trade'])}>{TRADES.map((trade) => <option key={trade}>{trade}</option>)}</select></Field>
    <Field label="Description" wide><input required value={line.description} onChange={(event) => set('description', event.target.value)} /></Field>
    <Field label="Unit / UOM"><input required value={line.uom} onChange={(event) => set('uom', event.target.value)} /></Field>
    {!scopeOnly && <Field label="ERPNext Item ID"><input value={line.erpItemId ?? ''} onChange={(event) => set('erpItemId', event.target.value || undefined)} placeholder="Optional exact Item name" /></Field>}
    {numberFields.slice(0, scopeOnly ? 2 : 4).map(([key, label]) => <Field key={key} label={label}><input type="number" min="0" step="any" required value={line[key]} onChange={(event) => set(key, Number(event.target.value))} /></Field>)}
    <Field label="Budget amount override"><input type="number" min="0" step="any" value={line.budgetAmount ?? ''} placeholder="Quantity × BOQ rate"
      onChange={(event) => set('budgetAmount', event.target.value === '' ? undefined : Number(event.target.value))} /></Field>
    {!scopeOnly && <Field label="Linked vendor"><select value={line.vendorId ?? ''} onChange={(event) => {
      const selected = vendors.find(({ id }) => id === event.target.value);
      change({ ...line, vendorId: selected?.id, vendorName: selected?.name ?? line.vendorName });
    }}><option value="">No linked vendor</option>{vendors.map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name}</option>)}</select></Field>}
    {!scopeOnly && <Field label="Vendor name from workbook"><input value={line.vendorName ?? ''} onChange={(event) => set('vendorName', event.target.value || undefined)} /></Field>}
  </div>;
}

function EditLine({ initial, vendors, close, save }: { initial: BoqLine; vendors: Vendor[]; close: () => void; save: (line: BoqLine) => Promise<unknown> }) {
  const [line, setLine] = useState(initial);
  const { run, busy } = useAction();
  return <Modal title={initial.itemCode ? 'Edit BOQ line' : 'Add BOQ line'} wide close={close}>
    <form className="stack" onSubmit={(event) => {
      event.preventDefault();
      void run(() => save({ ...line, itemCode: line.itemCode.trim(), description: line.description.trim(), uom: line.uom.trim(), erpItemId: line.erpItemId?.trim() || undefined }), 'BOQ line saved.').then((done) => { if (done) close(); });
    }}>
      <LineFields line={line} change={setLine} vendors={vendors} />
      <div className="modal-actions"><Button onClick={close}>Cancel</Button><Button type="submit" variant="primary" disabled={busy}>Save BOQ line</Button></div>
    </form>
  </Modal>;
}

function VariationForm({ project, initial, close }: { project: Project; initial?: Variation; close: () => void }) {
  const { adapter } = useWorkspace();
  const { run, busy } = useAction();
  const [draft, setDraft] = useState<RecordWrite<Variation>>(() => initial ?? { projectId: project.id, title: '', reason: '', requestedOn: dateToday(), status: 'Draft', lines: [newLine()] });
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await run(() => adapter.save('variations', { ...draft, title: draft.title.trim(), reason: draft.reason.trim() }), 'Variation saved.')) close();
  }
  return <Modal title={initial ? 'Edit variation' : 'New variation'} wide close={close}>
    <form className="stack" onSubmit={(event) => { void submit(event); }}>
      <div className="form-grid">
        <Field label="Request title" wide><input required value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></Field>
        <Field label="Requested on"><input type="date" required value={draft.requestedOn} onChange={(event) => setDraft({ ...draft, requestedOn: event.target.value })} /></Field>
        <Field label="Approval status"><select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as Variation['status'] })}>{VARIATION_STATUSES.map((status) => <option key={status}>{status}</option>)}</select></Field>
        <Field label="Reason / scope change" wide><textarea required value={draft.reason} onChange={(event) => setDraft({ ...draft, reason: event.target.value })} /></Field>
      </div>
      {draft.lines.map((line, index) => <fieldset className="field-box stack-tight" key={line.id}>
        <legend>Scope item {index + 1}</legend>
        <LineFields line={line} vendors={[]} scopeOnly change={(updated) => setDraft({ ...draft, lines: draft.lines.map((entry) => entry.id === updated.id ? updated : entry) })} />
        {draft.lines.length > 1 && <Button className="self-start" onClick={() => setDraft({ ...draft, lines: draft.lines.filter((entry) => entry.id !== line.id) })}>Remove scope item</Button>}
      </fieldset>)}
      <Button className="self-start" onClick={() => setDraft({ ...draft, lines: [...draft.lines, newLine()] })}><Plus size={16} />Add scope item</Button>
      <div className="modal-actions"><Button onClick={close}>Cancel</Button><Button type="submit" variant="primary" disabled={busy}>Save variation</Button></div>
    </form>
  </Modal>;
}

export function Boq({ project }: { project: Project }) {
  const { adapter } = useWorkspace();
  const { run, busy } = useAction();
  const [tradeFilter, setTradeFilter] = useState('');
  const [importing, setImporting] = useState(false);
  const [editing, setEditing] = useState<BoqLine>();
  const [variation, setVariation] = useState<Variation | 'new'>();
  const [request, setRequest] = useState<BoqLine>();
  const requestKeys = useRef(new Map<string, string>());
  const resource = useResource(useCallback(async () => {
    const [boq, reports, snags, variations, vendors] = await Promise.all([
      adapter.getBoq(project.id), adapter.list('dailyReports', project.id), adapter.list('snags', project.id),
      adapter.list('variations', project.id), adapter.listVendors().catch(() => []),
    ]);
    return { boq, reports, snags, variations, vendors };
  }, [adapter, project.id]));
  const data = resource.data;
  const stored = data?.boq?.lines ?? [];
  const lines = applyDailyProgress(stored, data?.reports ?? []);
  const currency = project.currency;
  const over = lines.filter((line) => actual(line) > baseline(line));
  const save = (updated: BoqLine[]) => adapter.saveBoq(data?.boq ? { ...data.boq, lines: updated } : { projectId: project.id, lines: updated });
  const groups = TRADES.filter((trade) => !tradeFilter || trade === tradeFilter).map((trade) => ({
    trade, lines: lines.filter((line) => line.trade === trade),
  })).filter((group) => group.lines.length);

  async function raiseDraft(line: BoqLine) {
    const remaining = Math.round((line.boqQuantity - line.executedQuantity) * 1000) / 1000;
    if (remaining <= 0 || (adapter.mode === 'erpnext' && !line.erpItemId)) {
      setRequest(line);
      return;
    }
    const requestKey = requestKeys.current.get(line.id) ?? crypto.randomUUID();
    requestKeys.current.set(line.id, requestKey);
    const saved = await run(() => adapter.raisePurchaseRequest({
      requestKey, projectId: project.id, boqLineId: line.id, quantity: remaining,
      requestedOn: dateToday(), requiredBy: dateToday(7),
    }), 'Draft purchase request created.');
    if (saved) requestKeys.current.delete(line.id);
  }

  return <div className="stack page-stack">
    <PageHeader title="BOQ & Margin Bleed" description={project.siteCode + ' · Track baseline quantities, measured spend, and change orders.'}
      actions={<><Button onClick={() => { void run(downloadSampleBoq, 'Sample BOQ downloaded.', false); }}><Download size={16} />Download Sample BOQ (.xlsx)</Button><Button variant="primary" disabled={!data} onClick={() => setImporting(true)}><Upload size={16} />Import BOQ</Button></>} />
    <ErrorNote message={resource.error} />
    {resource.loading && !data ? <Loading /> : <>
      <div className="mini-stat-grid">
        <div><span>Baseline budget</span><strong>{money(sum(lines, baseline), currency)}</strong></div>
        <div><span>Measured actual cost</span><strong>{money(sum(lines, actual), currency)}</strong></div>
        <div><span>Approved variations</span><strong>{money(approvedScope(data?.variations ?? []), currency)}</strong></div>
        <div><span>Lines over budget</span><strong className={over.length ? 'danger' : ''}>{over.length}</strong></div>
      </div>
      <Panel title="Trade BOQ" description="DPR percentages inform measured quantities. Budget overrides set the line baseline."
        actions={<Button disabled={!data} onClick={() => setEditing(newLine())}><Plus size={16} />Add line</Button>}>
        <div className="table-filters">
          <select aria-label="Filter BOQ by trade" value={tradeFilter} onChange={(event) => setTradeFilter(event.target.value)}><option value="">All trades</option>{TRADES.map((trade) => <option key={trade}>{trade}</option>)}</select>
          <Button disabled={!data || busy} onClick={() => { if (data) void run(() => copyText(reportText(project, lines, data.reports, data.snags)), 'WhatsApp summary copied.', false); }}><Clipboard size={16} />Generate WhatsApp DPR/BOQ Summary</Button>
        </div>
        {!groups.length ? <Empty>No BOQ lines in this view. Add a line or import a workbook.</Empty> : <div className="table-wrap">
          <table><thead><tr><th>Item</th><th>BOQ qty</th><th>Measured qty</th><th>BOQ rate</th><th>Actual rate</th><th>Budget</th><th>Actual cost</th><th>Variance</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{groups.map(({ trade, lines: group }) => <Fragment key={trade}>
            <tr className="table-group"><th colSpan={9}>{trade}<small>{group.length} {group.length === 1 ? 'line' : 'lines'}</small></th></tr>
            {group.map((line) => {
              const difference = variance(line);
              const bleed = actual(line) > baseline(line);
              return <tr key={line.id}>
                <td><strong>{line.itemCode}</strong><small>{line.description}</small>{line.vendorName && <small>{line.vendorName}</small>}</td>
                <td className="nowrap">{quantity(line.boqQuantity)} {line.uom}</td><td>{quantity(line.executedQuantity)}</td>
                <td>{money(line.boqRate, currency)}</td><td>{money(line.actualRate, currency)}</td><td>{money(baseline(line), currency)}</td><td>{money(actual(line), currency)}</td>
                <td className={bleed ? 'danger' : ''}><span className="nowrap">{difference === null ? '—' : (difference > 0 ? '+' : '') + difference.toFixed(1) + '%'}</span>{bleed && <div className="mt-1"><Badge value="Margin Bleed" /></div>}</td>
                <td><div className="action-row nowrap"><Button variant="ghost" title="Edit line" aria-label={'Edit ' + line.itemCode} onClick={() => setEditing(stored.find((entry) => entry.id === line.id))}><Pencil size={15} /></Button>
                <Button variant="ghost" disabled={busy} title="Raise draft PR for remaining quantity, due in seven days" aria-label={'Raise PR for ' + line.itemCode} onClick={() => { void raiseDraft(line); }}><ShoppingCart size={15} /></Button></div></td>
              </tr>;
            })}
          </Fragment>)}</tbody></table>
        </div>}
      </Panel>
      <Panel title="Variations and change orders" description="Track changes separately from the original estimate." actions={<Button disabled={!data} onClick={() => setVariation('new')}><Plus size={16} />New variation</Button>}>
        {data?.variations.length ? <ul className="detail-list">{data.variations.map((entry) => <li key={entry.id}>
          <div><strong>{entry.title}</strong><small>{prettyDate(entry.requestedOn)} · {entry.lines.length} scope items · {money(sum(entry.lines, baseline), currency)}</small><small>{entry.reason}</small></div>
          <div className="action-row"><Badge value={entry.status} /><Button variant="ghost" onClick={() => setVariation(entry)}>Edit</Button></div>
        </li>)}</ul> : <Empty>No variations raised for this site.</Empty>}
      </Panel>
    </>}
    {importing && <BoqImport close={() => setImporting(false)} existing={stored} importRows={(rows) => save([...stored, ...rows.map((row) => ({ ...row, id: crypto.randomUUID(), executedQuantity: 0, actualRate: 0 }))])} />}
    {editing && <EditLine key={editing.id} close={() => setEditing(undefined)} initial={editing} vendors={data?.vendors ?? []} save={(line) => {
      if (!line.itemCode || !line.description || !line.uom) return Promise.reject(new Error('Enter a code, description, and UOM.'));
      if (stored.some((entry) => entry.id !== line.id && entry.trade === line.trade && entry.itemCode.toLowerCase() === line.itemCode.toLowerCase())) return Promise.reject(new Error('Item code already exists in this trade.'));
      return save(stored.some((entry) => entry.id === line.id) ? stored.map((entry) => entry.id === line.id ? line : entry) : [...stored, line]);
    }} />}
    {variation && <VariationForm project={project} initial={variation === 'new' ? undefined : variation} close={() => setVariation(undefined)} />}
    {request && <PurchaseRequestForm project={project} line={request} close={() => setRequest(undefined)} />}
  </div>;
}
