// Lo que entra de fuera (una copia, otro aparato) se trata como texto y se deja limpio y acotado.
const ventas = require('./ventas');
const { Library, slugify } = require('./library');

const COLORES = ['naranja', 'amarillo', 'verde', 'azul', 'rosa', 'lila'];
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const str = ventas.str;
const num = (v) => (isFinite(+v) && +v > 0 ? Math.round(+v) : 0);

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
function limpiaIdea(i) {
  if (!obj(i) || !ID.test(String(i.id))) return null;
  return {
    id: String(i.id),
    title: str(i.title, 300) || 'Idea sin título',
    client: str(i.client, 300),
    description: str(i.description),
    refs: str(i.refs),
    color: COLORES.includes(i.color) ? i.color : 'naranja',
    createdAt: num(i.createdAt) || Date.now(),
    ...(num(i.updatedAt) ? { updatedAt: num(i.updatedAt) } : {}),
    convertedTo: i.convertedTo && ID.test(String(i.convertedTo)) ? String(i.convertedTo) : null,
  };
}
// Una biblioteca entera (vitrina.json), limpia. Si no lo es, da error antes de tocar nada.
function limpiaBiblioteca(d) {
  if (!obj(d) || !Array.isArray(d.projects)) throw new Error('Ese archivo no es una biblioteca de VITRINA. No se ha tocado nada.');
  const webs = d.projects.map(limpiaWeb);
  if (webs.some((x) => !x) || new Set(webs.map((x) => x.id)).size !== webs.length) throw new Error('Esa biblioteca de VITRINA está dañada: hay webs a medias. No se ha tocado nada.');
  const o = { version: 1, projects: webs, ideas: [] };
  for (const i of Array.isArray(d.ideas) ? d.ideas : []) {
    const x = limpiaIdea(i);
    if (x) o.ideas.push(x);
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

module.exports = { obj, limpiaWeb, limpiaIdea, limpiaBiblioteca };
