import {
  DRAWING_STATUSES, PHOTO_CATEGORIES, PROJECT_HEALTH, PROJECT_PHASES, PROJECT_STATUSES,
  SNAG_PRIORITIES, SNAG_STATUSES, TRADES, VARIATION_STATUSES,
  type Asset, type AssetDetails, type BoqLine, type PlanPoint, type ProcurementLine, type PurchaseOrder,
  type PurchaseRequest, type RateContract, type SiteBoq, type Vendor,
} from '../../types';
import { StorageError, type RecordKind, type RecordMap, type RecordWrite } from '../StorageAdapter';

export type FrappeRow = Record<string, unknown>;
export type Filter = readonly [field: string, operator: '=' | 'in' | '>=' | '<', value: string | number | readonly string[]];

interface RecordMapping<K extends RecordKind> {
  doctype: string;
  fields: string[];
  decode: (row: FrappeRow) => RecordMap[K];
  encode: (record: RecordWrite<RecordMap[K]>) => FrappeRow;
}

export function text(row: FrappeRow, key: string): string {
  const value = row[key];
  return typeof value === 'string' ? value : '';
}

export function amount(row: FrappeRow, key: string): number {
  const value = row[key];
  const converted = typeof value === 'number' || typeof value === 'string' ? Number(value) : 0;
  return Number.isFinite(converted) ? converted : 0;
}

function rows(row: FrappeRow, key: string): FrappeRow[] {
  const value = row[key];
  return Array.isArray(value) ? value as FrappeRow[] : [];
}

function json<T>(row: FrappeRow, key: string, fallback: T): T {
  const value = row[key];
  if (value == null || value === '') return fallback;
  let decoded: unknown;
  try {
    decoded = typeof value === 'string' ? JSON.parse(value) : value;
  } catch (cause) {
    throw new StorageError('remote', `ERPNext returned an invalid ${key} field.`, { cause });
  }
  if (decoded == null) return fallback;
  if (Array.isArray(fallback) && !Array.isArray(decoded)) {
    throw new StorageError('remote', `ERPNext returned an invalid ${key} field.`);
  }
  return decoded as T;
}

function choice<T extends string>(value: string, choices: readonly T[], fallback: T): T {
  return choices.find((entry) => entry === value) ?? fallback;
}

function version(row: FrappeRow) {
  return { id: text(row, 'name'), revision: text(row, 'modified') };
}

function site(row: FrappeRow) {
  return { ...version(row), projectId: text(row, 'project') };
}

