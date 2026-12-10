import { StorageError } from '../StorageAdapter';

export type ErpNextConnection = { baseUrl: string } & (
  | { auth: 'session' }
  | { auth: 'token'; token: string }
);

const CONNECTION_KEY = 'site-rollout.erpnext.connection';

export function normalizeConnection(connection: ErpNextConnection): ErpNextConnection {
  const input = connection.baseUrl.trim();
  let url: URL;
  try {
    url = input.startsWith('/') && !input.startsWith('//') && !input.includes('\\')
      ? new URL(input, globalThis.location?.origin)
      : new URL(input);
  } catch (cause) {
    throw new StorageError('validation', 'Enter an ERPNext or proxy URL.', { cause });
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
    || url.username || url.password || url.search || url.hash) {
    throw new StorageError('validation', 'Use an HTTPS base URL or HTTP on localhost, without credentials or parameters.');
  }
  const baseUrl = `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  if (connection.auth === 'session') return { baseUrl, auth: 'session' };
  const token = connection.token.trim().replace(/^token\s+/i, '');
  if (!/^[^:\s]+:[^:\s]+$/.test(token)) {
    throw new StorageError('validation', 'Enter a personal ERPNext API key and secret separated by a colon.');
  }
  return { baseUrl, auth: 'token', token };
}

export function saveErpNextConnection(connection: ErpNextConnection): void {
  sessionStorage.setItem(CONNECTION_KEY, JSON.stringify(normalizeConnection(connection)));
}

export function loadErpNextConnection(): ErpNextConnection | undefined {
  try {
    const stored = sessionStorage.getItem(CONNECTION_KEY);
    if (!stored) return undefined;
    const value: unknown = JSON.parse(stored);
    if (!value || typeof value !== 'object' || !('baseUrl' in value) || typeof value.baseUrl !== 'string') {
      return undefined;
    }
    if ('auth' in value && value.auth === 'session') {
      return normalizeConnection({ baseUrl: value.baseUrl, auth: 'session' });
    }
    if ('auth' in value && value.auth === 'token' && 'token' in value && typeof value.token === 'string') {
      return normalizeConnection({ baseUrl: value.baseUrl, auth: 'token', token: value.token });
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function clearErpNextConnection(): void {
  sessionStorage.removeItem(CONNECTION_KEY);
}
