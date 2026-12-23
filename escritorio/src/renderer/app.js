'use strict';
// Armazón de VITRINA: estado, avisos, menús, ventanas, deshacer, vistas, luz, calidad del 3D y teclado.
const V = window.vitrina;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// ---------------------------------------------------------------- iconos
const sv = (p) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const ICONS = {
  grid: sv('<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.6"/>'),
  bulb: sv('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1.1 1.3 1.1 2.2h5c0-.9.5-1.7 1.1-2.2A6 6 0 0 0 12 3z"/>'),
  play: sv('<path d="M8 5.2v13.6L19 12z" fill="currentColor" stroke="none"/>'),
  eye: sv('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>'),
  download: sv('<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>'),
  more: sv('<circle cx="5.5" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="18.5" cy="12" r="1.5" fill="currentColor"/>'),
  refresh: sv('<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4.5H15"/>'),
  folder: sv('<path d="M3.5 7a2 2 0 0 1 2-2h3.8l2 2.4h7.2a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>'),
  globe: sv('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.6 3.4 5.4 3.4 8.5s-1 5.9-3.4 8.5c-2.4-2.6-3.4-5.4-3.4-8.5s1-5.9 3.4-8.5z"/>'),
  camera: sv('<path d="M4 8.5a2 2 0 0 1 2-2h2l1.5-2h5l1.5 2h2a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.4"/>'),
  back: sv('<path d="M14.5 5.5L8 12l6.5 6.5"/>'),
  plus: sv('<path d="M12 5v14M5 12h14"/>'),
  check: sv('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  link: sv('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  phone: sv('<rect x="7" y="2.8" width="10" height="18.4" rx="2.4"/><path d="M11 18.2h2"/>'),
  tablet: sv('<rect x="4.5" y="2.8" width="15" height="18.4" rx="2.4"/><path d="M11 18.2h2"/>'),
  monitor: sv('<rect x="2.8" y="4" width="18.4" height="12.6" rx="2"/><path d="M8.5 20.5h7M12 16.6v3.9"/>'),
  close: sv('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>'),
  copy: sv('<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>'),
  trash: sv('<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>'),
  edit: sv('<path d="M4 20h4L19.3 8.7a2.1 2.1 0 0 0-3-3L5 17z"/>'),
  wand: sv('<path d="M4.5 19.5L15 9"/><path d="M14 3.5l.9 1.9 1.9.9-1.9.9-.9 1.9-.9-1.9-1.9-.9 1.9-.9z"/><path d="M19 11.5l.6 1.3 1.3.6-1.3.6-.6 1.3-.6-1.3-1.3-.6 1.3-.6z"/>'),
  zip: sv('<path d="M6.5 3.5H14l4.5 4.5v11.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z"/><path d="M11 3.5v2M11 7.5v2M11 11.5v2"/><rect x="9.5" y="15" width="3" height="3.4" rx="1"/>'),
  search: sv('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>'),
  chev: sv('<path d="M7 10l5 5 5-5"/>'),
  doc: sv('<rect x="4.5" y="3.5" width="15" height="17" rx="2"/><path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4"/>'),
  megaphone: sv('<path d="M4 10v4a1 1 0 0 0 1 1h2l8 4.5V4.5L7 9H5a1 1 0 0 0-1 1z"/><path d="M7.5 15l1.2 4.5h2.3L10 15.5"/><path d="M18.5 9.5a3.5 3.5 0 0 1 0 5"/>'),
  image: sv('<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 15.5l-5-5-8.5 9"/>'),
  sun: sv('<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>'),
  map: sv('<path d="M9 4.5l-5.5 2v13l5.5-2 6 2 5.5-2v-13l-5.5 2z"/><path d="M9 4.5v13M15 6.5v13"/>'),
  gear: sv('<circle cx="12" cy="12" r="3"/><path d="M12 3.2l1.2 2.3 2.5-.6 1 2.4 2.5.9-.6 2.5 1.6 1.3-1.6 1.3.6 2.5-2.5.9-1 2.4-2.5-.6L12 20.8l-1.2-2.3-2.5.6-1-2.4-2.5-.9.6-2.5L3.8 12l1.6-1.3-.6-2.5 2.5-.9 1-2.4 2.5.6z"/>'),
  wa: sv('<path d="M4 20l1.2-4.1A8 8 0 1 1 8.3 19z"/><path d="M9.2 8.6c-.5 2.6 3 6.3 5.9 6.1.7-.1 1.2-.8 1.3-1.5l-1.9-1-1 .9c-.9-.4-1.9-1.4-2.3-2.3l.9-1-1-1.9c-.7.1-1.7.3-1.9.7z"/>'),
  call: sv('<path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2.2 2A16 16 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2z"/>'),
  fb: sv('<circle cx="12" cy="12" r="8.5"/><path d="M12.2 20.4v-9.1c0-1.7.8-2.6 2.5-2.6h1M9.6 13h5"/>'),
  mail: sv('<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="M4.5 7.5l7.5 5.7 7.5-5.7"/>'),
  ig: sv('<rect x="4" y="4" width="16" height="16" rx="4.5"/><circle cx="12" cy="12" r="3.6"/><circle cx="16.6" cy="7.4" r=".9" fill="currentColor" stroke="none"/>'),
  pin: sv('<path d="M12 21s6.5-5.6 6.5-11a6.5 6.5 0 0 0-13 0c0 5.4 6.5 11 6.5 11z"/><circle cx="12" cy="10" r="2.4"/>'),
  cloud: sv('<path d="M7 18.5a4 4 0 0 1-.6-7.95 5.5 5.5 0 0 1 10.7-1.1A4.5 4.5 0 0 1 17 18.5z"/><path d="M12 16.5v-5M9.8 13.5l2.2-2.2 2.2 2.2"/>'),
  tag: sv('<path d="M3.5 12.5v-7a2 2 0 0 1 2-2h7l8 8-9 9z"/><circle cx="8" cy="8" r="1.4"/>'),
  ok: sv('<circle cx="12" cy="12" r="8.5"/><path d="M8 12.4l2.7 2.7L16 9.7"/>'),
  hoy: sv('<rect x="4" y="5" width="16" height="10" rx="2"/><path d="M7 18.5h10M9.5 21.5h5" opacity=".55"/>'),
  muro: sv('<rect x="3.5" y="4" width="7.6" height="5" rx="1.2"/><rect x="12.9" y="4" width="7.6" height="5" rx="1.2"/><rect x="3.5" y="11" width="7.6" height="5" rx="1.2"/><rect x="12.9" y="11" width="7.6" height="5" rx="1.2"/><path d="M5 19.5h14" opacity=".55"/>'),
  datos: sv('<path d="M4 20h16"/><path d="M5.5 16.5h3M5.5 13.5h3M10.5 16.5h3M10.5 13.5h3M10.5 10.5h3M10.5 7.5h3M15.5 16.5h3M15.5 13.5h3M15.5 10.5h3M15.5 7.5h3M15.5 4.5h3"/>'),
  lista: sv('<path d="M4 6.5h16M4 12h16M4 17.5h16"/>'),
  luna: sv('<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>'),
  campana: sv('<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 21h4"/>'),
  nota: sv('<path d="M5 4.5h14v10l-5 5H5z"/><path d="M14 19.5v-5h5M8.5 9h7M8.5 12.5h4"/>'),
  telno: sv('<path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2.2 2A16 16 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2z"/><path d="M14.5 4l5 5M19.5 4l-5 5"/>'),
  undo: sv('<path d="M8.5 5L4.5 9l4 4"/><path d="M4.5 9H14a5.5 5.5 0 0 1 0 11h-3"/>'),
  ambos: sv('<rect x="2.8" y="5" width="13" height="9.5" rx="1.6"/><path d="M6 18.5h6"/><rect x="16.8" y="8.5" width="5" height="10.5" rx="1.3"/>'),
  ampliar: sv('<path d="M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15"/>'),
  der: sv('<path d="M9.5 5.5L16 12l-6.5 6.5"/>'),
  filtro: sv('<path d="M4 6h16l-6.2 7.2V19l-3.6 1.5v-7.3z"/>'),
  reloj: sv('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  euro: sv('<path d="M17.5 6.5a6.5 6.5 0 1 0 0 11"/><path d="M4.5 10.5h8.5M4.5 13.5h7.5"/>'),
  salta: sv('<path d="M5 6l7 6-7 6z"/><path d="M12.5 6l7 6-7 6z"/>'),
};
const icon = (n) => `<span class="ic">${ICONS[n] || ''}</span>`;
function hydrateIcons(root = document) {
  $$('[data-icon]', root).forEach((el) => {
    if (!el.innerHTML) el.innerHTML = ICONS[el.dataset.icon] || '';
  });
}

// ---------------------------------------------------------------- utilidades
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
function fmtWhen(ms) {
  if (!ms) return '—';
  const d = new Date(ms);
  const now = new Date();
  const hh = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff === 0) return `hoy, ${hh}`;
  if (diff === 1) return `ayer, ${hh}`;
  if (d.getFullYear() === now.getFullYear()) return `${d.getDate()} ${MESES[d.getMonth()]}, ${hh}`;
  return `${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()}`;
}
const fmtSize = (b) => (b > 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
const fmtEuros = (n) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2, useGrouping: 'always' }).format(n) + ' €';
const baseName = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || '';
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem('vitrina.' + k);
      return v === null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('vitrina.' + k, JSON.stringify(v));
    } catch {}
  },
};
const copy = async (text, msg) => {
  await V.call('clipboard', text);
  toast(msg, 'ok');
};

