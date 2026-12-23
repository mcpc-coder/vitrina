'use strict';
// Venta: etapas, contactos, mensajes, «qué hay pendiente», notas, avisos, la celebración, el panel de cada web y los ajustes.
// (El visto bueno, la publicación en Cloudflare y las mejoras están en revision.js.)
// Este archivo solo define funciones y tablas; usa las utilidades de app.js ($, esc, icon, modal,
// toast, run, V, S, ui…), que ya existen cuando estas funciones se llaman.

// paso: cuánto lleva recorrido, de 0 a 1 (es lo que se llena su aro).
const ETAPAS = {
  'por-revisar': { label: 'Por revisar', paso: 0.07 },
  'por-subir': { label: 'Por subir', paso: 0.2 },
  subida: { label: 'Subida', paso: 0.36 },
  enviada: { label: 'Enviada', paso: 0.52 },
  respondio: { label: 'Respondió', paso: 0.68 },
  interesado: { label: 'Interesado', paso: 0.84 },
  vendida: { label: 'Vendida', paso: 1 },
  'no-interesa': { label: 'No interesa', paso: 0 },
};
const CANALES = { whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook', correo: 'Correo', llamada: 'Llamada', visita: 'Visita' };
const CANAL_ICON = { whatsapp: 'wa', instagram: 'ig', facebook: 'fb', correo: 'mail', llamada: 'call', visita: 'pin' };
// El dato de cada vía, como se lee en pantalla (y vacío si esa web no lo tiene).
const VIA_DATO = {
  whatsapp: (p) => telBonito(sale(p).whatsapp || sale(p).telefono),
  instagram: (p) => (sale(p).instagram ? '@' + sale(p).instagram : ''),
  facebook: (p) => (!sale(p).facebook ? '' : /^\d+$/.test(sale(p).facebook) ? 'su página' : sale(p).facebook),
  correo: (p) => sale(p).email || '',
  llamada: (p) => telBonito(sale(p).telefono || sale(p).whatsapp),
  visita: (p) => telBonito(sale(p).telefono),
};
// Orden de la vista «Zonas»: Madrid, sus municipios ricos del oeste y norte, y el corredor de la A-4 de siempre.
const PUEBLOS = ['Madrid', 'Pozuelo de Alarcón', 'Majadahonda', 'Las Rozas', 'Boadilla del Monte', 'Alcobendas', 'Móstoles', 'Leganés', 'Fuenlabrada', 'Getafe', 'Pinto', 'Valdemoro', 'Ciempozuelos', 'Aranjuez', 'Torrejón de Ardoz', 'Alcalá de Henares', 'Sevilla', 'Málaga', 'Barcelona', 'A Coruña', 'Bilbao', 'Caribe'];
// Mismas variantes que puebloDe (src/ventas.js), en el mismo orden: corredor, municipios concretos y «Madrid» al final.
const PUEBLO_VARIANTES = [
  ['Pinto', ['pinto']],
  ['Valdemoro', ['valdemoro']],
  ['Ciempozuelos', ['ciempozuelos']],
  ['Aranjuez', ['aranjuez']],
  ['Pozuelo de Alarcón', ['pozuelo de alarcon', '=pozuelo']],
  ['Majadahonda', ['majadahonda']],
  ['Las Rozas', ['las rozas']],
  ['Boadilla del Monte', ['boadilla']],
  ['Alcobendas', ['alcobendas', 'la moraleja']],
  ['Fuenlabrada', ['fuenlabrada']],
  ['Móstoles', ['mostoles']],
  ['Leganés', ['leganes']],
  ['Getafe', ['getafe']],
  ['Torrejón de Ardoz', ['torrejon de ardoz', '=torrejon']],
  ['Alcalá de Henares', ['alcala de henares', '=alcala']],
  ['Sevilla', ['=sevilla', '=sevilla este', 'sevilla capital', 'sevilla sevilla']], // «Dos Hermanas, Sevilla» es otro pueblo
  ['Málaga', ['=malaga', 'malaga capital', 'malaga malaga']], // «Marbella, Málaga» es otro pueblo
  ['Barcelona', ['=barcelona', 'barcelona capital', 'barcelona barcelona']], // «Badalona, Barcelona» es otro pueblo
  ['Bilbao', ['=bilbao', '=bilbo', 'bilbao bizkaia', 'bilbao vizcaya', 'bilbao bilbao']],
  ['A Coruña', ['=a coruna', '=la coruna', '=coruna', 'coruna capital', 'a coruna a coruna']], // «Arteixo, A Coruña» es otro pueblo
  // Solo para agrupar en pantalla (en src/ventas.js no está, para no cambiar el pueblo guardado).
  ['Caribe', ['caribe', 'philipsburg', 'st maarten', 'sint maarten']],
];
// Los 21 distritos de Madrid y algunos barrios conocidos (las fichas traen a veces el barrio en vez del distrito).
const DISTRITOS = ['Centro', 'Arganzuela', 'Retiro', 'Salamanca', 'Chamartín', 'Tetuán', 'Chamberí', 'Fuencarral-El Pardo', 'Moncloa-Aravaca', 'Latina', 'Carabanchel', 'Usera', 'Puente de Vallecas', 'Moratalaz', 'Ciudad Lineal', 'Hortaleza', 'Villaverde', 'Villa de Vallecas', 'Vicálvaro', 'San Blas-Canillejas', 'Barajas'];
const BARRIOS_MADRID = {
  Centro: ['malasana', 'chueca', 'lavapies', 'la latina', 'huertas', 'sol', 'justicia', 'universidad', 'embajadores', 'cortes', 'palacio'],
  Arganzuela: ['delicias', 'legazpi', 'acacias', 'chopera', 'palos de moguer', 'imperial'],
  Retiro: ['ibiza', 'nino jesus', 'pacifico', 'estrella', 'jeronimos', 'adelfas'],
  Salamanca: ['goya', 'lista', 'recoletos', 'castellana', 'guindalera', 'fuente del berro'],
  Chamartín: ['el viso', 'prosperidad', 'hispanoamerica', 'nueva espana', 'ciudad jardin'],
  Tetuán: ['cuatro caminos', 'bellas vistas', 'valdeacederas', 'berruguete', 'ventilla'],
  Chamberí: ['trafalgar', 'almagro', 'rios rosas', 'vallehermoso', 'gaztambide', 'arapiles'],
  'Fuencarral-El Pardo': ['fuencarral', 'las tablas', 'montecarmelo', 'mirasierra', 'penagrande'],
  'Moncloa-Aravaca': ['moncloa', 'aravaca', 'arguelles'],
  Latina: ['aluche', 'lucero', 'campamento', 'puerta del angel'],
  Carabanchel: ['opanel', 'vista alegre', 'pan bendito'],
  Hortaleza: ['sanchinarro', 'valdebebas', 'canillas'],
  'San Blas-Canillejas': ['san blas', 'canillejas', 'simancas'],
  'Puente de Vallecas': ['entrevias', 'numancia', 'portazgo'],
  'Villa de Vallecas': ['ensanche de vallecas'],
  'Ciudad Lineal': ['pueblo nuevo', 'quintana', 'ventas'],
};
const DAY = 86400000;

// ---------------------------------------------------------------- utilidades de venta
const sale = (p) => (p && p.sale) || {};
const fechasDe = (p) => sale(p).fechas || {};
const etapaDe = (p) => (ETAPAS[sale(p).etapa] ? sale(p).etapa : 'por-revisar');
const normTxt = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const startOfDay = (ms) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
const daysAgo = (ms) => Math.round((startOfDay(Date.now()) - startOfDay(ms)) / DAY);
const hace = (ms) => {
  if (!ms) return '';
  const n = daysAgo(ms);
  return n <= 0 ? 'hoy' : n === 1 ? 'ayer' : `hace ${n} días`;
};
// El cliente sin repetir el nombre de la web, que casi siempre va delante.
function clienteDe(p) {
  const c = String(p.client || '').trim();
  const n = String(p.name || '').trim();
  if (!n || !c.toLowerCase().startsWith(n.toLowerCase())) return c;
  const r = c.slice(n.length).replace(/^[\s,·.\-–—(]+/, '');
  return r ? r.charAt(0).toUpperCase() + r.slice(1) : '';
}
const fmtDia = (ms) => {
  if (!ms) return '';
  const d = new Date(ms);
  return `${d.getDate()} ${MESES[d.getMonth()]}${d.getFullYear() === new Date().getFullYear() ? '' : ' ' + d.getFullYear()}`;
};
const isoDia = (ms) => {
  if (!ms) return '';
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
function telBonito(t) {
  let d = String(t || '').replace(/\D+/g, '');
  if (d.length === 11 && d.startsWith('34')) d = d.slice(2);
  if (d.length === 9) return `${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 7)} ${d.slice(7)}`;
  return String(t || '');
}
// Lo que se copia para guardar el contacto: solo las cifras, sin el 34 ni espacios. Un número de otro país sí conserva su prefijo.
function telCopia(s) {
  let d = String(s.whatsapp || s.telefono || '').replace(/\D+/g, '').replace(/^00/, '');
  if (d.length === 11 && d.startsWith('34')) d = d.slice(2);
  return d.length > 9 ? '+' + d : d;
}
const pct = (v) => (v == null || v === '' ? '' : Math.round(v * 100) + ' %');
function canalDe(p) {
  const s = sale(p);
  if (CANALES[s.canal] && !(s.viasNo || []).includes(s.canal)) return s.canal;
  return viasDe(p)[0] || '';
}
// Por dónde se le puede escribir, de mejor a peor, sin las que ya se han probado y no valen. Llamar, lo último.
function viasDe(p) {
  const s = sale(p);
  const tiene = { whatsapp: s.whatsapp, instagram: s.instagram, facebook: s.facebook, correo: s.email, llamada: s.telefono };
  return Object.keys(tiene).filter((v) => tiene[v] && !(s.viasNo || []).includes(v));
}
// La que tocaría si la de ahora no vale. Un negocio de móvil sin WhatsApp no tiene siguiente: se descarta, como pidió el usuario.
const otraVia = (p) => {
  const c = canalDe(p);
  return c === 'whatsapp' && sale(p).tipoTelefono !== 'fijo' ? '' : viasDe(p).find((v) => v !== c && !(c === 'visita' && v === 'llamada')) || '';
};
// Pueblo de la vista «Zonas» a partir del campo «pueblo» (nunca de la dirección). «Madrid» solo si el campo
// empieza por Madrid: «Parla, Madrid» va a «Otros».
function puebloKey(v) {
  const n = normTxt(v);
  const w = ' ' + n + ' ';
  for (const [p, vs] of PUEBLO_VARIANTES) for (const x of vs) if (x[0] === '=' ? n === x.slice(1) : w.includes(' ' + x + ' ')) return p;
  if (n === 'madrid' || n.startsWith('madrid ')) return 'Madrid';
  return 'Otros';
}
// Distrito de Madrid a partir de la zona apuntada («Cdad. Lineal», «Moncloa - Aravaca», «Malasaña»…).
function distritoDe(z) {
  const n = normTxt(z).replace(/\bcdad\b/g, 'ciudad');
  if (!n) return '';
  const w = ' ' + n + ' ';
  for (const d of DISTRITOS) if (w.includes(' ' + normTxt(d) + ' ')) return d;
  for (const [d, bs] of Object.entries(BARRIOS_MADRID)) for (const b of bs) if (w.includes(' ' + b + ' ')) return d;
  return String(z).trim();
}

const sugerenciaUrl = (p) => direccionCf(p).url;
const hostDe = (u) => String(u || '').replace(/^https?:\/\//i, '').replace(/\/$/, '');
const esUrl = (v) => /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(String(v || '').trim());

// Texto del mensaje (primer mensaje o recordatorio) con {NEGOCIO} y {URL} sustituidos.
function composeMsg(p, kind) {
  const s = sale(p);
  const st = S.settings || {};
  const tpl = kind === 'recordatorio' ? s.recordatorio || st.plantillaRecordatorio : s.mensaje || st.plantillaMensaje;
  return String(tpl || '')
    .split('{NEGOCIO}')
    .join(p.name || '')
    .split('{URL}')
    .join(s.url || '');
}

// Descartada por algo que no es un «no» del dueño: se guarda como «No interesa» con su motivo aparte.
const DESCARTES = { telefono: 'Teléfono no válido', contacto: 'Sin forma de contactar' };
const descarteDe = (p) => (etapaDe(p) === 'no-interesa' && sale(p).descarte && DESCARTES[sale(p).descarte.motivo] ? sale(p).descarte.motivo : '');
const etapaTxt = (p) => DESCARTES[descarteDe(p)] || ETAPAS[etapaDe(p)].label;

// El aro de la etapa: se va llenando y, al vender, es el punto rojo.
function aro(e) {
  if (e === 'vendida') return '<svg class="aro vendida" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6"/></svg>';
  if (e === 'no-interesa') return '<svg class="aro no" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.6"/><path d="M4.1 11.9l7.8-7.8"/></svg>';
  const n = Math.round((ETAPAS[e] || ETAPAS['por-revisar']).paso * 100);
  return `<svg class="aro" viewBox="0 0 16 16" aria-hidden="true"><circle class="pista" cx="8" cy="8" r="5.6"/><circle class="arco" cx="8" cy="8" r="5.6" pathLength="100" stroke-dasharray="${n} 100" transform="rotate(-90 8 8)"/></svg>`;
}
function etapaChip(p) {
  const e = etapaDe(p);
  return `<button class="status et e-${e}" data-act="etapa" title="Cambiar etapa de venta">${aro(e)}<span>${etapaTxt(p)}</span>${icon('chev')}</button>`;
}

// ---------------------------------------------------------------- cambios de etapa (con «Deshacer»)
function undoPatch(p) {
  const s = sale(p);
  const fechas = {};
  for (const k of Object.keys(ETAPAS)) fechas[k] = fechasDe(p)[k] ?? null;
  return { etapa: etapaDe(p), fechas, recordadoAt: s.recordadoAt || null, avisar: s.avisar || null, descarte: s.descarte || null };
}
const vuelveA = (id, back) => () => V.call('sale:update', id, back);
async function cambiarEtapa(id, etapa, { respondio = false, msg = '' } = {}) {
  const p = proj(id);
  if (!p || etapaDe(p) === etapa) return;
  const back = undoPatch(p);
  const ok = await run(async () => {
    const r = await V.call('sale:update', id, { etapa, respondio });
    conDeshacer(msg || `${p.name}: ${ETAPAS[etapa].label.toLowerCase()}${r && r.publicando ? ' (se vuelve a publicar)' : ''}.`, vuelveA(id, back));
    return true;
  });
  if (ok && etapa === 'vendida') celebrar(id);
}
function etapaMenu(id, anchor) {
  const p = proj(id);
  if (!p) return;
  openMenu(anchor, [
    ...Object.entries(ETAPAS).map(([k, e]) => ({ etapa: k, label: e.label, check: etapaDe(p) === k && !descarteDe(p), fn: () => cambiarEtapa(id, k) })),
    { sep: true },
    { icon: 'telno', label: DESCARTES.telefono, check: descarteDe(p) === 'telefono', fn: () => descartarTelefono(id) },
  ]);
}

// La vía de ahora no vale (cuenta cerrada, correo devuelto, no cogen el teléfono) y queda otra: se pasa a ella.
// Si ya constaba como enviada, vuelve a «Por enviar», porque no le llegó.
async function pasarDeVia(id, via) {
  const p = proj(id);
  const s = sale(p);
  const mala = canalDe(p);
  const back = { ...undoPatch(p), canal: s.canal || '', viasNo: s.viasNo || [] };
  const reabre = etapaDe(p) === 'enviada' ? { etapa: s.url ? 'subida' : 'por-subir', fechas: { enviada: null }, recordadoAt: null } : {};
  await run(async () => {
    if (reabre.etapa === 'subida') {
      ui.vuelta = null;
      ui.frente = `mensaje:${id}`;
    }
    await V.call('sale:update', id, { ...reabre, canal: via, viasNo: [...(s.viasNo || []), mala] });
    conDeshacer(`${p.name}: ${mala === 'llamada' || mala === 'visita' ? 'el teléfono' : CANALES[mala]} no vale. Ahora, por ${via === 'llamada' ? 'teléfono' : CANALES[via]}.`, vuelveA(id, back));
  });
}

// El número no existe o no tiene WhatsApp: la web se descarta sin preguntar nada (con «Deshacer»).
// Desaparece de «Hoy» al momento; borrarla de Cloudflare tarda unos segundos y va detrás, de una en una.
const yendose = new Set();
const descartadas = new Map(); // id → cómo estaba, para poder recuperarla con «Volver»
let colaDescartes = Promise.resolve();
function descartarTelefono(id) {
  const p = proj(id);
  if (!p || yendose.has(id) || descarteDe(p)) return colaDescartes;
  if (otraVia(p)) return pasarDeVia(id, otraVia(p));
  const back = undoPatch(p);
  const motivo = ['instagram', 'facebook', 'correo'].includes(canalDe(p)) || (sale(p).viasNo || []).length ? 'contacto' : 'telefono';
  if (document.activeElement && main.contains(document.activeElement)) document.activeElement.blur();
  for (const k of ['mensaje', 'recordatorio']) delete ui.drafts[`${k}:${id}`];
  yendose.add(id);
  const t = toast(`${p.name}: quitándola…`, 'work', { ms: 0 });
  render();
  colaDescartes = colaDescartes.then(async () => {
    try {
      await V.call('sale:update', id, { etapa: 'no-interesa', descarte: { motivo } });
      descartadas.set(id, back);
      conDeshacer(`${p.name}: descartada, ${motivo === 'telefono' ? 'el teléfono no es válido' : 'no queda otra forma de contactar'}.`, vuelveA(id, back));
    } catch (e) {
      toast(`${p.name} no se ha podido descartar: ${e.message}`, 'error', { ms: 8000 });
    }
    t.close();
    yendose.delete(id);
    render();
  });
  return colaDescartes;
}
// Volver a tenerla como estaba antes de descartarla (o, si fue otro día, en la etapa que le toca).
async function recuperarWeb(id) {
  const p = proj(id);
  if (!p) return;
  const s = sale(p);
  const back = descartadas.get(id) || { etapa: !s.aprobada ? 'por-revisar' : s.url ? 'subida' : 'por-subir', descarte: null };
  await run(async () => {
    const r = await V.call('sale:update', id, { ...back, viasNo: [] });
    descartadas.delete(id);
    toast(`${p.name}: recuperada${r && r.publicando ? '. Se está volviendo a publicar' : ''}.`, 'ok');
  });
}

// ---------------------------------------------------------------- lo que hay pendiente
const avisoDe = (p) => sale(p).avisar || null;
const finDeHoy = () => startOfDay(Date.now()) + DAY - 1;
const avisoToca = (p) => !!avisoDe(p) && avisoDe(p).at <= finDeHoy();
const avisoLuego = (p) => !!avisoDe(p) && avisoDe(p).at > finDeHoy();
// Las mejores primero. «orden» ya viene calculado cuando hay con qué afinarlo; si no, la probabilidad apuntada.
const ordenDe = (p) => p.orden ?? sale(p).prob ?? -1;
function hoyData() {
  const dias = (S.settings && S.settings.diasSeguimiento) || 3;
  const webs = yendose.size ? S.projects.filter((p) => !yendose.has(p.id)) : S.projects; // las que se están descartando ya no cuentan
  const byProb = (a, b) => ordenDe(b) - ordenDe(a) || (a.createdAt || 0) - (b.createdAt || 0);
  const revisar = porRevisar();
  const subir = porPublicar();
  // «Por enviar»: lo publicado que tiene visto bueno (lo que lo ha perdido sale arriba, en «Por revisar»).
  const enviar = webs.filter((p) => etapaDe(p) === 'subida' && vbDe(p).aprobada).sort(byProb);
  const enviadas = webs.filter((p) => etapaDe(p) === 'enviada');
  const toca = (p) => {
    const t = fechasDe(p).enviada;
    if (!t || daysAgo(t) < dias) return false;
    const r = sale(p).recordadoAt;
    return !r || daysAgo(r) >= dias + 1;
  };
  const seguimiento = enviadas.filter(toca).sort((a, b) => (fechasDe(a).enviada || 0) - (fechasDe(b).enviada || 0));
  const marcha = [
    ...S.projects.filter((p) => etapaDe(p) === 'interesado'),
    ...S.projects.filter((p) => etapaDe(p) === 'respondio'),
    ...enviadas.filter((p) => !toca(p)).sort((a, b) => (fechasDe(a).enviada || 0) - (fechasDe(b).enviada || 0)),
  ];
  const avisos = webs.filter(avisoToca).sort((a, b) => avisoDe(a).at - avisoDe(b).at);
  // marcadores
  const now = new Date();
  const hoy0 = startOfDay(now.getTime());
  const lunes = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)).getTime());
  const sent = webs.filter((p) => fechasDe(p).enviada);
  const resp = sent.filter((p) => fechasDe(p).respondio).length;
  const m = {
    hoy: sent.filter((p) => fechasDe(p).enviada >= hoy0).length,
    semana: sent.filter((p) => fechasDe(p).enviada >= lunes).length,
    respuestas: resp,
    interesados: S.projects.filter((p) => fechasDe(p).interesado || etapaDe(p) === 'interesado').length,
    ventas: S.projects.filter((p) => etapaDe(p) === 'vendida').length,
    enviadas: sent.length,
    tasa: sent.length ? Math.round((resp / sent.length) * 100) : null,
  };
  return { revisar, subir, enviar, seguimiento, marcha, avisos, m, dias };
}
const hoyPendientes = () => {
  const d = hoyData();
  const antes = new Set([...d.revisar, ...d.subir, ...d.enviar, ...d.seguimiento].map((p) => p.id));
  return d.revisar.length + d.subir.length + d.enviar.length + d.seguimiento.length + d.avisos.filter((p) => !antes.has(p.id)).length;
};

function miniCover(p) {
  const cv = miniUrl(p);
  return `<button class="mini-cover" data-act="preview" title="Vista previa" ${p.hasFiles ? '' : 'disabled'}>${
    cv ? `<img src="${cv}" alt="" draggable="false" decoding="async" loading="lazy">` : `<span>${esc((p.name || '?').slice(0, 1))}</span>`
  }</button>`;
}

function contactoHtml(p) {
  const s = sale(p);
  const c = canalDe(p);
  const tel = s.telefono || s.whatsapp;
  const bits = [];
  const fijo = s.tipoTelefono === 'fijo' ? ' (fijo)' : '';
  const porTel = ['whatsapp', 'llamada', 'visita'].includes(c);
  if (c) bits.push(`<span class="dato">${icon(CANAL_ICON[c])}${esc([CANALES[c], VIA_DATO[c](p)].filter(Boolean).join(' · '))}${porTel && tel && c !== 'whatsapp' ? fijo : ''}</span>`);
  if (c && s.telefono && (!porTel || (c === 'whatsapp' && fijo))) bits.push(`<span class="dato">${icon('call')}${esc(telBonito(s.telefono))}${fijo}</span>`);
  if (s.instagram && c !== 'instagram') bits.push(`<span class="dato">${icon('ig')}@${esc(s.instagram)}</span>`);
  if (!c) bits.push(`<button class="dato falta" data-act="venta">${icon('edit')}Faltan los datos de contacto</button>`);
  if (s.url) bits.push(`<button class="dato enlace" data-act="url-open" title="Abrir la web publicada en el navegador">${icon('globe')}${esc(hostDe(s.url))}</button>`);
  return bits.join('');
}

function resultadoBtns(p) {
  const e = etapaDe(p);
  const b = (k, label, title) => `<button class="res" data-act="res" data-res="${k}" title="${esc(title)}">${aro(k)}${esc(label)}</button>`;
  return [
    e === 'enviada' ? b('respondio', 'Respondió', 'Ha contestado al mensaje') : '',
    e !== 'interesado' ? b('interesado', 'Interesado', 'Le interesa: hay que hablar') : '',
    b('vendida', 'Vendida', 'Web vendida'),
    b('no-interesa', 'No interesa', 'Ha dicho que no'),
  ].join('');
}

// ---- edición del mensaje en la propia tarjeta
let msgTimer = null;
function tarjetaDe(el) {
  const card = el.closest('[data-id]');
  return card ? { card, id: card.dataset.id, kind: card.dataset.kind || 'mensaje' } : null;
}
// Guarda el mensaje retocado como mensaje propio de esa web (con el marcador {URL} en su sitio).
function guardarMensaje(id, kind, text) {
  const p = proj(id);
  if (!p) return Promise.resolve();
  if (text === composeMsg(p, kind)) return Promise.resolve();
  const url = sale(p).url;
  const tpl = url ? text.split(url).join('{URL}') : text;
  return V.call('sale:update', id, kind === 'recordatorio' ? { recordatorio: tpl } : { mensaje: tpl }).catch((e) => toast('No se pudo guardar el mensaje: ' + e.message, 'error'));
}
function flushMensajes() {
  clearTimeout(msgTimer);
  msgTimer = null;
  const jobs = [];
  for (const [key, text] of Object.entries(ui.drafts)) {
    const [kind, id] = key.split(':');
    if (kind === 'mensaje' || kind === 'recordatorio') jobs.push(guardarMensaje(id, kind, text));
  }
  return Promise.all(jobs);
}
function ventaOnInput(e) {
  const t = e.target;
  if (t.matches && t.matches('textarea[data-msg]')) {
    ui.drafts[t.dataset.key] = t.value;
    const c = t.closest('.envio-texto');
    const n = c && c.querySelector('[data-cuenta]');
    if (n) n.textContent = `${[...t.value].length} caracteres`;
    clearTimeout(msgTimer);
    msgTimer = setTimeout(flushMensajes, 900);
  } else if (t.matches && t.matches('input[data-url]')) {
    ui.drafts[t.dataset.key] = t.value;
  }
}
async function guardarUrl(id, value) {
  const p = proj(id);
  const v = String(value || '').trim();
  if (!p) return;
  if (!v) return toast('Pega la dirección que te da Cloudflare al publicar la web.', 'info');
  if (!esUrl(v)) return toast('Eso no parece una dirección web. Tiene que ser algo como https://nombre.tu-subdominio.workers.dev', 'error', { ms: 6000 });
  const back = undoPatch(p);
  await run(async () => {
    if (document.activeElement && document.activeElement.matches('input[data-url]')) document.activeElement.blur();
    delete ui.drafts[`url:${id}`];
    await V.call('sale:update', id, { url: v });
    delete ui.manual[id];
    conDeshacer(`${p.name}: subida. Ya está en «Por enviar».`, () => V.call('sale:update', id, { url: '', ...back }));
  });
}
function ventaOnPaste(e) {
  const t = e.target;
  if (!(t.matches && t.matches('input[data-url]'))) return;
  const txt = (e.clipboardData ? e.clipboardData.getData('text') : '').trim();
  // Pegar una dirección válida la guarda al momento: no hace falta pulsar nada más.
  if (txt && esUrl(txt) && (!t.value || t.selectionEnd - t.selectionStart === t.value.length)) {
    e.preventDefault();
    t.value = txt;
    const x = tarjetaDe(t);
    if (x) guardarUrl(x.id, txt);
  }
}
function ventaOnKeydown(e) {
  const t = e.target;
  if (e.key !== 'Enter' || !t.matches) return;
  if (t.matches('input[data-url]')) {
    e.preventDefault();
    const x = tarjetaDe(t);
    if (x) guardarUrl(x.id, t.value);
  } else if (t.matches('input[data-nota]') && t.value.trim()) {
    e.preventDefault();
    const x = tarjetaDe(t);
    const v = t.value;
    t.value = '';
    t.blur();
    if (x) apuntarNota(x.id, v);
  }
}

async function marcarEnviada(id, kind, { via = '' } = {}) {
  const p = proj(id);
  if (!p) return;
  const back = undoPatch(p);
  const rec = kind === 'recordatorio';
  const patch = rec ? { recordadoAt: Date.now() } : { etapa: 'enviada' };
  if (avisoToca(p)) patch.avisar = null; // el aviso de hoy queda hecho
  await run(async () => {
    await V.call('sale:update', id, patch);
    delete ui.drafts[`${kind}:${id}`];
    conDeshacer(rec ? `${p.name}: recordatorio apuntado.` : `${p.name}: enviada${via ? ` (${CANALES[via]} abierto)` : ''}.`, vuelveA(id, back), { ms: 9000 });
  });
}

// ---------------------------------------------------------------- notas rápidas y avisos
const diarioDe = (p) => sale(p).diario || [];
async function apuntarNota(id, texto) {
  const p = proj(id);
  const t = String(texto || '').trim();
  if (!p || !t) return;
  const antes = diarioDe(p);
  await run(async () => {
    await V.call('sale:update', id, { diario: [...antes, { at: Date.now(), t }] });
    conDeshacer(`Nota apuntada en ${p.name}.`, () => V.call('sale:update', id, { diario: antes }), { ms: 5000 });
  });
}
async function borrarNota(id, i) {
  const p = proj(id);
  if (!p) return;
  const antes = diarioDe(p);
  await run(async () => {
    await V.call('sale:update', id, { diario: antes.filter((_, n) => n !== i) });
    conDeshacer('Nota borrada.', () => V.call('sale:update', id, { diario: antes }));
  });
}
const diaLargo = (ms) => {
  const n = -daysAgo(ms);
  if (n === 0) return 'hoy';
  if (n === 1) return 'mañana';
  const d = new Date(ms);
  return `el ${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]}`;
};
// Avisar dentro de n días, por la mañana. n = null: quitar el aviso.
async function ponerAviso(id, at, nota = null) {
  const p = proj(id);
  if (!p) return;
  const antes = avisoDe(p);
  await run(async () => {
    await V.call('sale:update', id, { avisar: at ? { at, nota: nota ?? (antes ? antes.nota : '') } : null });
    conDeshacer(at ? `Te aviso ${diaLargo(at)} de ${p.name}.` : `${p.name}: aviso quitado.`, () => V.call('sale:update', id, { avisar: antes }));
  });
}
const enDias = (n) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 9).getTime();
};
function avisoMenu(id, anchor) {
  const p = proj(id);
  if (!p) return;
  const op = (n, label) => ({ icon: 'campana', label, fn: () => ponerAviso(id, enDias(n)) });
  const hoy = new Date().getDay();
  openMenu(anchor, [
    { titulo: 'Avísame' },
    op(1, 'Mañana'),
    op(3, `En 3 días (${DIAS[(hoy + 3) % 7]})`),
    op((8 - hoy) % 7 || 7, 'El lunes'),
    op(7, 'En una semana'),
    op(14, 'En dos semanas'),
    { sep: true },
    { icon: 'edit', label: 'Otro día, con una nota…', fn: () => ventaModal(id, 'aviso') },
    avisoDe(p) && { icon: 'close', label: `Quitar el aviso (${diaLargo(avisoDe(p).at)})`, fn: () => ponerAviso(id, null) },
  ]);
}

