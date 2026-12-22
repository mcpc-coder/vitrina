'use strict';
// Estadísticas en pantalla: las pilas en 3D (una placa, una web) y las gráficas.
// Las cuentas están en estadisticas.js. Solo define funciones y tablas; usa las utilidades de app.js y ventas.js.

const TRAMOS = { dias14: '14 días', dias30: '30 días', semanas: 'Por semanas' };
const fd = { zona: '', sector: '', canal: '' }; // filtros: afectan a todo lo que se ve
const DIAS_C = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

const filaDatos = (p) => {
  const s = sale(p);
  return {
    id: p.id,
    etapa: etapaDe(p),
    descarte: descarteDe(p),
    sector: sectorDe(p),
    zona: puebloDeWeb(p),
    canal: canalDe(p),
    importe: typeof s.importe === 'number' ? s.importe : null,
    creada: p.createdAt || null,
    aprobada: s.aprobada && !s.aprobada.previa ? s.aprobada.at : null,
    fechas: fechasDe(p),
  };
};
function datosData() {
  const E = Estadisticas;
  const ahora = Date.now();
  const filas = S.projects.map(filaDatos).filter((f) => (!fd.zona || (f.zona || 'Sin zona') === fd.zona) && (!fd.sector || normTxt(f.sector) === normTxt(fd.sector)) && (!fd.canal || f.canal === fd.canal));
  const dias = (S.settings && S.settings.diasSeguimiento) || 3;
  return {
    ahora,
    dias,
    filas,
    r: E.resumen(filas),
    embudo: E.embudo(filas),
    ritmo: E.ritmo(filas, ui.dTramo || (ui.dTramo = store.get('datosTramo', 'dias14')), ahora),
    sector: E.por(filas, 'sector'),
    zona: E.por(filas, 'zona'),
    canal: E.por(filas, 'canal'),
    tiempos: E.tiempos(filas),
    espera: E.espera(filas, ahora, dias),
    ingresos: E.ingresos(filas, ahora),
    racha: E.racha(filas, ahora),
  };
}

const pc = (v) => (v == null ? '—' : v > 0 && v < 0.01 ? '<1 %' : Math.round(v * 100) + ' %');
const fmtDias = (d) => (d == null ? '—' : d < 1 / 24 ? 'minutos' : d < 1 ? `${Math.round(d * 24)} h` : d < 10 ? `${d.toFixed(1).replace('.', ',').replace(',0', '')} ${d >= 1 && d < 1.05 ? 'día' : 'días'}` : `${Math.round(d)} días`);
const tabla = (cab, filas) => `<table class="g-tabla"><thead><tr>${cab.map((c, i) => `<th class="${i ? 'num' : ''}">${esc(c)}</th>`).join('')}</tr></thead><tbody>${filas.map((f) => `<tr>${f.map((c, i) => (i ? `<td class="num">${esc(c)}</td>` : `<th>${esc(c)}</th>`)).join('')}</tr>`).join('')}</tbody></table>`;
// Cada panel sabe pintarse como gráfica y como tabla.
function panelG({ id, titulo, sub, graf, tab, extra = '', cls = '' }) {
  return `<section class="panel g-panel ${cls}" data-g="${id}"><header class="panel-cab"><div><h2>${esc(titulo)}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${extra}</header>${ui.dTabla && tab ? tab : graf}</section>`;
}
const vacioG = (t, b = '') => `<div class="g-vacio"><p>${t}</p>${b}</div>`;