// ---------------------------------------------------------------- estado
let S = { projects: [], ideas: [], base: '', libraryDir: '', v: 0 };
const ui = {
  view: 'hoy',
  zona: null,
  zSec: 0, // la sección del mapa de Zonas
  drafts: {},
  deferred: false,
  pvId: null,
  pvFrom: 'webs',
  manual: {}, // webs de «Publicar» en las que el usuario ha elegido subir a mano
  verTodas: {},
  mejFiltro: 'todas',
  animate: true,
  flojo: false, // la gráfica no llegaba y el 3D se ha aligerado solo
};
const main = $('#main');
const lona = $('#vista');
const indice = new Map(); // id → web
const proj = (id) => indice.get(id);
const idea = (id) => S.ideas.find((i) => i.id === id);

// El estado llega entero una vez y después solo lo que cambia.
const visto = { webs: new Map(), ap: {}, orden: 0 };
function recibir(c) {
  if (!S.listo) return;
  if (c.webs)
    for (const w of c.webs) {
      if ((visto.webs.get(w.id) || 0) > c.n) continue;
      visto.webs.set(w.id, c.n);
      const i = S.projects.findIndex((p) => p.id === w.id);
      if (i < 0) S.projects.push(w);
      else S.projects[i] = w;
    }
  if (c.orden && c.n > visto.orden) {
    visto.orden = c.n;
    const m = new Map(S.projects.map((p) => [p.id, p]));
    S.projects = c.orden.map((id) => m.get(id)).filter(Boolean);
  }
  for (const [k, v] of Object.entries(c.apartados || {}))
    if ((visto.ap[k] || 0) <= c.n) {
      visto.ap[k] = c.n;
      S[k] = v;
    }
  S.v++;
  if (c.webs || c.orden) {
    indice.clear();
    for (const p of S.projects) indice.set(p.id, p);
    if (Escena.hay3d) Escena.webs(placas());
  }
  if (c.apartados && (c.apartados.settings || c.apartados.equipo)) {
    ponTema();
    ponCalidad();
  }
  render();
  cfBoxRefresh();
}
const placas = () => S.projects.map((p) => ({ id: p.id, mini: p.mini, vendida: etapaDe(p) === 'vendida' }));