// ---------------------------------------------------------------- la venta
const PLANES = [
  [80, 'Prototipo'],
  [150, 'Pro'],
  [250, 'Máx'],
];
// La web sale al centro, gira bajo el foco y recibe el punto rojo. Ahí mismo se apunta lo que ha pagado.
function celebrar(id) {
  const p = proj(id);
  if (!p || ui.fiesta) return;
  const y = main.scrollTop;
  ui.fiesta = true;
  const en3d = Escena.hay3d && ui.view !== 'preview';
  $('#app').classList.add('celebra');
  if (en3d) {
    main.scrollTop = 0;
    ponGlobo('');
    const zona = (w, h) => ({ x: w * 0.1, y: h * 0.03, w: w * 0.8, h: h * 0.6 });
    Escena.vista('pieza', { id, zona, punto: false });
    setTimeout(() => ui.fiesta && Escena.cual === 'pieza' && Escena.cambiar({ punto: true }), 1150);
  }
  const imp = sale(p).importe;
  const cv = coverUrl(p);
  const ventas = S.projects.filter((x) => etapaDe(x) === 'vendida').length;
  modal({
    title: '',
    clase: 'fiesta' + (en3d ? ' en3d' : ''),
    foco: false,
    body: `${en3d ? '' : `<div class="fiesta-pieza">${cv ? `<img src="${cv}" alt="">` : ''}<i></i></div>`}
      <p class="fiesta-n">${ventas === 1 ? 'Tu primera venta' : `Venta número ${ventas}`}</p>
      <h2>${esc(p.name)}</h2>
      <div class="fiesta-imp">
        <span>¿Cuánto ha pagado?</span>
        <div class="planes">${PLANES.map(([n, l]) => `<button type="button" data-imp="${n}" class="${imp === n ? 'on' : ''}"><b>${n} €</b>${l}</button>`).join('')}
        <label class="otro"><input inputmode="decimal" placeholder="Otro" value="${imp != null && !PLANES.some((x) => x[0] === imp) ? esc(String(imp).replace('.', ',')) : ''}" aria-label="Otro importe"><span>€</span></label></div>
      </div>
      <button type="button" class="btn ghost" data-luego>Lo apunto luego</button>`,
    onMount(el, close) {
      const guarda = async (n) => {
        const r = await run(async () => {
          await V.call('sale:update', id, { importe: n });
          return true;
        });
        if (!r) return;
        close();
        toast(`${p.name}: ${fmtEuros(n)} apuntados.`, 'ok');
      };
      $$('[data-imp]', el).forEach((b) => (b.onclick = () => guarda(+b.dataset.imp)));
      const otro = $('.otro input', el);
      otro.onkeydown = (e) => {
        if (e.key !== 'Enter') return;
        const n = leeImporte(otro.value);
        if (n == null) return toast('Escribe el importe en euros, por ejemplo 120.', 'error');
        guarda(n);
      };
      $('[data-luego]', el).onclick = close;
    },
    alCerrar() {
      ui.fiesta = false;
      $('#app').classList.remove('celebra');
      if (ui.view !== 'preview') ui.animate = true;
      render();
      main.scrollTop = y;
    },
  });
}
// «1.200», «120,50», «120 €» → número, o null si no es un importe.
function leeImporte(v) {
  const t = String(v || '').replace(/[€\s]/g, '');
  if (!t) return null;
  const n = Number(/,\d{1,2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/\.(?=\d{3}(\D|$))/g, ''));
  return Number.isFinite(n) && n >= 0 && n < 1e6 ? Math.round(n * 100) / 100 : null;
}

