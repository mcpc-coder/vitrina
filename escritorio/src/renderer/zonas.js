'use strict';
// Zonas: cuánto hay hecho en cada pueblo y qué negocio sería el siguiente.
// Solo define funciones y tablas; usa las utilidades de app.js, ventas.js y la escena 3D.

function zonasData() {
  const pros = ((S.prospectos && S.prospectos.prospectos) || []).map((x) => ({ ...x }));
  const webs = S.projects;
  // cruce prospecto ↔ web por nombre normalizado (o por el campo «prospecto» de la ficha)
  const idx = new Map();
  const put = (k, p) => {
    if (!k) return;
    if (!idx.has(k)) idx.set(k, []);
    if (!idx.get(k).includes(p)) idx.get(k).push(p);
  };
  for (const p of webs) {
    put(normTxt(p.name), p);
    put(normTxt(String(p.client || '').split('·')[0]), p);
    put(normTxt(sale(p).prospecto), p);
  }
  const matched = new Map(); // web.id → prospecto
  // 1.ª pasada: mismo nombre (o el «prospecto» que diga la ficha).
  for (const x of pros) {
    x.pk = puebloKey(x.pueblo);
    x.nk = normTxt(x.negocio);
    // En Madrid, la zona es el distrito (normalizado: «Cdad. Lineal» → Ciudad Lineal).
    x.distrito = x.pk === 'Madrid' ? distritoDe(x.zona) : '';
    const cands = idx.get(x.nk) || [];
    const w = cands.find((p) => puebloKey(sale(p).pueblo) === x.pk && !matched.has(p.id)) || cands.find((p) => !sale(p).pueblo && !matched.has(p.id)) || null;
    x.w = w;
    if (w) matched.set(w.id, x);
  }
  // 2.ª pasada: en el estudio los nombres vienen más largos.
  // Se acepta si un nombre contiene al otro con palabras enteras y los dos son del mismo pueblo.
  const dentro = (a, b) => a.length >= 6 && (' ' + b + ' ').includes(' ' + a + ' ');
  for (const x of pros) {
    if (x.w || !x.nk) continue;
    let best = null;
    let bestLen = 0;
    for (const p of webs) {
      if (matched.has(p.id) || !sale(p).pueblo || puebloKey(sale(p).pueblo) !== x.pk) continue;
      for (const k of [normTxt(p.name), normTxt(String(p.client || '').split('·')[0])]) {
        if (!k) continue;
        const len = dentro(k, x.nk) ? k.length : dentro(x.nk, k) ? x.nk.length : 0;
        if (len > bestLen) {
          best = p;
          bestLen = len;
        }
      }
    }
    if (best) {
      x.w = best;
      matched.set(best.id, x);
    }
  }
  // El nivel (alta/media/baja) se mide dentro de cada zona: Madrid y sus municipios por un lado, el corredor de la A-4 por otro,
  // para que los porcentajes de Madrid no apaguen los de los pueblos de siempre.
  const grupoProb = (k) => (ZONA_MADRID.has(k) ? 'madrid' : k === 'Sevilla' || k === 'Málaga' ? 'andalucia' : k === 'Barcelona' ? 'catalunya' : k === 'A Coruña' ? 'galicia' : k === 'Bilbao' ? 'paisvasco' : 'a4');
  const maxG = {};
  for (const x of pros) maxG[grupoProb(x.pk)] = Math.max(maxG[grupoProb(x.pk)] || 0, x.prob || 0);
  for (const x of pros) {
    const w = x.w;
    const maxProb = maxG[grupoProb(x.pk)] || 0;
    x.sinWeb = normTxt(x.web) === 'no tiene';
    x.comprobar = normTxt(x.web) === 'comprobar';
    x.fuera = /descartad|no interesad/i.test(x.estado || '');
    x.demo = w ? 'web' : /^(hecha|enviada)$/i.test(x.demo || '') ? x.demo : '';
    x.nivel = x.prob == null ? 'nd' : maxProb > 0 && x.prob >= maxProb * 0.66 ? 'alta' : maxProb > 0 && x.prob >= maxProb * 0.33 ? 'media' : 'baja';
  }
  const keys = [...PUEBLOS, 'Otros'];
  const st = {};
  for (const k of keys) st[k] = { key: k, pros: 0, sinWeb: 0, cubiertos: 0, comprobar: 0, webs: 0, enviadas: 0, respuestas: 0, vendidas: 0, lista: [], websLista: [] };
  for (const x of pros) {
    const z = st[x.pk];
    z.pros++;
    if (x.sinWeb) z.sinWeb++;
    // Avance: negocios sin web propia que ya tienen su web hecha en VITRINA.
    if (x.sinWeb && x.w) z.cubiertos++;
    if (x.comprobar) z.comprobar++;
    z.lista.push(x);
  }
  for (const p of webs) {
    const x = matched.get(p.id);
    const k = sale(p).pueblo ? puebloKey(sale(p).pueblo) : x ? x.pk : 'Otros';
    const z = st[k];
    z.webs++;
    z.websLista.push(p);
    const f = fechasDe(p);
    if (f.enviada) z.enviadas++;
    if (f.respondio) z.respuestas++;
    if (etapaDe(p) === 'vendida') z.vendidas++;
  }
  const maxWebs = Math.max(1, ...keys.map((k) => st[k].webs));
  for (const k of keys) {
    const z = st[k];
    z.pct = z.sinWeb ? Math.min(1, z.cubiertos / z.sinWeb) : null;
    z.fill = z.pct != null ? z.pct : pros.length ? (z.webs ? 0.4 : 0) : (z.webs / maxWebs) * 0.6;
    z.lista.sort((a, b) => (b.prob ?? -1) - (a.prob ?? -1));
  }
  // Primero los que seguro que no tienen web; los dudosos, detrás. Después, por probabilidad.
  const duda = (x) => (x.seguro === 0 ? 2 : x.seguro === 1 ? 1 : 0);
  const mejores = (list) =>
    list
      .filter((x) => x.sinWeb && !x.demo && !x.fuera)
      .sort((a, b) => duda(a) - duda(b) || (b.prob ?? -1) - (a.prob ?? -1) || (b.seguro ?? 0) - (a.seguro ?? 0))
      .slice(0, 10);
  // «Otros» solo sale si queda alguien de un pueblo que no está en el mapa.
  const visibles = keys.filter((k) => k !== 'Otros' || st[k].pros || st[k].webs);
  return { pros, st, keys: visibles, matched, mejores, hay: pros.length > 0 };
}

