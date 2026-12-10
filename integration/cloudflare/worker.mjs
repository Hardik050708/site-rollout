const resourceMethods = new Map([
  ['Project', ['GET', 'POST', 'PUT']],
  ['Site BOQ', ['GET', 'POST', 'PUT']],
  ['Recce Checklist', ['GET', 'POST', 'PUT']],
  ['Site DPR', ['GET', 'POST', 'PUT']],
  ['Site Snag', ['GET', 'POST', 'PUT']],
  ['Site Variation', ['GET', 'POST', 'PUT']],
  ['Site Drawing Revision', ['GET', 'POST', 'PUT']],
  ['Supplier', ['GET']],
  ['Blanket Order', ['GET']],
  ['Purchase Order', ['GET']],
  ['Material Request', ['GET', 'POST']],
  ['File', ['GET']],
]);
const methodRoutes = new Map([
  ['login', 'POST'],
  ['frappe.auth.get_logged_user', 'GET'],
  ['frappe.handler.logout', 'POST'],
  ['frappe.handler.download_file', 'GET'],
  ['site_rollout.api.csrf_token', 'GET'],
  ['upload_file', 'POST'],
]);
const uploadFields = [
  'file', 'doctype', 'docname', 'site_asset_kind', 'site_captured_at', 'site_mime_type',
  'site_zone', 'site_photo_category', 'site_comparison_stage', 'site_comparison_key',
];
const maxBodyBytes = 20 * 1024 * 1024;