function guionModal(id, kind) {
  const p = proj(id);
  if (!p) return;
  const s = sale(p);
  const tel = s.telefono || s.whatsapp;
  const visita = canalDe(p) === 'visita';
  modal({
    title: (visita ? 'Visita a ' : 'Llamar a ') + p.name,
    sub: esc(clienteDe(p)),
    body: `
      ${tel ? `<div class="tel-grande"><span>${esc(telBonito(tel))}</span><button class="btn small" data-tel>${icon('copy')}Copiar número</button></div>${V.movil ? `<a class="btn primary grande" href="tel:${esc(telCopia({ telefono: tel }))}">${icon('call')}Llamar</a>` : ''}` : '<p class="hint">No hay teléfono apuntado para esta web.</p>'}
      <div class="sect">${visita ? 'Qué decir en persona' : 'Qué decir por teléfono'}</div>
      <div class="brief guion">${esc(s.guionLlamada || 'No hay guion apuntado para esta web. Idea: preséntate (quién eres y de dónde), di que les has preparado una web por tu cuenta y pregunta a qué WhatsApp o correo se la puedes mandar.')}</div>
      <div class="sect">¿Te dan un móvil o un correo?</div>
      <form class="dan" data-dan><input data-dato placeholder="612 34 56 78 o nombre@correo.com" spellcheck="false" autocomplete="off"><button class="btn small">${icon('check')}Escribirle ahí</button></form>
      ${s.url ? `<div class="sect">Su web</div><div class="brief">${esc(s.url)}</div>` : ''}`,
    foot: `<button class="btn ghost left" data-url ${s.url ? '' : 'disabled'}>${icon('copy')}Copiar dirección</button><button class="btn ghost" data-x>Cerrar</button><button class="btn primary" data-ok>${icon('check')}${kind === 'recordatorio' ? 'Recordatorio hecho' : 'Marcar enviada'}</button>`,
    onMount(el, close) {
      const bt = $('[data-tel]', el);
      if (bt) bt.onclick = () => copy(telCopia({ telefono: tel }), `Teléfono copiado: ${telBonito(tel)}`);
      // Lo que le den al llamar pasa a ser la vía de esa web: al cerrar, su mensaje sale ya por ahí.
      $('[data-dan]', el).onsubmit = (e) => {
        e.preventDefault();
        const i = $('[data-dato]', el);
        const v = i.value.trim();
        const d = v.replace(/\D/g, '').replace(/^0034|^34(?=\d{9}$)/, '');
        const patch = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v) ? { email: v, canal: 'correo' } : /^[67]\d{8}$/.test(d) ? { whatsapp: '34' + d, canal: 'whatsapp' } : null;
        if (!patch) {
          i.focus();
          return toast('Escribe un móvil (empieza por 6 o 7) o un correo.', 'error');
        }
        run(async () => {
          await V.call('sale:update', id, patch);
          close();
          toast(`Apuntado. El mensaje de ${p.name} sale ahora por ${CANALES[patch.canal]}.`, 'ok', { ms: 7000 });
        });
      };
      $('[data-url]', el).onclick = () => copy(s.url, 'Dirección copiada.');
      $('[data-x]', el).onclick = close;
      $('[data-ok]', el).onclick = () => {
        close();
        marcarEnviada(id, kind);
      };
    },
  });
}

