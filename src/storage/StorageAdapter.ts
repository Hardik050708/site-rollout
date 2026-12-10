import type {
  Asset, AssetDetails, AssetUpload, DailyReport, DrawingRevision, Id, Project, PurchaseOrder,
  PurchaseRequest, RaisePurchaseRequest, RateContract, RecceChecklist, SiteBoq, Snag, Variation,
  Vendor, VersionedRecord,
} from '../types';

export interface RecordMap {
  projects: Project;
  recce: RecceChecklist;
  snags: Snag;
  dailyReports: DailyReport;
  variations: Variation;
  drawings: DrawingRevision;
}

export type RecordKind = keyof RecordMap;
export type RecordWrite<T extends VersionedRecord> = Omit<T, 'id' | 'revision'> & (
  | { id?: never; revision?: never }
  | { id: Id; revision: string }
);

export interface AssetQuery {
  projectId?: Id;
  kind?: AssetDetails['kind'];
  category?: Extract<AssetDetails, { kind: 'photo' }>['category'];
  /** Inclusive calendar dates in the browser's local time zone. */
  from?: string;
  through?: string;
}

export interface StorageAdapter {
  readonly mode: 'demo' | 'erpnext';

  list<K extends RecordKind>(kind: K, projectId?: Id): Promise<RecordMap[K][]>;
  get<K extends RecordKind>(kind: K, id: Id): Promise<RecordMap[K] | undefined>;
  save<K extends RecordKind>(kind: K, data: RecordWrite<RecordMap[K]>): Promise<RecordMap[K]>;

  getBoq(projectId: Id): Promise<SiteBoq | undefined>;
  saveBoq(data: RecordWrite<SiteBoq>): Promise<SiteBoq>;
  getPostedPurchaseCost(projectId: Id): Promise<number | undefined>;

  listAssets(query?: AssetQuery): Promise<Asset[]>;
  /** Pass an already optimized Blob for a site photo. */
  uploadAsset(file: AssetUpload): Promise<Asset>;
  getAssetBlob(id: Id): Promise<Blob>;

  listVendors(): Promise<Vendor[]>;
  listRateContracts(company?: string): Promise<RateContract[]>;
  listPurchaseRequests(projectId: Id): Promise<PurchaseRequest[]>;
  listPurchaseOrders(projectId: Id): Promise<PurchaseOrder[]>;
  raisePurchaseRequest(input: RaisePurchaseRequest): Promise<PurchaseRequest>;
}

export type StorageErrorCode = 'validation' | 'not-found' | 'conflict' | 'auth' | 'network' | 'remote';

export class StorageError extends Error {
  constructor(readonly code: StorageErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'StorageError';
  }
}

export function matchesAsset(asset: Asset, query: AssetQuery): boolean {
  const capturedAt = Date.parse(asset.capturedAt);
  return (!query.projectId || asset.projectId === query.projectId)
    && (!query.kind || asset.kind === query.kind)
    && (!query.category || (asset.kind === 'photo' && asset.category === query.category))
    && (!query.from || capturedAt >= Date.parse(`${query.from}T00:00:00`))
    && (!query.through || capturedAt <= Date.parse(`${query.through}T23:59:59.999`));
}

export function makeAsset(id: Id, upload: AssetUpload): Asset {
  const { blob, ...details } = upload;
  if (!blob.size || !details.fileName.trim() || !Number.isFinite(Date.parse(details.capturedAt))) {
    throw new StorageError('validation', 'Choose a non-empty file and provide a valid capture time.');
  }
  return {
    ...details,
    capturedAt: new Date(details.capturedAt).toISOString(),
    id,
    byteSize: blob.size,
    mimeType: blob.type || 'application/octet-stream',
  };
}

export function validatePurchaseRequest(input: RaisePurchaseRequest): void {
  if (!input.requestKey.trim() || !Number.isFinite(input.quantity) || input.quantity <= 0) {
    throw new StorageError('validation', 'A purchase request needs a request key and a positive quantity.');
  }
  const isDate = (date: string) => {
    const parsed = new Date(`${date}T00:00:00Z`);
    return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(parsed.valueOf())
      && parsed.toISOString().slice(0, 10) === date;
  };
  if (!isDate(input.requestedOn) || !isDate(input.requiredBy) || input.requiredBy < input.requestedOn) {
    throw new StorageError('validation', 'Required by must be on or after the request date.');
  }
}