const rutaImg = (dir, nombre, sello) => V.rutaImg ? V.rutaImg(dir, nombre, sello) : 'file:///' + encodeURI(`${dir}\\${nombre}`.replace(/\\/g, '/')).replace(/#/g, '%23') + (sello ? '?v=' + sello : '');
// Portada entera (800 px) y miniatura al tamaño justo (448 px).
const coverUrl = (p) => (p.cover ? rutaImg(`${S.libraryDir}\\portadas`, `${p.id}.jpg`, p.cover) : null);
const miniUrl = (p) => (p.mini ? rutaImg(S.minisDir, `${p.id}-${p.mini}.jpg`) : coverUrl(p));

// ---------------------------------------------------------------- avisos
function toast(msg, kind = 'info', { action, ms = 4200 } = {}) {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.innerHTML = `<i></i><span>${esc(msg)}</span>`;
  let t = null;
  const close = () => {
    clearTimeout(t);
    el.classList.add('out');
    setTimeout(() => el.remove(), 260);
  };
  if (action) {
    const b = document.createElement('button');
    b.className = 'btn small';
    b.textContent = action.label;
    b.onclick = () => {
      action.fn();
      close();
    };
    el.appendChild(b);
  }
  el._cierra = close;
  const caja = $('#toasts');
  caja.appendChild(el);
  // Como mucho tres a la vez: los más viejos se retiran.
  const vivos = $$('.toast:not(.out):not(.work)', caja);
  if (vivos.length > 3) vivos[0]._cierra();
  if (ms) t = setTimeout(close, ms);
  return { close, set: (m) => (el.querySelector('span').textContent = m) };
}
async function run(fn, errPrefix = '') {
  try {
    return await fn();
  } catch (e) {
    toast((errPrefix ? errPrefix + ': ' : '') + e.message, 'error', { ms: 7000 });
  }
}

// ---------------------------------------------------------------- deshacer
// Cada cambio que se puede deshacer se apunta aquí: lo deshace su aviso o Ctrl+Z, del último al primero.
const pila = [];
function conDeshacer(msg, fn, { ms = 8000, kind = 'ok' } = {}) {
  const x = { msg, fn };
  x.quita = () => {
    const i = pila.indexOf(x);
    if (i >= 0) pila.splice(i, 1);
    return i >= 0;
  };
  pila.push(x);
  if (pila.length > 40) pila.shift();
  x.aviso = toast(msg, kind, { action: { label: 'Deshacer', fn: () => x.quita() && run(fn) }, ms });
  return x;
}
async function deshacer() {
  const x = pila.pop();
  if (!x) return toast('No hay nada que deshacer.');
  x.aviso.close();
  await run(x.fn);
  toast(`Deshecho · ${x.msg}`, 'info');
}

// ---------------------------------------------------------------- menús
let openMenuEl = null;
function closeMenu() {
  if (openMenuEl) openMenuEl.remove();
  openMenuEl = null;
}
function openMenu(anchor, items) {
  closeMenu();
  const m = document.createElement('div');
  m.className = 'menu';
  m.setAttribute('role', 'menu');
  for (const it of items) {
    if (!it) continue;
    if (it.sep) {
      m.insertAdjacentHTML('beforeend', '<div class="sep"></div>');
      continue;
    }
    if (it.titulo) {
      m.insertAdjacentHTML('beforeend', `<div class="menu-tit">${esc(it.titulo)}</div>`);
      continue;
    }
    const b = document.createElement('button');
    b.setAttribute('role', 'menuitem');
    if (it.danger) b.className = 'danger';
    b.innerHTML = `${it.etapa ? aro(it.etapa) : icon(it.icon)}<span>${esc(it.label)}</span>${it.n != null ? `<em>${it.n}</em>` : ''}${it.check ? `<span class="check">${icon('check')}</span>` : ''}`;
    b.onclick = (e) => {
      e.stopPropagation();
      closeMenu();
      it.fn();
    };
    m.appendChild(b);
  }
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  const mw = m.offsetWidth;
  const mh = m.offsetHeight;
  let x = r.left;
  if (x + mw > innerWidth - 12) x = r.right - mw;
  let y = r.bottom + 6;
  const arriba = y + mh > innerHeight - 12;
  if (arriba) y = r.top - mh - 6;
  m.style.left = Math.max(12, x) + 'px';
  m.style.top = Math.max(60, y) + 'px';
  m.style.transformOrigin = `${x < r.left ? '100%' : '0'} ${arriba ? '100%' : '0'}`;
  openMenuEl = m;
}
document.addEventListener('mousedown', (e) => {
  if (openMenuEl && !openMenuEl.contains(e.target)) closeMenu();
});
window.addEventListener('blur', closeMenu);
window.addEventListener('resize', closeMenu);
// La gráfica del ritmo se dibuja a la medida de la ventana: al cambiarla, se vuelve a dibujar.
let tResize = 0;
window.addEventListener('resize', () => {
  clearTimeout(tResize);
  tResize = setTimeout(() => ui.view === 'estadisticas' && render(), 160);
});

// ---------------------------------------------------------------- ventanas
const modals = [];
function modal({ title, sub = '', body = '', foot = '', wide = false, clase = '', foco = true, onMount, alCerrar }) {
  const scrim = document.createElement('div');
  scrim.className = 'scrim ' + clase;
  scrim.innerHTML = `<div class="modal ${wide ? 'wide' : ''} ${clase}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    ${title ? `<div class="modal-head"><h2>${esc(title)}</h2>${sub ? `<p>${sub}</p>` : ''}</div>` : ''}
    <div class="modal-body">${body}</div>
    ${foot ? `<div class="modal-foot">${foot}</div>` : ''}
  </div>`;
  let cerrada = false;
  const close = () => {
    if (cerrada) return;
    cerrada = true;
    const i = modals.indexOf(close);
    if (i >= 0) modals.splice(i, 1);
    scrim.classList.add('fuera');
    setTimeout(() => scrim.remove(), 170);
    if (alCerrar) alCerrar();
    flushDeferred();
  };
  scrim.addEventListener('mousedown', (e) => {
    if (e.target === scrim) close();
  });
  $('#layer').appendChild(scrim);
  hydrateIcons(scrim);
  modals.push(close);
  const el = $('.modal', scrim);
  onMount && onMount(el, close);
  const first = foco && $('input:not([type=checkbox]), textarea', el);
  if (first) setTimeout(() => !cerrada && first.focus(), 30);
  return close;
}
function confirmModal({ title, text, ok = 'Aceptar', danger = false }) {
  return new Promise((resolve) => {
    let r = false;
    modal({
      title,
      sub: esc(text),
      clase: 'confirma',
      foot: `<button class="btn ghost" data-x>Cancelar</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(ok)}</button>`,
      alCerrar: () => resolve(r),
      onMount(el, close) {
        $('[data-x]', el).onclick = close;
        $('[data-ok]', el).onclick = () => {
          r = true;
          close();
        };
        setTimeout(() => $('[data-ok]', el).focus(), 30);
      },
    });
  });
}

// ---------------------------------------------------------------- globo (nombre de lo que hay bajo el ratón)
const globo = $('#globo');
function ponGlobo(html, x, y) {
  if (!html) return globo.classList.remove('on');
  if (globo._html !== html) globo.innerHTML = globo._html = html;
  const w = globo.offsetWidth;
  const h = globo.offsetHeight;
  globo.style.transform = `translate(${Math.round(Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)))}px, ${Math.round(y - h - 14 < 56 ? y + 22 : y - h - 14)}px)`;
  globo.classList.add('on');
}

// ---------------------------------------------------------------- luz y calidad
const oscuro = matchMedia('(prefers-color-scheme: dark)');
const temaDe = () => {
  const t = (S.settings && S.settings.tema) || 'auto';
  return t === 'auto' ? (oscuro.matches ? 'noche' : 'dia') : t;
};
let temaPuesto = '';
function ponTema() {
  const t = temaDe();
  if (t === temaPuesto) return;
  const primera = !temaPuesto;
  temaPuesto = t;
  const raiz = document.documentElement;
  if (!primera) {
    raiz.classList.add('cambia-luz');
    setTimeout(() => raiz.classList.remove('cambia-luz'), 620);
  }
  raiz.dataset.tema = t;
  Escena.tema(t === 'dia', primera);
  $('#btn-luz .ic').innerHTML = ICONS[t === 'dia' ? 'luna' : 'sun'];
  $('#btn-luz').title = t === 'dia' ? 'Apagar la luz (noche)' : 'Encender la luz (día)';
  V.call('ventana:tema', t).catch(() => {});
}
oscuro.addEventListener('change', ponTema);

const quieto = matchMedia('(prefers-reduced-motion: reduce)');
function calidadQueToca() {
  const c = (S.settings && S.settings.calidad) || 'auto';
  if (c !== 'auto') return c;
  if (quieto.matches) return 'plana';
  return (S.equipo && S.equipo.bateria) || ui.flojo ? 'ligera' : 'completa';
}
function ponCalidad() {
  const c = calidadQueToca();
  Escena.auto(!S.settings || !S.settings.calidad || S.settings.calidad === 'auto', () => {
    ui.flojo = true;
    toast('He aligerado el 3D para que todo vaya fluido. Se cambia en Ajustes.', 'info', { ms: 7000 });
  });
  if (c === Escena.modo || (c !== 'plana' && Escena.sinGrafica)) return;
  const habia = Escena.hay3d;
  Escena.poner(c);
  if (Escena.hay3d && !habia) Escena.webs(placas());
  if (Escena.hay3d) Escena.calidadNueva();
  // Al pasar a plano o volver de él cambia lo que pinta cada vista.
  if (pintada && habia !== Escena.hay3d && ui.view !== 'preview') {
    ui.animate = true;
    render();
  }
}

// ---------------------------------------------------------------- pintar
const VISTAS = {
  hoy: { nombre: 'Hoy', pinta: () => renderHoy() },
  webs: { nombre: 'Webs', pinta: () => renderWebs() },
  estadisticas: { nombre: 'Estadísticas', pinta: () => renderEstadisticas() },
  zonas: { nombre: 'Zonas', pinta: () => renderZonas() },
  mejoras: { nombre: 'Mejoras', pinta: () => renderMejoras() },
  ideas: { nombre: 'Ideas', pinta: () => renderIdeas() },
  contenido: { nombre: 'Contenido', pinta: () => renderContent() },
};
const nombreVista = (v) => (VISTAS[v] ? VISTAS[v].nombre : 'Webs');
const vistaVolver = () => (VISTAS[ui.pvFrom] ? ui.pvFrom : 'webs');
// Pone el contenido de la vista. Las vistas sin 3D apagan la vitrina.
function pon(html, { con3d = false } = {}) {
  if (!con3d) Escena.vista('nada');
  // Nada ha cambiado: no se toca (ni se pierde el sitio ni parpadea).
  if (!ui.animate && pon.html === html) return;
  pon.html = html;
  lona.innerHTML = html;
  hydrateIcons(lona);
}
// Cambia solo el trozo que ha cambiado: lo demás no parpadea ni pierde el foco.
function trozo(sel, html, raiz = lona) {
  const el = typeof sel === 'string' ? $(sel, raiz) : sel;
  if (!el || el._html === html) return false;
  el._html = html;
  el.innerHTML = html;
  return true;
}

function pintaMarco() {
  const activa = ui.view === 'preview' ? vistaVolver() : ui.view;
  $$('.nav-item[data-view]').forEach((b) => {
    if (b.classList.toggle('on', b.dataset.view === activa)) {
      b.setAttribute('aria-current', 'page');
      const luz = $('#nav-luz');
      luz.style.transform = `translateY(${b.offsetTop}px)`;
      luz.style.height = b.offsetHeight + 'px';
    } else b.removeAttribute('aria-current');
  });
  const cuenta = (sel, n) => {
    const el = $(sel);
    if (el.textContent !== String(n || '')) el.textContent = n || '';
  };
  cuenta('#c-hoy', hoyPendientes());
  cuenta('#c-mejoras', mejorasPendientes());
  cuenta('#c-ideas', S.ideas.filter((i) => !i.convertedTo).length);
  const cf = cfS();
  const enMarcha = Object.values(cf.trabajos || {}).filter((t) => ['cola', 'publicando', 'esperando'].includes(t.estado)).length;
  const b = $('#btn-cf');
  b.className = 'cf-luz ' + (enMarcha ? 'va' : cf.conectado ? 'si' : 'no');
  trozo($('span', b), enMarcha ? `Publicando ${enMarcha}` : cf.conectado ? 'Cloudflare' : 'Sin conectar');
  b.title = enMarcha ? 'Publicando en Cloudflare: pulsa para verlo' : cf.conectado ? `Conectada. ${plural(cf.publicadas || 0, 'web publicada', 'webs publicadas')} de ${cf.limite || 100}` : 'Cloudflare no está conectado: pulsa para conectarlo';
}

let pintada = false;
function render() {
  if (!S.listo) return;
  pintada = true;
  pintaMarco();
  main.dataset.vista = ui.view;
  const viendo = ui.view === 'preview' ? ui.pvId : null;
  if (viendo !== (ui.viendo || null)) {
    ui.viendo = viendo;
    V.call('web:viendo', viendo).catch(() => {});
  }
  if (ui.view === 'preview') {
    if (!proj(ui.pvId)) return go(vistaVolver());
    pintaPrevia();
    ui.animate = false;
    return;
  }
  if (ui.fiesta) {
    ui.deferred = true; // la web vendida está en el centro: lo demás espera
    return;
  }
  // Mientras se escribe en un campo de la vista (o hay un clic a medias) no se repinta:
  // se deja pendiente y se hace al soltar, para no perder el foco ni el clic.
  if (!ui.animate && (typingInMain() || pointerHeld)) {
    ui.deferred = true;
    return;
  }
  ui.deferred = false;
  const y = main.scrollTop;
  lona.classList.toggle('entra', ui.animate);
  VISTAS[ui.view].pinta();
  // Solo se anima al entrar en una vista, no cada vez que llega un cambio.
  if (ui.animate) {
    ui.animate = false;
    clearTimeout(render.t);
    render.t = setTimeout(() => lona.classList.remove('entra'), 1200);
  } else if (main.scrollTop !== y) main.scrollTop = y;
}

let pointerHeld = false;
// «.libre»: campos que sobreviven a un repintado (el buscador de Webs, por ejemplo).
const typingInMain = () => {
  const a = document.activeElement;
  return !!a && main.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName) && !a.matches('.libre');
};
function flushDeferred() {
  if (!ui.deferred || ui.fiesta || typingInMain() || pointerHeld) return;
  ui.deferred = false;
  render();
}

