// Datos de venta de cada web: etapa con fechas, contacto, mensajes y lista «por confirmar».
// Todo es aditivo: vive en p.sale y convive con el campo status de siempre.

const ETAPAS = ['por-revisar', 'por-subir', 'subida', 'enviada', 'respondio', 'interesado', 'vendida', 'no-interesa'];
// Descartada por algo que no es un «no» del dueño. Va aparte de la etapa para no contarlo como si hubiera contestado.
// 'telefono': el número no vale. 'contacto': se han probado todas sus vías y ninguna vale.
const DESCARTES = ['telefono', 'contacto'];
const CANALES = ['whatsapp', 'instagram', 'facebook', 'correo', 'llamada', 'visita'];
// Qué dato necesita cada vía. Si ese dato cambia, la vía deja de estar marcada como que no vale.
const VIA_DE = { whatsapp: 'whatsapp', instagram: 'instagram', facebook: 'facebook', email: 'correo', telefono: 'llamada' };
// Madrid capital y sus municipios ricos del oeste y norte; después el corredor de la A-4 de siempre.
const PUEBLOS = ['Madrid', 'Pozuelo de Alarcón', 'Majadahonda', 'Las Rozas', 'Boadilla del Monte', 'Alcobendas', 'Móstoles', 'Leganés', 'Fuenlabrada', 'Getafe', 'Pinto', 'Valdemoro', 'Ciempozuelos', 'Aranjuez', 'Torrejón de Ardoz', 'Alcalá de Henares', 'Sevilla', 'Málaga', 'Barcelona', 'A Coruña', 'Bilbao', 'Caribe'];
// Variantes de cada pueblo (ya normalizadas), en el orden en que se miran: primero el corredor (así nada de
// lo que ya era Pinto, Valdemoro, Ciempozuelos o Aranjuez cambia de sitio), luego los municipios concretos
// y «Madrid» al final, porque «Madrid» va dentro de «Las Rozas de Madrid». «=» delante: solo si es eso exacto
// («Pozuelo» a secas es Pozuelo de Alarcón, pero «Pozuelo del Rey» es otro pueblo).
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
  // «Caribe» no va aquí: puebloDe cambia el pueblo que se guarda, y Philipsburg tiene que seguir siendo Philipsburg.
];
const TEXTOS = ['pueblo', 'zona', 'sector', 'telefono', 'instagram', 'facebook', 'email', 'asunto', 'url', 'mensaje', 'recordatorio', 'guionLlamada', 'fotosAjenas', 'prospecto'];

const AJUSTES = {
  cloudflareUrl: 'https://dash.cloudflare.com/?to=/:account/workers-and-pages',
  plantillaMensaje:
    'Hola. Hago webs para negocios de la zona y os he preparado una por mi cuenta para {NEGOCIO}: {URL} Si os gusta, hablamos; y si no, no pasa nada. ¿Me decís qué os parece?',
  plantillaRecordatorio:
    'Hola otra vez. Os escribo solo por si se os pasó el mensaje del otro día: os dejé aquí la web que preparé para {NEGOCIO}: {URL} Sin ningún compromiso. ¿Le habéis podido echar un ojo?',
  whatsappModo: 'wa.me', // 'wa.me' | 'web' | 'app'
  autoEnviada: true, // al abrir WhatsApp se marca como enviada (con «Deshacer»)
  diasSeguimiento: 3,
  buzonDir: '',
  // Cloudflare: null = «publicar sola» activado mientras haya sesión; true/false = lo que elija el usuario.
  cfAuto: null,
  cfCuentaId: '', // id de la cuenta elegida si hay varias (no es secreto)
  cfWrangler: '', // ruta de wrangler.js si no está en el buzón
  cfNode: '', // ruta de node.exe si no está en el PATH
  cfSubdominio: '', // subdominio workers.dev de la cuenta (se apunta al ver la primera dirección publicada)
  // Aspecto y filtros (VITRINA 2)
  tema: 'auto', // 'auto' (como Windows) | 'noche' | 'dia'
  calidad: 'auto', // 'auto' | 'completa' | 'ligera' | 'plana'
  filtros: [], // filtros de «Webs» guardados con nombre
};
const TEMAS = ['auto', 'noche', 'dia'];
const CALIDADES = ['auto', 'completa', 'ligera', 'plana'];
const ORDENES = ['reciente', 'nombre', 'probabilidad', 'enviada', 'importe'];

