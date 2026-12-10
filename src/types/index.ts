export type Id = string;
export type DateOnly = string;
export type IsoTimestamp = string;

export const TRADES = [
  'Civil', 'Carpentry', 'MEP/Electrical', 'HVAC', 'Lighting', 'Signage', 'Other',
] as const;
export type Trade = (typeof TRADES)[number];

export const PROJECT_PHASES = ['Recce', 'Design', 'Execution', 'Handover', 'Complete'] as const;
export type ProjectPhase = (typeof PROJECT_PHASES)[number];
export const PROJECT_HEALTH = ['On Track', 'Margin Bleed Risk', 'Schedule Delay'] as const;
export type ProjectHealth = (typeof PROJECT_HEALTH)[number];
export const PROJECT_STATUSES = ['Open', 'On hold', 'Completed', 'Cancelled'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export interface VersionedRecord {
  id: Id;
  /** Opaque version returned by the active adapter. Include it when editing. */
  revision: string;
}

export interface SiteRecord extends VersionedRecord {
  projectId: Id;
}

export interface Project extends VersionedRecord {
  name: string;
  siteCode: string;
  city: string;
  brand: string;
  manager: string;
  company: string;
  currency: string;
  carpetAreaSqft: number;
  handoverTargetDate: DateOnly;
  phase: ProjectPhase;
  status: ProjectStatus;
  health: ProjectHealth;
  readinessPercent: number;
  floorPlanAssetId?: Id;
}

export interface BoqLine {
  id: Id;
  /** Workbook item code. This can exist before an ERPNext Item has been linked. */
  itemCode: string;
  erpItemId?: Id;
  trade: Trade;
  description: string;
  uom: string;
  boqQuantity: number;
  executedQuantity: number;
  boqRate: number;
  actualRate: number;
  budgetAmount?: number;
  vendorId?: Id;
  vendorName?: string;
}

export interface SiteBoq extends SiteRecord {
  lines: BoqLine[];
}

export interface BoqImportRow {
  itemCode: string;
  trade: Trade;
  description: string;
  uom: string;
  boqQuantity: number;
  boqRate: number;
  budgetAmount?: number;
  vendorName?: string;
}

export const VARIATION_STATUSES = ['Draft', 'Pending Approval', 'Approved', 'Rejected'] as const;
export type VariationStatus = (typeof VARIATION_STATUSES)[number];

export interface Variation extends SiteRecord {
  title: string;
  reason: string;
  requestedOn: DateOnly;
  status: VariationStatus;
  lines: BoqLine[];
}

export const RECCE_AREAS = [
  'Civil/Flooring', 'Electrical Load/MEP', 'HVAC', 'Facade/Signage', 'Mall Guidelines',
] as const;
export type RecceArea = (typeof RECCE_AREAS)[number];
export type RecceResult = 'Pending' | 'Pass' | 'Fail' | 'NA';

export interface RecceCheck {
  id: Id;
  area: RecceArea;
  label: string;
  result: RecceResult;
  measurement: string;
  notes: string;
  photoIds: Id[];
}

export interface RecceChecklist extends SiteRecord {
  surveyedOn: DateOnly;
  surveyedBy: string;
  checks: RecceCheck[];
}

export const SNAG_STATUSES = ['Open', 'In Progress', 'Resolved', 'Verified'] as const;
export type SnagStatus = (typeof SNAG_STATUSES)[number];
export const SNAG_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'] as const;
export type SnagPriority = (typeof SNAG_PRIORITIES)[number];

export interface PlanPoint {
  /** Fractions of the rendered plan dimensions, from 0 to 1. */
  x: number;
  y: number;
  /** Missing when the pin belongs to the sample floor plan. */
  floorPlanAssetId?: Id;
}

export interface SnagComment {
  id: Id;
  author: string;
  postedAt: IsoTimestamp;
  text: string;
}

export interface Snag extends SiteRecord {
  title: string;
  description: string;
  trade: Trade;
  contractorId?: Id;
  priority: SnagPriority;
  status: SnagStatus;
  dueDate?: DateOnly;
  openedAt: IsoTimestamp;
  position?: PlanPoint;
  beforePhotoId?: Id;
  afterPhotoId?: Id;
  comments: SnagComment[];
}

export interface LaborEntry {
  trade: Trade;
  headcount: number;
}

export interface BoqProgressEntry {
  boqLineId: Id;
  percent: number;
}

export interface MaterialDelivery {
  id: Id;
  reference: string;
  description: string;
  vendorId?: Id;
  photoIds: Id[];
}

export interface DailyReport extends SiteRecord {
  date: DateOnly;
  summary: string;
  weather: string;
  blockers: string;
  labor: LaborEntry[];
  progress: BoqProgressEntry[];
  deliveries: MaterialDelivery[];
  photoIds: Id[];
}

export const DRAWING_STATUSES = ['Under Review', 'Approved', 'Superseded'] as const;
export type DrawingStatus = (typeof DRAWING_STATUSES)[number];

export interface DrawingAuditEvent {
  id: Id;
  status: DrawingStatus;
  actor: string;
  timestamp: IsoTimestamp;
  note: string;
}

export interface DrawingRevision extends SiteRecord {
  drawingCode: string;
  title: string;
  version: string;
  status: DrawingStatus;
  uploadedAt: IsoTimestamp;
  assetId: Id;
  auditTrail: DrawingAuditEvent[];
}

export const PHOTO_CATEGORIES = ['Recce', 'DPR', 'Snag', 'GRN/Material', 'Handover'] as const;
export type PhotoCategory = (typeof PHOTO_CATEGORIES)[number];
export type ComparisonStage = 'Before' | 'After';

interface AssetContext {
  projectId: Id;
  fileName: string;
  capturedAt: IsoTimestamp;
  zone?: string;
}

export type AssetDetails = AssetContext & (
  | { kind: 'photo'; category: PhotoCategory; comparisonStage?: ComparisonStage; comparisonKey?: string }
  | { kind: 'floorPlan' | 'drawing' | 'boqSource' }
);

export type Asset = AssetDetails & {
  id: Id;
  mimeType: string;
  byteSize: number;
};

export type AssetUpload = AssetDetails & { blob: Blob };

export interface Vendor {
  id: Id;
  name: string;
  group: string;
  active: boolean;
}

export interface RateContract {
  id: Id;
  vendorId: Id;
  company: string;
  validFrom: DateOnly;
  validThrough: DateOnly;
  lines: { itemCode: string; quantity: number; rate: number }[];
}

export interface ProcurementLine {
  itemCode: string;
  boqLineId?: Id;
  quantity: number;
  uom: string;
  rate: number;
}

export interface PurchaseRequest {
  id: Id;
  projectId: Id;
  date: DateOnly;
  requiredBy: DateOnly;
  status: string;
  lines: ProcurementLine[];
}

export interface PurchaseOrder {
  id: Id;
  projectId: Id;
  vendorId: Id;
  date: DateOnly;
  status: string;
  docStatus: 0 | 1 | 2;
  currency: string;
  total: number;
  /** Grand total converted to the ERPNext company currency. */
  baseTotal: number;
  lines: ProcurementLine[];
}

export interface RaisePurchaseRequest {
  /** Reuse this key when retrying the same request. */
  requestKey: Id;
  projectId: Id;
  boqLineId: Id;
  quantity: number;
  requestedOn: DateOnly;
  requiredBy: DateOnly;
  warehouse?: Id;
}