async function zipTodos() {
  const t = toast('Preparando todos los ZIP…', 'work', { ms: 0 });
  try {
    const r = await V.call('zip:all');
    t.close();
    const carpeta = baseName(r.dir);
    if (r.failed.length) toast(`No se pudo hacer el ZIP de: ${r.failed.join(', ')}`, 'error', { ms: 8000 });
    if (r.done.length)
      toast(`${plural(r.done.length, 'ZIP guardado', 'ZIP guardados')} en Descargas/${carpeta}. Se ha abierto la carpeta.`, 'ok', {
        action: { label: 'Abrir Cloudflare', fn: () => run(() => V.call('cloudflare:open')) },
        ms: 10000,
      });
  } catch (e) {
    t.close();
    toast('No se pudieron guardar los ZIP: ' + e.message, 'error', { ms: 7000 });
  }
}

const textoDe = (x) => {
  const ta = $('textarea[data-msg]', x.card);
  return ta ? ta.value : composeMsg(proj(x.id), x.kind);
};
// Abre esa vía con el mensaje. «solo»: el texto va ya puesto; si no, va copiado para pegarlo. La vía usada queda como la suya.
const escribirPor = (via, solo, aviso) => async (id, b) => {
  const x = tarjetaDe(b);
  const text = textoDe(x);
  b.disabled = true;
  try {
    await guardarMensaje(id, x.kind, text);
    await V.call('sale:open', id, via, text);
    if (sale(proj(id)).canal !== via) await V.call('sale:update', id, { canal: via });
    if (solo && S.settings && S.settings.autoEnviada) await marcarEnviada(id, x.kind, { via });
    else toast(aviso, solo ? 'info' : 'ok', { ms: 8000 });
  } catch (e) {
    toast(e.message, 'error', { ms: 7000 });
  }
  b.disabled = false;
};
const VENTA_ACTIONS = {
  etapa: (id, b) => etapaMenu(id, b),
  venta: (id) => ventaModal(id),
  'go-webs': () => go('webs'),
  'cf-open': () => run(() => V.call('cloudflare:open')),
  'zip-all': () => zipTodos(),
  'slug-copy': (id) => copy(proj(id).proyecto || proj(id).slug || 'web', `Nombre copiado: ${proj(id).proyecto || proj(id).slug || 'web'}`),
  'url-save': (id, b) => guardarUrl(id, $('input[data-url]', b.closest('[data-id]')).value),
  'url-suggest': (id, b) => {
    const i = $('input[data-url]', b.closest('[data-id]'));
    if (!direccionCf(proj(id)).exacta) return;
    i.value = sugerenciaUrl(proj(id));
    ui.drafts[i.dataset.key] = i.value;
    i.focus();
    i.select();
  },
  'url-open': (id) => run(() => V.call('sale:open', id, 'url')),
  wa: escribirPor('whatsapp', true, 'WhatsApp abierto. Cuando lo mandes, pulsa «Marcar enviada».'),
  correo: escribirPor('correo', true, 'Correo abierto. Cuando lo mandes, pulsa «Marcar enviada».'),
  ig: escribirPor('instagram', false, 'Instagram abierto y mensaje copiado: pulsa «Enviar mensaje», pégalo y vuelve a «Marcar enviada».'),
  fb: escribirPor('facebook', false, 'Facebook abierto y mensaje copiado: pulsa «Enviar mensaje», pégalo y vuelve a «Marcar enviada».'),
  // Abrir su chat sin mandar nada: para seguir la conversación con quien ya ha contestado.
  'wa-chat': (id) =>
    run(async () => {
      await V.call('sale:open', id, 'whatsapp', '');
      toast('WhatsApp abierto en su chat.', 'info');
    }),
  llamar: (id, b) => guionModal(id, tarjetaDe(b).kind),
  'nombre-copy': (id) => copy(proj(id).name, `Nombre copiado: ${proj(id).name}`),
  'msg-copy': (id, b) => {
    const x = tarjetaDe(b);
    const text = textoDe(x);
    guardarMensaje(id, x.kind, text);
    copy(text, 'Mensaje copiado.');
  },
  sent: async (id, b) => {
    const x = tarjetaDe(b);
    await guardarMensaje(id, x.kind, textoDe(x));
    marcarEnviada(id, x.kind);
  },
  'tel-malo': (id) => descartarTelefono(id),
  recuperar: (id) => recuperarWeb(id),
  res: (id, b) => cambiarEtapa(id, b.dataset.res, { respondio: b.dataset.res === 'no-interesa' }),
  avisar: (id, b) => avisoMenu(id, b),
  'aviso-hecho': (id) => ponerAviso(id, null),
  nota: (id) => ventaModal(id, 'nota'),
  ajustes: () => ajustesModal(),
  ...REVISION_ACTIONS,
};

