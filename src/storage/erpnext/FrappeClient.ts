import { StorageError } from '../StorageAdapter';
import { normalizeConnection, type ErpNextConnection } from './connection';
import { text, type Filter, type FrappeRow } from './mappings';

const PAGE_SIZE = 100;
const CSRF_METHOD = '/api/method/site_rollout.api.csrf_token';
const LOGGED_USER_METHOD = '/api/method/frappe.auth.get_logged_user';

export type LoginResult = { status: 'signed-in'; user: string }
  | { status: 'needs-otp'; challengeId: string };

function responseError(response: Response, payload: FrappeRow): StorageError {
  const exception = text(payload, 'exc_type');
  if (response.status === 404 || exception === 'DoesNotExistError') {
    return new StorageError('not-found', 'The ERPNext record or endpoint could not be found.');
  }
  if (response.status === 409 || ['TimestampMismatchError', 'DuplicateEntryError', 'UniqueValidationError'].includes(exception)) {
    return new StorageError('conflict', 'ERPNext has a newer or duplicate record. Refresh and try again.');
  }
  if (response.status === 401 || response.status === 403 || exception === 'CSRFTokenError') {
    return new StorageError('auth', 'ERPNext denied the request. Check your sign-in and DocType permissions.');
  }
  if (response.status === 417 || response.status === 422 || exception === 'ValidationError') {
    return new StorageError('validation', `ERPNext rejected the record (${exception || response.status}). Check the required fields and links.`);
  }
  return new StorageError('remote', `ERPNext returned HTTP ${response.status}${exception ? ` (${exception})` : ''}.`);
}

function resource(doctype: string, id?: string): string {
  const path = `/api/resource/${encodeURIComponent(doctype)}`;
  return id === undefined ? path : `${path}/${encodeURIComponent(id)}`;
}

export class FrappeClient {
  private readonly connection: ErpNextConnection;
  private csrfToken?: Promise<string>;

  constructor(connection: ErpNextConnection) {
    this.connection = normalizeConnection(connection);
  }

  async login(user: string, password: string): Promise<LoginResult> {
    this.requireSessionMode();
    this.csrfToken = undefined;
    return this.finishLogin({ usr: user, pwd: password });
  }

  async verifyOtp(challengeId: string, otp: string): Promise<LoginResult> {
    this.requireSessionMode();
    return this.finishLogin({ tmp_id: challengeId, otp });
  }

  private async finishLogin(body: FrappeRow): Promise<LoginResult> {
    const payload = await this.json('/api/method/login', this.jsonBody('POST', body), true);
    const challengeId = text(payload, 'tmp_id');
    if (challengeId) return { status: 'needs-otp', challengeId };
    if (!['Logged In', 'No App'].includes(text(payload, 'message'))) {
      throw new StorageError('auth', 'ERPNext did not complete sign-in. Check the account in ERPNext.');
    }
    return { status: 'signed-in', user: await this.currentUser() };
  }

  async currentUser(): Promise<string> {
    const user = text(await this.json(LOGGED_USER_METHOD), 'message');
    if (!user || user === 'Guest') throw new StorageError('auth', 'Sign in to ERPNext to continue.');
    return user;
  }

  async logout(): Promise<void> {
    this.requireSessionMode();
    await this.json('/api/method/frappe.handler.logout', { method: 'POST' });
    this.csrfToken = undefined;
  }

  private requireSessionMode(): void {
    if (this.connection.auth !== 'session') {
      throw new StorageError('auth', 'Select session authentication to sign in with a password.');
    }
  }