// Mapa: Madrid arriba, de donde salen la A-6 (Pozuelo y Las Rozas, con la M-503 a Majadahonda), la M-513
// (Boadilla), la A-1 (Alcobendas y La Moraleja) y la A-4 de siempre hacia Pinto, Valdemoro, Ciempozuelos y Aranjuez.
// El corredor es el de antes bajado DY unidades: mismas formas y mismas distancias.
const MAPA_DY = 300;
const MAPA_CORTO = { 'Pozuelo de Alarcón': 'Pozuelo', 'Boadilla del Monte': 'Boadilla', 'Torrejón de Ardoz': 'Torrejón', 'Alcalá de Henares': 'Alcalá' };
// Cabeceras de «Sector por pueblo»: con guion blando para que quepan diez columnas en una ventana estrecha.
const REJILLA_CAB = { Majadahonda: 'Majada\u00ADhonda', Ciempozuelos: 'Ciempo\u00ADzuelos', Valdemoro: 'Valde\u00ADmoro', Aranjuez: 'Aran\u00ADjuez', Fuenlabrada: 'Fuenla\u00ADbrada' };
// Madrid y sus municipios: «Sector por pueblo» les da su propia escala de color.
const ZONA_MADRID = new Set(['Madrid', 'Pozuelo de Alarcón', 'Majadahonda', 'Las Rozas', 'Boadilla del Monte', 'Alcobendas']);
// Al Caribe se va en avión: línea a trazos y un avión que la recorre (quieto a medio camino si se pide menos movimiento).
const AVION = 'M14 0 C14 -1.3 12 -1.9 10 -1.9 L4.2 -1.9 L-2.2 -11 L-5 -11 L-1.8 -1.9 L-7.6 -1.7 L-10 -5 L-12 -5 L-10.6 0 L-12 5 L-10 5 L-7.6 1.7 L-1.8 1.9 L-5 11 L-2.2 11 L4.2 1.9 L10 1.9 C12 1.9 14 1.3 14 0 Z';
function vueloSvg(id, trazado, escala) {
  const fijo = quieto.matches;
  const anda = fijo ? 'keyPoints="0.5;0.5" keyTimes="0;1"' : 'keyPoints="0;1;1" keyTimes="0;0.86;1"';
  return `<g class="vuelo" aria-hidden="true"><path class="vuelo-via" id="${id}" d="${trazado}"/>
    <g class="avion"><path d="${AVION}" transform="scale(${escala})"/>
      <animateMotion dur="8s" repeatCount="indefinite" rotate="auto" calcMode="linear" ${anda}><mpath href="#${id}" xlink:href="#${id}"/></animateMotion>
      ${fijo ? '' : '<animate attributeName="opacity" dur="8s" repeatCount="indefinite" values="0;1;1;0;0" keyTimes="0;0.08;0.78;0.86;1"/>'}
    </g></g>`;
}
// El mapa va por secciones, como páginas: se pasan con las flechas, deslizando o con ← y →.
// Los pueblos que no están en ninguna otra (y «Otros») son de la primera.
const SECCIONES = [
  { nombre: 'Madrid', sub: 'y alrededores', pueblos: null },
  { nombre: 'Andalucía', sub: 'Sevilla y Málaga', pueblos: ['Sevilla', 'Málaga'] },
  { nombre: 'Catalunya', sub: 'Barcelona', pueblos: ['Barcelona'] },
  { nombre: 'Galicia', sub: 'A Coruña', pueblos: ['A Coruña'] },
  { nombre: 'País Vasco', sub: 'Bilbao', pueblos: ['Bilbao'] },
  { nombre: 'Fuera de España', sub: 'Caribe', pueblos: ['Caribe'] },
];
const seccionDe = (k) => Math.max(0, SECCIONES.findIndex((s) => s.pueblos && s.pueblos.includes(k)));
const seccionVista = () => (ui.zona ? seccionDe(ui.zona) : ui.zSec || 0);
// Los mismos datos, solo con los pueblos de una sección.
const soloSeccion = (d, i) => ({ ...d, keys: d.keys.filter((k) => seccionDe(k) === i), pros: d.pros.filter((x) => seccionDe(x.pk) === i) });
function seccionNav(i) {
  const flecha = (n, lado) =>
    SECCIONES[n]
      ? `<button class="z-flecha ${lado}" data-act="zona-sec" data-sec="${n}" title="${lado === 'izq' ? '←' : '→'} ${SECCIONES[n].nombre}" aria-label="Ir a ${SECCIONES[n].nombre}">${icon('back')}<span>${SECCIONES[n].nombre}</span></button>`
      : `<span class="z-flecha ${lado} nada"></span>`;
  return `<nav class="z-nav" aria-label="Secciones del mapa">${flecha(i - 1, 'izq')}
    <div class="z-sec" aria-live="polite"><b>${SECCIONES[i].nombre}</b><small>${SECCIONES[i].sub}</small>
      <span class="z-puntos">${SECCIONES.map((s, n) => `<button class="${n === i ? 'on' : ''}" data-act="zona-sec" data-sec="${n}" title="${s.nombre}" aria-label="${s.nombre}"${n === i ? ' aria-current="true"' : ''}></button>`).join('')}</span></div>
    ${flecha(i + 1, 'der')}</nav>`;
}
function pasaSeccion(n) {
  const de = ui.zSec || 0;
  if (ui.zona || n === de || !SECCIONES[n]) return;
  ui.zSec = n;
  ui.zEntra = n > de ? 1 : -1; // por qué lado entra el mapa nuevo
  ponGlobo('');
  render();
}
// Deslizar el mapa con el dedo o el ratón, y de lado con el panel táctil.
function deslizaSecciones(el) {
  let a = null;
  let rueda = 0;
  let paso = 0; // cuándo se deslizó: el clic que viene detrás no cuenta
  const vuelve = () => {
    a = null;
    el.style.transform = '';
    el.classList.remove('desliza');
  };
  el.addEventListener('pointerdown', (e) => {
    if (!e.button && e.isPrimary) a = { x: e.clientX, y: e.clientY, si: false };
  });
  el.addEventListener('pointermove', (e) => {
    if (!a || !e.isPrimary) return;
    const dx = e.clientX - a.x;
    if (!a.si) {
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(e.clientY - a.y)) return;
      a.si = true;
      el.setPointerCapture(e.pointerId);
      el.classList.add('desliza');
      ponGlobo('');
    }
    if (el.dataset.sigue) el.style.transform = `translateX(${SECCIONES[(ui.zSec || 0) - Math.sign(dx)] ? dx : dx * 0.25}px)`;
  });
  el.addEventListener('pointerup', (e) => {
    const b = a;
    vuelve();
    if (!b || !b.si) return;
    paso = performance.now();
    const dx = e.clientX - b.x;
    if (Math.abs(dx) > 50) pasaSeccion((ui.zSec || 0) - Math.sign(dx));
  });
  el.addEventListener('pointercancel', vuelve);
  el.addEventListener('dragstart', (e) => e.preventDefault());
  el.addEventListener(
    'click',
    (e) => {
      if (paso && performance.now() - paso < 120) {
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    },
    true
  );
  el.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || Math.abs(e.deltaX) < 12 || Math.abs(e.deltaX) < Math.abs(e.deltaY)) return;
      e.preventDefault();
      if (performance.now() - (pasaSeccion.rueda || 0) > 650) pasaSeccion((ui.zSec || 0) + Math.sign(e.deltaX));
      pasaSeccion.rueda = performance.now();
    },
    { passive: false }
  );
}
// Las secciones que no son Madrid: su ciudad en medio y hacia dónde sale cada carretera.
const MAPAS_CHICOS = {
  Sevilla: {
    vias: ['M110 120 C150 96 210 72 290 50', 'M110 120 H34', 'M110 120 C95 190 75 250 62 296', 'M110 120 C130 165 190 175 235 215', 'M188 178 C230 170 280 160 326 150', 'M235 215 C205 250 170 270 130 285', 'M235 215 C270 222 300 224 330 224'],
    letras: [[196, 68, 'A-4'], [44, 110, 'A-49'], [92, 236, 'AP-4'], [150, 188, 'A-45'], [262, 156, 'A-92'], [160, 254, 'A-7'], [294, 214, 'A-7']],
    rumbos: [[306, 40, 'MADRID ↗', 'middle'], [28, 142, '← HUELVA', 'start'], [62, 318, 'CÁDIZ ↓', 'middle'], [356, 138, 'GRANADA →', 'end'], [130, 308, 'MARBELLA ↙', 'middle'], [356, 246, 'MOTRIL →', 'end']],
  },
  Barcelona: {
    vias: ['M168 160 C200 120 240 80 300 52', 'M168 160 C120 150 80 140 34 136', 'M168 160 C150 210 110 262 74 300', 'M168 160 C160 120 150 80 146 44'],
    letras: [[238, 84, 'AP-7'], [78, 128, 'A-2'], [132, 252, 'AP-7'], [160, 74, 'C-16']],
    rumbos: [[312, 40, 'GIRONA ↗', 'middle'], [30, 160, '← LLEIDA', 'start'], [74, 322, 'TARRAGONA ↙', 'middle'], [146, 30, 'MANRESA ↑', 'middle']],
  },
  'A Coruña': {
    vias: ['M168 160 C200 120 240 80 300 52', 'M168 160 C120 166 80 172 34 176', 'M168 160 C164 210 150 262 138 304', 'M168 160 C210 200 250 238 306 262'],
    letras: [[238, 84, 'AP-9'], [84, 162, 'AG-55'], [164, 252, 'AP-9'], [250, 224, 'A-6']],
    rumbos: [[312, 40, 'FERROL ↗', 'middle'], [30, 200, '← CARBALLO', 'start'], [138, 326, 'SANTIAGO ↓', 'middle'], [312, 286, 'LUGO ↘', 'middle']],
  },
  Bilbao: {
    vias: ['M168 160 C204 124 250 92 306 74', 'M168 160 C120 150 80 140 34 136', 'M168 160 C172 210 184 262 196 304', 'M168 160 C160 120 150 80 146 44'],
    letras: [[236, 90, 'AP-8'], [78, 128, 'A-8'], [192, 252, 'AP-68'], [158, 74, 'BI-631']],
    rumbos: [[300, 58, 'DONOSTIA ↗', 'middle'], [30, 160, '← SANTANDER', 'start'], [196, 326, 'VITORIA-GASTEIZ ↓', 'middle'], [146, 30, 'BERMEO ↑', 'middle']],
  },
  Caribe: { vuelo: 'M64 262 C80 150 130 110 172 116', rumbos: [[64, 286, 'MADRID', 'middle']] },
};
function mapaSvg(d, sec = 0) {
  const Y = MAPA_DY;
  const chico = sec ? MAPAS_CHICOS[d.keys[0]] : null;
  const N = {
    Madrid: { x: 214, y: 240, r: 50, lx: 1 },
    'Pozuelo de Alarcón': { x: 130, y: 150, r: 22, lx: 0, chico: 1 },
    Majadahonda: { x: 62, y: 180, r: 22, lx: 0, chico: 1 },
    'Las Rozas': { x: 62, y: 64, r: 22, lx: 0, chico: 1 },
    'Boadilla del Monte': { x: 62, y: 300, r: 22, lx: 0, chico: 1 },
    Alcobendas: { x: 214, y: 64, r: 22, lx: 1, chico: 1 },
    Móstoles: { x: 62, y: 384, r: 22, lx: 0, chico: 1 },
    Leganés: { x: 62, y: 470, r: 22, lx: 0, chico: 1 },
    Fuenlabrada: { x: 62, y: 556, r: 22, lx: 0, chico: 1 },
    Getafe: { x: 238, y: 328, r: 22, lx: 0, chico: 1 },
    'Torrejón de Ardoz': { x: 312, y: 150, r: 22, lx: 0, chico: 1 },
    'Alcalá de Henares': { x: 320, y: 296, r: 22, lx: 0, chico: 1 },
    Sevilla: { x: 110, y: 120, r: 38, lx: 1 },
    Málaga: { x: 235, y: 215, r: 38, lx: 0 },
    Barcelona: { x: 168, y: 160, r: 50, lx: 1 },
    Bilbao: { x: 168, y: 160, r: 50, lx: 1 },
    'A Coruña': { x: 168, y: 160, r: 50, lx: 1 },
    Caribe: { x: 222, y: 140, r: 50, lx: 0 },
    Pinto: { x: 150, y: 108 + Y, r: 38, lx: 1 },
    Valdemoro: { x: 158, y: 232 + Y, r: 44, lx: 1 },
    Ciempozuelos: { x: 258, y: 352 + Y, r: 36, lx: 0 },
    Aranjuez: { x: 176, y: 478 + Y, r: 38, lx: -1 },
    Otros: { x: 62, y: 372 + Y, r: 27, lx: 0 },
  };
  const nodo = (k, i) => {
    const n = N[k];
    const z = d.st[k];
    const lam = n.r; // longitud de onda
    let ola = `M${n.x - 2 * n.r} ${n.y - n.r}`;
    for (let j = 0; j < 4; j++) ola += ` q${lam / 4} -3.2 ${lam / 2} 0 t${lam / 2} 0`;
    ola += ` V${n.y + n.r * 3 + 8} H${n.x - 2 * n.r} Z`;
    const ty = ((1 - z.fill) * 2 * n.r).toFixed(1);
    // Con prospectos pero todos con web propia y sin webs hechas: «—», no «0 webs».
    const todosConWeb = z.pct == null && z.pros && !z.webs;
    const val = z.pct != null ? Math.round(z.pct * 100) + '%' : todosConWeb ? '—' : String(z.webs);
    const sub = z.pct != null ? `${z.cubiertos} de ${z.sinWeb}` : todosConWeb ? 'con web' : z.webs === 1 ? 'web' : 'webs';
    const lado = n.lx;
    const sep = n.chico ? 12 : 16;
    const tx = lado > 0 ? n.x + n.r + sep : lado < 0 ? n.x - n.r - sep : n.x;
    const anchor = lado > 0 ? 'start' : lado < 0 ? 'end' : 'middle';
    const ny = lado ? n.y - 4 : n.y + n.r + (n.chico ? 19 : 24);
    const det = d.hay ? `${z.pros} ${z.pros === 1 ? 'prospecto' : 'prospectos'}` : `${z.webs} ${z.webs === 1 ? 'web hecha' : 'webs hechas'}`;
    // Sin ningún prospecto ni web: se ve, pero apagado.
    const apagado = !z.pros && !z.webs && k !== 'Otros';
    const cls = ['nodo', k === 'Otros' ? 'otros' : '', n.chico ? 'chico' : '', apagado ? 'apagado' : '', z.fill > 0 ? '' : 'vacio'].filter(Boolean).join(' ');
    return `<g class="${cls}" data-act="zona-open" data-pueblo="${esc(k)}" tabindex="0" role="button" aria-label="${esc(k)}" style="--ty:${ty}px;--full:${2 * n.r + 6}px;--lam:${lam}px;--d:${200 + i * 110}ms">
      <clipPath id="clip-${i}"><circle cx="${n.x}" cy="${n.y}" r="${n.r}"/></clipPath>
      <circle class="halo" cx="${n.x}" cy="${n.y}" r="${n.r + (n.chico ? 5 : 7)}"/>
      <circle class="base" cx="${n.x}" cy="${n.y}" r="${n.r}"/>
      <g clip-path="url(#clip-${i})"><g class="nivel"><path class="ola" d="${ola}"/></g></g>
      <circle class="aro" cx="${n.x}" cy="${n.y}" r="${n.r}"/>
      <text class="pct" x="${n.x}" y="${n.y + (n.chico ? 3 : 5)}" text-anchor="middle">${esc(val)}</text>
      <text class="pct-sub" x="${n.x}" y="${n.y + (n.chico ? 13 : 20)}" text-anchor="middle">${esc(sub)}</text>
      <text class="nombre" x="${tx}" y="${ny}" text-anchor="${anchor}">${esc((MAPA_CORTO[k] || k).toUpperCase())}</text>
      <text class="detalle" x="${tx}" y="${ny + (n.chico ? 15 : 17)}" text-anchor="${anchor}">${esc(det)}</text>
    </g>`;
  };
  const a4 = `M214 240 C214 300 150 ${Y + 2} 150 ${Y + 44} C150 ${Y + 62} 149 ${Y + 84} 150 ${Y + 108} C153 ${Y + 150} 160 ${Y + 190} 158 ${Y + 232} C155 ${Y + 290} 157 ${Y + 342} 164 ${Y + 392} C168 ${Y + 430} 174 ${Y + 455} 176 ${Y + 478} C178 ${Y + 505} 185 ${Y + 526} 192 ${Y + 546}`;
  const a6 = 'M214 240 C190 214 156 178 130 150 C110 120 100 64 62 64';
  const a1 = 'M214 240 V64';
  if (sec) {
    const c = chico || { rumbos: [] };
    return `<svg class="mapa-svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="22 2 336 340" role="img" aria-label="${esc(SECCIONES[sec].nombre)}: ${esc(d.keys.join(', '))}">
    ${(c.vias || []).map((v) => `<path class="via fina" d="${v}"/><path class="via-eje" d="${v}"/>`).join('')}
    ${(c.letras || []).map(([x, y, t]) => `<text class="ramal-txt" x="${x}" y="${y}">${t}</text>`).join('')}
    ${c.rumbos.map(([x, y, t, an]) => `<text class="rumbo" x="${x}" y="${y}" text-anchor="${an}">${t}</text>`).join('')}
    ${c.vuelo ? `<circle class="origen" cx="64" cy="266" r="5"/>${vueloSvg('vuelo-plano', c.vuelo, 1.1)}` : ''}
    ${d.keys.map(nodo).join('')}
  </svg>`;
  }
  return `<svg class="mapa-svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="22 2 336 ${Y + 558}" role="img" aria-label="Madrid y sus alrededores: A-6, A-1, A-2 a Alcalá de Henares, A-5 a Móstoles, A-42 a Fuenlabrada y el corredor de la A-4 de Pinto a Aranjuez">
    <text class="rumbo" x="66" y="19" text-anchor="middle">A CORUÑA ↖</text>
    <text class="rumbo" x="214" y="19" text-anchor="middle">BURGOS ↑</text>
    <path class="ramal" d="M130 150 C104 152 84 166 62 180"/>
    <text class="ramal-txt" x="74" y="152">M-503</text>
    <path class="ramal" d="M170 252 C130 258 96 280 62 300"/>
    <text class="ramal-txt" x="100" y="254">M-513</text>
    <path class="ramal" d="M184 280 C150 304 96 330 62 384"/>
    <text class="ramal-txt" x="104" y="324">A-5</text>
    <path class="ramal" d="M190 284 C160 330 104 370 102 430 C100 450 84 464 62 470 M102 430 C106 480 100 540 62 556"/>
    <text class="ramal-txt" x="100" y="364">A-42</text>
    <path class="ramal" d="M228 284 L238 328"/>
    <path class="ramal" d="M250 205 C275 185 290 165 312 150 C350 160 354 250 320 296"/>
    <text class="ramal-txt" x="248" y="184">A-2</text>
    <path class="via fina" d="${a6}"/><path class="via-eje" d="${a6}"/>
    <path class="via fina" d="${a1}"/><path class="via-eje" d="${a1}"/>
    <path class="via" d="${a4}"/>
    <path class="via-eje" d="${a4}"/>
    <path class="ramal" d="M157 ${Y + 296} C192 ${Y + 298} 222 ${Y + 326} 258 ${Y + 352}"/>
    <g class="escudo"><rect x="122" y="94" width="40" height="22" rx="5"/><text x="142" y="110" text-anchor="middle">A-6</text></g>
    <g class="escudo"><rect x="228" y="132" width="40" height="22" rx="5"/><text x="248" y="148" text-anchor="middle">A-1</text></g>
    <g class="escudo"><rect x="166" y="${Y + 156}" width="40" height="22" rx="5"/><text x="186" y="${Y + 172}" text-anchor="middle">A-4</text></g>
    <text class="ramal-txt" x="212" y="${Y + 306}">M-404</text>
    <text class="rumbo" x="268" y="${Y + 552}" text-anchor="middle">ANDALUCÍA ↓</text>
    ${d.keys.map(nodo).join('')}
  </svg>`;
}

