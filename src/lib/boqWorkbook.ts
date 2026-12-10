import type { BoqImportRow, Trade } from '../types';
import { TRADES } from '../types';

const fields = {
  itemCode: { label: 'Item Code', aliases: ['item code', 'item', 'sku', 'code', 'item no', 'item number'], required: true },
  trade: { label: 'Category / Trade', aliases: ['trade', 'category', 'category trade', 'work category', 'discipline'], required: true },
  description: { label: 'Description', aliases: ['description', 'item description', 'scope', 'particulars', 'work description'], required: true },
  uom: { label: 'Unit / UOM', aliases: ['unit', 'uom', 'unit uom', 'unit of measure'], required: true },
  boqQuantity: { label: 'BOQ Qty', aliases: ['boq qty', 'boq quantity', 'qty', 'quantity', 'planned quantity'], required: true },
  boqRate: { label: 'Unit Rate', aliases: ['unit rate', 'boq rate', 'rate', 'price', 'rate per unit'], required: true },
  budgetAmount: { label: 'Budget Amount', aliases: ['budget amount', 'amount', 'budget', 'total', 'line total'], required: false },
  vendorName: { label: 'Vendor', aliases: ['vendor', 'vendor name', 'supplier', 'contractor'], required: false },
} as const;

export const BOQ_FIELDS = fields;
export type BoqField = keyof typeof fields;
export type Mapping = Partial<Record<BoqField, number>>;
export type Sheet = { name: string; rows: unknown[][] };
export type PreviewRow = { rowNumber: number; input: BoqImportRow; errors: string[]; warnings: string[] };
type XlsxModule = typeof import('xlsx');
const spreadsheet = (): Promise<XlsxModule> => import('xlsx');

const normalize = (value: unknown) => String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const fieldKeys = Object.keys(fields) as BoqField[];

export async function readBoqWorkbook(file: File): Promise<Sheet[]> {
  if (!/\.(xlsx|xls|csv)$/i.test(file.name)) throw new Error('Choose an .xlsx, .xls, or .csv workbook.');
  if (!file.size || file.size > 15 * 1024 * 1024) throw new Error('Choose a non-empty workbook under 15 MB.');
  const xlsx = await spreadsheet();
  const workbook = xlsx.read(await file.arrayBuffer(), {
    type: 'array', raw: true, cellFormula: false, cellHTML: false, sheetRows: 10002,
  });
  const sheets = workbook.SheetNames.flatMap((name) => {
    const sheet = workbook.Sheets[name];
    if (!sheet) return [];
    const range = sheet['!ref'] ? xlsx.utils.decode_range(sheet['!ref']) : undefined;
    if (!range) return [];
    if (range.e.c - range.s.c >= 200 || range.e.r - range.s.r >= 10001) {
      throw new Error('Sheet "' + name + '" exceeds 200 columns or 10,000 data rows.');
    }
    const rows = xlsx.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: '', blankrows: true });
    return rows.some((row) => row.some((cell) => String(cell ?? '').trim())) ? [{ name, rows }] : [];
  });
  if (!sheets.length) throw new Error('The workbook has no data.');
  return sheets;
}

export function inferMapping(headers: unknown[]): Mapping {
  const result: Mapping = {};
  for (const key of fieldKeys) {
    const index = headers.findIndex((cell) => fields[key].aliases.some((alias) => alias === normalize(cell)));
    if (index >= 0) result[key] = index;
  }
  return result;
}

export function mappingIssues(mapping: Mapping): string[] {
  const values = Object.values(mapping);
  const errors = fieldKeys.filter((key) => fields[key].required && mapping[key] === undefined)
    .map((key) => 'Map ' + fields[key].label + '.');
  if (new Set(values).size !== values.length) errors.push('Use a different file column for each mapped field.');
  return errors;
}

