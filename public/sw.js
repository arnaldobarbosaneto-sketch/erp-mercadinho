// Deixa o sistema abrir sem internet: páginas pela rede primeiro (cai no guardado se faltar),
// arquivos do app (js/css/imagens, que mudam de nome a cada versão) pelo guardado primeiro.
const CACHE = 'erp-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // banco (Supabase) nunca passa por aqui

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((r) => {
          const copia = r.clone();
          void caches.open(CACHE).then((c) => c.put('./', copia));
          return r;
        })
        .catch(() => caches.match('./').then((r) => r ?? Response.error())),
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(
      (guardado) =>
        guardado ??
        fetch(req).then((r) => {
          if (r.ok) {
            const copia = r.clone();
            void caches.open(CACHE).then((c) => c.put(req, copia));
          }
          return r;
        }),
    ),
  );
});