// ---------------------------------------------------------------- las gráficas
function gEmbudo(d) {
  const max = Math.max(1, d.embudo[0].n);
  const graf = `<ol class="g-embudo">${d.embudo
    .map((e, i) => `<li data-tt="${esc(`<b>${e.nombre}: ${e.n}</b><span>${i ? `${pc(e.deAntes)} de las ${d.embudo[i - 1].nombre.toLowerCase()} (${d.embudo[i - 1].n})` : 'todas las webs de VITRINA'}</span>`)}" style="--i:${i}"><span class="ge-n">${esc(e.nombre)}</span><span class="ge-b">${e.n ? `<i class="${e.id === 'ventas' ? 'acento' : ''}" style="width:${((e.n / max) * 100).toFixed(2)}%"></i>` : ''}<b>${e.n}</b></span><span class="ge-p">${i ? pc(e.deAntes) : ''}</span></li>`)
    .join('')}</ol>`;
  return panelG({
    id: 'embudo',
    titulo: 'Hasta dónde han llegado',
    sub: 'De cada paso, cuántas pasan al siguiente.',
    graf,
    tab: tabla(['Paso', 'Webs', 'Del paso anterior'], d.embudo.map((e, i) => [e.nombre, e.n, i ? pc(e.deAntes) : '—'])),
  });
}

function techo(n) {
  if (n <= 4) return 4;
  const p = Math.pow(10, Math.floor(Math.log10(n)));
  for (const k of [1, 2, 2.5, 4, 5, 8, 10]) if (k * p >= n && Number.isInteger(k * p)) return k * p;
  return 10 * p;
}
const nomCubo = (c, sem) => {
  const a = new Date(c.ini);
  return sem ? `Semana del ${fmtDia(c.ini)}` : `${DIAS[a.getDay()]} ${a.getDate()} ${MESES[a.getMonth()]}`;
};
function gRitmo(d) {
  const sem = ui.dTramo === 'semanas';
  const R = d.ritmo;
  const n = R.length;
  // Un punto del dibujo es un punto de la pantalla: así la letra y las barras miden siempre lo mismo.
  const W = Math.max(V.movil ? 280 : 520, Math.round(main.clientWidth - 2 * Math.max(22, Math.min(44, innerWidth * 0.026)) - 50));
  const izq = 30;
  const filas = [
    ['enviadas', 'Enviadas', 170, ''],
    ['respuestas', 'Respuestas', 76, ''],
    ['ventas', 'Ventas', 76, 'acento'],
  ];
  const paso = (W - izq) / n;
  const an = Math.min(24, Math.max(4, paso - 6));
  let y = 0;
  let svg = '';
  for (const [k, nombre, alto, cls] of filas) {
    const tope = techo(Math.max(0, ...R.map((c) => c[k])));
    const top = y + 26;
    const base = top + alto;
    const total = R.reduce((a, c) => a + c[k], 0);
    if (!total) {
      // Sin nada que enseñar, una línea: no un eje vacío.
      svg += `<text class="gr-t" x="${izq}" y="${y + 13}">${nombre}<tspan class="gr-tot" dx="7">${k === 'ventas' ? 'ninguna todavía en este tramo' : 'ninguna en este tramo'}</tspan></text><line class="eje" x1="${izq}" x2="${W}" y1="${y + 30}" y2="${y + 30}"/>`;
      y += 48;
      continue;
    }
    svg += `<text class="gr-t" x="${izq}" y="${y + 13}">${nombre}<tspan class="gr-tot" dx="7">${total}</tspan></text>`;
    svg += `<line class="rej" x1="${izq}" x2="${W}" y1="${top}" y2="${top}"/><line class="rej" x1="${izq}" x2="${W}" y1="${top + alto / 2}" y2="${top + alto / 2}"/><line class="eje" x1="${izq}" x2="${W}" y1="${base}" y2="${base}"/>`;
    svg += `<text class="tic" x="${izq - 8}" y="${top + 4}" text-anchor="end">${tope}</text><text class="tic" x="${izq - 8}" y="${base + 4}" text-anchor="end">0</text>`;
    R.forEach((c, i) => {
      const v = c[k];
      if (!v) return;
      const h = Math.max(3, (v / tope) * alto);
      const x = izq + i * paso + (paso - an) / 2;
      const r = Math.min(4, h, an / 2);
      svg += `<path class="barra ${cls}" style="--i:${i}" d="M${x.toFixed(1)} ${base}V${(base - h + r).toFixed(1)}q0 ${-r} ${r} ${-r}h${(an - 2 * r).toFixed(1)}q${r} 0 ${r} ${r}V${base}z"/>`;
    });
    y = base + 14;
  }
  const alto = y + 22;
  const cada = sem ? Math.ceil(n / 8) : n > 14 ? 5 : 2;
  R.forEach((c, i) => {
    const a = new Date(c.ini);
    const ult = i === n - 1;
    if (!ult && ((n - 1 - i) % cada || i === 0)) return;
    svg += `<text class="tic" x="${(izq + i * paso + paso / 2).toFixed(1)}" y="${alto - 8}" text-anchor="middle">${ult ? (sem ? 'esta' : 'hoy') : `${a.getDate()} ${MESES[a.getMonth()]}`}</text>`;
  });
  svg += R.map(
    (c, i) =>
      `<rect class="toca" x="${(izq + i * paso).toFixed(1)}" y="0" width="${paso.toFixed(1)}" height="${y - 12}" data-tt="${esc(`<b>${nomCubo(c, sem)}</b><span>${plural(c.enviadas, 'enviada', 'enviadas')} · ${plural(c.respuestas, 'respuesta', 'respuestas')} · ${plural(c.ventas, 'venta', 'ventas')}</span>`)}"/>`
  ).join('');
  return panelG({
    id: 'ritmo',
    cls: 'ancho',
    titulo: 'El ritmo',
    sub: 'Cada fila lleva su propia escala.',
    extra: `<div class="seg">${Object.entries(TRAMOS).map(([k, l]) => `<button data-act="d-tramo" data-t="${k}" class="${ui.dTramo === k ? 'on' : ''}">${l}</button>`).join('')}</div>`,
    graf: `<svg class="g-ritmo" viewBox="0 0 ${W} ${alto}" role="img" aria-label="Webs enviadas, respuestas y ventas en el tiempo">${svg}</svg>`,
    tab: tabla([sem ? 'Semana' : 'Día', 'Enviadas', 'Respuestas', 'Ventas'], [...R].reverse().map((c) => [nomCubo(c, sem), c.enviadas, c.respuestas, c.ventas])),
  });
}

