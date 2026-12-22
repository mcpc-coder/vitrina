// Buzón automático: lee las fichas de <buzón>/_sistema/fichas/*.json y crea o completa
// la tarjeta de cada web. Nunca duplica y nunca borra. También lee el estudio de prospectos.
const fs = require('fs');
const path = require('path');
const V = require('./ventas');

const normPath = (p) =>
  path
    .resolve(String(p))
    .replace(/[\\/]+$/, '')
    .toLowerCase();
const inside = (child, parent) => normPath(child).startsWith(normPath(parent) + path.sep);

function readJson(file) {
  const txt = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  return JSON.parse(txt);
}

// Fechas conocidas que puede traer una ficha, por etapa: «2026-12-01» o milisegundos.
function cleanFechas(f) {
  const out = {};
  const src = f.fechas && typeof f.fechas === 'object' && !Array.isArray(f.fechas) ? f.fechas : {};
  const put = (k, v) => {
    if (!V.ETAPAS.includes(k) || v == null || v === '') return;
    const t = typeof v === 'number' ? v : Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) + 'T12:00:00' : String(v));
    if (isFinite(t) && t > 1e12 && t < 4e12) out[k] = Math.round(t);
  };
  for (const k of Object.keys(src)) put(k, src[k]);
  if (f.enviadaEl && !out.enviada) put('enviada', f.enviadaEl);
  return out;
}

// Ficha tal como llega → valores limpios y acotados (lo que no venga queda vacío).
function cleanFicha(raw, fileBase) {
  const f = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const fotos = f.fotosAjenas;
  return {
    slug: V.str(f.slug, 80) || fileBase,
    carpeta: V.str(f.carpeta, 300) || V.str(f.slug, 80) || fileBase,
    nombre: V.str(f.nombre, 160),
    cliente: V.str(f.cliente, 240),
    descripcion: V.str(f.descripcion, 2000),
    notas: V.str(f.notas, 6000),
    pueblo: V.puebloDe(f.pueblo) || V.str(f.pueblo, 80),
    zona: V.str(f.zona, 120),
    sector: V.str(f.sector, 120),
    telefono: V.str(f.telefono, 40),
    tipoTelefono: ['movil', 'fijo'].includes(f.tipoTelefono) ? f.tipoTelefono : '',
    whatsapp: V.waNumber(f.whatsapp),
    instagram: V.igHandle(f.instagram),
    facebook: V.fbPage(f.facebook),
    email: V.correoDe(f.email),
    asunto: V.str(f.asunto, 200),
    canal: V.CANALES.includes(f.canal) ? f.canal : '',
    url: V.httpUrl(f.url),
    mensaje: V.str(f.mensaje, 3000),
    recordatorio: V.str(f.recordatorio, 3000),
    guionLlamada: V.str(f.guionLlamada, 3000),
    confirmar: (Array.isArray(f.confirmar) ? f.confirmar : [])
      .map((t) => V.str(t, 400))
      .filter(Boolean)
      .slice(0, 40),
    fotosAjenas: fotos === true ? 'Sí' : Array.isArray(fotos) ? fotos.map((t) => V.str(t, 300)).filter(Boolean).join('; ') : V.str(fotos === false ? '' : fotos, 2000),
    prob: V.prob01(f.prob),
    prospecto: V.str(f.prospecto, 160),
    etapa: V.ETAPAS.includes(f.etapa) ? f.etapa : '',
    fechas: cleanFechas(f),
  };
}

const TOP = { nombre: 'name', cliente: 'client', descripcion: 'description', notas: 'notes' };
const SALE = ['pueblo', 'zona', 'sector', 'telefono', 'tipoTelefono', 'whatsapp', 'instagram', 'facebook', 'email', 'asunto', 'canal', 'url', 'mensaje', 'recordatorio', 'guionLlamada', 'fotosAjenas', 'prob', 'prospecto'];

const empty = (v) => v == null || v === '' || (Array.isArray(v) && !v.length);
const eq = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '') || (empty(a) && empty(b));

