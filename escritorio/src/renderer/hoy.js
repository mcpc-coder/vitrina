'use strict';
// Hoy: la siguiente cosa que hacer, lista para hacerla, y detrás la cola entera.
// Solo define funciones y tablas; usa las utilidades de app.js, ventas.js y revision.js.

// Los tipos de tarea, en el orden en que se hacen.
const TAREAS = {
  aviso: 'Avisos',
  contesto: 'Han contestado',
  error: 'Con un problema',
  mensaje: 'Por enviar',
  recordatorio: 'Recordatorios',
  revisar: 'Por revisar',
  publicar: 'Publicar',
};
const saltadas = new Map(); // clave → cuándo se saltó (solo hasta cerrar VITRINA)
let nSalto = 0;
const pasos = []; // las tarjetas («tipo:web») que han ido pasando por el frente, para «Volver» (solo hasta cerrar VITRINA)
let sinPaso = false; // el próximo cambio de tarjeta no se apunta: es el usuario volviendo atrás o cambiando de apartado
const webDeKey = (key) => key.split(':')[1];
// La última que pasó por el frente y no es la que hay ahora.
function anterior(actual) {
  for (let n = pasos.length - 1; n >= 0; n--) {
    const id = webDeKey(pasos[n]);
    if (id === actual || !proj(id)) pasos.splice(n, 1);
    else if (!yendose.has(id)) return pasos[n]; // la que se está descartando se salta, pero no se olvida: puede haber sido sin querer
  }
  return null;
}
// Con una mejora pedida y sin hacer no se envía: vuelve sola cuando esté lista y tenga otra vez el visto bueno.
const esperaMejora = (p) => (S.mejoras || []).some((m) => m.pendiente && m.web && mismaCarpeta(m.web.carpeta, p.carpeta));

// Todo lo que espera al usuario, en orden y cada web una sola vez.
function colaHoy(d = hoyData()) {
  const L = [];
  const ya = new Set();
  const mete = (tipo, lista) => {
    for (const p of lista) {
      if (ya.has(p.id) || yendose.has(p.id)) continue;
      ya.add(p.id);
      L.push({ tipo, p, key: `${tipo}:${p.id}` });
    }
  };
  const ahora = (p) => !avisoLuego(p); // con un aviso para otro día, hoy no molesta
  const pedida = (tipo) => (p) => ui.frente === `${tipo}:${p.id}`; // salvo que la haya traído él al frente
  // Sin dirección no hay mensaje que mandar: si se está volviendo a publicar, espera a que termine.
  const lista = (p) => ahora(p) && !esperaMejora(p) && (!!sale(p).url || !trabajoDe(p));
  const conError = d.subir.filter((p) => trabajoDe(p) && trabajoDe(p).estado === 'error');
  mete('aviso', d.avisos);
  mete('contesto', d.marcha.filter((p) => etapaDe(p) !== 'enviada' && ahora(p)));
  mete('error', conError);
  mete('mensaje', d.enviar.filter((p) => lista(p) || pedida('mensaje')(p)));
  mete('recordatorio', d.seguimiento.filter((p) => ahora(p) || pedida('recordatorio')(p)));
  mete('revisar', d.revisar);
  mete('publicar', d.subir.filter((p) => !trabajoDe(p)));
  return L;
}
const ENVIO = new Set(['mensaje', 'recordatorio']);
// La cola tal como se ve: el apartado elegido, lo traído al frente primero y lo saltado al final.
function colaVista(L) {
  let v = L.filter((x) => !ui.cola || x.tipo === ui.cola);
  if (!v.length && ui.cola) {
    ui.cola = '';
    v = L;
  }
  const peso = (x) => (x.key === ui.frente ? -1 : saltadas.get(x.key) || 0);
  const r = v.map((x, i) => [x, i]).sort((a, b) => peso(a[0]) - peso(b[0]) || a[1] - b[1]).map((x) => x[0]);
  // «Volver» a una que ya está resuelta (enviada, descartada…): se enseña tal como ha quedado, sin cambiar nada.
  const h = ui.vuelta && !yendose.has(ui.vuelta) && proj(ui.vuelta);
  if (!h || L.some((x) => x.p.id === h.id && ENVIO.has(x.tipo))) {
    ui.vuelta = null;
    return r;
  }
  return [{ tipo: 'hecha', p: h, key: `hecha:${h.id}` }, ...r.filter((x) => x.p.id !== h.id)];
}

const PLURAL_LETRA = (n) => (n.length > 30 ? 'xs' : n.length > 20 ? 's' : n.length > 12 ? 'm' : 'l');
const tecla1 = (k) => `<kbd>${k}</kbd>`;

