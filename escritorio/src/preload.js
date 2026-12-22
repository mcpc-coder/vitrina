const { contextBridge, ipcRenderer } = require('electron');

const INVOKE = new Set([
  'state', 'pick', 'project:create', 'project:update', 'project:replace', 'project:unlink', 'project:delete',
  'project:zip', 'project:sync', 'sync:all', 'project:cover', 'project:coverFromView', 'project:openFolder',
  'project:openOrigin', 'project:openBrowser', 'reveal', 'library:open', 'clipboard', 'idea:create',
  'idea:update', 'idea:delete', 'idea:convert', 'emulate', 'content:render', 'content:update', 'content:save',
  'content:openFolder',
  // venta, buzón y ajustes
  'ui:ready', 'sale:update', 'sale:open', 'cloudflare:open', 'settings:update', 'buzon:open', 'buzon:restore', 'zip:all',
  // visto bueno, publicación en Cloudflare y mejoras
  'web:aprobar', 'web:desaprobar', 'cf:estado', 'cf:login', 'cf:login-cancel', 'cf:logout', 'cf:publicar', 'cf:cancelar',
  'cf:recomprobar', 'cf:borrar', 'cf:registro', 'cf:probar', 'cf:onboarding', 'mejora:crear', 'mejora:retirar', 'mejora:abrir', 'mejoras:leer',
  // sincronización
  'sincro:conectar', 'sincro:ya', 'sincro:quitar', 'sincro:web',
  // VITRINA 2
  'minis', 'portada', 'texturas', 'textura', 'ventana:tema', 'ventana:completa', 'web:reaprobar', 'web:viendo',
]);
const EVENTS = new Set(['cambios', 'toast', 'synced', 'tecla']);
const oyentes = new Set(); // quien escucha los cambios de estado

contextBridge.exposeInMainWorld('vitrina', {
  async call(channel, ...args) {
    if (!INVOKE.has(channel)) throw new Error('Canal no permitido: ' + channel);
    const r = await ipcRenderer.invoke(channel, ...args);
    // Lo que ha cambiado por esta orden llega con su respuesta: primero se aplica y luego se contesta.
    if (r.cambios) for (const cb of oyentes) cb(r.cambios);
    if (!r.ok) throw new Error(r.error);
    return r.data;
  },
  on(channel, cb) {
    if (!EVENTS.has(channel)) return;
    if (channel === 'cambios') oyentes.add(cb);
    ipcRenderer.on(channel, (_e, ...args) => cb(...args));
  },
});
