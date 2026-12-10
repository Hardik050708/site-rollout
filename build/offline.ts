import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

export function offlineApp(): Plugin {
  return {
    name: 'site-rollout-offline',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const files = [...new Set(['index.html', ...Object.keys(bundle)])].sort();
        const fingerprint = createHash('sha256');
        for (const name of files) {
          fingerprint.update(name);
          const output = bundle[name];
          if (output) fingerprint.update(output.type === 'chunk' ? output.code : output.source);
        }
        const version = fingerprint.digest('hex').slice(0, 16);
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: [
          'const scope = self.registration.scope;',
          'const prefix = "site-rollout:" + scope + ":";',
          'const version = prefix + ' + JSON.stringify(version) + ';',
          'const files = ' + JSON.stringify(files) + '.map((file) => new URL(file, scope).href);',
          'const index = new URL("index.html", scope).href;',
          'const scopeUrl = new URL(scope);',
          'const indexUrl = new URL(index);',
          'self.addEventListener("install", (event) => {',
          '  event.waitUntil(caches.open(version).then((cache) => cache.addAll(files.map((url) => new Request(url, { cache: "reload" })))).then(() => self.skipWaiting()));',
          '});',
          'self.addEventListener("activate", (event) => {',
          '  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith(prefix) && key !== version).map((key) => caches.delete(key)))).then(() => self.clients.claim()));',
          '});',
          'self.addEventListener("fetch", (event) => {',
          '  if (event.request.method !== "GET") return;',
          '  const request = new URL(event.request.url);',
          '  if (event.request.mode === "navigate" && request.origin === scopeUrl.origin && [scopeUrl.pathname, indexUrl.pathname].includes(request.pathname)) {',
          '    event.respondWith(caches.open(version).then((cache) => cache.match(index)).then((cached) => cached || fetch(event.request)));',
          '  } else if (files.includes(event.request.url)) {',
          '    event.respondWith(caches.open(version).then((cache) => cache.match(event.request)).then((cached) => cached || fetch(event.request)));',
          '  }',
          '});',
        ].join('\n') });
      },
    },
  };
}