function go(view, { desde = null } = {}) {
  if (!VISTAS[view] && view !== 'preview') view = 'hoy';
  if (ui.view === 'hoy') flushMensajes();
  if (ui.view === 'preview' && view !== 'preview') sueltaPrevia();
  // Volver a entrar en la misma vista la pinta de nuevo: la escena 3D también, o se queda sin responder.
  if (view === ui.view && Escena.hay3d) Escena.vista('nada');
  if (view !== ui.view) ui.drafts = {};
  if (view !== 'zonas') ui.zona = null;
  ui.desde = desde;
  ui.view = view;
  ui.animate = true;
  ponGlobo('');
  closeMenu();
  main.scrollTop = 0;
  render();
  main.scrollTop = 0;
}

// ---------------------------------------------------------------- acciones
// El hueco que ocupa en pantalla la miniatura desde la que se abre una web: de ahí sale volando su placa.
function huecoDe(b) {
  const host = b && b.closest && (b.closest('[data-id]') || b);
  const img = host && $('.mini-cover img, .cover img', host);
  if (!img) return null;
  const r = img.getBoundingClientRect();
  const m = main.getBoundingClientRect();
  return r.width && r.bottom > m.top && r.top < m.bottom ? { x: r.left - m.left, y: r.top - m.top, w: r.width, h: r.height } : null;
}
const ACTIONS = {
  preview: (id, b) => {
    const p = proj(id);
    if (!p || !p.hasFiles) return;
    const desde = huecoDe(b);
    if (ui.view !== 'preview') {
      ui.pvFrom = ui.view;
      ui.pvLista = listaPrevia(id);
    }
    ui.pvId = id;
    while (modals.length) modals[modals.length - 1]();
    go('preview', { desde });
  },
  zip: (id) => doZip(id),
  more: (id, b) => webMenu(id, b),
  add: () => webModal(),
  'idea-new': () => ideaModal(),
  'idea-convert': (id) => convertModal(id),
  'idea-more': (id, b) => ideaMenu(id, b),
  'idea-web': (id) => {
    const i = idea(id);
    if (i && proj(i.convertedTo)) ACTIONS.preview(i.convertedTo);
  },
  'post-open': (_id, b) => postModal(b.dataset.post),
  'profile-edit': () => profileModal(),
  'avatar-save': () => saveImage('perfil'),
  'bio-copy': () => copy(S.content.profile.bio, 'Biografía copiada.'),
  'handle-copy': () => copy(S.content.profile.handle, 'Usuario copiado.'),
  'content-folder': () => V.call('content:openFolder'),
  'content-render': async () => {
    toast('Haciendo capturas nuevas de las webs y rehaciendo las imágenes…', 'work', { ms: 5000 });
    await run(() => V.call('content:render'));
    toast('Imágenes rehechas con las webs al día.', 'ok');
  },
  ir: (_id, b) => go(b.dataset.a),
  ...VENTA_ACTIONS,
  ...HOY_ACTIONS,
  ...WEBS_ACTIONS,
  ...PREVIA_ACTIONS,
  ...DATOS_ACTIONS,
  ...ZONAS_ACTIONS,
};
main.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  e.stopPropagation();
  const host = b.closest('[data-id]');
  ACTIONS[b.dataset.act]?.(host ? host.dataset.id : null, b, e);
});
main.addEventListener('paste', (e) => ventaOnPaste(e));
main.addEventListener('keydown', (e) => ventaOnKeydown(e));
main.addEventListener('input', (e) => ventaOnInput(e));
main.addEventListener('focusout', () => {
  setTimeout(() => {
    if (!typingInMain()) flushMensajes();
    flushDeferred();
  }, 250);
});
document.addEventListener('mousedown', () => (pointerHeld = true), true);
window.addEventListener('blur', () => (pointerHeld = false));
document.addEventListener(
  'mouseup',
  () => {
    pointerHeld = false;
    if (ui.deferred) setTimeout(flushDeferred, 40);
  },
  true
);