function titular(x) {
  const c = canalDe(x.p);
  if (x.tipo === 'mensaje') return c === 'llamada' ? 'Llama a' : c === 'visita' ? 'Pásate por' : c ? 'Escríbele a' : 'Busca el contacto de';
  if (x.tipo === 'recordatorio') return 'Recuérdaselo a';
  if (x.tipo === 'aviso') return avisoDe(x.p).at < startOfDay(Date.now()) ? `Tenías un aviso de ${fmtDia(avisoDe(x.p).at)}` : 'Hoy tocaba';
  if (x.tipo === 'contesto') return etapaDe(x.p) === 'interesado' ? 'Está interesado' : 'Te ha contestado';
  if (x.tipo === 'error') return 'No se ha podido publicar';
  if (x.tipo === 'publicar') return 'Publica';
  if (x.tipo === 'hecha') {
    const e = etapaDe(x.p);
    if (descarteDe(x.p)) return 'Descartada';
    if (e === 'enviada') return 'Ya se lo has enviado a';
    if (e === 'subida' && esperaMejora(x.p)) return 'Esperando mejoras';
    return avisoLuego(x.p) ? `Te aviso ${diaLargo(avisoDe(x.p).at)}` : ETAPAS[e].label;
  }
  return vbDe(x.p).motivo === 'cambios' ? 'Ha cambiado: vuelve a mirar' : 'Mira';
}
function detalleDe(x) {
  const p = x.p;
  const s = sale(p);
  const f = fechasDe(p);
  const b = [s.sector, s.pueblo];
  if (x.tipo === 'recordatorio' || (x.tipo === 'aviso' && f.enviada)) b.push(`enviada ${hace(f.enviada)}${s.recordadoAt ? `, recordada ${hace(s.recordadoAt)}` : ''}`);
  else if (x.tipo === 'hecha') b.push(descarteDe(p) ? DESCARTES[descarteDe(p)].toLowerCase() : etapaDe(p) === 'enviada' ? `enviada ${hace(f.enviada)}` : '');
  else if (x.tipo === 'contesto') b.push(etapaDe(p) === 'interesado' ? `desde ${hace(f.interesado)}` : hace(f.respondio));
  else if (s.prob != null) b.push(`probabilidad ${pct(s.prob)}`);
  return b.filter(Boolean).join(' · ');
}

const VIA_BOTON = {
  whatsapp: ['wa', 'Abrir WhatsApp'],
  instagram: ['ig', 'Abrir Instagram'],
  facebook: ['fb', 'Abrir Facebook'],
  correo: ['correo', 'Abrir el correo'],
  llamada: ['llamar', 'Llamar'],
  visita: ['llamar', 'Guion de visita'],
};
// Mensaje editable y sus botones: el primero que se escribe o el recordatorio.
function envioCaja(p, kind) {
  const s = sale(p);
  const key = `${kind}:${p.id}`;
  const composed = composeMsg(p, kind);
  if (ui.drafts[key] !== undefined && ui.drafts[key] === composed) delete ui.drafts[key];
  const text = ui.drafts[key] ?? composed;
  const c = canalDe(p);
  const rec = kind === 'recordatorio';
  // Su vía, en grande; las otras por las que también se le puede escribir, en pequeño y al lado de «Copiar».
  const vias = viasDe(p).filter((v) => v !== 'llamada' || s.tipoTelefono === 'fijo' || c === 'llamada');
  const suya = c === 'visita' || vias.includes(c) ? c : vias[0] || '';
  const otras = vias.filter((v) => v !== suya && !(suya === 'visita' && v === 'llamada'));
  const copias = [
    `<button class="btn small ghost" data-act="nombre-copy" title="Copia el nombre del negocio para pegarlo en el contacto">Nombre${tecla1('N')}</button>`,
    s.whatsapp || s.telefono ? `<button class="btn small ghost" data-act="tel-copy" title="Copia solo el número, sin el +34">Teléfono${tecla1('T')}</button>` : '',
    `<button class="btn small ghost" data-act="msg-copy" title="Copia el mensaje con la dirección ya puesta">Mensaje${tecla1('C')}</button>`,
  ].join('');
  return `<div class="envio-texto">
      <textarea data-msg data-key="${esc(key)}" rows="5" spellcheck="false" placeholder="${rec ? 'Recordatorio' : 'Mensaje'}">${esc(text)}</textarea>
      <div class="envio-pie"><span>${rec ? 'Recordatorio' : 'Primer mensaje'} · retócalo aquí mismo</span><span class="cuenta" data-cuenta>${[...text].length} caracteres</span></div>
    </div>
    <div class="envio-acc">
      ${suya ? `<button class="btn primary grande" data-act="${VIA_BOTON[suya][0]}">${icon(suya === 'visita' ? 'call' : CANAL_ICON[suya])}${VIA_BOTON[suya][1]}${tecla1('W')}</button>` : ''}
      <button class="btn ${suya ? '' : 'primary grande'}" data-act="sent">${icon('check')}${rec ? 'Recordatorio enviado' : 'Marcar enviada'}${tecla1('E')}</button>
    </div>
    <div class="envio-copias"><span>Copiar</span>${copias}${otras.length ? `<span class="otras">O por</span>${otras.map((v) => `<button class="btn small icon ghost" data-act="${VIA_BOTON[v][0]}" title="${esc([VIA_BOTON[v][1], VIA_DATO[v](p)].filter(Boolean).join(' · '))}" aria-label="${esc(VIA_BOTON[v][1])}">${icon(CANAL_ICON[v])}</button>`).join('')}` : ''}</div>`;
}