// Importe de una venta en euros, o null. «1.200 €», «150,50» y 80 valen.
function importe(v) {
  if (v == null || v === '') return null;
  let t = typeof v === 'number' ? String(v) : String(v).replace(/[^\d.,-]/g, '');
  if (typeof v !== 'number') {
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  }
  const n = parseFloat(t);
  if (!isFinite(n) || n < 0 || n > 1e6) return null;
  return Math.round(n * 100) / 100;
}
function cleanDiario(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((x) => x && typeof x === 'object' && isFinite(+x.at) && +x.at > 0 && str(x.t, 1000))
    .map((x) => ({ at: Math.round(+x.at), t: str(x.t, 1000) }))
    .sort((a, b) => a.at - b.at)
    .slice(-300);
}
function cleanFiltros(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const f of list.slice(0, 20)) {
    const nombre = str(f && f.nombre, 40);
    if (!nombre || out.some((x) => x.nombre === nombre)) continue;
    out.push({
      nombre,
      etapa: ETAPAS.includes(f.etapa) ? f.etapa : 'todas',
      sector: str(f.sector, 120),
      zona: str(f.zona, 120),
      canal: CANALES.includes(f.canal) ? f.canal : '',
      q: str(f.q, 120),
      orden: ORDENES.includes(f.orden) ? f.orden : 'reciente',
    });
  }
  return out;
}

const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const str = (v, max = 6000) =>
  v == null || typeof v === 'object'
    ? ''
    : String(v)
        .replace(/\u0000/g, '')
        .slice(0, max)
        .trim();

