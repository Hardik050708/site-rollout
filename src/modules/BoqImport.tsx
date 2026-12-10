import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { errorText, useAction } from '../app/workspace';
import { FileDrop } from '../components/assets';
import { Button, ErrorNote, Field, Modal } from '../components/ui';
import { BOQ_FIELDS, downloadSampleBoq, inferMapping, mappingIssues, previewBoq, readBoqWorkbook, type BoqField, type Mapping, type Sheet } from '../lib/boqWorkbook';
import { quantity } from '../lib/workflows';
import type { BoqImportRow, BoqLine } from '../types';

const keys = Object.keys(BOQ_FIELDS) as BoqField[];
const itemKey = (item: Pick<BoqLine, 'itemCode' | 'trade'>) => item.trade + ':' + item.itemCode.trim().toLowerCase();

export function BoqImport({ close, importRows, existing }: {
  close: () => void; importRows: (rows: BoqImportRow[]) => Promise<unknown>; existing: BoqLine[];
}) {
  const { busy, run } = useAction();
  const [fileName, setFileName] = useState('');
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [sheetIndex, setSheet] = useState(0);
  const [header, setHeader] = useState(0);
  const [mapping, setMapping] = useState<Mapping>({});
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [step, setStep] = useState<'mapping' | 'preview'>('mapping');
  const [validOnly, setValidOnly] = useState(false);
  const rows = sheets[sheetIndex]?.rows;
  const headers = rows?.[header] ?? [];
  const issues = rows ? mappingIssues(mapping) : [];
  const preview = useMemo(() => {
    if (!rows || step !== 'preview') return [];
    const keysInBoq = new Set(existing.map(itemKey));
    return previewBoq(rows, header, mapping).map((row) => keysInBoq.has(itemKey(row.input))
      ? { ...row, errors: [...row.errors, 'This item and trade are already in the project BOQ.'] } : row);
  }, [rows, header, mapping, existing, step]);
  const valid = preview.filter((row) => row.errors.length === 0);
  const invalidCount = preview.length - valid.length;

  async function read(file: File) {
    setReading(true);
    setError('');
    setSheets([]);
    setStep('mapping');
    try {
      const parsed = await readBoqWorkbook(file);
      setSheets(parsed);
      setSheet(0);
      setFileName(file.name);
      setHeader(0);
      setMapping(inferMapping(parsed[0]?.rows[0] ?? []));
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setReading(false);
    }
  }
  async function confirm() {
    if (!valid.length || (invalidCount && !validOnly)) return;
    if (await run(() => importRows(valid.map(({ input }) => input)), 'Imported ' + valid.length + ' BOQ lines.')) close();
  }

  return <Modal title="Import BOQ workbook" close={close} wide>
    <div className="stack">
      <div className="action-row">
        <FileDrop accept=".xlsx,.xls,.csv" disabled={reading || busy} text={reading ? 'Reading workbook…' : 'Drop a workbook or browse'} onFiles={([file]) => { if (file) void read(file); }} />
        <Button onClick={() => { void run(downloadSampleBoq, 'Sample BOQ downloaded.', false); }} disabled={busy}><Download size={16} />Download Sample BOQ (.xlsx)</Button>
      </div>
      <ErrorNote message={error} />
      {rows && <>
        <div className="file-label"><FileSpreadsheet size={17} />{fileName}</div>
        {step === 'mapping' ? <>
          <div className="form-grid">
            <Field label="Worksheet"><select value={sheetIndex} onChange={(event) => {
              const index = Number(event.target.value);
              setSheet(index); setHeader(0); setMapping(inferMapping(sheets[index]?.rows[0] ?? []));
            }}>{sheets.map((sheet, index) => <option key={sheet.name} value={index}>{sheet.name}</option>)}</select></Field>
            <Field label="Header row"><input type="number" min="1" max={rows.length} value={header + 1} onChange={(event) => {
              const index = Math.max(0, Math.min(rows.length - 1, Number(event.target.value) - 1));
              setHeader(index); setMapping(inferMapping(rows[index] ?? []));
            }} /></Field>
          </div>
          <h3>Column mapping</h3>
          <div className="form-grid">{keys.map((field) => <Field key={field} label={BOQ_FIELDS[field].label + (BOQ_FIELDS[field].required ? ' *' : '')}>
            <select value={mapping[field] ?? ''} onChange={(event) => setMapping((current) => ({ ...current, [field]: event.target.value === '' ? undefined : Number(event.target.value) }))}>
              <option value="">Select a column</option>
              {headers.map((heading, index) => <option key={index} value={index}>{String(heading || 'Untitled column')} ({index + 1})</option>)}
            </select>
          </Field>)}</div>
          <ErrorNote message={issues.join(' ')} />
          <div className="modal-actions"><Button variant="primary" disabled={issues.length > 0} onClick={() => { setStep('preview'); setValidOnly(false); }}>Validate and preview</Button></div>
        </> : <>
          <p className="muted">{valid.length} valid · {invalidCount} invalid · {preview.filter((row) => row.warnings.length).length} with warnings</p>
          <div className="table-wrap preview-table"><table><thead><tr><th>Row</th><th>Item</th><th>Trade</th><th>Qty</th><th>Rate</th><th>Validation</th></tr></thead>
            <tbody>{[...preview].sort((a, b) => b.errors.length - a.errors.length || b.warnings.length - a.warnings.length || a.rowNumber - b.rowNumber).slice(0, 80).map((row) => <tr key={row.rowNumber}>
              <td>{row.rowNumber}</td><td>{row.input.itemCode || '—'}<small>{row.input.description}</small></td><td>{row.input.trade}</td>
              <td>{Number.isFinite(row.input.boqQuantity) ? quantity(row.input.boqQuantity) : '—'}</td><td>{Number.isFinite(row.input.boqRate) ? quantity(row.input.boqRate) : '—'}</td>
              <td className={row.errors.length ? 'danger' : row.warnings.length ? 'caution' : 'success'}>{[...row.errors, ...row.warnings].join(' ') || 'Ready'}</td>
            </tr>)}</tbody></table></div>
          {preview.length > 80 && <small className="muted">Showing the first 80 validation results, with issues first.</small>}
          {invalidCount > 0 && <label className="checkbox-label"><input type="checkbox" checked={validOnly} onChange={(event) => setValidOnly(event.target.checked)} />Append only the valid rows</label>}
          <div className="modal-actions"><Button disabled={busy} onClick={() => setStep('mapping')}>Back to mapping</Button><Button variant="primary" disabled={busy || !valid.length || Boolean(invalidCount && !validOnly)} onClick={() => { void confirm(); }}>Import {valid.length} {valid.length === 1 ? 'line' : 'lines'}</Button></div>
        </>}
      </>}
    </div>
  </Modal>;
}
