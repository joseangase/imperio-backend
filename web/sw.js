/* Service worker de Imperio de Bares.
   Estrategia:
   - App shell (HTML, i18n, iconos, módulos JS del juego) → caché primero, red de fondo para
     actualizar ("stale-while-revalidate"): el juego abre al instante y sin conexión.
   - /api/ → SOLO red, nunca caché: el guardado ya tiene su propia cola de pendientes en el juego
     (localStorage) que reintenta al recuperar conexión (evento 'online'), y cachear respuestas de
     API podría devolver estado viejo como si fuera fresco.
   Al cambiar cualquier archivo del juego hay que subir VERSION para que los clientes instalados
   se actualicen (el SW viejo se limpia en activate). */
const VERSION = 'imperio-v16';
const APP_SHELL = [
  './imperio-de-bares.html',
  './i18n/es.js',
  './i18n/en.js',
  './monetizacion.js',
  './notificaciones.js',
  './economia.js',
  './personal.js',
  './ciudad-modelo.js',
  './efectos.js',
  './audio.js',
  './juice-registro.js',
  './bienvenida.js',
  './ciudad-arte.js',
  './manifest.json',
  './iconos/icono-192.png',
  './iconos/icono-512.png',
  './iconos/icono-512-maskable.png',
  './iconos/apple-touch-180.png',
  './iconos/favicon-32.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(claves => Promise.all(claves.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;               // los PUT/POST del juego van directos a red
  if (url.pathname.includes('/api/')) return;           // API: solo red (ver cabecera)
  if (url.origin !== self.location.origin) return;      // terceros (fuente de Google): red normal

  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    // Navegaciones (abrir la app) → servir el HTML del shell aunque no haya red
    const peticion = e.request.mode === 'navigate' ? './imperio-de-bares.html' : e.request;
    const enCache = await cache.match(peticion);
    const deRed = fetch(peticion).then(res => {
      if (res && res.ok) cache.put(peticion, res.clone());
      return res;
    }).catch(() => null);
    return enCache || (await deRed) || new Response('Sin conexión', { status: 503 });
  })());
});

/* Notificaciones locales: la página (o notificaciones.js) puede pedir al SW que muestre una
   notificación — necesario porque en muchos navegadores `new Notification()` está prohibido
   y hay que pasar por registration.showNotification(). */
self.addEventListener('message', e => {
  const m = e.data || {};
  if (m.tipo === 'notificar') {
    self.registration.showNotification(m.titulo || 'Imperio de Bares', {
      body: m.cuerpo || '', icon: 'iconos/icono-192.png', badge: 'iconos/icono-192.png',
      tag: m.tag || 'imperio', renotify: false,
    });
  }
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(lista => {
    const abierta = lista.find(c => c.url.includes('imperio-de-bares'));
    return abierta ? abierta.focus() : self.clients.openWindow('./imperio-de-bares.html');
  }));
});

/* TODO [PUSH REAL / FCM]: cuando exista un proyecto de Firebase del dueño, añadir aquí los
   listeners 'push' y 'pushsubscriptionchange', y en notificaciones.js el registro del token FCM.
   Ver docs/HANDOFF-PUBLICACION.md → pendientes. NO configurar sin las claves reales del dueño. */
