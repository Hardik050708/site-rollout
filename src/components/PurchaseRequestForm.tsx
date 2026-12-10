import { useState, type FormEvent } from 'react';
import { useAction, useWorkspace } from '../app/workspace';
import { dateToday, quantity } from '../lib/workflows';
import type { BoqLine, Project } from '../types';
import { Button, Field, Modal } from './ui';

export function PurchaseRequestForm({ line, project, close }: { line: BoqLine; project: Project; close: () => void }) {
  const { adapter } = useWorkspace();
  const { run, busy } = useAction();
  const [key] = useState(() => crypto.randomUUID());
  const [qty, setQty] = useState(Math.max(0.01, Math.round((line.boqQuantity - line.executedQuantity || line.boqQuantity) * 100) / 100));
  const [requiredBy, setRequired] = useState(dateToday(7));
  const [warehouse, setWarehouse] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    const success = await run(() => adapter.raisePurchaseRequest({
      requestKey: key, projectId: project.id, boqLineId: line.id, quantity: qty,
      requestedOn: dateToday(), requiredBy, warehouse: warehouse.trim() || undefined,
    }), 'Draft purchase request created.');
    if (success) close();
  }
  return <Modal title="Raise purchase request" close={close}>
    <form className="stack" onSubmit={(event) => { void submit(event); }}>
      <div><strong>{line.description}</strong><p className="muted">{line.itemCode} · {quantity(line.boqQuantity)} {line.uom} in BOQ</p></div>
      <div className="form-grid">
        <Field label={'Quantity (' + line.uom + ')'}><input type="number" min=".001" step="any" value={qty} required onChange={(event) => setQty(Number(event.target.value))} /></Field>
        <Field label="Required by"><input type="date" min={dateToday()} value={requiredBy} required onChange={(event) => setRequired(event.target.value)} /></Field>
        {adapter.mode === 'erpnext' && <Field label="ERPNext warehouse (optional)" wide><input value={warehouse} onChange={(event) => setWarehouse(event.target.value)} placeholder="Exact Warehouse name" /></Field>}
      </div>
      {adapter.mode === 'erpnext' && !line.erpItemId && <p className="muted">Set the ERPNext Item ID on this BOQ line to raise a live request.</p>}
      <div className="modal-actions"><Button onClick={close}>Cancel</Button><Button type="submit" variant="primary" disabled={busy || (adapter.mode === 'erpnext' && !line.erpItemId)}>Create draft PR</Button></div>
    </form>
  </Modal>;
}