// Respuesta por sector, zona o canal: la barra clara son los envíos; la de color, los que contestaron.
function gPor(d) {
  const que = ui.dPor || (ui.dPor = 'sector');
  const L = d[que];
  const nom = (g) => (que === 'canal' ? CANALES[g.nombre] || 'Sin canal' : que === 'zona' ? MAPA_CORTO[g.nombre] || g.nombre || 'Sin zona' : g.nombre || 'Sin sector');
  const ver = ui.dPorTodo ? L : L.slice(0, 8);
  const max = Math.max(1, ...L.map((g) => g.enviadas));
  const filas = ver
    .map(
      (g, i) => `<li style="--i:${i}" data-tt="${esc(`<b>${esc(nom(g))}</b><span>${g.respuestas} de ${plural(g.enviadas, 'enviada', 'enviadas')}${g.enviadas < 10 ? ' · muy pocas para sacar conclusiones' : ''}</span>`)}">
      <span class="gp-n">${esc(nom(g))}</span>
      <span class="gp-b"><i style="width:${((g.enviadas / max) * 100).toFixed(2)}%"><em style="width:${(g.tasa * 100).toFixed(2)}%"></em></i></span>
      <span class="gp-v"><b>${pc(g.tasa)}</b>${g.respuestas} de ${g.enviadas}</span>
    </li>`
    )
    .join('');
  return panelG({
    id: 'por',
    titulo: 'Quién contesta',
    sub: '<span class="ley"><i></i>enviadas</span><span class="ley acento"><i></i>han contestado</span>',
    extra: `<div class="seg">${[['sector', 'Sector'], ['zona', 'Zona'], ['canal', 'Canal']].map(([k, l]) => `<button data-act="d-por" data-t="${k}" class="${que === k ? 'on' : ''}">${l}</button>`).join('')}</div>`,
    graf: L.length ? `<ul class="g-por">${filas}</ul>${L.length > 8 ? `<button class="ver-mas ${ui.dPorTodo ? 'abierto' : ''}" data-act="d-por-todo">${icon('chev')}${ui.dPorTodo ? 'Ver menos' : `Ver los ${L.length - 8} que faltan`}</button>` : ''}` : vacioG('Cuando envíes webs, aquí verás qué sectores, zonas y canales contestan más.'),
    tab: tabla([{ sector: 'Sector', zona: 'Zona', canal: 'Canal' }[que], 'Enviadas', 'Contestan', 'Tasa', 'Ventas'], L.map((g) => [nom(g), g.enviadas, g.respuestas, pc(g.tasa), g.ventas])),
  });
}

