'use strict';
// Vista previa y revisión: la web de verdad, en escritorio, tableta, móvil o las dos a la vez, pasando de una a otra.
// Solo define funciones y tablas; usa las utilidades de app.js, ventas.js y revision.js.

const DEV = {
  tablet: { w: 820, h: 1180, label: 'Tablet', pad: 18 },
  movil: { w: 375, h: 812, label: 'Móvil', pad: 14 },
};
const PV_MODOS = { desktop: ['monitor', 'Escritorio'], tablet: ['tablet', 'Tablet'], movil: ['phone', 'Móvil'], ambos: ['ambos', 'Los dos'] };
const PC = 1366; // ancho al que se ve el ordenador en «Los dos»
const pvModo = () => {
  if (!PV_MODOS[ui.pvMode]) ui.pvMode = store.get('pvMode', 'desktop');
  return PV_MODOS[ui.pvMode] ? ui.pvMode : (ui.pvMode = 'desktop');
};
// Qué equipos hacen falta en cada modo.
const equiposDe = (m) => (m === 'ambos' ? ['desktop', 'movil'] : [m]);

// La lista por la que se pasa con «anterior» y «siguiente», según desde dónde se abre.
function listaPrevia(id) {
  const rev = porRevisar().map((p) => p.id);
  if (ui.view === 'hoy' && rev.includes(id)) return { nombre: 'por revisar', ids: rev };
  if (ui.view === 'hoy') {
    const c = colaVista(colaHoy()).map((x) => x.p).filter((p) => p.hasFiles).map((p) => p.id);
    if (c.includes(id)) return { nombre: 'pendientes', ids: c };
  }
  if (ui.view === 'webs') {
    const L = ((modoWebs() === 'muro' ? ui.wOrden : ui.wIds) || []).filter((x) => proj(x) && proj(x).hasFiles);
    if (L.includes(id)) return { nombre: fw.etapa === 'todas' ? 'webs' : ETAPAS[fw.etapa].label.toLowerCase(), ids: L };
  }
  return rev.includes(id) ? { nombre: 'por revisar', ids: rev } : { nombre: '', ids: [id] };
}
function abrePrevia(id) {
  if (ui.view !== 'preview') return ACTIONS.preview(id);
  const L = ui.pvLista;
  if (!L || !L.ids.includes(id)) ui.pvLista = { nombre: 'por revisar', ids: [...new Set([...porRevisar().map((p) => p.id), id])] };
  ui.pvId = id;
  render();
}
function pasaPrevia(n) {
  const L = (ui.pvLista && ui.pvLista.ids.filter((x) => proj(x))) || [];
  const i = L.indexOf(ui.pvId) + n;
  if (L.length < 2) return;
  ui.pvSentido = n;
  abrePrevia(L[(i + L.length) % L.length]);
}