function barra(z) {
  if (z.pct == null) return `<div class="avance sin"><i style="width:0"></i></div><small>${z.webs ? 'sin estudio' : '—'}</small>`;
  return `<div class="avance"><i style="width:${Math.round(z.pct * 100)}%"></i></div><small>${Math.round(z.pct * 100)} %</small>`;
}

let prosConPueblo = false;
function prospectoRow(x, i) {
  const w = x.w;
  const nota = x.nota ? `★ ${esc(String(x.nota).replace('.', ','))}${x.resenas ? ` · ${esc(x.resenas)} reseñas` : ''}` : x.resenas ? `${esc(x.resenas)} reseñas` : '';
  const webTag = x.sinWeb ? (x.seguro === 3 ? '<span class="tag no" title="Comprobado a fondo">Sin web, seguro</span>' : '<span class="tag no">Sin web</span>') : /comprobar/i.test(x.web) ? '<span class="tag duda">Web por comprobar</span>' : x.web ? '<span class="tag si">Tiene web</span>' : '';
  const demo = w
    ? `<button class="btn small" data-act="venta" title="Abrir sus datos de venta">${icon('eye')}Demo · ${esc(ETAPAS[etapaDe(w)].label)}</button>`
    : x.demo
      ? `<span class="tag demo">Demo ${esc(x.demo.toLowerCase())}</span>`
      : x.sinWeb
        ? `<button class="btn small ghost" data-act="pros-copy" data-txt="${esc(x.negocio + (x.pueblo ? ', ' + x.pueblo : ''))}" title="Copiar nombre y pueblo para encargar su web">${icon('copy')}Sin demo</button>`
        : '';
  return `<article class="pros ${w ? 'con-demo' : ''}" ${w ? `data-id="${w.id}"` : ''} style="animation-delay:${Math.min(i, 14) * 30}ms">
    <div class="prob ${x.nivel}" title="Probabilidad de venta"><b>${x.prob == null ? '–' : Math.round(x.prob * 100)}</b><small>%</small></div>
    <div class="pros-main">
      <h3>${esc(x.negocio)}${x.prioridad ? `<span class="pri pri-${esc(x.prioridad.toLowerCase())}">${esc(x.prioridad)}</span>` : ''}</h3>
      <p class="client">${[prosConPueblo || x.pk === 'Otros' ? x.pueblo : '', x.pk === 'Madrid' ? x.distrito || 'Sin distrito' : '', x.sector, x.pk === 'Madrid' ? '' : x.zona, x.direccion].filter(Boolean).map(esc).join(' · ')}${x.zonaCara ? ' <span class="cara" title="Zona cara según el estudio">zona cara</span>' : ''}</p>
      ${x.porque || x.gancho ? `<p class="gancho" ${x.porque && x.gancho ? `title="${esc(x.gancho)}"` : ''}>${esc(x.porque || x.gancho)}</p>` : ''}
    </div>
    <div class="pros-datos">
      ${nota ? `<span>${nota}</span>` : ''}
      ${x.telefono ? `<span>${icon(x.tipoTelefono === 'fijo' ? 'call' : 'wa')}${esc(telBonito(x.telefono))}${x.tipoTelefono === 'fijo' ? ' (fijo)' : ''}</span>` : ''}
      ${x.estado ? `<span class="estado">${esc(x.estado)}</span>` : ''}
    </div>
    <div class="pros-fin">${webTag}${demo}</div>
  </article>`;
}