export const RECORDS: { [K in RecordKind]: RecordMapping<K> } = {
  projects: {
    doctype: 'Project',
    fields: ['project_name', 'site_code', 'city', 'site_brand', 'site_manager', 'company', 'site_currency',
      'carpet_area_sqft', 'handover_target_date', 'expected_end_date', 'site_phase', 'status', 'site_health',
      'site_readiness_percent', 'floor_plan_file'],
    decode: (row) => ({
      ...version(row), name: text(row, 'project_name'), siteCode: text(row, 'site_code'), city: text(row, 'city'),
      brand: text(row, 'site_brand'), manager: text(row, 'site_manager'), company: text(row, 'company'),
      currency: text(row, 'site_currency') || 'INR', carpetAreaSqft: amount(row, 'carpet_area_sqft'),
      handoverTargetDate: text(row, 'handover_target_date') || text(row, 'expected_end_date'),
      phase: choice(text(row, 'site_phase'), PROJECT_PHASES, 'Recce'),
      status: choice(text(row, 'status'), PROJECT_STATUSES, 'Open'),
      health: choice(text(row, 'site_health'), PROJECT_HEALTH, 'On Track'),
      readinessPercent: amount(row, 'site_readiness_percent'),
      floorPlanAssetId: text(row, 'floor_plan_file') || undefined,
    }),
    encode: (record) => ({
      project_name: record.name, site_code: record.siteCode, city: record.city, site_brand: record.brand,
      site_manager: record.manager, company: record.company, site_currency: record.currency,
      carpet_area_sqft: record.carpetAreaSqft, handover_target_date: record.handoverTargetDate || null,
      site_phase: record.phase, status: record.status, site_health: record.health,
      site_readiness_percent: record.readinessPercent, floor_plan_file: record.floorPlanAssetId ?? null,
    }),
  },
  recce: {
    doctype: 'Recce Checklist',
    fields: ['project', 'surveyed_on', 'surveyed_by', 'checks'],
    decode: (row) => ({
      ...site(row), surveyedOn: text(row, 'surveyed_on'), surveyedBy: text(row, 'surveyed_by'),
      checks: json(row, 'checks', []),
    }),
    encode: (record) => ({
      project: record.projectId, surveyed_on: record.surveyedOn, surveyed_by: record.surveyedBy,
      checks: JSON.stringify(record.checks),
    }),
  },
  snags: {
    doctype: 'Site Snag',
    fields: ['project', 'title', 'description', 'trade', 'contractor', 'priority', 'status', 'due_date',
      'opened_at', 'plan_position', 'before_photo', 'after_photo', 'comment_thread'],
    decode: (row) => ({
      ...site(row), title: text(row, 'title'), description: text(row, 'description'),
      trade: choice(text(row, 'trade'), TRADES, 'Other'), contractorId: text(row, 'contractor') || undefined,
      priority: choice(text(row, 'priority'), SNAG_PRIORITIES, 'Medium'),
      status: choice(text(row, 'status'), SNAG_STATUSES, 'Open'), dueDate: text(row, 'due_date') || undefined,
      openedAt: text(row, 'opened_at'), position: json<PlanPoint | undefined>(row, 'plan_position', undefined),
      beforePhotoId: text(row, 'before_photo') || undefined, afterPhotoId: text(row, 'after_photo') || undefined,
      comments: json(row, 'comment_thread', []),
    }),
    encode: (record) => ({
      project: record.projectId, title: record.title, description: record.description, trade: record.trade,
      contractor: record.contractorId ?? null, priority: record.priority, status: record.status,
      due_date: record.dueDate ?? null, opened_at: record.openedAt,
      plan_position: record.position ? JSON.stringify(record.position) : null,
      before_photo: record.beforePhotoId ?? null, after_photo: record.afterPhotoId ?? null,
      comment_thread: JSON.stringify(record.comments),
    }),
  },
  dailyReports: {
    doctype: 'Site DPR',
    fields: ['project', 'report_date', 'work_summary', 'weather', 'blockers', 'labor', 'boq_progress', 'deliveries', 'photos'],
    decode: (row) => ({
      ...site(row), date: text(row, 'report_date'), summary: text(row, 'work_summary'),
      weather: text(row, 'weather'), blockers: text(row, 'blockers'), labor: json(row, 'labor', []),
      progress: json(row, 'boq_progress', []), deliveries: json(row, 'deliveries', []), photoIds: json(row, 'photos', []),
    }),
    encode: (record) => ({
      project: record.projectId, report_date: record.date, work_summary: record.summary,
      weather: record.weather, blockers: record.blockers, labor: JSON.stringify(record.labor),
      boq_progress: JSON.stringify(record.progress), deliveries: JSON.stringify(record.deliveries),
      photos: JSON.stringify(record.photoIds),
    }),
  },
  variations: {
    doctype: 'Site Variation',
    fields: ['project', 'title', 'reason', 'requested_on', 'status', 'scope_lines'],
    decode: (row) => ({
      ...site(row), title: text(row, 'title'), reason: text(row, 'reason'), requestedOn: text(row, 'requested_on'),
      status: choice(text(row, 'status'), VARIATION_STATUSES, 'Draft'), lines: json(row, 'scope_lines', []),
    }),
    encode: (record) => ({
      project: record.projectId, title: record.title, reason: record.reason, requested_on: record.requestedOn,
      status: record.status, scope_lines: JSON.stringify(record.lines),
    }),
  },
  drawings: {
    doctype: 'Site Drawing Revision',
    fields: ['project', 'drawing_code', 'title', 'version_label', 'status', 'uploaded_at', 'drawing_file', 'audit_trail'],
    decode: (row) => ({
      ...site(row), drawingCode: text(row, 'drawing_code'), title: text(row, 'title'),
      version: text(row, 'version_label'), status: choice(text(row, 'status'), DRAWING_STATUSES, 'Under Review'),
      uploadedAt: text(row, 'uploaded_at'), assetId: text(row, 'drawing_file'), auditTrail: json(row, 'audit_trail', []),
    }),
    encode: (record) => ({
      project: record.projectId, drawing_code: record.drawingCode, title: record.title,
      version_label: record.version, status: record.status, uploaded_at: record.uploadedAt,
      drawing_file: record.assetId, audit_trail: JSON.stringify(record.auditTrail),
    }),
  },
};

export function decodeBoq(row: FrappeRow): SiteBoq {
  return {
    ...site(row),
    lines: rows(row, 'items').map((item) => ({
      id: text(item, 'line_id') || text(item, 'name'),
      itemCode: text(item, 'item_code'), erpItemId: text(item, 'erp_item') || undefined,
      trade: choice(text(item, 'trade'), TRADES, 'Other'), description: text(item, 'description'),
      uom: text(item, 'uom'), boqQuantity: amount(item, 'boq_qty'), executedQuantity: amount(item, 'executed_qty'),
      boqRate: amount(item, 'boq_rate'), actualRate: amount(item, 'actual_rate'),
      budgetAmount: amount(item, 'has_budget_amount') ? amount(item, 'budget_amount') : undefined,
      vendorId: text(item, 'vendor') || undefined, vendorName: text(item, 'vendor_name') || undefined,
    })),
  };
}