// Aplica una ficha a una web. Sin ficha anterior: solo rellena lo que esté vacío.
// Con ficha anterior: actualiza solo los campos que cambian en la ficha y que el usuario no ha tocado
// (su valor sigue siendo el de la última ficha aplicada, o está vacío).
function applyFicha(p, c, { fresh = false, carpeta = '' } = {}) {
  V.ensureSale(p);
  const s = p.sale;
  const prev = !fresh && p.buzon && p.buzon.ficha ? p.buzon.ficha : null;
  let changed = false;
  // Web que ya estaba en VITRINA y recibe su PRIMERA ficha estando tal cual la dejó la migración
  // (por subir, sin dirección y sin más fechas): el usuario no ha tocado nada de su venta todavía.
  const intacta =
    !fresh && !prev && ['por-revisar', 'por-subir'].includes(s.etapa) && !s.url && !s.aprobada && Object.keys(s.fechas).every((k) => k === 'por-subir' || k === 'por-revisar');
  const decide = (cur, k) => {
    const nv = c[k];
    if (fresh) return !empty(nv);
    if (!prev) return empty(cur) && !empty(nv);
    if (eq(nv, prev[k])) return false;
    return eq(cur, prev[k]) || empty(cur);
  };
  for (const [fk, pk] of Object.entries(TOP)) {
    if (decide(p[pk], fk) && !eq(p[pk], c[fk])) {
      if (pk === 'name' && empty(c[fk])) continue; // una web nunca se queda sin nombre
      p[pk] = c[fk];
      changed = true;
    }
  }
  const antes = { ...s };
  for (const k of SALE) {
    // En una web intacta, el sector y el pueblo que dedujo la migración de la línea de cliente
    // ceden ante los de la ficha, que son los del estudio.
    const deMigracion = intacta && (k === 'sector' || k === 'pueblo') && !empty(c[k]);
    if ((decide(s[k], k) || deMigracion) && !eq(s[k], c[k])) {
      s[k] = c[k];
      changed = true;
    }
  }
  V.viasRepasadas(s, antes);
  // «Por confirmar»: se compara por los textos; las casillas ya marcadas se conservan.
  const curTexts = s.confirmar.map((x) => x.t);
  if (decide(curTexts, 'confirmar') && !eq(curTexts, c.confirmar)) {
    const done = new Set(s.confirmar.filter((x) => x.ok).map((x) => x.t));
    s.confirmar = c.confirmar.map((t) => ({ t, ok: done.has(t) }));
    changed = true;
  }
  // Etapa: solo si la ficha la trae, y nunca pisa lo que el usuario haya movido.
  // En una web intacta (ver arriba) se acepta la etapa que diga su primera ficha.
  // Una ficha solo puede contar lo que ya pasó (enviada, respondió, vendida, no interesa…): «por subir» y
  // «subida» no se aceptan, porque a esas etapas solo se llega con el visto bueno del usuario.
  let etapaDeFicha = false;
  if (c.etapa && c.etapa !== s.etapa && V.HISTORICAS.includes(c.etapa)) {
    const sinTocar = ['por-revisar', 'por-subir'].includes(s.etapa) && !s.aprobada;
    if (fresh || intacta || (prev && c.etapa !== (prev.etapa || '') && (s.etapa === (prev.etapa || '') || (!V.HISTORICAS.includes(prev.etapa) && sinTocar)))) {
      V.setEtapa(p, c.etapa);
      // Lo que llega ya enviado o cerrado se da por visto en la versión que tenga.
      V.aprobarPrevia(p);
      etapaDeFicha = true;
      changed = true;
    }
  }
  // Fechas conocidas (cuándo se envió, cuándo respondió): solo la primera vez y solo si la etapa vino de la ficha.
  if (etapaDeFicha && (fresh || intacta)) {
    for (const [k, t] of Object.entries(c.fechas || {})) {
      if (s.fechas[k] !== t) {
        s.fechas[k] = t;
        changed = true;
      }
    }
  }
  if (s.url && s.etapa === 'por-subir' && s.aprobada) {
    s.publicada = { at: Date.now(), stamp: s.aprobada.stamp || 0, manual: true, ...(s.aprobada.hash ? { hash: s.aprobada.hash } : {}) };
    V.setEtapa(p, 'subida');
    changed = true;
  }
  if (!p.buzon || !eq(p.buzon.ficha, c) || (carpeta && p.buzon.carpeta !== carpeta)) {
    p.buzon = { ...(p.buzon || {}), ficha: c, at: Date.now(), ...(carpeta ? { carpeta } : {}) };
    changed = true;
  }
  return changed;
}

