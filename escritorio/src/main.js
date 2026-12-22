const { app, BrowserWindow, ipcMain, dialog, shell, webContents, clipboard, Menu, net, nativeImage, nativeTheme, powerMonitor, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const { Library } = require('./library');
const server = require('./server');
const SEED = require('./seed');
const { Content } = require('./content');
const ventas = require('./ventas');
const buzon = require('./buzon');
const cloudflare = require('./cloudflare');
const { Publicador } = require('./publicador');
const mejoras = require('./mejoras');
const { Estado } = require('./estado');
const { Miniaturas } = require('./miniaturas');
const aprendizaje = require('./aprendizaje');
const { Sincro } = require('./sincro');

app.setName('VITRINA');
app.setPath('userData', process.env.VITRINA_DATA || path.join(app.getPath('appData'), 'VITRINA'));
// Solo para pruebas: VITRINA_CDP=9333 abre el puerto de depuración.
if (process.env.VITRINA_CDP) {
  app.commandLine.appendSwitch('remote-debugging-port', process.env.VITRINA_CDP);
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
}
if (process.platform === 'win32') app.setAppUserModelId('es.vitrina.app');
// Sin procesos de repuesto esperando por si acaso: cada uno son unos 40 MB.
app.commandLine.appendSwitch('disable-features', 'SpareRendererForSitePerProcess');
// El 3D alisa los bordes con 4 muestras por punto (de serie son 8: el doble de memoria y no se nota).
app.commandLine.appendSwitch('webgl-msaa-sample-count', '4');

// Solo para pruebas: VITRINA_TEST=1 deja la ventana fuera de la pantalla y, en vez de abrir el
// navegador o el explorador, apunta lo que habría abierto en test-externos.log.
// VITRINA_DESCARGAS cambia la carpeta de descargas y VITRINA_BUZON la del buzón.
const TEST = process.env.VITRINA_TEST === '1';
if (process.env.VITRINA_DESCARGAS) {
  fs.mkdirSync(process.env.VITRINA_DESCARGAS, { recursive: true });
  app.setPath('downloads', process.env.VITRINA_DESCARGAS);
}
function logTest(kind, v) {
  try {
    fs.appendFileSync(path.join(app.getPath('userData'), 'test-externos.log'), JSON.stringify({ kind, v, at: Date.now() }) + '\n');
  } catch {}
  return Promise.resolve('');
}
const abrir = {
  url: (u) => (TEST ? logTest('url', u) : shell.openExternal(u)),
  path: (p) => (TEST ? logTest('path', p) : shell.openPath(p)),
  reveal: (p) => (TEST ? logTest('reveal', p) : shell.showItemInFolder(p)),
  // En las pruebas tampoco se toca el portapapeles de verdad.
  copiar: (t) => (TEST ? logTest('clipboard', String(t)) : clipboard.writeText(String(t))),
};

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

const lib = new Library(path.join(app.getPath('userData'), 'biblioteca'));
let win = null;
let content = null;
let srv = null;
let lastSync = 0;
let syncing = null;

const UA_MOVIL =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const UA_TABLET = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const DEVICES = {
  movil: { width: 375, height: 812, deviceScaleFactor: 3, ua: UA_MOVIL },
  tablet: { width: 820, height: 1180, deviceScaleFactor: 2, ua: UA_TABLET },
};

const send = (ch, ...args) => win && !win.isDestroyed() && win.webContents.send(ch, ...args);
// El estado viaja por diferencias (ver estado.js). Las que provoca una orden de la ventana vuelven con su
// respuesta, así que cuando la orden termina la interfaz ya tiene los datos nuevos.
const vivo = new Estado({ calcular: () => state(), enviar: (c) => send('cambios', c) });
const pushState = () => {
  vivo.tocar();
  resultados.tocar();
};
let minis = null;
// Los avisos que salen antes de que la ventana esté lista (al arrancar) esperan en cola.
let uiReady = false;
const toastQueue = [];
const toast = (msg, kind = 'info', extra = {}) => {
  if (TEST) logTest('toast', msg);
  if (uiReady) send('toast', { msg, kind, ...extra });
  else toastQueue.push({ msg, kind, ...extra });
};
let prospectos = null;
// La carpeta «webs» que va junto a la del programa; si no está, una en el Escritorio.
const JUNTO = path.join(path.dirname(process.execPath), '..', 'webs');
const BUZON_DE_SERIE = fs.existsSync(JUNTO) ? JUNTO : path.join(app.getPath('desktop'), 'VITRINA - webs');
const buzonDir = () => process.env.VITRINA_BUZON || lib.settings().buzonDir || BUZON_DE_SERIE;
let buzonOk = null;
const hayBuzon = () => (buzonOk && buzonOk.dir === buzonDir() ? buzonOk : (buzonOk = { dir: buzonDir(), si: fs.existsSync(buzonDir()) })).si;
// ---------- lo que se aprende ----------
let criterio = null; // lo que dice el taller (criterio.json), o null
const resultados = new aprendizaje.Resultados({
  // Una VITRINA de prueba nunca escribe en el buzón de verdad, aunque lo esté leyendo (pruebas/final.py).
  buzon: () => (TEST && path.resolve(buzonDir()).toLowerCase() === BUZON_DE_SERIE.toLowerCase() ? '' : buzonDir()),
  calcular: () => {
    const pedidas = new Map();
    for (const m of mejorasLista) {
      if (!m.web) continue;
      const k = String(m.web.carpeta).toLowerCase();
      if (!pedidas.has(k)) pedidas.set(k, []);
      pedidas.get(k).push(m);
    }
    return lib.data.projects.map((p) => {
      const { carpeta } = carpetaDe(p);
      return aprendizaje.fila(p, { carpeta, mejoras: pedidas.get(carpeta.toLowerCase()) || [] });
    });
  },
});
const cronometro = new aprendizaje.Cronometro({
  delante: () => TEST || (win && !win.isDestroyed() && win.isFocused() && !win.isMinimized()),
  quieto: () => (TEST ? 0 : powerMonitor.getSystemIdleTime()),
  apuntar: (id, s) => {
    const p = lib.project(id);
    if (!p) return;
    const h = ventas.ensureHistoria(p);
    h.segundos = Math.round((h.segundos || 0) + s);
    lib.save();
    resultados.tocar();
  },
});
function leerCriterio() {
  try {
    const r = aprendizaje.leerCriterio(buzonDir());
    criterio = r.data;
    return r.cambia;
  } catch (e) {
    console.error('criterio', e);
    return false;
  }
}

// ---------- visto bueno ----------
// Versión de cada web que se ha cargado en la vista previa: el visto bueno solo se puede dar a esa.
const vistas = {};
// Carpeta de una web dentro del buzón (la que usan las mejoras y el taller): el primer tramo de su ruta
// dentro del buzón, con las mayúsculas que tenga en disco.
const carpetas = new Map();
function carpetaDe(p) {
  const dir = buzonDir();
  const clave = [dir, p.origin || '', (p.buzon && p.buzon.carpeta) || '', p.slug || ''].join('|');
  if (carpetas.has(clave)) return carpetas.get(clave);
  let r = { carpeta: p.origin ? path.basename(p.origin) : p.slug || 'web', enBuzon: false };
  for (const o of [p.origin, p.buzon && p.buzon.carpeta]) {
    if (!o || !buzon.inside(o, dir)) continue;
    const tramo = path.relative(path.resolve(dir), path.resolve(o)).split(/[\\/]/)[0];
    let real = tramo;
    try {
      real = fs.readdirSync(dir).find((n) => n.toLowerCase() === tramo.toLowerCase()) || tramo;
    } catch {}
    r = { carpeta: real, enBuzon: true };
    break;
  }
  if (carpetas.size > 2000) carpetas.clear();
  carpetas.set(clave, r);
  return r;
}

// ---------- Cloudflare (wrangler) ----------
const cfInfo = { sesion: '', cuentas: [], error: '', comprobando: false, login: false, at: 0, version: '', herramientaError: '', ensayo: null, probando: false };
function cfLocalizar() {
  const l = cloudflare.localizar({ buzonDir: buzonDir(), settings: lib.settings() });
  // En las pruebas no se lanza nunca el wrangler de verdad: solo el de mentira que diga VITRINA_WRANGLER.
  if (TEST && !process.env.VITRINA_WRANGLER) l.wrangler = '';
  return l;
}
function cfCuenta() {
  const id = lib.settings().cfCuentaId || '';
  if (cfInfo.cuentas.length <= 1) return '';
  return cfInfo.cuentas.some((c) => c.id === id) ? id : '';
}
const cf = new cloudflare.Cloudflare({
  localizar: cfLocalizar,
  dir: path.join(app.getPath('userData'), 'cloudflare'),
  cuentaId: cfCuenta,
  comprobar: process.env.VITRINA_CF_FALSO ? cloudflare.comprobadorDeDisco(process.env.VITRINA_CF_FALSO) : cloudflare.comprobadorHttp((u, o) => net.fetch(u, o)),
  // Una VITRINA de prueba nunca toca la sesión de wrangler de verdad.
  extraEnv: TEST ? { XDG_CONFIG_HOME: path.join(app.getPath('userData'), 'cloudflare', 'xdg') } : {},
  ...(process.env.VITRINA_CF_FALSO ? { intervaloMs: 400, esperaMs: 6000 } : {}),
});
// Webs publicadas por VITRINA en Cloudflare (cada una es un Worker; el plan gratuito deja 100).
const cfPublicadas = () => lib.data.projects.filter((p) => p.sale && p.sale.publicada && !p.sale.publicada.manual && p.sale.publicada.proyecto).length;
const cfConectado = () => {
  const h = cf.herramienta();
  return h.wrangler && h.node && !cfInfo.herramientaError && cfInfo.sesion === 'si' && (cfInfo.cuentas.length <= 1 || !!cfCuenta());
};
const cfAuto = () => lib.settings().cfAuto !== false;
const publicador = new Publicador({
  lib,
  cf,
  subdominio: () => lib.settings().cfSubdominio || '',
  onSubdominio: (sub) => {
    ventas.updateSettings(lib.data, { cfSubdominio: sub });
    lib.save();
  },
  onChange: () => pushState(),
  onSynced: (id) => {
    send('synced', [id]);
    queueCover(id, { force: true });
  },
  onPublicada: (p, res, info) => {
    lib.save();
    const n = cfPublicadas();
    toast(
      `${p.name}: publicada en ${res.url.replace(/^https:\/\//, '')}. ${info.pasa ? 'Ya está en «Por enviar».' : info.cambiaDireccion ? 'Ojo: la dirección es nueva; el mensaje ya lleva la buena.' : 'Su dirección de siempre ya enseña la versión nueva.'}`,
      'ok',
      { publicada: p.id }
    );
    if (info.nueva && n >= cloudflare.AVISO_WORKERS) toast(`Llevas ${n} webs publicadas en Cloudflare y gratis caben ${cloudflare.LIMITE_WORKERS}. Ve borrando allí las de negocios que no interesan.`, 'info');
  },
  onError: (p, e) => {
    lib.save();
    toast(`${p.name}: ${e.msg}`, 'error', { cf: e.tipo });
    // Sesión caducada o cerrada desde fuera: que Ajustes y «Hoy» lo sepan.
    if (e.tipo === 'sin-sesion') cfRefrescar().catch(() => {});
  },
});
let cfRefresco = null;
function cfRefrescar() {
  if (cfRefresco) return cfRefresco;
  cfRefresco = (async () => {
    const h = cf.herramienta();
    if (!h.wrangler || !h.node) {
      Object.assign(cfInfo, { sesion: '', cuentas: [], error: '', comprobando: false, version: '', herramientaError: '', at: Date.now() });
      pushState();
      return;
    }
    cfInfo.comprobando = true;
    pushState();
    // «whoami» manda: prueba que la herramienta arranca y dice si hay sesión. «--version» (que a veces tarda
    // más de 30 s en este PC) solo se mira si whoami no contesta. Ver cf.estado en cloudflare.js.
    const e = await cf
      .estado({ sesion: cfInfo.sesion, cuentas: cfInfo.cuentas, version: cfInfo.version })
      .catch((err) => ({ sesion: 'desconocida', cuentas: [], error: err.message || String(err), herramientaError: '', version: cfInfo.version }));
    Object.assign(cfInfo, {
      sesion: e.sesion,
      cuentas: e.cuentas,
      error: e.error || '',
      version: e.version || '',
      herramientaError: e.herramientaError || '',
      comprobando: false,
      at: Date.now(),
    });
    pushState();
    // La versión solo se enseña en Ajustes: se pide en segundo plano y no retrasa ni decide la conexión.
    if (!cfInfo.version) cf.version().then((v) => { cfInfo.version = v; pushState(); }).catch(() => {});
  })().finally(() => (cfRefresco = null));
  return cfRefresco;
}
function cfState() {
  const h = cf.herramienta();
  const st = lib.settings();
  const cuenta = cfCuenta();
  const publicadas = cfPublicadas();
  return {
    herramienta: h.wrangler,
    node: h.node,
    nodeElectron: h.electronNode,
    version: cfInfo.version,
    herramientaError: cfInfo.herramientaError,
    sesion: cfInfo.sesion,
    cuentas: cfInfo.cuentas,
    cuentaId: cuenta,
    faltaCuenta: cfInfo.sesion === 'si' && cfInfo.cuentas.length > 1 && !cuenta,
    conectado: !!cfConectado(),
    auto: cfAuto(),
    publicaSola: !!cfConectado() && cfAuto(),
    comprobando: cfInfo.comprobando,
    login: cfInfo.login,
    error: cfInfo.error,
    subdominio: st.cfSubdominio || '',
    publicadas,
    limite: cloudflare.LIMITE_WORKERS,
    aviso: publicadas >= cloudflare.AVISO_WORKERS,
    probando: cfInfo.probando,
    ensayo: cfInfo.ensayo,
    trabajos: Object.fromEntries(Object.entries(publicador.trabajos).map(([id, t]) => [id, { estado: t.estado, paso: t.paso || '', error: t.error || null, comprobando: !!t.comprobando, url: t.res ? t.res.url : '' }])),
  };
}

// ---------- mejoras ----------
let mejorasLista = [];
let mejorasFirma = null;
function leerMejoras({ avisar = true } = {}) {
  let lista = [];
  try {
    lista = mejoras.listar(buzonDir());
  } catch (e) {
    console.error('mejoras', e);
    return false;
  }
  const firma = JSON.stringify(lista);
  if (firma === mejorasFirma) return false;
  // Aviso cuando Claude contesta a una petición que estaba pendiente.
  if (avisar && mejorasFirma !== null) {
    const antes = new Map(mejorasLista.map((m) => [m.id, m]));
    for (const m of lista) {
      const a = antes.get(m.id);
      if (!a || !m.respuesta || m.respuesta.estado === 'en-curso') continue;
      if (a.respuesta && a.respuesta.estado === m.respuesta.estado && a.respuesta.cuando === m.respuesta.cuando) continue;
      const de = m.web ? m.web.nombre || m.web.carpeta : 'todas las webs';
      const que = { aplicada: 'Mejora aplicada', 'no-aplicada': 'Mejora no aplicada', duda: 'Claude tiene una duda sobre la mejora' }[m.respuesta.estado];
      toast(`${que} · ${de}`, m.respuesta.estado === 'aplicada' ? 'ok' : 'info', { mejora: m.id });
    }
  }
  mejorasLista = lista;
  mejorasFirma = firma;
  return true;
}

// Sitio al que apunta la imagen de vista previa (og:image) de cada web, para avisar si no coincide
// con la dirección publicada. Se lee una vez por versión.
const ogCache = {};
const ogPend = new Set();
let ogCola = Promise.resolve();
let ogAviso = null;
function ogHostDe(p) {
  const c = ogCache[p.id];
  const stamp = p.filesUpdatedAt || 0;
  if (c && c.stamp === stamp) return c.host;
  // Nunca se lee el disco aquí (state() corre en el hilo principal y el antivirus puede tardar un segundo
  // por archivo recién copiado): se lee en segundo plano, de una en una, y se avisa al terminar.
  if (!ogPend.has(p.id)) {
    ogPend.add(p.id);
    ogCola = ogCola.then(async () => {
      let host = '';
      let fh = null;
      try {
        fh = await fs.promises.open(path.join(lib.webDir(p.id), 'index.html'), 'r');
        const buf = Buffer.alloc(65536);
        const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
        const tag = buf.toString('utf8', 0, bytesRead).match(/<meta\b[^>]*property\s*=\s*["']og:image["'][^>]*>/i);
        const m = tag && tag[0].match(/content\s*=\s*["']https?:\/\/([a-z0-9.-]+)/i);
        host = m ? m[1].toLowerCase() : '';
      } catch {}
      if (fh) await fh.close().catch(() => {});
      ogCache[p.id] = { stamp, host };
      ogPend.delete(p.id);
      if (host && !ogAviso) ogAviso = setTimeout(() => { ogAviso = null; pushState(); }, 800);
    });
  }
  return c ? c.host : '';
}

function state() {
  return {
    sincro: sincro ? sincro.resumen() : null,
    ideas: lib.data.ideas,
    libraryDir: lib.root,
    projects: lib.data.projects.map((p) => {
      const d = lib.disco(p);
      const { historia, ...resto } = p; // la historia es para apuntar resultados: no se enseña
      const { carpeta } = carpetaDe(p);
      return {
        ...resto,
        ...aprendizaje.deWeb(criterio, { sale: p.sale, carpeta }),
        buzon: !!p.buzon, // la ficha entera no le hace falta a la interfaz
        hasFiles: d.hasFiles,
        originOk: d.originOk,
        cover: d.cover,
        mini: minis ? minis.de(p.id, d.cover) : 0,
        vb: ventas.vistoBueno(p),
        carpeta,
        proyecto: ventas.nombreProyecto(p.slug),
        ogHost: d.hasFiles ? ogHostDe(p) : '',
      };
    }),
    minisDir: minis ? minis.dir : '',
    equipo: { bateria: bateria() },
    cf: cfState(),
    mejoras: mejorasLista.map(({ dir, ...m }) => m),
    mejorasDir: mejoras.dirDe(buzonDir()),
    base: srv ? srv.base : '',
    content: content ? content.snapshot() : null,
    settings: lib.settings(),
    settingsDefault: ventas.AJUSTES,
    prospectos,
    hallazgos: criterio ? criterio.hallazgos : [],
    buzonDir: buzonDir(),
    buzonOk: hayBuzon(),
    buzonIgnoradas: ((lib.data.buzon && lib.data.buzon.ignoradas) || []).length,
  };
}
const bateria = () => {
  try {
    return app.isReady() && powerMonitor.isOnBatteryPower();
  } catch {
    return false;
  }
};
const urlFor = (id, query = '') => `${srv.base}/w/${id}/${query || ''}`;

// ---------- portadas (captura en segundo plano, de una en una) ----------
const coverQueue = [];
let coverBusy = false;
const lastCover = {};
const coverTries = {};
function queueCover(id, { force = false } = {}) {
  if (!force && lastCover[id] && Date.now() - lastCover[id] < 5 * 60 * 1000) return;
  if (!coverQueue.includes(id)) coverQueue.push(id);
  runCovers();
}
async function runCovers() {
  if (coverBusy) return;
  coverBusy = true;
  while (coverQueue.length) {
    const id = coverQueue.shift();
    const p = lib.project(id);
    if (!p || !fs.existsSync(path.join(lib.webDir(id), 'index.html'))) continue;
    lastCover[id] = Date.now();
    let w;
    try {
      w = new BrowserWindow({
        show: false,
        width: 1440,
        height: 900,
        webPreferences: { offscreen: true, partition: 'vitrina-portadas', backgroundThrottling: false },
      });
      w.webContents.setAudioMuted(true);
      w.webContents.setFrameRate(30);
      w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      await Promise.race([w.loadURL(urlFor(id, p.captureQuery)), wait(20000)]);
      await wait(6500);
      const img = await w.webContents.capturePage();
      if (!img.isEmpty()) {
        fs.writeFileSync(lib.coverPath(id), img.resize({ width: 800, quality: 'best' }).toJPEG(84));
        lib.olvidarDisco(id);
        pushState();
      }
    } catch (e) {
      console.error('portada', id, e);
      // Si la captura falla (a veces pasa con el ordenador muy cargado), se reintenta una vez más tarde.
      coverTries[id] = (coverTries[id] || 0) + 1;
      if (coverTries[id] <= 2) setTimeout(() => queueCover(id, { force: true }), 20000);
    } finally {
      if (w && !w.isDestroyed()) w.destroy();
    }
  }
  coverBusy = false;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- sincronización con las carpetas de origen ----------
async function syncAll({ manual = false } = {}) {
  if (syncing) return syncing;
  syncing = (async () => {
    lastSync = Date.now();
    const changed = [];
    const missing = [];
    // Buzón: tarjetas nuevas y datos de venta que llegan en las fichas.
    let nuevas = [];
    let dirty = false;
    buzonOk = null;
    const origenes = () => lib.data.projects.map((p) => (p.origin ? lib.disco(p).originOk : 0)).join();
    const antesOrigenes = origenes();
    try {
      const r = buzon.importar(lib, buzonDir());
      nuevas = r.nuevas;
      dirty = r.nuevas.length > 0 || r.actualizadas.length > 0;
      if (manual && r.errores.length)
        toast(
          r.errores.length === 1
            ? `Ficha que no se pudo leer: ${r.errores[0]}`
            : `${r.errores.length} fichas no se pudieron leer: ${r.errores.slice(0, 4).join(' · ')}${r.errores.length > 4 ? ' …' : ''}`,
          'error'
        );
    } catch (e) {
      console.error('buzon', e);
    }
    try {
      const r = buzon.leerProspectos(buzonDir());
      if (r.changed) {
        prospectos = r.data;
        dirty = true;
      }
    } catch (e) {
      console.error('prospectos', e);
    }
    let hayMejoras = leerMejoras();
    if (leerCriterio()) hayMejoras = true;
    for (const p of lib.data.projects) {
      if (!p.origin) continue;
      try {
        const r = await lib.syncProject(p.id);
        if (r.changed) changed.push(p.id);
        else if (r.reason === 'origen-no-disponible') missing.push(p.name);
      } catch (e) {
        console.error('sync', p.id, e);
        if (manual) toast(`No se pudo actualizar ${p.name}: ${e.message}`, 'error');
      }
    }
    // Las respuestas de Claude pueden llegar mientras se copiaban las webs: se releen al final.
    if (leerMejoras()) hayMejoras = true;
    if (changed.length || dirty || hayMejoras || origenes() !== antesOrigenes) {
      if (changed.length || dirty) lib.save();
      pushState();
      if (changed.length) send('synced', changed);
      changed.forEach((id) => queueCover(id, { force: true }));
    }
    if (nuevas.length) toast(nuevas.length === 1 ? '1 web nueva en el buzón' : `${nuevas.length} webs nuevas en el buzón`, 'ok', { buzon: nuevas.length });
    if (manual) {
      const updated = changed.filter((id) => !nuevas.includes(id));
      if (updated.length) toast(`Actualizadas: ${updated.map((id) => lib.project(id).name).join(', ')}`, 'ok');
      else if (nuevas.length) {
        // ya se ha avisado de las webs nuevas
      } else if (missing.length) toast(`Todo al día. Sin carpeta de origen: ${missing.join(', ')} (se conserva la última copia).`, 'info');
      else toast('Todo al día: ya tienes la última versión de cada web.', 'ok');
    }
    return changed;
  })().finally(() => (syncing = null));
  return syncing;
}

function firstRun() {
  if (lib.exists()) lib.load();
  else {
    lib.load();
    for (const s of SEED) lib.createProject(s);
  }
  content = new Content(lib, (id, q) => urlFor(id, q));
  content.ensure();
  lib.save();
  sincro = new Sincro(casaSincro);
  lib.alGuardar = () => sincro.tocado();
  sincro.marca();
}

// ---------- sincronización con el móvil ----------
// Lo propio de Windows: dónde se guarda cada cosa. La lógica está en sincro.js, la misma que en el móvil.
let sincro = null;
const PROPIOS = { estado: () => path.join(app.getPath('userData'), 'sincro.json'), clave: () => path.join(app.getPath('userData'), 'sincro-clave.bin') };
const casaSincro = {
  // En las pruebas, un GitHub de mentira.
  api: TEST ? process.env.VITRINA_GITHUB || 'http://127.0.0.1:9' : '',
  lib: () => lib,
  // Una VITRINA de prueba nunca toca el buzón de verdad.
  buzon: () => (hayBuzon() && !(TEST && path.resolve(buzonDir()).toLowerCase() === BUZON_DE_SERIE.toLowerCase()) ? buzonDir() : ''),
  prospectos() {
    const b = this.buzon();
    if (!b) return '';
    const l = [path.join(b, '_sistema', 'prospectos.json'), path.join(b, '_sistema', 'taller', 'prospeccion', 'hoja.json')];
    return l.find((f) => fs.existsSync(f)) || l[0];
  },
  fetch: (u, o) => net.fetch(u, o),
  leer(k) {
    const b = fs.readFileSync(PROPIOS[k]());
    // La clave se guarda cifrada por Windows: solo la abre este usuario en este ordenador.
    return k === 'clave' ? safeStorage.decryptString(b) : b.toString('utf8');
  },
  escribir(k, x) {
    const f = PROPIOS[k]();
    if (x == null) return fs.rmSync(f, { force: true });
    if (k === 'clave' && !safeStorage.isEncryptionAvailable()) throw new Error('Windows no deja guardar la clave cifrada en este ordenador.');
    fs.writeFileSync(f + '.tmp', k === 'clave' ? safeStorage.encryptString(x) : x);
    fs.renameSync(f + '.tmp', f);
  },
  ocupada: (id) => !!(lib._syncs && lib._syncs.has(id)),
  async preparar(id, archivos) {
    const tmp = path.join(lib.websDir, `.nuevo-${id}-${Date.now()}`);
    for (const f of archivos) {
      const to = path.join(tmp, ...f.rel.split('/'));
      await fs.promises.mkdir(path.dirname(to), { recursive: true });
      await fs.promises.writeFile(to, f.datos);
    }
    return () => lib.swapIn(tmp, lib.webDir(id));
  },
  // Quitada en otro aparato: aquí sus archivos van a la papelera de Windows.
  quitarWeb(p) {
    const dir = lib.webDir(p.id);
    publicador.cancelar(p.id);
    delete vistas[p.id];
    lib.removeProject(p.id);
    if (fs.existsSync(dir)) {
      const fuera = path.join(lib.root, 'quitadas', `${p.slug}-${Date.now()}`);
      fs.mkdirSync(path.dirname(fuera), { recursive: true });
      fs.renameSync(dir, fuera);
      shell.trashItem(fuera).catch(() => {}); // si no se puede, se queda en «quitadas»
    }
    fs.rmSync(lib.coverPath(p.id), { force: true });
    if (minis) minis.quita(p.id);
  },
  // Antes del primer cambio de cada día que llega de fuera, una copia de los datos (se guardan siete).
  copia(archivo = lib.file) {
    const dir = path.join(lib.root, 'copias');
    const base = path.basename(archivo, '.json');
    const d = new Date();
    const f = path.join(dir, `${base}-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`);
    if (fs.existsSync(f) || !fs.existsSync(archivo)) return;
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(archivo, f);
    const viejas = fs.readdirSync(dir).filter((n) => n.startsWith(base + '-')).sort().slice(0, -7);
    for (const n of viejas) fs.rmSync(path.join(dir, n), { force: true });
  },
  hecho({ archivos }) {
    leerMejoras();
    const r = buzon.leerProspectos(buzonDir());
    if (r.changed) prospectos = r.data;
    pushState();
    if (archivos.length) send('synced', archivos);
  },
  cambia: () => pushState(),
  guardado: async () => {},
};


function uniquePath(dir, name) {
  const ext = path.extname(name);
  const base = name.slice(0, -ext.length);
  let p = path.join(dir, name);
  for (let n = 2; fs.existsSync(p); n++) p = path.join(dir, `${base} (${n})${ext}`);
  return p;
}

// ---------- ventana ----------
// Noche o día, o como esté Windows. La ventana nace ya con su color, sin destello.
const TEMA = { noche: { fondo: '#101113', simbolo: '#C9CBCE' }, dia: { fondo: '#E7E8EA', simbolo: '#3A3D42' } };
const temaActual = () => {
  const t = lib.settings().tema;
  return TEMA[t] ? t : nativeTheme.shouldUseDarkColors ? 'noche' : 'dia';
};
function createWindow() {
  win = new BrowserWindow({
    ...(TEST ? { x: -6000, y: -6000, skipTaskbar: true } : {}),
    width: 1400,
    height: 880,
    minWidth: 980,
    minHeight: 640,
    show: false,
    title: 'VITRINA',
    backgroundColor: TEMA[temaActual()].fondo,
    icon: path.join(__dirname, 'renderer', 'img', 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: TEMA[temaActual()].simbolo, height: 52 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      spellcheck: false,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => {
    if (TEST) {
      win.showInactive();
      win.setPosition(-6000, -6000);
      return;
    }
    win.show();
    if (process.env.VITRINA_MAX !== '0') win.maximize();
  });
  // Si la ventana se recargara (no debería), vuelve a pedir sus avisos con «ui:ready».
  win.webContents.on('render-process-gone', () => (uiReady = false));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('focus', () => {
    if (sincro && Date.now() - (sincro.ultima || 0) > 8000) sincro.ya().catch(() => {});
    if (Date.now() - lastSync > 15000) syncAll();
    else if ([leerMejoras(), leerCriterio()].some(Boolean)) pushState(); // esto se relee siempre al volver a la ventana
    // La sesión de Cloudflare se vuelve a mirar de vez en cuando (puede caducar o cerrarse desde fuera).
    if (cfInfo.at && Date.now() - cfInfo.at > 20 * 60 * 1000 && !publicador.ocupado() && !cfInfo.login) cfRefrescar().catch(() => {});
  });
}

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

// Las webs en vista previa solo pueden ser las de la biblioteca; los enlaces de fuera
// (SoundCloud, Bandcamp, correo…) se abren en el navegador normal.
app.on('web-contents-created', (_e, wc) => {
  wc.on('will-attach-webview', (ev, prefs, params) => {
    delete prefs.preload;
    prefs.nodeIntegration = false;
    prefs.contextIsolation = true;
    if (params.src && params.src !== 'about:blank' && !(srv && params.src.startsWith(srv.base))) ev.preventDefault();
  });
  wc.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto|tel):/i.test(url) && !(srv && url.startsWith(srv.base))) abrir.url(url);
    return { action: 'deny' };
  });
  if (wc.getType() === 'webview') {
    wc.on('will-navigate', (ev, url) => {
      if (srv && url.startsWith(srv.base)) return;
      ev.preventDefault();
      if (/^(https?|mailto|tel):/i.test(url)) abrir.url(url);
    });
    // Se apunta qué versión de qué web se ha cargado en la vista previa: solo a esa se le puede dar el visto bueno.
    // Con el foco dentro de la web, las teclas de revisar siguen llegando a VITRINA.
    wc.on('before-input-event', (ev, k) => {
      if (k.type !== 'keyDown') return;
      const tecla = k.key.length === 1 ? k.key.toLowerCase() : k.key;
      const nuestra =
        (['Escape', 'F5', 'F11'].includes(tecla) && !k.control && !k.alt) || (k.control && !k.alt && ['k', 'r', 'z'].includes(tecla)) || (k.alt && !k.control && ['ArrowLeft', 'ArrowRight', '1', '2', '3', '4', 'Enter', 'm'].includes(tecla));
      if (!nuestra) return;
      ev.preventDefault();
      send('tecla', { key: k.key, ctrlKey: !!k.control, altKey: !!k.alt, shiftKey: !!k.shift });
    });
    wc.on('did-finish-load', () => {
      const url = wc.getURL();
      const m = srv && url.startsWith(srv.base) ? url.slice(srv.base.length).match(/^\/w\/([a-z0-9-]+)\//i) : null;
      const p = m && lib.project(m[1]);
      if (p) vistas[p.id] = { stamp: p.filesUpdatedAt || 0, at: Date.now() };
    });
  }
});

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  try {
    firstRun();
  } catch (e) {
    // No se abre con una biblioteca vacía encima de la buena: se avisa y se cierra sin tocar nada.
    console.error('biblioteca', e);
    dialog.showErrorBox(
      'VITRINA no puede abrir tu biblioteca',
      `No se ha tocado nada. Cierra los programas que puedan estar usando la carpeta de VITRINA y vuelve a abrirla.\n\n${e.message}`
    );
    app.quit();
    return;
  }
  srv = await server.start((id) => lib.webDir(id));
  minis = new Miniaturas({ dir: path.join(app.getPath('userData'), 'miniaturas'), portada: (id) => lib.coverPath(id), imagen: nativeImage, onHecha: pushState });
  for (const ev of ['on-battery', 'on-ac']) powerMonitor.on(ev, pushState);
  createWindow();
  // Antes de ponerse a copiar webs, que la ventana haya cargado (o 8 s): el trabajo de disco no debe
  // dejarla en blanco. Si no carga, se reintenta.
  await new Promise((res) => {
    const t = setTimeout(res, 8000);
    win.webContents.once('did-finish-load', () => { clearTimeout(t); res(); });
  });
  let reintentos = 0;
  const vigia = setInterval(() => {
    if (uiReady || !win || win.isDestroyed() || ++reintentos > 4) return clearInterval(vigia);
    console.error('la ventana no ha cargado: se vuelve a cargar');
    win.loadFile(path.join(__dirname, 'renderer', 'index.html')).catch(() => {});
    if (!TEST && !win.isVisible()) win.show();
  }, 7000);
  // Primera carga: traer las webs de sus carpetas y hacer las portadas que falten.
  await syncAll();
  resultados.empezar();
  if (lib.settings().calidad !== 'plana') setTimeout(() => minis.adelantar(() => !!win && !win.isDestroyed()).catch(() => {}), 2500);
  cfRefrescar().catch((e) => console.error('cloudflare', e));
  for (const p of lib.data.projects) if (!fs.existsSync(lib.coverPath(p.id))) queueCover(p.id);
  if (content.missing()) content.render({ onChange: pushState }).catch((e) => console.error('contenido', e));
  setInterval(() => {
    if (win && !win.isDestroyed() && win.isVisible() && !win.isMinimized()) syncAll();
  }, 60000);
  // El móvil, aunque la ventana esté minimizada: preguntar si hay algo nuevo cuesta muy poco.
  sincro.ya().catch(() => {});
  setInterval(() => sincro.ya().catch(() => {}), 45000);
});

app.on('window-all-closed', () => app.quit());
// Si falta algo por mandar al móvil, se manda antes de cerrar (ocho segundos como mucho; si no, al abrir otra vez).
let despedida = false;
app.on('before-quit', (e) => {
  if (despedida || !sincro || !sincro.activo || !(sincro.pendiente || sincro.enMarcha)) return;
  e.preventDefault();
  despedida = true;
  Promise.race([sincro.ya().catch(() => {}), wait(8000)]).then(() => app.quit());
});
// Al cerrar no se deja ningún wrangler a medias.
app.on('before-quit', (e) => {
  if (e.defaultPrevented) return;
  try {
    publicador.cancelarTodo();
    cf.cancelarTodo();
  } catch {}
  try {
    minis.taller.cerrar();
    cronometro.cerrar();
    resultados.cerrar();
  } catch {}
});

// ---------- IPC ----------
const handle = (ch, fn) =>
  ipcMain.handle(ch, async (_e, ...args) => {
    try {
      const data = await fn(...args);
      return { ok: true, data, cambios: vivo.sacar() };
    } catch (e) {
      console.error(ch, e);
      return { ok: false, error: e.message || String(e), cambios: vivo.sacar() };
    }
  });

// ---------- sincronización con el móvil ----------
handle('sincro:conectar', (x) => sincro.conectar(x || {}));
handle('sincro:ya', () => sincro.ya({ manual: true }));
handle('sincro:quitar', () => sincro.quitar());
handle('sincro:web', (que) => abrir.url(que === 'clave' ? 'https://github.com/settings/personal-access-tokens/new?name=VITRINA&description=Sincronizar+VITRINA&contents=write&expires_in=365' : 'https://github.com/new?name=vitrina-datos&visibility=private'));

handle('state', () => vivo.completo());

// Miniaturas (o la portada grande de una) para las placas 3D, como bytes.
handle('minis', (ids) => Promise.all((Array.isArray(ids) ? ids : []).slice(0, 400).map((id) => minis.datos(String(id)))));
// Lo mismo, ya comprimido para la gráfica (lo normal); lo de antes queda para las que no lo admiten.
handle('texturas', (ids) => Promise.all((Array.isArray(ids) ? ids : []).slice(0, 400).map((id) => minis.textura(String(id)))));
handle('textura', (id) => (lib.project(id) ? minis.textura(String(id), 't2') : null));
handle('portada', (id) => (lib.project(id) ? fs.promises.readFile(lib.coverPath(id)).catch(() => null) : null));

// La ventana: color de los botones de Windows según la luz, y pantalla completa para revisar.
handle('ventana:tema', (t) => {
  const c = TEMA[t] || TEMA.noche;
  win.setBackgroundColor(c.fondo);
  win.setTitleBarOverlay({ color: '#00000000', symbolColor: c.simbolo, height: 52 });
});
handle('ventana:completa', (si) => {
  if (!TEST) win.setFullScreen(!!si);
  return !!si;
});

// La interfaz avisa cuando ya puede recibir avisos: se entregan los que estaban en cola.
handle('ui:ready', () => {
  cronometro.ver(null);
  uiReady = true;
  while (toastQueue.length) send('toast', toastQueue.shift());
});

handle('pick', async (type) => {
  const r =
    type === 'zip'
      ? await dialog.showOpenDialog(win, { title: 'Elige el ZIP de la web', filters: [{ name: 'ZIP', extensions: ['zip'] }], properties: ['openFile'] })
      : type === 'node'
        ? await dialog.showOpenDialog(win, { title: 'Elige node.exe (Node.js 22.12 o más nuevo)', filters: [{ name: 'Node.js', extensions: ['exe'] }], properties: ['openFile'] })
        : type === 'wrangler'
          ? await dialog.showOpenDialog(win, { title: 'Elige wrangler.js (en node_modules/wrangler/bin)', filters: [{ name: 'wrangler.js', extensions: ['js'] }], properties: ['openFile'] })
          : await dialog.showOpenDialog(win, { title: 'Elige la carpeta de la web (la que tiene index.html)', properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});

async function fillProject(p, source) {
  // Si deja de estar enlazada a su carpeta del buzón, se recuerda cuál era (su ficha no debe crear otra tarjeta).
  if (p.origin) buzon.recordar(p, p.origin, buzonDir());
  if (!source || source.type === 'template') {
    lib.writeTemplate(p.id, p);
  } else if (source.type === 'folder') {
    p.origin = source.path;
    await lib.syncProject(p.id, { force: true });
  } else if (source.type === 'zip') {
    p.origin = null;
    await lib.importZip(p.id, source.path);
    p.filesUpdatedAt = Date.now();
  }
}

handle('project:create', async (fields, source) => {
  const p = lib.createProject(fields);
  try {
    await fillProject(p, source);
  } catch (e) {
    lib.removeProject(p.id);
    throw e;
  }
  if (!p.filesUpdatedAt) p.filesUpdatedAt = Date.now();
  await lib.nuevaVersion(p.id);
  lib.save();
  pushState();
  queueCover(p.id, { force: true });
  return p.id;
});

handle('project:update', (id, patch) => {
  lib.updateProject(id, patch);
  lib.save();
  pushState();
});

handle('project:replace', async (id, source) => {
  const p = lib.project(id);
  await fillProject(p, source);
  if (source.type !== 'folder') {
    p.filesUpdatedAt = Date.now();
    await lib.nuevaVersion(id);
  }
  lib.save();
  pushState();
  send('synced', [id]);
  queueCover(id, { force: true });
});

handle('project:unlink', (id) => {
  const p = lib.project(id);
  buzon.recordar(p, p.origin, buzonDir());
  p.origin = null;
  lib.save();
  pushState();
});

handle('project:delete', async (id) => {
  const dir = lib.webDir(id);
  // Si venía del buzón, se apunta para que no vuelva a aparecer sola en la siguiente pasada.
  buzon.ignorar(lib, lib.project(id), buzonDir());
  publicador.cancelar(id);
  delete vistas[id];
  lib.removeProject(id);
  lib.save();
  if (fs.existsSync(dir)) await shell.trashItem(dir).catch(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.rmSync(lib.coverPath(id), { force: true });
  minis.quita(id);
  pushState();
});

handle('project:zip', async (id, saveAs) => {
  const p = lib.project(id);
  const name = `${p.slug || 'web'}-web.zip`;
  let out;
  if (saveAs) {
    const r = await dialog.showSaveDialog(win, {
      title: 'Guardar ZIP de ' + p.name,
      defaultPath: path.join(app.getPath('downloads'), name),
      filters: [{ name: 'ZIP', extensions: ['zip'] }],
    });
    if (r.canceled) return null;
    out = r.filePath;
  } else {
    out = uniquePath(app.getPath('downloads'), name);
  }
  // Antes de empaquetar, traer la última versión si su carpeta tiene cambios.
  if (p.origin) {
    const r = await lib.syncProject(id).catch(() => ({ changed: false }));
    if (r.changed) {
      lib.save();
      pushState();
      send('synced', [id]);
    }
  }
  return lib.exportZip(id, out);
});

handle('project:sync', async (id) => {
  const r = await lib.syncProject(id, { force: true });
  lib.save();
  pushState();
  if (r.changed) {
    send('synced', [id]);
    queueCover(id, { force: true });
  }
  return r;
});

handle('sync:all', () => syncAll({ manual: true }));

// ---------- venta ----------
// «No interesa»: la web se borra de Cloudflare y su nombre queda bloqueado para no volver a publicarse.
async function quitarPorNoInteres(id) {
  const p = lib.project(id);
  if (!p) return;
  const pub = p.sale && p.sale.publicada;
  const nombre = (pub && !pub.manual && pub.proyecto) || ventas.nombreProyecto(p.slug);
  lib.data.cfBloqueados = lib.data.cfBloqueados || [];
  if (pub && !pub.manual && pub.proyecto) {
    if (!cfConectado()) throw new Error('Para descartarla hay que conectar Cloudflare, para borrar la web allí.');
    publicador.cancelar(id);
    await cf.borrar(pub.proyecto);
    cf.log(`${p.slug}: borrada de Cloudflare por «No interesa» (${pub.proyecto})`);
    p.sale.quitada = { at: Date.now(), url: p.sale.url, proyecto: pub.proyecto }; // por si se deshace
    p.sale.publicada = null;
    p.sale.url = '';
  }
  if (!lib.data.cfBloqueados.includes(nombre)) lib.data.cfBloqueados.push(nombre);
}
// El usuario se arrepiente del «No interesa»: su nombre se desbloquea y, si VITRINA la había quitado de
// Cloudflare y sigue con visto bueno, se vuelve a publicar en la misma dirección.
function volverAInteresar(id) {
  const p = lib.project(id);
  if (!p) return false;
  const nombres = [ventas.nombreProyecto(p.slug), p.sale.quitada && p.sale.quitada.proyecto];
  lib.data.cfBloqueados = (lib.data.cfBloqueados || []).filter((n) => !nombres.includes(n));
  const estaba = p.sale.quitada;
  delete p.sale.quitada;
  if (!estaba) return false;
  if (!cfConectado() || !ventas.aprobadaVigente(p)) return false;
  try {
    return publicador.encolar(id);
  } catch (e) {
    console.error('volver a publicar', e);
    return false;
  }
}
handle('sale:update', async (id, patch) => {
  const p = lib.project(id);
  const vuelve = p && p.sale && p.sale.etapa === 'no-interesa' && patch && 'etapa' in patch && patch.etapa !== 'no-interesa';
  if (patch && patch.etapa === 'no-interesa' && !(p && p.sale && p.sale.etapa === 'no-interesa')) await quitarPorNoInteres(id);
  lib.updateSale(id, patch);
  const publicando = vuelve ? volverAInteresar(id) : false;
  lib.save();
  pushState();
  return { publicando };
});

// Abre el canal de contacto de una web. La dirección se monta aquí con los datos guardados:
// la interfaz solo dice qué abrir y con qué texto.
handle('sale:open', async (id, what, text) => {
  const p = lib.project(id);
  if (!p) throw new Error('No existe esa web');
  const s = p.sale || {};
  // El primer mensaje no sale sin visto bueno (el recordatorio de una web ya enviada, sí).
  if (what !== 'url' && !ventas.aprobadaVigente(p) && ventas.ANTES_DE_ENVIAR.includes(s.etapa))
    throw new Error(`${p.name} aún no tiene tu visto bueno. Ábrela en la vista previa y dáselo antes de enviarla.`);
  if (what === 'whatsapp') {
    const link = ventas.whatsappLink(s.whatsapp, String(text ?? '').slice(0, 4000), lib.settings().whatsappModo);
    if (!link) throw new Error(`${p.name} no tiene un número de WhatsApp apuntado`);
    await abrir.url(link);
    return link;
  }
  if (what === 'instagram') {
    const h = ventas.igHandle(s.instagram);
    if (!h) throw new Error(`${p.name} no tiene Instagram apuntado`);
    if (text) abrir.copiar(text);
    const link = `https://www.instagram.com/${h}/`;
    await abrir.url(link);
    return link;
  }
  if (what === 'facebook') {
    const h = ventas.fbPage(s.facebook);
    if (!h) throw new Error(`${p.name} no tiene Facebook apuntado`);
    if (text) abrir.copiar(text);
    const link = `https://www.facebook.com/${h}`;
    await abrir.url(link);
    return link;
  }
  if (what === 'correo') {
    const { link, entero } = ventas.correoLink(p, String(text ?? '').slice(0, 4000));
    if (!link) throw new Error(`${p.name} no tiene un correo apuntado`);
    if (!entero && text) abrir.copiar(text);
    await abrir.url(link);
    return link;
  }
  if (what === 'url') {
    const u = ventas.httpUrl(s.url);
    if (!u) throw new Error(`${p.name} aún no tiene dirección publicada`);
    await abrir.url(u);
    return u;
  }
  throw new Error('No sé abrir eso');
});

handle('cloudflare:open', async () => {
  const u = lib.settings().cloudflareUrl;
  if (!/^https:\/\//i.test(u)) throw new Error('Revisa la dirección de Cloudflare en Ajustes');
  await abrir.url(u);
  return u;
});

handle('settings:update', (patch) => {
  if (patch && patch.buzonDir && !fs.existsSync(String(patch.buzonDir))) throw new Error('Esa carpeta no existe');
  for (const k of ['cfWrangler', 'cfNode']) if (patch && patch[k] && !fs.existsSync(String(patch[k]))) throw new Error('Ese archivo no existe');
  ventas.updateSettings(lib.data, patch);
  lib.save();
  pushState();
  if (patch && 'buzonDir' in patch) syncAll();
  if (patch && ['buzonDir', 'cfWrangler', 'cfNode'].some((k) => k in patch)) cfRefrescar();
  return true;
});

// ---------- visto bueno ----------
// Qué web está abierta en la vista previa (o ninguna): para saber cuánto se ha mirado.
handle('web:viendo', (id) => cronometro.ver(id && lib.project(String(id)) ? String(id) : null));
// Solo se puede dar a la versión que está cargada en la vista previa.
handle('web:aprobar', async (id) => {
  const p = lib.project(id);
  if (!p) throw new Error('No existe esa web');
  if (!fs.existsSync(path.join(lib.webDir(id), 'index.html'))) throw new Error('Esta web aún no tiene archivos');
  const v = vistas[id];
  if (!v) throw new Error('El visto bueno se da viendo la web: ábrela en la vista previa.');
  if (v.stamp !== (p.filesUpdatedAt || 0)) throw new Error('Ha llegado una versión nueva de esta web mientras la mirabas. Recárgala, mírala y dale entonces el visto bueno.');
  const hash = await lib.firmaAsync(id);
  if ((p.filesUpdatedAt || 0) !== v.stamp) throw new Error('Ha llegado una versión nueva de esta web mientras la mirabas. Recárgala, mírala y dale entonces el visto bueno.');
  p.filesHash = hash;
  ventas.aprobar(p, { hash });
  lib.save();
  pushState();
  let publicando = false;
  if (cfConectado() && cfAuto() && ventas.pendientePublicar(p)) {
    try {
      publicando = publicador.encolar(id);
    } catch (e) {
      console.error('publicar', e);
    }
  }
  return { etapa: p.sale.etapa, publicando, conectado: !!cfConectado() };
});
// Deshacer un visto bueno recién quitado: solo si los archivos siguen siendo los que se aprobaron.
handle('web:reaprobar', (id, sello) => {
  const p = lib.project(id);
  if (!p) throw new Error('No existe esa web');
  if (!sello || typeof sello !== 'object' || !sello.at || (sello.stamp || 0) < (p.filesUpdatedAt || 0)) throw new Error('La web ha cambiado desde entonces: mírala y dale otra vez el visto bueno.');
  if (sello.hash && p.filesHash && sello.hash !== p.filesHash) throw new Error('La web ha cambiado desde entonces: mírala y dale otra vez el visto bueno.');
  if (!p.sale.aprobada) {
    ventas.aprobar(p, { hash: sello.hash || '', now: +sello.at, previa: !!sello.previa });
  }
  lib.save();
  pushState();
  return { etapa: p.sale.etapa };
});
handle('web:desaprobar', (id) => {
  const p = lib.project(id);
  if (!p) throw new Error('No existe esa web');
  publicador.cancelar(id);
  ventas.quitarAprobacion(p);
  lib.save();
  pushState();
  return { etapa: p.sale.etapa };
});

// ---------- Cloudflare ----------
handle('cf:estado', () => cfRefrescar().then(() => cfState()));
handle('cf:login', async () => {
  const h = cf.herramienta();
  if (!h.wrangler) throw new Error(cloudflare.MENSAJES['sin-herramienta']);
  if (!h.node) throw new Error(cloudflare.MENSAJES['sin-node']);
  cfInfo.login = true;
  pushState();
  try {
    // wrangler imprime la dirección de Cloudflare; se abre en el navegador y el usuario pulsa «Allow» allí.
    await cf.login({ onUrl: (u) => abrir.url(u) });
  } finally {
    cfInfo.login = false;
    pushState();
  }
  await cfRefrescar();
  return cfState();
});
handle('cf:login-cancel', () => cf.cancelarLogin());
handle('cf:logout', async () => {
  publicador.cancelarTodo();
  await cf.logout();
  // Sesión cerrada: la comprobación de ahora no debe dar por buena la anterior, aunque whoami tarde.
  Object.assign(cfInfo, { sesion: '', cuentas: [] });
  // Otra cuenta tendría otro subdominio: se olvida el apuntado.
  ventas.updateSettings(lib.data, { cfSubdominio: '' });
  lib.save();
  await cfRefrescar();
  return cfState();
});
// «Probar sin publicar»: la misma orden con --dry-run sobre una web. No publica ni necesita sesión.
handle('cf:probar', async () => {
  const h = cf.herramienta();
  if (!h.wrangler) throw new Error(cloudflare.MENSAJES['sin-herramienta']);
  if (!h.node) throw new Error(cloudflare.MENSAJES['sin-node']);
  const conArchivos = (p) => fs.existsSync(path.join(lib.webDir(p.id), 'index.html'));
  const p = lib.data.projects.find((x) => ventas.pendientePublicar(x) && conArchivos(x)) || lib.data.projects.find((x) => !x.building && conArchivos(x)) || lib.data.projects.find(conArchivos);
  if (!p) throw new Error('No hay ninguna web con archivos para probar');
  cfInfo.probando = true;
  cfInfo.ensayo = null;
  pushState();
  try {
    const r = await cf.ensayo({ proyecto: ventas.nombreProyecto(p.slug), archivos: lib.publishFiles(p.id) });
    cfInfo.ensayo = { ok: true, web: p.name, archivos: r.archivos, at: Date.now() };
  } catch (e) {
    cfInfo.ensayo = { ok: false, web: p.name, error: e.message || String(e), at: Date.now() };
  } finally {
    cfInfo.probando = false;
    pushState();
  }
  return cfInfo.ensayo;
});
// Página de Cloudflare donde el usuario elige, una vez, la dirección workers.dev de su cuenta.
handle('cf:onboarding', (id) => {
  const t = id && publicador.trabajos[id];
  const u = t && t.error && /^https:\/\/dash\.cloudflare\.com\//.test(t.error.abrir || '') ? t.error.abrir : cloudflare.ONBOARDING;
  return abrir.url(u);
});
// Publicar una web (o todas las que esperan en «Publicar»). Solo versiones con visto bueno.
handle('cf:publicar', (id) => {
  if (!cfConectado()) {
    const h = cf.herramienta();
    throw new Error(cloudflare.MENSAJES[!h.wrangler ? 'sin-herramienta' : !h.node ? 'sin-node' : cfInfo.sesion === 'si' ? 'varias-cuentas' : 'sin-sesion']);
  }
  const ids = id === 'todas' ? lib.data.projects.filter((p) => ventas.pendientePublicar(p) && !p.building).map((p) => p.id) : [id];
  let n = 0;
  for (const x of ids) {
    const t = publicador.trabajos[x];
    if (t && t.estado !== 'error') continue;
    if (t) publicador.quitar(x);
    if (publicador.encolar(x)) n++;
  }
  return n;
});
handle('cf:cancelar', (id) => publicador.cancelar(id));
// Quitar una web de Cloudflare: borra su Worker y deja la web en VITRINA, sin dirección y por publicar.
handle('cf:borrar', async (id) => {
  const p = lib.project(id);
  if (!p) throw new Error('No existe esa web');
  const pub = p.sale && p.sale.publicada;
  if (!pub || pub.manual || !pub.proyecto) throw new Error('Esta web no la publicó VITRINA: bórrala desde el panel de Cloudflare.');
  if (!cfConectado()) throw new Error(cloudflare.MENSAJES['sin-sesion']);
  publicador.cancelar(id);
  await cf.borrar(pub.proyecto);
  cf.log(`${p.slug}: quitada de Cloudflare (${pub.proyecto})`);
  p.sale.publicada = null;
  p.sale.url = '';
  if (p.sale.etapa === 'subida') ventas.setEtapa(p, p.sale.aprobada ? 'por-subir' : 'por-revisar');
  lib.save();
  pushState();
  return true;
});
handle('cf:recomprobar', async (id) => {
  const ok = await publicador.recomprobar(id);
  if (ok) lib.save();
  return ok;
});
handle('cf:registro', () => {
  if (!fs.existsSync(cf.logFile)) cf.log('Registro de lo que VITRINA hace con la herramienta de Cloudflare (wrangler).');
  return abrir.path(cf.logFile);
});

// ---------- mejoras ----------
// La interfaz manda el texto y los bytes de las imágenes; el disco solo se toca aquí.
handle('mejora:crear', (pedido) => {
  const alcance = pedido && pedido.alcance === 'todas' ? 'todas' : 'web';
  let web = null;
  if (alcance === 'web') {
    const p = lib.project(pedido && pedido.id);
    if (!p) throw new Error('No existe esa web');
    web = { carpeta: carpetaDe(p).carpeta, nombre: p.name, proyecto: ventas.nombreProyecto(p.slug) };
  }
  const r = mejoras.crear(buzonDir(), { alcance, web, texto: pedido && pedido.texto, imagenes: pedido && pedido.imagenes });
  leerMejoras({ avisar: false });
  sincro.pronto();
  pushState();
  return r.id;
});
handle('mejora:retirar', (id, retirada = true) => {
  mejoras.retirar(buzonDir(), id, retirada !== false);
  leerMejoras({ avisar: false });
  sincro.pronto();
  pushState();
});
handle('mejora:abrir', (id) => abrir.path(id ? mejoras.carpetaDe(buzonDir(), id) : mejoras.dirDe(buzonDir())));
handle('mejoras:leer', () => {
  if (leerMejoras()) pushState();
});

handle('buzon:open', () => abrir.path(buzonDir()));
handle('buzon:restore', () => {
  if (lib.data.buzon) lib.data.buzon.ignoradas = [];
  lib.save();
  return syncAll();
});

// Exporta de golpe los ZIP de las webs con visto bueno que esperan publicación a Descargas/VITRINA-zips-<fecha>/.
handle('zip:all', async () => {
  const list = lib.data.projects.filter((p) => p.sale && ventas.pendientePublicar(p) && !p.building && fs.existsSync(path.join(lib.webDir(p.id), 'index.html')));
  if (!list.length) throw new Error('No hay webs con visto bueno esperando para subir');
  const d = new Date();
  const fecha = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dir = path.join(app.getPath('downloads'), `VITRINA-zips-${fecha}`);
  fs.mkdirSync(dir, { recursive: true });
  const used = new Set();
  const done = [];
  const failed = [];
  let synced = false;
  for (const p of list) {
    try {
      if (p.origin) {
        const r = await lib.syncProject(p.id).catch(() => ({ changed: false }));
        if (r.changed) synced = true;
      }
      let name = `${p.slug || 'web'}-web.zip`;
      for (let n = 2; used.has(name.toLowerCase()); n++) name = `${p.slug || 'web'}-web (${n}).zip`;
      used.add(name.toLowerCase());
      const r = await lib.exportZip(p.id, path.join(dir, name));
      done.push({ id: p.id, name: p.name, file: name, size: r.size });
    } catch (e) {
      console.error('zip', p.id, e);
      failed.push(p.name);
    }
  }
  if (synced) {
    lib.save();
    pushState();
  }
  if (done.length) await abrir.path(dir);
  return { dir, done, failed };
});

handle('project:cover', (id) => queueCover(id, { force: true }));

handle('project:coverFromView', async (id, wcId) => {
  const wc = webContents.fromId(wcId);
  if (!wc) throw new Error('No hay vista previa abierta');
  const img = await wc.capturePage();
  if (img.isEmpty()) throw new Error('La captura salió vacía');
  const size = img.getSize();
  const out = size.width > 800 ? img.resize({ width: 800, quality: 'best' }) : img;
  fs.writeFileSync(lib.coverPath(id), out.toJPEG(86));
  lib.olvidarDisco(id);
  lastCover[id] = Date.now();
  pushState();
});

handle('project:openFolder', (id) => abrir.path(lib.webDir(id)));
handle('project:openOrigin', (id) => abrir.path(lib.project(id).origin));
handle('project:openBrowser', (id) => abrir.url(urlFor(id)));
handle('reveal', (p) => abrir.reveal(p));
handle('library:open', () => abrir.path(lib.root));
handle('clipboard', (text) => {
  abrir.copiar(text);
});

handle('idea:create', (fields) => {
  const i = lib.createIdea(fields);
  lib.save();
  pushState();
  return i.id;
});
handle('idea:update', (id, patch) => {
  lib.updateIdea(id, patch);
  lib.save();
  pushState();
});
handle('idea:delete', (id) => {
  lib.removeIdea(id);
  lib.save();
  pushState();
});
handle('idea:convert', async (ideaId, source) => {
  const idea = lib.idea(ideaId);
  if (!idea) throw new Error('No existe esa idea');
  const p = lib.createProject({
    name: idea.title,
    client: idea.client,
    description: idea.description,
    notes: idea.refs,
    status: 'pendiente',
    building: true,
    ideaId,
  });
  try {
    await fillProject(p, source);
  } catch (e) {
    lib.removeProject(p.id);
    throw e;
  }
  if (!p.filesUpdatedAt) p.filesUpdatedAt = Date.now();
  await lib.nuevaVersion(p.id);
  idea.convertedTo = p.id;
  lib.save();
  pushState();
  queueCover(p.id, { force: true });
  return p.id;
});

// Vista previa como en un móvil o tableta de verdad: tamaño, densidad, táctil
// (pointer:coarse / hover:none) y navegador de móvil.
handle('emulate', async (wcId, mode) => {
  const wc = webContents.fromId(wcId);
  if (!wc) throw new Error('Vista previa no disponible');
  const dbg = wc.debugger;
  if (!dbg.isAttached()) dbg.attach('1.3');
  const cmd = (m, p = {}) => dbg.sendCommand(m, p);
  const d = DEVICES[mode];
  if (!d) {
    await cmd('Emulation.clearDeviceMetricsOverride');
    await cmd('Emulation.setTouchEmulationEnabled', { enabled: false });
    await cmd('Emulation.setEmitTouchEventsForMouse', { enabled: false });
    await cmd('Emulation.setUserAgentOverride', { userAgent: app.userAgentFallback });
  } else {
    await cmd('Emulation.setDeviceMetricsOverride', {
      width: d.width,
      height: d.height,
      deviceScaleFactor: d.deviceScaleFactor,
      mobile: true,
      screenWidth: d.width,
      screenHeight: d.height,
    });
    await cmd('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await cmd('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
    await cmd('Emulation.setUserAgentOverride', { userAgent: d.ua, platform: 'Android' });
  }
  return true;
});

// ---------- contenido (Instagram) ----------
handle('content:render', async () => {
  await content.render({ reshoot: true, onChange: pushState });
});
handle('content:update', async (patch) => {
  const c = content.ensure();
  let repaint = false;
  if (patch.profile) {
    if (patch.profile.handle !== undefined) patch.profile.handle = String(patch.profile.handle).replace(/^@+/, '').trim();
    repaint = patch.profile.handle !== undefined && patch.profile.handle !== c.profile.handle;
    Object.assign(c.profile, patch.profile);
  }
  if (patch.postId) {
    const p = c.posts.find((x) => x.id === patch.postId);
    if (p && typeof patch.caption === 'string') p.caption = patch.caption;
  }
  lib.save();
  pushState();
  if (repaint) content.render({ onChange: pushState }).catch(() => {});
});
handle('content:save', async (id) => {
  const post = content.ensure().posts.find((x) => x.id === id);
  if (post && post.video) {
    const vid = content.vidPath(id);
    if (!fs.existsSync(vid)) throw new Error('No encuentro el vídeo en la carpeta de contenido');
    const dest = uniquePath(app.getPath('downloads'), `${id}.mp4`);
    fs.copyFileSync(vid, dest);
    return dest;
  }
  const src = content.imgPath(id);
  if (!fs.existsSync(src)) throw new Error('La imagen aún se está preparando');
  const out = uniquePath(app.getPath('downloads'), `vitrina-${id}.png`);
  fs.copyFileSync(src, out);
  return out;
});
handle('content:openFolder', () => abrir.path(content.dir));