// Lo que dicen los envíos, en frases, siempre con los casos que hay detrás. Lo que sale de muy pocos va aparte y sin asegurarlo.
const hayHallazgos = () => !fd.zona && !fd.sector && !fd.canal && (S.hallazgos || []).length > 0;
function gHallazgos() {
  if (!hayHallazgos()) return '';
  const L = S.hallazgos;
  const si = L.filter((h) => h.fiable);
  const no = L.filter((h) => !h.fiable).slice(0, 4);
  const li = (h, i) => `<li style="--i:${i}"><p>${esc(h.texto)}</p><b>${esc(h.base)}</b></li>`;
  return panelG({
    id: 'hallazgos',
    cls: 'ancho',
    titulo: 'Lo que dicen tus envíos',
    sub: si.length ? 'Al lado, los casos que hay detrás de cada frase.' : 'Aún hay pocos envíos para asegurar nada. Esto es lo que asoma.',
    graf: `${si.length ? `<ul class="g-dice">${si.map(li).join('')}</ul>` : ''}${no.length ? `${si.length ? '<p class="g-dice-t">Todavía con pocos datos</p>' : ''}<ul class="g-dice pocos">${no.map(li).join('')}</ul>` : ''}`,
    tab: tabla(['Qué', 'Casos', '¿Se puede asegurar?'], [...si, ...no].map((h) => [h.texto, h.base, h.fiable ? 'sí' : 'aún no'])),
  });
}

function gIngresos(d) {
  const M = d.ingresos;
  const r = d.r;
  const max = Math.max(1, ...M.map((m) => m.euros));
  const falta = r.sinImporte ? `<button class="aviso-g" data-act="d-sin-importe">${icon('euro')}${plural(r.sinImporte, 'venta sin importe', 'ventas sin importe')}: apúntalo</button>` : '';
  const mes = (m) => MESES[new Date(m.ini).getMonth()];
  return panelG({
    id: 'ingresos',
    titulo: 'Ingresos',
    sub: r.ventas ? `${plural(r.ventas, 'venta', 'ventas')}${r.media != null ? ` · ${esc(fmtEuros(r.media))} de media` : ''}` : 'Solo lo que apuntes tú en cada venta.',
    graf: r.ingresos
      ? `<p class="g-cifra">${esc(fmtEuros(r.ingresos))}</p><div class="g-meses">${M.map((m, i) => `<div style="--i:${i}" data-tt="${esc(`<b>${esc(fmtEuros(m.euros))}</b><span>${plural(m.ventas, 'venta', 'ventas')} en ${mes(m)}${m.sinImporte ? ` · ${m.sinImporte} sin importe` : ''}</span>`)}"><span>${m.euros ? esc(fmtEuros(m.euros)) : ''}</span><i class="acento" style="height:${((m.euros / max) * 100).toFixed(1)}%"></i><em>${mes(m)}</em></div>`).join('')}</div>${falta}`
      : falta
        ? vacioG('Hay ventas, pero ninguna con su importe.', falta)
        : vacioG('Todavía no hay ninguna venta apuntada. Cuando marques una web como «Vendida» te preguntaré cuánto ha pagado, y saldrá aquí mes a mes.'),
    tab: tabla(['Mes', 'Ventas', 'Ingresos', 'Sin importe'], [...M].reverse().map((m) => [`${mes(m)} ${new Date(m.ini).getFullYear()}`, m.ventas, fmtEuros(m.euros), m.sinImporte])),
  });
}

