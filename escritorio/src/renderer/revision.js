'use strict';
// Visto bueno, publicación en Cloudflare y mejoras (interfaz).
// Solo define funciones y tablas; usa las utilidades de app.js y ventas.js ($, esc, icon, modal, toast,
// run, V, S, ui, sale, etapaDe…), que ya existen cuando estas funciones se llaman.

const ESTADOS_M = {
  pendiente: { label: 'Pendiente', icon: 'reloj' },
  'en-curso': { label: 'En curso', icon: 'refresh' },
  duda: { label: 'Con duda', icon: 'megaphone' },
  aplicada: { label: 'Aplicada', icon: 'check' },
  'no-aplicada': { label: 'No aplicada', icon: 'close' },
  retirada: { label: 'Retirada', icon: 'undo' },
};
const MAX_IMGS = 12;
const MAX_IMG_BYTES = 15 * 1024 * 1024;

const cfS = () => S.cf || {};
const trabajoDe = (p) => (cfS().trabajos || {})[p.id] || null;
const vbDe = (p) => (p && p.vb) || {};
const hostSolo = (u) =>
  String(u || '')
    .replace(/^https?:\/\//i, '')
    .split('/')[0]
    .toLowerCase();
const mismaCarpeta = (a, b) => !!a && String(a).toLowerCase() === String(b || '').toLowerCase();
const fileUrl = (ruta) => V.rutaImg ? V.rutaImg(ruta) : 'file:///' + encodeURI(String(ruta).replace(/\\/g, '/')).replace(/#/g, '%23');

// ---------------------------------------------------------------- visto bueno
// Dirección que tiene (o tendrá) la web en Cloudflare.
function direccionCf(p) {
  const pub = sale(p).publicada;
  if (pub && pub.url) return { url: pub.url, exacta: true };
  const sub = cfS().subdominio;
  const nombre = p.proyecto || p.slug || 'web';
  return sub ? { url: `https://${nombre}.${sub}.workers.dev`, exacta: true } : { url: `https://${nombre}.<tu-subdominio>.workers.dev`, exacta: false };
}
function mejorasDe(p) {
  return (S.mejoras || []).filter((m) => (m.web && mismaCarpeta(m.web.carpeta, p.carpeta)) || (m.respuesta && m.respuesta.webs.some((w) => mismaCarpeta(w, p.carpeta))));
}
// ¿Hay una mejora aplicada a esta web después de su último visto bueno?
function mejoraPorRevisar(p) {
  const a = sale(p).aprobada;
  const desde = (a && a.at) || 0;
  return mejorasDe(p).some((m) => m.respuesta && m.respuesta.estado === 'aplicada' && (m.respuesta.cuando || m.creada) > desde);
}
// Lo que le falta a una web para estar al nivel de las demás, con palabras normales.
const faltasTxt = (p) => (p.faltas || []).map((t) => t.replace(/[.\s]+$/, '')).join(' · ');
function vbEtiqueta(p) {
  const v = vbDe(p);
  if (!v.revisar) return '';
  return vbEstado(p, v) + (p.faltas ? `<span class="etq falta" title="${esc(faltasTxt(p))}">${icon('wand')}Le falta un repaso</span>` : '');
}
function vbEstado(p, v) {
  if (mejoraPorRevisar(p)) return `<span class="etq mejora">${icon('wand')}Mejora aplicada: revísala</span>`;
  if (v.motivo === 'cambios') return `<span class="etq cambios">${icon('refresh')}Cambios por revisar</span>`;
  return etapaDe(p) === 'por-revisar' ? '<span class="etq nueva">Sin revisar</span>' : '<span class="etq cambios">Sin visto bueno</span>';
}
// Webs que el usuario tiene que mirar, en el orden de «Hoy»: primero las que ya están publicadas o enviadas
// y han cambiado (alguien puede estar viendo la versión vieja), luego las nuevas, las mejores antes.
// Las que aún no llegan al mínimo se quedan al final.
function porRevisar() {
  const peso = (p) => (etapaDe(p) === 'por-revisar' || etapaDe(p) === 'por-subir' ? 1 : 0);
  return S.projects
    .filter((p) => vbDe(p).revisar && p.hasFiles && !p.building)
    .sort((a, b) => peso(a) - peso(b) || !!a.faltas - !!b.faltas || (b.repaso ?? ordenDe(b)) - (a.repaso ?? ordenDe(a)) || (a.createdAt || 0) - (b.createdAt || 0));
}
function porPublicar() {
  return S.projects
    .filter((p) => p.hasFiles && !p.building && (vbDe(p).publicar || (trabajoDe(p) && vbDe(p).aprobada)))
    .sort((a, b) => ordenDe(b) - ordenDe(a) || (a.createdAt || 0) - (b.createdAt || 0));
}

function revisarRow(p) {
  const e = etapaDe(p);
  const ya = e !== 'por-revisar' && e !== 'por-subir';
  return `<article class="fila revisar" data-id="${p.id}">
    ${miniCover(p)}
    <div class="quien">
      <h3><button class="nombre" data-act="venta" title="Datos de venta">${esc(p.name)}</button></h3>
      ${clienteDe(p) ? `<p class="client">${esc(clienteDe(p))}</p>` : ''}
      <div class="etqs">${vbEtiqueta(p)}${ya ? `<span class="etq suave">${esc(ETAPAS[e].label)} · sigue publicada la versión anterior</span>` : ''}<span class="etq-cuando">Versión de ${esc(fmtWhen(p.filesUpdatedAt))}</span></div>
    </div>
    <div class="fila-acc">
      <button class="btn small primary" data-act="vb-ver" title="Abre la web para mirarla; el visto bueno se da allí">${icon('eye')}Ver y dar el visto bueno</button>
      <button class="btn small ghost" data-act="mejora-pedir" title="Apunta qué hay que cambiar (con capturas si quieres)">${icon('wand')}Pedir mejoras</button>
    </div>
    <button class="btn small icon ghost" data-act="hoy-more" title="Más">${icon('more')}</button>
  </article>`;
}

// Botones de un error de publicación, según lo que haya pasado.
function errorPubBtns(t) {
  const tipo = (t.error && t.error.tipo) || '';
  const b = [];
  if (tipo === 'sin-sesion') b.push(`<button class="btn small primary" data-act="cf-ajustes">${icon('cloud')}Conectar con Cloudflare</button>`);
  if (tipo === 'varias-cuentas') b.push(`<button class="btn small primary" data-act="cf-ajustes">${icon('gear')}Elegir cuenta</button>`);
  if (tipo === 'sin-subdominio') b.push(`<button class="btn small primary" data-act="cf-onboarding">${icon('globe')}Elegir mi dirección en Cloudflare</button>`);
  if (['sin-herramienta', 'sin-node', 'node-viejo'].includes(tipo)) b.push(`<button class="btn small" data-act="cf-ajustes">${icon('gear')}Ver en Ajustes</button>`);
  if (['limite', 'tocada', 'ya-existe'].includes(tipo)) b.push(`<button class="btn small" data-act="cf-open">${icon('cloud')}Abrir Cloudflare</button>`);
  if (tipo === 'sin-visto-bueno') b.push(`<button class="btn small primary" data-act="vb-ver">${icon('eye')}Ver y dar el visto bueno</button>`);
  else b.push(`<button class="btn small ${b.length ? '' : 'primary'}" data-act="cf-publicar">${icon('refresh')}Reintentar</button>`);
  b.push(`<button class="btn small ghost" data-act="cf-manual">${icon('download')}Subir a mano</button>`);
  return b.join('');
}
function manualBox(p) {
  const key = `url:${p.id}`;
  const draft = ui.drafts[key] ?? '';
  const d = direccionCf(p);
  return `<div class="pub-manual">
      <div class="fila-acc">
        <button class="btn small" data-act="zip" title="Guarda el ZIP en Descargas">${icon('download')}${V.movil ? 'Sacar el ZIP' : 'Guardar ZIP'}</button>
        <button class="btn small ghost" data-act="cf-open" title="Abre Cloudflare en el navegador">${icon('cloud')}Abrir Cloudflare</button>
        ${cfS().conectado ? `<button class="enlace-btn" data-act="cf-manual" title="Que la publique VITRINA">Publicar desde VITRINA</button>` : ''}
      </div>
      <div class="url-box">
        <div class="url-in">
          <input data-url data-key="${esc(key)}" value="${esc(draft)}" placeholder="Pega aquí la dirección publicada" spellcheck="false" autocomplete="off">
          <button class="btn small icon primary" data-act="url-save" title="Guardar (Intro)">${icon('check')}</button>
        </div>
        ${
          d.exacta
            ? `<button class="sugerencia" data-act="url-suggest" title="Rellenar con esta dirección (luego Intro para guardarla)">Será <b>${esc(d.url)}</b></button>`
            : `<span class="sugerencia">Será algo como <b>${esc(d.url)}</b></span>`
        }
      </div>
    </div>`;
}
function publicarCentro(p) {
  const t = trabajoDe(p);
  const cf = cfS();
  const d = direccionCf(p);
  const ya = !!(sale(p).publicada && !sale(p).publicada.manual);
  const enMarcha = t && ['cola', 'publicando', 'esperando'].includes(t.estado);
  const manual = !enMarcha && (ui.manual[p.id] || !cf.conectado);
  let centro;
  if (t && (t.estado === 'cola' || t.estado === 'publicando')) {
    centro = `<div class="pub-prog"><span class="spinner mini"></span><div><b>${esc(t.estado === 'cola' ? 'En cola' : 'Publicando en Cloudflare')}</b><span>${esc(t.estado === 'cola' ? 'Se publican de una en una.' : t.paso || '')}</span></div><button class="btn small ghost" data-act="cf-cancelar">Cancelar</button></div>`;
  } else if (t && t.estado === 'esperando') {
    centro = `<div class="pub-prog espera">${t.comprobando ? '<span class="spinner mini"></span>' : `<span class="ic">${ICONS.cloud}</span>`}<div><b>Subida. Cloudflare aún no la enseña</b><span>${esc(t.url ? hostSolo(t.url) : '')} · suele tardar unos segundos. No pasa a «Por enviar» hasta que responda.</span></div><button class="btn small" data-act="cf-recomprobar" ${t.comprobando ? 'disabled' : ''}>${icon('refresh')}Volver a comprobar</button></div>`;
  } else if (manual) {
    centro = `${t && t.estado === 'error' ? `<p class="pub-msg">${esc(t.error.msg)}</p>` : ''}${manualBox(p)}`;
  } else if (t && t.estado === 'error') {
    centro = `<div class="pub-error"><p class="pub-msg">${esc(t.error.msg)}</p><div class="fila-acc">${errorPubBtns(t)}</div></div>`;
  } else {
    centro = `<div class="pub-auto">
      <button class="btn small primary" data-act="cf-publicar" title="VITRINA la sube a Cloudflare (gratis)">${icon('cloud')}${ya ? 'Publicar la versión nueva' : 'Publicar'}</button>
      <span class="sugerencia">${ya ? 'En su dirección de siempre: ' : d.exacta ? 'Será ' : 'Será algo como '}<b>${esc(d.url)}</b></span>
      <button class="enlace-btn" data-act="cf-manual">Subir a mano</button>
    </div>`;
  }
  return { html: centro, manual };
}
function publicarRow(p) {
  const { html: centro, manual } = publicarCentro(p);
  const e = etapaDe(p);
  return `<article class="fila publicar ${manual ? 'manual' : ''}" data-id="${p.id}">
    ${miniCover(p)}
    <div class="quien">
      <h3><button class="nombre" data-act="venta" title="Datos de venta">${esc(p.name)}</button></h3>
      ${clienteDe(p) ? `<p class="client">${esc(clienteDe(p))}</p>` : ''}
      <button class="slug" data-act="slug-copy" title="Copiar este nombre (el de la web en Cloudflare)">${icon('copy')}${esc(p.proyecto || p.slug || 'web')}</button>
      ${e !== 'por-subir' ? `<div class="etqs"><span class="etq suave">${esc(ETAPAS[e].label)} · versión nueva con tu visto bueno</span></div>` : ''}
    </div>
    <div class="pub-centro">${centro}</div>
    <button class="btn small icon ghost" data-act="hoy-more" title="Más">${icon('more')}</button>
  </article>`;
}

// Trozos que «Por enviar» añade a cada tarjeta: volver a publicar, cambios pendientes y aviso de la imagen de WhatsApp.
function publicadaHtml(p) {
  const s = sale(p);
  const v = vbDe(p);
  const t = trabajoDe(p);
  const bits = [];
  if (t && (t.estado === 'cola' || t.estado === 'publicando')) bits.push(`<span class="dato"><span class="spinner mini"></span>Publicando la versión nueva…</span>`);
  else if (cfS().conectado && v.aprobada && s.url) bits.push(`<button class="dato" data-act="republicar" title="Vuelve a subir esta versión (la que tiene tu visto bueno) a Cloudflare">${icon('cloud')}Volver a publicar</button>`);
  if (v.revisar) bits.push(`<button class="dato falta" data-act="vb-ver" title="Lo publicado sigue siendo la versión anterior">${icon('eye')}Hay cambios por revisar</button>`);
  const pub = s.publicada;
  if (cfS().conectado && pub && !pub.manual && pub.proyecto && !t) bits.push(`<button class="dato" data-act="cf-borrar" title="Borra esta web de Cloudflare: su enlace deja de funcionar. En VITRINA no se borra nada">${icon('trash')}Quitar de Cloudflare</button>`);
  if (s.url && p.ogHost && !(pub && !pub.manual) && hostSolo(s.url) !== p.ogHost)
    bits.push(`<span class="dato falta" title="La imagen de vista previa de esta web apunta a ${esc(p.ogHost)} y la dirección guardada es ${esc(hostSolo(s.url))}. Si la publicas desde VITRINA se corrige sola.">${icon('image')}WhatsApp no enseñará la imagen</span>`);
  return bits.join('');
}

// Da el visto bueno a la versión que se está viendo. Repasando una lista, pasa sola a la siguiente.
async function darVistoBueno(id) {
  const p = proj(id);
  if (!p || ui.aprobando) return;
  ui.aprobando = true;
  try {
    const sello = sale(p).aprobada || null;
    const r = await V.call('web:aprobar', id);
    const quedan = porRevisar().filter((x) => x.id !== id);
    const enLista = ui.view === 'preview' && ui.pvLista ? ui.pvLista.ids.slice(ui.pvLista.ids.indexOf(id) + 1).map(proj) : [];
    const sig = enLista.find((x) => x && vbDe(x).revisar && x.hasFiles) || quedan[0];
    const que = r.publicando ? 'Publicándola en Cloudflare…' : r.etapa === 'por-subir' || vbDe(proj(id)).publicar ? 'Ya está en «Publicar».' : '';
    conDeshacer(
      `${p.name}: visto bueno dado. ${que}`.trim(),
      async () => {
        if (trabajoDe(proj(id))) await V.call('cf:cancelar', id).catch(() => {});
        if (sello) await V.call('web:reaprobar', id, sello);
        else await V.call('web:desaprobar', id);
      },
      { ms: 10000 }
    );
    if (ui.view === 'preview' && ui.pvId === id) {
      if (sig) abrePrevia(sig.id);
      else {
        ACTIONS['pv-back']();
        toast('Ya no queda ninguna por revisar.', 'ok');
      }
    }
  } catch (e) {
    toast(e.message, 'error', { ms: 8000 });
  }
  ui.aprobando = false;
}
async function quitarVistoBueno(id) {
  const p = proj(id);
  if (!p) return;
  const sello = sale(p).aprobada;
  await run(async () => {
    await V.call('web:desaprobar', id);
    if (sello) conDeshacer(`${p.name}: visto bueno quitado.`, () => V.call('web:reaprobar', id, sello));
    else toast(`${p.name}: visto bueno quitado.`, 'ok');
  });
}
async function publicar(id) {
  try {
    const n = await V.call('cf:publicar', id);
    if (id === 'todas') toast(n ? `${plural(n, 'web', 'webs')} en cola para publicar. Van de una en una.` : 'No hay nada más que publicar.', n ? 'ok' : 'info');
  } catch (e) {
    toast(e.message, 'error', { ms: 8000, action: /conectada|cuentas/.test(e.message) ? { label: 'Ajustes', fn: () => ajustesModal('cf') } : null });
  }
}

// ---------------------------------------------------------------- Cloudflare en Ajustes
function cfBoxHtml() {
  const c = cfS();
  const l = [];
  const linea = (cls, html) => l.push(`<p class="cf-l ${cls}"><i></i><span>${html}</span></p>`);
  const lista = !!c.herramienta && !!c.node && !c.herramientaError;
  if (!c.herramienta) linea('mal', 'Falta la herramienta de Cloudflare (wrangler) en el buzón. Sin ella, las webs se suben a mano. <button type="button" class="enlace-btn" data-cf="buscar-wrangler">Decir dónde está…</button>');
  else if (!c.node) linea('mal', 'No encuentro Node.js en este PC, y la herramienta de Cloudflare lo necesita. <button type="button" class="enlace-btn" data-cf="buscar-node">Decir dónde está node.exe…</button>');
  else if (c.herramientaError) linea('mal', `${esc(c.herramientaError)} <button type="button" class="enlace-btn" data-cf="buscar-node">Elegir otro node.exe…</button>`);
  else linea(c.version ? 'bien' : '', `Herramienta de Cloudflare instalada${c.version ? ` (wrangler ${esc(c.version)})` : ''}.`);
  const cuenta = (c.cuentas || []).find((x) => x.id === c.cuentaId) || ((c.cuentas || []).length === 1 ? c.cuentas[0] : null);
  if (lista) {
    if (c.login) linea('espera', 'Se ha abierto Cloudflare en tu navegador. Entra con tu cuenta y pulsa <b>Allow</b>. Tienes 2 minutos.');
    else if (c.comprobando) linea('espera', 'Comprobando la conexión…');
    else if (c.sesion === 'si' && c.faltaCuenta) linea('aviso', `Conectada, pero tu usuario tiene ${c.cuentas.length} cuentas. Elige en cuál se publica:`);
    else if (c.sesion === 'si') linea('bien', `Conectada a tu cuenta${cuenta ? ` <b>${esc(cuenta.name)}</b>` : ''}.`);
    else if (c.sesion === 'no') linea('', 'Sin conectar. Pulsa «Conectar con Cloudflare»: se abre tu navegador, entras con tu cuenta y pulsas <b>Allow</b>. Solo hay que hacerlo una vez.');
    else if (c.sesion === 'desconocida') linea('aviso', `No he podido comprobar la conexión. ${esc(c.error || '')}`);
    else linea('', 'Aún no se ha comprobado la conexión.');
  }
  const cuentas =
    lista && c.sesion === 'si' && (c.cuentas || []).length > 1
      ? `<div class="seg-field">${c.cuentas.map((x) => `<button type="button" data-cf="cuenta" data-cuenta="${esc(x.id)}" class="${x.id === c.cuentaId ? 'on' : ''}">${esc(x.name)}</button>`).join('')}</div>`
      : '';
  if (lista && c.sesion === 'si' && !c.faltaCuenta)
    linea('', c.subdominio ? `Tus webs salen en <b>https://&lt;nombre-de-la-web&gt;.${esc(c.subdominio)}.workers.dev</b>` : 'La dirección exacta de tus webs se sabrá al publicar la primera (será https://&lt;nombre-de-la-web&gt;.&lt;tu-subdominio&gt;.workers.dev).');
  if (c.probando) linea('espera', 'Probando sin publicar…');
  else if (c.ensayo && c.ensayo.ok) linea('bien', `Prueba sin publicar: bien. La herramienta arranca y ha leído los ${esc(c.ensayo.archivos)} archivos de «${esc(c.ensayo.web)}». No se ha subido nada.`);
  else if (c.ensayo) linea('mal', `Prueba sin publicar: ha fallado. ${esc(c.ensayo.error || '')}`);
  const ocupado = c.login || c.comprobando || c.probando;
  const btn = [];
  if (c.login) btn.push('<button type="button" class="btn small" data-cf="cancelar">Cancelar</button>');
  else if (lista && c.sesion !== 'si') btn.push(`<button type="button" class="btn small primary" data-cf="conectar" ${ocupado ? 'disabled' : ''}>${icon('cloud')}Conectar con Cloudflare</button>`);
  btn.push(`<button type="button" class="btn small" data-cf="comprobar" ${ocupado || !lista ? 'disabled' : ''}>${icon('refresh')}Comprobar conexión</button>`);
  btn.push(`<button type="button" class="btn small" data-cf="probar" ${ocupado || !lista ? 'disabled' : ''} title="Hace todo menos subir: comprueba que la herramienta arranca y lee una web">${icon('play')}Probar sin publicar</button>`);
  if (lista && c.sesion === 'si') btn.push(`<button type="button" class="btn small ghost" data-cf="desconectar" ${ocupado ? 'disabled' : ''}>Desconectar</button>`);
  btn.push('<button type="button" class="enlace-btn" data-cf="registro">Ver registro</button>');
  const n = c.publicadas || 0;
  return `${l.join('')}${cuentas}
    <div class="row">${btn.join('')}</div>
    <label class="toggle ${c.sesion === 'si' ? '' : 'apagado'}"><input type="checkbox" data-cf-auto ${c.auto ? 'checked' : ''}><i></i>Publicar sola al dar el visto bueno</label>
    <p class="hint cf-gratis ${c.aviso ? 'aviso' : ''}">Es gratis: cada web es un Cloudflare Worker solo de archivos, sin límite de visitas y sin tarjeta. Caben ${esc(c.limite || 100)} webs publicadas a la vez; llevas ${n}.${c.aviso ? ' Ve borrando en Cloudflare las de negocios que no interesan.' : ''}</p>`;
}
function cfBoxRefresh() {
  const el = document.getElementById('cf-box');
  if (!el) return;
  const html = cfBoxHtml();
  if (el._html === html) return;
  el._html = html;
  el.innerHTML = html;
}
function cfBoxMount(el) {
  cfBoxRefresh();
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-cf]');
    if (!b || b.disabled) return;
    const que = b.dataset.cf;
    try {
      if (que === 'conectar') {
        await V.call('cf:login');
        toast(cfS().conectado ? 'Conectada con Cloudflare. A partir de ahora, lo que tenga tu visto bueno se publica solo.' : 'Conectada con Cloudflare.', 'ok', { ms: 8000 });
      } else if (que === 'cancelar') await V.call('cf:login-cancel');
      else if (que === 'comprobar') await V.call('cf:estado');
      else if (que === 'probar') await V.call('cf:probar');
      else if (que === 'registro') await V.call('cf:registro');
      else if (que === 'cuenta') await V.call('settings:update', { cfCuentaId: b.dataset.cuenta });
      else if (que === 'buscar-node' || que === 'buscar-wrangler') {
        const ruta = await V.call('pick', que === 'buscar-node' ? 'node' : 'wrangler');
        if (ruta) await V.call('settings:update', que === 'buscar-node' ? { cfNode: ruta } : { cfWrangler: ruta });
      }
      else if (que === 'desconectar') {
        if (await confirmModal({ title: 'Desconectar de Cloudflare', text: 'VITRINA dejará de publicar sola. Las webs ya publicadas siguen en su sitio. Puedes volver a conectar cuando quieras.', ok: 'Desconectar' })) {
          await V.call('cf:logout');
          toast('Desconectada de Cloudflare.', 'ok');
        }
      }
    } catch (err) {
      if (!/cancelad/i.test(err.message)) toast(err.message, 'error', { ms: 9000 });
    }
  });
  el.addEventListener('change', (e) => {
    if (e.target.matches('[data-cf-auto]')) run(() => V.call('settings:update', { cfAuto: e.target.checked }));
  });
}

