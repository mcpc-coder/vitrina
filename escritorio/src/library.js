// Biblioteca de VITRINA: datos (webs e ideas), copias de cada web, sincronización
// con su carpeta de origen, importación y exportación a ZIP.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const AdmZip = require('adm-zip');
const ventas = require('./ventas');

const SKIP_DIRS = new Set(['.git', 'node_modules', '.claude', '__pycache__', '.vscode', '.idea']);
function skipFile(name) {
  return (
    /-test\.html?$/i.test(name) ||
    /\.bak$/i.test(name) ||
    /\.zip$/i.test(name) ||
    /\.antes[-.]/i.test(name) ||
    /^(\.DS_Store|Thumbs\.db|desktop\.ini)$/i.test(name) ||
    name.startsWith('~$')
  );
}

// Recorre una carpeta devolviendo los archivos que forman la web (sin pruebas ni copias).
function walk(dir, rel = '', out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const abs = path.join(dir, e.name);
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.nuevo-')) walk(abs, r, out);
    } else if (e.isFile() && !skipFile(e.name)) {
      const st = fs.statSync(abs);
      out.push({ abs, rel: r, size: st.size, mtimeMs: st.mtimeMs });
    }
  }
  return out;
}

function summary(dir) {
  const files = walk(dir);
  let newest = 0;
  let size = 0;
  for (const f of files) {
    if (f.mtimeMs > newest) newest = f.mtimeMs;
    size += f.size;
  }
  return { count: files.length, size, newest: Math.round(newest), hasIndex: files.some((f) => f.rel.toLowerCase() === 'index.html') };
}

// Lo mismo sin parar el programa mientras el disco contesta: es lo que se usa en la pasada de cada minuto.
async function summaryAsync(dir) {
  const out = { count: 0, size: 0, newest: 0, hasIndex: false };
  const mira = async (d, rel) => {
    let entries;
    try {
      entries = await fsp.readdir(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.nuevo-')) await mira(path.join(d, e.name), r);
      } else if (e.isFile() && !skipFile(e.name)) {
        const st = await fsp.stat(path.join(d, e.name));
        out.count++;
        out.size += st.size;
        if (st.mtimeMs > out.newest) out.newest = st.mtimeMs;
        if (r.toLowerCase() === 'index.html') out.hasIndex = true;
      }
    }
  };
  await mira(dir, '');
  out.newest = Math.round(out.newest);
  return out;
}

