// Mejoras: lo que el usuario pide cambiar en una web (o en todas), con texto e imágenes.
// VITRINA lo deja escrito en el buzón y Claude lo aplica en una sesión. Contrato en disco:
//
//   <buzón>/_sistema/mejoras/<id>/pedido.json     solo lo escribe VITRINA
//       { id, creada, alcance: 'web' | 'todas', web: { carpeta, nombre, proyecto } | null, texto, imagenes: ['01.png', …], retirada }
//   <buzón>/_sistema/mejoras/<id>/01.png, 02.jpg…  las imágenes adjuntas, tal cual
//   <buzón>/_sistema/mejoras/<id>/respuesta.json  solo lo escribe Claude; VITRINA lo lee
//       { estado: 'en-curso' | 'aplicada' | 'no-aplicada' | 'duda', texto, webs: ['carpeta', …], cuando }
//
//   <id> = fecha-hora + carpeta de la web (o «todas») + 4 letras: 2026-12-03-1215-bushido-tattoo-k3fd
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX_IMAGENES = 12;
const MAX_BYTES = 15 * 1024 * 1024;
const MAX_TEXTO = 8000;
const ID = /^\d{4}-\d{2}-\d{2}-\d{4}-[a-z0-9-]{1,90}-[a-z0-9]{4}$/;
const IMAGEN = /^\d{2}\.(png|jpg|webp|gif)$/;
const ESTADOS = ['en-curso', 'aplicada', 'no-aplicada', 'duda'];

const dirDe = (buzon) => path.join(buzon, '_sistema', 'mejoras');
const txt = (v, max) =>
  v == null || typeof v === 'object'
    ? ''
    : String(v)
        .replace(/\u0000/g, '')
        .slice(0, max)
        .trim();
const limpio = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');

// Tipo de imagen por sus primeros bytes (no por el nombre): png, jpg, webp o gif. Otra cosa no entra.
function tipoImagen(buf) {
  if (!buf || buf.length < 12) return '';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.toString('latin1', 0, 4) === 'GIF8') return 'gif';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return '';
}

function escribirJson(file, data) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}
function leerJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
}