// ---------------------------------------------------------------- mejoras
const webDeMejora = (m) => (m.web ? S.projects.find((p) => mismaCarpeta(p.carpeta, m.web.carpeta)) || S.projects.find((p) => m.web.proyecto && p.proyecto === m.web.proyecto) || null : null);
const mejorasPendientes = () => (S.mejoras || []).filter((m) => m.pendiente).length;
const mejoraImg = (m, n) => fileUrl(`${S.mejorasDir}\\${m.id}\\${n}`);

function mejoraItem(m) {
  const est = ESTADOS_M[m.estado] || ESTADOS_M.pendiente;
  const r = m.respuesta;
  // Webs que tocó esta mejora y están esperando el visto bueno.
  const tocadas = r && r.estado === 'aplicada' ? S.projects.filter((p) => vbDe(p).revisar && ((m.web && mismaCarpeta(m.web.carpeta, p.carpeta)) || r.webs.some((w) => mismaCarpeta(w, p.carpeta)))) : [];
  return `<article class="mej est-${esc(m.estado)}" data-mid="${esc(m.id)}">
    <header>
      <span class="etq-estado">${icon(est.icon)}${esc(est.label)}</span>
      <span class="mej-cuando">Pedida ${esc(fmtWhen(m.creada))}</span>
      <span class="mej-acc">
        ${m.pendiente && m.estado === 'pendiente' ? `<button class="btn small ghost" data-act="mejora-retirar" title="Ya no hace falta: Claude no la aplicará">Retirar</button>` : ''}
        ${m.retirada ? `<button class="btn small ghost" data-act="mejora-recuperar">Recuperar</button>` : ''}
        ${V.movil ? `<button class="btn small ghost" data-act="mejora-hecha">${icon(r ? 'undo' : 'check')}${r ? 'Reabrir' : 'Hecha'}</button><button class="btn small" data-act="mejora-carpeta">${icon('copy')}Copiar encargo</button>` : `<button class="btn small icon ghost" data-act="mejora-carpeta" title="Abrir su carpeta">${icon('folder')}</button>`}
      </span>
    </header>
    ${m.texto ? `<p class="mej-texto">${esc(m.texto)}</p>` : '<p class="mej-texto vacio">Solo imágenes.</p>'}
    ${m.imagenes.length ? `<div class="mej-imgs">${m.imagenes.map((n, i) => `<button data-act="mejora-img" data-n="${i}" title="Ver la imagen"><img src="${mejoraImg(m, n)}" alt="" draggable="false" loading="lazy"></button>`).join('')}</div>` : ''}
    ${
      r
        ? `<div class="mej-resp"><b>${icon('wand')}${/en el móvil/.test(r.texto) ? 'Hecha' : 'Claude'}${r.cuando ? ` · ${esc(fmtWhen(r.cuando))}` : ''}</b><p>${esc(r.texto || (r.estado === 'en-curso' ? 'Estoy con ello.' : ''))}</p>${
            tocadas.length ? `<div class="mej-rev">${tocadas.map((p) => `<button class="btn small primary" data-act="mejora-revisar" data-web="${p.id}">${icon('eye')}Revisar ${esc(p.name)}</button>`).join('')}</div>` : ''
          }</div>`
        : ''
    }
  </article>`;
}

