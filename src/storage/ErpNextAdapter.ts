import type {
  Asset, AssetUpload, Id, PurchaseOrder, PurchaseRequest, RaisePurchaseRequest,
  RateContract, SiteBoq, Vendor,
} from '../types';
import { FrappeClient, type LoginResult } from './erpnext/FrappeClient';
import type { ErpNextConnection } from './erpnext/connection';
import {
  ASSET_KINDS, FILE_FIELDS, RECORDS, decodeAsset, decodeBoq, decodeContract, decodePurchaseOrder,
  decodePurchaseRequest, decodeVendor, encodeBoq, text, amount, type Filter, type FrappeRow,
} from './erpnext/mappings';
import {
  makeAsset, matchesAsset, StorageError, validatePurchaseRequest,
  type AssetQuery, type RecordKind, type RecordMap, type RecordWrite, type StorageAdapter,
} from './StorageAdapter';

const BOQ_DOCTYPE = 'Site BOQ';
const PURCHASE_REQUEST_DOCTYPE = 'Material Request';
const UPLOAD_HANDLER = 'site_rollout.api.save_project_file';
const DOCUMENT_BATCH_SIZE = 6;

export class ErpNextAdapter implements StorageAdapter {
  readonly mode = 'erpnext' as const;
  private readonly client: FrappeClient;

  constructor(connection: ErpNextConnection) {
    this.client = new FrappeClient(connection);
  }

  login(user: string, password: string): Promise<LoginResult> {
    return this.client.login(user, password);
  }

  verifyOtp(challengeId: string, code: string): Promise<LoginResult> {
    return this.client.verifyOtp(challengeId, code);
  }

  currentUser(): Promise<string> {
    return this.client.currentUser();
  }

  logout(): Promise<void> {
    return this.client.logout();
  }

  async list<K extends RecordKind>(kind: K, projectId?: Id): Promise<RecordMap[K][]> {
    const mapping = RECORDS[kind];
    const filters: Filter[] = projectId && kind !== 'projects' ? [['project', '=', projectId]] : [];
    const rows = await this.client.list(mapping.doctype, ['name', 'modified', ...mapping.fields], filters);
    return rows.map(mapping.decode);
  }

  async get<K extends RecordKind>(kind: K, id: Id): Promise<RecordMap[K] | undefined> {
    const mapping = RECORDS[kind];
    const row = await this.client.find(mapping.doctype, id);
    return row && mapping.decode(row);
  }

  async save<K extends RecordKind>(kind: K, data: RecordWrite<RecordMap[K]>): Promise<RecordMap[K]> {
    const mapping = RECORDS[kind];
    return mapping.decode(await this.client.save(mapping.doctype, mapping.encode(data), data.id, data.revision));
  }

  async getBoq(projectId: Id): Promise<SiteBoq | undefined> {
    const row = await this.client.find(BOQ_DOCTYPE, projectId);
    return row && decodeBoq(row);
  }

  async getPostedPurchaseCost(projectId: Id): Promise<number> {
    return amount(await this.client.get('Project', projectId), 'total_purchase_cost');
  }

  async saveBoq(data: RecordWrite<SiteBoq>): Promise<SiteBoq> {
    const current = await this.client.find(BOQ_DOCTYPE, data.projectId);
    if ((current && text(current, 'name')) !== data.id || (current && text(current, 'modified')) !== data.revision) {
      throw new StorageError('conflict', 'The site BOQ changed. Reload its line items and try again.');
    }
    return decodeBoq(await this.client.save(BOQ_DOCTYPE, encodeBoq(data, current), data.id, data.revision));
  }

  async listAssets(query: AssetQuery = {}): Promise<Asset[]> {
    const filters: Filter[] = [['attached_to_doctype', '=', 'Project'], ['is_folder', '=', 0]];
    filters.push(query.kind ? ['site_asset_kind', '=', query.kind] : ['site_asset_kind', 'in', ASSET_KINDS]);
    if (query.projectId) filters.push(['attached_to_name', '=', query.projectId]);
    if (query.category) filters.push(['site_photo_category', '=', query.category]);
    const rows = await this.client.list('File', FILE_FIELDS, filters, 'site_captured_at desc, name asc');
    return rows.map(decodeAsset).filter((asset) => matchesAsset(asset, query));
  }

