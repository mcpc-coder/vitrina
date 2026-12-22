'use strict';
// La puerta de VITRINA en el móvil: contesta a la misma interfaz que en Windows (window.vitrina), pero
// guardándolo todo en el teléfono. La lógica es la del escritorio (library.js, ventas.js, buzon.js…).
(() => {
  const { fs, path, crypto } = Disco;
  const ventas = pedir('./ventas');
  const { Library, slugify } = pedir('./library');
  const buzon = pedir('./buzon');
  const mejoras = pedir('./mejoras');
  const aprendizaje = pedir('./aprendizaje');
  const { Estado } = pedir('./estado');

  const RAIZ = '/biblioteca';
  const BUZON = '/buzon';
  const PROSPECTOS = BUZON + '/_sistema/prospectos.json';
  const MOVIL = '/movil.json';
  const FUERA = '/descargas';
  const DIA = 86400000;
  const COLORES = ['naranja', 'amarillo', 'verde', 'azul', 'rosa', 'lila'];
  const ID = /^[A-Za-z0-9_-]{1,64}$/;

  let lib = null;
  let prospectos = null;
  let movil = {};
  let persistente = null;
  const vistas = {};
  const str = ventas.str;
  const num = (v) => (isFinite(+v) && +v > 0 ? Math.round(+v) : 0);

  // ---------------------------------------------------------------- avisos a la interfaz
  const oyentes = {};
  const emite = (ev, ...a) => (oyentes[ev] || []).forEach((f) => f(...a));
  const vivo = new Estado({ calcular: () => estado(), enviar: (c) => emite('cambios', copiaDe(c)) });
  const tocar = () => vivo.tocar();
  // Lo que ve la interfaz es siempre una copia, como en Windows: si lo cambia, no toca lo guardado.
  function copiaDe(x) {
    if (!x) return x;
    const ap = x.apartados;
    const pr = ap ? ap.prospectos : x.prospectos;
    const c = structuredClone(ap ? { ...x, apartados: { ...ap, prospectos: null } } : { ...x, prospectos: null });
    if (ap) {
      if ('prospectos' in ap) c.apartados.prospectos = pr;
      else delete c.apartados.prospectos;
    } else if ('prospectos' in x) c.prospectos = pr;
    else delete c.prospectos;
    return c;
  }

  // ---------------------------------------------------------------- datos
  const conIndex = (id) => fs.existsSync(path.join(lib.webDir(id), 'index.html'));
  const soloUrl = (p) => !lib.disco(p).hasFiles && !!ventas.httpUrl(p.sale && p.sale.url);
  const ultimo = (r) => String(r || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop();
  // Carpeta de la web en el buzón del ordenador: la que usan las mejoras y las fichas.
  const carpetaDe = (p) => ultimo(p.origin) || ultimo(p.buzon && p.buzon.carpeta) || ultimo(p.buzon && p.buzon.ficha && p.buzon.ficha.carpeta) || p.slug || 'web';

  function guardarMovil(x) {
    Object.assign(movil, x);
    fs.writeFileSync(MOVIL, JSON.stringify(movil));
  }
  function guardar() {
    lib.save();
    if (!movil.cambio || movil.cambio <= (movil.copia || 0)) guardarMovil({ cambio: Date.now(), primera: movil.primera || Date.now() });
    if (persistente === null && navigator.storage && navigator.storage.persist) {
      persistente = false;
      navigator.storage.persist().then((si) => {
        persistente = si;
        tocar();
      }, () => {});
    }
  }
  function leerTodo() {
    lib = new Library(RAIZ);
    lib.load();
    movil = {};
    try {
      movil = JSON.parse(fs.readFileSync(MOVIL, 'utf8')) || {};
    } catch {}
    prospectos = buzon.leerProspectos(BUZON).data;
  }
  function estado() {
    const pendiente = !!movil.cambio && movil.cambio > (movil.copia || 0);
    const desde = movil.copia || movil.primera || 0;
    return {
      ideas: lib.data.ideas,
      libraryDir: RAIZ,
      minisDir: '/minis',
      projects: lib.data.projects.map((p) => {
        const d = lib.disco(p);
        const { historia, ...resto } = p;
        const su = soloUrl(p);
        return {
          ...resto,
          buzon: !!p.buzon,
          hasFiles: d.hasFiles || su, // con solo la dirección también se puede ver y dar el visto bueno
          soloUrl: su,
          originOk: false,
          cover: d.cover,
          mini: d.cover || 0,
          vb: ventas.vistoBueno(p),
          carpeta: carpetaDe(p),
          proyecto: ventas.nombreProyecto(p.slug),
          ogHost: '',
        };
      }),
      equipo: { bateria: false },
      cf: { conectado: false, auto: false, trabajos: {}, cuentas: [], publicadas: 0, limite: 100, subdominio: lib.settings().cfSubdominio || '' },
      mejoras: mejoras.listar(BUZON).map(({ dir, ...m }) => m),
      mejorasDir: mejoras.dirDe(BUZON),
      base: '',
      content: contenido(),
      settings: { ...lib.settings(), whatsappModo: 'wa.me' },
      settingsDefault: ventas.AJUSTES,
      prospectos,
      hallazgos: [],
      buzonDir: '',
      buzonOk: true,
      buzonIgnoradas: 0,
      movil: {
        copia: movil.copia || 0,
        pideCopia: pendiente && desde > 0 && Date.now() - desde > 7 * DIA,
        dias: desde ? Math.floor((Date.now() - desde) / DIA) : 0,
        presentado: !!movil.presentado || !!(lib.data.settings && lib.data.settings.plantillaMensaje),
        nombre: movil.nombre || '',
        persistente: !!persistente,
        aviso3d: !!movil.aviso3d,
      },
    };
  }

  // ---------------------------------------------------------------- imágenes
  async function reducir(blob, ancho = 800) {
    const im = await createImageBitmap(blob).catch(() => {
      throw new Error('Esa imagen no se puede abrir');
    });
    const w = Math.min(ancho, im.width);
    const c = document.createElement('canvas');
    // Las portadas son apaisadas (1,6): de una captura de móvil se queda la parte de arriba.
    const alto = Math.min(im.height, Math.round(im.width / 1.6));
    c.width = w;
    c.height = Math.round((alto * w) / im.width);
    c.getContext('2d').drawImage(im, 0, 0, im.width, alto, 0, 0, c.width, c.height);
    im.close();
    const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.84));
    return new Uint8Array(await b.arrayBuffer());
  }
  async function portadaDe(id) {
    const f = Disco.archivos(lib.webDir(id)).find((r) => r.toLowerCase() === (lib.webDir(id) + '/portada.jpg').toLowerCase());
    if (!f) return false;
    try {
      fs.writeFileSync(lib.coverPath(id), await reducir(new Blob([await Disco.leer(f)])));
      lib.olvidarDisco(id);
      return true;
    } catch (e) {
      console.warn('portada', e.message);
      return false;
    }
  }

  // ---------------------------------------------------------------- lo que entra de fuera se trata como texto
  const obj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  function limpiaVenta(s0, p) {
    const s = obj(s0) ? { ...s0 } : null;
    if (!s) return undefined;
    for (const k of ['pueblo', 'zona', 'sector', 'telefono', 'asunto', 'mensaje', 'recordatorio', 'guionLlamada', 'fotosAjenas', 'prospecto']) s[k] = str(s[k]);
    s.url = ventas.httpUrl(s.url);
    s.whatsapp = ventas.waNumber(s.whatsapp);
    s.instagram = ventas.igHandle(s.instagram);
    s.facebook = ventas.fbPage(s.facebook);
    s.email = ventas.correoDe(s.email);
    s.tipoTelefono = ['movil', 'fijo'].includes(s.tipoTelefono) ? s.tipoTelefono : '';
    s.canal = ventas.CANALES.includes(s.canal) ? s.canal : '';
    s.prob = ventas.prob01(s.prob);
    s.confirmar = ventas.cleanConfirmar(s.confirmar);
    s.etapa = ventas.ETAPAS.includes(s.etapa) ? s.etapa : '';
    const fe = {};
    for (const k of ventas.ETAPAS) if (obj(s.fechas) && num(s.fechas[k])) fe[k] = num(s.fechas[k]);
    s.fechas = fe;
    s.recordadoAt = num(s.recordadoAt) || null;
    const sello = (x) => ({ at: num(x.at), stamp: num(x.stamp), ...(x.previa ? { previa: true } : {}), ...(x.hash ? { hash: str(x.hash, 80) } : {}) });
    s.aprobada = obj(s.aprobada) && num(s.aprobada.at) ? sello(s.aprobada) : null;
    if (obj(s.publicada) && num(s.publicada.at)) {
      const x = s.publicada;
      s.publicada = { ...sello(x), ...(x.manual ? { manual: true } : {}) };
      if (x.proyecto) s.publicada.proyecto = ventas.nombreProyecto(str(x.proyecto, 80));
      if (x.url) s.publicada.url = ventas.httpUrl(x.url);
      if (x.version) s.publicada.version = str(x.version, 80);
      if (typeof x.og === 'string' || typeof x.og === 'boolean') s.publicada.og = typeof x.og === 'string' ? str(x.og, 600) : x.og;
    } else s.publicada = null;
    const imp = ventas.importe(s.importe);
    if (imp == null) delete s.importe;
    else s.importe = imp;
    if (obj(s.avisar) && num(s.avisar.at)) s.avisar = { at: num(s.avisar.at), nota: str(s.avisar.nota, 300) };
    else delete s.avisar;
    const d = ventas.cleanDiario(s.diario);
    if (d.length) s.diario = d;
    else delete s.diario;
    const vn = ventas.CANALES.filter((v) => Array.isArray(s.viasNo) && s.viasNo.includes(v));
    if (vn.length) s.viasNo = vn;
    else delete s.viasNo;
    if (obj(s.descarte) && ventas.DESCARTES.includes(s.descarte.motivo)) s.descarte = { motivo: s.descarte.motivo, at: num(s.descarte.at) || Date.now() };
    else delete s.descarte;
    if (obj(s.quitada)) s.quitada = { at: num(s.quitada.at), url: ventas.httpUrl(s.quitada.url), proyecto: ventas.nombreProyecto(str(s.quitada.proyecto, 80)) };
    else delete s.quitada;
    if (!s.etapa) delete s.etapa;
    void p;
    return s;
  }
  function limpiaWeb(p) {
    if (!obj(p) || !ID.test(String(p.id)) || !str(p.name, 200)) return null;
    const o = { ...p, id: String(p.id), name: str(p.name, 200), slug: slugify(p.slug || p.name) };
    for (const k of ['client', 'description', 'price', 'notes', 'captureQuery', 'filesHash']) o[k] = str(p[k]);
    o.status = ['pendiente', 'revision', 'vendida'].includes(p.status) ? p.status : 'pendiente';
    o.building = p.building === true;
    o.origin = typeof p.origin === 'string' && p.origin ? str(p.origin, 600) : null;
    o.zipExclude = (Array.isArray(p.zipExclude) ? p.zipExclude : []).map((x) => str(x, 300)).filter(Boolean);
    o.ideaId = p.ideaId && ID.test(String(p.ideaId)) ? String(p.ideaId) : null;
    for (const k of ['originStamp', 'filesUpdatedAt', 'createdAt', 'statusAt', 'syncedAt']) if (k in p) o[k] = num(p[k]);
    const s = limpiaVenta(p.sale, o);
    if (s) o.sale = s;
    else delete o.sale;
    if (!obj(p.historia)) delete o.historia;
    if (!obj(p.buzon)) delete o.buzon;
    return o;
  }
  // Una biblioteca entera (vitrina.json), limpia. Si no lo es, da error antes de tocar nada.
  function limpiaBiblioteca(d) {
    if (!obj(d) || !Array.isArray(d.projects)) throw new Error('Ese archivo no es una biblioteca de VITRINA. No se ha tocado nada.');
    const webs = d.projects.map(limpiaWeb);
    if (webs.some((x) => !x) || new Set(webs.map((x) => x.id)).size !== webs.length) throw new Error('Esa biblioteca de VITRINA está dañada: hay webs a medias. No se ha tocado nada.');
    const o = { version: 1, projects: webs, ideas: [] };
    for (const i of Array.isArray(d.ideas) ? d.ideas : []) {
      if (!obj(i) || !ID.test(String(i.id))) continue;
      o.ideas.push({
        id: String(i.id),
        title: str(i.title, 300) || 'Idea sin título',
        client: str(i.client, 300),
        description: str(i.description),
        refs: str(i.refs),
        color: COLORES.includes(i.color) ? i.color : 'naranja',
        createdAt: num(i.createdAt) || Date.now(),
        ...(num(i.updatedAt) ? { updatedAt: num(i.updatedAt) } : {}),
        convertedTo: i.convertedTo && ID.test(String(i.convertedTo)) ? String(i.convertedTo) : null,
      });
    }
    if (obj(d.ventas)) o.ventas = { v: num(d.ventas.v) || 1, desde: num(d.ventas.desde) || Date.now(), ...(num(d.ventas.vistoBuenoDesde) ? { vistoBuenoDesde: num(d.ventas.vistoBuenoDesde) } : {}) };
    if (obj(d.settings)) {
      ventas.updateSettings(o, Object.fromEntries(Object.entries(d.settings).filter(([k]) => k !== 'cloudflareUrl' || /^https:\/\/\S+$/i.test(String(d.settings[k])))));
    }
    if (obj(d.buzon) && Array.isArray(d.buzon.ignoradas)) o.buzon = { ignoradas: d.buzon.ignoradas.map((x) => str(x, 600)).filter(Boolean) };
    if (Array.isArray(d.cfBloqueados)) o.cfBloqueados = d.cfBloqueados.map((x) => str(x, 80)).filter(Boolean);
    if (obj(d.content) && obj(d.content.profile) && Array.isArray(d.content.posts)) {
      const pr = d.content.profile;
      o.content = {
        profile: { name: str(pr.name, 200), handle: str(pr.handle, 60), bio: str(pr.bio, 1000), why: str(pr.why, 1000), alternatives: (Array.isArray(pr.alternatives) ? pr.alternatives : []).map((x) => str(x, 100)).filter(Boolean) },
        posts: d.content.posts
          .filter((x) => obj(x) && ID.test(String(x.id)))
          .map((x) => ({ id: String(x.id), template: 'manifiesto', title: str(x.title, 200), caption: str(x.caption, 5000), ...(x.video ? { video: true } : {}) })),
      };
    }
    Library.prototype.migrateVentas.call({ data: o });
    return o;
  }

  // JSON suelto, varios seguidos o metido entre comillas de código, como sale de un chat.
  function leeJson(txt) {
    const t = String(txt || '').replace(/^\uFEFF/, '').trim();
    try {
      return [JSON.parse(t)];
    } catch {}
    const out = [];
    let nivel = 0;
    let ini = -1;
    let com = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (com) {
        if (c === '\\') i++;
        else if (c === '"') com = false;
        continue;
      }
      if (c === '"' && nivel) com = true;
      else if (c === '{' || c === '[') {
        if (!nivel++) ini = i;
      } else if ((c === '}' || c === ']') && nivel && !--nivel) {
        try {
          out.push(JSON.parse(t.slice(ini, i + 1)));
        } catch {}
      }
    }
    if (!out.length) throw new Error('No encuentro datos de VITRINA ahí. Tiene que ser una ficha o una lista de prospectos en JSON.');
    return out;
  }
  const esFicha = (x) => obj(x) && !Array.isArray(x.projects) && !Array.isArray(x.prospectos) && !!(str(x.nombre, 160) || str(x.slug, 80) || str(x.carpeta, 300)) && !('negocio' in x);
  const esProspecto = (x) => obj(x) && !!str(x.negocio, 200);

  // ---------------------------------------------------------------- traer datos: primero se mira, luego se aplica
  const lotes = new Map();
  async function mirar(archivos, texto) {
    const L = { fichas: [], prospectos: null, copia: null };
    const mete = (v, nombre) => {
      if (obj(v) && Array.isArray(v.projects)) {
        L.copia = { datos: limpiaBiblioteca(v), zip: null };
        return;
      }
      if (obj(v) && Array.isArray(v.prospectos)) {
        if (!v.prospectos.some(esProspecto)) throw new Error('Esa lista de prospectos está vacía');
        L.prospectos = v;
        return;
      }
      const l = Array.isArray(v) ? v : [v];
      if (l.length && l.every(esProspecto)) L.prospectos = { prospectos: l };
      else if (l.length && l.every(esFicha)) for (const x of l) L.fichas.push(buzon.cleanFicha(x, slugify(x.nombre || nombre)));
      else throw new Error(`${nombre || 'Ese texto'} no es de VITRINA. No se ha tocado nada.`);
    };
    for (const f of archivos || []) {
      const cab = new Uint8Array(await f.slice(0, 4).arrayBuffer());
      if ((cab[0] === 0x50 && cab[1] === 0x4b) || /\.zip$/i.test(f.name)) {
        const z = await Zip.leer(f);
        const v = z.filter((e) => /(^|\/)vitrina\.json$/i.test(e.nombre)).sort((a, b) => a.nombre.length - b.nombre.length)[0];
        if (!v) throw new Error(z.some((e) => /(^|\/)index\.html$/i.test(e.nombre)) ? 'Ese ZIP es de una web. Para meterla, usa «Añadir web».' : 'Ese ZIP no es de VITRINA. No se ha tocado nada.');
        let d;
        const txt = new TextDecoder().decode(await v.leer());
        try {
          d = JSON.parse(txt.replace(/^\uFEFF/, ''));
        } catch {
          throw new Error('El vitrina.json de ese ZIP está roto. No se ha tocado nada.');
        }
        L.copia = { datos: limpiaBiblioteca(d), zip: z, base: v.nombre.slice(0, -'vitrina.json'.length), fecha: v.mtime };
        const pr = z.find((e) => e.nombre === L.copia.base + 'prospectos.json');
        if (pr) mete(JSON.parse(new TextDecoder().decode(await pr.leer())), 'prospectos.json');
      } else {
        const t = await f.text();
        if (/^\s*<(!doctype|html)/i.test(t)) throw new Error('Eso es una página web. Para meterla, usa «Añadir web».');
        for (const v of leeJson(t)) mete(v, f.name);
      }
    }
    if (texto && texto.trim()) for (const v of leeJson(texto)) mete(v, '');
    if (!L.fichas.length && !L.prospectos && !L.copia) throw new Error('No hay nada que traer');
    const token = crypto.randomBytes(4).toString('hex');
    lotes.clear();
    lotes.set(token, L);
    const c = L.copia;
    const conArchivos = c && c.zip ? c.datos.projects.filter((p) => c.zip.some((e) => e.nombre.toLowerCase() === `${c.base}webs/${p.id}/index.html`.toLowerCase())).length : 0;
    return {
      token,
      fichas: L.fichas.map((f) => ({ nombre: f.nombre || f.slug, hay: !!deFicha(f) })),
      prospectos: L.prospectos ? L.prospectos.prospectos.filter(esProspecto).length : 0,
      habiaProspectos: prospectos ? prospectos.prospectos.length : 0,
      copia: c && {
        webs: c.datos.projects.length,
        nombres: c.datos.projects.slice(0, 6).map((p) => p.name),
        conArchivos,
        ideas: c.datos.ideas.length,
        fecha: c.fecha || 0,
        zip: !!c.zip,
        yaEstan: c.datos.projects.filter((p) => lib.project(p.id)).length,
      },
      aqui: lib.data.projects.length + lib.data.ideas.length,
    };
  }
  function deFicha(f) {
    const c = ultimo(f.carpeta).toLowerCase();
    return (
      lib.data.projects.find((p) => c && carpetaDe(p).toLowerCase() === c) ||
      lib.data.projects.find((p) => p.slug === slugify(f.slug)) ||
      lib.data.projects.find((p) => f.nombre && slugify(p.name) === slugify(f.nombre)) ||
      null
    );
  }
  const segura = (r) => !!r && !r.split('/').some((x) => !x || x === '.' || x === '..');
  async function traer(token, modo) {
    const L = lotes.get(token);
    if (!L) throw new Error('Vuelve a elegir el archivo');
    const out = { nuevas: 0, puestas: 0, prospectos: 0, webs: 0 };
    const colocar = [];
    let junta = null;
    // Con el móvil vacío no hay nada que juntar: entra la copia entera, también tu presentación y tus ajustes.
    if (L.copia && !lib.data.projects.length && !lib.data.ideas.length) modo = 'sustituir';
    if (L.copia) {
      const { datos, zip, base } = L.copia;
      // Qué webs entran: al juntar, solo las que no están (o las que aquí no tienen archivos).
      const aqui = new Set(lib.data.projects.map((p) => p.id));
      junta = datos.projects.map((p) => ({ p, nueva: modo === 'sustituir' || !aqui.has(p.id), archivos: modo === 'sustituir' || !aqui.has(p.id) || !conIndex(p.id) }));
      if (zip) {
        const quiero = new Map(junta.filter((x) => x.archivos).map((x) => [x.p.id, x]));
        let tanda = [];
        let peso = 0;
        const suelta = async () => {
          if (tanda.length) colocar.push(...(await Disco.apartar(tanda)));
          tanda = [];
          peso = 0;
        };
        for (const e of zip) {
          if (!e.nombre.startsWith(base)) continue;
          const r = e.nombre.slice(base.length);
          if (!segura(r)) continue;
          const m = r.match(/^(webs)\/([^/]+)\/(.+)$/) || r.match(/^(portadas)\/([^/]+)\.jpg$/i);
          let ruta = '';
          if (m && quiero.has(m[2])) ruta = `${RAIZ}/${r}`;
          else if (/^contenido\/[^/]+\.(png|mp4)$/i.test(r) && (modo === 'sustituir' || !fs.existsSync(`${RAIZ}/${r}`))) ruta = `${RAIZ}/${r}`;
          else if (/^mejoras\/[^/]+\/(\d{2}\.(png|jpg|webp|gif)|pedido\.json|respuesta\.json)$/.test(r) && mejoras.ID.test(r.split('/')[1]) && (modo === 'sustituir' || !fs.existsSync(`${BUZON}/_sistema/${r}`))) {
            // Los textos pequeños van a la memoria; se escriben al final, con lo demás.
            const d = await e.leer();
            if (/\.json$/.test(r)) JSON.parse(new TextDecoder().decode(d));
            colocar.push({ ruta: `${BUZON}/_sistema/${r}`, texto: d });
            continue;
          }
          if (!ruta) continue;
          const datosE = await e.leer();
          if (m && m[1] === 'webs') {
            const x = quiero.get(m[2]);
            if (r.toLowerCase() === `webs/${m[2]}/index.html`.toLowerCase()) x.index = true;
          }
          tanda.push({ ruta, datos: datosE, mtime: e.mtime });
          peso += datosE.length;
          if (peso > 12e6) await suelta();
        }
        await suelta();
      }
    }
    // A partir de aquí no se espera a nada: entra todo de una vez o no entra nada.
    if (junta) {
      const { datos, zip } = L.copia;
      if (fs.existsSync(lib.file)) fs.copyFileSync(lib.file, RAIZ + '/vitrina.antes-de-traer.json');
      if (modo === 'sustituir') {
        const quedan = new Set(datos.projects.map((p) => p.id));
        for (const p of lib.data.projects) {
          if (zip || !quedan.has(p.id)) {
            fs.rmSync(lib.webDir(p.id));
            fs.rmSync(lib.coverPath(p.id));
          }
        }
        if (zip) {
          fs.rmSync(RAIZ + '/contenido');
          fs.rmSync(mejoras.dirDe(BUZON));
        }
        const antes = lib.data.settings;
        lib.data = datos;
        if (!lib.data.settings && antes) lib.data.settings = antes;
        out.webs = datos.projects.length;
      } else {
        for (const x of junta) {
          if (x.nueva) {
            lib.data.projects.push(x.p);
            out.webs++;
          } else if (x.index) {
            // Ya estaba, pero sin archivos: se le ponen los de la copia.
            const p = lib.project(x.p.id);
            p.filesUpdatedAt = x.p.filesUpdatedAt || Date.now();
            p.filesHash = x.p.filesHash || '';
            out.puestas++;
          }
        }
        for (const i of datos.ideas) if (!lib.idea(i.id)) lib.data.ideas.push(i);
        if (!(lib.data.settings && lib.data.settings.plantillaMensaje) && datos.settings) lib.data.settings = { ...datos.settings, ...(lib.data.settings || {}) };
        if (!movil.contenido && datos.content) lib.data.content = datos.content;
      }
      for (const x of colocar) if (x.texto) fs.writeFileSync(x.ruta, x.texto);
      Disco.colocar(colocar.filter((x) => x.nodo));
      lib.olvidarDisco();
      for (const id of Object.keys(vistas)) delete vistas[id];
    }
    if (L.prospectos) {
      fs.writeFileSync(PROSPECTOS, JSON.stringify(L.prospectos));
      prospectos = buzon.leerProspectos(BUZON).data;
      out.prospectos = prospectos.prospectos.length;
    }
    for (const f of L.fichas) {
      let p = deFicha(f);
      if (p) {
        if (buzon.applyFicha(p, f)) out.puestas++;
      } else {
        p = lib.createProject({ name: f.nombre || f.slug, client: f.cliente, description: f.descripcion, notes: f.notas, slug: f.slug, building: false });
        buzon.applyFicha(p, f, { fresh: true });
        if (!p.sale.fechas[p.sale.etapa]) p.sale.fechas[p.sale.etapa] = Date.now();
        out.nuevas++;
      }
    }
    guardar();
    guardarMovil({ presentado: movil.presentado || !!(lib.data.settings && lib.data.settings.plantillaMensaje) });
    lotes.clear();
    tocar();
    return out;
  }

  // La copia tiene la misma forma que la carpeta «biblioteca» de Windows, para poder volver.
  async function hacerCopia() {
    const l = [];
    const pon = (ruta, nombre) => l.push({ nombre: 'biblioteca/' + nombre, datos: () => Disco.leer(ruta), mtime: fs.statSync(ruta).mtimeMs });
    pon(lib.file, 'vitrina.json');
    for (const r of Disco.archivos(RAIZ)) {
      const n = r.slice(RAIZ.length + 1);
      if (/^(webs|portadas|contenido)\//.test(n) && !/\/\.nuevo-|\.viejo-/.test('/' + n)) pon(r, n);
    }
    if (fs.existsSync(PROSPECTOS)) pon(PROSPECTOS, 'prospectos.json');
    for (const r of Disco.archivos(mejoras.dirDe(BUZON))) pon(r, 'mejoras/' + r.slice(mejoras.dirDe(BUZON).length + 1));
    const blob = await Zip.crear(l);
    const d = new Date();
    const dos = (x) => String(x).padStart(2, '0');
    return { nombre: `copia-vitrina-${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}.zip`, blob, webs: lib.data.projects.length };
  }

  // ---------------------------------------------------------------- la web, en una sola página, para verla sin internet
  const TIPOS = { css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', ico: 'image/x-icon', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', txt: 'text/plain', glb: 'model/gltf-binary', wasm: 'application/wasm' };
  const ext = (r) => (r.match(/\.([a-z0-9]+)$/i) || ['', ''])[1].toLowerCase();
  const b64 = (u8, tipo) =>
    new Promise((ok, mal) => {
      const fr = new FileReader();
      fr.onload = () => ok(fr.result);
      fr.onerror = () => mal(fr.error);
      fr.readAsDataURL(new Blob([u8], { type: tipo }));
    });
  async function paginaDe(id, pagina = 'index.html') {
    const dir = lib.webDir(id);
    const hay = new Map(Disco.archivos(dir).map((r) => [r.slice(dir.length + 1).toLowerCase(), r]));
    const memo = new Map();
    const td = new TextDecoder();
    // Dirección escrita en un archivo → archivo de la web, o ''.
    const busca = (u, desde) => {
      if (!u || /^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(u)) return '';
      let r = u.split(/[?#]/)[0];
      try {
        r = decodeURIComponent(r);
      } catch {}
      const carpeta = desde.includes('/') ? desde.slice(0, desde.lastIndexOf('/')) : '';
      const k = path.resolve('/' + (r.startsWith('/') ? '' : carpeta), r.replace(/^\/+/, '')).slice(1).toLowerCase();
      return hay.has(k) ? k : '';
    };
    const cambia = async (txt, re, fn) => {
      const l = [...txt.matchAll(re)];
      if (!l.length) return txt;
      const v = await Promise.all(l.map(fn));
      let o = '';
      let i = 0;
      l.forEach((m, k) => {
        o += txt.slice(i, m.index) + (v[k] ?? m[0]);
        i = m.index + m[0].length;
      });
      return o + txt.slice(i);
    };
    const css = async (t, de) => {
      t = await cambia(t, /@import\s+(?:url\()?\s*["']?([^"')\s;]+)["']?\s*\)?/gi, async (m) => {
        const k = busca(m[1], de);
        return k && k !== de ? `@import url("${await dato(k)}")` : null;
      });
      return cambia(t, /url\(\s*(["']?)([^"')]+)\1\s*\)/gi, async (m) => {
        const k = busca(m[2], de);
        return k && k !== de ? `url("${await dato(k)}")` : null;
      });
    };
    const js = (t, de) =>
      cambia(t, /(["'`])([^"'`\n\\$]{3,200}\.(?:png|jpe?g|webp|svg|gif|avif|mp4|webm|mp3|glb|json|woff2?))\1/g, async (m) => {
        const k = busca(m[2], pagina) || busca(m[2], de);
        return k ? `"${await dato(k)}"` : null;
      });
    function dato(k) {
      if (!memo.has(k))
        memo.set(
          k,
          (async () => {
            const u = await Disco.leer(hay.get(k));
            const e = ext(k);
            if (e === 'css') return b64(new TextEncoder().encode(await css(td.decode(u), k)), TIPOS.css + ';charset=utf-8');
            if (e === 'js') return b64(new TextEncoder().encode(await js(td.decode(u), k)), TIPOS.js + ';charset=utf-8');
            return b64(u, TIPOS[e] || 'application/octet-stream');
          })()
        );
      return memo.get(k);
    }
    const k0 = busca(pagina, '');
    if (!k0) throw new Error('Esta web aún no tiene archivos');
    let h = td.decode(await Disco.leer(hay.get(k0)));
    if (hay.size > 1) {
      h = await cambia(h, /(\s(?:src|href|poster|data-src|data-bg|content)\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi, async (m) => {
        const k = busca(m[2] ?? m[3], k0);
        return k && !/^html?$/.test(ext(k)) ? `${m[1]}"${await dato(k)}"` : null;
      });
      h = await cambia(h, /(\ssrcset\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi, async (m) => {
        if (/data:/.test(m[2] ?? m[3])) return null;
        const v = await Promise.all((m[2] ?? m[3]).split(',').map(async (t) => {
          const [u, ...r] = t.trim().split(/\s+/);
          const k = busca(u, k0);
          return [k ? await dato(k) : u, ...r].join(' ');
        }));
        return `${m[1]}"${v.join(', ')}"`;
      });
      h = await css(h, k0);
      h = await js(h, k0);
    }
    return { html: h, stamp: (lib.project(id) || {}).filesUpdatedAt || 0, paginas: [...hay.keys()].filter((k) => /\.html?$/.test(k)) };
  }

  // ---------------------------------------------------------------- contenido (Instagram), pintado con un lienzo
  const CONT = RAIZ + '/contenido';
  const SEED = {
    profile: { name: 'Tu nombre · webs', handle: 'tu_usuario', bio: 'Webs para negocios de tu zona.\nEncargos por privado', why: 'Es un ejemplo: pulsa «Editar perfil» y pon tu nombre, tu usuario y tu biografía.', alternatives: [] },
    posts: [{ id: 'presentacion', template: 'manifiesto', title: 'Presentación', caption: 'Hago webs para negocios de la zona.\n\nSi tienes un negocio y quieres una, escríbeme por privado.\n\n#diseñoweb #webdesign #desarrolloweb' }],
  };
  const cont = () => (lib.data.content ||= structuredClone(SEED));
  const sello = (n) => (fs.existsSync(`${CONT}/${n}`) ? Math.round(fs.statSync(`${CONT}/${n}`).mtimeMs) : 0);
  let pintando = null;
  function contenido() {
    const c = cont();
    return { ...c, dir: CONT, rendering: !!pintando, avatar: sello('perfil.png'), posts: c.posts.map((p) => ({ ...p, img: sello(p.id + '.png'), vid: p.video ? sello(p.id + '.mp4') : 0 })) };
  }
  async function pintar() {
    if (pintando) return pintando;
    pintando = (async () => {
      const PAPEL = '#F2EADB', TINTA = '#141110', ROJO = '#FF4F1F';
      const letra = (n, w, f) => new FontFace(n, `url(fonts/${f}.woff2)`, { weight: String(w) }).load().then((x) => document.fonts.add(x));
      await Promise.all([letra('Barlow', 500, 'barlow-500'), letra('Barlow', 600, 'barlow-600'), letra('Barlow Condensed', 700, 'barlow-condensed-700')]);
      const lienzo = (h) => {
        const c = document.createElement('canvas');
        c.width = 1080;
        c.height = h;
        return [c, c.getContext('2d')];
      };
      const caja = (g, x, y, w, h, r) => {
        g.beginPath();
        g.roundRect(x, y, w, h, r);
      };
      const guardaPng = async (c, n) => fs.writeFileSync(`${CONT}/${n}.png`, new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/png'))).arrayBuffer()));
      const bola = (g, x, y, r) => {
        g.fillStyle = ROJO;
        g.beginPath();
        g.arc(x, y, r, 0, 7);
        g.fill();
      };
      let [c, g] = lienzo(1080);
      g.fillStyle = PAPEL;
      g.fillRect(0, 0, 1080, 1080);
      g.strokeStyle = TINTA;
      g.lineWidth = 22;
      g.setLineDash([44, 26]);
      caja(g, 218, 413, 488, 408, 26);
      g.stroke();
      bola(g, 699, 424, 175);
      await guardaPng(c, 'perfil');
      const d = cont();
      const webs = [];
      for (const p of lib.data.projects) {
        if (webs.length === 3) break;
        if (!lib.disco(p).cover) continue;
        const im = await createImageBitmap(new Blob([await Disco.leer(lib.coverPath(p.id))])).catch(() => null);
        if (im) webs.push([p.name, im]);
      }
      for (const post of d.posts) {
        if (post.video) continue;
        [c, g] = lienzo(1350);
        g.fillStyle = TINTA;
        g.fillRect(0, 0, 1080, 1350);
        g.strokeStyle = g.fillStyle = PAPEL;
        g.lineWidth = 3.5;
        g.setLineDash([8, 5]);
        caja(g, 66, 68, 32, 26, 5);
        g.stroke();
        bola(g, 99, 67, 11);
        g.fillStyle = PAPEL;
        g.textBaseline = 'middle';
        g.font = '700 32px "Barlow Condensed"';
        if ('letterSpacing' in g) g.letterSpacing = '5px';
        g.fillText('WEBS', 126, 78);
        if ('letterSpacing' in g) g.letterSpacing = '0px';
        g.globalAlpha = 0.62;
        g.font = '500 27px Barlow';
        g.textAlign = 'right';
        g.fillText('@' + d.profile.handle, 1016, 78);
        g.font = '500 25px Barlow';
        g.fillText('Encargos por privado', 1016, 1283);
        g.textAlign = 'left';
        g.fillText('Diseño y código', 64, 1283);
        g.globalAlpha = 1;
        g.font = '700 160px "Barlow Condensed"';
        g.textBaseline = 'alphabetic';
        ['WEBS PARA', 'NEGOCIOS', 'DE LA'].forEach((t, i) => g.fillText(t, 64, 320 + i * 138));
        g.fillStyle = g.strokeStyle = ROJO;
        g.lineWidth = 7;
        g.setLineDash([20, 13]);
        const w = g.measureText('ZONA.').width;
        caja(g, 68, 624, w + 42, 146, 18);
        g.stroke();
        g.fillText('ZONA.', 88, 754);
        webs.forEach(([n, im], i) => {
          const x = 64 + i * 326;
          g.save();
          caja(g, x, 830, 300, 188, 14);
          g.clip();
          const k = Math.max(300 / im.width, 188 / im.height);
          g.drawImage(im, x + (300 - im.width * k) / 2, 830, im.width * k, im.height * k);
          g.restore();
          g.fillStyle = PAPEL;
          g.font = '600 30px Barlow';
          let t = n;
          while (g.measureText(t).width > 300 && t.length > 4) t = t.slice(0, -2).trimEnd() + '…';
          g.fillText(t, x, 1062);
        });
        await guardaPng(c, post.id);
      }
    })().finally(() => (pintando = null));
    return pintando;
  }

  // ---------------------------------------------------------------- abrir fuera
  // Siempre dentro de la pulsación, antes de cualquier espera: si no, el móvil bloquea la ventana.
  function abrir(url) {
    if (window.__abre) return window.__abre(url); // pruebas
    if (/^(tel|mailto):/i.test(url)) {
      location.href = url;
      return true;
    }
    const w = window.open(url, '_blank');
    if (w) {
      try {
        w.opener = null;
      } catch {}
      return true;
    }
    emite('bloqueada', url);
    return false;
  }
  function copiarYa(t) {
    t = String(t ?? '');
    const viejo = () => {
      const a = document.createElement('textarea');
      a.value = t;
      a.style.cssText = 'position:fixed;opacity:0;top:0';
      document.body.appendChild(a);
      a.select();
      const ok = document.execCommand('copy');
      a.remove();
      if (!ok) throw new Error('El móvil no ha dejado copiar. Mantén pulsado el texto y cópialo a mano.');
    };
    return navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(t).catch(viejo) : Promise.resolve().then(viejo);
  }

  // ---------------------------------------------------------------- órdenes
  async function ponArchivos(p, source) {
    // Si estaba enlazada a su carpeta del ordenador, se recuerda cuál era: al volver allí no saldrá repetida.
    if (p.origin) p.buzon = { ...(p.buzon || {}), carpeta: p.origin.replace(/[\\/]+$/, '').toLowerCase() };
    if (!source || source.type === 'template') lib.writeTemplate(p.id, p);
    else if (source.type === 'nada') return;
    else {
      const f = source.file;
      if (!f) throw new Error('Elige el archivo de la web');
      let l;
      const cab = new Uint8Array(await f.slice(0, 4).arrayBuffer());
      if (cab[0] === 0x50 && cab[1] === 0x4b) {
        const z = await Zip.leer(f);
        if (z.some((e) => /(^|\/)vitrina\.json$/i.test(e.nombre))) throw new Error('Ese ZIP es una copia de VITRINA. Se trae desde Ajustes → «Traer mis datos».');
        l = [];
        for (const e of z) l.push({ nombre: e.nombre, datos: await e.leer() });
      } else {
        const t = await f.text();
        if (!/<(!doctype|html|head|body|title|meta|div|h1)\b/i.test(t.slice(0, 5000))) throw new Error('Ese archivo no es ni un ZIP ni una página web');
        l = [{ nombre: 'index.html', datos: new Uint8Array(await f.arrayBuffer()) }];
      }
      await lib.importZip(p.id, l);
      p.origin = null;
    }
    p.filesUpdatedAt = Date.now();
    await lib.nuevaVersion(p.id);
    await portadaDe(p.id);
    lib.olvidarDisco(p.id);
  }
  const web = (id) => {
    const p = lib.project(id);
    if (!p) throw new Error('No existe esa web');
    return p;
  };
  const cronometro = new aprendizaje.Cronometro({
    delante: () => !document.hidden,
    apuntar: (id, s) => {
      const p = lib.project(id);
      if (!p) return;
      const h = ventas.ensureHistoria(p);
      h.segundos = Math.round((h.segundos || 0) + s);
      lib.save();
      Disco.volcar().catch(() => {});
    },
  });
  const descarga = async (ruta, nombre) => {
    const u = await Disco.leer(ruta);
    return { nombre, blob: new Blob([u], { type: TIPOS[ext(nombre)] || 'application/octet-stream' }), size: u.length };
  };

  const ORDENES = {
    state: () => vivo.completo(),
    'ui:ready': () => cronometro.ver(null),
    'project:create': async (fields, source, venta) => {
      const p = lib.createProject({ ...fields, building: !!fields.building });
      try {
        await ponArchivos(p, source);
        if (venta) {
          const url = ventas.httpUrl(venta.url);
          if (venta.url && !url) throw new Error('Esa dirección no parece una página web');
          if (source && source.type === 'nada') p.sale.url = url;
          else if (url) p.sale.url = url;
          const { url: _u, ...v } = venta;
          ventas.updateSale(p, v);
        }
      } catch (e) {
        fs.rmSync(lib.webDir(p.id));
        lib.removeProject(p.id);
        throw e;
      }
      guardar();
      tocar();
      return p.id;
    },
    'project:update': (id, patch) => {
      lib.updateProject(id, patch);
      guardar();
      tocar();
    },
    'project:replace': async (id, source) => {
      await ponArchivos(web(id), source);
      guardar();
      tocar();
      emite('synced', [id]);
    },
    'project:unlink': (id) => {
      const p = web(id);
      p.buzon = { ...(p.buzon || {}), carpeta: String(p.origin || '').toLowerCase() };
      p.origin = null;
      guardar();
      tocar();
    },
    'project:delete': (id) => {
      const p = web(id);
      const c = (p.origin || (p.buzon && p.buzon.carpeta) || '').replace(/[\\/]+$/, '').toLowerCase();
      if (c) {
        const b = (lib.data.buzon ||= {});
        b.ignoradas = [...new Set([...(b.ignoradas || []), c])];
      }
      delete vistas[id];
      lib.removeProject(id);
      fs.rmSync(lib.webDir(id));
      fs.rmSync(lib.coverPath(id));
      guardar();
      tocar();
    },
    'project:zip': async (id) => {
      const p = web(id);
      if (!conIndex(id)) throw new Error('Esta web no tiene archivos guardados en el móvil, solo su dirección');
      const nombre = `${p.slug || 'web'}-web.zip`;
      const r = await lib.exportZip(id, `${FUERA}/${nombre}`);
      const d = await descarga(r.path, nombre);
      fs.rmSync(r.path);
      return { ...d, count: r.count };
    },
    'project:portada': async (id, blob) => {
      web(id);
      fs.writeFileSync(lib.coverPath(id), await reducir(blob));
      lib.olvidarDisco(id);
      guardar();
      tocar();
    },
    'project:cover': async (id) => {
      if (!(await portadaDe(id))) throw new Error('Esta web no trae imagen de portada. Haz una captura y ponla con «Poner una captura de portada».');
      tocar();
    },
    'project:openBrowser': (id) => {
      const u = ventas.httpUrl(web(id).sale.url);
      if (!u) throw new Error('Esta web todavía no tiene dirección publicada');
      abrir(u);
      if (soloUrl(web(id))) vistas[id] = { stamp: web(id).filesUpdatedAt || 0, at: Date.now() };
      return u;
    },
    'sale:update': (id, patch) => {
      const p = web(id);
      const s = p.sale;
      patch = { ...(patch || {}) };
      // Sin archivos en el móvil, la dirección es la propia web: si cambia, hay que volver a mirarla.
      if ('url' in patch && !conIndex(id) && !('etapa' in patch)) {
        const u = ventas.httpUrl(patch.url);
        if (String(patch.url || '').trim() && !u) throw new Error('Esa dirección no parece una página web');
        if (u !== s.url) {
          p.filesUpdatedAt = Date.now();
          delete vistas[id];
          if (['por-revisar', 'por-subir', 'subida'].includes(s.etapa)) {
            s.url = u;
            s.publicada = null;
            if (s.etapa !== 'por-revisar') ventas.setEtapa(p, 'por-revisar');
            delete patch.url;
          }
        }
      }
      const era = s.etapa;
      const nombre = ventas.nombreProyecto(p.slug);
      lib.updateSale(id, patch);
      const ahora = p.sale.etapa;
      const bl = (lib.data.cfBloqueados ||= []);
      if (ahora === 'no-interesa' && era !== ahora) {
        if (!bl.includes(nombre)) bl.push(nombre);
        if (p.sale.publicada && !p.sale.publicada.manual) emite('toast', { msg: `Ojo: ${p.name} sigue publicada en Cloudflare. Bórrala allí o desde VITRINA en el ordenador.`, kind: 'info' });
      } else if (era === 'no-interesa' && ahora !== era) lib.data.cfBloqueados = bl.filter((x) => x !== nombre);
      guardar();
      tocar();
      return { publicando: false };
    },
    'sale:open': (id, what, text) => {
      const p = web(id);
      const s = p.sale || {};
      const t = String(text ?? '').slice(0, 4000);
      if (what !== 'url' && !ventas.aprobadaVigente(p) && ventas.ANTES_DE_ENVIAR.includes(s.etapa)) throw new Error(`${p.name} aún no tiene tu visto bueno. Ábrela en la vista previa y dáselo antes de enviarla.`);
      let link = '';
      if (what === 'whatsapp') {
        link = ventas.whatsappLink(s.whatsapp, t, 'wa.me');
        if (!link) throw new Error(`${p.name} no tiene un número de WhatsApp apuntado`);
      } else if (what === 'instagram' || what === 'facebook') {
        const h = what === 'instagram' ? ventas.igHandle(s.instagram) : ventas.fbPage(s.facebook);
        if (!h) throw new Error(`${p.name} no tiene ${what === 'instagram' ? 'Instagram' : 'Facebook'} apuntado`);
        if (t) copiarYa(t).catch((e) => emite('toast', { msg: e.message, kind: 'error' }));
        link = what === 'instagram' ? `https://www.instagram.com/${h}/` : `https://www.facebook.com/${h}`;
      } else if (what === 'correo') {
        const a = ventas.correoDe(s.email);
        if (!a) throw new Error(`${p.name} no tiene un correo apuntado`);
        link = `mailto:${a}?subject=${encodeURIComponent(ventas.asuntoDe(p))}&body=${encodeURIComponent(t.replace(/\r?\n/g, '\r\n'))}`;
      } else if (what === 'url') {
        link = ventas.httpUrl(s.url);
        if (!link) throw new Error(`${p.name} aún no tiene dirección publicada`);
      } else throw new Error('No sé abrir eso');
      abrir(link);
      return link;
    },
    'cloudflare:open': () => {
      const u = lib.settings().cloudflareUrl;
      if (!/^https:\/\//i.test(u)) throw new Error('Revisa la dirección de Cloudflare en Ajustes');
      abrir(u);
      return u;
    },
    'settings:update': (patch) => {
      const { buzonDir, cfWrangler, cfNode, whatsappModo, ...x } = patch || {};
      ventas.updateSettings(lib.data, x);
      guardar();
      tocar();
      return true;
    },
    clipboard: (t) => copiarYa(t),
    'web:viendo': (id) => cronometro.ver(id && lib.project(String(id)) ? String(id) : null),
    'vista:pagina': (id, pagina) => paginaDe(id, pagina),
    'vista:cargada': (id, stamp) => {
      if (lib.project(id)) vistas[id] = { stamp: stamp || 0, at: Date.now() };
    },
    'web:aprobar': async (id) => {
      const p = web(id);
      const su = soloUrl(p);
      if (!su && !conIndex(id)) throw new Error('Esta web aún no tiene archivos');
      const v = vistas[id];
      if (!v) throw new Error('El visto bueno se da viendo la web: ábrela en la vista previa y espera a que cargue.');
      const cambiada = 'Ha llegado una versión nueva de esta web mientras la mirabas. Recárgala, mírala y dale entonces el visto bueno.';
      if (v.stamp !== (p.filesUpdatedAt || 0)) throw new Error(cambiada);
      const hash = su ? '' : await lib.firmaAsync(id);
      if (v.stamp !== (p.filesUpdatedAt || 0)) throw new Error(cambiada);
      p.filesHash = hash;
      ventas.aprobar(p, { hash });
      guardar();
      tocar();
      return { etapa: p.sale.etapa, publicando: false, conectado: false };
    },
    'web:reaprobar': (id, s) => {
      const p = web(id);
      const no = 'La web ha cambiado desde entonces: mírala y dale otra vez el visto bueno.';
      if (!s || typeof s !== 'object' || !s.at || (s.stamp || 0) < (p.filesUpdatedAt || 0)) throw new Error(no);
      if (s.hash && p.filesHash && s.hash !== p.filesHash) throw new Error(no);
      if (!p.sale.aprobada) ventas.aprobar(p, { hash: s.hash || '', now: +s.at, previa: !!s.previa });
      guardar();
      tocar();
      return { etapa: p.sale.etapa };
    },
    'web:desaprobar': (id) => {
      const p = web(id);
      ventas.quitarAprobacion(p);
      guardar();
      tocar();
      return { etapa: p.sale.etapa };
    },
    'mejora:crear': (pedido) => {
      const alcance = pedido && pedido.alcance === 'todas' ? 'todas' : 'web';
      const p = alcance === 'web' ? web(pedido && pedido.id) : null;
      const w = p && { carpeta: carpetaDe(p), nombre: p.name, proyecto: ventas.nombreProyecto(p.slug) };
      fs.mkdirSync(BUZON);
      const r = mejoras.crear(BUZON, { alcance, web: w, texto: pedido.texto, imagenes: pedido.imagenes });
      guardar();
      tocar();
      return r.id;
    },
    'mejora:retirar': (id, si = true) => {
      mejoras.retirar(BUZON, id, si !== false);
      guardar();
      tocar();
    },
    // En el móvil no llega sola la respuesta de Claude: se marca a mano cuando la web nueva ya está puesta.
    'mejora:hecha': (id, si = true) => {
      const f = path.join(mejoras.carpetaDe(BUZON, id), 'respuesta.json');
      if (si) fs.writeFileSync(f, JSON.stringify({ estado: 'aplicada', texto: 'Marcada como hecha en el móvil.', webs: [], cuando: Date.now() }));
      else fs.rmSync(f);
      guardar();
      tocar();
    },
    'mejora:imagenes': async (id) => {
      const m = mejoras.listar(BUZON).find((x) => x.id === id);
      return Promise.all(((m && m.imagenes) || []).map((n) => descarga(`${mejoras.dirDe(BUZON)}/${id}/${n}`, n)));
    },
    'mejoras:leer': () => {},
    'idea:create': (f) => {
      const i = lib.createIdea(f);
      guardar();
      tocar();
      return i.id;
    },
    'idea:update': (id, patch) => {
      lib.updateIdea(id, patch);
      guardar();
      tocar();
    },
    'idea:delete': (id) => {
      lib.removeIdea(id);
      guardar();
      tocar();
    },
    'idea:convert': async (ideaId, source) => {
      const idea = lib.idea(ideaId);
      if (!idea) throw new Error('No existe esa idea');
      const p = lib.createProject({ name: idea.title, client: idea.client, description: idea.description, notes: idea.refs, building: true, ideaId });
      try {
        await ponArchivos(p, source);
      } catch (e) {
        lib.removeProject(p.id);
        throw e;
      }
      idea.convertedTo = p.id;
      guardar();
      tocar();
      return p.id;
    },
    'content:render': async () => {
      const f = pintar();
      tocar();
      await f;
      tocar();
    },
    'content:update': async (patch) => {
      const c = cont();
      let pinta = false;
      if (patch.profile) {
        if (patch.profile.handle !== undefined) patch.profile.handle = String(patch.profile.handle).replace(/^@+/, '').trim();
        pinta = patch.profile.handle !== undefined && patch.profile.handle !== c.profile.handle;
        Object.assign(c.profile, patch.profile);
      }
      if (patch.postId) {
        const p = c.posts.find((x) => x.id === patch.postId);
        if (p && typeof patch.caption === 'string') p.caption = patch.caption;
      }
      guardar();
      guardarMovil({ contenido: true });
      if (pinta) await pintar();
      tocar();
    },
    'content:save': async (id) => {
      const post = cont().posts.find((x) => x.id === id);
      const n = post && post.video ? `${id}.mp4` : `${id}.png`;
      if (!sello(n)) throw new Error('La imagen aún se está preparando');
      return descarga(`${CONT}/${n}`, post && post.video ? n : `vitrina-${n}`);
    },
    // Solo del móvil
    presentarse: ({ nombre, mensaje }) => {
      if (mensaje) ventas.updateSettings(lib.data, { plantillaMensaje: mensaje });
      if (nombre && !movil.contenido) cont().profile.name = `${str(nombre, 80)} · webs`;
      guardarMovil({ presentado: true, nombre: str(nombre, 80) });
      guardar();
      tocar();
    },
    'movil:apunta': (x) => {
      guardarMovil(x);
      tocar();
    },
    'traer:mirar': (archivos, texto) => mirar(archivos, texto),
    'traer:aplicar': (token, modo) => traer(token, modo),
    'copia:hacer': () => hacerCopia(),
    'copia:hecha': () => {
      guardarMovil({ copia: Date.now() });
      tocar();
    },
    imagen: async (ruta) => {
      const r = ruta.replace(/^\/minis\/(.+)-\d+\.jpg$/, `${RAIZ}/portadas/$1.jpg`);
      return new Blob([await Disco.leer(r)], { type: TIPOS[ext(r)] || '' });
    },
    minis: (ids) => Promise.all(ids.slice(0, 400).map((id) => Disco.leer(lib.coverPath(String(id))).catch(() => null))),
    portada: (id) => Disco.leer(lib.coverPath(String(id))).catch(() => null),
    texturas: () => [],
    textura: () => null,
    'ventana:tema': () => {},
    'ventana:completa': (si) => !!si,
  };
  const SIN_GUARDAR = new Set(['state', 'imagen', 'minis', 'portada', 'vista:pagina', 'sale:open', 'clipboard']);

  async function arreglar(e) {
    // No se ha podido guardar: se vuelve a lo último que sí quedó guardado, para no enseñar algo que no es verdad.
    console.error('guardar', e);
    await Disco.cargar();
    leerTodo();
    vivo.sucio = true;
    throw new Error(
      e && e.name === 'QuotaExceededError' ? 'No queda sitio en el móvil para guardar esto. Libera espacio y prueba otra vez. Lo que tenías sigue intacto.' : 'No se ha podido guardar. Lo que tenías sigue intacto; prueba otra vez.'
    );
  }
  let listo = null;
  const arrancar = () =>
    (listo ||= (async () => {
      await Disco.cargar();
      leerTodo();
      cont();
      setTimeout(() => Disco.barrer().catch(() => {}), 4000);
      if (navigator.storage && navigator.storage.persisted) persistente = (await navigator.storage.persisted().catch(() => false)) || null;
    })());

  let arrancada = false;
  let empezar;
  window.vitrina = {
    movil: true,
    call(canal, ...a) {
      const fn = ORDENES[canal];
      if (!fn) return Promise.reject(new Error('Eso solo se puede hacer en el ordenador'));
      // Lo que abre otra app o copia tiene que salir en la misma pulsación.
      let ya;
      if (arrancada && ['sale:open', 'cloudflare:open', 'clipboard', 'project:openBrowser'].includes(canal)) {
        try {
          ya = [fn(...a)];
        } catch (e) {
          return Promise.reject(e);
        }
      }
      return (async () => {
        if (canal === 'state') await window.vitrina.turno; // espera a que la interfaz esté entera
        await arrancar();
        arrancada = true;
        let r;
        try {
          r = await (ya ? ya[0] : fn(...a));
          if (!SIN_GUARDAR.has(canal)) await Disco.volcar().catch(arreglar);
        } finally {
          const c = vivo.sacar();
          if (c) emite('cambios', copiaDe(c));
        }
        return canal === 'state' ? copiaDe(r) : r;
      })();
    },
    on(ev, f) {
      (oyentes[ev] ||= []).push(f);
    },
    refrescar: tocar,
    turno: new Promise((r) => (empezar = r)),
    empezar: () => empezar(),
  };

  // ---------------------------------------------------------------- imágenes guardadas en <img src>
  // La interfaz pide las direcciones de golpe; las que aún no están leídas salen en cuanto se leen.
  const urls = new Map();
  const VACIA = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==#';
  const pidiendo = new Map();
  window.vitrina.rutaImg = (dir, nombre, s) => {
    const ruta = (nombre == null ? String(dir) : `${dir}/${nombre}`).replace(/\\/g, '/');
    const k = ruta + '?' + (s || '');
    const u = urls.get(k);
    if (!u) return VACIA + encodeURIComponent(k);
    urls.delete(k);
    urls.set(k, u);
    return u;
  };
  function lee(k) {
    if (urls.has(k)) return Promise.resolve(urls.get(k));
    if (!pidiendo.has(k))
      pidiendo.set(
        k,
        window.vitrina
          .call('imagen', k.slice(0, k.lastIndexOf('?')))
          .then((b) => {
            const u = URL.createObjectURL(b);
            urls.set(k, u);
            // Las más viejas se sueltan. Las que se ven ya están cargadas y no lo notan.
            if (urls.size > 260) {
              const [v, w] = urls.entries().next().value;
              urls.delete(v);
              setTimeout(() => URL.revokeObjectURL(w), 5000);
            }
            return u;
          })
          .finally(() => pidiendo.delete(k))
      );
    return pidiendo.get(k);
  }
  const cambia = (el) => {
    for (const at of ['src', 'poster']) {
      const v = el.getAttribute && el.getAttribute(at);
      if (!v || !v.startsWith(VACIA)) continue;
      lee(decodeURIComponent(v.slice(VACIA.length))).then(
        (u) => el.getAttribute(at) === v && el.setAttribute(at, u),
        () => {}
      );
    }
  };
  new MutationObserver((l) => {
    for (const m of l) {
      if (m.type === 'attributes') cambia(m.target);
      for (const n of m.addedNodes)
        if (n.nodeType === 1) {
          cambia(n);
          n.querySelectorAll('img, video').forEach(cambia);
        }
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'poster'] });
})();