function renderMejoras() {
  const todas = S.mejoras || [];
  const cuenta = { pendiente: 0, duda: 0, aplicada: 0, 'no-aplicada': 0, retirada: 0 };
  for (const m of todas) cuenta[m.estado === 'en-curso' ? 'pendiente' : m.estado] = (cuenta[m.estado === 'en-curso' ? 'pendiente' : m.estado] || 0) + 1;
  const filtros = [
    ['todas', 'Todas', todas.length - cuenta.retirada],
    ['pendiente', 'Pendientes', cuenta.pendiente],
    ['duda', 'Con duda', cuenta.duda],
    ['aplicada', 'Aplicadas', cuenta.aplicada],
    ['no-aplicada', 'No aplicadas', cuenta['no-aplicada']],
    ...(cuenta.retirada ? [['retirada', 'Retiradas', cuenta.retirada]] : []),
  ];
  if (!filtros.some((f) => f[0] === ui.mejFiltro)) ui.mejFiltro = 'todas';
  const pasa = (m) => (ui.mejFiltro === 'todas' ? !m.retirada : ui.mejFiltro === 'pendiente' ? m.pendiente : m.estado === ui.mejFiltro);
  // Por web: cada web con sus peticiones (la que tiene la petición más nueva, primero).
  const grupos = new Map();
  for (const m of todas.filter(pasa)) {
    const p = webDeMejora(m);
    const k = m.alcance === 'todas' ? '*' : p ? 'w:' + p.id : 'c:' + ((m.web && m.web.carpeta) || '?');
    if (!grupos.has(k)) grupos.set(k, { k, p, nombre: m.alcance === 'todas' ? 'Todas las webs' : p ? p.name : (m.web && (m.web.nombre || m.web.carpeta)) || 'Web que ya no está', todas: m.alcance === 'todas', lista: [] });
    grupos.get(k).lista.push(m);
  }
  const html = [...grupos.values()]
    .map(
      (g) => `<section class="mej-grupo" ${g.p ? `data-id="${g.p.id}"` : ''}>
      <header class="mej-web">
        ${g.p ? miniCover(g.p) : `<span class="mini-cover"><span>${g.todas ? '∗' : '?'}</span></span>`}
        <div class="quien"><h3>${g.p ? `<button class="nombre" data-act="preview" title="Vista previa">${esc(g.nombre)}</button>` : esc(g.nombre)}</h3><p class="client">${esc(plural(g.lista.length, 'petición', 'peticiones'))}${g.p ? ` · ${esc(ETAPAS[etapaDe(g.p)].label)}` : g.todas ? ' · mejoras generales' : ''}</p></div>
        ${g.p ? vbEtiqueta(g.p) : ''}
        ${g.p ? `<button class="btn small ghost" data-act="mejora-pedir">${icon('plus')}Pedir otra</button>` : ''}
      </header>
      <div class="mej-lista">${g.lista.map(mejoraItem).join('')}</div>
    </section>`
    )
    .join('');
  const pend = cuenta.pendiente;
  const sub = todas.length ? [plural(pend, 'pendiente', 'pendientes'), cuenta.duda ? plural(cuenta.duda, 'con duda', 'con duda') : '', plural(cuenta.aplicada, 'aplicada', 'aplicadas')].filter(Boolean).join(' · ') : 'Lo que quieras cambiar en una web, o en todas';
  pon(`<section class="view mejoras">
    <div class="view-head">
      <div><h1>Mejoras</h1><p class="sub">${esc(sub)}</p></div>
      <div class="head-actions">
        ${V.movil ? '' : `<button class="btn ghost" data-act="mejoras-carpeta" title="Abre la carpeta del buzón donde se guardan">${icon('folder')}Carpeta</button>`}
        <button class="btn primary" data-act="mejora-nueva">${icon('plus')}Pedir una mejora</button>
      </div>
    </div>
    <div class="mej-como ${pend ? 'viva' : ''}">
      <span class="ic">${ICONS.wand}</span>
      ${V.movil ? `<p><b>Las mejoras las aplica Claude.</b> Apúntalas aquí y pulsa «Copiar encargo»: se lo pegas a Claude con la web y te devuelve la versión nueva. Luego la cambias desde «Más → Cambiar sus archivos» y le das otra vez el visto bueno.</p>` : `<p><b>Las mejoras las aplica Claude.</b> Tú las apuntas aquí, con capturas si quieres. Para que las haga, dile <q>mejoras</q> en el chat${pend ? ` (ahora hay ${esc(plural(pend, 'pendiente', 'pendientes'))})` : ''}. Cuando termine, la web vuelve a «Por revisar» para que le des otra vez el visto bueno.</p>`}
      ${V.movil && !pend ? '' : `<button class="btn small ${pend ? 'primary' : ''}" data-act="mejoras-palabra">${icon('copy')}${V.movil ? 'Copiar todo lo pendiente' : 'Copiar «mejoras»'}</button>`}
    </div>
    ${
      todas.length
        ? `<div class="seg mej-filtros">${filtros.map(([k, lab, n]) => `<button data-act="mejoras-filtro" data-f="${k}" class="${ui.mejFiltro === k ? 'on' : ''}">${esc(lab)}<em>${n}</em></button>`).join('')}</div>
           ${html ? `<div class="mej-grupos">${html}</div>` : '<p class="bloque-vacio">Ninguna petición en este apartado.</p>'}`
        : `<div class="empty"><h3>Aún no has pedido ninguna mejora</h3><p>Abre una web, pulsa «Pedir mejoras» y escribe qué cambiarías: un texto, una foto, un color…${V.movil ? '' : ' Puedes pegar capturas con Ctrl+V.'}</p><button class="btn primary" data-act="mejora-nueva">${icon('plus')}Pedir una mejora</button></div>`
    }
  </section>`);
}