// ---------------------------------------------------------------- panel «Venta» de cada web
function ventaModal(id, ir = '') {
  const p = proj(id);
  if (!p) return;
  const s = { ...sale(p) };
  const f = { ...fechasDe(p) };
  let etapa = etapaDe(p);
  let canal = CANALES[s.canal] ? s.canal : '';
  let tipo = s.tipoTelefono || '';
  const confirmar = (s.confirmar || []).map((x) => ({ ...x }));
  const st = S.settings || {};
  const probTxt = s.prob == null ? '' : String(+(s.prob * 100).toFixed(1));
  const impTxt = s.importe == null ? '' : String(s.importe).replace('.', ',');
  const etBtns = Object.entries(ETAPAS)
    .map(([k, e]) => `<button type="button" data-et="${k}" class="${etapa === k ? 'on' : ''}">${aro(k)}${e.label}</button>`)
    .join('');
  const canalBtns = Object.entries(CANALES)
    .map(([k, l]) => `<button type="button" data-canal="${k}" class="${canal === k ? 'on' : ''}">${icon(CANAL_ICON[k])}${l}</button>`)
    .join('');
  const tipoBtns = [
    ['movil', 'Móvil'],
    ['fijo', 'Fijo'],
  ]
    .map(([k, l]) => `<button type="button" data-tipo="${k}" class="${tipo === k ? 'on' : ''}">${l}</button>`)
    .join('');
  const linea = Object.keys(ETAPAS)
    .filter((k) => f[k])
    .sort((a, b) => f[a] - f[b])
    .map((k) => `<li>${aro(k)}<b>${ETAPAS[k].label}</b><span>${esc(fmtDia(f[k]))}</span></li>`)
    .join('');
  const confHtml = () =>
    confirmar.length
      ? confirmar
          .map(
            (c, i) => `<div class="conf-item ${c.ok ? 'ok' : ''}" data-i="${i}">
          <label class="casilla"><input type="checkbox" ${c.ok ? 'checked' : ''}><i>${icon('check')}</i></label>
          <input class="conf-txt" value="${esc(c.t)}" placeholder="Qué hay que confirmar con el dueño">
          <button type="button" class="btn small icon ghost" data-del title="Quitar">${icon('close')}</button>
        </div>`
          )
          .join('')
      : '<p class="hint">Nada apuntado. Añade aquí lo que haya que preguntarle al dueño antes de entregar.</p>';
  const diarioHtml = () => {
    const d = diarioDe(proj(id));
    return d.length
      ? `<ol class="diario">${d
          .map((n, i) => `<li><time>${esc(fmtWhen(n.at))}</time><p>${esc(n.t)}</p><button type="button" class="btn small icon ghost" data-nota-x="${i}" title="Borrar la nota">${icon('close')}</button></li>`)
          .reverse()
          .join('')}</ol>`
      : '';
  };
  const avisoHtml = () => {
    const a = avisoDe(proj(id));
    return a
      ? `<p class="aviso-puesto">${icon('campana')}<span>Te aviso <b>${esc(diaLargo(a.at))}</b>${a.nota ? `: ${esc(a.nota)}` : ''}</span><button type="button" class="btn small ghost" data-aviso-x>Quitar</button></p>`
      : '';
  };
  const cv = miniUrl(p);

  modal({
    title: '',
    clase: 'cajon',
    foco: false,
    body: `
      <header class="ficha-cab">
        <button type="button" class="ficha-foto" data-pv ${p.hasFiles ? '' : 'disabled'} title="Vista previa">${cv ? `<img src="${cv}" alt="">` : ''}<span>${icon('eye')}Vista previa</span></button>
        <div><h2>Venta · ${esc(p.name)}</h2><p>${esc(clienteDe(p))}</p></div>
        <button type="button" class="redondo" data-cancel title="Cerrar (Esc)">${icon('close')}</button>
      </header>
      <div class="sect">Etapa</div>
      <div class="seg-field etapas" id="v-et">${etBtns}</div>
      ${linea ? `<ol class="linea-fechas">${linea}</ol>` : ''}
      <div class="rapido">
        <div class="sect">Notas rápidas</div>
        <div class="nota-in"><input data-nueva-nota placeholder="Escribe lo que ha pasado${V.movil ? '' : ' y pulsa Intro'}" maxlength="600">${icon('nota')}</div>
        <div data-diario>${diarioHtml()}</div>
        <div class="sect">Avisarme</div>
        <div data-aviso>${avisoHtml()}</div>
        <div class="aviso-pon"><div class="seg-field">${[
          [1, 'Mañana'],
          [3, 'En 3 días'],
          [7, 'En una semana'],
        ]
          .map(([n, l]) => `<button type="button" data-aviso-en="${n}">${l}</button>`)
          .join('')}</div><input type="date" data-aviso-dia min="${isoDia(Date.now())}" aria-label="Otro día"><input data-aviso-nota placeholder="Para qué (opcional)" maxlength="200"></div>
      </div>
      <div class="sect">Venta</div>
      <div class="three">
        <label class="field"><span>Importe cobrado (€)</span><input data-f="importe" value="${esc(impTxt)}" placeholder="${esc(p.price || '—')}" inputmode="decimal"></label>
        <label class="field"><span>Enviada el</span><input type="date" data-f="enviada" value="${esc(isoDia(f.enviada))}"></label>
        <label class="field"><span>Probabilidad (%)</span><input data-f="prob" type="number" min="0" max="100" step="0.1" value="${probTxt}" placeholder="—"></label>
      </div>
      <label class="field"><span>Dirección publicada</span><input data-f="url" value="${esc(s.url || '')}" placeholder="${esc(sugerenciaUrl(p))}" spellcheck="false"></label>
      <div class="sect">Negocio</div>
      <div class="three">
        <label class="field"><span>Pueblo</span><input data-f="pueblo" list="v-pueblos" value="${esc(s.pueblo || '')}" placeholder="Valdemoro"><datalist id="v-pueblos">${PUEBLOS.map((x) => `<option value="${x}">`).join('')}</datalist></label>
        <label class="field"><span>Zona o barrio</span><input data-f="zona" value="${esc(s.zona || '')}" placeholder="Centro"></label>
        <label class="field"><span>Sector</span><input data-f="sector" value="${esc(s.sector || '')}" placeholder="Peluquería"></label>
      </div>
      <div class="sect">Contacto</div>
      <div class="three">
        <label class="field"><span>Teléfono</span><input data-f="telefono" value="${esc(s.telefono || '')}" placeholder="612 34 56 78"></label>
        <label class="field"><span>WhatsApp (con 34 delante)</span><input data-f="whatsapp" value="${esc(s.whatsapp || '')}" placeholder="34612345678" inputmode="numeric"></label>
        <label class="field"><span>Instagram</span><input data-f="instagram" value="${esc(s.instagram || '')}" placeholder="usuario"></label>
        <label class="field"><span>Facebook</span><input data-f="facebook" value="${esc(s.facebook || '')}" placeholder="página o su dirección" spellcheck="false"></label>
        <label class="field"><span>Correo</span><input data-f="email" value="${esc(s.email || '')}" placeholder="nombre@correo.com" spellcheck="false"></label>
        <label class="field"><span>Asunto del correo</span><input data-f="asunto" value="${esc(s.asunto || '')}" placeholder="Una web para ${esc(p.name)}"></label>
      </div>
      <div class="dos-seg">
        <div class="field"><span>Canal para escribirle</span><div class="seg-field" id="v-canal">${canalBtns}</div></div>
        <div class="field"><span>Tipo de teléfono</span><div class="seg-field" id="v-tipo">${tipoBtns}</div></div>
      </div>
      <div class="sect">Mensajes</div>
      <label class="field"><span>Primer mensaje · escribe {URL} donde va la dirección</span><textarea data-f="mensaje" rows="7" placeholder="${esc(st.plantillaMensaje || '')}">${esc(s.mensaje || '')}</textarea></label>
      <label class="field"><span>Recordatorio (a los ${st.diasSeguimiento || 3} días)</span><textarea data-f="recordatorio" rows="3" placeholder="${esc(st.plantillaRecordatorio || '')}">${esc(s.recordatorio || '')}</textarea></label>
      <label class="field"><span>Guion de llamada o visita</span><textarea data-f="guionLlamada" rows="3" placeholder="Tres frases para decir por teléfono o en persona">${esc(s.guionLlamada || '')}</textarea></label>
      <p class="hint">Si dejas vacío el mensaje o el recordatorio se usa la plantilla general de Ajustes.</p>
      <div class="sect">Por confirmar con el dueño</div>
      <div class="conf" id="v-conf">${confHtml()}</div>
      <div><button type="button" class="btn small" data-add>${icon('plus')}Añadir</button></div>
      <label class="field"><span>Fotos que no son del negocio</span><input data-f="fotosAjenas" value="${esc(s.fotosAjenas || '')}" placeholder="Ninguna"></label>
      <label class="field"><span>Notas largas</span><textarea data-f="notes" rows="3">${esc(p.notes || '')}</textarea></label>
      ${p.buzon ? `<p class="hint">Estos datos llegaron ${V.movil ? 'con su ficha' : 'por el buzón'}. Lo que cambies aquí manda: la ficha no lo pisará.</p>` : ''}`,
    foot: `<button class="btn ghost left" data-mas>${icon('more')}Más</button><button class="btn ghost" data-cancel>Cancelar</button><button class="btn primary" data-save>Guardar</button>`,
    onMount(el, close) {
      const seg = (sel, attr, set) =>
        $$(sel + ' button', el).forEach(
          (b) =>
            (b.onclick = () => {
              const cur = set(b.dataset[attr]);
              $$(sel + ' button', el).forEach((x) => x.classList.toggle('on', x.dataset[attr] === cur));
            })
        );
      seg('#v-et', 'et', (v) => (etapa = v));
      seg('#v-canal', 'canal', (v) => (canal = canal === v ? '' : v));
      seg('#v-tipo', 'tipo', (v) => (tipo = tipo === v ? '' : v));
      // Notas y avisos se guardan al momento, sin pasar por «Guardar».
      const pintaRapido = () => {
        if (!proj(id)) return;
        trozo($('[data-diario]', el), diarioHtml());
        trozo($('[data-aviso]', el), avisoHtml());
      };
      const nn = $('[data-nueva-nota]', el);
      nn.onkeydown = async (e) => {
        if (e.key !== 'Enter' || !nn.value.trim()) return;
        e.preventDefault();
        const v = nn.value;
        nn.value = '';
        await apuntarNota(id, v);
        pintaRapido();
      };
      $('.rapido', el).addEventListener('click', async (e) => {
        const x = e.target.closest('[data-nota-x]');
        const en = e.target.closest('[data-aviso-en]');
        if (x) await borrarNota(id, +x.dataset.notaX);
        else if (en) await ponerAviso(id, enDias(+en.dataset.avisoEn), $('[data-aviso-nota]', el).value.trim());
        else if (e.target.closest('[data-aviso-x]')) await ponerAviso(id, null);
        else return;
        pintaRapido();
      });
      $('[data-aviso-dia]', el).onchange = async (e) => {
        if (!e.target.value) return;
        const [y, m, d] = e.target.value.split('-').map(Number);
        await ponerAviso(id, new Date(y, m - 1, d, 9).getTime(), $('[data-aviso-nota]', el).value.trim());
        pintaRapido();
      };
      if (ir) setTimeout(() => $(ir === 'aviso' ? '[data-aviso-nota]' : '[data-nueva-nota]', el).focus(), 60);
      const conf = $('#v-conf', el);
      const readConf = () =>
        $$('.conf-item', conf).forEach((row) => {
          const c = confirmar[+row.dataset.i];
          if (!c) return;
          c.t = $('.conf-txt', row).value;
          c.ok = $('input[type=checkbox]', row).checked;
        });
      const paintConf = () => {
        conf.innerHTML = confHtml();
      };
      conf.addEventListener('click', (e) => {
        const del = e.target.closest('[data-del]');
        if (!del) return;
        readConf();
        confirmar.splice(+del.closest('.conf-item').dataset.i, 1);
        paintConf();
      });
      conf.addEventListener('change', (e) => {
        if (e.target.type === 'checkbox') e.target.closest('.conf-item').classList.toggle('ok', e.target.checked);
      });
      $('[data-add]', el).onclick = () => {
        readConf();
        confirmar.push({ t: '', ok: false });
        paintConf();
        const all = $$('.conf-txt', conf);
        all[all.length - 1].focus();
      };
      $('[data-pv]', el).onclick = () => {
        close();
        ACTIONS.preview(id);
      };
      $('[data-mas]', el).onclick = (e) => webMenu(id, e.currentTarget);
      $$('[data-cancel]', el).forEach((b) => (b.onclick = close));
      $('[data-save]', el).onclick = async () => {
        const val = (k) => $(`[data-f="${k}"]`, el).value.trim();
        readConf();
        const patch = {};
        for (const k of ['url', 'pueblo', 'zona', 'sector', 'telefono', 'whatsapp', 'instagram', 'facebook', 'email', 'asunto', 'mensaje', 'recordatorio', 'guionLlamada', 'fotosAjenas']) {
          if (val(k) !== String(s[k] || '')) patch[k] = val(k);
        }
        if (patch.url && !esUrl(patch.url)) {
          $('[data-f="url"]', el).focus();
          return toast('La dirección publicada no parece una dirección web.', 'error');
        }
        if (val('importe') !== impTxt) {
          const n = leeImporte(val('importe'));
          if (n == null && val('importe')) {
            $('[data-f="importe"]', el).focus();
            return toast('El importe tiene que ser un número de euros, por ejemplo 150.', 'error');
          }
          patch.importe = n;
        }
        const pr = val('prob');
        if (pr !== probTxt) patch.prob = pr === '' ? null : Math.max(0, Math.min(100, +pr.replace(',', '.'))) / 100;
        if (canal !== (CANALES[s.canal] ? s.canal : '')) patch.canal = canal;
        if (tipo !== (s.tipoTelefono || '')) patch.tipoTelefono = tipo;
        const clean = confirmar.filter((c) => c.t.trim()).map((c) => ({ t: c.t.trim(), ok: !!c.ok }));
        if (JSON.stringify(clean) !== JSON.stringify(s.confirmar || [])) patch.confirmar = clean;
        const cambia = etapa !== etapaDe(p);
        if (cambia) patch.etapa = etapa;
        const dia = val('enviada');
        if (dia !== isoDia(f.enviada)) {
          // Se conserva la hora si ya la había; si no, mediodía de ese día.
          const [y, mo, da] = dia ? dia.split('-').map(Number) : [];
          const base = f.enviada ? new Date(f.enviada) : new Date(2000, 0, 1, 12, 0, 0);
          patch.fechas = { enviada: dia ? new Date(y, mo - 1, da, base.getHours(), base.getMinutes()).getTime() : null };
        }
        const notes = val('notes');
        // Para deshacer: los mismos campos con lo que había antes.
        const back = {};
        for (const k of Object.keys(patch)) back[k] = k === 'importe' || k === 'prob' ? s[k] ?? null : k === 'confirmar' ? s.confirmar || [] : s[k] || '';
        if (cambia || patch.fechas || patch.url !== undefined) Object.assign(back, undoPatch(proj(id) || p));
        close();
        await run(async () => {
          if (notes !== String(p.notes || '').trim()) await V.call('project:update', id, { notes });
          if (Object.keys(patch).length) {
            await V.call('sale:update', id, patch);
            conDeshacer(`${p.name}: datos de venta guardados.`, vuelveA(id, back));
          } else toast(`${p.name}: datos de venta guardados.`, 'ok');
          if (cambia && etapa === 'vendida') celebrar(id);
        });
      };
    },
  });
}