const digits = (s) => String(s ?? '').replace(/\D+/g, '');
// Número para wa.me: solo cifras, con el 34 delante si viene un móvil español de 9 cifras.
function waNumber(s) {
  let d = digits(s).replace(/^00/, '');
  if (d.length === 9) d = '34' + d;
  return d.length >= 10 && d.length <= 15 ? d : '';
}
const igHandle = (s) =>
  str(s, 200)
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .replace(/[/?#].*$/, '')
    .replace(/^@+/, '')
    .replace(/[^A-Za-z0-9._]/g, '')
    .slice(0, 40);
// Página de Facebook: su nombre o su número, se pegue como se pegue (/p/Nombre-1000…, /people/Nombre/6157…, profile.php?id=…).
function fbPage(s) {
  const t = str(s, 300)
    .replace(/^https?:\/\//i, '')
    .replace(/^((www|m|es-es|web)\.)?(facebook\.com|fb\.com|m\.me)\//i, '')
    .replace(/^@+/, '');
  const id = t.match(/^profile\.php\?(?:.*&)?id=(\d{6,})/i) || t.match(/^people\/[^/]+\/(\d{6,})/i) || t.match(/^(?:p|pages)\/[^?#]*?(\d{8,})(?:[/?#]|$)/i);
  if (id) return id[1];
  const n = t.replace(/[/?#].*$/, '');
  return /^[A-Za-z0-9.\-]{2,80}$/.test(n) && !/^(p|people|pages|profile\.php|groups|share)$/i.test(n) ? n : '';
}
const correoDe = (s) => {
  const t = str(s, 200).replace(/^mailto:/i, '').replace(/\?.*$/, '');
  return /^[^\s@,;<>]+@[^\s@,;<>]+\.[A-Za-z]{2,}$/.test(t) ? t : '';
};
const httpUrl = (s) => {
  const u = str(s, 600);
  if (!u || /\s/.test(u)) return '';
  // Se guarda tal cual se pegó; una dirección sin protocolo («web.cuenta.workers.dev») se completa con https://.
  const full = /^https?:\/\//i.test(u) ? u : /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(u) ? 'https://' + u : '';
  if (!full) return '';
  try {
    const x = new URL(full);
    return /^https?:$/.test(x.protocol) && x.hostname.includes('.') ? full : '';
  } catch {
    return '';
  }
};
function prob01(v) {
  if (v === '' || v == null) return null;
  let n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.').replace('%', ''));
  if (!isFinite(n)) return null;
  if (n > 1) n = n / 100;
  return Math.max(0, Math.min(1, Math.round(n * 10000) / 10000));
}
// Pueblo de la lista a partir de lo que diga el campo «pueblo» (nunca de la dirección: casi todas acaban en «, Madrid»).
// «Madrid» solo si el campo empieza por Madrid («Madrid», «Madrid capital», «Madrid · Chamartín»):
// «Parla, Madrid» o «Comunidad de Madrid» no son Madrid capital.
function puebloDe(s) {
  const n = norm(s);
  if (!n) return '';
  const w = ' ' + n + ' ';
  for (const [p, vs] of PUEBLO_VARIANTES) for (const v of vs) if (v[0] === '=' ? n === v.slice(1) : w.includes(' ' + v + ' ')) return p;
  if (n === 'madrid' || n.startsWith('madrid ')) return 'Madrid';
  return '';
}

function defaultSale() {
  return {
    pueblo: '',
    zona: '',
    sector: '',
    telefono: '',
    tipoTelefono: '',
    whatsapp: '',
    instagram: '',
    facebook: '',
    email: '',
    asunto: '', // el del correo; vacío: «Una web para <negocio>»
    canal: '',
    url: '',
    mensaje: '',
    recordatorio: '',
    guionLlamada: '',
    confirmar: [],
    fotosAjenas: '',
    prob: null,
    prospecto: '',
    etapa: 'por-revisar',
    fechas: {},
    recordadoAt: null,
    aprobada: null, // visto bueno: { at, stamp, hash } de la versión que el usuario vio
    publicada: null, // { at, stamp, hash, proyecto, url, version, og } (por VITRINA) o { at, stamp, manual: true } (a mano)
  };
}

const statusFor = (etapa) => (etapa === 'vendida' ? 'vendida' : ['enviada', 'respondio', 'interesado'].includes(etapa) ? 'revision' : 'pendiente');

// Asegura que la web tiene su objeto de venta. Si no lo tenía (biblioteca anterior), lo crea
// a partir de lo que ya había: vendida → vendida; el resto, por revisar (sin visto bueno todavía).
// Las notas no se interpretan.
function ensureSale(p) {
  if (p.sale && typeof p.sale === 'object') {
    const d = defaultSale();
    let touched = false;
    for (const k of Object.keys(d))
      if (!(k in p.sale)) {
        p.sale[k] = d[k];
        touched = true;
      }
    if (!ETAPAS.includes(p.sale.etapa)) {
      p.sale.etapa = p.status === 'vendida' ? 'vendida' : !p.sale.aprobada ? 'por-revisar' : p.sale.url ? 'subida' : 'por-subir';
      touched = true;
    }
    if (!p.sale.fechas || typeof p.sale.fechas !== 'object') {
      p.sale.fechas = {};
      touched = true;
    }
    if (!Array.isArray(p.sale.confirmar)) {
      p.sale.confirmar = [];
      touched = true;
    }
    for (const k of ['aprobada', 'publicada'])
      if (p.sale[k] != null && (typeof p.sale[k] !== 'object' || Array.isArray(p.sale[k]))) {
        p.sale[k] = null;
        touched = true;
      }
    return touched;
  }
  const s = defaultSale();
  // «Nombre · sector, pueblo» → sector y pueblo, solo si el pueblo es de la zona.
  const client = String(p.client || '');
  const m = client.match(/·\s*([^,·]+),\s*([^,·()]+)\s*$/);
  if (m && puebloDe(m[2])) {
    s.sector = m[1].trim();
    s.pueblo = puebloDe(m[2]);
  }
  if (p.status === 'vendida') {
    s.etapa = 'vendida';
    s.fechas.vendida = p.statusAt || p.createdAt || Date.now();
  } else {
    s.etapa = 'por-revisar';
    s.fechas['por-revisar'] = p.createdAt || Date.now();
  }
  p.sale = s;
  return true;
}

// ---------- historia ----------
// Lo que ha pasado con cada web y no se ve en su etapa: cuándo se dio cada visto bueno, cuántas versiones
// distintas han llegado y cuánto se ha mirado. «completa» = se lleva la cuenta desde el principio; si no,
// lo de antes no se sabe y no se adivina. Vive en p.historia: la versión anterior de VITRINA la conserva sin usarla.
function ensureHistoria(p, { nueva = false, now = Date.now() } = {}) {
  const h = p.historia;
  if (h && typeof h === 'object' && Array.isArray(h.vb)) return h;
  const a = p.sale && p.sale.aprobada;
  const real = a && !a.previa && a.at ? a : null;
  const hash = p.filesHash || '';
  p.historia = {
    desde: now,
    completa: nueva || !real,
    vb: real ? [real.at] : [],
    versiones: nueva || !p.filesUpdatedAt ? 0 : real && real.hash && hash && real.hash !== hash ? 2 : 1,
    hash,
    segundos: null,
  };
  return p.historia;
}
const apuntaVb = (p, at) => {
  const h = ensureHistoria(p);
  if (!h.vb.includes(at)) h.vb = [...h.vb, at].sort((a, b) => a - b).slice(-50);
};
// Un visto bueno quitado es como si no se hubiera dado.
const borraVb = (p) => {
  const h = ensureHistoria(p);
  const a = p.sale && p.sale.aprobada;
  if (a) h.vb = h.vb.filter((t) => t !== a.at);
};

// ---------- visto bueno ----------
// El visto bueno se da por versión: vale mientras los archivos de la web sean los que el usuario vio.
// «stamp» es el filesUpdatedAt de ese momento y «hash» la huella del contenido: si la carpeta se vuelve a
// escribir sin cambiar nada (pasa al volver a entregar una tanda), el visto bueno sigue valiendo.
const ANTES_DE_ENVIAR = ['por-revisar', 'por-subir', 'subida'];
const HISTORICAS = ['enviada', 'respondio', 'interesado', 'vendida', 'no-interesa'];
const idx = (etapa) => ETAPAS.indexOf(etapa);

function aprobadaVigente(p) {
  const a = p.sale && p.sale.aprobada;
  return !!a && (p.filesUpdatedAt || 0) <= (a.stamp || 0);
}
// ¿Tiene que mirarla el usuario? Nunca aprobada, o con archivos más nuevos que los que aprobó.
// Las «no interesa» no vuelven a la cola de revisión.
function necesitaRevision(p) {
  const s = p.sale || {};
  if (s.etapa === 'no-interesa') return false;
  return !aprobadaVigente(p);
}
// ¿Hay una versión con visto bueno que todavía no está publicada?
function pendientePublicar(p) {
  const s = p.sale || {};
  if (!aprobadaVigente(p) || s.etapa === 'no-interesa' || s.etapa === 'por-revisar') return false;
  if (s.etapa === 'por-subir') return true;
  if (s.aprobada.previa) return false; // lo que ya estaba subido o enviado antes del visto bueno se da por publicado
  return !s.publicada || (s.publicada.stamp || 0) < (s.aprobada.stamp || 0);
}
function vistoBueno(p) {
  const s = p.sale || {};
  const revisar = necesitaRevision(p);
  return {
    aprobada: aprobadaVigente(p),
    revisar,
    motivo: !revisar ? '' : s.aprobada ? 'cambios' : 'nueva',
    publicar: pendientePublicar(p),
  };
}
// El usuario da el visto bueno a la versión que tiene delante.
function aprobar(p, { hash = '', now = Date.now(), previa = false } = {}) {
  ensureSale(p);
  ensureHistoria(p);
  const s = p.sale;
  s.aprobada = { at: now, stamp: p.filesUpdatedAt || 0, ...(previa ? { previa: true } : {}), ...(hash ? { hash } : {}) };
  if (!previa) apuntaVb(p, now);
  if (s.etapa === 'por-revisar') {
    if (s.url) {
      // Ya tenía dirección publicada (venía en su ficha): no hay nada que subir.
      s.publicada = { at: now, stamp: s.aprobada.stamp, manual: true, ...(hash ? { hash } : {}) };
      setEtapa(p, 'subida', { now });
    } else setEtapa(p, 'por-subir', { now });
  }
  return s;
}
function quitarAprobacion(p, { now = Date.now() } = {}) {
  ensureSale(p);
  borraVb(p);
  const s = p.sale;
  s.aprobada = null;
  // Sin publicar todavía vuelve a «Por revisar»; si ya estaba publicada o enviada no retrocede de etapa.
  if (s.etapa === 'por-subir') setEtapa(p, 'por-revisar', { now });
  return s;
}
// Lo que ya estaba subido, enviado o cerrado antes de existir el visto bueno (o llega así en su ficha)
// se da por visto en la versión que tenga: no vuelve a «Por revisar» hasta que cambien sus archivos.
function aprobarPrevia(p, { hash = '', now = Date.now() } = {}) {
  ensureSale(p);
  if (p.sale.aprobada) return false;
  p.sale.aprobada = { at: now, stamp: p.filesUpdatedAt || 0, previa: true, ...(hash ? { hash } : {}) };
  return true;
}
// Llega una versión nueva de los archivos (ya con p.filesUpdatedAt y la huella nuevos). Si el contenido
// es idéntico al aprobado o al publicado, sus sellos se ponen al día; si no, la web necesita revisión.
function versionNueva(p, hash) {
  const s = p.sale;
  if (!s) return;
  const h = ensureHistoria(p);
  if (hash && hash !== h.hash) {
    if (h.hash || !h.versiones) h.versiones++; // si no se sabía cómo era la de antes, no se cuenta como distinta
    h.hash = hash;
  }
  const t = p.filesUpdatedAt || 0;
  for (const k of ['aprobada', 'publicada']) {
    const x = s[k];
    if (!x) continue;
    if (x.previa && !x.stamp) {
      x.stamp = t; // aprobada «de antes» en una web que aún no había traído sus archivos
      if (hash) x.hash = hash;
    } else if (hash && x.hash && x.hash === hash && (x.stamp || 0) < t) x.stamp = t;
  }
}

// Nombre de la web en Cloudflare (el del Worker): minúsculas, cifras y guiones, máx. 58.
function nombreProyecto(slug) {
  return (
    String(slug || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 58)
      .replace(/-+$/g, '') || 'web'
  );
}

function setEtapa(p, etapa, { respondio = false, now = Date.now() } = {}) {
  if (!ETAPAS.includes(etapa)) throw new Error('Etapa no válida');
  const s = p.sale;
  if (s.etapa === etapa) return;
  // Volver a «Por revisar» a mano es quitarle el visto bueno.
  if (etapa === 'por-revisar') {
    borraVb(p);
    s.aprobada = null;
  }
  s.etapa = etapa;
  s.fechas[etapa] = now;
  if (etapa !== 'no-interesa') delete s.descarte;
  // Si pasa a respondió / interesado / vendida después de haberse enviado, cuenta como respuesta.
  if (['respondio', 'interesado', 'vendida'].includes(etapa) && s.fechas.enviada && !s.fechas.respondio) s.fechas.respondio = now;
  if (etapa === 'no-interesa' && respondio && s.fechas.enviada && !s.fechas.respondio) s.fechas.respondio = now;
  if (etapa === 'interesado' && !s.fechas.interesado) s.fechas.interesado = now;
  const st = statusFor(etapa);
  if (p.status !== st) {
    p.status = st;
    p.statusAt = now;
  }
}

function cleanConfirmar(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const it of list.slice(0, 40)) {
    const t = str(it && typeof it === 'object' ? it.t : it, 400);
    if (t) out.push({ t, ok: !!(it && typeof it === 'object' && it.ok) });
  }
  return out;
}

// Vías que ya se han probado y no valen. Solo existe el campo cuando hay alguna.
function ponViasNo(s, list) {
  const l = CANALES.filter((v) => Array.isArray(list) && list.includes(v));
  if (l.length) s.viasNo = l;
  else delete s.viasNo;
}
function viasRepasadas(s, antes) {
  if (s.viasNo) ponViasNo(s, s.viasNo.filter((v) => !Object.entries(VIA_DE).some(([k, via]) => via === v && String(s[k] || '') !== String(antes[k] || ''))));
}

// Cambios hechos por el usuario desde la app.
function updateSale(p, patch) {
  ensureSale(p);
  const s = p.sale;
  if (!patch || typeof patch !== 'object') return s;
  // Antes de tocar nada: nada pasa a «Por subir», «Subida» ni «Enviada» sin visto bueno, y el visto bueno
  // solo se da viendo la web. Tampoco se da por subida a mano una versión que ha cambiado desde entonces.
  if ('etapa' in patch && ETAPAS.includes(patch.etapa) && patch.etapa !== s.etapa && ['por-subir', 'subida', 'enviada'].includes(patch.etapa) && !s.aprobada)
    throw new Error(`${p.name || 'Esta web'} aún no tiene tu visto bueno. Ábrela en la vista previa y dáselo antes de ${patch.etapa === 'enviada' ? 'enviarla' : 'subirla'}.`);
  if (!('etapa' in patch) && 'url' in patch && httpUrl(patch.url) && ['por-revisar', 'por-subir'].includes(s.etapa) && !aprobadaVigente(p))
    throw new Error(`${p.name || 'Esta web'} ${s.aprobada ? 'ha cambiado desde tu visto bueno' : 'aún no tiene tu visto bueno'}. Ábrela en la vista previa y dáselo antes de apuntar su dirección.`);
  const antes = { ...s };
  for (const k of TEXTOS) {
    if (!(k in patch)) continue;
    if (k === 'url') s.url = httpUrl(patch.url);
    else if (k === 'instagram') s.instagram = igHandle(patch.instagram);
    else if (k === 'facebook') s.facebook = fbPage(patch.facebook);
    else if (k === 'email') s.email = correoDe(patch.email);
    else s[k] = str(patch[k]);
  }
  if ('whatsapp' in patch) s.whatsapp = waNumber(patch.whatsapp);
  viasRepasadas(s, antes);
  if ('tipoTelefono' in patch) s.tipoTelefono = ['movil', 'fijo'].includes(patch.tipoTelefono) ? patch.tipoTelefono : '';
  if ('canal' in patch) {
    s.canal = CANALES.includes(patch.canal) ? patch.canal : '';
    ponViasNo(s, (s.viasNo || []).filter((v) => v !== s.canal)); // elegirla a mano es volver a darla por buena
  }
  if ('viasNo' in patch) ponViasNo(s, patch.viasNo);
  if ('prob' in patch) s.prob = prob01(patch.prob);
  if ('confirmar' in patch) s.confirmar = cleanConfirmar(patch.confirmar);
  if ('pueblo' in patch && puebloDe(s.pueblo)) s.pueblo = puebloDe(s.pueblo);

  if ('etapa' in patch) {
    setEtapa(p, patch.etapa, { respondio: !!patch.respondio });
    // De vuelta a antes de subir y sin dirección: ya no cuenta como subida a mano.
    if (['por-revisar', 'por-subir'].includes(s.etapa) && !s.url && s.publicada && s.publicada.manual) s.publicada = null;
  } else if ('url' in patch) {
    // Pegar la URL publicada es lo que la pasa a «subida» (si tiene visto bueno); quitarla la devuelve a «por subir».
    if (s.url && s.etapa === 'por-subir' && s.aprobada) {
      s.publicada = { at: Date.now(), stamp: s.aprobada.stamp || 0, manual: true, ...(s.aprobada.hash ? { hash: s.aprobada.hash } : {}) };
      setEtapa(p, 'subida');
    } else if (s.url && s.aprobada && idx(s.etapa) >= idx('subida')) {
      // Dirección puesta a mano en una web ya publicada («ya está subida»): se da por publicada la versión aprobada.
      // Si la dirección es la misma que publicó VITRINA, no cambia nada.
      if (!(s.publicada && !s.publicada.manual && s.publicada.url === s.url))
        s.publicada = { at: Date.now(), stamp: s.aprobada.stamp || 0, manual: true, ...(s.aprobada.hash ? { hash: s.aprobada.hash } : {}) };
    } else if (!s.url && s.etapa === 'subida') {
      s.publicada = null;
      setEtapa(p, s.aprobada ? 'por-subir' : 'por-revisar');
    }
  }
  if (patch.fechas && typeof patch.fechas === 'object') {
    for (const k of [...ETAPAS]) {
      if (!(k in patch.fechas)) continue;
      const v = patch.fechas[k];
      if (v == null || v === '') delete s.fechas[k];
      else if (isFinite(+v) && +v > 0) s.fechas[k] = Math.round(+v);
    }
  }
  if ('descarte' in patch) {
    const motivo = patch.descarte && patch.descarte.motivo;
    if (s.etapa === 'no-interesa' && DESCARTES.includes(motivo)) {
      s.descarte = { motivo, at: Math.round(+patch.descarte.at) || Date.now() };
      // No le llegó nada: ni cuenta como envío ni hay que recordárselo.
      delete s.fechas.enviada;
      delete s.fechas.respondio;
      delete s.avisar;
      s.recordadoAt = null;
    } else delete s.descarte;
  }
  // Campos de VITRINA 2. La versión anterior los conserva sin usarlos.
  if ('importe' in patch) {
    const n = importe(patch.importe);
    if (n == null) delete s.importe;
    else s.importe = n;
  }
  if ('avisar' in patch) {
    const a = patch.avisar;
    if (a && typeof a === 'object' && isFinite(+a.at) && +a.at > 0) s.avisar = { at: Math.round(+a.at), nota: str(a.nota, 300) };
    else delete s.avisar;
  }
  if ('diario' in patch) {
    const d = cleanDiario(patch.diario);
    if (d.length) s.diario = d;
    else delete s.diario;
  }
  if ('recordadoAt' in patch) s.recordadoAt = patch.recordadoAt && isFinite(+patch.recordadoAt) ? Math.round(+patch.recordadoAt) : null;
  return s;
}

// El menú de estado antiguo (pendiente / revisión / vendida) sigue funcionando.
function statusChanged(p, status) {
  ensureSale(p);
  const s = p.sale;
  if (status === 'vendida' && s.etapa !== 'vendida') {
    s.etapa = 'vendida';
    s.fechas.vendida = Date.now();
    if (s.fechas.enviada && !s.fechas.respondio) s.fechas.respondio = Date.now();
  } else if (status !== 'vendida' && s.etapa === 'vendida') {
    s.etapa = !s.aprobada ? 'por-revisar' : s.url ? 'subida' : 'por-subir';
  }
}

function settingsOf(data) {
  return { ...AJUSTES, ...(data.settings && typeof data.settings === 'object' ? data.settings : {}) };
}
function updateSettings(data, patch) {
  const cur = data.settings && typeof data.settings === 'object' ? data.settings : (data.settings = {});
  if (!patch || typeof patch !== 'object') return;
  if ('cloudflareUrl' in patch) {
    const u = str(patch.cloudflareUrl, 600);
    if (!u) delete cur.cloudflareUrl;
    else if (!/^https:\/\/[^\s]+$/i.test(u)) throw new Error('La dirección de Cloudflare tiene que empezar por https://');
    else cur.cloudflareUrl = u;
  }
  for (const k of ['plantillaMensaje', 'plantillaRecordatorio']) {
    if (!(k in patch)) continue;
    const t = str(patch[k], 3000);
    if (!t || t === AJUSTES[k]) delete cur[k];
    else cur[k] = t;
  }
  if ('tema' in patch) cur.tema = TEMAS.includes(patch.tema) ? patch.tema : 'auto';
  if ('calidad' in patch) cur.calidad = CALIDADES.includes(patch.calidad) ? patch.calidad : 'auto';
  if ('filtros' in patch) cur.filtros = cleanFiltros(patch.filtros);
  if ('whatsappModo' in patch) cur.whatsappModo = ['wa.me', 'web', 'app'].includes(patch.whatsappModo) ? patch.whatsappModo : 'wa.me';
  if ('autoEnviada' in patch) cur.autoEnviada = !!patch.autoEnviada;
  if ('diasSeguimiento' in patch) {
    const n = Math.round(+patch.diasSeguimiento);
    cur.diasSeguimiento = isFinite(n) ? Math.max(1, Math.min(30, n)) : 3;
  }
  if ('buzonDir' in patch) {
    const d = str(patch.buzonDir, 600);
    if (d) cur.buzonDir = d;
    else delete cur.buzonDir;
  }
  if ('cfAuto' in patch) {
    if (patch.cfAuto == null) delete cur.cfAuto;
    else cur.cfAuto = !!patch.cfAuto;
  }
  if ('cfCuentaId' in patch) {
    const id = str(patch.cfCuentaId, 80);
    if (id && !/^[A-Za-z0-9_-]{8,64}$/.test(id)) throw new Error('Ese identificador de cuenta no es válido');
    // Otra cuenta tiene otro subdominio workers.dev: se olvida el apuntado.
    if ((cur.cfCuentaId || '') !== id) delete cur.cfSubdominio;
    if (!id) delete cur.cfCuentaId;
    else cur.cfCuentaId = id;
  }
  if ('cfSubdominio' in patch) {
    const sub = str(patch.cfSubdominio, 80).toLowerCase();
    if (/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(sub)) cur.cfSubdominio = sub;
    else delete cur.cfSubdominio;
  }
  for (const k of ['cfWrangler', 'cfNode']) {
    if (!(k in patch)) continue;
    const d = str(patch[k], 600);
    if (d) cur[k] = d;
    else delete cur[k];
  }
}

// Texto del mensaje con las variables sustituidas.
function compose(p, kind, settings) {
  const s = p.sale || {};
  const tpl = kind === 'recordatorio' ? s.recordatorio || settings.plantillaRecordatorio : s.mensaje || settings.plantillaMensaje;
  return String(tpl || '')
    .split('{NEGOCIO}')
    .join(p.name || '')
    .split('{URL}')
    .join(s.url || '');
}

function whatsappLink(numero, texto, modo) {
  const n = waNumber(numero);
  if (!n) return '';
  const t = String(texto || '') ? 'text=' + encodeURIComponent(String(texto)) : ''; // sin texto: solo se abre su chat
  if (modo === 'web') return `https://web.whatsapp.com/send?phone=${n}${t && '&' + t}`;
  if (modo === 'app') return `whatsapp://send?phone=${n}${t && '&' + t}`;
  return `https://wa.me/${n}${t && '?' + t}`;
}

// Correo nuevo en Gmail con todo puesto. Windows no abre direcciones de más de unos 2.000 caracteres: si se pasa, el texto va aparte.
const asuntoDe = (p) => str((p.sale && p.sale.asunto) || `Una web para ${p.name || 'vuestro negocio'}`, 200);
function correoLink(p, texto) {
  const a = correoDe(p.sale && p.sale.email);
  if (!a) return { link: '', entero: false };
  const base = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(a)}&su=${encodeURIComponent(asuntoDe(p))}`;
  const link = `${base}&body=${encodeURIComponent(String(texto || ''))}`;
  return link.length <= 2000 ? { link, entero: true } : { link: base, entero: false };
}

module.exports = {
  ETAPAS,
  ANTES_DE_ENVIAR,
  HISTORICAS,
  DESCARTES,
  aprobadaVigente,
  necesitaRevision,
  pendientePublicar,
  vistoBueno,
  aprobar,
  quitarAprobacion,
  aprobarPrevia,
  versionNueva,
  nombreProyecto,
  CANALES,
  PUEBLOS,
  AJUSTES,
  norm,
  str,
  digits,
  waNumber,
  igHandle,
  fbPage,
  correoDe,
  correoLink,
  asuntoDe,
  viasRepasadas,
  httpUrl,
  prob01,
  puebloDe,
  defaultSale,
  ensureSale,
  ensureHistoria,
  setEtapa,
  cleanConfirmar,
  updateSale,
  statusChanged,
  statusFor,
  settingsOf,
  updateSettings,
  importe,
  cleanDiario,
  cleanFiltros,
  compose,
  whatsappLink,
};