  async uploadAsset(upload: AssetUpload): Promise<Asset> {
    const asset = makeAsset('', upload);
    const form = new FormData();
    form.set('file', upload.blob, asset.fileName);
    form.set('doctype', 'Project');
    form.set('docname', asset.projectId);
    form.set('is_private', '1');
    form.set('method', UPLOAD_HANDLER);
    form.set('site_asset_kind', asset.kind);
    form.set('site_captured_at', asset.capturedAt);
    form.set('site_mime_type', asset.mimeType);
    if (asset.zone) form.set('site_zone', asset.zone);
    if (asset.kind === 'photo') {
      form.set('site_photo_category', asset.category);
      if (asset.comparisonStage) form.set('site_comparison_stage', asset.comparisonStage);
      if (asset.comparisonKey) form.set('site_comparison_key', asset.comparisonKey);
    }
    return decodeAsset(await this.client.upload(form));
  }

  async getAssetBlob(id: Id): Promise<Blob> {
    const file = await this.client.get('File', id);
    const url = text(file, 'file_url');
    if (!url.startsWith('/private/files/') && !url.startsWith('/files/')) {
      throw new StorageError('validation', 'This attachment has no ERPNext-managed file path.');
    }
    const blob = await this.client.downloadFile(url);
    const mimeType = text(file, 'site_mime_type');
    return mimeType && blob.type !== mimeType ? new Blob([blob], { type: mimeType }) : blob;
  }

  async listVendors(): Promise<Vendor[]> {
    const rows = await this.client.list('Supplier', ['name', 'supplier_name', 'supplier_group', 'disabled']);
    return rows.map(decodeVendor);
  }

  async listRateContracts(company?: string): Promise<RateContract[]> {
    const filters: Filter[] = [['blanket_order_type', '=', 'Purchasing'], ['docstatus', '=', 1]];
    if (company) filters.push(['company', '=', company]);
    return (await this.listDocuments('Blanket Order', filters)).map(decodeContract);
  }

  async listPurchaseRequests(projectId: Id): Promise<PurchaseRequest[]> {
    const documents = await this.listDocuments(PURCHASE_REQUEST_DOCTYPE, [
      ['site_project', '=', projectId], ['material_request_type', '=', 'Purchase'],
    ]);
    return documents.map(decodePurchaseRequest).sort((a, b) => b.date.localeCompare(a.date));
  }

  async listPurchaseOrders(projectId: Id): Promise<PurchaseOrder[]> {
    const documents = await this.listDocuments('Purchase Order', [['project', '=', projectId]]);
    return documents.map(decodePurchaseOrder).sort((a, b) => b.date.localeCompare(a.date));
  }

  async raisePurchaseRequest(input: RaisePurchaseRequest): Promise<PurchaseRequest> {
    validatePurchaseRequest(input);
    const existing = await this.findPurchaseRequest(input);
    if (existing) return existing;

    const [boq, project] = await Promise.all([this.getBoq(input.projectId), this.get('projects', input.projectId)]);
    const line = boq?.lines.find(({ id }) => id === input.boqLineId);
    if (!line || !project) throw new StorageError('not-found', 'Choose an existing project and BOQ item.');
    if (!line.erpItemId) {
      throw new StorageError('validation', 'Link this BOQ line to an ERPNext Item before raising a purchase request.');
    }
    try {
      const values = {
        company: project.company, material_request_type: 'Purchase', transaction_date: input.requestedOn,
        schedule_date: input.requiredBy, site_project: input.projectId, site_request_key: input.requestKey,
        items: [{
          item_code: line.erpItemId, project: input.projectId, site_boq_line_id: line.id, qty: input.quantity,
          uom: line.uom, schedule_date: input.requiredBy, warehouse: input.warehouse,
        }],
      };
      return decodePurchaseRequest(await this.client.save(PURCHASE_REQUEST_DOCTYPE, values));
    } catch (error) {
      if (error instanceof StorageError && (error.code === 'conflict' || error.code === 'network')) {
        const saved = await this.findPurchaseRequest(input).catch(() => undefined);
        if (saved) return saved;
      }
      throw error;
    }
  }

  private async findPurchaseRequest(input: RaisePurchaseRequest): Promise<PurchaseRequest | undefined> {
    const [match] = await this.client.list(PURCHASE_REQUEST_DOCTYPE, ['name'], [
      ['site_project', '=', input.projectId], ['site_request_key', '=', input.requestKey],
    ]);
    return match && decodePurchaseRequest(await this.client.get(PURCHASE_REQUEST_DOCTYPE, text(match, 'name')));
  }

  private async listDocuments(doctype: string, filters: Filter[]): Promise<FrappeRow[]> {
    const records = await this.client.list(doctype, ['name'], filters);
    const documents: FrappeRow[] = [];
    for (let offset = 0; offset < records.length; offset += DOCUMENT_BATCH_SIZE) {
      const batch = records.slice(offset, offset + DOCUMENT_BATCH_SIZE);
      documents.push(...await Promise.all(batch.map((row) => this.client.get(doctype, text(row, 'name')))));
    }
    return documents;
  }
}