// Panel de barras por barrio o distrito de un pueblo: negocios sin web y webs hechas.
// zonaDe pasa la zona apuntada a su nombre (en Madrid, al distrito). Con max: los N con más negocios y «y N más».
function zonasPanel(d, pueblo, { zonaDe, sin, max = 0 }) {
  const z = d.st[pueblo];
  if (!z) return '';
  const grupos = new Map();
  const g = (zona) => {
    const name = zonaDe(zona || '');
    const k = normTxt(name) || '~';
    if (!grupos.has(k)) grupos.set(k, { nombre: name || sin, pros: 0, sinWeb: 0, webs: 0, cara: false });
    return grupos.get(k);
  };
  for (const x of z.lista) {
    const b = g(x.zona);
    b.pros++;
    if (x.sinWeb) b.sinWeb++;
    if (x.zonaCara) b.cara = true;
  }
  for (const p of z.websLista) {
    const x = d.matched.get(p.id);
    g(sale(p).zona || (x ? x.zona : '')).webs++;
  }
  let lista = [...grupos.values()].sort((a, b) => b.sinWeb + b.webs - (a.sinWeb + a.webs) || b.pros - a.pros);
  if (!lista.length) return '';
  let resto = 0;
  if (max && lista.length > max) {
    resto = lista.length - max;
    lista = lista.slice(0, max);
  }
  const maxB = Math.max(1, ...lista.map((b) => Math.max(b.sinWeb, b.webs)));
  const html = lista
    .map(
      (b) => `<div class="barrio">
        <span class="b-nombre"><span class="b-txt" title="${esc(b.nombre)}">${esc(b.nombre)}</span>${b.cara ? '<span class="cara" title="Algún negocio de este distrito está en zona cara">€</span>' : ''}</span>
        <span class="b-barra"><i class="b-sin" style="width:${(b.sinWeb / maxB) * 100}%"></i><i class="b-webs" style="width:${(b.webs / maxB) * 100}%"></i></span>
        <span class="b-n">${d.hay ? `${b.sinWeb} sin web · ` : ''}<b>${b.webs}</b> ${b.webs === 1 ? 'hecha' : 'hechas'}</span>
      </div>`
    )
    .join('');
  return `<div class="barrios-lista">${html}</div>${resto ? `<p class="b-resto">y ${resto} más</p>` : ''}<p class="leyenda"><i class="b-sin"></i>negocios sin web<i class="b-webs"></i>webs hechas</p>`;
}

