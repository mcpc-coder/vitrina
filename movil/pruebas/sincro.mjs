// Prueba el motor de sincronización con varios aparatos de mentira y un GitHub de mentira.
// Uso: node movil/pruebas/sincro.mjs [azar <semilla> <rondas>]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { githubFalso } from './github_falso.mjs';
const req = createRequire(new URL('../../escritorio/src/x.js', import.meta.url));
const { Library } = req('./library');
const { Sincro, igual } = req('./sincro');
const V = req('./ventas');
const M = req('./mejoras');

const RAIZ = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrina-sincro-'));
let mal = 0;
const ok = (si, t, x = '') => {
  if (!si) mal++;
  if (!si || !process.argv[2]) console.log(si ? '  bien ' : '  MAL  ', t, si ? '' : x);
};
const CLAVE = 'contraseña de prueba';
let nAp = 0;
function aparato(g, url) {
  const dir = path.join(RAIZ, 'ap' + ++nAp);
  const buz = path.join(dir, 'buzon');
  fs.mkdirSync(path.join(buz, '_sistema'), { recursive: true });
  const a = { dir, buz, propios: {}, red: true };
  a.abre = () => {
    a.lib = new Library(path.join(dir, 'biblioteca'));
    a.lib.load();
    const casa = {
      api: url,
      lib: () => a.lib,
      buzon: () => buz,
      prospectos: () => path.join(buz, '_sistema/prospectos.json'),
      fetch: (u, o) => (a.red ? fetch(u, o) : Promise.reject(new Error('sin red'))),
      leer: (k) => a.propios[k] || '',
      escribir: (k, x) => void (x == null ? delete a.propios[k] : (a.propios[k] = x)),
      async preparar(id, l) {
        const tmp = path.join(a.lib.websDir, `.nuevo-${id}-${Math.random()}`);
        for (const f of l) {
          fs.mkdirSync(path.dirname(path.join(tmp, f.rel)), { recursive: true });
          fs.writeFileSync(path.join(tmp, f.rel), f.datos);
        }
        return () => a.lib.swapIn(tmp, a.lib.webDir(id));
      },
      quitarWeb(p) {
        a.lib.removeProject(p.id);
        fs.rmSync(a.lib.webDir(p.id), { recursive: true, force: true });
        fs.rmSync(a.lib.coverPath(p.id), { force: true });
      },
      hecho() {},
      cambia() {},
      guardado: async () => {},
    };
    a.s = new Sincro(casa);
    a.lib.alGuardar = () => {
      a.s.tocado();
      clearTimeout(a.s.timer);
    };
    a.s.marca();
    return a;
  };
  a.cierra = () => clearTimeout(a.s.timer);
  a.conecta = (clave = CLAVE, token = g.token) => a.s.conectar({ token, clave });
  a.ya = () => a.s.ya({ manual: true });
  a.web = (nombre, html = '<h1>' + nombre) => {
    const p = a.lib.createProject({ name: nombre, building: false });
    a.archivos(p.id, html);
    return p.id;
  };
  a.archivos = (id, html) => {
    const d = a.lib.webDir(id);
    fs.mkdirSync(path.join(d, 'img'), { recursive: true });
    fs.writeFileSync(path.join(d, 'index.html'), html);
    fs.writeFileSync(path.join(d, 'img/ñandú 1.txt'), 'foto de ' + html);
    fs.writeFileSync(a.lib.coverPath(id), 'portada ' + html);
    a.lib.olvidarDisco(id);
    const p = a.p(id);
    p.filesUpdatedAt = Math.max(Date.now(), (p.filesUpdatedAt || 0) + 1);
    a.lib.nuevaVersionSync(id);
    a.lib.save();
  };
  a.p = (id) => a.lib.project(id);
  a.venta = (id, x) => {
    a.lib.updateSale(id, x);
    a.lib.save();
  };
  a.aprueba = (id) => {
    V.aprobar(a.p(id), { hash: a.p(id).filesHash });
    a.lib.save();
  };
  a.html = (id) => {
    try {
      return fs.readFileSync(path.join(a.lib.webDir(id), 'index.html'), 'utf8');
    } catch {
      return '';
    }
  };
  // Todo lo que tiene que ser igual en los aparatos
  a.ve = () => {
    const { sincro, settings, content, ventas, ...d } = a.lib.data;
    const o = { ideas: Object.fromEntries(d.ideas.map((i) => [i.id, i])), ig: [...((d.buzon && d.buzon.ignoradas) || [])].sort(), bl: [...(d.cfBloqueados || [])].sort(), men: (settings || {}).plantillaMensaje || '', webs: {} };
    for (const { syncedAt, ...p } of d.projects) o.webs[p.id] = { ...p, html: a.html(p.id), port: fs.existsSync(a.lib.coverPath(p.id)) ? fs.readFileSync(a.lib.coverPath(p.id), 'utf8') : '' };
    o.mej = M.listar(buz).map(({ dir, ...m }) => m);
    return JSON.parse(JSON.stringify(o));
  };
  return a.abre();
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const falla = async (f) => f.then(() => '', (e) => e.message);

async function casos() {
  const g = githubFalso();
  const url = await g.abre();
  const [pc, mo] = [aparato(g, url), aparato(g, url)];
  const w1 = pc.web('Panadería Luna');
  const w2 = pc.web('Taller Tuerca');
  pc.lib.data.settings = { plantillaMensaje: 'Hola secreto {URL}', tema: 'noche' };
  pc.lib.save();
  ok(/entera/.test(await falla(pc.conecta(CLAVE, 'corta'))), 'una clave a medias se rechaza');
  ok(/no acepta/.test(await falla(pc.conecta(CLAVE, 'x'.repeat(40)))), 'una clave falsa se rechaza');
  g.privado = false;
  ok(/público/.test(await falla(pc.conecta())) && !g.archivos.size, 'un repositorio público se rechaza sin subir nada');
  g.privado = true;
  ok(/10/.test(await falla(pc.conecta('corta'))), 'una contraseña corta se rechaza');
  await pc.conecta();
  ok(/contraseña/.test(await falla(mo.conecta('otra contraseña distinta'))) && !mo.lib.data.projects.length, 'otra contraseña no entra');
  await mo.conecta();
  ok(igual(pc.ve(), mo.ve()), 'el móvil recibe todo igual', JSON.stringify([pc.ve(), mo.ve()]).slice(0, 1500));
  ok(mo.lib.settings().tema !== 'noche', 'el aspecto es de cada aparato');
  const crudo = Buffer.concat([...g.archivos.values()]).toString('latin1') + [...g.archivos.keys()].join();
  ok(!/Luna|Tuerca|secreto|index\.html|projects/.test(crudo), 'en GitHub no se lee nada');
  let n = g.puts;
  await pc.ya();
  await mo.ya();
  await pc.ya();
  ok(g.puts === n, 'sin cambios no se guarda nada', g.puts - n);

  // cambios distintos a la vez
  pc.aprueba(w1);
  mo.venta(w1, { telefono: '600000001', whatsapp: '600000001' });
  mo.venta(w2, { diario: [{ at: 1.7e12, t: 'nota del móvil' }] });
  pc.venta(w2, { diario: [{ at: 1.7e12 + 5, t: 'nota del ordenador' }] });
  await Promise.all([pc.ya(), mo.ya()]);
  await pc.ya(); await mo.ya(); await pc.ya();
  ok(igual(pc.ve(), mo.ve()), 'cambios a la vez: los dos quedan iguales');
  ok(pc.p(w1).sale.etapa === 'por-subir' && pc.p(w1).sale.whatsapp === '34600000001' && pc.p(w2).sale.diario.length === 2, 'y no se pierde ninguno', JSON.stringify(pc.p(w1).sale));

  // el visto bueno del móvil no vale para una versión que no ha visto
  mo.red = false;
  mo.aprueba(w2);
  await espera(5);
  pc.archivos(w2, '<h1>Taller v2');
  await pc.ya();
  mo.red = true;
  await mo.ya(); await pc.ya();
  ok(mo.html(w2) === '<h1>Taller v2' && V.necesitaRevision(pc.p(w2)) && V.necesitaRevision(mo.p(w2)), 'visto bueno a la versión vieja: la nueva hay que mirarla', JSON.stringify(pc.p(w2).sale.aprobada));

  // mismo dato en los dos: vale lo último aunque se mande antes
  mo.red = false;
  mo.venta(w1, { mensaje: 'del móvil, viejo' });
  await espera(15);
  pc.venta(w1, { mensaje: 'del ordenador, nuevo' });
  await pc.ya();
  mo.red = true;
  await mo.ya(); await pc.ya();
  ok(mo.p(w1).sale.mensaje === 'del ordenador, nuevo' && pc.p(w1).sale.mensaje === 'del ordenador, nuevo', 'si cambia lo mismo, vale lo último', mo.p(w1).sale.mensaje);

  // quitar en un sitio; quitar y tocar a la vez
  const w3 = mo.web('Flores');
  await mo.ya(); await pc.ya();
  ok(pc.html(w3) === '<h1>Flores', 'una web nueva del móvil llega al ordenador con su página');
  pc.lib.removeProject(w3);
  pc.lib.save();
  await pc.ya(); await mo.ya();
  ok(!mo.p(w3) && !mo.html(w3), 'quitada en el ordenador, se quita del móvil');
  mo.red = false;
  mo.venta(w2, { importe: 300 });
  pc.lib.removeProject(w2);
  pc.lib.save();
  await pc.ya();
  mo.red = true;
  await mo.ya(); await pc.ya();
  ok(pc.p(w2) && pc.p(w2).sale.importe === 300 && pc.html(w2) === '<h1>Taller v2', 'quitada aquí y trabajada allí: no se pierde');

  // cortes: antes de guardar, después de guardar sin respuesta, a media subida
  pc.archivos(w1, '<h1>Luna v3');
  g.fallo = (m, u) => m === 'PUT' && u.endsWith('estado.bin') && 'corta';
  ok(/conexión/.test(await falla(pc.ya())), 'corte al guardar: avisa');
  g.fallo = null;
  g.trasPut = (k) => k === 'estado.bin' && 'corta';
  await falla(pc.ya());
  g.trasPut = null;
  mo.venta(w1, { zona: 'Centro' });
  await mo.ya(); await pc.ya(); await mo.ya();
  ok(igual(pc.ve(), mo.ve()) && pc.html(w1) === '<h1>Luna v3' && pc.p(w1).sale.zona === 'Centro', 'tras los cortes todo cuadra');
  g.fallo = (m, u) => m === 'GET' && u.includes('/a/') && 'corta';
  pc.archivos(w1, '<h1>Luna v4');
  await pc.ya();
  const antes = JSON.stringify(mo.ve());
  await falla(mo.ya());
  ok(JSON.stringify(mo.ve()) === antes, 'corte al bajar: el móvil no se queda a medias');
  g.fallo = null;
  await mo.ya();
  ok(mo.html(w1) === '<h1>Luna v4', 'y luego llega');

  // GitHub enseña un momento lo de antes
  const viejo = g.archivos.get('estado.bin');
  pc.venta(w1, { zona: 'Norte' });
  await pc.ya();
  g.viejo = (k) => k === 'estado.bin' && viejo;
  await falla(pc.ya());
  ok(pc.p(w1).sale.zona === 'Norte', 'una lectura atrasada no deshace lo último');
  g.viejo = null;
  await pc.ya(); await mo.ya();
  ok(mo.p(w1).sale.zona === 'Norte', 'y el móvil recibe lo bueno');

  // mejoras y prospectos
  const png = Buffer.from('89504e470d0a1a0a0000000000000000', 'hex');
  const m = M.crear(mo.buz, { alcance: 'web', web: { carpeta: 'luna', nombre: 'Luna' }, texto: 'más grande', imagenes: [png] });
  await mo.ya(); await pc.ya();
  const lm = M.listar(pc.buz);
  ok(lm.length === 1 && lm[0].texto === 'más grande' && fs.readFileSync(path.join(lm[0].dir, '01.png')).equals(png), 'una mejora del móvil llega al ordenador con su imagen');
  fs.writeFileSync(path.join(pc.buz, '_sistema/mejoras', m.id, 'respuesta.json'), JSON.stringify({ estado: 'aplicada', texto: 'hecho', webs: [], cuando: Date.now() }));
  await pc.ya(); await mo.ya();
  ok(M.listar(mo.buz)[0].estado === 'aplicada', 'y la respuesta vuelve al móvil');
  fs.writeFileSync(path.join(pc.buz, '_sistema/prospectos.json'), '{"prospectos":[{"negocio":"Uno"}]}');
  await pc.ya(); await mo.ya();
  ok(/Uno/.test(fs.readFileSync(path.join(mo.buz, '_sistema/prospectos.json'), 'utf8')), 'los prospectos llegan al móvil');
  fs.rmSync(path.join(pc.buz, '_sistema'), { recursive: true });
  await pc.ya(); await mo.ya(); await pc.ya();
  ok(M.listar(mo.buz).length === 1 && M.listar(pc.buz).length === 1 && fs.existsSync(path.join(pc.buz, '_sistema/prospectos.json')), 'si falta la carpeta del buzón no se borra nada: se rehace');

  // la biblioteca del ordenador se pierde o se recupera una copia vieja
  const copia = fs.readFileSync(pc.lib.file, 'utf8');
  mo.web('Nueva tras la copia');
  await mo.ya(); await pc.ya();
  const total = mo.lib.data.projects.length;
  pc.cierra();
  fs.writeFileSync(pc.lib.file, copia);
  pc.abre();
  await pc.ya(); await mo.ya();
  ok(pc.lib.data.projects.length === total && mo.lib.data.projects.length === total, 'copia vieja en el ordenador: no borra lo nuevo del móvil', pc.lib.data.projects.length + ' de ' + total);
  pc.cierra();
  fs.rmSync(path.join(pc.dir, 'biblioteca'), { recursive: true });
  pc.abre();
  await pc.ya(); await mo.ya();
  ok(pc.lib.data.projects.length === total && mo.lib.data.projects.length === total && pc.html(w1) === '<h1>Luna v4', 'biblioteca perdida: vuelve entera desde la nube');

  // la misma web con distinto número en un tercer aparato
  const t3 = aparato(g, url);
  t3.web('Panadería Luna', '<h1>Luna v4');
  await t3.conecta();
  ok(t3.lib.data.projects.length === total && t3.p(w1), 'la misma web en otro aparato no sale repetida', t3.lib.data.projects.length);

  // nada que apunte fuera de su carpeta
  const { cab } = { cab: Buffer.from(JSON.stringify([['../../fuera.txt', 1], ['index.html', 1]])) };
  const lar = Buffer.alloc(4);
  lar.writeUInt32LE(cab.length);
  let salta = '';
  try { Sincro.abrePaquete(new Uint8Array(Buffer.concat([lar, cab, Buffer.from('xy')]))); } catch (e) { salta = e.message; }
  ok(/no valen/.test(salta), 'un nombre de archivo tramposo se rechaza');

  // borrar el repositorio no borra nada aquí
  g.archivos.clear();
  ok(/intacto/.test(await falla(pc.ya())) && pc.lib.data.projects.length === total, 'si desaparece el repositorio, lo de aquí sigue');
  await pc.s.quitar();
  ok(!pc.s.activo && pc.lib.data.projects.length === total && !pc.propios.clave, 'dejar de sincronizar no borra nada');
  [pc, mo, t3].forEach((x) => x.cierra());
  g.server.close();
  g.server.closeAllConnections();
}

// Tres aparatos haciendo cosas al azar, con cortes. Al final, todos iguales y nada imposible.
async function azar(semilla, rondas) {
  let z = semilla;
  const r = (n) => ((z = (z * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
  const g = githubFalso();
  const url = await g.abre();
  const as = [aparato(g, url), aparato(g, url), aparato(g, url)];
  as[0].web('Cero');
  for (const a of as) await a.conecta();
  for (let k = 0; k < rondas; k++) {
    const a = as[r(3)];
    const l = a.lib.data.projects;
    const p = l.length && l[r(l.length)];
    const q = r(12);
    try {
      if (q === 0 || !p) a.web('Web ' + k);
      else if (q === 1) a.archivos(p.id, '<h1>v' + k);
      else if (q === 2) a.aprueba(p.id);
      else if (q === 3) a.venta(p.id, { url: `https://w${k}.ejemplo.com` });
      else if (q === 4) a.venta(p.id, { etapa: ['enviada', 'respondio', 'vendida', 'no-interesa'][r(4)] });
      else if (q === 5) a.venta(p.id, { mensaje: 'm' + k });
      else if (q === 6 && r(3) === 0) (a.lib.removeProject(p.id), fs.rmSync(a.lib.webDir(p.id), { recursive: true, force: true }), a.lib.save());
      else if (q === 7) (a.lib.createIdea({ title: 'i' + k }), a.lib.save());
      else if (q === 8) (V.quitarAprobacion(a.p(p.id)), a.lib.save());
      else if (q === 9) a.venta(p.id, { diario: [...(p.sale.diario || []), { at: 1.7e12 + k, t: 'n' + k }] });
    } catch (e) {
      if (!/visto bueno/.test(e.message)) throw e;
    }
    g.fallo = r(6) === 0 ? () => (r(3) === 0 ? 'corta' : null) : null;
    g.trasPut = r(8) === 0 ? () => (r(2) ? 'corta' : null) : null;
    if (r(3) === 0) await Promise.all(as.filter(() => r(2)).map((x) => falla(x.ya())));
    if (r(25) === 0) (a.cierra(), a.abre());
  }
  g.fallo = g.trasPut = null;
  for (let i = 0; i < 3; i++) for (const a of as) await a.ya();
  const n = g.puts;
  for (const a of as) await a.ya();
  const v = as.map((a) => a.ve());
  ok(igual(v[0], v[1]) && igual(v[1], v[2]), `azar ${semilla}: los tres iguales`, JSON.stringify(v).slice(0, 3000));
  ok(g.puts === n, `azar ${semilla}: y se quedan quietos`, g.puts - n);
  // Una ya publicada no retrocede aunque luego se le retire el visto bueno (quitarAprobacion, en ventas.js).
  for (const p of Object.values(v[0].webs)) ok(p.sale.aprobada || !(p.sale.etapa === 'por-subir' || (p.sale.etapa === 'subida' && !p.sale.publicada)), `azar ${semilla}: nada sin visto bueno`, JSON.stringify(p.sale));
  as.forEach((a) => a.cierra());
  g.server.close();
  g.server.closeAllConnections();
  return Object.keys(v[0].webs).length;
}

try {
  if (process.argv[2] === 'azar') {
    const s = +process.argv[3] || 1;
    let webs = 0;
    for (let i = 0; i < 4; i++) webs += await azar(s * 100 + i, +process.argv[4] || 120);
    console.log(`azar ${s}: ${webs} webs al final`, mal ? `MAL (${mal})` : 'TODO BIEN');
  } else {
    await casos();
    console.log(mal ? `MAL (${mal})` : 'TODO BIEN');
  }
} catch (e) {
  console.log('MAL', e);
  mal++;
} finally {
  fs.rmSync(RAIZ, { recursive: true, force: true });
}
process.exit(mal ? 1 : 0);