// ---------------------------------------------------------------- montar
function pintaPrevia() {
  const p = proj(ui.pvId);
  if (!$('.previa')) montaPrevia(p);
  else if (ui.pv && ui.pv.id !== p.id) otraPrevia(p);
  barraPrevia();
}
function montaPrevia(p) {
  const desde = ui.desde;
  const vuela = Escena.hay3d;
  pon(
    `<section class="previa ${vuela ? 'vuela' : ''}">
      <header class="pv-bar">
        <button class="redondo" data-act="pv-back" title="Volver a ${esc(nombreVista(ui.pvFrom))} (Esc)">${icon('back')}</button>
        <div class="pv-title"><strong id="pv-name"></strong><span id="pv-status"></span></div>
        <div class="pv-nav" id="pv-nav"></div>
        <div class="seg" id="pv-seg">${Object.entries(PV_MODOS)
          .map(([k, [ic, l]], i) => `<button data-act="pv-mode" data-mode="${k}" title="${l} (Alt+${i + 1})">${icon(ic)}<span>${l}</span></button>`)
          .join('')}</div>
        <div class="pv-actions">
          <button class="btn small icon ghost" data-act="pv-reload" title="Recargar (F5)">${icon('refresh')}</button>
          <button class="btn small icon ghost" data-act="pv-completa" title="Pantalla completa (F11)">${icon('ampliar')}</button>
          <button class="btn small icon ghost" data-act="pv-mas" title="Más">${icon('more')}</button>
          <button class="btn small" data-act="mejora-pedir" title="Apunta qué hay que cambiar en esta web, con capturas si quieres (Alt+M)">${icon('wand')}<span>Pedir mejoras</span></button>
          <button class="btn small primary" id="pv-vb" data-act="vb-dar">${icon('ok')}<span>Visto bueno</span></button>
        </div>
      </header>
      <div class="pv-stage" id="pv-stage">
        <div class="pv-equipos" id="pv-equipos"></div>
        <img class="pv-velo" id="pv-velo" alt="" draggable="false">
        <div class="pv-info" id="pv-info"></div>
        <div class="pv-loading" id="pv-loading"><i></i></div>
      </div>
    </section>`,
    { con3d: vuela }
  );
  ui.pv = { id: p.id, panes: [], vista: false };
  new ResizeObserver(() => encajaPrevia()).observe($('#pv-stage'));
  ponEquipos();
  const st = $('#pv-stage').getBoundingClientRect();
  const m = main.getBoundingClientRect();
  ui.pvCaja = { x: st.left - m.left, y: st.top - m.top, w: st.width, h: st.height };
  if (vuela) {
    const c = ui.pvCaja;
    // En móvil o tableta la placa no llena la pantalla: se queda al fondo y encima aparece el aparato.
    const hasta = pvModo() === 'desktop' ? c : { x: c.x + c.w * 0.2, y: c.y + c.h * 0.2, w: c.w * 0.6, h: c.h * 0.6 };
    Escena.vista('vuelo', { id: p.id, desde, hasta, zona: null });
    ui.pv.hasta = performance.now() + 640;
  } else {
    ui.pv.hasta = performance.now() + 200;
    $('#pv-velo').src = coverUrl(p) || '';
    $('#pv-velo').classList.add('on');
  }
}
// Pasar a otra sin rehacer nada: se tapa con su portada mientras carga.
function otraPrevia(p) {
  const pv = ui.pv;
  pv.id = p.id;
  pv.vista = false;
  const s = $('.previa');
  s.classList.remove('vuela');
  if (Escena.cual !== 'nada') Escena.vista('nada');
  const v = $('#pv-velo');
  v.src = coverUrl(p) || '';
  v.classList.remove('on', 'izq', 'der');
  void v.offsetWidth;
  v.classList.add('on', ui.pvSentido < 0 ? 'izq' : 'der');
  ui.pvSentido = 1;
  pv.hasta = performance.now() + 260;
  $('#pv-loading').classList.add('on');
  for (const x of pv.panes) if (x.lista) x.wv.loadURL(`${S.base}/w/${p.id}/`).catch(() => {});
}
// La web ya se ve: se quita la portada (o la placa) de delante.
function previaLista() {
  const pv = ui.pv;
  if (!pv || pv.vista || pv.panes.some((x) => !x.cargada)) return;
  const falta = pv.hasta - performance.now();
  if (falta > 0) {
    clearTimeout(pv.t);
    pv.t = setTimeout(previaLista, falta + 10);
    return;
  }
  pv.vista = true;
  const s = $('.previa');
  if (!s) return;
  s.classList.add('lista');
  $('#pv-velo').classList.remove('on');
  $('#pv-loading').classList.remove('on');
  if (s.classList.contains('vuela'))
    setTimeout(() => {
      if (ui.view === 'preview' && Escena.cual === 'vuelo') Escena.vista('nada');
      s.classList.remove('vuela');
    }, 420);
}

