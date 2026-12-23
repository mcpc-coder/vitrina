'use strict';
// La vitrina: una sola escena 3D con una placa por web que cambia de sitio según la vista.
//   cola  (Hoy)           las que esperan, en fila; la de delante es la siguiente acción
//   muro  (Webs)          todas, en un muro curvo que se arrastra
//   pilas (Estadísticas)  apiladas por grupo: una placa, una web
//   mapa  (Zonas)         apiladas en su pueblo, sobre el plano de las carreteras
//   vuelo (vista previa)  una placa crece hasta llenar la pantalla
//   pieza (venta)         una placa sola bajo el foco
// Solo dibuja cuando algo se mueve. Si no se ve, se para; si la vista no la usa, suelta su memoria.
const Escena = (() => {
  const { giro, gira } = window.Motor3D;
  const lienzo = () => document.getElementById('escena');
  let M = null; // motor
  let modo = 'plana'; // 'completa' | 'ligera' | 'plana'
  let vista = 'nada';
  let op = {};
  let raf = 0;
  let ant = 0;
  let escala = 1; // resolución: baja sola si la gráfica no llega
  let dpr = 1;
  let alto = 0;
  let ancho = 0;
  let visible = true;
  let dormida = true;
  let tDormir = null;
  const tema = { k: 0, o: 0 };
  let anclas = [];
  let lentos = [];
  const porId = new Map(); // id → placa
  const capasLibres = [];
  let capaMax = 0;
  const cargando = new Set();
  const hd = []; // id que ocupa cada hueco de portada grande
  let cbVista = {};
  let ultVuelo = null;
  const memoColor = {};
  const mide = { fotogramas: 0, ms: [] };

  // ---------------------------------------------------------------- cámara con muelles
  const C0 = { yaw: 0, pit: 0.16, dist: 7, fx: 0, fy: 0.5, fz: 0, fov: 30, lx: 0, ly: 0, px: 0, pz: 0, pr: 4, plano: 0, giro: 0 };
  const claves = Object.keys(C0);
  const cam = { e: { ...C0 }, v: Object.fromEntries(claves.map((k) => [k, 0])), o: { ...C0 }, k: 38 };
  const raton = { x: 0, y: 0, ox: 0, oy: 0 };
  const RIGIDEZ = 46;

  const tumbada = (yaw) => {
    // boca arriba y girada: Ry(yaw) · Rx(-90°)
    const a = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
    const b = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
    return [a[3] * b[0], a[1] * b[3], -a[1] * b[0], a[3] * b[3]];
  };
  // Azar fijo por web: siempre el mismo descuido en la pila.
  const azar = (id, n = 0) => {
    let h = 2166136261 ^ (n * 7919);
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    h ^= h >>> 13;
    return ((h >>> 0) % 10000) / 10000;
  };
  // Distancia para que una caja del mundo (an × al) quepa en una zona del lienzo, y la lente que la centra.
  function encuadre(an, al, z, fov) {
    const t = Math.tan((fov * Math.PI) / 360);
    const dist = Math.max(al / (2 * t * (z.h / alto)), an / (2 * t * (ancho / alto) * (z.w / ancho)));
    return { dist, lx: ((z.x + z.w / 2) / ancho) * 2 - 1, ly: 1 - ((z.y + z.h / 2) / alto) * 2 };
  }

  // ---------------------------------------------------------------- placas
  // d = { x, y, z, q, s, pres, luz, punto, som }
  function destino(p, d, espera = 0) {
    p.som = d.som ?? 1;
    const t = [d.x, d.y, d.z, d.q[0], d.q[1], d.q[2], d.q[3], d.s ?? 1, d.pres ?? 1, d.luz ?? 1, d.punto ?? (p.vendida ? 1 : 0)];
    // El giro, por el lado corto.
    const b = p.e;
    if (b[3] * t[3] + b[4] * t[4] + b[5] * t[5] + b[6] * t[6] < 0) for (let i = 3; i < 7; i++) t[i] = -t[i];
    if (espera > 0) {
      p.sig = t;
      p.espera = espera;
    } else {
      p.sig = null;
      p.espera = 0;
      p.o.set(t);
    }
  }
  function salta(p) {
    if (p.sig) {
      p.o.set(p.sig);
      p.sig = null;
      p.espera = 0;
    }
    p.e.set(p.o);
    p.v.fill(0);
  }
  // Coloca una placa que aún no se ve, para que entre desde ahí.
  function naceEn(p, x, y, z, q, s = 1, luz = 1) {
    p.e.set([x, y, z, q[0], q[1], q[2], q[3], s, 0, luz, p.vendida ? 1 : 0]);
    p.v.fill(0);
  }
  function crear(w) {
    const p = M.nueva();
    p.id = w.id;
    p.sello = 0;
    p.selloHd = 0;
    p.quiere = w.mini || 0;
    p.capa = capasLibres.length ? capasLibres.pop() : capaMax++;
    p.vendida = !!w.vendida;
    p.texO = 0;
    if (memoColor[w.id]) p.col = memoColor[w.id];
    p.e.set([0, 0.5, -6, 0, 0, 0, 1, 0.6, 0, 1, 0]);
    p.o.set(p.e);
    M.placas.push(p);
    porId.set(w.id, p);
    return p;
  }

  // Las webs que hay, desde el estado: [{ id, mini, vendida }]. Crea, quita y pone al día las placas.
  function webs(lista) {
    if (!M) return;
    const hay = new Set();
    for (const w of lista) {
      hay.add(w.id);
      const p = porId.get(w.id) || crear(w);
      p.quiere = w.mini || 0;
      if (p.vendida !== !!w.vendida) {
        p.vendida = !!w.vendida;
        p.o[10] = p.vendida ? 1 : 0;
        if (p.sig) p.sig[10] = p.o[10];
      }
    }
    for (const [id, p] of [...porId])
      if (!hay.has(id)) {
        porId.delete(id);
        capasLibres.push(p.capa);
        if (p.hd >= 0) hd[p.hd] = null;
        M.placas.splice(M.placas.indexOf(p), 1);
      }
    if (!dormida) cargar();
  }

  // Miniaturas: bytes del programa → mapa de bits → textura, por tandas y fuera del hilo principal.
  async function cargar() {
    if (!M || dormida) return;
    if (M.reservar(capaMax)) {
      for (const p of M.placas) {
        p.sello = 0;
        p.hd = -1;
      }
      hd.length = 0;
    }
    const faltan = M.placas.filter((p) => p.quiere && p.sello !== p.quiere && !cargando.has(p.id));
    if (!faltan.length) return;
    // Primero las que se están viendo.
    faltan.sort((a, b) => b.o[8] - a.o[8]);
    for (const p of faltan) cargando.add(p.id);
    for (let i = 0; i < faltan.length && !dormida; i += 20) {
      const tanda = faltan.slice(i, i + 20);
      const sellos = tanda.map((p) => p.quiere);
      if (M.comprime()) {
        // Ya hechas y comprimidas: van directas a la gráfica.
        const T = await V.call('texturas', tanda.map((p) => p.id)).catch(() => []);
        tanda.forEach((p, k) => {
          cargando.delete(p.id);
          const b = T[k];
          if (!b || dormida || porId.get(p.id) !== p || !M.subirHecha('mini', p.capa, b)) return;
          p.sello = sellos[k];
          p.texO = 1;
          p.col = memoColor[p.id] = colorHecha(b);
        });
        despierta();
        continue;
      }
      let bufs = [];
      try {
        bufs = await V.call('minis', tanda.map((p) => p.id));
      } catch {}
      const bits = await Promise.all(bufs.map((b) => (b ? createImageBitmap(new Blob([b], { type: 'image/jpeg' }), { resizeWidth: M.MINI[0], resizeHeight: M.MINI[1], resizeQuality: 'medium' }).catch(() => null) : null)));
      tanda.forEach((p, k) => {
        cargando.delete(p.id);
        const b = bits[k];
        if (!b) return;
        if (!dormida && porId.get(p.id) === p && M.subir('mini', p.capa, b)) {
          p.sello = sellos[k];
          p.texO = 1;
          p.col = memoColor[p.id] = colorDe(b);
        }
        b.close();
      });
      despierta();
    }
    for (const p of faltan) cargando.delete(p.id);
  }
  // Color medio de la portada (en luz lineal): el que tiene la placa mientras no llega su textura.
  const cuadro = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  function colorDe(b) {
    cuadro.drawImage(b, 0, 0, 1, 1);
    const d = cuadro.getImageData(0, 0, 1, 1).data;
    return [0, 1, 2].map((i) => Math.pow(d[i] / 255, 2.2));
  }
  // Lo mismo, leído de la última reducción (un solo punto).
  function colorHecha(b) {
    const o = b.length - 8;
    const [c0, c1] = [b[o] | (b[o + 1] << 8), b[o + 2] | (b[o + 3] << 8)].map((c) => [(c >> 11) / 31, ((c >> 5) & 63) / 63, (c & 31) / 31]);
    const k = [0, 1, 1 / 3, 2 / 3][b[o + 4] & 3];
    return c0.map((v, i) => Math.pow(v + (c1[i] - v) * k, 2.2));
  }
  // Portada grande para las que están en primer plano.
  async function enGrande(ids) {
    if (!M || dormida || modo === 'plana') return;
    const quiero = ids.slice(0, modo === 'ligera' ? 2 : M.HUECOS_HD).filter((id) => porId.has(id));
    for (const id of quiero) {
      const p = porId.get(id);
      if (!p || !p.quiere || (p.hd >= 0 && p.selloHd === p.quiere) || p.pideHd === p.quiere) continue;
      const sello = (p.pideHd = p.quiere);
      let bit = null;
      const hecha = M.comprime();
      try {
        const buf = await V.call(hecha ? 'textura' : 'portada', id);
        if (buf && hecha) bit = buf;
        else if (buf) bit = await createImageBitmap(new Blob([buf], { type: 'image/jpeg' }), { resizeWidth: M.HD[0], resizeHeight: M.HD[1], resizeQuality: 'high' });
      } catch {}
      p.pideHd = 0;
      if (!bit) continue;
      let h = p.hd;
      if (!dormida && porId.get(id) === p && M.conTexturas()) {
        if (h < 0) {
          h = [...Array(M.HUECOS_HD).keys()].find((i) => !hd[i]) ?? hd.findIndex((x) => !quiero.includes(x));
          const v = h >= 0 && hd[h] && porId.get(hd[h]);
          if (v) v.hd = -1;
        }
        if (h >= 0 && (hecha ? M.subirHecha('hd', h, bit) : M.subir('hd', h, bit))) {
          hd[h] = id;
          p.hd = h;
          p.selloHd = sello;
        }
      }
      if (bit.close) bit.close();
      despierta();
    }
  }

  // ---------------------------------------------------------------- bucle: solo mientras algo se mueve
  function despierta() {
    if (raf || dormida || !visible || !M) return;
    ant = 0;
    raf = requestAnimationFrame(paso);
  }
  function para() {
    cancelAnimationFrame(raf);
    raf = 0;
  }
  function mover(dt) {
    let vivo = false;
    const sub = dt > 0.012 ? 2 : 1;
    const h = dt / sub;
    for (const p of M.placas) {
      if (p.sig) {
        p.espera -= dt;
        vivo = true;
        if (p.espera <= 0) {
          p.o.set(p.sig);
          p.sig = null;
        }
      }
      const { e, v, o } = p;
      const k = p.k || RIGIDEZ;
      const c = 2 * Math.sqrt(k) * 0.94;
      let m = 0;
      for (let i = 0; i < 11; i++) {
        const d = o[i] - e[i];
        if (d > -1e-5 && d < 1e-5 && v[i] > -1e-4 && v[i] < 1e-4) {
          e[i] = o[i];
          v[i] = 0;
          continue;
        }
        // El punto rojo entra con más nervio que las placas.
        const kk = i === 10 ? 210 : k;
        const cc = i === 10 ? 15 : c;
        for (let s = 0; s < sub; s++) {
          v[i] += (kk * (o[i] - e[i]) - cc * v[i]) * h;
          e[i] += v[i] * h;
        }
        m = Math.max(m, Math.abs(o[i] - e[i]), Math.abs(v[i]) * 0.2);
      }
      if (p.tex !== p.texO) {
        p.tex += (p.texO - p.tex) * Math.min(1, dt * 7);
        if (Math.abs(p.tex - p.texO) < 0.01) p.tex = p.texO;
        vivo = true;
      }
      if (m > 4e-4) vivo = true;
    }
    const k = cam.k;
    const c = 2 * Math.sqrt(k);
    for (const i of claves) {
      for (let s = 0; s < sub; s++) {
        cam.v[i] += (k * (cam.o[i] - cam.e[i]) - c * cam.v[i]) * h;
        cam.e[i] += cam.v[i] * h;
      }
      if (Math.abs(cam.o[i] - cam.e[i]) < 4e-5 && Math.abs(cam.v[i]) < 4e-4) {
        cam.e[i] = cam.o[i];
        cam.v[i] = 0;
      } else vivo = true;
    }
    for (const a of ['x', 'y']) {
      const d = raton['o' + a] - raton[a];
      if (Math.abs(d) > 0.0008) {
        raton[a] += d * Math.min(1, dt * 5);
        vivo = true;
      } else raton[a] = raton['o' + a];
    }
    if (tema.k !== tema.o) {
      const d = tema.o - tema.k;
      tema.k += Math.sign(d) * Math.min(Math.abs(d), dt * 1.9);
      M.luz(tema.k * tema.k * (3 - 2 * tema.k));
      vivo = true;
    }
    if (cbVista.mueve && cbVista.mueve(dt)) vivo = true;
    return vivo;
  }
  function paso(t) {
    raf = 0;
    if (dormida || !visible || !M) return;
    const real = ant ? t - ant : 0;
    const dt = Math.min(0.034, (real || 16.7) / 1000);
    ant = t;
    const vivo = mover(dt);
    pintar();
    if (real) vigilar(real);
    if (vivo) raf = requestAnimationFrame(paso);
    else ant = 0;
  }
  function pintar() {
    const e = cam.e;
    const c = M.cam;
    const bal = modo === 'completa' ? op.vaiven ?? 0.05 : 0;
    c.yaw = e.yaw + raton.x * bal;
    c.pit = Math.max(0.01, e.pit + raton.y * bal * 0.5);
    c.dist = e.dist;
    c.foco = [e.fx, e.fy, e.fz];
    c.fov = e.fov;
    c.lx = e.lx;
    c.ly = e.ly;
    c.pozo = [e.px, e.pz, e.pr];
    M.dibujar({ espejo: modo === 'completa', giroLuz: e.giro + raton.x * bal * 6, planoA: e.plano });
    for (const a of anclas) situar(a);
    mide.fotogramas++;
  }
  function situar(a) {
    // Una línea por el aire: se le dan sus puntos ya en píxeles y ella se dibuja.
    if (a.linea) {
      const q = a.puntos.map((p) => M.aPantalla(p[0], p[1], p[2]));
      a.linea(q.some((p) => p[2] < 0.1) ? null : q.map((p) => [p[0] * ancho, p[1] * alto]));
      return;
    }
    const p = typeof a.p === 'function' ? a.p() : a.p;
    if (!p) {
      a.el.style.visibility = 'hidden';
      return;
    }
    const [x, y, w] = M.aPantalla(p[0], p[1], p[2]);
    const fuera = w < 0.1 || x < -0.15 || x > 1.15;
    a.el.style.visibility = fuera ? 'hidden' : '';
    if (!fuera) a.el.style.transform = `translate(${(x * ancho + (a.dx || 0)).toFixed(1)}px, ${(y * alto + (a.dy || 0)).toFixed(1)}px)`;
  }
  // Si la gráfica no llega, primero menos resolución y luego modo ligero.
  const autom = { si: true, aviso: null };
  function vigilar(ms) {
    mide.ms.push(ms);
    if (mide.ms.length > 900) mide.ms.shift();
    lentos.push(ms);
    if (lentos.length < 50) return;
    const med = [...lentos].sort((a, b) => a - b)[25];
    lentos = [];
    if (med < 24) return;
    if (escala > 0.7) escala = Math.max(0.64, escala - 0.18);
    else if (modo === 'completa' && autom.si) {
      poner('ligera');
      if (autom.aviso) autom.aviso();
    } else return;
    tamano();
  }

  // ---------------------------------------------------------------- tamaño
  const medir = () => {
    const cv = lienzo();
    ancho = cv.clientWidth;
    alto = cv.clientHeight;
    dpr = modo === 'completa' ? Math.min(1.5, devicePixelRatio || 1) : 1;
    return ancho > 0 && alto > 0 && M.medida(ancho, alto, dpr * escala);
  };
  function tamano() {
    if (!M || dormida) return;
    if (!medir()) return;
    recolocar(true);
    // La cámara va a su sitio de golpe: al cambiar de tamaño la ventana no debe «bailar».
    plantaCamara();
    pintar();
    despierta();
  }
  const plantaCamara = () => {
    Object.assign(cam.e, cam.o);
    for (const k of claves) cam.v[k] = 0;
  };

  // ---------------------------------------------------------------- colocaciones
  const COLOCA = { cola, muro, pilas, mapa, vuelo, pieza, nada };
  function recolocar(rapido) {
    if (!M || dormida || !COLOCA[vista]) return;
    COLOCA[vista](op, rapido);
  }
  const ocultar = (p, d = {}) => destino(p, { x: p.o[0], y: p.o[1], z: p.o[8] > 0 ? p.o[2] - 1.2 : p.o[2], q: [p.o[3], p.o[4], p.o[5], p.o[6]], s: 0.82, pres: 0, luz: 0.5, ...d });
  const ponCam = (o, k) => {
    Object.assign(cam.o, { plano: 0, giro: 0 }, o);
    cam.k = k;
  };
  const zonaDe = (o) => (typeof o.zona === 'function' ? o.zona(ancho, alto) : o.zona) || { x: 0, y: 0, w: ancho, h: alto };

  function nada() {
    for (const p of M.placas) ocultar(p);
  }

  // Hoy: la fila. o = { ids, zona, sale }
  function cola(o, rapido) {
    const z = zonaDe(o);
    const N = modo === 'ligera' ? 7 : 11;
    const fov = 27;
    ponCam({ yaw: 0.16, pit: 0.115, fx: 0.62, fy: 0.46, fz: -0.6, fov, ...encuadre(2.5, 1.4, z, fov), px: 0.5, pz: -0.5, pr: 4.4 }, 40);
    const sitio = new Map(o.ids.slice(0, N).map((id, i) => [id, i]));
    for (const p of M.placas) {
      const i = sitio.get(p.id);
      if (i === undefined) {
        if (o.sale === p.id) destino(p, { x: -2.3, y: 0.62, z: 1.6, q: giro(0.95, 0, 0.05), s: 0.9, pres: 0, luz: 1 });
        else ocultar(p, { x: 0.62 + N * 0.6, y: 0.5, z: -1 - N * 1.25, q: giro(-0.3), s: 1 });
        continue;
      }
      const f = i / N;
      // Las que llegan entran por el fondo, no atravesando a las demás.
      if (p.e[8] < 0.02 && !rapido) naceEn(p, 0.6 + (i + 3) * 0.64, 0.5, -(i + 3) * 1.3, giro(-0.3), 1, 0.6);
      destino(p, { x: i ? 0.5 + i * 0.6 : 0, y: 0.502, z: i ? -0.55 - i * 1.12 : 0, q: giro(i ? -0.36 : -0.2), s: 1, pres: i < 2 ? 1 : Math.pow(1 - f, 0.8), luz: i ? 0.86 - f * 0.3 : 1 }, rapido ? 0 : Math.min(0.4, i * 0.035));
    }
    enGrande(o.ids.slice(0, 4));
  }

  // Webs: el muro. o = { grupos: [{ nombre, ids }], zona, elegida, hueco, alInicio }
  const mur = { a: 0, v: 0, ir: null, min: 0, max: 0, R: 12.5, paso: 0.14, filas: 5, encima: null, cols: [], nuevo: true, cam: null };
  function muro(o, rapido) {
    const z = zonaDe(o);
    const total = o.grupos.reduce((n, g) => n + g.ids.length, 0);
    const filas = total > 60 ? 5 : total > 24 ? 4 : total > 8 ? 3 : total > 3 ? 2 : 1;
    const pasoY = 1.13;
    mur.paso = 1.74 / mur.R;
    mur.filas = filas;
    const fov = 44;
    const altoM = filas * pasoY;
    // Siempre se ve entero de alto; si hay pocas, se acercan.
    const cols = [];
    let c = 0;
    o.grupos.forEach((g, gi) => {
      const n = Math.ceil(g.ids.length / filas);
      cols.push({ g, ini: c, n });
      c += n + (gi < o.grupos.length - 1 ? 0.55 : 0);
    });
    mur.cols = cols;
    const anchoT = c * mur.paso;
    const tv = Math.tan((fov * Math.PI) / 360);
    const rotulos = o.grupos.some((g) => g.nombre) ? 42 : 8; // lo que ocupan los nombres, encima de la primera fila
    let enc;
    let semi;
    // Hacia los lados el muro se acerca y crece. Se aleja lo justo para que el nombre del borde quede por debajo de los filtros.
    for (let H = Math.max(3.4, altoM + 0.75), i = 0; i < 24; i++, H *= 1.02) {
      enc = encuadre(1, H, z, fov);
      semi = Math.atan((tv * (ancho / alto) * enc.dist) / mur.R) * 0.94;
      const fondo = enc.dist - mur.R * (1 - Math.cos(Math.min(semi, anchoT / 2)));
      const sube = ((altoM / 2 + 0.09) * alto) / (2 * tv * Math.max(1, fondo)) + rotulos;
      if (sube <= z.h / 2 + 6) break;
    }
    // Si cabe entero, centrado y quieto; si no, se desliza de un extremo a otro.
    if (anchoT <= semi * 2) mur.min = mur.max = anchoT / 2 - mur.paso / 2;
    else {
      mur.min = semi - mur.paso * 0.62;
      mur.max = anchoT - semi - mur.paso * 0.38;
    }
    if (mur.nuevo || o.alInicio) {
      mur.a = o.en ?? mur.min;
      mur.v = 0;
      mur.ir = null;
    }
    o.en = null;
    mur.semi = semi / 0.94;
    mur.total = anchoT;
    mur.nuevo = o.alInicio = false;
    mur.a = Math.max(mur.min, Math.min(mur.max, mur.a));
    mur.cam = { fov, dist: enc.dist, lx: enc.lx, ly: enc.ly, centro: 0.16 + altoM / 2 };
    camMuro();
    const sitio = new Map();
    cols.forEach(({ g, ini }) => g.ids.forEach((id, i) => sitio.set(id, [ini + Math.floor(i / filas), filas - 1 - (i % filas)])));
    for (const p of M.placas) {
      const s = sitio.get(p.id);
      if (!s) {
        ocultar(p);
        p.ang = null;
        continue;
      }
      p.ang = s[0] * mur.paso;
      p.fila = s[1];
      sitioMuro(p, rapido ? 0 : Math.min(0.5, Math.abs(p.ang - mur.a) * 0.22 + s[1] * 0.025 + azar(p.id) * 0.06));
    }
    if (o.elegida) enGrande([o.elegida]);
  }
  // La cámara está dentro del arco y gira sobre su centro.
  function camMuro() {
    const c = mur.cam;
    const a = mur.a;
    const fx = Math.sin(a) * mur.R;
    const fz = -Math.cos(a) * mur.R;
    ponCam({ yaw: -a, pit: 0.02, dist: c.dist, fx, fy: c.centro, fz, fov: c.fov, lx: c.lx, ly: c.ly, px: fx * 0.8, pz: fz * 0.8, pr: 8, giro: -a }, 60);
  }
  function sitioMuro(p, espera = 0) {
    const R = mur.R;
    const enc = mur.encima === p.id && !op.elegida;
    if (op.elegida === p.id) {
      // La elegida sale del muro y se planta delante, junto a su ficha.
      const c = mur.cam;
      const d = c.dist * 0.44;
      const t = Math.tan((c.fov * Math.PI) / 360) * (ancho / alto);
      const b = mur.a;
      const dir = [Math.sin(b), -Math.cos(b)];
      const der = [Math.cos(b), Math.sin(b)];
      const ojo = [dir[0] * (R - c.dist), dir[1] * (R - c.dist)];
      const med = op.hueco ? op.hueco(ancho, alto) : { x: 0, w: ancho };
      const u = (((med.x + med.w / 2) / ancho) * 2 - 1 - c.lx) * t * d;
      const s = Math.min(1.6, ((med.w / ancho) * 2 * t * d * 0.8) / M.AN);
      destino(p, { x: ojo[0] + dir[0] * d + der[0] * u, y: c.centro + 0.06, z: ojo[1] + dir[1] * d + der[1] * u, q: giro(-b + 0.22, -0.02), s, luz: 1 });
      return;
    }
    const a = p.ang;
    const r = R - (enc ? 0.75 : 0);
    destino(p, { x: Math.sin(a) * r, y: 0.72 + p.fila * 1.13, z: -Math.cos(a) * r, q: giro(-a), s: enc ? 1.06 : 1, luz: op.elegida ? 0.28 : enc ? 1.12 : 0.94 }, espera);
  }

  // Estadísticas: pilas. o = { grupos: [{ ids, luz }], zona }
  const PASO_PILA = 1.96;
  const yPila = (i, s) => (M.GR * 0.5 + i * (M.GR + 0.004)) * s;
  function pilas(o, rapido) {
    const n = o.grupos.length;
    const maxN = Math.max(1, ...o.grupos.map((g) => g.ids.length));
    const altoM = Math.max(1.6, yPila(maxN, 1));
    const fov = 20;
    ponCam({ yaw: 0, pit: 0.3, fx: 0, fy: altoM * 0.46 - 0.1, fz: 0, fov, ...encuadre(n * PASO_PILA + 0.5, altoM + 1.5, zonaDe(o), fov), px: 0, pz: 0.4, pr: 9.5 }, 36);
    const sitio = new Map();
    o.grupos.forEach((g, gi) => g.ids.forEach((id, i) => sitio.set(id, [gi, i, g])));
    for (const p of M.placas) {
      const s = sitio.get(p.id);
      if (!s) {
        ocultar(p);
        continue;
      }
      const [gi, i, g] = s;
      const q = tumbada(0.5 + (azar(p.id) - 0.5) * 0.09);
      const x = (gi - (n - 1) / 2) * PASO_PILA + (azar(p.id, 1) - 0.5) * 0.05;
      const z = (azar(p.id, 2) - 0.5) * 0.05;
      if (!rapido && p.e[8] < 0.02) naceEn(p, x, yPila(i, 1) + 2.4 + i * 0.04, z, q, 0.98);
      destino(p, { x, y: yPila(i, 1), z, q, s: 0.98, luz: g.luz ?? 1, som: i ? 0 : 1 }, rapido ? 0 : 0.05 * gi + i * Math.min(0.02, 0.9 / maxN));
    }
  }
  // Sitio de un rótulo: encima de la pila gi o en el suelo, delante de ella.
  function anclaPila(gi, donde) {
    const g = op.grupos && op.grupos[gi];
    if (!g || !M) return null;
    const x = (gi - (op.grupos.length - 1) / 2) * PASO_PILA;
    return donde === 'base' ? [x, 0, 1.12] : [x, yPila(g.ids.length, 1) + 0.16, -0.25];
  }

  // Zonas: pilas en el plano. o = { pueblos: [{ nombre, x, z, ids }], zona, an, al, fx, fz, k, apagar }
  function mapa(o, rapido) {
    const fov = 24;
    const k = o.k || 0.42;
    ponCam({ yaw: o.yaw ?? 0.2, pit: o.pit ?? 0.62, fx: o.fx || 0, fy: 0.3, fz: o.fz || 0, fov, ...encuadre(o.an, o.al, zonaDe(o), fov), px: 0, pz: 0, pr: 7.5, plano: 1 }, 34);
    // Al pasar de sección, el plano nuevo entra deslizándose por su lado.
    if (o.entra && !rapido) {
      cam.e.fx = cam.o.fx + -o.entra * 5;
      cam.e.plano = 0;
      cam.v.fx = cam.v.plano = 0;
    }
    o.entra = 0;
    const sitio = new Map();
    o.pueblos.forEach((g, gi) => g.ids.forEach((id, i) => sitio.set(id, [gi, i, g])));
    for (const p of M.placas) {
      const s = sitio.get(p.id);
      if (!s) {
        ocultar(p);
        continue;
      }
      const [gi, i, g] = s;
      const q = tumbada(0.42 + (azar(p.id) - 0.5) * 0.12);
      const x = g.x + (azar(p.id, 1) - 0.5) * 0.02;
      const z = g.z + (azar(p.id, 2) - 0.5) * 0.02;
      if (!rapido && p.e[8] < 0.02) naceEn(p, x, yPila(i, k) + 1.6 + i * 0.02, z, q, k);
      destino(p, { x, y: yPila(i, k), z, q, s: k, luz: o.apagar && o.apagar !== g.nombre ? 0.35 : 1, som: i ? 0 : 1 }, rapido ? 0 : 0.06 * gi + i * 0.012);
    }
  }

  // De una ficha (o de donde esté la placa) a pantalla completa. o = { id, desde: rect | null, hasta: rect }
  function vuelo(o, rapido) {
    const fov = 26;
    const dist = 1 / (2 * Math.tan((fov * Math.PI) / 360)); // el alto del lienzo mide 1
    const aMundo = (r) => ({ x: (r.x + r.w / 2 - ancho / 2) / alto, y: 0.5 - (r.y + r.h / 2) / alto, s: Math.max(r.w / alto / M.AN, r.h / alto) });
    const fin = aMundo(o.hasta);
    const recta = { yaw: 0, pit: 0, fx: 0, fy: 0, fz: 0, fov, dist, lx: 0, ly: 0, px: 0, pz: 0, pr: 0.01 };
    ponCam(recta, 90);
    const p0 = porId.get(o.id);
    if (p0 && !o.hecho && !rapido) {
      o.hecho = true;
      let a = o.desde && aMundo(o.desde);
      if (!a && p0.e[8] > 0.3) {
        // Ya se estaba viendo en la escena: sale de donde está en pantalla.
        const [x, y, w] = M.aPantalla(p0.e[0], p0.e[1], p0.e[2]);
        a = { x: (x - 0.5) * (ancho / alto), y: 0.5 - y, s: p0.e[7] / Math.max(0.1, w * 2 * Math.tan((M.cam.fov * Math.PI) / 360)) };
      }
      if (!a) a = { x: 0, y: 0, s: fin.s * 0.6 };
      plantaCamara();
      p0.e.set([a.x, a.y, 0, 0, 0, 0, 1, a.s, 1, 1, p0.e[10]]);
      p0.v.fill(0);
      p0.v[4] = -2.6; // un giro leve al despegar: se ve el canto y la luz lo recorre
      p0.k = 74;
      for (const p of M.placas) if (p !== p0) (p.e[8] = 0), p.v.fill(0);
    }
    for (const p of M.placas) {
      p.k = p === p0 ? 74 : 130;
      if (p === p0) destino(p, { x: fin.x, y: fin.y, z: 0, q: [0, 0, 0, 1], s: fin.s, luz: 1, punto: 0 });
      else ocultar(p);
    }
    ultVuelo = { cam: { ...cam.o }, pose: [fin.x, fin.y, 0, 0, 0, 0, 1, fin.s] };
    enGrande([o.id]);
  }

  // La venta: la placa sola, un giro entero bajo el foco y el punto rojo. o = { id, zona, punto }
  function pieza(o) {
    const fov = 24;
    ponCam({ yaw: 0.1, pit: 0.1, fx: 0, fy: 0.52, fz: 0, fov, ...encuadre(2.3, 1.5, zonaDe(o), fov), px: 0, pz: 0, pr: 3.2, giro: o.punto ? 0.5 : 0 }, 30);
    for (const p of M.placas) {
      if (p.id !== o.id) {
        p.k = 130;
        ocultar(p);
        continue;
      }
      if (!o.hecho) {
        o.hecho = true;
        p.e.set([0, 0.5, 0.2, ...giro(-Math.PI * 1.04), 1, 0, 1, 0]);
        p.v.fill(0);
        p.k = 9;
      }
      destino(p, { x: 0, y: 0.503, z: 0, q: giro(-0.22), s: 1, luz: 1, punto: o.punto ? 1 : 0 });
    }
    enGrande([o.id]);
  }

  // ---------------------------------------------------------------- poner una vista
  function poner3d(nombre, opciones = {}) {
    if (!M || modo === 'plana') return false;
    if (nombre === 'nada') {
      vista = nombre;
      op = {};
      dormir();
      return true;
    }
    const antes = vista;
    vista = nombre;
    op = opciones;
    if (nombre !== antes || dormida) {
      for (const p of M.placas) p.k = 0;
      cbVista = {};
      anclas = [];
      mur.encima = null;
      if (nombre === 'muro') mur.nuevo = true;
    }
    clearTimeout(tDormir);
    const venia = dormida;
    dormida = false;
    visible = true;
    lienzo().classList.add('on');
    medir();
    if (nombre === 'muro') cbVista.mueve = mueveMuro;
    // De vuelta de la vista previa: la placa sigue llenando la pantalla y la cámara está donde se quedó.
    const vuelve = venia && opciones.vuelve && porId.get(opciones.vuelve);
    if (vuelve && ultVuelo) {
      Object.assign(cam.e, ultVuelo.cam);
      for (const k of claves) cam.v[k] = 0;
      vuelve.e.set([...ultVuelo.pose, 1, 1, 0]);
      vuelve.v.fill(0);
    }
    recolocar(false);
    if (venia && !vuelve && nombre !== 'vuelo') {
      // Se despierta ya con la cámara en su sitio: lo que se mueve son las placas.
      plantaCamara();
      if (opciones.deGolpe) for (const p of M.placas) salta(p);
    }
    cargar();
    despierta();
    return true;
  }
  // Al salir a una vista sin 3D: se apaga el lienzo y, si se tarda en volver, se sueltan las texturas.
  function dormir() {
    lienzo().classList.remove('on');
    if (dormida) return;
    dormida = true;
    para();
    anclas = [];
    cbVista = {};
    for (const p of M.placas) {
      p.o[8] = p.e[8] = 0;
      p.sig = null;
      p.v.fill(0);
    }
    soltarLuego();
  }
  function soltarLuego() {
    clearTimeout(tDormir);
    tDormir = setTimeout(() => {
      if (!dormida) return;
      M.medida(1, 1, 1); // los búferes del lienzo son lo que más pesa
      tDormir = setTimeout(() => {
        if (!dormida) return;
        M.soltar();
        hd.length = 0;
        for (const p of M.placas) {
          p.sello = p.selloHd = p.tex = p.texO = 0;
          p.hd = -1;
        }
      }, 25000);
    }, 500);
  }

  // Antes de volver de la vista previa: que la placa que va a encoger ya tenga su portada.
  async function prepara(id) {
    if (!M || modo === 'plana' || !dormida || !porId.has(id)) return;
    clearTimeout(tDormir);
    dormida = false;
    if (M.reservar(capaMax)) {
      for (const p of M.placas) {
        p.sello = 0;
        p.hd = -1;
      }
      hd.length = 0;
    }
    await Promise.race([enGrande([id]), new Promise((r) => setTimeout(r, 280))]);
    para();
    dormida = true;
    soltarLuego();
  }

  // ---------------------------------------------------------------- manejar el muro
  let arr = null; // arrastre en marcha
  function rectaCam() {
    camMuro();
    plantaCamara();
    if (cbVista.alMover) cbVista.alMover();
  }
  function mueveMuro(dt) {
    if (arr && arr.movido) {
      rectaCam();
      return true;
    }
    if (mur.ir != null) {
      const d = mur.ir - mur.a;
      mur.a += d * Math.min(1, dt * 7);
      if (Math.abs(d) < 0.002) {
        mur.a = mur.ir;
        mur.ir = null;
      }
      rectaCam();
      return true;
    }
    if (Math.abs(mur.v) < 0.0015) return false;
    mur.a += mur.v * dt;
    mur.v *= Math.exp(-dt * 3.1);
    for (const tope of [mur.min, mur.max])
      if ((tope === mur.min && mur.a < tope) || (tope === mur.max && mur.a > tope)) {
        mur.a += (tope - mur.a) * Math.min(1, dt * 12);
        mur.v *= 0.8;
        if (Math.abs(mur.v) < 0.01) mur.ir = tope;
      }
    rectaCam();
    return true;
  }
  const donde = (e) => {
    const r = lienzo().getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };
  const idEn = (u, v) => {
    const i = M.tocar(u, v);
    return i < 0 ? null : M.placas[i].id;
  };
  // Conecta una zona del documento (que está encima del lienzo) con la escena.
  // o = { clic(id, e), encima(id, e), doble(id, e), vale(id), arrastra }
  function escuchar(el, o) {
    if (!M || modo === 'plana') return;
    let pend = 0;
    let ult = null;
    const encima = (id, e) => o.encima && o.encima(id, e);
    el.addEventListener('pointermove', (e) => {
      ult = e;
      if (arr) {
        const dx = e.clientX - arr.x;
        if (!arr.movido && Math.abs(dx) < 5) return;
        if (!arr.movido) {
          arr.movido = true;
          el.setPointerCapture(e.pointerId);
          el.classList.add('arrastrando');
          encima(null);
        }
        const k = (2 * Math.tan((mur.cam.fov * Math.PI) / 360) * mur.cam.dist) / alto / mur.R;
        let a = arr.a - dx * k;
        if (a < mur.min) a = mur.min - (mur.min - a) * 0.35;
        if (a > mur.max) a = mur.max + (a - mur.max) * 0.35;
        const ahora = performance.now();
        if (ahora - arr.t > 4) {
          arr.v = arr.v * 0.6 + ((a - mur.a) / ((ahora - arr.t) / 1000)) * 0.4;
          arr.t = ahora;
          mur.a = a;
        }
        despierta();
        return;
      }
      if (pend) return;
      pend = requestAnimationFrame(() => {
        pend = 0;
        if (dormida || !visible) return;
        const [u, v] = donde(ult);
        if (modo === 'completa') {
          raton.ox = u * 2 - 1;
          raton.oy = v * 2 - 1;
        }
        if (o.encima || o.clic) {
          const id = idEn(u, v);
          el.classList.toggle('sobre', !!id && (!o.vale || o.vale(id)));
          encima(id, ult);
        }
        despierta();
      });
    });
    el.addEventListener('pointerleave', () => {
      raton.ox = raton.oy = 0;
      encima(null);
      despierta();
    });
    if (o.arrastra) {
      el.addEventListener('pointerdown', (e) => {
        if (e.button || e.target.closest('button, input, a, select, textarea, .no-arrastra')) return;
        mur.ir = null;
        mur.v = 0;
        arr = { x: e.clientX, a: mur.a, t: performance.now(), v: 0, movido: false };
      });
      const suelta = () => {
        if (!arr) return;
        const a = arr;
        arr = null;
        el.classList.remove('arrastrando');
        if (!a.movido) return;
        mur.v = performance.now() - a.t > 80 ? 0 : Math.max(-3, Math.min(3, a.v));
        if (mur.a < mur.min) mur.ir = mur.min;
        if (mur.a > mur.max) mur.ir = mur.max;
        el._arrastro = performance.now();
        despierta();
      };
      el.addEventListener('pointerup', suelta);
      el.addEventListener('pointercancel', suelta);
      el.addEventListener(
        'wheel',
        (e) => {
          if (e.ctrlKey || (e.target.closest && e.target.closest('.no-arrastra'))) return;
          e.preventDefault();
          const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
          mur.v = 0;
          mur.ir = Math.max(mur.min, Math.min(mur.max, (mur.ir ?? mur.a) + (d / 100) * mur.paso * 1.15));
          despierta();
        },
        { passive: false }
      );
    }
    if (o.clic)
      el.addEventListener('click', (e) => {
        if (el._arrastro && performance.now() - el._arrastro < 80) return;
        if (e.target.closest('button, input, a, select, textarea, .no-arrastra')) return;
        o.clic(idEn(...donde(e)), e);
      });
    if (o.doble)
      el.addEventListener('dblclick', (e) => {
        if (e.target.closest('button, input, a, select, textarea, .no-arrastra')) return;
        const id = idEn(...donde(e));
        if (id) o.doble(id, e);
      });
  }

  // ---------------------------------------------------------------- calidad
  // 'completa' | 'ligera' | 'plana' → devuelve el que queda puesto (sin gráfica de verdad, siempre «plana»).
  let ro = null;
  let sinGrafica = false;
  function poner(m) {
    if (sinGrafica) m = 'plana';
    if (m !== 'plana' && !M) {
      M = window.Motor3D(lienzo());
      if (M && M.porPrograma) M = null;
      if (!M) {
        m = 'plana';
        sinGrafica = true;
      }
      else {
        M.luz(tema.k);
        M.alVolver = () => {
          for (const p of M.placas) {
            p.sello = p.selloHd = p.tex = p.texO = 0;
            p.hd = -1;
          }
          hd.length = 0;
          cargar();
          despierta();
        };
        ro = new ResizeObserver(() => tamano());
        ro.observe(lienzo());
      }
    }
    modo = m;
    document.documentElement.dataset.calidad = modo;
    if (modo === 'plana' && M) dormir();
    return modo;
  }

  const punta = (id, lado) => {
    const p = porId.get(id);
    if (!p || !M) return null;
    const a = gira([p.e[3], p.e[4], p.e[5], p.e[6]], [0, lado * 0.5 * p.e[7], 0]);
    return [p.e[0] + a[0], p.e[1] + a[1], p.e[2] + a[2]];
  };
  return {
    poner,
    get modo() {
      return modo;
    },
    get hay3d() {
      return modo !== 'plana' && !!M;
    },
    get sinGrafica() {
      return sinGrafica;
    },
    get grafica() {
      return M ? M.grafica : '';
    },
    get cual() {
      return dormida ? 'nada' : vista;
    },
    auto(si, aviso) {
      autom.si = si;
      autom.aviso = aviso;
    },
    calidadNueva() {
      escala = 1;
      lentos = [];
      tamano();
      recolocar(true);
      despierta();
    },
    webs,
    prepara,
    vista: poner3d,
    // Cambia las opciones de la vista actual y recoloca.
    cambiar(o) {
      Object.assign(op, o);
      recolocar(false);
      despierta();
    },
    rotulos(lista) {
      anclas = lista;
      if (!M || dormida) return;
      M.encuadrar();
      for (const a of anclas) situar(a);
      despierta();
    },
    anclaPila,
    escuchar,
    encima(id) {
      if (vista !== 'muro' || mur.encima === id) return;
      const a = porId.get(mur.encima);
      mur.encima = id;
      if (a && a.ang != null) sitioMuro(a);
      const b = porId.get(id);
      if (b && b.ang != null) sitioMuro(b);
      despierta();
    },
    arriba: (id) => punta(id, 1),
    abajo: (id) => punta(id, -1),
    get muro() {
      return mur;
    },
    alMover(fn) {
      cbVista.alMover = fn;
    },
    irA(a) {
      mur.v = 0;
      mur.ir = Math.max(mur.min, Math.min(mur.max, a));
      despierta();
    },
    anguloDe(id) {
      const p = porId.get(id);
      return p && p.ang != null ? p.ang : null;
    },
    plano(canvas, caja) {
      if (M) M.plano(canvas, caja);
    },
    tema(dia, deGolpe) {
      tema.o = dia ? 1 : 0;
      if (deGolpe || dormida) {
        tema.k = tema.o;
        if (M) M.luz(tema.k);
      }
      despierta();
    },
    // La zona del lienzo ha salido de la pantalla (o la ventana se ha escondido): se para.
    seVe(si) {
      if (visible === si) return;
      visible = si;
      if (si) despierta();
      else para();
    },
    despierta,
    quieta: () => !raf,
    mide,
    _dentro: () => ({ M, cam, porId, escala, dpr, ancho, alto, dormida, visible, vista, op }),
  };
})();