function gTiempos(d) {
  const T = d.tiempos;
  const max = Math.max(0.5, ...T.map((t) => t.mediana || 0));
  return panelG({
    id: 'tiempos',
    titulo: 'Cuánto tarda cada paso',
    sub: 'Lo normal (la mediana): la mitad tarda menos y la mitad más.',
    graf: `<ul class="g-tiempos">${T.map((t, i) => `<li class="${t.n ? '' : 'nada'}" style="--i:${i}" data-tt="${esc(t.n ? `<b>${esc(fmtDias(t.mediana))}</b><span>con ${plural(t.n, 'web', 'webs')} · la que más, ${esc(fmtDias(t.max))}</span>` : '<b>Sin datos todavía</b><span>Hace falta al menos una web con las dos fechas</span>')}"><span>${esc(t.nombre)}</span><b>${t.n ? esc(fmtDias(t.mediana)) : '—'}</b><i><em style="width:${(((t.mediana || 0) / max) * 100).toFixed(1)}%"></em></i></li>`).join('')}</ul>`,
    tab: tabla(['Paso', 'Mediana', 'La que más', 'Webs'], T.map((t) => [t.nombre, fmtDias(t.mediana), fmtDias(t.max), t.n])),
  });
}

function gRacha(d) {
  const r = d.racha;
  const tope = Math.max(1, ...r.cuadros.map((c) => c.n));
  const nivel = (n) => (n ? Math.min(4, Math.ceil((n / tope) * 4)) : 0);
  const cols = [];
  for (let i = 0; i < r.cuadros.length; i += 7) cols.push(r.cuadros.slice(i, i + 7));
  const mesDe = (c) => new Date(c.dia).getMonth();
  const frase = r.actual
    ? r.hoy
      ? `Hoy llevas ${plural(r.hoy, 'enviada', 'enviadas')}.`
      : 'Envía una hoy y la racha sigue.'
    : 'Envía una hoy y empieza una racha nueva.';
  return panelG({
    id: 'racha',
    titulo: 'Días seguidos enviando',
    sub: frase,
    graf: `<div class="g-racha"><div class="gr-cifras"><p class="g-cifra">${r.actual}<small>${r.actual === 1 ? 'día' : 'días'}</small></p><dl><div><dt>Mejor racha</dt><dd>${plural(r.mejor, 'día', 'días')}</dd></div>${r.record ? `<div><dt>Mejor día</dt><dd>${r.record.n} el ${esc(fmtDia(r.record.dia))}</dd></div>` : ''}</dl></div>
      <div class="gr-cal"><div class="gr-dias">${DIAS_C.map((x, i) => `<span>${i % 2 ? '' : x}</span>`).join('')}</div>${cols
        .map((s, i) => `<div class="gr-col" style="--i:${i}"><small>${(!i && mesDe(s[0]) === mesDe((cols[2] || s)[0])) || (i && mesDe(s[0]) !== mesDe(cols[i - 1][0])) ? MESES[mesDe(s[0])] : ''}</small>${s.map((c) => `<i class="${c.futuro ? 'futuro' : 'n' + nivel(c.n)}" ${c.futuro ? '' : `data-tt="${esc(`<b>${plural(c.n, 'enviada', 'enviadas')}</b><span>${nomCubo({ ini: c.dia })}</span>`)}"`}></i>`).join('')}</div>`)
        .join('')}</div></div>
      <p class="gr-ley">Menos<i class="n0"></i><i class="n1"></i><i class="n2"></i><i class="n3"></i><i class="n4"></i>Más</p>`,
    tab: tabla(['Día', 'Enviadas'], [...r.cuadros].reverse().filter((c) => c.n).map((c) => [nomCubo({ ini: c.dia }), c.n])),
  });
}