// ---------------------------------------------------------------- los aparatos
// Cada aparato es una web cargada aparte. Se reutiliza el que ya haya: cambiar de modo no carga de más.
function ponEquipos() {
  const pv = ui.pv;
  const quiero = equiposDe(pvModo());
  const caja = $('#pv-equipos');
  const queda = [];
  for (const dev of quiero) {
    let x = pv.panes.find((y) => y.dev === dev && !queda.includes(y));
    if (!x) x = pv.panes.find((y) => !queda.includes(y) && !quiero.includes(y.dev));
    if (!x) x = nuevoEquipo(dev);
    else if (x.dev !== dev) {
      x.dev = dev;
      if (x.lista) emula(x).then(() => x.vivo() && x.wv.reload());
    }
    queda.push(x);
  }
  for (const x of pv.panes) if (!queda.includes(x)) x.el.remove();
  pv.panes = queda;
  for (const x of queda) if (!x.el.isConnected) caja.appendChild(x.el);
  queda.forEach((x, i) => (x.el.style.order = i));
  encajaPrevia();
  // Al pedir un aparato más, la web que ya se ve no se tapa.
  if (pv.vista && queda.some((x) => !x.cargada)) $('#pv-loading').classList.add('on');
}
function nuevoEquipo(dev) {
  const pv = ui.pv;
  const el = document.createElement('div');
  el.className = 'pv-hueco';
  el.innerHTML = '<div class="pv-equipo"><div class="pv-pantalla"></div></div>';
  const wv = document.createElement('webview');
  wv.setAttribute('partition', 'persist:vitrina-vista');
  wv.setAttribute('webpreferences', 'contextIsolation=yes');
  wv.setAttribute('src', 'about:blank');
  $('.pv-pantalla', el).appendChild(wv);
  const x = { dev, el, wv, wcId: null, lista: false, cargada: false, vivo: () => ui.pv === pv && pv.panes.includes(x) };
  wv.addEventListener('did-start-loading', () => {
    if (!x.lista) return;
    x.cargada = false;
    const l = $('#pv-loading');
    if (l) l.classList.add('on');
  });
  wv.addEventListener('did-stop-loading', () => {
    if (!x.lista || wv.getURL() === 'about:blank') return;
    x.cargada = true;
    x.el.classList.add('lista');
    if (pv.panes.every((y) => y.cargada)) {
      const l = $('#pv-loading');
      if (l) l.classList.remove('on');
      previaLista();
    }
  });
  wv.addEventListener('dom-ready', async () => {
    if (x.lista) return;
    x.lista = true;
    x.wcId = wv.getWebContentsId();
    await emula(x);
    if (x.vivo()) wv.loadURL(`${S.base}/w/${ui.pv.id}/`).catch(() => {});
  });
  return x;
}
// Las órdenes de emulación van en fila y siempre aplican el modo elegido en ese momento,
// así cambiar de aparato mientras carga nunca deja la vista en un modo cruzado.
let emuChain = Promise.resolve();
function emula(x) {
  emuChain = emuChain.then(() => (x.wcId && x.vivo() ? V.call('emulate', x.wcId, x.dev).catch((e) => toast('Vista previa: ' + e.message, 'error')) : null));
  return emuChain;
}
function encajaPrevia() {
  const st = $('#pv-stage');
  if (!st || !ui.pv) return;
  const modo = pvModo();
  st.dataset.modo = modo;
  const W = st.clientWidth;
  const H = st.clientHeight;
  if (!W || !H) return;
  const pon1 = (x, w, h, pad, s) => {
    const eq = $('.pv-equipo', x.el);
    eq.className = 'pv-equipo ' + (x.dev === 'desktop' ? 'pc' : x.dev);
    const pa = $('.pv-pantalla', x.el);
    const entero = !w;
    pa.style.width = entero ? '100%' : w + 'px';
    pa.style.height = entero ? '100%' : h + 'px';
    eq.style.transform = entero ? '' : `scale(${s})`;
    x.el.style.width = entero ? '100%' : (w + pad * 2) * s + 'px';
    x.el.style.height = entero ? '100%' : (h + pad * 2) * s + 'px';
    x.el.classList.toggle('entero', entero);
  };
  let info = '';
  if (modo === 'desktop') {
    pon1(ui.pv.panes[0], 0);
  } else if (modo === 'ambos') {
    const [pc, mv] = ui.pv.panes;
    const d = DEV.movil;
    const sm = Math.min(1, (H - 84) / (d.h + d.pad * 2));
    const am = (d.w + d.pad * 2) * sm;
    const ap = W - am - 108;
    const sp = Math.min(1, ap / PC);
    pon1(pc, Math.max(PC, ap), (H - 84) / sp, 0, sp);
    pon1(mv, d.w, d.h, d.pad, sm);
    info = `Ordenador al ${Math.round(sp * 100)} % · Móvil de ${d.w} × ${d.h} al ${Math.round(sm * 100)} %`;
  } else {
    const d = DEV[modo];
    const s = Math.min(1, (W - 80) / (d.w + d.pad * 2), (H - 84) / (d.h + d.pad * 2));
    pon1(ui.pv.panes[0], d.w, d.h, d.pad, s);
    info = `${d.label} · ${d.w} × ${d.h} · táctil · al ${Math.round(s * 100)} %`;
  }
  $('#pv-info').textContent = info;
}
function ponModo(m) {
  if (!PV_MODOS[m] || m === ui.pvMode || !ui.pv) return;
  ui.pvMode = m;
  store.set('pvMode', m);
  if (Escena.cual === 'vuelo') Escena.vista('nada');
  ponEquipos();
  barraPrevia();
}
function pvReload() {
  if (ui.pv) for (const x of ui.pv.panes) if (x.lista) x.wv.reload();
}

