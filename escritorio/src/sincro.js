// Sincronización entre aparatos (ordenador y móviles) a través de un repositorio PRIVADO de GitHub.
//
// Todo sale de aquí cifrado (AES-GCM con una contraseña que GitHub no conoce). En el repositorio hay:
//   estado.bin   los datos: webs, ventas, ideas, ajustes comunes, mejoras (un solo archivo)
//   a/<nombre>   páginas, portadas, imágenes de mejoras y prospectos; el nombre depende del contenido
//
// Cada aparato recuerda la última versión común («base»). Al sincronizar compara base, lo de aquí y lo de
// allí, campo por campo: lo que cambia en un solo lado, vale; si el mismo dato cambia en los dos, vale lo último.
// estado.bin solo se sustituye si nadie lo ha cambiado mientras tanto; si no, se vuelve a empezar.
const fs = require('fs');
const path = require('path');
const V = require('./ventas');
const { walk } = require('./library');
const L = require('./limpia');
const mejoras = require('./mejoras');

const REPO = 'vitrina-datos';
const API = 'https://api.github.com';
const VUELTAS = 600000;
const TOPE = 45 * 1024 * 1024; // más grande no cabe por esta vía
const DIA = 86400000;
const NOMBRE = /^[0-9a-f]{40}$/;
const web = globalThis.crypto;

// ---------------------------------------------------------------- bytes
const te = new TextEncoder();
const td = new TextDecoder();
const une = (...l) => {
  const o = new Uint8Array(l.reduce((s, x) => s + x.length, 0));
  let i = 0;
  for (const x of l) {
    o.set(x, i);
    i += x.length;
  }
  return o;
};
const hex = (u) => [...u].map((x) => x.toString(16).padStart(2, '0')).join('');
function aB64(u) {
  let s = '';
  for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
  return btoa(s);
}
const deB64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
const pasa = async (u, flujo) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(flujo)).arrayBuffer());

// ---------------------------------------------------------------- comparar
const orden = (x) => (Array.isArray(x) ? x.map((v) => (v === undefined ? null : orden(v))) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).filter((k) => x[k] !== undefined).sort().map((k) => [k, orden(x[k])])) : x);
const can = (x) => (x === undefined ? '' : JSON.stringify(orden(x)));
const igual = (a, b) => a === b || can(a) === can(b);
const copia = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const vacio = () => ({ webs: {}, ideas: {}, ajustes: {}, contenido: {}, prospectos: null, mejoras: {}, ignoradas: [], bloqueados: [], marcas: {} });