// Recuerda de qué carpeta del buzón venía una web aunque luego se desvincule o se le pongan otros
// archivos (ZIP, plantilla): así su ficha no vuelve a crear otra tarjeta igual.
function recordar(p, origin, dir) {
  if (!p || !origin || !dir || !inside(origin, dir)) return;
  const carpeta = normPath(origin);
  if (!p.buzon || p.buzon.carpeta !== carpeta) p.buzon = { ...(p.buzon || {}), carpeta };
}
// Carpetas del buzón a las que corresponde una web: la enlazada ahora y la que se recordó.
const carpetasDe = (p) => [p.origin ? normPath(p.origin) : '', (p.buzon && p.buzon.carpeta) || ''].filter(Boolean);

// Fichas ya leídas, por archivo: solo se vuelven a leer las que cambian (son más de cien cada minuto).
const leidas = new Map();

function leerFichas(dir) {
  const fichasDir = path.join(dir, '_sistema', 'fichas');
  let names = [];
  try {
    names = fs.readdirSync(fichasDir).filter((n) => /\.json$/i.test(n));
  } catch {
    return { fichas: [], errores: [] };
  }
  const fichas = [];
  const errores = [];
  for (const n of names.sort()) {
    try {
      const f = path.join(fichasDir, n);
      const st = fs.statSync(f);
      const sello = st.mtimeMs + ':' + st.size;
      let l = leidas.get(f);
      if (!l || l.sello !== sello) {
        l = { sello, ficha: cleanFicha(readJson(f), n.replace(/\.json$/i, '')) };
        leidas.set(f, l);
      }
      const c = { ...l.ficha, confirmar: [...l.ficha.confirmar], fechas: { ...l.ficha.fechas } };
      const folder = path.resolve(dir, c.carpeta);
      if (!inside(folder, dir)) throw new Error('la carpeta queda fuera del buzón');
      fichas.push({ archivo: n, ficha: c, folder });
    } catch (e) {
      errores.push(`${n}: ${e.message}`);
    }
  }
  return { fichas, errores };
}

// Devuelve { nuevas: [id], actualizadas: [id], errores: [texto] }.
function importar(lib, dir) {
  const out = { nuevas: [], actualizadas: [], errores: [] };
  if (!dir || !fs.existsSync(dir)) return out;
  const { fichas, errores } = leerFichas(dir);
  out.errores = errores;
  const ignoradas = new Set(((lib.data.buzon && lib.data.buzon.ignoradas) || []).map((x) => String(x).toLowerCase()));
  const vistos = new Set();
  // Índice de webs por carpeta: con cien fichas y cien webs, buscarlas una a una son diez mil vueltas.
  const enlazadas = new Map();
  const recordadas = new Map();
  for (const p of lib.data.projects) {
    if (p.origin && !enlazadas.has(normPath(p.origin))) enlazadas.set(normPath(p.origin), p);
    for (const k of carpetasDe(p)) if (!recordadas.has(k)) recordadas.set(k, p);
  }
  for (const { ficha, folder } of fichas) {
    const key = normPath(folder);
    if (vistos.has(key)) continue;
    vistos.add(key);
    let hasIndex = false;
    try {
      hasIndex = fs.statSync(path.join(folder, 'index.html')).isFile();
    } catch {}
    if (!hasIndex) continue; // la web aún no ha llegado: se recogerá en la siguiente pasada
    const existing = enlazadas.get(key) || recordadas.get(key);
    if (existing) {
      if (applyFicha(existing, ficha, { carpeta: key })) out.actualizadas.push(existing.id);
      continue;
    }
    if (ignoradas.has(key)) continue; // El usuario la quitó a propósito
    const p = lib.createProject({
      name: ficha.nombre || path.basename(folder),
      client: ficha.cliente,
      description: ficha.descripcion,
      notes: ficha.notas,
      slug: ficha.slug,
      building: false,
      origin: folder,
    });
    applyFicha(p, ficha, { fresh: true, carpeta: key });
    if (!p.sale.fechas[p.sale.etapa]) p.sale.fechas[p.sale.etapa] = Date.now();
    out.nuevas.push(p.id);
  }
  return out;
}