function gEspera(d) {
  const e = d.espera;
  const max = Math.max(1, ...e.tramos.map((t) => t.n));
  const toca = hoyData().seguimiento.length;
  return panelG({
    id: 'espera',
    titulo: 'Esperando respuesta',
    sub: e.total ? `${plural(e.total, 'web enviada', 'webs enviadas')} sin contestar todavía.` : 'Nadie por contestar.',
    graf: e.total
      ? `<ul class="g-espera">${e.tramos.map((t, i) => `<li style="--i:${i}"><span>${esc(t.nombre)}</span><i>${t.n ? `<em style="width:${((t.n / max) * 100).toFixed(1)}%"></em>` : ''}</i><b>${t.n}</b></li>`).join('')}</ul>${toca ? `<button class="aviso-g" data-act="d-recordar">${icon('reloj')}Hoy toca recordárselo a ${toca}</button>` : ''}`
      : vacioG('Cuando envíes una web y no contesten, aquí verás cuánto llevan esperando.'),
    tab: tabla(['Enviada hace', 'Webs'], e.tramos.map((t) => [t.nombre, t.n])),
  });
}

// ---------------------------------------------------------------- la vista
// Los números suben hasta su valor al entrar en la vista.
function suben(raiz) {
  if (quieto.matches) return;
  $$('[data-sube]', raiz).forEach((el, i) => {
    const fin = +el.dataset.sube;
    const suf = el.dataset.suf || '';
    if (!fin) return;
    const t0 = performance.now() + 120 + i * 70;
    const paso = (t) => {
      if (!el.isConnected) return;
      const k = Math.max(0, Math.min(1, (t - t0) / 900));
      const v = Math.round(fin * (1 - Math.pow(1 - k, 4)));
      el.textContent = suf === '€' ? fmtEuros(k === 1 ? fin : v) : v + suf;
      if (k < 1) requestAnimationFrame(paso);
    };
    el.textContent = suf === '€' ? fmtEuros(0) : 0 + suf;
    requestAnimationFrame(paso);
  });
}
const zonaPilas = (w, h) => ({ x: w * 0.03, y: h * 0.37, w: w * 0.94, h: h * 0.6 });
function renderEstadisticas() {
  const entra = ui.animate || !$('.datos-v');
  const d = datosData();
  const tresD = Escena.hay3d;
  if (entra) {
    pon(
      `<section class="datos-v ${tresD ? '' : 'plana'}">
        <div class="escenario">
          ${tresD ? '<div class="mira" id="d-mira"></div><div class="rotulos" id="d-rot"></div>' : ''}
          <header class="d-cab"><div><h1>Estadísticas</h1><p class="sub" id="d-sub"></p></div><div class="filtros" id="d-filtros"></div></header>
          <div class="d-kpis" id="d-kpis"></div>
        </div>
        <div class="d-bajo" id="d-bajo"></div>
      </section>`,
      { con3d: tresD }
    );
    ui.dSig = null;
  }
  const r = d.r;
  const filtrado = fd.zona || fd.sector || fd.canal;
  trozo('#d-sub', esc(filtrado ? `${plural(r.total, 'web', 'webs')} con ${[fd.sector, fd.zona, fd.canal && CANALES[fd.canal]].filter(Boolean).join(', ')}` : `${plural(r.total, 'web', 'webs')}. Todo sale de lo que hay apuntado en VITRINA.`));
  const fil = (k, ic, t, v) => `<button class="filtro ${v ? 'on' : ''}" data-act="d-filtro" data-f="${k}">${icon(ic)}<span>${esc(v || t)}</span>${icon('chev')}</button>`;
  trozo('#d-filtros', `${fil('zona', 'pin', 'Todas las zonas', fd.zona)}${fil('sector', 'tag', 'Todos los sectores', fd.sector)}${fil('canal', 'call', 'Todos los canales', fd.canal && CANALES[fd.canal])}${filtrado ? `<button class="filtro quita" data-act="d-limpia">${icon('close')}<span>Quitar</span></button>` : ''}<i class="raya"></i><button class="filtro ${ui.dTabla ? 'on' : ''}" data-act="d-tabla" title="Los mismos datos, en tablas">${icon('lista')}<span>Como tabla</span></button>`);
  const kpi = (v, suf, label, sub, cls = '') => `<div class="kpi ${cls}"><b ${v == null ? '' : `data-sube="${v}" data-suf="${suf}"`}>${v == null ? '—' : suf === '€' ? esc(fmtEuros(v)) : v + suf}</b><span>${esc(label)}</span><small>${esc(sub)}</small></div>`;
  const nuevo = trozo(
    '#d-kpis',
    kpi(r.enviadas, '', 'Enviadas', `de ${plural(r.total, 'web hecha', 'webs hechas')}`) +
      kpi(r.tasa == null ? null : Math.round(r.tasa * 100), ' %', 'Contestan', r.enviadas ? `${r.respuestas} de ${r.enviadas}` : 'aún sin envíos') +
      kpi(r.ventas, '', r.ventas === 1 ? 'Venta' : 'Ventas', r.enviadas ? `${pc(r.conversion)} de las enviadas` : 'aún sin envíos', r.ventas ? 'venta' : '') +
      kpi(r.ingresos, '€', 'Ingresos', r.sinImporte ? `${r.sinImporte === 1 ? 'falta' : 'faltan'} ${plural(r.sinImporte, 'importe', 'importes')}` : r.media != null ? `${fmtEuros(r.media)} de media` : 'cuando apuntes la primera')
  );
  if (entra && nuevo) suben($('#d-kpis'));
  // Si ya hay algo que asegurar, lo primero; si no, más abajo.
  const seguro = hayHallazgos() && S.hallazgos.some((h) => h.fiable);
  const resto = `${seguro ? gHallazgos() : ''}${gRitmo(d)}${gEmbudo(d)}${gPor(d)}${gRacha(d)}${gEspera(d)}${gTiempos(d)}${gIngresos(d)}${seguro ? '' : gHallazgos()}`;
  trozo('#d-bajo', `<div class="g-rejilla">${resto}</div>`);
  if (tresD) escenaDatos(d);
  else
    trozo('#d-bajo .g-rejilla', `${panelG({ id: 'etapas', titulo: 'Dónde está cada web', cls: 'ancho', graf: `<ul class="g-espera">${Object.keys(ETAPAS).map((k, i) => `<li style="--i:${i}"><span>${aro(k)}${ETAPAS[k].label}</span><i>${r.etapas[k] ? `<em style="width:${((r.etapas[k] / Math.max(1, ...Object.values(r.etapas))) * 100).toFixed(1)}%"></em>` : ''}</i><b>${r.etapas[k] || 0}</b></li>`).join('')}</ul>` })}${resto}`);
}