// Los dos motivos por los que una web no se envía, a un clic.
// Si a esa web se le puede escribir por otro sitio, no se descarta: se pasa a esa otra vía.
const telMaloTxt = (p) => {
  const c = canalDe(p);
  const otra = otraVia(p);
  return [c === 'whatsapp' || c === 'llamada' || c === 'visita' ? DESCARTES.telefono : `${CANALES[c]} no vale`, otra ? `Pasa a ${otra === 'llamada' ? 'llamar' : CANALES[otra]}` : 'No queda otra forma de contactar: la descarta y pasa a la siguiente'];
};
const telMalo = (p, tecla = true) => {
  if (!canalDe(p) || !viasDe(p).length) return '';
  const [txt, title] = telMaloTxt(p);
  return `<button class="res" data-act="tel-malo" title="${esc(title)}">${icon('telno')}${esc(txt)}${tecla ? tecla1('X') : ''}</button>`;
};
const noSeEnvia = (p) =>
  `<div class="envio-res"><span>¿No la envías?</span>${telMalo(p)}${p.hasFiles ? `<button class="res" data-act="mejora-pedir" title="Apunta qué hay que cambiar: deja de salir aquí hasta que esté hecho">${icon('wand')}Necesita mejoras${tecla1('M')}</button>` : ''}</div>`;
// Una que ya está resuelta, a la que ha vuelto con «Volver».
function hechaCuerpo(p, datos) {
  const e = etapaDe(p);
  const chat = sale(p).whatsapp ? `<button class="btn" data-act="wa-chat">${icon('wa')}Abrir su chat</button>` : '';
  if (e === 'no-interesa') return `${datos}<div class="envio-acc"><button class="btn primary grande" data-act="recuperar">${icon('undo')}Recuperarla</button></div>`;
  if (e === 'enviada') return `${datos}<div class="envio-acc"><button class="btn primary grande" data-act="no-enviada" title="Vuelve a «Por enviar»">${icon('undo')}No se la mandé</button>${chat}</div><div class="envio-res"><span>¿Qué ha pasado?</span>${resultadoBtns(p)}${telMalo(p)}</div>`;
  if (e === 'subida') return `${datos}<div class="envio-acc"><button class="btn primary grande" data-act="frente" data-key="mensaje:${p.id}">${icon('hoy')}Enviarla ahora</button>${esperaMejora(p) ? `<button class="btn" data-act="ir" data-a="mejoras">${icon('wand')}Ver lo que pediste</button>` : ''}</div>`;
  return `${datos}<div class="envio-acc"><button class="btn" data-act="venta">${icon('tag')}Ver su ficha</button>${chat}</div>`;
}