function rmrf(p) {
  fs.rmSync(p, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
}

function slugify(s) {
  return (
    String(s || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'web'
  );
}

const newId = () => crypto.randomBytes(5).toString('hex');
// Espera breve y síncrona (solo para reintentos de disco).
const pausa = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

class Library {
  constructor(root) {
    this.root = root;
    this.websDir = path.join(root, 'webs');
    this.coversDir = path.join(root, 'portadas');
    this.file = path.join(root, 'vitrina.json');
    fs.mkdirSync(this.websDir, { recursive: true });
    fs.mkdirSync(this.coversDir, { recursive: true });
    this.data = null;
    this._disco = new Map();
  }

  // ---------- datos ----------
  exists() {
    return fs.existsSync(this.file);
  }
  load() {
    const existed = fs.existsSync(this.file);
    // Leer con reintentos: un antivirus o una copia de seguridad pueden tener el archivo abierto un instante.
    // Si existe y aun así no se puede leer, se para aquí: nunca se empieza de cero encima de la biblioteca.
    let raw = null;
    if (existed) {
      let err = null;
      for (let i = 0; i < 6; i++) {
        try {
          raw = fs.readFileSync(this.file, 'utf8');
          err = null;
          break;
        } catch (e) {
          err = e;
          if (e.code === 'ENOENT') break;
          pausa(250);
        }
      }
      if (err && err.code !== 'ENOENT') throw new Error(`No se puede abrir ${this.file}: ${err.message}`);
    }
    this.data = null;
    this._escrito = raw;
    if (raw != null) {
      try {
        this.data = JSON.parse(raw.replace(/^﻿/, ''));
      } catch {}
      if (!this.data || typeof this.data !== 'object' || Array.isArray(this.data)) {
        this.data = null;
        // El archivo existe pero está roto: se aparta una copia antes de empezar de cero. Si ni eso se
        // puede, se para (mejor no abrir que machacar lo que hubiera).
        fs.copyFileSync(this.file, path.join(this.root, `vitrina.ilegible-${Date.now()}.json`));
      }
    }
    if (!this.data) this.data = { version: 1, projects: [], ideas: [] };
    if (!Array.isArray(this.data.projects)) this.data.projects = [];
    if (!Array.isArray(this.data.ideas)) this.data.ideas = [];
    // Biblioteca de antes de las ventas: se guardará una copia tal cual estaba antes del primer guardado.
    this.backupPending = existed && !this.data.ventas;
    // Biblioteca de antes del visto bueno (ventas v1 o anterior): otra copia, también una sola vez.
    this.backupVistoBueno = existed && !(this.data.ventas && this.data.ventas.v >= 2);
    this.migrateVentas();
    return this.data;
  }
  // Añade a cada web su objeto de venta (sale) sin tocar nada de lo que ya había, y la pasa al
  // esquema con visto bueno (ventas v2).
  migrateVentas() {
    const v = this.data.ventas && typeof this.data.ventas === 'object' ? this.data.ventas.v || 1 : 0;
    const now = Date.now();
    for (const p of this.data.projects) {
      const teniaVenta = !!(p.sale && typeof p.sale === 'object');
      ventas.ensureSale(p);
      if (v >= 2 || !teniaVenta) continue;
      // v1 → v2. «Por subir» sin dirección publicada: aún no tiene visto bueno, pasa a «Por revisar»
      // (con la fecha que tenía). Lo que ya estaba subido, enviado o cerrado no cambia de etapa y se da
      // por visto en la versión que tiene, para que no vuelva a la cola de revisión sin motivo.
      const s = p.sale;
      if (s.etapa === 'por-subir' && !s.url) {
        s.etapa = 'por-revisar';
        if (s.fechas['por-subir'] && !s.fechas['por-revisar']) s.fechas['por-revisar'] = s.fechas['por-subir'];
        delete s.fechas['por-subir'];
      } else ventas.aprobarPrevia(p, { now }); // sin huella: no se lee el disco al arrancar
    }
    for (const p of this.data.projects) ventas.ensureHistoria(p, { now });
    if (!this.data.ventas || typeof this.data.ventas !== 'object') this.data.ventas = { v: 2, desde: now };
    else if (!(this.data.ventas.v >= 2)) {
      this.data.ventas.v = 2;
      this.data.ventas.vistoBuenoDesde = now;
    }
  }
  // Huella del contenido de una web (lo que se publicaría), sin la imagen de vista previa: sirve para
  // saber si una versión «nueva» de la carpeta es en realidad la misma que el usuario ya aprobó.
  firma(id) {
    const p = this.project(id);
    const exclude = new Set(((p && p.zipExclude) || []).map((x) => String(x).toLowerCase()));
    const files = walk(this.webDir(id))
      .filter((f) => !exclude.has(f.rel.toLowerCase()) && f.rel.toLowerCase() !== 'portada.jpg')
      .sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
    if (!files.some((f) => f.rel.toLowerCase() === 'index.html')) return '';
    const h = crypto.createHash('sha1');
    try {
      for (const f of files) {
        h.update(f.rel + '\0' + f.size + '\0');
        h.update(fs.readFileSync(f.abs));
      }
    } catch {
      return '';
    }
    return h.digest('hex');
  }
  // Igual que firma(), pero sin parar el hilo principal mientras lee (el antivirus puede tardar).
  async firmaAsync(id) {
    const p = this.project(id);
    const exclude = new Set(((p && p.zipExclude) || []).map((x) => String(x).toLowerCase()));
    const files = walk(this.webDir(id))
      .filter((f) => !exclude.has(f.rel.toLowerCase()) && f.rel.toLowerCase() !== 'portada.jpg')
      .sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
    if (!files.some((f) => f.rel.toLowerCase() === 'index.html')) return '';
    const h = crypto.createHash('sha1');
    try {
      for (const f of files) {
        h.update(f.rel + '\0' + f.size + '\0');
        h.update(await fsp.readFile(f.abs));
      }
    } catch {
      return '';
    }
    return h.digest('hex');
  }
  // Archivos que forman la web tal como se publica (los mismos que van al ZIP).
  publishFiles(id) {
    const p = this.project(id);
    const exclude = new Set(((p && p.zipExclude) || []).map((x) => String(x).toLowerCase()));
    return walk(this.webDir(id)).filter((f) => !exclude.has(f.rel.toLowerCase()));
  }
  settings() {
    return ventas.settingsOf(this.data);
  }
  save() {
    if (this.backupPending) {
      const bak = path.join(this.root, 'vitrina.backup-antes-ventas.json');
      if (!fs.existsSync(bak) && fs.existsSync(this.file)) fs.copyFileSync(this.file, bak);
      this.backupPending = false;
    }
    if (this.backupVistoBueno) {
      const bak = path.join(this.root, 'vitrina.backup-antes-visto-bueno.json');
      if (!fs.existsSync(bak) && fs.existsSync(this.file)) fs.copyFileSync(this.file, bak);
      this.backupVistoBueno = false;
    }
    const tmp = this.file + '.tmp';
    const txt = JSON.stringify(this.data, null, 2);
    // Nada ha cambiado desde lo que hay en disco: no se escribe.
    if (txt === this._escrito && fs.existsSync(this.file)) return;
    fs.writeFileSync(tmp, txt, 'utf8');
    // En Windows el cambio de nombre falla si otro programa tiene abierto vitrina.json en ese momento
    // (antivirus, OneDrive…): se reintenta un poco antes de dar error. El archivo bueno no se toca hasta entonces.
    for (let i = 0; ; i++) {
      try {
        fs.renameSync(tmp, this.file);
        this._escrito = txt;
        if (this.alGuardar) this.alGuardar(); // sincronización
        break;
      } catch (e) {
        if (i >= 8 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
        pausa(120);
      }
    }
  }
  webDir(id) {
    return path.join(this.websDir, id);
  }
  coverPath(id) {
    return path.join(this.coversDir, id + '.jpg');
  }
  project(id) {
    return this.data.projects.find((p) => p.id === id);
  }
  idea(id) {
    return this.data.ideas.find((i) => i.id === id);
  }

  // Lo que hay en disco de cada web (archivos, carpeta de origen y portada), recordado: se mira una vez
  // y se vuelve a mirar solo cuando algo lo cambia o en la pasada de cada minuto.
  disco(p) {
    const d = this._disco.get(p.id);
    if (d && d.origen === p.origin) return d;
    const n = { origen: p.origin, hasFiles: fs.existsSync(path.join(this.webDir(p.id), 'index.html')), originOk: !!(p.origin && fs.existsSync(p.origin)), cover: null };
    try {
      n.cover = Math.round(fs.statSync(this.coverPath(p.id)).mtimeMs);
    } catch {}
    this._disco.set(p.id, n);
    return n;
  }
  olvidarDisco(id) {
    if (id) this._disco.delete(id);
    else this._disco.clear();
  }

  // Estado que ve la interfaz (con datos calculados de disco).
  snapshot() {
    const projects = this.data.projects.map((p) => {
      const dir = this.webDir(p.id);
      const originOk = !!(p.origin && fs.existsSync(p.origin));
      let cover = null;
      try {
        const st = fs.statSync(this.coverPath(p.id));
        cover = Math.round(st.mtimeMs);
      } catch {}
      return {
        ...p,
        hasFiles: fs.existsSync(path.join(dir, 'index.html')),
        originOk,
        cover,
      };
    });
    return { projects, ideas: this.data.ideas, libraryDir: this.root };
  }

  // ---------- webs ----------
  createProject(fields) {
    const now = Date.now();
    const p = {
      id: fields.id || newId(),
      name: fields.name || 'Web sin nombre',
      client: fields.client || '',
      description: fields.description || '',
      status: fields.status || 'pendiente',
      building: fields.building !== false,
      price: fields.price || '',
      notes: fields.notes || '',
      // Siempre limpio: se usa para el nombre del ZIP y del proyecto de Cloudflare (y puede venir de una ficha).
      slug: slugify(fields.slug || fields.name),
      origin: fields.origin || null,
      originStamp: 0,
      filesUpdatedAt: 0,
      captureQuery: fields.captureQuery || '',
      zipExclude: fields.zipExclude || [],
      ideaId: fields.ideaId || null,
      createdAt: now,
      statusAt: now,
    };
    ventas.ensureSale(p);
    ventas.ensureHistoria(p, { nueva: true, now });
    this.data.projects.push(p);
    return p;
  }

  updateProject(id, patch) {
    const p = this.project(id);
    if (!p) throw new Error('No existe esa web');
    const allowed = ['name', 'client', 'description', 'status', 'building', 'price', 'notes', 'slug', 'captureQuery'];
    const before = p.status;
    for (const k of allowed) if (k in patch) p[k] = patch[k];
    if ('status' in patch && patch.status !== before) {
      p.statusAt = Date.now();
      ventas.statusChanged(p, p.status);
    }
    if ('slug' in patch) p.slug = slugify(patch.slug || p.name);
    return p;
  }

  // Copia una carpeta en la biblioteca (sin pruebas, copias ni zips). Escribe en una carpeta
  // temporal y la cambia de golpe para que la vista previa nunca vea media web.
  async mirrorFrom(id, src) {
    const files = walk(src);
    if (!files.some((f) => f.rel.toLowerCase() === 'index.html')) throw new Error('La carpeta no tiene index.html');
    const dst = this.webDir(id);
    const tmp = path.join(this.websDir, '.nuevo-' + id + '-' + Date.now());
    for (const f of files) {
      const to = path.join(tmp, ...f.rel.split('/'));
      await fsp.mkdir(path.dirname(to), { recursive: true });
      await fsp.copyFile(f.abs, to);
      const t = new Date(f.mtimeMs);
      await fsp.utimes(to, t, t).catch(() => {});
    }
    try {
      this.swapIn(tmp, dst);
    } catch (e) {
      // La carpeta está en uso (vista previa abierta): no se deja la copia temporal ocupando sitio.
      try {
        if (fs.existsSync(tmp)) rmrf(tmp);
      } catch {}
      throw e;
    }
    return summary(dst);
  }

  swapIn(tmp, dst) {
    const old = dst + '.viejo-' + Date.now();
    if (fs.existsSync(dst)) {
      try {
        fs.renameSync(dst, old);
      } catch {
        rmrf(dst);
      }
    }
    fs.renameSync(tmp, dst);
    this.olvidarDisco(path.basename(dst));
    if (fs.existsSync(old)) rmrf(old);
  }

  async importZip(id, zipPath) {
    const zip = new AdmZip(zipPath);
    const entries = zip.getEntries().filter((e) => !e.isDirectory);
    const names = entries.map((e) => e.entryName.replace(/\\/g, '/'));
    // Si todo va dentro de una única carpeta con su index.html, se quita esa carpeta.
    let prefix = '';
    if (!names.some((n) => n.toLowerCase() === 'index.html')) {
      const idx = names.filter((n) => /(^|\/)index\.html$/i.test(n)).sort((a, b) => a.length - b.length)[0];
      if (!idx) throw new Error('El ZIP no tiene index.html');
      prefix = idx.slice(0, idx.length - 'index.html'.length);
    }
    const tmp = path.join(this.websDir, '.nuevo-' + id + '-' + Date.now());
    fs.mkdirSync(tmp, { recursive: true });
    for (const e of entries) {
      let n = e.entryName.replace(/\\/g, '/');
      if (prefix) {
        if (!n.startsWith(prefix)) continue;
        n = n.slice(prefix.length);
      }
      const base = n.split('/').pop();
      if (!n || skipFile(base) || n.split('/').some((seg) => seg === '__MACOSX')) continue;
      const to = path.resolve(tmp, ...n.split('/'));
      if (!to.startsWith(path.resolve(tmp) + path.sep)) continue; // nada fuera de la carpeta
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.writeFileSync(to, e.getData());
    }
    this.swapIn(tmp, this.webDir(id));
    return summary(this.webDir(id));
  }

  writeTemplate(id, { name, client, description }) {
    const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)}</title>
<meta name="description" content="${esc(description)}">
<style>
  :root { --papel:#F4EBDD; --tinta:#16120E; --acento:#FF5B2E; }
  * { box-sizing:border-box; margin:0; }
  body { min-height:100vh; display:grid; place-items:center; background:var(--tinta); color:var(--papel);
         font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; padding:6vmin; }
  main { max-width:56rem; }
  .eti { display:inline-block; font-size:.8rem; letter-spacing:.18em; text-transform:uppercase; color:var(--acento);
         border:1px solid currentColor; padding:.35em .8em; border-radius:99px; }
  h1 { font-size:clamp(2.6rem, 9vw, 7rem); line-height:.92; letter-spacing:-.03em; margin:.35em 0 .3em; }
  p { font-size:clamp(1rem, 2.2vw, 1.35rem); line-height:1.5; opacity:.78; max-width:40rem; }
  .cli { margin-top:2rem; font-size:.95rem; opacity:.55; }
</style>
</head>
<body>
<main>
  <span class="eti">En construcción</span>
  <h1>${esc(name)}</h1>
  <p>${esc(description) || 'Aquí irá la web.'}</p>
  ${client ? `<p class="cli">${esc(client)}</p>` : ''}
</main>
</body>
</html>
`;
    const tmp = path.join(this.websDir, '.nuevo-' + id + '-' + Date.now());
    fs.mkdirSync(path.join(tmp, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'index.html'), html, 'utf8');
    this.swapIn(tmp, this.webDir(id));
    return summary(this.webDir(id));
  }

  // Comprueba la carpeta de origen y, si hay cambios, trae la versión nueva.
  // De una en una por web: la pasada automática, «Guardar todos los ZIP» y «Buscar cambios» pueden
  // coincidir y no deben copiar la misma carpeta a la vez.
  syncProject(id, opts) {
    this._syncs ||= new Map();
    const prev = this._syncs.get(id) || Promise.resolve();
    const run = prev.catch(() => {}).then(() => this._syncProject(id, opts));
    this._syncs.set(id, run);
    const clear = () => {
      if (this._syncs.get(id) === run) this._syncs.delete(id);
    };
    run.then(clear, clear);
    return run;
  }
  async _syncProject(id, { force = false } = {}) {
    const p = this.project(id);
    if (!p || !p.origin) return { changed: false, reason: 'sin-origen' };
    const hay = await fsp.access(p.origin).then(() => true, () => false);
    const d = this._disco.get(id);
    if (d) d.originOk = hay;
    if (!hay) return { changed: false, reason: 'origen-no-disponible' };
    const s = await summaryAsync(p.origin);
    if (!s.hasIndex) return { changed: false, reason: 'origen-sin-index' };
    const local = await fsp.access(path.join(this.webDir(id), 'index.html')).then(() => true, () => false);
    if (!force && local && s.newest <= (p.originStamp || 0)) return { changed: false, reason: 'al-dia' };
    await this.mirrorFrom(id, p.origin);
    if (!this.project(id)) {
      // La quitaron mientras se copiaba: no se deja su carpeta suelta en la biblioteca.
      rmrf(this.webDir(id));
      return { changed: false, reason: 'quitada' };
    }
    p.originStamp = s.newest;
    p.filesUpdatedAt = s.newest;
    p.syncedAt = Date.now();
    await this.nuevaVersion(id);
    return { changed: true, newest: s.newest };
  }

  // ZIP con index.html en la raíz, listo para Netlify Drop.
  async exportZip(id, outPath) {
    const p = this.project(id);
    const dir = this.webDir(id);
    const exclude = new Set((p.zipExclude || []).map((s) => s.toLowerCase()));
    const files = walk(dir).filter((f) => !exclude.has(f.rel.toLowerCase()));
    if (!files.some((f) => f.rel.toLowerCase() === 'index.html')) throw new Error('Esta web aún no tiene archivos');
    const zip = new AdmZip();
    for (const f of files) {
      const d = path.posix.dirname(f.rel);
      zip.addLocalFile(f.abs, d === '.' ? '' : d);
    }
    await zip.writeZipPromise(outPath);
    return { path: outPath, count: files.length, size: fs.statSync(outPath).size };
  }

  // Tras cambiar los archivos de una web (y su filesUpdatedAt): recalcula la huella y pone al día
  // el visto bueno si el contenido es el mismo que ya estaba aprobado.
  nuevaVersionSync(id) {
    const p = this.project(id);
    if (!p) return;
    p.filesHash = this.firma(id);
    ventas.versionNueva(p, p.filesHash);
  }
  async nuevaVersion(id) {
    const p = this.project(id);
    if (!p) return;
    p.filesHash = await this.firmaAsync(id);
    ventas.versionNueva(p, p.filesHash);
  }

  updateSale(id, patch) {
    const p = this.project(id);
    if (!p) throw new Error('No existe esa web');
    ventas.updateSale(p, patch);
    return p;
  }

  removeProject(id) {
    this.data.projects = this.data.projects.filter((p) => p.id !== id);
    this.olvidarDisco(id);
    for (const i of this.data.ideas) if (i.convertedTo === id) i.convertedTo = null;
  }

  // ---------- ideas ----------
  createIdea(fields) {
    const i = {
      id: newId(),
      title: fields.title || 'Idea sin título',
      client: fields.client || '',
      description: fields.description || '',
      refs: fields.refs || '',
      color: fields.color || 'naranja',
      createdAt: Date.now(),
      convertedTo: null,
    };
    this.data.ideas.unshift(i);
    return i;
  }
  updateIdea(id, patch) {
    const i = this.idea(id);
    if (!i) throw new Error('No existe esa idea');
    for (const k of ['title', 'client', 'description', 'refs', 'color']) if (k in patch) i[k] = patch[k];
    i.updatedAt = Date.now();
    return i;
  }
  removeIdea(id) {
    this.data.ideas = this.data.ideas.filter((i) => i.id !== id);
  }
}

module.exports = { Library, walk, summary, summaryAsync, slugify, newId };