// Una pila por etapa; las que aún no tienen ninguna web dejan su hueco, para que se vea lo que falta.
function escenaDatos(d) {
  const claves = [...Estadisticas.ORDEN, 'no-interesa'];
  const de = new Map(claves.map((k) => [k, []]));
  for (const f of d.filas) de.get(f.etapa).push(f.id);
  const grupos = claves.map((k) => ({ ids: de.get(k).filter((id) => proj(id).mini), luz: k === 'no-interesa' ? 0.45 : 1 }));
  const sig = JSON.stringify(grupos);
  if (sig === ui.dSig && Escena.cual === 'pilas') return;
  const primera = Escena.cual !== 'pilas';
  ui.dSig = sig;
  if (primera) Escena.vista('pilas', { grupos, zona: zonaPilas });
  else Escena.cambiar({ grupos });
  trozo(
    '#d-rot',
    claves
      .map((k) => {
        const n = de.get(k).length;
        return `<b class="rotulo pila-n ${n ? '' : 'cero'}"><span>${n}</span></b><button class="rotulo pila-t ${n ? '' : 'cero'}" data-act="d-etapa" data-e="${k}" ${n ? '' : 'disabled'}><span>${aro(k)}${ETAPAS[k].label}</span></button>`;
      })
      .join('')
  );
  const els = $$('#d-rot .rotulo');
  Escena.rotulos(claves.flatMap((k, i) => [{ el: els[i * 2], p: () => Escena.anclaPila(i), dy: -38 }, { el: els[i * 2 + 1], p: () => Escena.anclaPila(i, 'base'), dy: 6 }]));
  if (!primera) return;
  const mira = $('#d-mira');
  Escena.escuchar(mira, {
    vale: (id) => !!id,
    encima: (id, e) => {
      const p = id && proj(id);
      ponGlobo(p ? `<b>${esc(p.name)}</b><span>${aro(etapaDe(p))}${esc(ETAPAS[etapaDe(p)].label)}</span>` : '', e && e.clientX, e && e.clientY);
    },
    clic: (id) => id && ventaModal(id),
  });
}