$$('.nav-item[data-view]').forEach((b) => (b.onclick = () => go(b.dataset.view)));
$('#btn-sync').onclick = async (e) => {
  const b = e.currentTarget;
  if (b.classList.contains('gira')) return;
  b.classList.add('gira');
  const t = toast('Buscando cambios en las carpetas de trabajo…', 'work', { ms: 0 });
  await run(() => V.call('sync:all'));
  t.close();
  b.classList.remove('gira');
};
$('#btn-lib').onclick = () => V.call('library:open');
$('#btn-ajustes').onclick = () => ajustesModal();
$('#btn-buscar').onclick = () => abrirBuscador();
$('#btn-cf').onclick = () => {
  if (Object.keys(cfS().trabajos || {}).length && ui.view !== 'hoy') go('hoy');
  else ajustesModal('cf');
};
$('#btn-luz').onclick = () => run(() => V.call('settings:update', { tema: temaDe() === 'dia' ? 'noche' : 'dia' }));

// ---------------------------------------------------------------- teclado
// Las mismas teclas valen con el foco dentro de la web que se está viendo: el programa las reenvía.
function tecla(e, desdeWeb = false) {
  const k = String(e.key || '').toLowerCase();
  const escribiendo = !desdeWeb && !!e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '');
  const nada = () => e.preventDefault && e.preventDefault();
  if (e.key === 'Escape') {
    if (openMenuEl) return closeMenu();
    if (modals.length) return modals[modals.length - 1]();
    if (escribiendo) return e.target.blur();
    if (ui.view === 'preview') return ui.pvCompleta ? completa(false) : ACTIONS['pv-back']();
    if (ui.view === 'webs' && ui.wSel) return eligeWeb(null);
    if (ui.view === 'zonas' && ui.zona) return ACTIONS['zona-back']();
    return;
  }
  if (e.ctrlKey && k === 'k') {
    nada();
    return abrirBuscador();
  }
  if (e.ctrlKey && k === 'z' && !escribiendo) {
    nada();
    return deshacer();
  }
  if (modals.length || openMenuEl) return;
  if (ui.view === 'zonas' && !ui.zona && !escribiendo && !e.ctrlKey && !e.altKey && (k === 'arrowleft' || k === 'arrowright')) {
    nada();
    return pasaSeccion((ui.zSec || 0) + (k === 'arrowright' ? 1 : -1));
  }
  if (e.ctrlKey && k === 'f') {
    nada();
    const q = ui.view === 'webs' && $('#q');
    return q ? (q.focus(), q.select()) : abrirBuscador();
  }
  if (e.ctrlKey && !e.altKey && /^[1-7]$/.test(k)) {
    nada();
    return go(Object.keys(VISTAS)[+k - 1]);
  }
  if (ui.view === 'preview') return previaTecla(e, k, escribiendo, nada);
  if (escribiendo) return;
  if (ui.view === 'hoy' && hoyAtajo(e)) return;
  if (ui.view === 'webs') websTecla(e);
}
document.addEventListener('keydown', (e) => tecla(e));
V.on('tecla', (t) => tecla(t, true));