// La tarjeta del frente: todo lo necesario para resolver esa web sin ir a otro sitio.
function frenteHtml(x, n, total) {
  const p = x.p;
  const s = sale(p);
  const kind = x.tipo === 'mensaje' || (x.tipo === 'aviso' && etapaDe(p) === 'subida') ? 'mensaje' : 'recordatorio';
  let cuerpo = '';
  const datos = `<div class="datos">${contactoHtml(p)}${publicadaHtml(p)}</div>`;
  if (x.tipo === 'mensaje') cuerpo = datos + envioCaja(p, 'mensaje') + noSeEnvia(p);
  else if (x.tipo === 'hecha') cuerpo = hechaCuerpo(p, datos);
  else if (x.tipo === 'recordatorio') cuerpo = datos + envioCaja(p, 'recordatorio') + `<div class="envio-res"><span>¿Qué ha pasado?</span>${resultadoBtns(p)}${telMalo(p)}</div>`;
  else if (x.tipo === 'aviso') {
    const a = avisoDe(p);
    const escribir = etapaDe(p) === 'enviada' || (etapaDe(p) === 'subida' && vbDe(p).aprobada);
    cuerpo = `${a.nota ? `<p class="aviso-nota">${icon('campana')}${esc(a.nota)}</p>` : ''}${datos}
      ${escribir ? envioCaja(p, kind) : `<div class="envio-acc"><button class="btn primary grande" data-act="aviso-hecho">${icon('check')}Hecho</button><button class="btn" data-act="venta">${icon('tag')}Ver su ficha</button>${s.whatsapp ? `<button class="btn" data-act="wa-chat">${icon('wa')}Abrir su chat</button>` : ''}</div>`}
      ${escribir ? `<div class="envio-res"><span>O bien</span><button class="res" data-act="aviso-hecho">${icon('check')}Ya está hecho</button><button class="res" data-act="avisar">${icon('reloj')}Otro día</button>${telMalo(p)}</div>` : ''}`;
  } else if (x.tipo === 'contesto') {
    const d = diarioDe(p).slice(-2).reverse();
    cuerpo = `${datos}
      ${d.length ? `<ol class="diario">${d.map((y) => `<li><time>${esc(fmtWhen(y.at))}</time><p>${esc(y.t)}</p></li>`).join('')}</ol>` : ''}
      <div class="nota-in"><input data-nota placeholder="¿Qué te ha dicho?${V.movil ? '' : ' Apúntalo y pulsa Intro'}" maxlength="600">${icon('nota')}</div>
      <div class="envio-acc">
        ${s.whatsapp ? `<button class="btn primary grande" data-act="wa-chat">${icon('wa')}Seguir en WhatsApp${tecla1('W')}</button>` : s.telefono ? `<button class="btn primary grande" data-act="llamar">${icon('call')}Llamar</button>` : ''}
        <button class="btn" data-act="avisar">${icon('campana')}Avísame otro día</button>
      </div>
      <div class="envio-res"><span>¿Cómo ha ido?</span>${resultadoBtns(p)}</div>`;
  } else if (x.tipo === 'revisar') {
    const e = etapaDe(p);
    const ya = e !== 'por-revisar' && e !== 'por-subir';
    cuerpo = `<div class="etqs">${vbEtiqueta(p)}${ya ? `<span class="etq suave">${esc(ETAPAS[e].label)} · sigue publicada la versión anterior</span>` : ''}<span class="etq-cuando">Versión de ${esc(fmtWhen(p.filesUpdatedAt))}</span></div>
      ${p.description ? `<p class="frente-desc">${esc(p.description)}</p>` : ''}
      ${p.faltas ? `<p class="frente-falta"><b>Antes de enseñarla:</b> ${esc(faltasTxt(p))}.</p>` : ''}
      <div class="envio-acc">
        <button class="btn primary grande" data-act="vb-ver" title="Abre la web para mirarla; el visto bueno se da allí">${icon('eye')}Ver y dar el visto bueno${tecla1('↵')}</button>
        <button class="btn" data-act="mejora-pedir" title="Apunta qué hay que cambiar (con capturas si quieres)">${icon('wand')}Pedir mejoras</button>
      </div>`;
  } else {
    cuerpo = `<button class="slug" data-act="slug-copy" title="Copiar este nombre (el de la web en Cloudflare)">${icon('copy')}${esc(p.proyecto || p.slug || 'web')}</button>
      <div class="pub-centro">${publicarCentro(p).html}</div>`;
  }
  return `<article class="frente-t envio primera t-${x.tipo}" data-id="${p.id}" data-kind="${kind}" data-key="${esc(x.key)}">
    <p class="verbo">${esc(titular(x))}</p>
    <h1 class="${PLURAL_LETRA(p.name)}"><button class="nombre" data-act="venta" title="Abrir su ficha de venta">${esc(p.name)}</button></h1>
    <p class="de">${esc(detalleDe(x))}</p>
    ${cuerpo}
    <footer class="frente-pie">
      ${x.tipo === 'hecha' ? '' : `<span>${n} de ${total}</span>`}
      ${volverBtn(p.id)}
      ${x.tipo === 'hecha' ? `<button class="btn small" data-act="saltar" title="Sigue por donde ibas">${icon('salta')}Seguir${tecla1('S')}</button>` : `<button class="btn small ghost" data-act="avisar" title="Que te lo recuerde otro día">${icon('campana')}Otro día</button>`}
      ${total > 1 && x.tipo !== 'hecha' ? `<button class="btn small ghost" data-act="saltar" title="Pasa a la siguiente; esta vuelve al final">${icon('salta')}Saltar${tecla1('S')}</button>` : ''}
      <button class="btn small icon ghost" data-act="hoy-more" title="Más">${icon('more')}</button>
    </footer>
  </article>`;
}
function volverBtn(actual) {
  const k = anterior(actual);
  const a = k && proj(webDeKey(k));
  return `<button class="btn small ghost" data-act="volver" ${a ? '' : 'disabled'} title="${a ? `Vuelve a ${esc(a.name)}` : 'Aún no has pasado ninguna'}">${icon('back')}Volver${tecla1('A')}</button>`;
}
// Nada pendiente: qué web hacer mañana.
function frenteVacio() {
  const z = zonasData();
  const top = z.mejores(z.pros).slice(0, 4);
  return `<article class="frente-t vacio">
    <p class="verbo">Todo al día</p>
    <h1 class="l">Nada pendiente</h1>
    <p class="de">${V.movil ? 'Cuando añadas una web aparecerá aquí, lista para que la mires.' : 'Cuando llegue una web nueva al buzón aparecerá aquí sola, lista para que la mires.'}</p>
    ${
      top.length
        ? `<div class="sect">Las siguientes que más se venderían</div><ul class="vacio-lista">${top
            .map((x) => `<li><b>${x.prob == null ? '–' : Math.round(x.prob * 100) + ' %'}</b><span>${esc(x.negocio)}<small>${esc([x.sector, x.pueblo].filter(Boolean).join(' · '))}</small></span><button class="btn small ghost" data-act="pros-copy" data-txt="${esc(x.negocio + (x.pueblo ? ', ' + x.pueblo : ''))}">${icon('copy')}Copiar</button></li>`)
            .join('')}</ul>`
        : ''
    }
    <div class="envio-acc"><button class="btn" data-act="go-webs">${icon('muro')}Ver todas las webs</button><button class="btn ghost" data-act="ir" data-a="zonas">${icon('map')}Ver Zonas</button>${anterior(null) ? `<button class="btn ghost" data-act="volver">${icon('back')}Volver a la anterior</button>` : ''}</div>
  </article>`;
}