export function encodeBoq(data: RecordWrite<SiteBoq>, existing?: FrappeRow): FrappeRow {
  const childNames = new Map(rows(existing ?? {}, 'items').map((item) => [
    text(item, 'line_id') || text(item, 'name'), text(item, 'name'),
  ]));
  return {
    project: data.projectId,
    items: data.lines.map((line: BoqLine) => ({
      name: childNames.get(line.id), line_id: line.id, item_code: line.itemCode,
      erp_item: line.erpItemId ?? null, trade: line.trade, description: line.description, uom: line.uom,
      boq_qty: line.boqQuantity, executed_qty: line.executedQuantity, boq_rate: line.boqRate,
      actual_rate: line.actualRate, budget_amount: line.budgetAmount ?? 0,
      has_budget_amount: line.budgetAmount === undefined ? 0 : 1,
      vendor: line.vendorId ?? null, vendor_name: line.vendorName ?? '',
    })),
  };
}

export const ASSET_KINDS = ['photo', 'floorPlan', 'drawing', 'boqSource'] as const;
export const FILE_FIELDS = [
  'name', 'attached_to_name', 'file_name', 'file_size', 'site_asset_kind', 'site_photo_category',
  'site_captured_at', 'site_zone', 'site_mime_type', 'site_comparison_stage', 'site_comparison_key',
];

export function decodeAsset(row: FrappeRow): Asset {
  const kind = choice<AssetDetails['kind'] | ''>(text(row, 'site_asset_kind'), ASSET_KINDS, '');
  if (!kind) throw new StorageError('remote', 'This File record has no site asset category.');
  const common = {
    id: text(row, 'name'), projectId: text(row, 'attached_to_name'), fileName: text(row, 'file_name'),
    capturedAt: text(row, 'site_captured_at'), zone: text(row, 'site_zone') || undefined,
    mimeType: text(row, 'site_mime_type') || 'application/octet-stream', byteSize: amount(row, 'file_size'),
  };
  if (kind !== 'photo') return { ...common, kind };
  return {
    ...common, kind, category: choice(text(row, 'site_photo_category'), PHOTO_CATEGORIES, 'DPR'),
    comparisonStage: choice(text(row, 'site_comparison_stage'), ['Before', 'After', ''] as const, '') || undefined,
    comparisonKey: text(row, 'site_comparison_key') || undefined,
  };
}

export function decodeVendor(row: FrappeRow): Vendor {
  return {
    id: text(row, 'name'), name: text(row, 'supplier_name'), group: text(row, 'supplier_group'),
    active: amount(row, 'disabled') === 0,
  };
}

export function decodeContract(row: FrappeRow): RateContract {
  return {
    id: text(row, 'name'), vendorId: text(row, 'supplier'), company: text(row, 'company'),
    validFrom: text(row, 'from_date'), validThrough: text(row, 'to_date'),
    lines: rows(row, 'items').map((item) => ({
      itemCode: text(item, 'item_code'), quantity: amount(item, 'qty'), rate: amount(item, 'rate'),
    })),
  };
}

function procurementLines(row: FrappeRow, projectId: string): ProcurementLine[] {
  return rows(row, 'items')
    .filter((item) => !text(item, 'project') || text(item, 'project') === projectId)
    .map((item) => ({
      itemCode: text(item, 'item_code'), boqLineId: text(item, 'site_boq_line_id') || undefined,
      quantity: amount(item, 'qty'), uom: text(item, 'uom'), rate: amount(item, 'rate'),
    }));
}

export function decodePurchaseRequest(row: FrappeRow): PurchaseRequest {
  const projectId = text(row, 'site_project');
  return {
    id: text(row, 'name'), projectId, date: text(row, 'transaction_date'), requiredBy: text(row, 'schedule_date'),
    status: text(row, 'status') || 'Draft', lines: procurementLines(row, projectId),
  };
}

export function decodePurchaseOrder(row: FrappeRow): PurchaseOrder {
  const projectId = text(row, 'project');
  const docStatus = amount(row, 'docstatus');
  const items = rows(row, 'items');
  const hasMultipleProjects = items.some((item) => text(item, 'project') && text(item, 'project') !== projectId);
  const projectItems = items.filter((item) => !text(item, 'project') || text(item, 'project') === projectId);
  return {
    id: text(row, 'name'), projectId, vendorId: text(row, 'supplier'), date: text(row, 'transaction_date'),
    status: text(row, 'status'), docStatus: docStatus === 1 || docStatus === 2 ? docStatus : 0,
    currency: text(row, 'currency'), lines: procurementLines(row, projectId),
    total: hasMultipleProjects ? projectItems.reduce((sum, item) => sum + amount(item, 'net_amount'), 0) : amount(row, 'grand_total'),
    baseTotal: hasMultipleProjects ? projectItems.reduce((sum, item) => sum + amount(item, 'base_net_amount'), 0) : amount(row, 'base_grand_total'),
  };
}