// ---------------------------------------------------------------- el plano en 3D
// Cada sección tiene su plano, centrado en [0, 0]. En Madrid el norte queda a la izquierda: así la A-4 va de lado a lado.
// Cada web hecha es una placa apilada en su pueblo. [x, z]: x hacia el sur, z hacia el oeste (delante).
const SITIO = {
  'Las Rozas': [-5.35, 0.95],
  Majadahonda: [-4.35, 2.45],
  'Pozuelo de Alarcón': [-3.45, 1.0],
  'Boadilla del Monte': [-2.2, 2.55],
  Alcobendas: [-4.75, -0.75],
  Móstoles: [-0.75, 2.1],
  Leganés: [0.55, 2.1],
  Fuenlabrada: [1.85, 2.4],
  Getafe: [-0.8, 0.1],
  'Torrejón de Ardoz': [-1.0, -1.9],
  'Alcalá de Henares': [0.55, -2.0],
  Sevilla: [-2.0, 0.7],
  Málaga: [2.2, -0.4],
  Barcelona: [0, 0.3],
  Bilbao: [0, 0.3],
  'A Coruña': [0, 0.3],
  Caribe: [1.7, 0.3],
  Madrid: [-2.15, -0.1],
  Pinto: [0.5, 0.1],
  Valdemoro: [1.8, 0.35],
  Ciempozuelos: [3.2, -1.1],
  Aranjuez: [4.75, 0.15],
  Otros: [4.6, -1.75],
};
// Letras sobre las carreteras: [texto, x, z, giro, alfa].
const LETRAS_MADRID = [['A-4', 3.3, 0.45, -0.05], ['A-2', 1.75, -2.1, -0.1], ['A-6', -4.4, 0.95, 0.02], ['A-1', -3.55, -0.57, 0.12], ['M-404', 2.47, -0.32, -0.8, 0.4], ['← Norte', -6.3, 0.35, 0, 0.36], ['Andalucía →', 5.75, -0.3, 0, 0.36]];
const LETRAS = {
  Sevilla: [['A-4', -3.4, 0.0, 0.42], ['← Madrid', -5.0, -1.05, 0, 0.42], ['AP-4', 0.35, 1.75, 0.35], ['Cádiz →', 2.5, 2.75, 0, 0.42], ['A-49', -2.75, 1.95, -1.1], ['Huelva', -4.1, 2.75, 0, 0.42], ['A-45', 0.1, 0.0, -0.1], ['A-92', 1.0, -1.3, -0.9], ['Granada', 0.55, -2.1, 0, 0.42], ['A-7', 3.4, 0.45, 0.6], ['Marbella', 3.75, 1.5, 0, 0.42], ['A-7', 3.45, -1.15, -0.55], ['Motril', 5.2, -1.95, 0, 0.42]],
  Barcelona: [['AP-7', -1.9, -0.5, 0.3], ['← Girona', -4.4, -1.0, 0, 0.42], ['AP-7', 2.1, 0.95, 0.25], ['Tarragona →', 4.6, 1.2, 0, 0.42], ['A-2', 1.3, 1.6, 0.8], ['Lleida', 2.75, 2.75, 0, 0.42], ['C-16', -1.9, 1.35, -0.45], ['Manresa', -3.6, 2.5, 0, 0.42]],
  'A Coruña': [['AP-9', -1.9, -0.5, 0.3], ['← Ferrol', -4.4, -1.0, 0, 0.42], ['AP-9', 2.1, 0.6, 0.1], ['Santiago →', 4.6, 0.55, 0, 0.42], ['AG-55', -0.75, 1.75, -1], ['Carballo', -1.75, 3.0, 0, 0.42], ['A-6', 1.55, -0.85, -0.55], ['Lugo', 3.3, -2.0, 0, 0.42]],
  Bilbao: [['BI-631', -1.9, -0.5, 0.3], ['← Bermeo', -4.4, -1.0, 0, 0.42], ['AP-68', 2.1, 0.6, 0.1], ['Vitoria →', 4.55, 0.55, 0, 0.42], ['A-8', -0.75, 1.75, -1], ['Santander', -1.75, 3.0, 0, 0.42], ['AP-8', 1.55, -0.85, -0.55], ['Donostia', 3.3, -2.0, 0, 0.42]],
  Caribe: [['Madrid', -3.3, 1.3, 0, 0.5]],
};
// Las carreteras de las secciones de una sola ciudad: salen de ella hacia fuera.
const VIAS = {
  Sevilla: [[[-2, 0.7], [-3.4, 0.0], [-5.6, -0.7]], [[-2, 0.7], [0.35, 1.75], [2.4, 2.4]], [[-2, 0.7], [-2.75, 1.95], [-3.3, 2.75]], [[-2, 0.7], [0.1, 0.0], [2.2, -0.4]], [[0.1, 0.0], [1.0, -1.3], [1.5, -2.0]], [[2.2, -0.4], [3.4, 0.45], [4.8, 1.25]], [[2.2, -0.4], [3.45, -1.15], [4.6, -1.7]]],
  Barcelona: [[[0, 0.3], [-1.9, -0.5], [-4.4, -1.35]], [[0, 0.3], [2.1, 0.95], [5.0, 1.55]], [[0, 0.3], [1.3, 1.6], [2.2, 2.6]], [[0, 0.3], [-1.9, 1.35], [-3.3, 2.2]]],
  'A Coruña': [[[0, 0.3], [-1.9, -0.5], [-4.4, -1.35]], [[0, 0.3], [2.1, 0.6], [5.2, 0.9]], [[0, 0.3], [-0.75, 1.75], [-1.5, 2.75]], [[0, 0.3], [1.55, -0.85], [3.0, -1.75]]],
  Bilbao: [[[0, 0.3], [-1.9, -0.5], [-4.4, -1.35]], [[0, 0.3], [2.1, 0.6], [5.0, 0.9]], [[0, 0.3], [-0.75, 1.75], [-1.5, 2.75]], [[0, 0.3], [1.55, -0.85], [3.0, -1.75]]],
};
const CAJA = [-7.2, -2.6, 14.4, 7.2]; // x, z, ancho y fondo del plano
let planoHecho = '';
function pintaPlano(ks) {
  const firma = ks.join();
  if (planoHecho === firma) return;
  planoHecho = firma;
  const E = 150; // píxeles por unidad
  const c = document.createElement('canvas');
  c.width = CAJA[2] * E;
  c.height = CAJA[3] * E;
  const g = c.getContext('2d');
  const X = (x) => (x - CAJA[0]) * E;
  const Z = (z) => (z - CAJA[1]) * E;
  g.lineCap = g.lineJoin = 'round';
  // Cada carretera, por sus puntos: curva suave que pasa por ellos.
  const via = (pts, an) => {
    const p = pts.map((q) => (typeof q === 'string' ? SITIO[q] : q)).map(([x, z]) => [X(x), Z(z)]);
    g.beginPath();
    g.moveTo(...p[0]);
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i - 1] || p[i];
      const b = p[i];
      const d = p[i + 1];
      const e = p[i + 2] || d;
      g.bezierCurveTo(b[0] + (d[0] - a[0]) / 6, b[1] + (d[1] - a[1]) / 6, d[0] - (e[0] - b[0]) / 6, d[1] - (e[1] - b[1]) / 6, d[0], d[1]);
    }
    g.lineWidth = an * 3.4;
    g.strokeStyle = 'rgba(255,255,255,.07)';
    g.stroke();
    g.lineWidth = an;
    g.strokeStyle = 'rgba(255,255,255,.42)';
    g.stroke();
  };
  for (const v of VIAS[ks[0]] || []) via(v, 8);
  if (ks.includes('Madrid')) {
  const A4 = ['Madrid', 'Getafe', 'Pinto', 'Valdemoro', [3.1, 0.5], 'Aranjuez', [6.9, 0.5]];
  via(A4, 9);
  via(['Madrid', 'Pozuelo de Alarcón', 'Las Rozas', [-7, 1.5]], 7);
  via(['Madrid', [-3.4, -0.55], 'Alcobendas', [-7, -1.0]], 7);
  via(['Pozuelo de Alarcón', [-3.7, 1.7], 'Majadahonda'], 4);
  via(['Madrid', [-1.6, 1.35], 'Boadilla del Monte'], 4);
  via(['Valdemoro', [2.45, -0.3], 'Ciempozuelos'], 4);
  via(['Móstoles', 'Leganés', 'Fuenlabrada'], 4);
  via(['Madrid', [-1.4, 1.1], 'Móstoles'], 4);
  via(['Madrid', 'Torrejón de Ardoz', 'Alcalá de Henares', [2.3, -2.2]], 7);
  }
  if (ks.includes('Caribe')) {
    g.beginPath();
    g.arc(X(-3.3), Z(0.9), 13, 0, 7);
    g.fillStyle = 'rgba(255,255,255,.55)';
    g.fill();
  }
  // Plazas: un disco limpio donde se apilan las webs.
  for (const k of ks) {
    const [x, z] = SITIO[k];
    const suelto = k === 'Otros' || k === 'Caribe'; // fuera del mapa: sin carretera y a trazos (al Caribe se llega en avión)
    const r = (k === 'Madrid' ? 0.74 : 0.56) * E;
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = '#000';
    g.beginPath();
    g.arc(X(x), Z(z), r, 0, 7);
    g.fill();
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = `rgba(255,255,255,${suelto ? 0.22 : 0.4})`;
    g.lineWidth = 2.5;
    if (suelto) g.setLineDash([9, 9]);
    g.stroke();
    g.setLineDash([]);
  }
  const letra = (t, x, z, giro = 0, alfa = 0.5) => {
    g.save();
    g.translate(X(x), Z(z));
    g.rotate(giro);
    g.font = '600 27px "Mona Sans"';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const w = g.measureText(t).width + 22;
    g.globalCompositeOperation = 'destination-out';
    g.fillRect(-w / 2, -20, w, 40);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = `rgba(255,255,255,${alfa})`;
    g.fillText(t, 0, 1);
    g.restore();
  };
  for (const [t, x, z, giro = 0, alfa = 0.5] of ks.includes('Madrid') ? LETRAS_MADRID : LETRAS[ks[0]] || []) letra(t, x, z, giro, alfa);
  Escena.plano(c, CAJA);
}
// El vuelo Madrid–Caribe: un arco por encima del plano.
const MADRID_LEJOS = [-3.3, 0.9];
const VUELO = Array.from({ length: 25 }, (_, i) => {
  const t = i / 24;
  const [a, b] = [MADRID_LEJOS, SITIO.Caribe];
  return [a[0] + (b[0] - a[0]) * t, 4 * 0.9 * t * (1 - t), a[1] + (b[1] - a[1]) * t];
});
const zonaMapa = (w, h) => ({ x: w * 0.02, y: h * 0.1, w: w * 0.96, h: h * 0.56 });
const zonaPueblo = (w, h) => ({ x: w * 0.5, y: h * 0.05, w: w * 0.48, h: h * 0.5 });
function escenaZonas(d, foco) {
  const el = $('#z-rot');
  const sec = seccionVista();
  const ks = d.keys;
  const pueblos = ks.map((k) => ({ nombre: k, x: SITIO[k][0], z: SITIO[k][1], ids: d.st[k].websLista.filter((p) => p.mini).map((p) => p.id) }));
  const [x, z] = foco ? SITIO[foco] : [0, 0];
  const n = foco ? d.st[foco].webs : 0;
  const alto = foco ? Math.max(1.5, n * 0.0235 + 1) : 0;
  const cam = foco ? { fx: x, fz: z, an: 3.2, al: alto, yaw: 0.34, pit: 0.36, apagar: foco, zona: zonaPueblo } : sec ? { fx: 0, fz: 0.5, an: 9.4, al: 3.9, yaw: 0.06, pit: 0.6, apagar: null, zona: zonaMapa } : { fx: -0.1, fz: 0.4, an: 12.4, al: 4.6, yaw: 0.06, pit: 0.6, apagar: null, zona: zonaMapa };
  const op = { pueblos, ...cam, entra: quieto.matches ? 0 : ui.zEntra || 0 };
  ui.zEntra = 0;
  const sig = JSON.stringify([foco, sec, pueblos.map((p) => p.ids.length), S.v]);
  if (Escena.cual === 'mapa' && ui.zSig === sig) return;
  ui.zSig = sig;
  pintaPlano(ks);
  Escena.vista('mapa', op);
  if (!el) return;
  const vuela = !foco && ks.includes('Caribe');
  trozo(
    el,
    (vuela ? `<svg class="vuelo-aire" xmlns:xlink="http://www.w3.org/1999/xlink">${vueloSvg('vuelo-aire', 'M0 0', 1.15)}</svg>` : '') +
    ks
      .map((k) => {
        const s = d.st[k];
        return `<button class="rotulo pueblo ${foco && foco !== k ? 'lejos' : ''} ${s.webs ? '' : 'vacio'}" data-act="zona-open" data-pueblo="${esc(k)}"><span><b>${esc(MAPA_CORTO[k] || k)}</b><small>${s.webs}<span class="largo"> ${s.webs === 1 ? 'web' : 'webs'}${s.pct == null ? '' : ` · ${Math.round(s.pct * 100)} %`}</span></small></span></button>`;
      })
      .join('')
  );
  const els = $$('.rotulo', el);
  const anclas = ks.map((k, i) => ({ el: els[i], p: [SITIO[k][0], 0, SITIO[k][1] + (k === 'Madrid' ? 0.86 : 0.68)], dy: 4 }));
  if (vuela) {
    const aire = $('.vuelo-aire', el);
    const ruta = $('.vuelo-via', aire);
    anclas.push({
      puntos: VUELO,
      linea: (p) => {
        aire.style.visibility = p ? '' : 'hidden';
        if (p) ruta.setAttribute('d', 'M' + p.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(' L'));
      },
    });
  }
  Escena.rotulos(anclas);
  const mira = $('#z-mira');
  if (!mira._oye) {
    mira._oye = true;
    if (!foco) deslizaSecciones(mira);
    const pueblo = (id) => ui.zPueblo.get(id);
    Escena.escuchar(mira, {
      vale: (id) => !!id,
      encima: (id, e) => {
        const k = id && pueblo(id);
        const s = k && zonasMemo().st[k];
        ponGlobo(s ? `<b>${esc(k)}</b><span>${plural(s.webs, 'web hecha', 'webs hechas')}${d.hay ? ` · ${s.sinWeb} negocios sin web` : ''}</span>` : '', e && e.clientX, e && e.clientY);
      },
      clic: (id) => {
        if (!id) return;
        if (ui.zona) return ACTIONS.preview(id);
        ZONAS_ACTIONS['zona-open'](null, { dataset: { pueblo: pueblo(id) } });
      },
    });
  }
  ui.zPueblo = new Map(pueblos.flatMap((p) => p.ids.map((id) => [id, p.nombre])));
}
// El cruce del estudio con las webs es pesado: se hace una vez por cada cambio en los datos.
let zMemo = null;
function zonasMemo() {
  if (!zMemo || zMemo.v !== S.v) zMemo = { v: S.v, d: zonasData() };
  return zMemo.d;
}