  async list(doctype: string, fields: string[], filters: Filter[] = [], order = 'name asc'): Promise<FrappeRow[]> {
    const query = new URLSearchParams({
      fields: JSON.stringify(fields), filters: JSON.stringify(filters), order_by: order,
      limit_page_length: String(PAGE_SIZE),
    });
    const results: FrappeRow[] = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      query.set('limit_start', String(offset));
      const { data } = await this.json(`${resource(doctype)}?${query}`);
      if (!Array.isArray(data)) throw new StorageError('remote', `ERPNext did not return a ${doctype} list.`);
      results.push(...data as FrappeRow[]);
      if (data.length < PAGE_SIZE) return results;
    }
  }

  async get(doctype: string, id: string): Promise<FrappeRow> {
    return this.document(await this.json(resource(doctype, id)), 'data');
  }

  async find(doctype: string, id: string): Promise<FrappeRow | undefined> {
    try {
      return await this.get(doctype, id);
    } catch (error) {
      if (error instanceof StorageError && error.code === 'not-found') return undefined;
      throw error;
    }
  }

  async save(doctype: string, values: FrappeRow, id?: string, revision?: string): Promise<FrappeRow> {
    const body = revision === undefined ? values : { ...values, modified: revision };
    const payload = await this.json(resource(doctype, id), this.jsonBody(id === undefined ? 'POST' : 'PUT', body));
    return this.document(payload, 'data');
  }

  async upload(form: FormData): Promise<FrappeRow> {
    const payload = await this.json('/api/method/upload_file', { method: 'POST', body: form });
    return this.document(payload, 'message');
  }

  async downloadFile(fileUrl: string): Promise<Blob> {
    const query = new URLSearchParams({ file_url: fileUrl });
    const response = await this.request(`/api/method/frappe.handler.download_file?${query}`, {
      headers: { Accept: 'application/octet-stream, */*' },
    });
    if (!response.ok) throw responseError(response, await this.readJson(response));
    return response.blob();
  }

  private document(payload: FrappeRow, key: 'data' | 'message'): FrappeRow {
    const value = payload[key];
    if (!value || typeof value !== 'object' || Array.isArray(value) || !text(value as FrappeRow, 'name')) {
      throw new StorageError('remote', 'ERPNext did not return a document.');
    }
    return value as FrappeRow;
  }

  private jsonBody(method: 'POST' | 'PUT', body: FrappeRow): RequestInit {
    return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  }

  private async readJson(response: Response): Promise<FrappeRow> {
    try {
      const value: unknown = await response.json();
      return value && typeof value === 'object' && !Array.isArray(value) ? value as FrappeRow : {};
    } catch (cause) {
      if (!response.ok) return {};
      throw new StorageError('remote', 'The ERPNext endpoint returned a non-JSON response.', { cause });
    }
  }

  private async json(path: string, init?: RequestInit, isLogin = false): Promise<FrappeRow> {
    const response = await this.request(path, init, isLogin);
    const payload = await this.readJson(response);
    if (!response.ok) {
      if (text(payload, 'exc_type') === 'CSRFTokenError') this.csrfToken = undefined;
      throw responseError(response, payload);
    }
    return payload;
  }

  private getCsrfToken(): Promise<string> {
    this.csrfToken ??= this.json(CSRF_METHOD).then((payload) => {
      const token = text(payload, 'message');
      if (!token) throw new StorageError('auth', 'ERPNext did not issue a session CSRF token.');
      return token;
    }).catch((error: unknown) => {
      this.csrfToken = undefined;
      if (error instanceof StorageError && error.code === 'not-found') {
        throw new StorageError('remote', 'Install the Site Rollout Frappe API to enable session writes.', { cause: error });
      }
      throw error;
    });
    return this.csrfToken;
  }

  private async request(path: string, init: RequestInit = {}, isLogin = false): Promise<Response> {
    const headers = new Headers(init.headers);
    if (!headers.has('Accept')) headers.set('Accept', 'application/json');
    if (this.connection.auth === 'token') {
      headers.set('Authorization', `token ${this.connection.token}`);
    } else if (init.method && init.method !== 'GET' && !isLogin) {
      headers.set('X-Frappe-CSRF-Token', await this.getCsrfToken());
    }
    try {
      return await fetch(`${this.connection.baseUrl}${path}`, {
        ...init, headers, cache: 'no-store', redirect: 'error',
        credentials: this.connection.auth === 'session' ? 'include' : 'omit',
        signal: init.signal ?? AbortSignal.timeout(60_000),
      });
    } catch (cause) {
      throw new StorageError('network', 'Could not reach ERPNext. Check the URL, network, and allowed origin.', { cause });
    }
  }
}
