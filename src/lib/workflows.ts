import type { BoqLine, DailyReport, Project, PurchaseOrder, Snag, Variation } from '../types';

export const sum = <T,>(values: T[], amount: (value: T) => number) =>
  values.reduce((total, value) => total + amount(value), 0);
export const baseline = (line: BoqLine) => line.budgetAmount ?? line.boqQuantity * line.boqRate;
export const actual = (line: BoqLine) => line.executedQuantity * line.actualRate;
export const variance = (line: BoqLine) => baseline(line) === 0 ? null : 100 * (actual(line) / baseline(line) - 1);
export const openSnag = (snag: Snag) => snag.status === 'Open' || snag.status === 'In Progress';
export const approvedScope = (variations: Variation[]) =>
  sum(variations.filter((entry) => entry.status === 'Approved'), (entry) => sum(entry.lines, baseline));
export const committed = (orders: PurchaseOrder[]) =>
  sum(orders.filter((order) => order.docStatus === 1), (order) => order.baseTotal);

export function applyDailyProgress(lines: BoqLine[], reports: DailyReport[]): BoqLine[] {
  const progress = new Map<string, number>();
  const sorted = [...reports].sort((a, b) => a.date.localeCompare(b.date));
  for (const report of sorted) {
    for (const entry of report.progress) progress.set(entry.boqLineId, entry.percent);
  }
  return lines.map((line) => {
    const observed = progress.get(line.id);
    if (observed === undefined) return line;
    return { ...line, executedQuantity: Math.max(line.executedQuantity, line.boqQuantity * observed / 100) };
  });
}

export function dateToday(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return [date.getFullYear(), month, day].join('-');
}

export function prettyDate(value?: string) {
  if (!value) return '—';
  const date = new Date(value.length === 10 ? value + 'T12:00:00' : value);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const quantity = (value: number) => value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
export function money(value: number, currency = 'INR', compact = false) {
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en', {
    style: 'currency', currency, notation: compact ? 'compact' : 'standard',
    maximumFractionDigits: compact ? 1 : 2, minimumFractionDigits: 0,
  }).format(value);
}

export function reportText(project: Project, lines: BoqLine[], reports: DailyReport[], snags: Snag[]) {
  const latest = [...reports].sort((a, b) => b.date.localeCompare(a.date))[0];
  const currency = project.currency;
  const over = lines.filter((line) => actual(line) > baseline(line));
  return [
    '*' + project.siteCode + ' | ' + project.name + '*',
    project.city + ' · ' + project.health + ' · ' + project.readinessPercent + '% ready',
    'Handover: ' + prettyDate(project.handoverTargetDate),
    '',
    '*BOQ snapshot*',
    'Budget: ' + money(sum(lines, baseline), currency),
    'Measured spend: ' + money(sum(lines, actual), currency),
    'Over budget: ' + over.length + ' line(s) · Open snags: ' + snags.filter(openSnag).length,
    ...over.slice(0, 5).map((line) => '• ' + line.itemCode + ' · ' + line.description + ' · +' + money(actual(line) - baseline(line), currency)),
    '',
    '*Latest DPR*',
    latest ? prettyDate(latest.date) + ' · ' + latest.summary : 'No DPR recorded',
    ...(latest ? [
      'Labor: ' + sum(latest.labor, (entry) => entry.headcount) + ' · Deliveries: ' + latest.deliveries.length,
      'Blockers: ' + (latest.blockers || 'None reported'),
    ] : []),
  ].join('\n');
}

export async function copyText(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch {
      // The textarea path also supports browsers that block the Clipboard API.
    }
  }
  const focused = document.activeElement;
  const field = document.createElement('textarea');
  field.value = value;
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.appendChild(field);
  try {
    field.select();
    if (!document.execCommand('copy')) throw new Error('Clipboard access is unavailable in this browser.');
  } finally {
    field.remove();
    if (focused instanceof HTMLElement) focused.focus();
  }
}