const ZONAS_ACTIONS = {
  'zona-sec': (_id, b) => pasaSeccion(+b.dataset.sec),
  'zona-open': (_id, b) => {
    const k = b.dataset.pueblo;
    if (ui.zona === k) return;
    ui.zona = k;
    ui.zSec = seccionDe(k);
    ponGlobo('');
    ui.animate = true;
    main.scrollTop = 0;
    render();
  },
  'zona-back': () => {
    ui.zona = null;
    ui.animate = true;
    main.scrollTop = 0;
    render();
  },
  'pros-copy': (_id, b) => copy(b.dataset.txt, 'Nombre copiado.'),
  'buzon-open': () => run(() => V.call('buzon:open')),
};

const fechaEstudio = (t) => {
  const ms = Date.parse(/^\d{4}-\d\d-\d\d$/.test(t) ? `${t}T12:00` : t);
  return Number.isFinite(ms) ? `del ${fmtDia(ms)}` : t;
};
const botonProspectos = () => `<button class="btn small" data-act="buzon-open">${icon(V.movil ? 'download' : 'folder')}${V.movil ? 'Traer prospectos' : 'Abrir buzón'}</button>`;
function renderZonas() {
  const todo = zonasMemo();
  if (ui.zona && !todo.st[ui.zona]) ui.zona = null;
  if (ui.zona) {
    ui.zSec = seccionDe(ui.zona);
    return renderZonaDetalle(todo, todo.st[ui.zona]);
  }
  const sec = seccionVista();
  const d = soloSeccion(todo, sec);
  const entra = ui.zEntra || 0;
  const tot = d.keys.reduce((a, k) => ({ pros: a.pros + d.st[k].pros, sinWeb: a.sinWeb + d.st[k].sinWeb, webs: a.webs + d.st[k].webs }), { pros: 0, sinWeb: 0, webs: 0 });
  const sub = d.hay
    ? `${SECCIONES[sec].nombre}\u00a0· ${plural(tot.pros, 'prospecto', 'prospectos')} en el estudio${S.prospectos.actualizado ? ` (${fechaEstudio(S.prospectos.actualizado)})` : ''}\u00a0· ${tot.sinWeb} sin web propia\u00a0· ${plural(tot.webs, 'web hecha', 'webs hechas')}`
    : `${SECCIONES[sec].nombre}\u00a0· ${plural(tot.webs, 'web hecha', 'webs hechas')}\u00a0· aún no ha llegado el estudio de prospectos, así que solo se cuentan tus webs`;

  const filas = d.keys
    .map((k) => {
      const z = d.st[k];
      return `<button class="pueblo-fila" data-act="zona-open" data-pueblo="${k}">
        <span class="pf-nombre ${(MAPA_CORTO[k] || k).length > 12 ? 'largo' : ''}" title="${esc(k)}">${esc(MAPA_CORTO[k] || k)}${icon('chev')}</span>
        <span class="pf-n"><b>${d.hay ? z.pros : '—'}</b></span>
        <span class="pf-n"><b>${d.hay ? z.sinWeb : '—'}</b></span>
        <span class="pf-n hechas"><b>${z.webs}</b></span>
        <span class="pf-n"><b>${z.enviadas}</b></span>
        <span class="pf-n"><b>${z.respuestas}</b></span>
        <span class="pf-n vend"><b>${z.vendidas}</b></span>
        <span class="pf-barra">${barra(z)}</span>
      </button>`;
    })
    .join('');

  // Madrid por distritos
  const madrid = zonasPanel(d, 'Madrid', { zonaDe: distritoDe, sin: 'Sin distrito apuntado', max: 12 });

  // rejilla sector × pueblo. Madrid y sus municipios por un lado y la A-4 (con Otros) por otro: cada zona
  // pone sus 14 sectores con más negocios y su propia escala de color (si no, los 77 de Madrid taparían el corredor).
  const grupo = (k) => (ZONA_MADRID.has(k) ? 'madrid' : 'a4');
  const sect = new Map();
  const sz = (name) => {
    const k = normTxt(name) || '~';
    if (!sect.has(k)) sect.set(k, { nombre: name ? name.charAt(0).toUpperCase() + name.slice(1) : 'Sin sector', c: Object.fromEntries(d.keys.map((x) => [x, { p: 0, w: 0 }])), total: 0, g: { madrid: 0, a4: 0 } });
    return sect.get(k);
  };
  for (const x of d.pros) {
    const s = sz(x.sector);
    s.c[x.pk].p++;
    s.total++;
    s.g[grupo(x.pk)]++;
  }
  for (const k of d.keys)
    for (const p of d.st[k].websLista) {
      const x = d.matched.get(p.id);
      const s = sz(x ? x.sector : sale(p).sector);
      s.c[k].w++;
      if (!x) {
        s.total++;
        s.g[grupo(k)]++;
      }
    }
  const elegidos = new Set();
  for (const g of ['a4', 'madrid'])
    [...sect.values()]
      .filter((s) => s.g[g])
      .sort((a, b) => b.g[g] - a.g[g])
      .slice(0, 14)
      .forEach((s) => elegidos.add(s));
  const sectores = [...sect.values()].filter((s) => elegidos.has(s)).sort((a, b) => b.total - a.total);
  // Columnas: solo los pueblos con algún prospecto o web (con Madrid y sus municipios serían demasiadas).
  const cols = d.keys.filter((k) => d.st[k].pros || d.st[k].webs);
  const maxP = {};
  for (const s of sectores) for (const k of cols) maxP[grupo(k)] = Math.max(maxP[grupo(k)] || 1, s.c[k].p);
  const rejilla = sectores.length
    ? `<div class="rejilla-caja"><table class="rejilla">
        <thead><tr><th></th>${cols.map((k) => `<th title="${esc(k)}">${esc(REJILLA_CAB[k] || MAPA_CORTO[k] || k)}</th>`).join('')}</tr></thead>
        <tbody>${sectores
          .map(
            (s) => `<tr><th>${esc(s.nombre)}</th>${cols
              .map((k) => {
                const c = s.c[k];
                if (!c.p && !c.w) return '<td class="cero">·</td>';
                return `<td style="--m:${Math.round(6 + (c.p / maxP[grupo(k)]) * 34)}%" title="${esc(`${s.nombre} en ${k}: ${c.p} prospectos, ${c.w} webs hechas`)}"><span class="rp">${d.hay ? c.p : ''}</span>${c.w ? `<span class="rw">${c.w}</span>` : ''}</td>`;
              })
              .join('')}</tr>`
          )
          .join('')}</tbody>
      </table></div>`
    : '<p class="bloque-vacio">Todavía no hay sectores que mostrar.</p>';

  const barrios = d.keys
    .filter((k) => sec && k !== 'Caribe')
    .map((k) => [k, zonasPanel(d, k, { zonaDe: (z) => z, sin: 'Sin barrio apuntado', max: 12 })])
    .filter((x) => x[1])
    .map(([k, html]) => `<div class="panel barrios"><div class="panel-cab"><h2>${esc(k)} por barrios</h2><p>Sale de la zona apuntada en el estudio o en la ficha.</p></div>${html}</div>`)
    .join('');
  const top = d.mejores(d.pros);
  prosConPueblo = true;
  const tresD = Escena.hay3d;
  pon(
    `<section class="zonas ${tresD ? '' : 'plana'}">
    ${
      tresD
        ? `<div class="escenario"><div class="mira" id="z-mira"></div><div class="rotulos" id="z-rot"></div>
      <header class="z-cab"><div><h1>Zonas</h1><p class="sub">${esc(sub)}</p></div>${botonProspectos()}</header>${seccionNav(sec)}</div>`
        : `<header class="z-cab"><div><h1>Zonas</h1><p class="sub">${esc(sub)}</p></div>${botonProspectos()}</header>`
    }
    <div class="z-bajo">
      <div class="z-dos">
        ${tresD ? '' : `<div class="mapa">${seccionNav(sec)}<div class="mapa-hoja ${entra ? (entra > 0 ? 'de-der' : 'de-izq') : ''}" id="z-hoja" data-sigue="1">${mapaSvg(d, sec)}</div></div>`}
        <div class="z-col">
        <div class="panel pueblos">
          <div class="panel-cab"><h2>Pueblo a pueblo</h2><p>${d.hay ? 'El avance son las webs hechas sobre los negocios sin web propia.' : 'Sin estudio todavía: solo se cuentan tus webs.'} Pulsa un pueblo para ver sus negocios.</p></div>
          <div class="pueblo-cab"><span>Pueblo</span><span>Prospectos</span><span>Sin web</span><span>Hechas</span><span>Enviadas</span><span>Respuestas</span><span>Vendidas</span><span>Avance</span></div>
          ${filas}
        </div>
        ${sec ? '' : `<div class="panel barrios distritos">
          <div class="panel-cab"><h2>Madrid por distritos</h2><p>El distrito sale de la zona apuntada en el estudio o en la ficha. <span class="cara">€</span> distrito con negocios en zona cara.</p></div>
          ${madrid || '<p class="bloque-vacio">Aún no hay negocios ni webs de Madrid.</p>'}
        </div>`}
        </div>
        <div class="z-col">
        ${
          d.hay
            ? `<div class="panel mejores"><div class="panel-cab"><h2>Siguientes mejores</h2><p>Los 10 negocios sin web propia y sin demo con más probabilidad: qué web hacer mañana.</p></div>
            ${top.length ? `<div class="pros-lista">${top.map(prospectoRow).join('')}</div>` : '<p class="bloque-vacio">No queda ningún negocio sin web y sin demo en el estudio.</p>'}</div>`
            : ''
        }
        ${sec ? barrios : ''}
        </div>
      </div>
      <div class="panel"><div class="panel-cab"><h2>Sector por pueblo</h2><p>${d.hay ? 'En cada casilla: prospectos del estudio y, en negrita, webs hechas. ' + (sec ? 'Más tono, más negocios.' : 'El tono compara Madrid con Madrid y la A-4 con la A-4.') : 'Webs hechas por sector y pueblo.'}</p></div>${rejilla}</div>
    </div>
  </section>`,
    { con3d: tresD }
  );
  if (tresD) escenaZonas(d, null);
  else {
    ui.zEntra = 0;
    const hoja = $('#z-hoja');
    if (hoja && !hoja._oye) {
      hoja._oye = true;
      deslizaSecciones(hoja);
    }
  }
}

