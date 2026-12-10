import Dexie, { type Table } from 'dexie';
import type {
  Asset, AssetUpload, Id, PurchaseOrder, PurchaseRequest, RaisePurchaseRequest, RateContract,
  SiteBoq, Vendor,
} from '../types';
import {
  makeAsset, matchesAsset, StorageError, validatePurchaseRequest,
  type AssetQuery, type RecordKind, type RecordMap, type RecordWrite, type StorageAdapter,
} from './StorageAdapter';

type LocalRecord = {
  [K in RecordKind]: { kind: K; id: Id; projectId?: Id; value: RecordMap[K] }
}[RecordKind];
type LocalRequest = { request: PurchaseRequest; id: Id; projectId: Id; requestKey?: Id };

export interface DemoSeed {
  records: { [K in RecordKind]?: RecordMap[K][] };
  boqs?: SiteBoq[];
  assets?: (Asset & { blob: Blob })[];
  vendors?: Vendor[];
  rateContracts?: RateContract[];
  purchaseRequests?: PurchaseRequest[];
  purchaseOrders?: PurchaseOrder[];
}

class DemoDatabase extends Dexie {
  records!: Table<LocalRecord, [RecordKind, Id]>;
  boqs!: Table<SiteBoq, Id>;
  assets!: Table<Asset, Id>;
  blobs!: Table<{ id: Id; blob: Blob }, Id>;
  vendors!: Table<Vendor, Id>;
  rateContracts!: Table<RateContract, Id>;
  requests!: Table<LocalRequest, Id>;
  orders!: Table<PurchaseOrder, Id>;
  meta!: Table<{ key: string }, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      records: '[kind+id], kind, [kind+projectId]',
      boqs: 'projectId',
      assets: 'id, projectId, capturedAt',
      blobs: 'id',
      vendors: 'id',
      rateContracts: 'id, company',
      requests: 'id, projectId, &[projectId+requestKey]',
      orders: 'id, projectId',
      meta: 'key',
    });
  }
}

function recordEntry<K extends RecordKind>(kind: K, value: RecordMap[K]): LocalRecord {
  const projectId = 'projectId' in value ? value.projectId : undefined;
  return { kind, id: value.id, projectId, value } as LocalRecord;
}

export class DemoLocalAdapter implements StorageAdapter {
  readonly mode = 'demo' as const;
  private readonly db: DemoDatabase;

  constructor(databaseName = 'site-rollout-demo') {
    this.db = new DemoDatabase(databaseName);
  }

  async hasInitialized(): Promise<boolean> {
    return Boolean(await this.db.meta.get('initial-seed'));
  }

  /** Load a seed snapshot once, without overwriting edits in an existing browser. */
  async initialize(seed: DemoSeed): Promise<void> {
    await this.db.transaction('rw', this.db.tables, async () => {
      if (await this.db.meta.get('initial-seed')) return;

      const records = (Object.keys(seed.records) as RecordKind[]).flatMap((kind) =>
        (seed.records[kind] ?? []).map((value) => recordEntry(kind, value)),
      );
      for (const record of records) {
        if (!await this.db.records.get([record.kind, record.id])) await this.db.records.add(record);
      }
      for (const boq of seed.boqs ?? []) {
        if (!await this.db.boqs.get(boq.projectId)) await this.db.boqs.add(boq);
      }
      for (const { blob, ...asset } of seed.assets ?? []) {
        if (await this.db.assets.get(asset.id)) continue;
        await this.db.assets.add(asset);
        await this.db.blobs.add({ id: asset.id, blob });
      }
      await this.db.vendors.bulkAdd(seed.vendors ?? []);
      await this.db.rateContracts.bulkAdd(seed.rateContracts ?? []);
      await this.db.orders.bulkAdd(seed.purchaseOrders ?? []);
      await this.db.requests.bulkAdd((seed.purchaseRequests ?? []).map((request) => ({
        id: request.id, projectId: request.projectId, request,
      })));
      await this.db.meta.add({ key: 'initial-seed' });
    });
  }

  async list<K extends RecordKind>(kind: K, projectId?: Id): Promise<RecordMap[K][]> {
    const records = projectId && kind !== 'projects'
      ? await this.db.records.where('[kind+projectId]').equals([kind, projectId]).toArray()
      : await this.db.records.where('kind').equals(kind).toArray();
    return records.map((record) => record.value as RecordMap[K]);
  }

  async get<K extends RecordKind>(kind: K, id: Id): Promise<RecordMap[K] | undefined> {
    const record = await this.db.records.get([kind, id]);
    return record?.value as RecordMap[K] | undefined;
  }