function route(path, method) {
  const segments = path.split('/').slice(1).map(decodeURIComponent);
  if (segments.some((part) => !part || /[\x00-\x1f\\%?#]/.test(part) || part.split('/').some((name) => name === '.' || name === '..'))) return;
  const [api, kind, name, id] = segments;
  if (api !== 'api' || !name) return;
  if (kind === 'method' && segments.length === 3 && methodRoutes.get(name) === method) {
    return '/api/method/' + name;
  }
  if (kind === 'resource' && segments.length <= 4 && resourceMethods.get(name)?.includes(method)
    && (method === 'GET' || (method === 'PUT' && id) || (method === 'POST' && !id))) {
    return '/api/resource/' + encodeURIComponent(name) + (id ? '/' + encodeURIComponent(id) : '');
  }
}

function extractCookie(cookieHeader) {
  return cookieHeader?.split(';').map((entry) => entry.trim()).find((entry) => entry.startsWith('rollout_sid='))?.slice('rollout_sid='.length);
}
function rewriteCookies(from, to, prefix) {
  const values = from.getSetCookie?.() ?? from.getAll('Set-Cookie');
  for (const header of values) {
    const [value, ...parts] = header.split(';');
    if (!value.startsWith('sid=')) continue;
    const expiry = parts.filter((part) => /^\s*(Expires|Max-Age)=/i.test(part));
    to.append('Set-Cookie', 'rollout_' + value + '; Path=' + prefix + '/; Secure; HttpOnly; SameSite=Lax' + (expiry.length ? '; ' + expiry.join(';') : ''));
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const appOrigin = env.APP_ORIGIN;
    const prefix = env.API_PREFIX || '/erpnext';
    if (!/^\/[a-zA-Z0-9_-]+$/.test(prefix) || !url.pathname.startsWith(prefix + '/')) {
      return new Response('Not found.', { status: 404 });
    }
    const origin = request.headers.get('Origin');
    const headers = new Headers({ 'Cache-Control': 'private, no-store', Vary: 'Origin', 'X-Content-Type-Options': 'nosniff' });
    if (origin === appOrigin) {
      headers.set('Access-Control-Allow-Origin', origin);
      headers.set('Access-Control-Allow-Credentials', 'true');
    }
    const fail = (message, status) => Response.json({ message }, { status, headers });
    if (origin && origin !== appOrigin) return fail('Origin denied.', 403);
    const method = request.method === 'OPTIONS' ? request.headers.get('Access-Control-Request-Method') : request.method;
    let target;
    try { target = route(url.pathname.slice(prefix.length), method); } catch { return fail('Invalid route.', 400); }
    if (!target) return fail('Endpoint unavailable.', 404);
    if (request.method === 'OPTIONS') {
      if (origin !== appOrigin) return fail('Origin denied.', 403);
      headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
      headers.set('Access-Control-Allow-Headers', 'Accept, Authorization, Content-Type, X-Frappe-CSRF-Token');
      headers.set('Access-Control-Max-Age', '600');
      return new Response(null, { status: 204, headers });
    }
    if (method !== 'GET' && origin !== appOrigin) return fail('Write origin denied.', 403);

    let backend;
    try { backend = new URL(env.ERP_ORIGIN); } catch { return fail('Invalid ERP origin configuration.', 500); }
    if (backend.protocol !== 'https:' || backend.origin === url.origin || backend.username || backend.password
      || backend.pathname !== '/' || backend.search || backend.hash) return fail('Invalid ERP origin configuration.', 500);
    const upstream = new URL(target, backend);
    const allowedParams = target.startsWith('/api/resource/') ? ['fields', 'filters', 'order_by', 'limit_start', 'limit_page_length']
      : target.endsWith('.download_file') ? ['file_url'] : [];
    for (const [key, value] of url.searchParams) if (allowedParams.includes(key)) upstream.searchParams.append(key, value);
    if (target.endsWith('.download_file') && !/^\/(?:private\/)?files\//.test(upstream.searchParams.get('file_url') ?? '')) {
      return fail('Invalid file reference.', 400);
    }
    const forward = new Headers({ Accept: request.headers.get('Accept') || 'application/json' });
    if (env.CF_ACCESS_CLIENT_ID && env.CF_ACCESS_CLIENT_SECRET) {
      forward.set('CF-Access-Client-Id', env.CF_ACCESS_CLIENT_ID);
      forward.set('CF-Access-Client-Secret', env.CF_ACCESS_CLIENT_SECRET);
    }
    const auth = request.headers.get('Authorization');
    const sid = extractCookie(request.headers.get('Cookie'));
    if (auth) {
      if (env.ALLOW_DEMO_TOKENS !== 'true' || !/^token [^:\s]+:[^:\s]+$/.test(auth)) return fail('Use ERPNext session sign-in.', 403);
      forward.set('Authorization', auth);
    } else if (sid && /^[a-zA-Z0-9_-]+$/.test(sid)) {
      forward.set('Cookie', 'sid=' + sid);
    }
    const csrf = request.headers.get('X-Frappe-CSRF-Token');
    if (csrf) forward.set('X-Frappe-CSRF-Token', csrf);

    let body;
    if (method !== 'GET') {
      if (Number(request.headers.get('Content-Length')) > maxBodyBytes) return fail('Request is too large.', 413);
      try {
        if (target.endsWith('/upload_file')) {
          const incoming = await request.formData();
          const photo = incoming.get('file');
          if (!(photo instanceof File) || !photo.size || photo.size > 15 * 1024 * 1024
            || incoming.get('doctype') !== 'Project' || !incoming.get('docname')) return fail('Invalid project attachment.', 400);
          body = new FormData();
          for (const key of uploadFields) {
            const value = incoming.get(key);
            if (typeof value === 'string' || (key === 'file' && value instanceof File)) body.set(key, value);
          }
          body.set('is_private', '1');
          body.set('method', 'site_rollout.api.save_project_file');
        } else if (!target.endsWith('.logout')) {
          const value = await request.json();
          if (!value || typeof value !== 'object' || Array.isArray(value) || Object.hasOwn(value, 'cmd')
            || Object.hasOwn(value, 'run_method')) return fail('Invalid request body.', 400);
          body = JSON.stringify(value);
          forward.set('Content-Type', 'application/json');
        }
      } catch {
        return fail('Invalid request payload.', 400);
      }
    }

    try {
      const response = await fetch(upstream, { method, headers: forward, body, redirect: 'manual', cache: 'no-store' });
      if (response.status >= 300 && response.status < 400) return fail('ERPNext returned a redirect. Check the configured origin.', 502);
      if (response.status >= 500) return fail('ERPNext could not complete the request.', 502);
      const contentType = response.headers.get('Content-Type');
      if (contentType) headers.set('Content-Type', contentType);
      const disposition = response.headers.get('Content-Disposition');
      if (disposition) headers.set('Content-Disposition', disposition);
      rewriteCookies(response.headers, headers, prefix);
      return new Response(response.body, { status: response.status, headers });
    } catch {
      return fail('ERPNext is unreachable.', 502);
    }
  },
};