// ---------------------------------------------------------------- ajustes
function ajustesModal(ir = '') {
  const st = S.settings || {};
  const def = S.settingsDefault || {};
  let modo = st.whatsappModo || 'wa.me';
  const op = (attr, lista, cur) => lista.map(([k, l]) => `<button type="button" data-${attr}="${k}" class="${cur === k ? 'on' : ''}">${l}</button>`).join('');
  modal({
    title: 'Ajustes',
    sub: 'Aspecto, móvil, Cloudflare, mensajes y buzón.',
    wide: true,
    foco: false,
    body: `
      <div class="sect">Aspecto</div>
      <div class="dos-seg">
        <div class="field"><span>Luz</span><div class="seg-field" id="a-tema">${op('tema', [['auto', 'Como Windows'], ['noche', 'Noche'], ['dia', 'Día']], st.tema || 'auto')}</div></div>
        <div class="field"><span>3D</span><div class="seg-field" id="a-cal">${op('cal', [['auto', 'Automático'], ['completa', 'Completo'], ['ligera', 'Ligero'], ['plana', 'Sin 3D']], st.calidad || 'auto')}</div></div>
      </div>
      <p class="hint" id="a-cal-txt"></p>
      <div class="sect" id="a-sincro">Móvil y ordenador a la vez</div>
      <div class="files-box cf-box" id="sincro-box"></div>
      <div class="sect" id="a-cf">Cloudflare · publicar las webs</div>
      <div class="files-box cf-box" id="cf-box"></div>
      <label class="field"><span>Dirección que abre «Abrir Cloudflare» (para subir a mano o borrar webs)</span><input data-f="cloudflareUrl" value="${esc(st.cloudflareUrl || '')}" placeholder="${esc(def.cloudflareUrl || '')}" spellcheck="false"></label>
      <div class="sect">Mensajes por defecto</div>
      <label class="field"><span>Primer mensaje · {NEGOCIO} y {URL} se sustituyen solos</span><textarea data-f="plantillaMensaje" rows="5">${esc(st.plantillaMensaje || '')}</textarea></label>
      <label class="field"><span>Recordatorio</span><textarea data-f="plantillaRecordatorio" rows="3">${esc(st.plantillaRecordatorio || '')}</textarea></label>
      <p class="hint">Se usan en las webs que no tienen mensaje propio. <button type="button" class="enlace-btn" data-reset>Volver a los textos de fábrica</button></p>
      <div class="sect">Envío</div>
      <div class="field"><span>«Abrir WhatsApp» abre…</span><div class="seg-field" id="a-modo">${op('modo', [['wa.me', 'Enlace wa.me'], ['web', 'WhatsApp Web'], ['app', 'App del ordenador']], modo)}</div></div>
      <div class="two centro">
        <label class="toggle"><input type="checkbox" data-f="autoEnviada" ${st.autoEnviada ? 'checked' : ''}><i></i>Marcar como enviada al abrir WhatsApp</label>
        <label class="field"><span>Días hasta el recordatorio</span><input data-f="diasSeguimiento" type="number" min="1" max="30" value="${esc(st.diasSeguimiento || 3)}"></label>
      </div>
      <div class="sect">Buzón de webs nuevas</div>
      <div class="files-box">
        <div class="path">${S.buzonOk ? '' : '<b class="mal">No encuentro la carpeta:</b> '}${esc(S.buzonDir || '')}</div>
        <div class="row">
          <button type="button" class="btn small" data-bz="open" ${S.buzonOk ? '' : 'disabled'}>${icon('folder')}Abrir buzón</button>
          <button type="button" class="btn small" data-bz="pick">${icon('link')}Cambiar carpeta…</button>
          ${S.buzonIgnoradas ? `<button type="button" class="btn small ghost" data-bz="restore" title="Vuelve a traer las webs del buzón que quitaste de VITRINA">Recuperar ${plural(S.buzonIgnoradas, 'web quitada', 'webs quitadas')}</button>` : ''}
        </div>
      </div>
      <p class="hint">Cada web que llega al buzón con su ficha aparece sola en «Hoy». Si quitas una de VITRINA, no vuelve a entrar.</p>`,
    foot: `<button class="btn ghost" data-cancel>Cancelar</button><button class="btn primary" data-save>Guardar</button>`,
    onMount(el, close) {
      cfBoxMount($('#cf-box', el));
      sincroBoxMount($('#sincro-box', el));
      if (ir === 'sincro') setTimeout(() => $('#a-sincro', el).scrollIntoView({ block: 'start' }), 60);
      if (ir === 'cf') setTimeout(() => $('#a-cf', el).scrollIntoView({ block: 'start' }), 60);
      const seg = (sel, attr, fn) =>
        $$(`${sel} button`, el).forEach(
          (b) =>
            (b.onclick = () => {
              $$(`${sel} button`, el).forEach((x) => x.classList.toggle('on', x === b));
              fn(b.dataset[attr]);
            })
        );
      const cuenta3d = () => {
        const c = (S.settings && S.settings.calidad) || 'auto';
        const ahora = { completa: 'completo', ligera: 'ligero (sin reflejos)', plana: 'apagado' }[Escena.modo];
        $('#a-cal-txt', el).textContent = Escena.sinGrafica
          ? 'Este ordenador no tiene una gráfica que pueda con el 3D: VITRINA va sin él.'
          : c === 'auto'
            ? `Ahora mismo va ${ahora}. En automático se aligera solo con batería o si la gráfica no llega.`
            : `Ahora mismo va ${ahora}. El 3D solo trabaja cuando algo se mueve.`;
      };
      cuenta3d();
      // La luz y el 3D cambian al momento, para verlos.
      seg('#a-tema', 'tema', (v) => run(() => V.call('settings:update', { tema: v })));
      seg('#a-cal', 'cal', async (v) => {
        ui.flojo = false;
        await run(() => V.call('settings:update', { calidad: v }));
        cuenta3d();
      });
      seg('#a-modo', 'modo', (v) => (modo = v));
      $('[data-reset]', el).onclick = () => {
        $('[data-f="plantillaMensaje"]', el).value = def.plantillaMensaje || '';
        $('[data-f="plantillaRecordatorio"]', el).value = def.plantillaRecordatorio || '';
      };
      $('[data-bz="open"]', el).onclick = () => V.call('buzon:open');
      $('[data-bz="pick"]', el).onclick = async () => {
        const dir = await V.call('pick', 'folder');
        if (!dir) return;
        close();
        await run(async () => {
          await V.call('settings:update', { buzonDir: dir });
          toast('Buzón cambiado a ' + baseName(dir) + '.', 'ok');
        });
      };
      const rs = $('[data-bz="restore"]', el);
      if (rs)
        rs.onclick = async () => {
          close();
          await run(() => V.call('buzon:restore'));
        };
      $('[data-cancel]', el).onclick = close;
      $('[data-save]', el).onclick = async () => {
        const v = (k) => $(`[data-f="${k}"]`, el).value.trim();
        const patch = {
          plantillaMensaje: v('plantillaMensaje'),
          plantillaRecordatorio: v('plantillaRecordatorio'),
          cloudflareUrl: v('cloudflareUrl'),
          whatsappModo: modo,
          autoEnviada: $('[data-f="autoEnviada"]', el).checked,
          diasSeguimiento: v('diasSeguimiento'),
        };
        try {
          await V.call('settings:update', patch);
          close();
          toast('Ajustes guardados.', 'ok');
        } catch (e) {
          toast(e.message, 'error', { ms: 7000 });
        }
      };
    },
  });
}