// ---------------------------------------------------------------- avisos del programa
V.on('cambios', recibir);
V.on('toast', (t) => {
  const aHoy = ui.view === 'hoy' ? null : { label: 'Ver en Hoy', fn: () => go('hoy') };
  if (t.buzon) toast(t.msg, t.kind, { ms: 12000, action: aHoy });
  else if (t.mejora) toast(t.msg, t.kind, { ms: 12000, action: ui.view === 'mejoras' ? null : { label: 'Ver', fn: () => go('mejoras') } });
  else if (t.publicada) toast(t.msg, t.kind, { ms: 9000, action: aHoy });
  else if (t.cf) toast(t.msg, t.kind, { ms: 10000, action: aHoy });
  else toast(t.msg, t.kind, { ms: 6000 });
});
V.on('synced', (ids) => {
  if (ui.view === 'preview' && ids.includes(ui.pvId))
    toast(`Hay una versión nueva de ${proj(ui.pvId)?.name || 'esta web'}.`, 'ok', { action: { label: 'Recargar', fn: pvReload }, ms: 15000 });
});

// La vitrina se para si no se ve: ventana tapada o escondida, o lienzo fuera de la pantalla.
let lienzoVisible = true;
const miraVitrina = () => Escena.seVe(lienzoVisible && !document.hidden);
new IntersectionObserver(
  (e) => {
    lienzoVisible = e[e.length - 1].isIntersecting;
    miraVitrina();
  },
  { root: main }
).observe($('#escena'));
document.addEventListener('visibilitychange', miraVitrina);

hydrateIcons();
oyeDatos();
V.call('state').then((s) => {
  S = { ...s, v: 1, listo: true };
  visto.orden = s.n;
  for (const p of S.projects) {
    visto.webs.set(p.id, s.n);
    indice.set(p.id, p);
  }
  ponTema();
  ponCalidad();
  document.documentElement.classList.add('lista');
  render();
  // A partir de aquí ya se pueden recibir los avisos que estuvieran esperando (webs nuevas del buzón…).
  V.call('ui:ready').catch(() => {});
});
