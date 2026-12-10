import { useCallback, useState } from 'react';
import { Plus, Truck } from 'lucide-react';
import { useResource, useWorkspace } from '../app/workspace';
import { PurchaseRequestForm } from '../components/PurchaseRequestForm';
import { Badge, Button, Empty, ErrorNote, Loading, Modal, PageHeader, Panel } from '../components/ui';
import { committed, money, prettyDate, quantity } from '../lib/workflows';
import type { BoqLine, ProcurementLine, Project, PurchaseOrder, PurchaseRequest, RateContract } from '../types';

type Detail = { kind: 'contract'; record: RateContract } | { kind: 'request'; record: PurchaseRequest } | { kind: 'order'; record: PurchaseOrder };
const tabs = ['Purchase requests', 'Purchase orders', 'Rate contracts', 'Vendors'] as const;

function documentLines(lines: ProcurementLine[]) {
  return lines.map((line) => line.itemCode + ' × ' + quantity(line.quantity)).join(', ');
}

export function Procurement({ project }: { project: Project }) {
  const { adapter } = useWorkspace();
  const [tab, setTab] = useState<(typeof tabs)[number]>('Purchase requests');
  const [showPicker, setShowPicker] = useState(false);
  const [line, setLine] = useState<BoqLine>();
  const [detail, setDetail] = useState<Detail>();
  const resource = useResource(useCallback(async () => {
    const [boq, vendors, contracts, requests, orders] = await Promise.allSettled([
      adapter.getBoq(project.id), adapter.listVendors(), adapter.listRateContracts(project.company),
      adapter.listPurchaseRequests(project.id), adapter.listPurchaseOrders(project.id),
    ]);
    return {
      lines: boq.status === 'fulfilled' ? boq.value?.lines ?? [] : [],
      vendors: vendors.status === 'fulfilled' ? vendors.value : [],
      contracts: contracts.status === 'fulfilled' ? contracts.value : [],
      requests: requests.status === 'fulfilled' ? requests.value : [],
      orders: orders.status === 'fulfilled' ? orders.value : [],
      incomplete: [boq, vendors, contracts, requests, orders].some((entry) => entry.status === 'rejected'),
    };
  }, [adapter, project.id, project.company]));
  const data = resource.data;
  const supplier = (id: string) => data?.vendors.find((entry) => entry.id === id)?.name ?? id;
  return <div className="stack page-stack">
    <PageHeader title="Procurement" description={project.siteCode + ' · Follow requests, orders, vendor rates, and committed spend.'}
      actions={<Button variant="primary" disabled={!data?.lines.length} onClick={() => setShowPicker(true)}><Plus size={16} />Raise PR from BOQ</Button>} />
    <ErrorNote message={resource.error ?? (data?.incomplete ? 'Some procurement records are unavailable. Check your ERPNext permissions.' : undefined)} />
    <div className="mini-stat-grid">
      <div><span>Purchase requests</span><strong>{data?.requests.length ?? '—'}</strong></div>
      <div><span>Purchase orders</span><strong>{data?.orders.length ?? '—'}</strong></div>
      <div><span>Committed PO value</span><strong>{data ? money(committed(data.orders), project.currency) : '—'}</strong></div>
      <div><span>Active vendors</span><strong>{data?.vendors.filter((vendor) => vendor.active).length ?? '—'}</strong></div>
    </div>
    <div className="tab-row" aria-label="Procurement views">{tabs.map((value) => <Button key={value} variant="ghost" aria-pressed={tab === value} onClick={() => setTab(value)}>{value}</Button>)}</div>
    <Panel title={tab}>
      {resource.loading && !data ? <Loading /> : tab === 'Purchase requests' ? data?.requests.length ? <ul className="detail-list">{data.requests.map((record) => <li key={record.id}><div><strong>{record.id}</strong><small>{documentLines(record.lines)}</small><small>Required {prettyDate(record.requiredBy)}</small></div><div className="action-row"><Badge value={record.status} /><Button onClick={() => setDetail({ kind: 'request', record })}>Details</Button></div></li>)}</ul> : <Empty>No requests for this site.</Empty>
        : tab === 'Purchase orders' ? data?.orders.length ? <ul className="detail-list">{data.orders.map((record) => <li key={record.id}><div><strong>{record.id} · {supplier(record.vendorId)}</strong><small>{documentLines(record.lines)}</small><small>{prettyDate(record.date)} · {money(record.total, record.currency || project.currency)}</small></div><div className="action-row"><Badge value={record.status} /><Button onClick={() => setDetail({ kind: 'order', record })}>Details</Button></div></li>)}</ul> : <Empty>No purchase orders for this site.</Empty>
        : tab === 'Rate contracts' ? data?.contracts.length ? <ul className="detail-list">{data.contracts.map((record) => <li key={record.id}><div><strong>{supplier(record.vendorId)}</strong><small>{record.id} · {prettyDate(record.validFrom)} to {prettyDate(record.validThrough)}</small></div><Button onClick={() => setDetail({ kind: 'contract', record })}>View rates</Button></li>)}</ul> : <Empty>No submitted purchase rate contracts.</Empty>
        : data?.vendors.length ? <ul className="detail-list">{data.vendors.map((vendor) => <li key={vendor.id}><span className="list-icon"><Truck size={17} /></span><div><strong>{vendor.name}</strong><small>{vendor.group || 'Supplier'}</small></div><Badge value={vendor.active ? 'Active' : 'Disabled'} /></li>)}</ul> : <Empty>No vendors found.</Empty>}
    </Panel>
    {showPicker && <Modal title="Select a BOQ item" close={() => setShowPicker(false)}>
      <ul className="detail-list modal-list">{data?.lines.map((entry) => <li key={entry.id}><div><strong>{entry.description}</strong><small>{entry.itemCode} · {quantity(entry.boqQuantity)} {entry.uom}</small></div><Button onClick={() => { setLine(entry); setShowPicker(false); }}>Raise PR</Button></li>)}</ul>
    </Modal>}
    {line && <PurchaseRequestForm line={line} project={project} close={() => setLine(undefined)} />}
    {detail && <Modal title={detail.record.id} close={() => setDetail(undefined)} wide>
      <div className="table-wrap"><table><thead><tr><th>Item code</th><th>BOQ link</th><th>Quantity</th><th>Rate</th></tr></thead><tbody>{detail.record.lines.map((entry, index) => <tr key={index}><td>{entry.itemCode}</td>
        <td>{'boqLineId' in entry && entry.boqLineId ? data?.lines.find((line) => line.id === entry.boqLineId)?.description ?? entry.boqLineId : '—'}</td>
        <td>{quantity(entry.quantity)} {'uom' in entry ? entry.uom : ''}</td><td>{money(entry.rate, detail.kind === 'order' ? detail.record.currency || project.currency : project.currency)}</td></tr>)}</tbody></table></div>
      <div className="modal-actions mt-4"><Button onClick={() => setDetail(undefined)}>Done</Button></div>
    </Modal>}
  </div>;
}