// ---------------------------------------------------------------- las listas de debajo
function envioFila(p, kind) {
  const s = sale(p);
  const f = fechasDe(p);
  const rec = kind === 'recordatorio';
  const c = canalDe(p);
  const cuando = rec ? `Enviada ${hace(f.enviada)}${s.recordadoAt ? ` · recordatorio ${hace(s.recordadoAt)}` : ''}` : s.prob != null ? `Probabilidad ${pct(s.prob)}` : '';
  const directo = s.whatsapp && c === 'whatsapp' ? `<button class="btn small icon" data-act="wa" title="Abrir WhatsApp con su mensaje">${icon('wa')}</button>` : c === 'llamada' || c === 'visita' ? `<button class="btn small icon" data-act="llamar" title="${c === 'visita' ? 'Guion de visita' : 'Llamar'}">${icon(c === 'visita' ? 'pin' : 'call')}</button>` : '';
  return `<article class="fila" data-id="${p.id}" data-kind="${kind}">
    ${miniCover(p)}
    <div class="quien">
      <h3><button class="nombre" data-act="venta" title="Datos de venta">${esc(p.name)}</button></h3>
      <p class="client">${esc([cuando, s.pueblo].filter(Boolean).join(' · '))}</p>
    </div>
    <div class="datos">${!rec && esperaMejora(p) ? `<span class="dato">${icon('wand')}Esperando mejoras</span>` : ''}${avisoLuego(p) ? `<span class="dato">${icon('campana')}Aviso ${esc(diaLargo(avisoDe(p).at))}</span>` : ''}${contactoHtml(p)}</div>
    <div class="fila-acc">
      <button class="btn small" data-act="frente" data-key="${kind}:${p.id}">${icon('hoy')}Traer al frente</button>
      ${directo}
      <button class="btn small icon ghost" data-act="hoy-more" title="Más">${icon('more')}</button>
    </div>
  </article>`;
}
function marchaRow(p) {
  const e = etapaDe(p);
  const f = fechasDe(p);
  const s = sale(p);
  const cuando = e === 'enviada' ? `Enviada ${hace(f.enviada)}${s.recordadoAt ? ` · recordatorio ${hace(s.recordadoAt)}` : ''}` : e === 'respondio' ? `Respondió ${hace(f.respondio)}` : `Interesado desde ${hace(f.interesado)}`;
  return `<article class="fila marcha" data-id="${p.id}">
    ${miniCover(p)}
    <div class="quien">
      <h3><button class="nombre" data-act="venta" title="Datos de venta">${esc(p.name)}</button></h3>
      <p class="client">${esc(cuando)}${avisoLuego(p) ? ` · aviso ${esc(diaLargo(avisoDe(p).at))}` : ''}</p>
    </div>
    ${etapaChip(p)}
    <div class="envio-res compacto">${resultadoBtns(p)}</div>
    <button class="btn small icon ghost" data-act="hoy-more" title="Más">${icon('more')}</button>
  </article>`;
}

const CORTE = 6;
function bloque({ n, cls, titulo, lista, fila, ayuda, vacio, extra = '' }) {
  const corta = !ui.verTodas[cls] && lista.length > CORTE + 1;
  const ver = corta ? lista.slice(0, CORTE) : lista;
  return `<section class="bloque b-${cls}">
    <header class="bloque-head">
      <span class="paso">${n}</span>
      <div class="bloque-tit"><h2>${esc(titulo)}<em>${lista.length}</em></h2><p>${esc(lista.length ? ayuda : vacio)}</p></div>
      ${lista.length ? extra : ''}
    </header>
    ${lista.length ? `<div class="filas">${ver.map(fila).join('')}</div>` : ''}
    ${lista.length > CORTE + 1 ? `<button class="ver-mas ${corta ? '' : 'abierto'}" data-act="ver-todas" data-que="${cls}">${icon('chev')}${corta ? `Ver las ${lista.length - CORTE} que faltan` : 'Ver menos'}</button>` : ''}
  </section>`;
}

