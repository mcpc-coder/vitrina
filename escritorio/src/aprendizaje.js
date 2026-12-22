// Lo que VITRINA aprende por dentro. Dos archivos en <buzón>/_sistema/aprendizaje, cada uno con un solo dueño:
//   resultados.json  lo escribe VITRINA: qué ha pasado con cada web. Sin teléfonos, mensajes ni notas.
//   criterio.json    lo escribe el taller: qué funciona mejor. VITRINA solo lo lee, y sin él todo va igual.
// Nada de esto se enseña como números internos: solo cambia el orden, los avisos y las frases de Estadísticas.
const fs = require('fs');
const path = require('path');
const V = require('./ventas');

const dirDe = (buzon) => path.join(buzon, '_sistema', 'aprendizaje');
const iso = (ms) => (typeof ms === 'number' && isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null);

// ---------------------------------------------------------------- resultados
// p: la web tal como está guardada. mejoras: las que el usuario ha pedido para ella ({ creada, retirada }).
// Lo que no se sabe va como null: nunca se deduce una fecha.
function fila(p, { carpeta = '', mejoras = [] } = {}) {
  const s = p.sale || {};
  const f = s.fechas || {};
  const h = p.historia || { vb: [], versiones: 0, completa: false, segundos: null };
  const real = s.aprobada && !s.aprobada.previa ? s.aprobada.at : null;
  const vb = [...new Set([...(h.vb || []), ...(real ? [real] : [])])].sort((a, b) => a - b);
  const ultimo = vb.length ? vb[vb.length - 1] : null;
  // Si la web ya tenía visto bueno antes de llevar esta cuenta, no se sabe si aquel fue el primero.
  const primero = h.completa && vb.length ? vb[0] : null;
  const pedidas = mejoras.filter((m) => m && !m.retirada);
  const descarte = s.etapa === 'no-interesa' && s.descarte ? s.descarte : null;
  let sinCambios = null;
  if (ultimo) {
    const antes = pedidas.filter((m) => m.creada && m.creada < (primero || ultimo)).length;
    // Sin peticiones antes del último tampoco las hubo antes del primero; con ellas, solo se sabe si se conoce el primero.
    sinCambios = !antes ? true : primero ? false : null;
  }
  return {
    carpeta: carpeta || p.slug || '',
    nombre: V.str(p.name, 160),
    sector: V.str(s.sector, 120),
    pueblo: V.puebloDe(s.pueblo) || V.str(s.pueblo, 80),
    zona: V.str(s.zona, 120),
    canal: s.canal || '',
    tipoTelefono: s.tipoTelefono || '',
    prob: typeof s.prob === 'number' ? s.prob : null,
    etapa: s.etapa || '',
    fechas: {
      llegada: iso(p.createdAt),
      primerVistoBueno: iso(primero),
      ultimoVistoBueno: iso(ultimo),
      publicada: iso(f.subida || (s.publicada && s.publicada.at)),
      enviada: iso(f.enviada),
      recordatorio: iso(s.recordadoAt),
      respondio: iso(f.respondio),
      interesado: iso(f.interesado),
      vendida: s.etapa === 'vendida' ? iso(f.vendida) : null,
      noInteresa: s.etapa === 'no-interesa' && !descarte ? iso(f['no-interesa']) : null,
      descartada: descarte ? iso(descarte.at) : null,
    },
    descarte: descarte ? descarte.motivo : null, // 'telefono': el número no valía, así que no dice nada de si la web gusta
    vistosBuenos: vb.length,
    versiones: h.versiones || 0,
    mejorasPedidas: pedidas.length,
    aprobadaSinCambios: sinCambios,
    segundosRevision: typeof h.segundos === 'number' ? Math.round(h.segundos) : null,
    importe: typeof s.importe === 'number' ? s.importe : null,
  };
}

const pausa = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// Escribe resultados.json: junta los cambios de unos segundos, y si al final todo sigue igual no escribe.
class Resultados {
  // buzon() → carpeta del buzón ('' = no escribir); calcular() → lista de filas
  constructor({ buzon, calcular, espera = 5000 }) {
    Object.assign(this, { buzon, calcular, espera, timer: null, escrito: null, file: '', listo: false });
  }
  // Hasta que no se ha leído todo lo del arranque (fichas, mejoras) no se escribe nada a medias.
  empezar() {
    this.listo = true;
    this.tocar();
  }
  tocar() {
    if (this.timer || !this.listo) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.escribir();
    }, this.espera);
  }
  // Al cerrar VITRINA: lo que quede por apuntar se apunta ya.
  cerrar() {
    if (!this.timer) return false;
    clearTimeout(this.timer);
    this.timer = null;
    return this.escribir();
  }
  escribir() {
    try {
      const b = this.buzon();
      if (!b || !fs.existsSync(path.join(b, '_sistema'))) return false;
      const file = path.join(dirDe(b), 'resultados.json');
      if (file !== this.file) {
        this.file = file;
        this.escrito = null;
        try {
          this.escrito = JSON.stringify(JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')).webs);
        } catch {}
      }
      const webs = this.calcular().sort((a, b2) => (a.carpeta < b2.carpeta ? -1 : a.carpeta > b2.carpeta ? 1 : 0));
      const firma = JSON.stringify(webs);
      if (firma === this.escrito && fs.existsSync(file)) return false;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify({ v: 1, actualizado: new Date().toISOString(), webs }, null, 1), 'utf8');
      // Si el taller lo está leyendo justo ahora, Windows no deja cambiarlo: se reintenta un momento.
      for (let i = 0; ; i++) {
        try {
          fs.renameSync(tmp, file);
          break;
        } catch (e) {
          if (i >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
          pausa(60);
        }
      }
      this.escrito = firma;
      return true;
    } catch (e) {
      // Apuntar resultados nunca puede estorbar al usuario: se intentará otra vez con el siguiente cambio.
      console.error('resultados', e.message);
      return false;
    }
  }
}