function parseTrade(value: string): Trade | undefined {
  const name = normalize(value);
  const direct = TRADES.find((trade) => normalize(trade) === name);
  if (direct) return direct;
  if (['electrical', 'mep', 'plumbing', 'electrical mep'].includes(name)) return 'MEP/Electrical';
  if (['civil flooring', 'flooring', 'masonry'].includes(name)) return 'Civil';
  if (['joinery', 'millwork', 'carpentry joinery'].includes(name)) return 'Carpentry';
  if (['ac', 'air conditioning', 'hvac mechanical'].includes(name)) return 'HVAC';
  if (['facade', 'signage branding'].includes(name)) return 'Signage';
  return undefined;
}

function numeric(value: unknown): number {
  if (typeof value === 'number') return value;
  const input = String(value ?? '').trim().replace(/^(?:INR|Rs\.?|₹|\$|€|£)\s*/i, '');
  if (!/^(?:\d+|\d{1,3}(?:,\d{2,3})*,\d{3})(?:\.\d+)?$|^\.\d+$/.test(input)) return NaN;
  return Number(input.replaceAll(',', ''));
}

export function previewBoq(rows: unknown[][], headerIndex: number, mapping: Mapping): PreviewRow[] {
  const seen = new Set<string>();
  return rows.slice(headerIndex + 1).flatMap((row, index) => {
    if (!row.some((cell) => String(cell ?? '').trim())) return [];
    const field = (key: BoqField) => {
      const column = mapping[key];
      return column === undefined ? '' : row[column] ?? '';
    };
    const cell = (key: BoqField) => String(field(key)).trim();
    const itemCode = cell('itemCode');
    const description = cell('description');
    const uom = cell('uom');
    const trade = parseTrade(cell('trade'));
    const boqQuantity = numeric(field('boqQuantity'));
    const boqRate = numeric(field('boqRate'));
    const budgetAmount = cell('budgetAmount') ? numeric(field('budgetAmount')) : undefined;
    const errors: string[] = [];
    const warnings: string[] = [];
    if (!itemCode || !description || !uom || !cell('trade')) errors.push('Item code, trade, description, and unit are required.');
    if (!Number.isFinite(boqQuantity) || boqQuantity < 0) errors.push('Check BOQ quantity.');
    if (!Number.isFinite(boqRate) || boqRate < 0) errors.push('Check unit rate.');
    if (budgetAmount !== undefined && (!Number.isFinite(budgetAmount) || budgetAmount < 0)) errors.push('Check budget amount.');
    if (!trade && cell('trade')) warnings.push('Unrecognized trade will be grouped under Other.');
    const itemKey = itemCode.toLowerCase() + ':' + (trade ?? 'Other');
    if (itemCode && seen.has(itemKey)) errors.push('Duplicate item code within this trade.');
    if (itemCode) seen.add(itemKey);
    if (budgetAmount !== undefined && Math.abs(budgetAmount - boqQuantity * boqRate) > 0.01) warnings.push('Budget override differs from quantity × rate.');
    return [{
      rowNumber: index + headerIndex + 2, errors, warnings,
      input: { itemCode, trade: trade ?? 'Other', description, uom, boqQuantity, boqRate, budgetAmount, vendorName: cell('vendorName') || undefined },
    }];
  });
}

export async function downloadSampleBoq(): Promise<void> {
  const xlsx = await spreadsheet();
  const workbook = xlsx.utils.book_new();
  const sheet = xlsx.utils.aoa_to_sheet([
    ['Item Code', 'Category/Trade', 'Description', 'Unit/UOM', 'BOQ Qty', 'Unit Rate', 'Budget Amount', 'Vendor'],
    ['CIV-009', 'Civil', 'Back-of-house floor leveling', 'sqft', 340, 78, 26520, 'Axis Buildcraft'],
    ['MEP-024', 'MEP/Electrical', '16A outlet with flush faceplate', 'Nos', 28, 950, 26600, 'Voltline Systems'],
    ['CAR-017', 'Carpentry', 'Laminate display plinth', 'Nos', 5, 12500, 62500, 'Grain & Frame'],
  ]);
  sheet['!cols'] = [14, 21, 42, 12, 12, 12, 16, 22].map((wch) => ({ wch }));
  xlsx.utils.book_append_sheet(workbook, sheet, 'Retail Fit-Out BOQ');
  xlsx.writeFileXLSX(workbook, 'site-rollout-sample-boq.xlsx');
}