// Una web quitada de VITRINA: se apunta su carpeta para que el buzón no la vuelva a meter sola.
function ignorar(lib, p, dir) {
  if (!p || !dir) return;
  for (const key of carpetasDe(p)) {
    if (!inside(key, dir)) continue;
    const b = (lib.data.buzon ||= {});
    const list = (b.ignoradas ||= []);
    if (!list.includes(key)) list.push(key);
  }
}

// ---------- estudio de prospectos ----------
let cache = { file: '', stamp: 0, data: null };
function leerProspectos(dir) {
  const candidates = [path.join(dir, '_sistema', 'prospectos.json'), path.join(dir, '_sistema', 'taller', 'prospeccion', 'hoja.json')];
  let file = '';
  let stamp = 0;
  for (const c of candidates) {
    try {
      const st = fs.statSync(c);
      if (st.isFile()) {
        file = c;
        stamp = Math.round(st.mtimeMs) + st.size;
        break;
      }
    } catch {}
  }
  if (!file) {
    const changed = cache.data !== null;
    cache = { file: '', stamp: 0, data: null };
    return { data: null, changed };
  }
  if (cache.file === file && cache.stamp === stamp) return { data: cache.data, changed: false };
  let data = cache.file === file ? cache.data : null;
  try {
    const raw = readJson(file);
    const list = Array.isArray(raw) ? raw : Array.isArray(raw.prospectos) ? raw.prospectos : [];
    data = {
      actualizado: V.str(raw.actualizado, 60),
      archivo: file,
      prospectos: list
        .filter((x) => x && typeof x === 'object' && V.str(x.negocio, 200))
        .slice(0, 4000)
        .map((x) => ({
          negocio: V.str(x.negocio, 200),
          sector: V.str(x.sector, 120),
          pueblo: V.puebloDe(x.pueblo) || V.str(x.pueblo, 80),
          zona: V.str(x.zona, 120),
          zonaCara: x.zonaCara === true,
          direccion: V.str(x.direccion, 240),
          telefono: V.str(x.telefono, 40),
          tipoTelefono: ['movil', 'fijo'].includes(x.tipoTelefono) ? x.tipoTelefono : '',
          nota: V.str(x.nota, 12),
          resenas: V.str(x.resenas, 12),
          web: V.str(x.web, 40),
          prioridad: V.str(x.prioridad, 4).toUpperCase(),
          estado: V.str(x.estado, 200),
          demo: V.str(x.demo, 40),
          gancho: V.str(x.gancho, 600),
          prob: V.prob01(x.prob),
          // Del taller, si vienen: cuánta seguridad hay de que no tiene web (0 a 3) y por qué merece la pena.
          ...(typeof x.sinWeb === 'number' && x.sinWeb >= 0 && x.sinWeb <= 3 ? { seguro: Math.round(x.sinWeb) } : {}),
          ...(V.str(x.porque, 300) ? { porque: V.str(x.porque, 300) } : {}),
        })),
    };
  } catch (e) {
    console.error('prospectos', e.message);
    // Si el archivo está a medias (lo están escribiendo), se conserva lo último leído.
    return { data: cache.data, changed: false };
  }
  cache = { file, stamp, data };
  return { data, changed: true };
}

module.exports = { importar, ignorar, recordar, carpetasDe, leerProspectos, leerFichas, cleanFicha, applyFicha, normPath, inside };