function nuevoId(carpeta, now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  const fecha = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}`;
  const letras = 'abcdefghjkmnpqrstuvwxyz23456789';
  let fin = '';
  for (const b of crypto.randomBytes(4)) fin += letras[b % letras.length];
  return `${fecha}-${limpio(carpeta) || 'web'}-${fin}`;
}

// Crea la carpeta de la petición con sus imágenes y, lo último, pedido.json (así nadie lee una petición a medias).
// pedido = { alcance, web: { carpeta, nombre, proyecto } | null, texto, imagenes: [Buffer | Uint8Array] }
function crear(buzon, pedido, { now = new Date() } = {}) {
  if (!buzon || !fs.existsSync(buzon)) throw new Error('No encuentro la carpeta del buzón: revísala en Ajustes');
  const alcance = pedido && pedido.alcance === 'todas' ? 'todas' : 'web';
  const texto = txt(pedido && pedido.texto, MAX_TEXTO);
  const bufs = (Array.isArray(pedido && pedido.imagenes) ? pedido.imagenes : []).map((b) => (Buffer.isBuffer(b) ? b : b && b.byteLength != null ? Buffer.from(b.buffer || b, b.byteOffset || 0, b.byteLength) : null));
  if (!texto && !bufs.length) throw new Error('Escribe qué quieres cambiar o adjunta una imagen');
  if (bufs.length > MAX_IMAGENES) throw new Error(`Como mucho ${MAX_IMAGENES} imágenes por petición`);
  const tipos = bufs.map((b, i) => {
    if (!b || !b.length) throw new Error(`La imagen ${i + 1} está vacía`);
    if (b.length > MAX_BYTES) throw new Error(`La imagen ${i + 1} pesa más de 15 MB`);
    const t = tipoImagen(b);
    if (!t) throw new Error(`La imagen ${i + 1} no es png, jpg, webp ni gif`);
    return t;
  });
  let web = null;
  if (alcance === 'web') {
    const w = (pedido && pedido.web) || {};
    const carpeta = txt(w.carpeta, 200);
    if (!carpeta || /[\\/]/.test(carpeta) || carpeta === '.' || carpeta === '..') throw new Error('No sé de qué web es esta mejora');
    web = { carpeta, nombre: txt(w.nombre, 200), proyecto: txt(w.proyecto, 80) };
  }
  const base = dirDe(buzon);
  fs.mkdirSync(base, { recursive: true });
  let id = '';
  let dir = '';
  for (let i = 0; i < 20; i++) {
    id = nuevoId(alcance === 'todas' ? 'todas' : web.carpeta, now);
    dir = path.join(base, id);
    if (!fs.existsSync(dir)) break;
  }
  fs.mkdirSync(dir);
  const nombres = [];
  try {
    bufs.forEach((b, i) => {
      const nombre = `${String(i + 1).padStart(2, '0')}.${tipos[i]}`;
      fs.writeFileSync(path.join(dir, nombre), b);
      nombres.push(nombre);
    });
    escribirJson(path.join(dir, 'pedido.json'), { id, creada: now.getTime(), alcance, web, texto, imagenes: nombres, retirada: false });
  } catch (e) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw e;
  }
  return { id, dir };
}

function leerUna(base, id) {
  if (!ID.test(id)) return null;
  const dir = path.join(base, id);
  let ped;
  try {
    ped = leerJson(path.join(dir, 'pedido.json'));
  } catch {
    return null; // aún sin pedido.json (se está escribiendo) o ilegible
  }
  if (!ped || typeof ped !== 'object' || Array.isArray(ped)) return null;
  const alcance = ped.alcance === 'todas' ? 'todas' : 'web';
  const w = ped.web && typeof ped.web === 'object' ? ped.web : null;
  const m = {
    id,
    dir,
    creada: isFinite(+ped.creada) && +ped.creada > 0 ? Math.round(+ped.creada) : 0,
    alcance,
    web: alcance === 'web' && w ? { carpeta: txt(w.carpeta, 200), nombre: txt(w.nombre, 200), proyecto: txt(w.proyecto, 80) } : null,
    texto: txt(ped.texto, MAX_TEXTO),
    imagenes: (Array.isArray(ped.imagenes) ? ped.imagenes : [])
      .map((n) => String(n))
      .filter((n) => IMAGEN.test(n) && fs.existsSync(path.join(dir, n)))
      .slice(0, MAX_IMAGENES),
    retirada: ped.retirada === true,
    respuesta: null,
    estado: 'pendiente',
  };
  try {
    const r = leerJson(path.join(dir, 'respuesta.json'));
    if (r && typeof r === 'object' && !Array.isArray(r) && ESTADOS.includes(r.estado)) {
      m.respuesta = {
        estado: r.estado,
        texto: txt(r.texto, MAX_TEXTO),
        webs: (Array.isArray(r.webs) ? r.webs : []).map((x) => txt(x, 200)).filter(Boolean).slice(0, 200),
        cuando: isFinite(+r.cuando) && +r.cuando > 0 ? Math.round(+r.cuando) : 0,
      };
    }
  } catch {}
  // Pendiente = sin respuesta (o «en curso») y sin retirar.
  m.estado = m.retirada ? 'retirada' : m.respuesta ? m.respuesta.estado : 'pendiente';
  m.pendiente = !m.retirada && (!m.respuesta || m.respuesta.estado === 'en-curso');
  return m;
}

// Todas las peticiones del buzón, la más nueva primero.
function listar(buzon) {
  const base = dirDe(buzon || '');
  let nombres = [];
  try {
    nombres = fs.readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return [];
  }
  return nombres
    .map((id) => leerUna(base, id))
    .filter(Boolean)
    .sort((a, b) => b.creada - a.creada || (a.id < b.id ? 1 : -1));
}

// Retirar una petición pendiente: pedido.json con "retirada": true (lo demás, igual).
function retirar(buzon, id, retirada = true) {
  if (!ID.test(String(id))) throw new Error('Petición no válida');
  const dir = path.join(dirDe(buzon), id);
  const file = path.join(dir, 'pedido.json');
  const ped = leerJson(file);
  const m = leerUna(dirDe(buzon), id);
  if (retirada && m && !m.pendiente) throw new Error('Esa petición ya tiene respuesta: no se puede retirar');
  ped.retirada = !!retirada;
  escribirJson(file, ped);
  return true;
}

function carpetaDe(buzon, id) {
  if (!ID.test(String(id))) throw new Error('Petición no válida');
  const dir = path.join(dirDe(buzon), id);
  if (!fs.existsSync(dir)) throw new Error('Esa petición ya no está en el buzón');
  return dir;
}

module.exports = { crear, listar, retirar, carpetaDe, dirDe, tipoImagen, nuevoId, MAX_IMAGENES, MAX_BYTES, ID };
