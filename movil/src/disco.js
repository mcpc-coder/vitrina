'use strict';
// Un «disco» dentro del teléfono: lo justo de fs, path, crypto, Buffer y adm-zip para que library.js,
// buzon.js, mejoras.js y compañía funcionen sin cambiar una línea.
//
// La lista de archivos vive en memoria y el contenido en IndexedDB. Lo que cambia una orden se guarda de
// una vez (una sola transacción): o entra todo o no entra nada.
const Disco = (() => {
  const BASE = 'vitrina';
  const VOLATIL = '/descargas'; // lo que hay aquí no se guarda
  let db = null;
  let nodos = new Map(); // ruta → { d: 1 } (carpeta) o { i: id, s: tamaño, m: fecha }
  const memo = new Map(); // id → bytes (textos pequeños, y lo que aún no se ha guardado)
  const sucios = new Set(); // rutas cambiadas
  const nuevos = new Set(); // contenidos sin guardar
  const sobran = new Set(); // contenidos que quizá ya no use nadie
  const apartados = new Set(); // contenidos guardados que aún no se han colocado
  let serie = 0;

  // ---------------------------------------------------------------- path
  const partes = (p) => {
    const o = [];
    for (const s of String(p).split('/')) {
      if (!s || s === '.') continue;
      if (s === '..') o.pop();
      else o.push(s);
    }
    return o;
  };
  const n = (p) => '/' + partes(p).join('/');
  const path = {
    sep: '/',
    join: (...a) => n(a.filter(Boolean).join('/')),
    resolve: (...a) => n(a.reduce((r, x) => (String(x).startsWith('/') ? x : r + '/' + x), '')),
    dirname: (p) => {
      const i = String(p).lastIndexOf('/');
      return i < 0 ? '.' : i === 0 ? '/' : String(p).slice(0, i);
    },
    basename: (p) => String(p).replace(/[\\/]+$/, '').split(/[\\/]/).pop(),
    extname: (p) => (String(p).match(/[^/](\.[^./]*)$/) || ['', ''])[1],
    relative: (a, b) => n(b).slice(n(a).length + 1),
  };
  path.posix = path;

  // ---------------------------------------------------------------- Buffer
  const te = new TextEncoder();
  const td = new TextDecoder();
  class Buffer extends Uint8Array {
    static from(x, off, len) {
      if (typeof x === 'string') return new Buffer(te.encode(x));
      if (x instanceof ArrayBuffer) return new Buffer(x, off, len);
      return new Buffer(x);
    }
    static alloc(k) {
      return new Buffer(k);
    }
    static isBuffer(b) {
      return b instanceof Buffer;
    }
    toString(enc = 'utf8', a = 0, b = this.length) {
      const t = Uint8Array.prototype.subarray.call(this, a, b);
      if (enc === 'hex') return [...t].map((x) => x.toString(16).padStart(2, '0')).join('');
      if (enc === 'latin1') return [...t].map((x) => String.fromCharCode(x)).join('');
      return td.decode(t);
    }
  }
  const bytes = (x) => (typeof x === 'string' ? te.encode(x) : x instanceof Uint8Array ? x : new Uint8Array(x));

  // ---------------------------------------------------------------- crypto (la misma huella que en Windows)
  class Sha1 {
    constructor() {
      this.h = new Int32Array([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0]);
      this.b = new Uint8Array(64);
      this.k = 0;
      this.n = 0;
      this.w = new Int32Array(80);
    }
    trozo(u, o) {
      const w = this.w;
      for (let i = 0; i < 16; i++, o += 4) w[i] = (u[o] << 24) | (u[o + 1] << 16) | (u[o + 2] << 8) | u[o + 3];
      for (let i = 16; i < 80; i++) {
        const x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16];
        w[i] = (x << 1) | (x >>> 31);
      }
      let [a, b, c, d, e] = this.h;
      for (let i = 0; i < 80; i++) {
        const f = i < 20 ? ((b & c) | (~b & d)) + 0x5a827999 : i < 40 ? (b ^ c ^ d) + 0x6ed9eba1 : i < 60 ? ((b & c) | (b & d) | (c & d)) + 0x8f1bbcdc : (b ^ c ^ d) + 0xca62c1d6;
        const t = (((a << 5) | (a >>> 27)) + f + e + w[i]) | 0;
        e = d;
        d = c;
        c = (b << 30) | (b >>> 2);
        b = a;
        a = t;
      }
      this.h[0] += a;
      this.h[1] += b;
      this.h[2] += c;
      this.h[3] += d;
      this.h[4] += e;
    }
    update(x) {
      const u = bytes(x);
      this.n += u.length;
      let o = 0;
      if (this.k) {
        const m = Math.min(64 - this.k, u.length);
        this.b.set(u.subarray(0, m), this.k);
        this.k += m;
        o = m;
        if (this.k < 64) return this;
        this.trozo(this.b, 0);
        this.k = 0;
      }
      for (; o + 64 <= u.length; o += 64) this.trozo(u, o);
      this.b.set(u.subarray(o));
      this.k = u.length - o;
      return this;
    }
    digest() {
      const total = this.n;
      const fin = new Uint8Array(((this.k < 56 ? 56 : 120) - this.k) + 8);
      fin[0] = 0x80;
      const v = new DataView(fin.buffer);
      v.setUint32(fin.length - 8, Math.floor(total / 536870912));
      v.setUint32(fin.length - 4, (total * 8) >>> 0);
      this.update(fin);
      return [...this.h].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
    }
  }
  const crypto = {
    randomBytes: (k) => self.crypto.getRandomValues(new Buffer(k)),
    createHash: () => new Sha1(),
  };

  // ---------------------------------------------------------------- fs
  const falla = (c, p) => Object.assign(new Error(`${c}: ${p}`), { code: c });
  const esTexto = (p) => /\.json$/i.test(p) && !/^\/biblioteca\/(webs|portadas|contenido)\//.test(p) && !/backup|ilegible|antes-de/.test(p);
  const nuevoId = () => Date.now().toString(36) + '-' + (++serie).toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  const toca = (p) => p.startsWith(VOLATIL) || sucios.add(p);
  function hazCarpeta(p) {
    for (let q = n(p); q !== '/' && !nodos.has(q); q = path.dirname(q)) {
      nodos.set(q, { d: 1 });
      toca(q);
    }
  }
  const dentro = (p) => {
    const pre = p + '/';
    return [...nodos.keys()].filter((k) => k.startsWith(pre));
  };
  function quita(p) {
    const x = nodos.get(p);
    if (!x) return;
    if (x.i) sobran.add(x.i);
    nodos.delete(p);
    toca(p);
  }
  const ficha = (x) => ({ size: x.s || 0, mtimeMs: x.m || 0, isFile: () => !x.d, isDirectory: () => !!x.d });
  const fs = {
    existsSync: (p) => nodos.has(n(p)) || n(p) === '/',
    statSync(p) {
      const x = nodos.get(n(p));
      if (!x) throw falla('ENOENT', p);
      return ficha(x);
    },
    mkdirSync: (p) => hazCarpeta(p),
    readdirSync(p, o) {
      const b = n(p);
      if (!nodos.has(b)) throw falla('ENOENT', p);
      const pre = b === '/' ? '/' : b + '/';
      const out = [];
      for (const [k, x] of nodos) {
        if (!k.startsWith(pre)) continue;
        const name = k.slice(pre.length);
        if (name.includes('/')) continue;
        out.push(o && o.withFileTypes ? { name, isFile: () => !x.d, isDirectory: () => !!x.d } : name);
      }
      return out;
    },
    readFileSync(p, enc) {
      const x = nodos.get(n(p));
      if (!x || x.d) throw falla('ENOENT', p);
      const u = memo.get(x.i);
      if (!u) throw falla('ENOTLOADED', p);
      return enc ? td.decode(u) : Buffer.from(u);
    },
    writeFileSync(p, x) {
      const r = n(p);
      const u = bytes(x);
      hazCarpeta(path.dirname(r));
      quita(r);
      const i = nuevoId();
      memo.set(i, u);
      if (!r.startsWith(VOLATIL)) nuevos.add(i);
      nodos.set(r, { i, s: u.length, m: Date.now() });
      toca(r);
    },
    renameSync(a, b) {
      const de = n(a);
      const x = nodos.get(de);
      if (!x) throw falla('ENOENT', a);
      const al = n(b);
      if (nodos.has(al)) fs.rmSync(al);
      hazCarpeta(path.dirname(al));
      for (const k of [de, ...dentro(de)]) {
        nodos.set(al + k.slice(de.length), nodos.get(k));
        nodos.delete(k);
        toca(k);
        toca(al + k.slice(de.length));
      }
    },
    copyFileSync(a, b) {
      const x = nodos.get(n(a));
      if (!x) throw falla('ENOENT', a);
      hazCarpeta(path.dirname(n(b)));
      quita(n(b));
      nodos.set(n(b), { ...x });
      toca(n(b));
    },
    rmSync(p) {
      const r = n(p);
      for (const k of dentro(r)) quita(k);
      quita(r);
    },
  };
  const leer = async (p) => {
    const x = nodos.get(n(p));
    if (!x || x.d) throw falla('ENOENT', p);
    const m = memo.get(x.i);
    if (m) return Buffer.from(m);
    const b = await pide(tienda('datos').get(x.i));
    if (!b) throw falla('EIO', p);
    return Buffer.from(b);
  };
  fs.promises = {
    readFile: leer,
    readdir: async (p, o) => fs.readdirSync(p, o),
    stat: async (p) => fs.statSync(p),
    access: async (p) => void fs.statSync(p),
    mkdir: async (p) => fs.mkdirSync(p),
    copyFile: async (a, b) => fs.copyFileSync(a, b),
    utimes: async () => {},
  };

  // ---------------------------------------------------------------- adm-zip
  class AdmZip {
    constructor(z) {
      this.z = z || [];
      this.fuera = [];
    }
    // Las entradas llegan ya abiertas y comprobadas: [{ nombre, datos }].
    getEntries() {
      return this.z.map((e) => ({ entryName: e.nombre, isDirectory: false, getData: () => e.datos }));
    }
    addLocalFile(p, d) {
      this.fuera.push({ nombre: (d ? d + '/' : '') + path.basename(p), datos: () => leer(p), mtime: fs.statSync(p).mtimeMs });
    }
    async writeZipPromise(out) {
      fs.writeFileSync(out, new Uint8Array(await (await Zip.crear(this.fuera)).arrayBuffer()));
    }
  }

  // ---------------------------------------------------------------- guardar de verdad
  const pide = (r) =>
    new Promise((ok, mal) => {
      r.onsuccess = () => ok(r.result);
      r.onerror = () => mal(r.error);
    });
  const tienda = (t) => db.transaction(t).objectStore(t);
  async function abrir() {
    db = await new Promise((ok, mal) => {
      const r = indexedDB.open(BASE, 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('nodos');
        r.result.createObjectStore('datos');
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => mal(r.error);
    });
    db.onversionchange = () => db.close();
    // El sistema puede cerrar la base de datos con la app en segundo plano: se vuelve a abrir al usarla.
    db.onclose = () => (db = null);
    return db;
  }
  const viva = async () => {
    if (db)
      try {
        db.transaction('nodos');
        return;
      } catch {}
    await abrir();
  };
  async function cargar() {
    await viva();
    const t = db.transaction('nodos').objectStore('nodos');
    const [ks, vs] = await Promise.all([pide(t.getAllKeys()), pide(t.getAll())]);
    nodos = new Map(ks.map((k, i) => [k, vs[i]]));
    memo.clear();
    sucios.clear();
    nuevos.clear();
    sobran.clear();
    const textos = [...nodos].filter(([p, x]) => !x.d && esTexto(p));
    const d = tienda('datos');
    await Promise.all(
      textos.map(async ([, x]) => {
        const b = await pide(d.get(x.i));
        if (b) memo.set(x.i, new Uint8Array(b));
      })
    );
  }
  // Contenidos que no usa nadie (una importación que se cortó a medias).
  async function barrer() {
    await viva();
    const usados = new Set([...nodos.values()].map((x) => x.i).filter(Boolean));
    const ks = await pide(tienda('datos').getAllKeys());
    const fuera = ks.filter((k) => !usados.has(k) && !apartados.has(k));
    if (fuera.length) await tx((_n, d) => fuera.forEach((k) => d.delete(k)));
  }
  const exacto = (u) => (u.byteOffset === 0 && u.byteLength === u.buffer.byteLength ? u.buffer : u.slice().buffer);
  function tx(fn) {
    return new Promise((ok, mal) => {
      let t;
      try {
        t = db.transaction(['nodos', 'datos'], 'readwrite', { durability: 'strict' });
      } catch (e) {
        return mal(e);
      }
      t.oncomplete = () => ok();
      t.onabort = () => mal(t.error || new Error('no se pudo guardar'));
      try {
        fn(t.objectStore('nodos'), t.objectStore('datos'));
      } catch (e) {
        try {
          t.abort();
        } catch {}
        mal(e);
      }
    });
  }
  let cola = Promise.resolve();
  const volcar = () => (cola = cola.catch(() => {}).then(_volcar));
  async function _volcar() {
    if (!sucios.size && !nuevos.size) return;
    await viva();
    const rutas = [...sucios];
    const ids = [...nuevos];
    const usados = new Set([...nodos.values()].map((x) => x.i).filter(Boolean));
    const fuera = [...sobran].filter((i) => !usados.has(i));
    sucios.clear();
    nuevos.clear();
    sobran.clear();
    await tx((nn, dd) => {
      for (const i of ids) if (usados.has(i)) dd.put(exacto(memo.get(i)), i);
      for (const i of fuera) dd.delete(i);
      for (const p of rutas) {
        const x = nodos.get(p);
        if (x) nn.put(x, p);
        else nn.delete(p);
      }
    });
    for (const i of fuera) memo.delete(i);
    const quedan = new Set([...nodos].filter(([p, x]) => x.i && (esTexto(p) || p.startsWith(VOLATIL))).map(([, x]) => x.i));
    for (const i of ids) if (!quedan.has(i)) memo.delete(i);
  }
  // Para traer una biblioteca grande sin llenar la memoria: primero se guardan los contenidos sueltos (aún
  // no los usa nadie) y al final se colocan todos a la vez con «colocar».
  async function apartar(lista) {
    await viva();
    const out = lista.map((x) => ({ ruta: n(x.ruta), nodo: { i: nuevoId(), s: x.datos.length, m: x.mtime || Date.now() }, datos: x.datos }));
    out.forEach((x) => apartados.add(x.nodo.i));
    await tx((_n, dd) => out.forEach((x) => dd.put(exacto(x.datos), x.nodo.i)));
    return out.map(({ ruta, nodo }) => ({ ruta, nodo }));
  }
  function colocar(lista) {
    for (const { ruta, nodo } of lista) {
      hazCarpeta(path.dirname(ruta));
      quita(ruta);
      nodos.set(ruta, nodo);
      toca(ruta);
    }
  }
  return { path, fs, crypto, Buffer, AdmZip, cargar, volcar, barrer, apartar, colocar, leer, archivos: (p) => dentro(n(p)).filter((k) => !nodos.get(k).d) };
})();

// Los módulos del escritorio, tal cual, se cargan con este «require».
const Modulos = {};
const cargados = {};
function pedir(m) {
  const k = m.replace(/^\.\//, '').replace(/\.js$/, '');
  const serie = { fs: Disco.fs, path: Disco.path, crypto: Disco.crypto, 'adm-zip': Disco.AdmZip };
  if (serie[k]) return serie[k];
  if (!cargados[k]) {
    if (!Modulos[k]) throw new Error('No está el módulo ' + k);
    const mod = { exports: {} };
    cargados[k] = mod;
    Modulos[k](mod, mod.exports, pedir, Disco.Buffer);
  }
  return cargados[k].exports;
}