// ---------------------------------------------------------------- mezclar
// De tres: si uno de los dos lados no ha cambiado, vale el otro.
const tres = (b, l, r, choque) => (igual(l, r) || igual(r, b) ? l : igual(l, b) ? r : choque(l, r));
function conjunto(b, l, r) {
  const B = new Map((b || []).map((x) => [can(x), x]));
  const LL = new Map((l || []).map((x) => [can(x), x]));
  const R = new Map((r || []).map((x) => [can(x), x]));
  return [...new Map([...R, ...LL])].filter(([k]) => !(B.has(k) && (!LL.has(k) || !R.has(k)))).map(([, x]) => x);
}
// Datos que van siempre juntos: mezclarlos por separado daría cosas imposibles.
const GRUPOS = [
  ['arch', 'grande', 'filesUpdatedAt', 'filesHash', 'originStamp', 'origin'],
  ['s.etapa', 's.fechas', 's.descarte', 's.recordadoAt', 'status', 'statusAt'],
  ['s.publicada', 's.url', 's.quitada'],
];
const EN_GRUPO = new Set(GRUPOS.flat());
function plana(p) {
  const { sale, historia, ...o } = p || {};
  for (const [k, v] of Object.entries(sale || {})) o['s.' + k] = v;
  return o;
}
function mezclaWeb(b, l, r, gana) {
  if (igual(l, r)) return l;
  const [B, A, R] = [plana(b), plana(l), plana(r)];
  const claves = [...new Set([...Object.keys(A), ...Object.keys(R)])];
  const out = { sale: {} };
  let deAqui = false;
  let deAlli = false;
  let archivosDe = l;
  for (const g of [...GRUPOS, ...claves.filter((k) => !EN_GRUPO.has(k)).map((k) => [k])]) {
    const saca = (x) => Object.fromEntries(g.filter((k) => x[k] !== undefined).map((k) => [k, x[k]]));
    const [vb, vl, vr] = [saca(B), saca(A), saca(R)];
    let v;
    if (g[0] === 's.diario') v = { 's.diario': conjunto(vb['s.diario'], vl['s.diario'], vr['s.diario']).sort((x, y) => x.at - y.at) };
    else
      v = tres(vb, vl, vr, (x, y) => {
        if (g[0] === 'arch' && (x.filesUpdatedAt || 0) !== (y.filesUpdatedAt || 0)) return (x.filesUpdatedAt || 0) > (y.filesUpdatedAt || 0) ? x : y;
        return gana(l, r) ? x : y;
      });
    if (v['s.diario'] && !v['s.diario'].length) delete v['s.diario'];
    if (!igual(v, vr)) deAqui = true;
    if (!igual(v, vl)) deAlli = true;
    if (g[0] === 'arch') archivosDe = igual(v, vr) ? r : l;
    for (const [k, x] of Object.entries(v)) {
      if (k.startsWith('s.')) out.sale[k.slice(2)] = x;
      else out[k] = x;
    }
  }
  const [hb, hl, hr] = [b && b.historia, l.historia, r.historia];
  if (hl && hr && !igual(hl, hr)) {
    const seg = hl.segundos == null && hr.segundos == null ? null : hb ? Math.max(0, (hl.segundos || 0) + (hr.segundos || 0) - (hb.segundos || 0)) : Math.max(hl.segundos || 0, hr.segundos || 0);
    out.historia = {
      ...(archivosDe.historia || hl),
      desde: Math.min(hl.desde || Infinity, hr.desde || Infinity),
      vb: conjunto(hb && hb.vb, hl.vb, hr.vb).sort((x, y) => x - y).slice(-50),
      versiones: Math.max(hl.versiones || 0, hr.versiones || 0),
      segundos: seg,
    };
    if (!isFinite(out.historia.desde)) delete out.historia.desde;
  } else if (hl || hr) out.historia = hl || hr;
  if (deAqui && deAlli) coherente(out);
  return out;
}
// Tras juntar cambios de los dos lados: nada queda «por subir» ni «subida» sin visto bueno.
function coherente(p) {
  const s = p.sale;
  if (!V.ANTES_DE_ENVIAR.includes(s.etapa)) return;
  let e = s.etapa;
  if (!s.aprobada) e = 'por-revisar';
  else if (e === 'por-revisar') e = V.aprobadaVigente(p) ? 'por-subir' : e;
  if (e === 'por-subir' && s.url && s.publicada) e = 'subida';
  if (e === 'subida' && !s.url) e = 'por-subir';
  if (e === s.etapa) return;
  s.etapa = e;
  s.fechas = { ...(s.fechas || {}) };
  if (!s.fechas[e]) s.fechas[e] = (e === 'subida' ? s.publicada.at : s.aprobada && s.aprobada.at) || p.createdAt || 1;
}
// Lo más reciente que se sabe de algo cuando no quedó apuntado cuándo se cambió.
function edad(x) {
  let m = 0;
  const ve = (v) => {
    if (typeof v === 'number') {
      if (v > 1.5e12 && v < 4e12 && v > m) m = v;
    } else if (v && typeof v === 'object') Object.values(v).forEach(ve);
  };
  ve(x);
  return m;
}
function mezclar(b0, l, r) {
  const b = b0 || vacio();
  const m = vacio();
  const claves = new Set([...Object.keys(l.marcas), ...Object.keys(r.marcas)]);
  for (const k of claves) m.marcas[k] = Math.max(l.marcas[k] || 0, r.marcas[k] || 0);
  // ¿Gana lo de aquí? Solo si se tocó después que lo de allí.
  const gana = (k, conEdad) => (x, y) => (l.marcas[k] || (conEdad ? edad(x) : 0)) > (r.marcas[k] || (conEdad ? edad(y) : 0));
  const fijo = (x) => {
    const { historia, port, ...o } = x;
    return o;
  };
  const registros = (que, letra, junta) => {
    for (const id of new Set([...Object.keys(l[que]), ...Object.keys(r[que])])) {
      const [B, A, R] = [b[que][id], l[que][id], r[que][id]];
      if (A && R) m[que][id] = junta(B, A, R, gana(letra + id, true));
      // Quitada en un lado: se quita, salvo que en el otro se haya tocado desde entonces.
      else if (!B || !igual(fijo(A || R), fijo(B))) m[que][id] = A || R;
    }
  };
  const campos = (B, A, R, g) => {
    const o = {};
    for (const k of new Set([...Object.keys(A), ...Object.keys(R)])) {
      const v = tres(B && B[k], A[k], R[k], (x, y) => (g(A, R) ? x : y));
      if (v !== undefined) o[k] = v;
    }
    return o;
  };
  registros('webs', 'w:', mezclaWeb);
  registros('ideas', 'i:', campos);
  registros('mejoras', 'm:', campos);
  m.ajustes = campos(b.ajustes, l.ajustes, r.ajustes, gana('ajustes'));
  m.contenido = campos(b.contenido, l.contenido, r.contenido, gana('contenido'));
  const pros = tres(b.prospectos, l.prospectos, r.prospectos, (x, y) => (!x ? y : !y ? x : gana('prospectos')(x, y) ? x : y));
  m.prospectos = pros || null;
  m.ignoradas = conjunto(b.ignoradas, l.ignoradas, r.ignoradas).sort();
  m.bloqueados = conjunto(b.bloqueados, l.bloqueados, r.bloqueados).sort();
  // Una idea que apuntaba a una web quitada, y las marcas de lo que ya no está.
  for (const [id, i] of Object.entries(m.ideas)) if (i.convertedTo && !m.webs[i.convertedTo]) m.ideas[id] = { ...i, convertedTo: null };
  for (const k of Object.keys(m.marcas)) {
    const q = { 'w:': 'webs', 'i:': 'ideas', 'm:': 'mejoras' }[k.slice(0, 2)];
    if (q && !m[q][k.slice(2)]) delete m.marcas[k];
  }
  return m;
}

