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
    // páginas do site (planos, ramos...) não substituem o sistema guardado para abrir sem internet
    const sistema = new URL('./', self.registration.scope).pathname;
    if (url.pathname !== sistema && url.pathname !== `${sistema}index.html`) return;
    // sinal fraco: espera a rede até 3 s; depois abre o guardado (a versão nova fica para a próxima abertura)
    // no-cache: o GitHub manda o navegador guardar a página por 10 minutos, e a correção publicada demorava a chegar
    const rede = fetch(req, { cache: 'no-cache' }).then((r) => {
      const copia = r.clone();
      void caches.open(CACHE).then((c) => c.put('./', copia));
      return r;
    });
    const guardado = () => caches.match('./');
    rede.catch(() => {}); // sem rede depois de já ter aberto o guardado: nada a fazer
    e.respondWith(
      Promise.race([rede, new Promise((ok) => setTimeout(ok, 3000))])
        .then((r) => r ?? guardado().then((g) => g ?? rede))
        .catch(() => guardado().then((g) => g ?? Response.error())),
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

// ===== notificações (push) =====
self.addEventListener('push', (e) => {
  const d = e.data ? e.data.json() : {};
  e.waitUntil(
    self.registration.showNotification(d.titulo || 'Ecila Sistemas', {
      body: d.corpo || '',
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      tag: d.id ? String(d.id) : undefined,
      data: { rota: d.rota || '/inicio' },
    }),
  );
});

// toque no aviso: abre (ou traz para frente) o sistema na tela certa
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(`./#${e.notification.data?.rota || '/inicio'}`, self.registration.scope).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((janelas) => {
      const j = janelas[0];
      if (!j) return self.clients.openWindow(url);
      return j.focus().then((f) => f.navigate(url).catch(() => f));
    }),
  );
});