// Miniatura (data:) de una imagen adjunta, para enseñarla antes de enviar.
function miniatura(file) {
  return new Promise((resolve) => {
    const fr = new FileReader();
    fr.onerror = () => resolve('');
    fr.onload = () => {
      const im = new Image();
      im.onerror = () => resolve('');
      im.onload = () => {
        const k = Math.min(1, 260 / Math.max(im.naturalWidth, im.naturalHeight, 1));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.naturalWidth * k));
        c.height = Math.max(1, Math.round(im.naturalHeight * k));
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.82));
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

// Redactar una petición: texto libre + imágenes pegadas (Ctrl+V), arrastradas o elegidas.
function mejoraModal(id = null) {
  let p = id ? proj(id) : null;
  let alcance = 'web';
  const imgs = []; // { bytes, thumb, nombre, size }
  let enviando = false;
  const webs = [...S.projects].filter((x) => x.hasFiles).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  modal({
    title: 'Pedir mejoras',
    sub: p ? esc(p.name) + (p.client ? ` · ${esc(p.client)}` : '') : 'Elige la web y cuenta qué cambiarías.',
    clase: 'mejora-modal',
    wide: true,
    body: `
      ${p ? '' : `<label class="field"><span>Web</span><select data-web class="selector">${webs.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></label>`}
      <div class="field"><span>¿Dónde se aplica?</span><div class="seg-field" id="m-alc">
        <button type="button" data-alc="web" class="on">Solo esta web</button>
        <button type="button" data-alc="todas">Todas las webs</button>
      </div></div>
      <label class="field"><span>Qué quieres cambiar</span><textarea data-texto rows="6" placeholder="Por ejemplo: «El titular se corta en el móvil», «Pon esta foto en la portada», «El botón de WhatsApp más grande»…"></textarea></label>
      <div class="field"><span>Imágenes <em data-n>(opcional)</em></span>
        <div class="soltar" data-soltar tabindex="0">
          <div class="soltar-txt">${icon('image')}<p>${V.movil ? '<button type="button" class="btn small" data-elegir>Añadir capturas</button>' : '<b>Pega una captura con Ctrl+V</b>, arrastra imágenes aquí o <button type="button" class="enlace-btn" data-elegir>elígelas</button>.'}<small>png, jpg, webp o gif · hasta ${MAX_IMGS} · 15 MB cada una</small></p></div>
          <div class="adjuntos" data-adjuntos></div>
        </div>
        <input type="file" data-file accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden>
      </div>
      <p class="hint">${V.movil ? `Se guarda en el ${APARATO}. En «Mejoras» puedes copiar el encargo para pegárselo a Claude.` : 'Se guarda en el buzón. Para que Claude la aplique, dile «mejoras» en el chat.'}</p>`,
    foot: `<button class="btn ghost" data-cancel>Cancelar</button><button class="btn primary" data-save>${icon('check')}Guardar petición</button>`,
    onMount(el, close) {
      const ta = $('[data-texto]', el);
      const zona = $('[data-soltar]', el);
      const pinta = () => {
        $('[data-adjuntos]', el).innerHTML = imgs
          .map((im, i) => `<figure class="adj">${im.thumb ? `<img src="${im.thumb}" alt="">` : `<span>${icon('image')}</span>`}<figcaption>${esc(fmtSize(im.size))}</figcaption><button type="button" data-quitar="${i}" title="Quitar">${icon('close')}</button></figure>`)
          .join('');
        $('[data-n]', el).textContent = imgs.length ? `(${imgs.length} de ${MAX_IMGS})` : '(opcional)';
        zona.classList.toggle('con', imgs.length > 0);
      };
      const mete = async (files) => {
        for (const f of files) {
          if (imgs.length >= MAX_IMGS) {
            toast(`Como mucho ${MAX_IMGS} imágenes por petición.`, 'error');
            break;
          }
          if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) {
            toast(`${f.name || 'Eso'} no es una imagen png, jpg, webp o gif.`, 'error');
            continue;
          }
          if (f.size > MAX_IMG_BYTES) {
            toast(`${f.name || 'La imagen'} pesa más de 15 MB.`, 'error');
            continue;
          }
          const hueco = { bytes: null, thumb: '', nombre: f.name || 'captura', size: f.size };
          imgs.push(hueco);
          try {
            hueco.bytes = new Uint8Array(await f.arrayBuffer());
            hueco.thumb = await miniatura(f);
          } catch {
            imgs.splice(imgs.indexOf(hueco), 1);
            toast(`No se pudo leer ${f.name || 'la imagen'}.`, 'error');
          }
          pinta();
        }
      };
      $$('#m-alc button', el).forEach(
        (b) =>
          (b.onclick = () => {
            alcance = b.dataset.alc;
            $$('#m-alc button', el).forEach((x) => x.classList.toggle('on', x === b));
          })
      );
      el.addEventListener('paste', (e) => {
        const files = [...((e.clipboardData && e.clipboardData.files) || [])].filter((f) => f.type.startsWith('image/'));
        if (!files.length) return; // texto normal: se pega en el cuadro como siempre
        e.preventDefault();
        mete(files);
      });
      for (const ev of ['dragenter', 'dragover'])
        zona.addEventListener(ev, (e) => {
          e.preventDefault();
          zona.classList.add('encima');
        });
      zona.addEventListener('dragleave', () => zona.classList.remove('encima'));
      zona.addEventListener('drop', (e) => {
        e.preventDefault();
        zona.classList.remove('encima');
        mete([...(e.dataTransfer ? e.dataTransfer.files : [])]);
      });
      const file = $('[data-file]', el);
      $('[data-elegir]', el).onclick = () => file.click();
      file.onchange = () => {
        mete([...file.files]);
        file.value = '';
      };
      $('[data-adjuntos]', el).addEventListener('click', (e) => {
        const b = e.target.closest('[data-quitar]');
        if (!b) return;
        imgs.splice(+b.dataset.quitar, 1);
        pinta();
      });
      $('[data-cancel]', el).onclick = close;
      $('[data-save]', el).onclick = async () => {
        if (enviando) return;
        const sel = $('[data-web]', el);
        if (sel) p = proj(sel.value);
        const texto = ta.value.trim();
        if (!texto && !imgs.length) {
          ta.focus();
          return toast('Escribe qué quieres cambiar o adjunta una imagen.', 'error');
        }
        if (imgs.some((im) => !im.bytes)) return toast('Espera un momento: se están leyendo las imágenes.', 'info');
        if (alcance === 'web' && !p) return toast('Elige la web.', 'error');
        enviando = true;
        const btn = $('[data-save]', el);
        btn.disabled = true;
        try {
          await V.call('mejora:crear', { id: p ? p.id : null, alcance, texto, imagenes: imgs.map((im) => im.bytes) });
          close();
          toast(`Petición guardada${alcance === 'todas' ? ' para todas las webs' : p ? ` para ${p.name}` : ''}.${V.movil ? '' : ' Para que Claude la aplique, dile «mejoras» en el chat.'}`, 'ok', {
            action: V.movil ? { label: 'Ver', fn: () => go('mejoras') } : { label: 'Copiar «mejoras»', fn: () => copy('mejoras', 'Copiado. Pégalo en el chat de Claude.') },
            ms: 12000,
          });
        } catch (e) {
          enviando = false;
          btn.disabled = false;
          toast(e.message, 'error', { ms: 8000 });
        }
      };
    },
  });
}

function mejoraImagenModal(m, i) {
  const n = m.imagenes[i];
  if (!n) return;
  modal({
    title: `Imagen ${i + 1} de ${m.imagenes.length}`,
    wide: true,
    body: `<div class="mej-grande"><img src="${mejoraImg(m, n)}" alt=""></div>`,
    foot: `${V.movil ? '' : `<button class="btn ghost left" data-carpeta>${icon('folder')}Abrir carpeta</button>`}${m.imagenes.length > 1 ? `<button class="btn" data-sig>Siguiente</button>` : ''}<button class="btn primary" data-ok>Cerrar</button>`,
    onMount(el, close) {
      el.classList.add('xwide');
      if (!V.movil) $('[data-carpeta]', el).onclick = () => V.call('mejora:abrir', m.id);
      const s = $('[data-sig]', el);
      if (s)
        s.onclick = () => {
          close();
          mejoraImagenModal(m, (i + 1) % m.imagenes.length);
        };
      $('[data-ok]', el).onclick = close;
    },
  });
}

const mejoraDe = (b) => {
  const a = b.closest('[data-mid]');
  return a ? (S.mejoras || []).find((m) => m.id === a.dataset.mid) : null;
};

const REVISION_ACTIONS = {
  'vb-ver': (id) => ACTIONS.preview(id),
  'vb-dar': (id, b) => {
    const p = proj(id);
    if (!p) return;
    if (vbDe(p).aprobada) openMenu(b, [{ icon: 'close', label: 'Quitar el visto bueno', fn: () => quitarVistoBueno(id) }]);
    else darVistoBueno(id);
  },
  'ver-todas': (_id, b) => {
    ui.verTodas[b.dataset.que] = !ui.verTodas[b.dataset.que];
    render();
  },
  'cf-publicar': (id) => publicar(id),
  'cf-publicar-todas': () => publicar('todas'),
  republicar: (id) => publicar(id),
  'cf-borrar': async (id) => {
    const p = S.projects.find((x) => x.id === id);
    if (!p) return;
    const ok = await confirmModal({ title: 'Quitar de Cloudflare', text: `«${p.name}» deja de estar publicada: su enlace dejará de funcionar. En VITRINA se queda todo (la web, sus datos y su mensaje) y la puedes volver a publicar cuando quieras.`, ok: 'Quitar de Cloudflare', danger: true });
    if (!ok) return;
    try {
      await V.call('cf:borrar', id);
      toast(`${p.name}: quitada de Cloudflare.`, 'ok');
    } catch (e) {
      toast(e.message, 'error');
    }
  },
  'cf-cancelar': (id) => run(() => V.call('cf:cancelar', id)),
  'cf-recomprobar': async (id) => {
    const ok = await run(() => V.call('cf:recomprobar', id));
    if (ok === false) toast('Todavía no responde. Prueba otra vez en un momento.', 'info');
  },
  'cf-manual': async (id) => {
    ui.manual[id] = !ui.manual[id];
    const t = proj(id) && trabajoDe(proj(id));
    if (ui.manual[id] && t && t.estado === 'error') await V.call('cf:cancelar', id).catch(() => {});
    render();
  },
  'cf-ajustes': () => ajustesModal('cf'),
  'cf-onboarding': (id) => run(() => V.call('cf:onboarding', id)),
  'tel-copy': (id) => {
    const tel = telCopia(sale(proj(id)));
    if (!tel) return toast('Esta web no tiene teléfono apuntado.', 'error');
    copy(tel, `Teléfono copiado: ${telBonito(tel)}`);
  },
  // mejoras
  'mejora-pedir': (id) => mejoraModal(id),
  'mejora-nueva': () => mejoraModal(null),
  'mejoras-carpeta': () => run(() => V.call('mejora:abrir', '')),
  'mejoras-palabra': () => copy('mejoras', 'Copiado. Pégalo en el chat de Claude.'),
  'mejoras-filtro': (_id, b) => {
    ui.mejFiltro = b.dataset.f;
    render();
  },
  'mejora-carpeta': (_id, b) => {
    const m = mejoraDe(b);
    if (m) run(() => V.call('mejora:abrir', m.id));
  },
  'mejora-img': (_id, b) => {
    const m = mejoraDe(b);
    if (m) mejoraImagenModal(m, +b.dataset.n);
  },
  'mejora-retirar': async (_id, b) => {
    const m = mejoraDe(b);
    if (!m) return;
    await run(async () => {
      await V.call('mejora:retirar', m.id, true);
      conDeshacer('Petición retirada: Claude no la aplicará.', () => V.call('mejora:retirar', m.id, false));
    });
  },
  'mejora-recuperar': (_id, b) => {
    const m = mejoraDe(b);
    if (m) run(() => V.call('mejora:retirar', m.id, false));
  },
  'mejora-revisar': (_id, b) => ACTIONS.preview(b.dataset.web),
};