// ---------------------------------------------------------------- lo que llega de fuera, limpio
const AJUSTES = ['plantillaMensaje', 'plantillaRecordatorio', 'autoEnviada', 'diasSeguimiento', 'filtros', 'cloudflareUrl'];
const nom = (x) => (NOMBRE.test(String(x || '')) ? String(x) : '');
function limpiaDoc(d) {
  if (!L.obj(d) || !L.obj(d.webs)) throw new Error('Los datos de la nube no se entienden. Actualiza VITRINA en este aparato.');
  const o = vacio();
  for (const [id, x] of Object.entries(d.webs)) {
    const p = L.limpiaWeb({ ...x, id });
    if (!p) throw new Fallo('error', 'Una web de la nube ha llegado dañada. No se ha tocado nada.');
    p.arch = nom(x.arch);
    if (x.grande === true) p.grande = true;
    else delete p.grande;
    p.port = nom(x.port);
    delete p.syncedAt;
    o.webs[id] = p;
  }
  for (const [id, x] of Object.entries(L.obj(d.ideas) ? d.ideas : {})) {
    const i = L.limpiaIdea({ ...x, id });
    if (!i) throw new Fallo('error', 'Una idea de la nube ha llegado dañada. No se ha tocado nada.');
    o.ideas[id] = i;
  }
  const t = {};
  const a = L.obj(d.ajustes) ? { ...d.ajustes } : {};
  if (a.cloudflareUrl && !/^https:\/\/\S+$/i.test(String(a.cloudflareUrl))) delete a.cloudflareUrl;
  V.updateSettings(t, Object.fromEntries(AJUSTES.filter((k) => k in a).map((k) => [k, a[k]])));
  o.ajustes = t.settings || {};
  for (const [k, v] of Object.entries(L.obj(d.contenido) ? d.contenido : {})) {
    if (['name', 'handle', 'bio', 'why'].includes(k)) o.contenido[k] = V.str(v, 1000);
    else if (/^c:[A-Za-z0-9_-]{1,64}$/.test(k)) o.contenido[k] = V.str(v, 5000);
  }
  o.prospectos = L.obj(d.prospectos) && nom(d.prospectos.arch) ? { arch: d.prospectos.arch } : null;
  for (const [id, x] of Object.entries(L.obj(d.mejoras) ? d.mejoras : {})) {
    if (!mejoras.ID.test(id) || !L.obj(x) || !L.obj(x.ped)) throw new Fallo('error', 'Una mejora de la nube ha llegado dañada. No se ha tocado nada.');
    const imgs = {};
    for (const [n, h] of Object.entries(L.obj(x.imgs) ? x.imgs : {})) if (/^\d{2}\.(png|jpg|webp|gif)$/.test(n) && nom(h)) imgs[n] = h;
    o.mejoras[id] = { ped: { ...x.ped, id }, res: L.obj(x.res) ? x.res : null, imgs };
  }
  const textos = (l, n) => [...new Set((Array.isArray(l) ? l : []).map((x) => V.str(x, n)).filter(Boolean))].sort();
  o.ignoradas = textos(d.ignoradas, 600);
  o.bloqueados = textos(d.bloqueados, 80);
  const tope = Date.now() + DIA; // un reloj adelantado no puede ganar para siempre
  for (const [k, v] of Object.entries(L.obj(d.marcas) ? d.marcas : {})) if (isFinite(+v) && +v > 0) o.marcas[k] = Math.min(tope, Math.round(+v));
  return o;
}

class Fallo extends Error {
  constructor(tipo, msg) {
    super(msg);
    this.tipo = tipo;
  }
}
const CLAVE_MALA = 'GitHub no acepta esa clave: puede estar mal copiada, caducada o borrada.';

// ---------------------------------------------------------------- el motor
// casa = {
//   lib(), buzon() → carpeta o '', prospectos() → ruta o '',
//   leer(cual) / escribir(cual, texto|null): 'estado' y 'clave', los archivos propios de la sincronización
//   preparar(id, archivos) → función síncrona que los coloca; quitarWeb(p), hecho({ archivos, avisa }), cambia()
//   fetch, api, ocupada(id), guardado()
// }
class Sincro {
  constructor(casa) {
    this.casa = casa;
    this.api = casa.api || API;
    this.estado = 'bien';
    this.error = '';
    this.tipo = '';
    this.enMarcha = null;
    this.timer = null;
    this.espera = 0;
    this.recargar();
  }
  recargar() {
    const lee = (k) => {
      try {
        return JSON.parse(this.casa.leer(k)) || null;
      } catch {
        return null;
      }
    };
    this.est = lee('estado') || {};
    this.cla = lee('clave');
    if (!this.cla || !this.cla.token || !this.cla.llave) this.cla = null;
    this.llaves = null;
    this.vistos = null;
  }
  get activo() {
    return !!this.cla;
  }
  resumen() {
    return { activo: this.activo, estado: this.estado, error: this.error, tipo: this.tipo, cambio: this.est.cambio || 0, grandes: this.est.grandes || [], repo: this.cla ? this.cla.repo : '' };
  }
  pon(estado, error = '', tipo = '') {
    if (this.estado === estado && this.error === error) return;
    this.estado = estado;
    this.error = error;
    this.tipo = tipo;
    this.casa.cambia();
  }
  guardaEst() {
    this.casa.escribir('estado', JSON.stringify(this.est));
  }

