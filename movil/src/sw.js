'use strict';
// Guarda la app en el móvil para que abra sin internet. Los datos del usuario no pasan por aquí (están en IndexedDB).
const VERSION = 'vitrina-__VERSION__';
const LISTA = __LISTA__;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(LISTA.map((u) => new Request(u, { cache: 'reload' })))));
});
// La versión nueva espera a que el usuario pulse «Actualizar».
self.addEventListener('message', (e) => {
  if (e.data === 'ya') self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('vitrina-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || !u.href.startsWith(self.registration.scope)) return;
  const r = u.pathname.slice(new URL(self.registration.scope).pathname.length) || 'index.html';
  if (!LISTA.includes(r)) return;
  e.respondWith(caches.open(VERSION).then((c) => c.match(r)).then((x) => x || fetch(e.request)));
});