// ---------------------------------------------------------------- la barra
function barraPrevia() {
  const p = proj(ui.pvId);
  if (!p || !$('#pv-name')) return;
  $('.previa').dataset.id = p.id;
  trozo('#pv-name', esc(p.name));
  // En la barra cabe una sola etiqueta: si le falta algo, esa.
  const falta = vbDe(p).revisar && p.faltas;
  trozo('#pv-status', etapaChip(p) + (falta ? `<button class="etq falta" data-act="pv-falta" title="${esc(faltasTxt(p))}">${icon('wand')}Le falta un repaso</button>` : vbEtiqueta(p)));
  const L = (ui.pvLista && ui.pvLista.ids.filter((x) => proj(x))) || [];
  const i = L.indexOf(p.id);
  trozo('#pv-nav', L.length > 1 ? `<button class="redondo" data-act="pv-pasa" data-n="-1" title="Anterior (Alt+←)">${icon('back')}</button><span><b>${i + 1}</b> de ${L.length}<small>${esc(ui.pvLista.nombre)}</small></span><button class="redondo" data-act="pv-pasa" data-n="1" title="Siguiente (Alt+→)">${icon('der')}</button>` : '');
  const vb = $('#pv-vb');
  const dado = !!vbDe(p).aprobada;
  vb.classList.toggle('primary', !dado);
  vb.classList.toggle('dado', dado);
  vb.querySelector('span:last-child').textContent = dado ? 'Visto bueno dado' : 'Visto bueno';
  vb.title = dado
    ? `Le diste el visto bueno ${fmtWhen(sale(p).aprobada && sale(p).aprobada.at)}. Pulsa si quieres quitárselo.`
    : vbDe(p).motivo === 'cambios'
      ? 'Ha cambiado desde tu último visto bueno. Mírala y, si está bien, dáselo otra vez (Alt+Intro).'
      : 'Mírala bien (también en móvil). Si está lista para enseñarla, dale el visto bueno (Alt+Intro).';
  $$('#pv-seg button').forEach((b) => b.classList.toggle('on', b.dataset.mode === pvModo()));
}
function completa(si) {
  ui.pvCompleta = si;
  $('#app').classList.toggle('solo', si);
  V.call('ventana:completa', si).catch(() => {});
}
// Al salir: se sueltan las webs cargadas (es lo que más memoria gasta).
function sueltaPrevia() {
  if (ui.pvCompleta) completa(false);
  ui.pvVuelve = ui.pvId;
  if (ui.pv) clearTimeout(ui.pv.t);
  ui.pv = null;
  $$('webview', lona).forEach((w) => w.remove());
}
async function volverPrevia() {
  if (ui.volviendo) return;
  ui.volviendo = true;
  const a = vistaVolver();
  const id = ui.pvId;
  if (Escena.hay3d && (a === 'hoy' || (a === 'webs' && modoWebs() === 'muro'))) await Escena.prepara(id);
  ui.volviendo = false;
  if (ui.view !== 'preview') return;
  if (a === 'webs' && ui.wSel) ui.wSel = id;
  go(a);
}

function previaTecla(e, k, escribiendo, nada) {
  if (e.key === 'F5' || (e.ctrlKey && k === 'r')) {
    nada();
    return pvReload();
  }
  if (e.key === 'F11') {
    nada();
    return completa(!ui.pvCompleta);
  }
  if (escribiendo || e.ctrlKey) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    nada();
    return pasaPrevia(e.key === 'ArrowLeft' ? -1 : 1);
  }
  if (/^[1-4]$/.test(k)) {
    nada();
    return ponModo(Object.keys(PV_MODOS)[+k - 1]);
  }
  if (e.altKey && e.key === 'Enter') {
    nada();
    const p = proj(ui.pvId);
    return p && !vbDe(p).aprobada ? darVistoBueno(p.id) : undefined;
  }
  if (k === 'm') {
    nada();
    return mejoraModal(ui.pvId);
  }
}

const PREVIA_ACTIONS = {
  'pv-back': () => volverPrevia(),
  'pv-mode': (_id, b) => ponModo(b.dataset.mode),
  'pv-pasa': (_id, b) => pasaPrevia(+b.dataset.n),
  'pv-falta': (id) => toast(`Antes de enseñarla: ${faltasTxt(proj(id))}.`, 'info', { ms: 9000 }),
  'pv-reload': () => pvReload(),
  'pv-completa': () => completa(!ui.pvCompleta),
  'pv-cover': (id) => {
    const x = ui.pv && ui.pv.panes[0];
    if (!x || !x.wcId) return;
    return run(async () => {
      await V.call('project:coverFromView', id, x.wcId);
      toast('Portada actualizada con lo que se ve ahora.', 'ok');
    });
  },
  'pv-browser': (id) => V.call('project:openBrowser', id),
  'pv-mas': (id, b) =>
    openMenu(b, [
      { icon: 'tag', label: 'Datos de venta…', fn: () => ventaModal(id) },
      { icon: 'nota', label: 'Apuntar una nota…', fn: () => ventaModal(id, 'nota') },
      { sep: true },
      { icon: 'globe', label: 'Abrir en tu navegador', fn: () => PREVIA_ACTIONS['pv-browser'](id) },
      { icon: 'camera', label: 'Usar lo que se ve como portada', fn: () => PREVIA_ACTIONS['pv-cover'](id) },
      { icon: 'download', label: 'Descargar el ZIP', fn: () => doZip(id) },
      { sep: true },
      { icon: 'more', label: 'Todo lo demás…', fn: () => webMenu(id, b.isConnected ? b : main) },
    ]),
};