function renderHoy() {
  const entra = ui.animate || !$('#h-frente');
  if (entra && !ui.pvVuelve) ui.vuelta = null; // al venir de otro apartado se sigue por la cola, no por donde se volvió
  const d = hoyData();
  const L = colaHoy(d);
  const V_ = colaVista(L);
  const x = V_[0] || null;
  if (entra) {
    pon(
      `<section class="hoy">
        <div class="escenario">
          <div class="mira" id="h-mira"></div>
          <header class="h-cab"><p class="h-fecha" id="h-fecha"></p><div class="chips" id="h-cola"></div></header>
          <div class="frente" id="h-frente"></div>
          <div class="h-plana" id="h-plana"></div>
          <div class="marcador" id="h-marcador"></div>
        </div>
        <div class="listas" id="h-listas"></div>
      </section>`,
      { con3d: true }
    );
    ui.hoySig = ui.hoyPrimera = null;
  }
  const fecha = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  trozo('#h-fecha', esc(fecha.charAt(0).toUpperCase() + fecha.slice(1)));
  const cuenta = {};
  for (const y of L) cuenta[y.tipo] = (cuenta[y.tipo] || 0) + 1;
  const tipos = Object.keys(TAREAS).filter((t) => cuenta[t]);
  trozo(
    '#h-cola',
    tipos.length > 1
      ? `<button class="chip ${ui.cola ? '' : 'on'}" data-act="cola" data-t="">Todo<em>${L.length}</em></button>${tipos.map((t) => `<button class="chip ${ui.cola === t ? 'on' : ''}" data-act="cola" data-t="${t}">${TAREAS[t]}<em>${cuenta[t]}</em></button>`).join('')}`
      : ''
  );
  const fr = $('#h-frente');
  if (ui.hoyPrimera && x && ui.hoyPrimera !== x.key && !sinPaso) apuntaPaso(ui.hoyPrimera, x.p.id);
  else if (ui.hoyPrimera && !x) apuntaPaso(ui.hoyPrimera, null);
  sinPaso = false;
  const cambia = ui.hoyPrimera !== (x ? x.key : '');
  if (trozo(fr, x ? frenteHtml(x, 1, V_.length) : frenteVacio()) && cambia && ui.hoyPrimera !== null) {
    fr.classList.remove('nueva');
    void fr.offsetWidth;
    fr.classList.add('nueva');
  }
  const antes = ui.hoyPrimera;
  ui.hoyPrimera = x ? x.key : '';

  const m = d.m;
  const tile = (v, label, sub = '', cls = '') => `<div class="tile ${cls}"><b>${esc(v)}</b><span>${esc(label)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
  trozo(
    '#h-marcador',
    `${tile(m.hoy, 'Enviadas hoy', '', m.hoy ? 'viva' : '')}${tile(m.semana, 'Esta semana')}${tile(m.respuestas, 'Respuestas')}${tile(m.interesados, 'Interesados')}${tile(m.ventas, 'Ventas', '', m.ventas ? 'venta' : '')}${tile(m.tasa == null ? '—' : m.tasa + ' %', 'Tasa de respuesta', m.enviadas ? `${m.respuestas} de ${plural(m.enviadas, 'enviada', 'enviadas')}` : 'aún sin envíos')}
    <button class="btn small ghost" data-act="ir" data-a="estadisticas">${icon('datos')}Estadísticas</button>`
  );

  const cf = cfS();
  const sueltas = d.subir.filter((p) => !trabajoDe(p) && !ui.manual[p.id]);
  const pubAyuda = cf.conectado
    ? cf.auto
      ? 'Con tu visto bueno se publican solas en Cloudflare, gratis y de una en una. Aquí ves cómo van.'
      : 'Tienen tu visto bueno. Pulsa «Publicar» y VITRINA las sube a Cloudflare, gratis.'
    : V.movil ? 'Tienen tu visto bueno. Saca el ZIP, súbelo a Cloudflare con el nombre gris y pega aquí la dirección que te dé.' : 'Tienen tu visto bueno. Conecta Cloudflare (una sola vez) y se publicarán solas; o súbelas a mano: guarda el ZIP, súbelo con el nombre gris y pega aquí la dirección.';
  const pubExtra = cf.conectado
    ? sueltas.length > 1
      ? `<div class="bloque-acc"><button class="btn small primary" data-act="cf-publicar-todas">${icon('cloud')}Publicar todas (${sueltas.length})</button></div>`
      : ''
    : V.movil ? '' : `<div class="bloque-acc">${cf.herramienta ? `<button class="btn small primary" data-act="cf-ajustes">${icon('cloud')}Conectar Cloudflare</button>` : ''}<button class="btn small" data-act="zip-all" title="Guarda de golpe los ZIP de las webs con visto bueno en una carpeta de Descargas">${icon('download')}Guardar todos los ZIP (${d.subir.length})</button></div>`;
  trozo(
    '#h-listas',
    `<header class="listas-cab"><h2>Todo lo que hay</h2><div class="head-actions">
        <button class="btn small" data-act="mejora-nueva" title="Apunta qué cambiarías en una web o en todas">${icon('wand')}Pedir mejoras</button>
        <button class="btn small" data-act="cf-open" title="Abre Cloudflare en el navegador">${icon('cloud')}Abrir Cloudflare</button>
      </div></header>
      ${bloque({ n: 1, cls: 'revisar', titulo: 'Por revisar', lista: d.revisar, fila: revisarRow, ayuda: 'Míralas una a una. Sin tu visto bueno nada se publica ni se envía; si algo no te convence, pide mejoras.', vacio: `Nada por revisar. Las webs nuevas${V.movil ? '' : ' del buzón'}, y las que cambien, aparecerán aquí.` })}
      ${bloque({ n: 2, cls: 'subir', titulo: 'Publicar', lista: d.subir, fila: publicarRow, ayuda: pubAyuda, vacio: 'Nada esperando. Cuando des el visto bueno a una web aparecerá aquí.', extra: pubExtra })}
      ${bloque({ n: 3, cls: 'enviar', titulo: 'Por enviar', lista: d.enviar, fila: (p) => envioFila(p, 'mensaje'), ayuda: S.settings && S.settings.autoEnviada ? 'El mensaje ya está montado con su dirección. Al abrir WhatsApp queda marcada como enviada.' : 'El mensaje ya está montado con su dirección. Ábrelo, envíalo y marca la web como enviada.', vacio: 'No hay mensajes esperando. Cuando una web esté publicada aparecerá aquí con su mensaje.' })}
      ${bloque({ n: 4, cls: 'seg', titulo: 'Seguimiento', lista: d.seguimiento, fila: (p) => envioFila(p, 'recordatorio'), ayuda: `Enviadas hace ${d.dias} días o más y sin respuesta: toca recordatorio.`, vacio: `Nadie pendiente de recordatorio. Aquí saldrán las enviadas hace ${d.dias} días o más sin respuesta.` })}
      ${d.marcha.length ? bloque({ n: '…', cls: 'marcha', titulo: 'En marcha', lista: d.marcha, fila: marchaRow, ayuda: 'Esperando respuesta o ya en conversación. Apunta aquí lo que vaya pasando.', vacio: '' }) : ''}`
  );
  escenaHoy(V_, antes);
}

// ---------------------------------------------------------------- las placas en fila
const zonaHoy = (w, h) => (V.movil && ui.ancha ? { x: w * 0.59, y: 70, w: w * 0.39, h: Math.min(h * 0.6, 420) } : V.movil ? { x: w * 0.06, y: 104, w: w * 0.9, h: ui.tableta ? 300 : 170 } : w > 1040 ? { x: w * 0.55, y: h * 0.1, w: w * 0.53, h: h * 0.64 } : { x: w * 0.56, y: h * 0.06, w: w * 0.43, h: h * 0.5 });
function escenaHoy(cola, antes) {
  let ids = cola.map((x) => x.p.id);
  if (!ids.length) ids = [...S.projects].sort((a, b) => (b.filesUpdatedAt || 0) - (a.filesUpdatedAt || 0)).map((p) => p.id);
  ids = ids.slice(0, 12);
  const sig = ids.join();
  if (!Escena.hay3d) {
    // Sin 3D de verdad: las mismas placas, en perspectiva con CSS.
    trozo('#h-plana', ids.slice(0, 5).map((id, i) => `<img src="${coverUrl(proj(id)) || ''}" alt="" style="--i:${i}" draggable="false">`).join(''));
    return;
  }
  if (Escena.cual !== 'cola') {
    const vuelve = ui.pvVuelve;
    ui.pvVuelve = null;
    Escena.vista('cola', { ids: vuelve && ids[0] !== vuelve ? ids.filter((x) => x !== vuelve) : ids, zona: zonaHoy, vuelve, sale: vuelve });
    Escena.escuchar($('#h-mira'), {
      vale: (id) => !!id,
      encima: (id, e) => {
        const p = id && proj(id);
        ponGlobo(p ? `<b>${esc(p.name)}</b><span>${id === (proj(id) && ui.hoyPrimera || '').split(':')[1] ? 'Pulsa para verla' : 'Pulsa para traerla al frente'}</span>` : '', e && e.clientX, e && e.clientY);
      },
      clic: (id) => {
        if (!id) return;
        const q = colaVista(colaHoy());
        if (!q.length || q[0].p.id === id) return ACTIONS.preview(id);
        const y = q.find((z) => z.p.id === id);
        if (y) alFrente(y.key);
      },
    });
  } else if (sig !== ui.hoySig) Escena.cambiar({ ids, sale: antes ? antes.split(':')[1] : null });
  ui.hoySig = sig;
}
function apuntaPaso(key, actual) {
  if (webDeKey(key) === actual || pasos[pasos.length - 1] === key) return; // la misma web con otra tarea no es un paso
  pasos.push(key);
  if (pasos.length > 60) pasos.shift();
}
// Vuelve a la web anterior, la saltara o ya la hubiera resuelto. No cambia nada: solo la pone delante.
function volver() {
  const q = colaVista(colaHoy());
  const key = anterior(q[0] && q[0].p.id);
  if (!key) return;
  const [tipo, id] = key.split(':');
  pasos.splice(pasos.lastIndexOf(key), 1);
  if (document.activeElement && main.contains(document.activeElement)) document.activeElement.blur();
  flushMensajes();
  sinPaso = true;
  // Si le queda otra tarea distinta (publicar una versión nueva, por ejemplo) no es a eso a lo que quiere volver.
  const y = colaHoy().find((z) => z.p.id === id && (z.tipo === tipo || !(ENVIO.has(tipo) || tipo === 'hecha')));
  ui.vuelta = y ? null : id;
  if (y) return alFrente(y.key);
  ponGlobo('');
  render();
  main.scrollTo({ top: 0, behavior: 'smooth' });
}
function alFrente(key) {
  ui.vuelta = null;
  ui.frente = key;
  saltadas.delete(key);
  const t = key.split(':')[0];
  if (ui.cola && ui.cola !== t) ui.cola = '';
  ponGlobo('');
  render();
  main.scrollTo({ top: 0, behavior: 'smooth' });
}
function saltar() {
  const q = colaVista(colaHoy());
  if (q[0] && q[0].tipo === 'hecha') {
    ui.vuelta = null;
    return render();
  }
  if (q.length < 2) return;
  saltadas.set(q[0].key, ++nSalto);
  if (ui.frente === q[0].key) ui.frente = null;
  if (document.activeElement && main.contains(document.activeElement)) document.activeElement.blur();
  flushMensajes();
  render();
}

// Atajos de «Hoy» (sin estar escribiendo): actúan sobre la tarjeta del frente.
function hoyAtajo(e) {
  if (ui.view !== 'hoy' || e.ctrlKey || e.altKey || e.metaKey) return false;
  const k = String(e.key).toLowerCase();
  const card = $('.envio.primera', main);
  if (!card) return false;
  const acts = { w: ['wa', 'wa-chat', 'ig', 'fb', 'correo', 'llamar'], n: ['nombre-copy'], t: ['tel-copy'], c: ['msg-copy'], e: ['sent'], s: ['saltar'], a: ['volver'], x: ['tel-malo'], m: ['mejora-pedir'], enter: ['vb-ver', 'cf-publicar'] }[k];
  if (!acts || (k === 'enter' && e.target && e.target.closest && e.target.closest('button, a'))) return false;
  // La W abre su vía, la que esté en grande (en la fila de abajo están las otras).
  const donde = k === 'w' ? '.envio-acc ' : '';
  const b = acts.map((a) => card.querySelector(`${donde}[data-act="${a}"]`)).find(Boolean);
  if (!b || b.disabled) return false;
  e.preventDefault();
  b.click();
  return true;
}

function hoyMenu(id, anchor) {
  const p = proj(id);
  if (!p) return;
  openMenu(anchor, [
    { icon: 'tag', label: 'Datos de venta…', fn: () => ventaModal(id) },
    p.hasFiles && { icon: 'eye', label: 'Vista previa', fn: () => ACTIONS.preview(id) },
    { icon: 'nota', label: 'Apuntar una nota…', fn: () => ventaModal(id, 'nota') },
    etapaDe(p) !== 'vendida' && viasDe(p).length > 0 && !descarteDe(p) && { icon: 'telno', label: `${telMaloTxt(p)[0]}: ${otraVia(p) ? telMaloTxt(p)[1].toLowerCase() : 'descartarla'}`, fn: () => descartarTelefono(id) },
    { icon: 'campana', label: avisoDe(p) ? `Cambiar el aviso (${diaLargo(avisoDe(p).at)})…` : 'Avísame otro día…', fn: () => avisoMenu(id, anchor.isConnected ? anchor : main) },
    p.hasFiles && { icon: 'wand', label: 'Pedir mejoras…', fn: () => mejoraModal(id) },
    p.hasFiles && { icon: 'zip', label: 'Guardar ZIP como…', fn: () => doZip(id, true) },
    vbDe(p).aprobada && { icon: 'close', label: 'Quitar el visto bueno', fn: () => quitarVistoBueno(id) },
    sale(p).publicada && !sale(p).publicada.manual && sale(p).publicada.proyecto && { icon: 'trash', label: 'Quitar de Cloudflare…', danger: true, fn: () => REVISION_ACTIONS['cf-borrar'](id) },
    { sep: true },
    ...Object.entries(ETAPAS)
      .filter(([k]) => k !== etapaDe(p))
      .map(([k, e]) => ({ etapa: k, label: 'Pasar a «' + e.label + '»', fn: () => cambiarEtapa(id, k) })),
  ]);
}

const HOY_ACTIONS = {
  cola: (_id, b) => {
    ui.cola = b.dataset.t;
    ui.frente = null;
    ui.vuelta = null;
    sinPaso = true;
    render();
  },
  frente: (_id, b) => alFrente(b.dataset.key),
  saltar: () => saltar(),
  volver: () => volver(),
  // Se marcó como enviada pero no llegó a salir: vuelve a «Por enviar» y se queda delante.
  'no-enviada': async (id) => {
    const p = proj(id);
    const back = undoPatch(p);
    sinPaso = true;
    ui.vuelta = null;
    ui.frente = `mensaje:${id}`;
    await run(async () => {
      await V.call('sale:update', id, { etapa: 'subida', fechas: { enviada: null } });
      conDeshacer(`${p.name}: vuelve a estar por enviar.`, () => V.call('sale:update', id, back));
    });
  },
  'hoy-more': (id, b) => hoyMenu(id, b),
};