function renderZonaDetalle(d, z) {
  const tile = (v, label, cls = '') => `<div class="tile ${cls}"><b>${esc(v)}</b><span>${esc(label)}</span></div>`;
  const top = d.mejores(z.lista);
  const sueltas = z.websLista.filter((p) => !d.matched.has(p.id));
  prosConPueblo = false;
  const tresD = Escena.hay3d;
  pon(
    `<section class="zonas detalle ${tresD ? '' : 'plana'}">
    <div class="escenario ${tresD ? '' : 'sin3d'}">
      ${tresD ? '<div class="mira" id="z-mira"></div><div class="rotulos" id="z-rot"></div>' : ''}
      <header class="z-cab">
        <div>
          <button class="btn small volver" data-act="zona-back" title="Volver (Esc)">${icon('back')}Todas las zonas</button>
          <h1>${esc(z.key)}</h1>
          <p class="sub">${d.hay ? `${plural(z.pros, 'prospecto', 'prospectos')} en el estudio\u00a0· ${z.sinWeb} sin web propia${z.comprobar ? `\u00a0· ${z.comprobar} por comprobar` : ''}\u00a0· ` : ''}${plural(z.webs, 'web hecha', 'webs hechas')}</p>
        </div>
      </header>
      <div class="marcador siete">
        ${tile(d.hay ? z.pros : '—', 'Prospectos')}
        ${tile(d.hay ? z.sinWeb : '—', 'Sin web propia')}
        ${tile(z.webs, 'Webs hechas', z.webs ? 'viva' : '')}
        ${tile(z.enviadas, 'Enviadas')}
        ${tile(z.respuestas, 'Respuestas')}
        ${tile(z.vendidas, 'Vendidas', z.vendidas ? 'venta' : '')}
        ${tile(z.pct == null ? '—' : Math.round(z.pct * 100) + ' %', 'Avance')}
      </div>
      <div class="chips pueblos-seg">${d.keys.filter((k) => k === z.key || d.st[k].pros || d.st[k].webs).map((k) => `<button data-act="zona-open" data-pueblo="${k}" class="chip ${k === z.key ? 'on' : ''}">${esc(MAPA_CORTO[k] || k)}<em>${d.st[k].webs}</em></button>`).join('')}</div>
    </div>
    <div class="z-bajo">
    ${
      d.hay
        ? `<div class="panel mejores"><div class="panel-cab"><h2>Siguientes mejores</h2><p>Sin web propia, sin demo y con más probabilidad: qué web hacer mañana en ${esc(z.key)}.</p></div>
          ${top.length ? `<div class="pros-lista">${top.map(prospectoRow).join('')}</div>` : '<p class="bloque-vacio">No queda ningún negocio sin web y sin demo aquí.</p>'}</div>
        <div class="panel"><div class="panel-cab"><h2>Todos los prospectos</h2><p>Ordenados por probabilidad de venta.</p></div>
          ${z.lista.length ? `<div class="pros-lista">${z.lista.map(prospectoRow).join('')}</div>` : '<p class="bloque-vacio">El estudio no tiene negocios de este pueblo.</p>'}</div>`
        : ''
    }
    ${
      sueltas.length || !d.hay
        ? `<div class="panel"><div class="panel-cab"><h2>${d.hay ? 'Webs hechas que no están en el estudio' : 'Webs hechas'}</h2><p>${d.hay ? 'Tienen tarjeta en VITRINA pero su negocio no aparece en la lista de prospectos.' : 'Cuando llegue el estudio de prospectos se cruzarán por nombre.'}</p></div>
          ${sueltas.length ? `<div class="filas">${sueltas.map((p) => `<article class="fila marcha" data-id="${p.id}">${miniCover(p)}<div class="quien"><h3><button class="nombre" data-act="venta">${esc(p.name)}</button></h3><p class="client">${esc(clienteDe(p))}</p></div>${etapaChip(p)}<div class="datos">${contactoHtml(p)}</div></article>`).join('')}</div>` : '<p class="bloque-vacio">Todavía no hay webs de este pueblo.</p>'}</div>`
        : ''
    }
    </div>
  </section>`,
    { con3d: tresD }
  );
  if (tresD) escenaZonas(soloSeccion(d, seccionDe(z.key)), z.key);
}