// Las gráficas enseñan su dato al pasar el ratón (app.js lo conecta al arrancar).
let ttDe = null;
function oyeDatos() {
  main.addEventListener('pointerover', (e) => {
    const t = (e.target.closest && e.target.closest('[data-tt]')) || null;
    if (t === ttDe) return;
    ttDe = t;
    ponGlobo(t ? t.dataset.tt : '', e.clientX, e.clientY);
  });
  main.addEventListener('pointermove', (e) => ttDe && ttDe.isConnected && ponGlobo(ttDe.dataset.tt, e.clientX, e.clientY), { passive: true });
  main.addEventListener('pointerleave', () => ttDe && ((ttDe = null), ponGlobo('')));
}

const DATOS_ACTIONS = {
  'd-tramo': (_id, b) => {
    store.set('datosTramo', (ui.dTramo = b.dataset.t));
    render();
  },
  'd-por': (_id, b) => {
    ui.dPor = b.dataset.t;
    ui.dPorTodo = false;
    render();
  },
  'd-por-todo': () => {
    ui.dPorTodo = !ui.dPorTodo;
    render();
  },
  'd-tabla': () => {
    ui.dTabla = !ui.dTabla;
    render();
  },
  'd-limpia': () => {
    fd.zona = fd.sector = fd.canal = '';
    render();
  },
  'd-filtro': (_id, b) => {
    const que = b.dataset.f;
    const m = new Map();
    for (const f of S.projects.map(filaDatos)) {
      const k = que === 'zona' ? f.zona || 'Sin zona' : f[que];
      if (k) m.set(k, (m.get(k) || 0) + 1);
    }
    openMenu(b, [
      { icon: 'grid', label: 'Todo', check: !fd[que], fn: () => ((fd[que] = ''), render()) },
      { sep: true },
      ...[...m].sort((x, y) => y[1] - x[1]).map(([k, n]) => ({ icon: que === 'canal' ? CANAL_ICON[k] : que === 'zona' ? 'pin' : 'tag', label: que === 'canal' ? CANALES[k] : k, n, check: fd[que] === k, fn: () => ((fd[que] = k), render()) })),
    ]);
  },
  'd-etapa': (_id, b) => {
    fw = { ...filtroVacio(), etapa: b.dataset.e, zona: fd.zona, sector: fd.sector, canal: fd.canal };
    ui.wAng = null;
    go('webs');
  },
  'd-recordar': () => {
    ui.cola = 'recordatorio';
    go('hoy');
  },
  'd-sin-importe': () => {
    const p = S.projects.find((x) => etapaDe(x) === 'vendida' && sale(x).importe == null);
    if (p) ventaModal(p.id);
  },
};