  async save<K extends RecordKind>(kind: K, data: RecordWrite<RecordMap[K]>): Promise<RecordMap[K]> {
    if ('projectId' in data) {
      const projectId = data.projectId as Id;
      return this.db.transaction('rw', this.db.records, async () => {
        await this.requireProject(projectId);
        return this.saveRecord(kind, data);
      });
    }
    return this.db.transaction('rw', this.db.records, () => this.saveRecord(kind, data));
  }

  private async saveRecord<K extends RecordKind>(kind: K, data: RecordWrite<RecordMap[K]>): Promise<RecordMap[K]> {
    if (data.id !== undefined) {
      const existing = await this.db.records.get([kind, data.id]);
      if (!existing) throw new StorageError('not-found', 'This record no longer exists.');
      if (existing.value.revision !== data.revision) {
        throw new StorageError('conflict', 'This record changed. Reload it and apply your edits again.');
      }
    }
    const value = { ...data, id: data.id ?? crypto.randomUUID(), revision: crypto.randomUUID() } as RecordMap[K];
    await this.db.records.put(recordEntry(kind, value));
    return value;
  }

  getBoq(projectId: Id): Promise<SiteBoq | undefined> {
    return this.db.boqs.get(projectId);
  }

  async getPostedPurchaseCost(_projectId: Id): Promise<undefined> {
    return undefined;
  }

  saveBoq(data: RecordWrite<SiteBoq>): Promise<SiteBoq> {
    return this.db.transaction('rw', [this.db.records, this.db.boqs], async () => {
      await this.requireProject(data.projectId);
      const current = await this.db.boqs.get(data.projectId);
      if (current?.id !== data.id || current?.revision !== data.revision) {
        throw new StorageError('conflict', 'The site BOQ changed. Reload its line items and try again.');
      }
      const boq = { ...data, id: data.projectId, revision: crypto.randomUUID() };
      await this.db.boqs.put(boq);
      return boq;
    });
  }

  async listAssets(query: AssetQuery = {}): Promise<Asset[]> {
    const assets = query.projectId
      ? await this.db.assets.where('projectId').equals(query.projectId).toArray()
      : await this.db.assets.toArray();
    return assets.filter((asset) => matchesAsset(asset, query))
      .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
  }

  async uploadAsset(upload: AssetUpload): Promise<Asset> {
    const asset = makeAsset(crypto.randomUUID(), upload);
    return this.db.transaction('rw', [this.db.records, this.db.assets, this.db.blobs], async () => {
      await this.requireProject(asset.projectId);
      await this.db.assets.add(asset);
      await this.db.blobs.add({ id: asset.id, blob: upload.blob });
      return asset;
    });
  }

  async getAssetBlob(id: Id): Promise<Blob> {
    const stored = await this.db.blobs.get(id);
    if (!stored) throw new StorageError('not-found', 'The attachment could not be found.');
    return stored.blob;
  }

  listVendors(): Promise<Vendor[]> {
    return this.db.vendors.toArray();
  }

  listRateContracts(company?: string): Promise<RateContract[]> {
    return company
      ? this.db.rateContracts.where('company').equals(company).toArray()
      : this.db.rateContracts.toArray();
  }

  async listPurchaseRequests(projectId: Id): Promise<PurchaseRequest[]> {
    const entries = await this.db.requests.where('projectId').equals(projectId).toArray();
    return entries.map(({ request }) => request).sort((a, b) => b.date.localeCompare(a.date));
  }

  async listPurchaseOrders(projectId: Id): Promise<PurchaseOrder[]> {
    const orders = await this.db.orders.where('projectId').equals(projectId).toArray();
    return orders.sort((a, b) => b.date.localeCompare(a.date));
  }

  async raisePurchaseRequest(input: RaisePurchaseRequest): Promise<PurchaseRequest> {
    validatePurchaseRequest(input);
    return this.db.transaction('rw', [this.db.requests, this.db.boqs], async () => {
      const existing = await this.db.requests.where('[projectId+requestKey]')
        .equals([input.projectId, input.requestKey]).first();
      if (existing) return existing.request;

      const boq = await this.db.boqs.get(input.projectId);
      const line = boq?.lines.find(({ id }) => id === input.boqLineId);
      if (!line) throw new StorageError('not-found', 'Choose an existing BOQ item.');

      const request: PurchaseRequest = {
        id: `PR-${crypto.randomUUID()}`,
        projectId: input.projectId,
        date: input.requestedOn,
        requiredBy: input.requiredBy,
        status: 'Draft',
        lines: [{
          itemCode: line.itemCode,
          boqLineId: line.id,
          quantity: input.quantity,
          uom: line.uom,
          rate: line.boqRate,
        }],
      };
      await this.db.requests.add({
        id: request.id, projectId: input.projectId, requestKey: input.requestKey, request,
      });
      return request;
    });
  }

  private async requireProject(id: Id): Promise<void> {
    if (!await this.db.records.get(['projects', id])) {
      throw new StorageError('not-found', 'The selected project could not be found.');
    }
  }
}