// ---------------------------------------------------------------- cuánto tiempo se mira cada web
// Cuenta solo con la web abierta en la vista previa, la ventana delante y alguien al otro lado
// (si nadie toca el ordenador en unos minutos, se deja de contar).
class Cronometro {
  constructor({ delante, quieto = () => 0, apuntar, ahora = Date.now, cada = 5000, maxQuieto = 180 }) {
    Object.assign(this, { delante, quieto, apuntar, ahora, cada, maxQuieto, id: null, t: 0, suma: 0, reloj: null, antes: false });
  }
  ver(id) {
    id = id || null;
    if (id === this.id) return;
    this.mide();
    clearInterval(this.reloj);
    this.reloj = null;
    const de = this.id;
    const s = this.suma;
    this.id = id;
    this.suma = 0;
    this.t = this.ahora();
    this.antes = this.mirando();
    if (id) {
      this.reloj = setInterval(() => this.mide(), this.cada);
    }
    if (de && s >= 1) this.apuntar(de, s);
  }
  mirando() {
    return !!this.id && !!this.delante() && this.quieto() < this.maxQuieto;
  }
  mide() {
    const t = this.ahora();
    const si = this.mirando();
    // Un tramo cuenta si se estaba mirando al empezar y al acabar. Un salto largo (el ordenador dormido) no cuenta entero.
    if (si && this.antes) this.suma += Math.max(0, Math.min((t - this.t) / 1000, (this.cada / 1000) * 2));
    this.antes = si;
    this.t = t;
  }
  cerrar() {
    this.ver(null);
  }
}

// ---------------------------------------------------------------- criterio
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
function grupos(v) {
  const out = {};
  for (const [k, g] of Object.entries(obj(v)).slice(0, 500)) {
    const factor = num(obj(g).factor);
    // Solo se usa lo que ya tiene datos de sobra detrás.
    if (g && g.fiable === true && factor > 0 && V.norm(k)) out[V.norm(k)] = Math.max(0.4, Math.min(2.5, factor));
  }
  return out;
}
// Lo que llega, limpio y acotado. Cualquier parte que falte o venga mal se queda vacía.
function limpiar(raw) {
  const r = obj(raw);
  const calidad = {};
  for (const [k, c] of Object.entries(obj(r.calidad)).slice(0, 4000)) {
    const x = obj(c);
    const nota = num(x.nota);
    calidad[k.toLowerCase()] = {
      nota: nota == null ? null : Math.max(0, Math.min(100, nota)),
      avisos: (Array.isArray(x.avisos) ? x.avisos : []).map((t) => V.str(t, 160)).filter(Boolean).slice(0, 4),
    };
  }
  return {
    sectores: grupos(r.sectores),
    zonas: grupos(r.zonas),
    canales: grupos(r.canales),
    calidad,
    hallazgos: (Array.isArray(r.hallazgos) ? r.hallazgos : [])
      .map((h) => ({ texto: V.str(obj(h).texto, 240), base: V.str(obj(h).base, 60), fiable: obj(h).fiable === true }))
      .filter((h) => h.texto && h.base) // sin saber de cuántos sale, no se enseña
      .slice(0, 12),
  };
}
let cache = { file: '', sello: '', data: null };
// → { data, cambia }. data es null si no hay criterio (o si nunca se ha podido leer).
function leerCriterio(buzon) {
  const file = path.join(dirDe(buzon), 'criterio.json');
  let sello = '';
  try {
    const st = fs.statSync(file);
    sello = `${st.mtimeMs}/${st.size}`;
  } catch {}
  if (cache.file === file && cache.sello === sello) return { data: cache.data, cambia: false };
  const antes = JSON.stringify(cache.data);
  let data = cache.file === file && sello ? cache.data : null; // a medio escribir: vale el último que se leyó bien
  if (sello) {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) data = limpiar(raw);
    } catch (e) {
      console.error('criterio', e.message);
    }
  }
  cache = { file, sello, data };
  return { data, cambia: JSON.stringify(data) !== antes };
}

// En qué orden conviene ver una web y qué le falta. null si el criterio no dice nada de ella.
function deWeb(c, { sale = {}, carpeta = '' }) {
  if (!c) return null;
  const s = sale;
  const f = (c.sectores[V.norm(s.sector)] || 1) * (c.zonas[V.norm(s.zona)] || c.zonas[V.norm(s.pueblo)] || 1) * (c.canales[V.norm(s.canal)] || 1);
  const q = c.calidad[String(carpeta).toLowerCase()] || null;
  const out = {};
  const valor = typeof s.prob === 'number' ? s.prob * Math.max(0.3, Math.min(3, f)) : null;
  const corto = (n) => Math.round(n * 1e4) / 1e4;
  if (valor != null && f !== 1) out.orden = corto(valor);
  // Para revisar, además, las mejor acabadas antes.
  if (q && q.nota != null) out.repaso = corto(valor != null ? valor * (0.6 + q.nota / 200) : q.nota / 1e4);
  if (q && q.avisos.length) out.faltas = q.avisos;
  return Object.keys(out).length ? out : null;
}

module.exports = { fila, Resultados, Cronometro, leerCriterio, limpiar, deWeb, dirDe };