  // ---------- cifrado
  async abreLlaves(raw) {
    const aes = await web.subtle.importKey('raw', raw.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
    const mac = await web.subtle.importKey('raw', raw.slice(32, 64), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return { aes, mac };
  }
  async derivar(clave, sal) {
    const k = await web.subtle.importKey('raw', te.encode(clave.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await web.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: VUELTAS }, k, 512));
  }
  async cierra(u, para) {
    const iv = web.getRandomValues(new Uint8Array(12));
    const c = await web.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(para) }, this.llaves.aes, await pasa(u, new CompressionStream('gzip')));
    return une(iv, new Uint8Array(c));
  }
  async abre(u, para, ll = this.llaves) {
    const c = await web.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12), additionalData: te.encode(para) }, ll.aes, u.slice(12));
    return pasa(new Uint8Array(c), new DecompressionStream('gzip'));
  }
  async nombreDe(u) {
    return hex(new Uint8Array(await web.subtle.sign('HMAC', this.llaves.mac, u))).slice(0, 40);
  }

  // ---------- GitHub
  async pide(ruta, { metodo = 'GET', cuerpo, etag, crudo, ms = 40000, token = this.cla && this.cla.token } = {}) {
    const ab = new AbortController();
    const t = setTimeout(() => ab.abort(), ms);
    let r;
    let u;
    try {
      r = await this.casa.fetch(this.api + ruta, {
        method: metodo,
        cache: 'no-store',
        credentials: 'omit',
        signal: ab.signal,
        headers: {
          Authorization: 'Bearer ' + token,
          Accept: crudo ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          ...(etag ? { 'If-None-Match': etag } : {}),
          ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
      });
      u = new Uint8Array(await r.arrayBuffer());
    } catch {
      throw new Fallo('sin-red', 'Sin conexión: se pondrá al día cuando vuelva internet.');
    } finally {
      clearTimeout(t);
    }
    if (r.status === 401) throw new Fallo('clave', CLAVE_MALA);
    if (r.status === 429 || (r.status === 403 && (r.headers.get('retry-after') || r.headers.get('x-ratelimit-remaining') === '0'))) throw new Fallo('espera', 'GitHub pide esperar un poco. Se reintenta solo.');
    if (r.status === 403) throw new Fallo('clave', 'La clave de GitHub no tiene permiso para guardar: le falta «Contents: Read and write».');
    if (r.status >= 500) throw new Fallo('sin-red', 'GitHub no responde ahora. Se reintenta solo.');
    return { n: r.status, u, etag: r.headers.get('etag') || '', json: () => JSON.parse(td.decode(u)) };
  }
  ruta(x) {
    return `/repos/${this.cla.repo}/contents/${x}`;
  }
  async leeRemoto() {
    const r = await this.pide(this.ruta('estado.bin'), { crudo: true, etag: this.est.base ? this.est.etag : '' });
    if (r.n === 304) return { doc: this.est.base, sha: this.est.sha, serie: this.est.serie };
    if (r.n === 404) return null;
    if (r.n !== 200) throw new Fallo('error', `GitHub ha contestado algo raro (${r.n}). Se reintenta solo.`);
    const x = await this.abreEstado(r.u, this.llaves);
    // GitHub a veces enseña un momento la versión anterior: no es un cambio, se espera a la buena.
    if (this.est.base && x.serie < (this.est.serie || 0)) throw new Fallo('espera', 'GitHub aún no enseña lo último. Se reintenta solo.');
    const cab = te.encode(`blob ${r.u.length}\0`);
    const sha = hex(new Uint8Array(await web.subtle.digest('SHA-1', une(cab, r.u))));
    if (this.est.base && x.serie === this.est.serie) {
      Object.assign(this.est, { etag: r.etag, sha });
      return { doc: this.est.base, sha, serie: x.serie };
    }
    return { doc: limpiaDoc(x.doc), sha, serie: x.serie, etag: r.etag };
  }
  // estado.bin = «VTR1» + sal (16) + lo cifrado
  async abreEstado(u, ll) {
    if (td.decode(u.slice(0, 4)) !== 'VTR1') throw new Fallo('version', 'Los datos de la nube son de otra versión. Actualiza VITRINA en este aparato.');
    let t;
    try {
      t = await this.abre(u.slice(20), 'estado', ll);
    } catch {
      throw new Fallo('contrasena', 'Esa contraseña no es la de la sincronización.');
    }
    return JSON.parse(td.decode(t));
  }
  async sube(nombre, u) {
    const c = await this.cierra(u, nombre);
    const r = await this.pide(this.ruta('a/' + nombre), { metodo: 'PUT', cuerpo: { message: 'datos', content: aB64(c) }, ms: 240000 });
    if (r.n === 422) return; // ya estaba
    if (r.n === 409) throw new Fallo('otra-vez', 'Otro aparato está guardando a la vez.');
    if (r.n !== 200 && r.n !== 201) throw new Fallo('error', `No se ha podido subir (${r.n}). Se reintenta solo.`);
  }
  async baja(nombre) {
    const r = await this.pide(this.ruta('a/' + nombre), { crudo: true, ms: 240000 });
    if (r.n !== 200) throw new Fallo('espera', 'Falta por llegar algo de otro aparato. Se reintenta solo.');
    const u = await this.abre(r.u, nombre);
    if ((await this.nombreDe(u)) !== nombre) throw new Fallo('error', 'Ha llegado un archivo dañado. Se reintenta solo.');
    return u;
  }

  // ---------- lo de este aparato
  // Una web entera en un solo paquete: lista de archivos y, detrás, su contenido.
  async empaqueta(id) {
    const lib = this.casa.lib();
    const l = walk(lib.webDir(id)).sort((a, b) => (a.rel < b.rel ? -1 : 1));
    if (l.reduce((s, f) => s + f.size, 0) > TOPE) return null;
    const cuerpos = [];
    for (const f of l) cuerpos.push(await fs.promises.readFile(f.abs));
    const cab = te.encode(JSON.stringify(l.map((f, i) => [f.rel, cuerpos[i].length])));
    return une(new Uint8Array(new Uint32Array([cab.length]).buffer), cab, ...cuerpos);
  }
  static abrePaquete(u) {
    const n = new DataView(u.buffer, u.byteOffset).getUint32(0, true);
    let i = 4 + n;
    const out = [];
    for (const [rel, tam] of JSON.parse(td.decode(u.slice(4, i)))) {
      const partes = String(rel).split('/');
      if (partes.some((x) => !x || x === '.' || x === '..' || /[\\:\0]/.test(x))) throw new Fallo('error', 'Una web trae nombres de archivo que no valen.');
      out.push({ rel, datos: u.slice(i, i + tam) });
      i += tam;
    }
    if (i !== u.length || !out.some((f) => f.rel.toLowerCase() === 'index.html')) throw new Fallo('error', 'Una web ha llegado a medias. Se reintenta solo.');
    return out;
  }
  selloWeb(p) {
    return `${p.filesUpdatedAt || 0}|${p.filesHash || ''}`;
  }
  // Nombre (según su contenido) de cada página, portada, imagen y prospectos. Solo se vuelve a leer lo que cambia.
  async huellas() {
    const lib = this.casa.lib();
    const h = (this.est.huellas ||= {});
    const grandes = [];
    for (const p of [...lib.data.projects]) {
      const d = lib.disco(p);
      const sw = this.selloWeb(p);
      const kw = 'w:' + p.id;
      if (d.hasFiles && (!h[kw] || h[kw][0] !== sw)) {
        if (this.casa.ocupada && this.casa.ocupada(p.id)) throw new Fallo('otra-vez', 'Se está copiando una web.');
        const u = await this.empaqueta(p.id).catch(() => {
          throw new Fallo('otra-vez', 'Se está copiando una web.');
        });
        if (this.selloWeb(p) !== sw) throw new Fallo('otra-vez', 'Se está copiando una web.');
        h[kw] = u ? [sw, await this.nombreDe(u)] : [sw, await this.nombreDe(te.encode(`grande ${p.id} ${sw}`)), 1];
      }
      if (d.hasFiles && h[kw][2]) grandes.push(p.name);
      const kp = 'p:' + p.id;
      if (d.cover && (!h[kp] || h[kp][0] !== d.cover)) h[kp] = [d.cover, await this.nombreDe(new Uint8Array(await fs.promises.readFile(lib.coverPath(p.id))))];
    }
    for (const m of mejoras.listar(this.casa.buzon())) for (const n of m.imagenes) h[`m:${m.id}/${n}`] ||= [1, await this.nombreDe(new Uint8Array(await fs.promises.readFile(path.join(m.dir, n))))];
    const f = this.casa.prospectos();
    const s = f && this.selloArchivo(f);
    if (s && (!h.pros || h.pros[0] !== s)) {
      const u = await this.leePros(f).catch(() => null); // a medias no se manda
      if (u) {
        const n = await this.nombreDe(u);
        if (!h.pros || h.pros[1] !== n) (this.est.marcas ||= {}).prospectos = Math.round(+s.split('|')[0]);
        h.pros = [s, n];
      }
    }
    this.est.grandes = grandes;
  }
  // Siempre escritos igual: el mismo estudio con otros espacios no es un cambio.
  async leePros(f) {
    return te.encode(JSON.stringify(orden(JSON.parse(td.decode(await fs.promises.readFile(f)).replace(/^\uFEFF/, ''))), null, 1));
  }
  selloArchivo(f) {
    try {
      const st = fs.statSync(f);
      return `${Math.round(st.mtimeMs)}|${st.size}`;
    } catch {
      return '';
    }
  }
  // Lo que hay aquí, con la misma forma que lo de la nube. «real» dice qué archivos están de verdad en este aparato.
  doc() {
    const lib = this.casa.lib();
    const h = this.est.huellas || {};
    const b = this.est.base || vacio();
    const o = vacio();
    const real = { arch: {}, port: {}, mejoras: {}, pros: '' };
    for (const p of lib.data.projects) {
      const d = lib.disco(p);
      const { syncedAt, ...x } = p;
      const B = b.webs[p.id];
      const mio = (k) => (h[k] ? h[k][1] : '');
      real.arch[p.id] = d.hasFiles ? mio('w:' + p.id) : '';
      real.port[p.id] = d.cover ? mio('p:' + p.id) : '';
      // Lo que falta aquí pero estaba en la última versión común no se ha borrado: se vuelve a bajar.
      const w = (o.webs[p.id] = { ...x, arch: real.arch[p.id] || (!d.hasFiles && B && B.arch) || '', port: real.port[p.id] || (B && B.port) || '' });
      if (d.hasFiles && h['w:' + p.id] && h['w:' + p.id][2]) w.grande = true;
      // Demasiado grande para mandarla: en los demás aparatos se quedan sus datos, sin la página.
      if (B && B.grande && this.selloWeb(p) === this.selloWeb(B)) Object.assign(w, { arch: B.arch, grande: true });
    }
    for (const i of lib.data.ideas) o.ideas[i.id] = i;
    const st = lib.data.settings || {};
    for (const k of AJUSTES) if (st[k] !== undefined) o.ajustes[k] = st[k];
    const c = lib.data.content;
    if (c && c.profile && c.profile.handle !== 'tu_usuario') {
      for (const k of ['name', 'handle', 'bio', 'why']) if (c.profile[k] !== undefined) o.contenido[k] = c.profile[k];
      for (const p of c.posts || []) o.contenido['c:' + p.id] = p.caption || '';
    }
    for (const [k, v] of Object.entries(b.contenido)) if (!(k in o.contenido)) o.contenido[k] = v;
    for (const { dir, respuesta, estado, pendiente, ...ped } of mejoras.listar(this.casa.buzon())) {
      const imgs = {};
      for (const n of ped.imagenes) if (h[`m:${ped.id}/${n}`]) imgs[n] = h[`m:${ped.id}/${n}`][1];
      real.mejoras[ped.id] = o.mejoras[ped.id] = { ped, res: respuesta, imgs };
    }
    for (const [id, x] of Object.entries(b.mejoras)) if (!o.mejoras[id]) o.mejoras[id] = x;
    const f = this.casa.prospectos();
    if (f && h.pros && this.selloArchivo(f)) real.pros = h.pros[1];
    o.prospectos = real.pros ? { arch: real.pros } : b.prospectos;
    o.ignoradas = [...((lib.data.buzon && lib.data.buzon.ignoradas) || [])].sort();
    o.bloqueados = [...(lib.data.cfBloqueados || [])].sort();
    o.marcas = { ...(this.est.marcas || {}) };
    return { doc: copia(o), real };
  }
  // Apunta cuándo se ha tocado cada cosa: decide quién gana si el mismo dato cambia en dos aparatos.
  marca() {
    if (!this.activo) return;
    const { doc } = this.doc();
    const v = new Map();
    for (const [q, l] of [['webs', 'w:'], ['ideas', 'i:'], ['mejoras', 'm:']])
      for (const [id, x] of Object.entries(doc[q])) {
        const { historia, port, arch, grande, ...y } = x;
        v.set(l + id, can(y));
      }
    for (const k of ['ajustes', 'contenido']) v.set(k, can(doc[k]));
    if (this.vistos) for (const [k, x] of v) if (this.vistos.get(k) !== x) (this.est.marcas ||= {})[k] = Date.now();
    this.vistos = v;
  }
  // Lo llama la biblioteca cada vez que guarda.
  tocado() {
    if (!this.activo || this.aplicando) return;
    this.marca();
    this.pronto();
  }
  pronto(ms = 2500) {
    if (!this.activo) return;
    this.pendiente = true;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.ya().catch(() => {}), ms);
  }

  // ---------- conectar
  async conectar({ token, clave }) {
    token = String(token || '').trim();
    clave = String(clave || '').trim();
    if (!/^[A-Za-z0-9_]{20,300}$/.test(token)) throw new Error('Esa clave de GitHub no está entera. Cópiala otra vez: empieza por «github_pat_».');
    if (clave.length < 10) throw new Error('La contraseña tiene que tener al menos 10 letras o números.');
    await this.para();
    const yo = await this.pide('/user', { token });
    if (yo.n !== 200) throw new Error(CLAVE_MALA);
    const repo = `${yo.json().login}/${REPO}`;
    const r = await this.pide('/repos/' + repo, { token });
    if (r.n !== 200) throw new Error(`Esa clave no puede ver el repositorio «${REPO}». Revisa que lo hayas elegido al crearla.`);
    if (r.json().private !== true) throw new Error(`El repositorio «${REPO}» es público: cualquiera podría verlo. Ponlo en privado y vuelve a probar.`);
    const e = await this.pide(`/repos/${repo}/contents/estado.bin`, { token, crudo: true });
    if (e.n !== 200 && e.n !== 404) throw new Error('GitHub no deja leer el repositorio con esa clave.');
    const sal = e.n === 200 ? e.u.slice(4, 20) : web.getRandomValues(new Uint8Array(16));
    const llave = await this.derivar(clave, sal);
    if (e.n === 200) await this.abreEstado(e.u, await this.abreLlaves(llave)); // contraseña buena, o error
    const lib = this.casa.lib();
    if (fs.existsSync(lib.file)) fs.copyFileSync(lib.file, path.join(lib.root, 'vitrina.antes-de-sincronizar.json'));
    this.cla = { token, repo, llave: aB64(llave), sal: aB64(sal) };
    this.est = { marcas: {}, n: 0, tag: hex(web.getRandomValues(new Uint8Array(6))) };
    this.llaves = null;
    this.vistos = null;
    const antes = lib.data.projects.length;
    try {
      await this.ya({ manual: true, primera: true });
    } catch (x) {
      this.cla = null;
      this.est = {};
      this.casa.escribir('clave', null);
      this.casa.escribir('estado', null);
      this.pon('bien');
      throw x;
    }
    this.casa.escribir('clave', JSON.stringify(this.cla));
    await this.casa.guardado();
    this.casa.cambia();
    return { webs: this.casa.lib().data.projects.length, antes, nueva: e.n === 404 };
  }
  async para() {
    clearTimeout(this.timer);
    if (this.enMarcha) await this.enMarcha.catch(() => {});
  }
  async quitar() {
    await this.para();
    this.cla = null;
    this.est = {};
    this.llaves = null;
    this.pendiente = false;
    delete this.casa.lib().data.sincro;
    this.casa.lib().save();
    this.casa.escribir('clave', null);
    this.casa.escribir('estado', null);
    await this.casa.guardado();
    this.estado = '';
    this.pon('bien');
  }

  // ---------- una pasada
  ya(o = {}) {
    if (!this.activo) return Promise.resolve(false);
    if (this.enMarcha) {
      this.otra = true;
      return this.enMarcha;
    }
    if (!o.manual && this.espera > Date.now()) return Promise.resolve(false);
    clearTimeout(this.timer);
    this.enMarcha = this.pasada(o).finally(() => {
      this.enMarcha = null;
      if (this.otra) {
        this.otra = false;
        this.pronto(1500);
      }
    });
    return this.enMarcha;
  }
  async pasada(o) {
    try {
      this.llaves ||= await this.abreLlaves(deB64(this.cla.llave));
      let hubo = false;
      for (let i = 0; ; i++) {
        try {
          hubo = await this.vuelta(o);
          break;
        } catch (e) {
          if (e.tipo !== 'otra-vez' || i >= 6) throw e;
          await new Promise((r) => setTimeout(r, 250 * (i + 1) + Math.random() * 500));
        }
      }
      this.fallos = 0;
      this.espera = 0;
      this.ultima = Date.now();
      this.pon('bien');
      return hubo;
    } catch (e) {
      const tipo = e.tipo || 'error';
      if (!e.tipo) console.error('sincro', e);
      this.fallos = (this.fallos || 0) + 1;
      // Clave o contraseña mala: no se insiste cada minuto. Lo demás se reintenta cada vez más despacio.
      this.espera = Date.now() + (tipo === 'clave' ? 30 * 60000 : Math.min(10 * 60000, 5000 * 2 ** this.fallos));
      if (tipo === 'sin-red') this.pon('sin-red', e.message, tipo);
      else if (tipo === 'espera' || tipo === 'otra-vez') {
        if (this.fallos > 4) this.pon('error', e.message, tipo);
      } else this.pon('error', e.tipo ? e.message : `No se ha podido sincronizar: ${e.message}`, tipo);
      throw e;
    }
  }
  async vuelta(o) {
    const lib = this.casa.lib();
    // La biblioteca no es la que se sincronizó (nueva, o recuperada de una copia): se junta desde cero, sin borrar nada.
    const s = lib.data.sincro;
    if (this.est.base && (!s || s.tag !== this.est.tag || s.n < this.est.n)) {
      this.est.base = null;
      this.est.etag = '';
    }
    const rem = await this.leeRemoto();
    if (!rem && !o.primera) throw new Fallo('error', 'No encuentro los datos en GitHub. ¿Se ha borrado el repositorio? Lo de este aparato sigue intacto.');
    this.reconoce(rem && rem.doc);
    this.marcaSiHaceFalta();
    const listos = new Map(); // lo ya bajado, por nombre
    let m;
    let real;
    for (let i = 0; ; i++) {
      if (i > 8) throw new Fallo('otra-vez', 'Se está cambiando a la vez.');
      await this.huellas();
      const l = this.doc();
      m = rem ? mezclar(this.est.base, l.doc, rem.doc) : l.doc;
      real = l.real;
      // Bajar lo que falta, antes de tocar nada.
      const quiero = [];
      for (const [id, p] of Object.entries(m.webs)) {
        if (p.arch && !p.grande && p.arch !== real.arch[id]) quiero.push(['web', p.arch, id]);
        if (p.port && p.port !== real.port[id]) quiero.push(['port', p.port, id]);
      }
      if (this.casa.buzon()) {
        for (const [id, x] of Object.entries(m.mejoras)) for (const [n, a] of Object.entries(x.imgs)) if (!real.mejoras[id] || !real.mejoras[id].imgs[n]) quiero.push(['img', a, id + '/' + n]);
        if (m.prospectos && m.prospectos.arch !== real.pros) quiero.push(['pros', m.prospectos.arch, '']);
      }
      const faltan = quiero.filter(([t, a, id]) => !listos.has(t + a + id));
      if (faltan.length) {
        this.pon('trabajando');
        for (const [t, a, id] of faltan) {
          const u = await this.baja(a);
          listos.set(t + a + id, t === 'web' ? await this.casa.preparar(id, Sincro.abrePaquete(u)) : u);
        }
        continue; // mientras se bajaba puede haber cambiado algo aquí: se vuelve a mirar
      }
      // Desde aquí hasta que queda guardado no se espera a nada.
      const falta = quiero.length || (this.casa.buzon() && Object.keys(m.mejoras).some((id) => !real.mejoras[id]));
      if (falta || !igual(l.doc, m)) this.aplica(m, l, listos);
      break;
    }
    if (rem) this.ancla(rem);
    const cambia = !rem || !igual(m, rem.doc);
    if (cambia) {
      const usados = Sincro.nombres(rem ? rem.doc : vacio());
      const subir = this.porSubir(m, usados);
      if (subir.length) this.pon('trabajando');
      for (const [a, lee] of subir) {
        const u = await lee();
        if (!u || (await this.nombreDe(u)) !== a) throw new Fallo('otra-vez', 'Una web ha cambiado mientras se subía.');
        await this.sube(a, u);
      }
      const serie = (rem ? rem.serie : 0) + 1;
      const cuerpo = une(te.encode('VTR1'), deB64(this.cla.sal), await this.cierra(te.encode(JSON.stringify({ v: 1, serie, doc: m })), 'estado'));
      const r = await this.pide(this.ruta('estado.bin'), { metodo: 'PUT', cuerpo: { message: 'datos', content: aB64(cuerpo), ...(rem ? { sha: rem.sha } : {}) }, ms: 120000 });
      if (r.n === 409 || r.n === 422) throw new Fallo('otra-vez', 'Otro aparato acaba de guardar.');
      if (r.n === 404) throw new Fallo('clave', 'La clave de GitHub no tiene permiso para guardar: le falta «Contents: Read and write».');
      if (r.n !== 200 && r.n !== 201) throw new Fallo('error', `No se ha podido guardar en GitHub (${r.n}). Se reintenta solo.`);
      this.ancla({ doc: m, sha: r.json().content.sha, serie, etag: '' });
    }
    this.pendiente = !igual(this.doc().doc, m);
    if (this.pendiente) this.pronto();
    this.guardaEst();
    await this.casa.guardado();
    await this.limpieza(m).catch(() => {});
    return cambia;
  }
  // Lo de la nube pasa a ser la última versión común. Primero queda guardada la biblioteca; después, esto.
  ancla(rem) {
    const lib = this.casa.lib();
    if (this.est.base && rem.serie === this.est.serie && lib.data.sincro) return;
    this.est.n = (this.est.n || 0) + 1;
    lib.data.sincro = { tag: this.est.tag, n: this.est.n };
    this.guarda(lib);
    Object.assign(this.est, { base: rem.doc, sha: rem.sha, serie: rem.serie, etag: rem.etag || '', cambio: Date.now() });
    this.guardaEst();
  }
  guarda(lib) {
    this.aplicando = true;
    try {
      lib.save();
    } finally {
      this.aplicando = false;
    }
  }
  marcaSiHaceFalta() {
    if (!this.vistos) this.marca();
  }
  // Al juntar por primera vez: la misma web puede estar en los dos sitios con distinto número. Se queda uno.
  reconoce(doc) {
    if (!doc || this.est.base) return;
    const lib = this.casa.lib();
    const carpeta = (p) => String(p.origin || (p.buzon && p.buzon.carpeta) || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop().toLowerCase();
    const aqui = new Set(lib.data.projects.map((p) => p.id));
    let hubo = false;
    for (const p of lib.data.projects) {
      if (doc.webs[p.id]) continue;
      const c = carpeta(p);
      const q = Object.values(doc.webs).find((x) => !aqui.has(x.id) && ((c && carpeta(x) === c) || (x.slug === p.slug && V.norm(x.name) === V.norm(p.name))));
      if (!q) continue;
      const viejo = p.id;
      for (const [de, a] of [[lib.webDir(viejo), lib.webDir(q.id)], [lib.coverPath(viejo), lib.coverPath(q.id)]]) if (fs.existsSync(de) && !fs.existsSync(a)) fs.renameSync(de, a);
      p.id = q.id;
      for (const i of lib.data.ideas) if (i.convertedTo === viejo) i.convertedTo = q.id;
      aqui.delete(viejo);
      aqui.add(q.id);
      lib.olvidarDisco();
      hubo = true;
    }
    if (hubo) {
      this.vistos = null;
      this.guarda(lib);
      this.casa.hecho({ archivos: [] });
    }
  }
  static nombres(d) {
    const s = new Set();
    for (const p of Object.values(d.webs)) for (const a of [p.arch, p.port]) if (a) s.add(a);
    for (const x of Object.values(d.mejoras)) for (const a of Object.values(x.imgs)) s.add(a);
    if (d.prospectos) s.add(d.prospectos.arch);
    return s;
  }
  porSubir(m, usados) {
    const lib = this.casa.lib();
    const out = new Map();
    const pon = (a, lee) => a && !usados.has(a) && !out.has(a) && out.set(a, lee);
    const bytes = async (f) => new Uint8Array(await fs.promises.readFile(f));
    for (const [id, p] of Object.entries(m.webs)) {
      if (!p.grande) pon(p.arch, () => this.empaqueta(id));
      pon(p.port, () => bytes(lib.coverPath(id)));
    }
    for (const [id, x] of Object.entries(m.mejoras)) for (const [n, a] of Object.entries(x.imgs)) pon(a, () => bytes(path.join(mejoras.dirDe(this.casa.buzon()), id, n)));
    if (m.prospectos) pon(m.prospectos.arch, () => this.leePros(this.casa.prospectos()));
    return [...out];
  }
  // Pone aquí el resultado. Los objetos de cada web se conservan: puede haber una publicación usándolos.
  aplica(m, l, listos) {
    const lib = this.casa.lib();
    const h = this.est.huellas;
    const buzon = this.casa.buzon();
    const archivos = [];
    this.aplicando = true;
    try {
      if (this.casa.copia) this.casa.copia();
      for (const p of [...lib.data.projects]) if (!m.webs[p.id]) this.casa.quitarWeb(p);
      for (const [id, x] of Object.entries(m.webs)) {
        const { arch, port, grande, ...nuevo } = copia(x);
        let p = lib.project(id);
        const pon = arch && !grande && arch !== l.real.arch[id] ? listos.get('web' + arch + id) : null;
        if (pon) {
          pon();
          archivos.push(id);
        }
        if (port && port !== l.real.port[id]) {
          fs.writeFileSync(lib.coverPath(id), listos.get('port' + port + id));
          lib.olvidarDisco(id);
          h['p:' + id] = [lib.disco({ id, origin: nuevo.origin }).cover, port];
        }
        if (!p) lib.data.projects.push((p = {}));
        const { sale = {}, ...resto } = nuevo;
        const venta = p.sale || {};
        const sync = p.syncedAt;
        for (const k of Object.keys(p)) if (!(k in nuevo)) delete p[k];
        Object.assign(p, resto);
        if (sync) p.syncedAt = sync;
        for (const k of Object.keys(venta)) if (!(k in sale)) delete venta[k];
        p.sale = Object.assign(venta, sale);
        V.ensureSale(p);
        lib.olvidarDisco(id);
        if (pon) h['w:' + id] = [this.selloWeb(p), arch];
        else if (h['w:' + id] && h['w:' + id][1] === arch) h['w:' + id][0] = this.selloWeb(p);
      }
      const ideas = new Map(lib.data.ideas.map((i) => [i.id, i]));
      const nuevas = Object.values(m.ideas).filter((i) => !ideas.has(i.id)).sort((a, b) => b.createdAt - a.createdAt);
      lib.data.ideas = [...nuevas.map(copia), ...lib.data.ideas.filter((i) => m.ideas[i.id]).map((i) => copia(m.ideas[i.id]))];
      if (!igual(m.ajustes, l.doc.ajustes)) {
        const st = (lib.data.settings ||= {});
        for (const k of AJUSTES) {
          if (m.ajustes[k] === undefined) delete st[k];
          else st[k] = copia(m.ajustes[k]);
        }
      }
      if (!igual(m.contenido, l.doc.contenido) && lib.data.content) {
        const c = lib.data.content;
        for (const k of ['name', 'handle', 'bio', 'why']) if (m.contenido[k] !== undefined) c.profile[k] = m.contenido[k];
        for (const p of c.posts || []) if (m.contenido['c:' + p.id] !== undefined) p.caption = m.contenido['c:' + p.id];
      }
      if (m.ignoradas.length || lib.data.buzon) (lib.data.buzon ||= {}).ignoradas = [...m.ignoradas];
      if (m.bloqueados.length || lib.data.cfBloqueados) lib.data.cfBloqueados = [...m.bloqueados];
      if (buzon) {
        const json = (f, x) => {
          fs.writeFileSync(f + '.tmp', JSON.stringify(x, null, 2), 'utf8');
          fs.renameSync(f + '.tmp', f);
        };
        for (const [id, x] of Object.entries(m.mejoras)) {
          const r = l.real.mejoras[id];
          if (r && igual(r, x)) continue;
          const dir = path.join(mejoras.dirDe(buzon), id);
          fs.mkdirSync(dir, { recursive: true });
          for (const [n, a] of Object.entries(x.imgs)) {
            if (r && r.imgs[n]) continue;
            fs.writeFileSync(path.join(dir, n), listos.get('img' + a + id + '/' + n));
            h[`m:${id}/${n}`] = [1, a];
          }
          if (!r || !igual(r.res, x.res)) {
            const f = path.join(dir, 'respuesta.json');
            if (x.res) json(f, x.res);
            else if (fs.existsSync(f)) fs.rmSync(f);
          }
          if (!r || !igual(r.ped, x.ped)) json(path.join(dir, 'pedido.json'), x.ped); // lo último: así nadie la lee a medias
        }
        if (m.prospectos && m.prospectos.arch !== l.real.pros) {
          const f = this.casa.prospectos() || path.join(buzon, '_sistema', 'prospectos.json');
          fs.mkdirSync(path.dirname(f), { recursive: true });
          if (this.casa.copia) this.casa.copia(f);
          fs.writeFileSync(f + '.tmp', listos.get('pros' + m.prospectos.arch));
          fs.renameSync(f + '.tmp', f);
          h.pros = [this.selloArchivo(f), m.prospectos.arch];
        }
      }
      this.est.marcas = { ...m.marcas };
      lib.save();
    } finally {
      this.aplicando = false;
    }
    this.vistos = null;
    this.marca();
    this.casa.hecho({ archivos });
  }
  // Una vez al día se borran del repositorio las páginas viejas que ya no usa nadie (tras verlas sobrar un día entero).
  async limpieza(m) {
    if (Date.now() - (this.est.limpieza || 0) < DIA) return;
    this.est.limpieza = Date.now();
    const r = await this.pide(this.ruta('a'));
    const usados = Sincro.nombres(m);
    const antes = this.est.sobran || {};
    const ahora = {};
    if (r.n === 200)
      for (const f of r.json()) {
        if (!NOMBRE.test(f.name) || usados.has(f.name)) continue;
        if (antes[f.name] && Date.now() - antes[f.name] > DIA) await this.pide(this.ruta('a/' + f.name), { metodo: 'DELETE', cuerpo: { message: 'datos', sha: f.sha } });
        else ahora[f.name] = antes[f.name] || Date.now();
      }
    this.est.sobran = ahora;
    this.guardaEst();
    await this.casa.guardado();
  }
}

module.exports = { Sincro, mezclar, vacio, igual, REPO };
