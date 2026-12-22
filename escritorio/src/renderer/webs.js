'use strict';
// Webs: todas, de tres maneras. «Muro» en 3D, «Fichas» con todos sus datos y «Lista» para ordenar y comparar.
// Fichas y Lista solo tienen en pantalla lo que se ve, aunque haya cientos.
// Solo define funciones y tablas; usa las utilidades de app.js, ventas.js y revision.js.

const ORDEN_W = {
  reciente: 'Última versión',
  nombre: 'Nombre',
  probabilidad: 'Probabilidad',
  enviada: 'Fecha de envío',
  importe: 'Importe',
};
const AGRUPA_W = { etapa: 'Por etapa', sector: 'Por sector', zona: 'Por zona', fecha: 'Por fecha', '': 'Todas juntas' };
const MODOS_W = { muro: ['muro', 'Muro'], fichas: ['grid', 'Fichas'], lista: ['lista', 'Lista'] };
const filtroVacio = () => ({ etapa: 'todas', sector: '', zona: '', canal: '', q: '', orden: 'reciente' });
let fw = filtroVacio();
const hayFiltro = () => fw.etapa !== 'todas' || fw.sector || fw.zona || fw.canal || fw.q.trim();
function limpiaFiltros() {
  const orden = fw.orden;
  fw = { ...filtroVacio(), orden };
  ui.wSel = null;
}
const modoWebs = () => {
  const m = ui.wModo || (ui.wModo = store.get('websModo', 'muro'));
  return m === 'muro' && !Escena.hay3d ? 'fichas' : MODOS_W[m] ? m : 'fichas';
};
const agrupaWebs = () => (ui.wGrupo === undefined ? (ui.wGrupo = store.get('websGrupo', 'etapa')) : ui.wGrupo);
const sectorDe = (p) => {
  const s = String(sale(p).sector || '').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
};
const puebloDeWeb = (p) => (sale(p).pueblo ? puebloKey(sale(p).pueblo) : '');

// ---------------------------------------------------------------- filtrar y ordenar
const pajar = new WeakMap(); // web → su texto para buscar, ya normalizado
const textoWeb = (p) => {
  let t = pajar.get(p);
  if (!t) {
    const s = sale(p);
    t = ` ${normTxt([p.name, p.client, p.description, s.pueblo, s.zona, s.sector, s.instagram, s.facebook, s.email, p.slug, p.proyecto, p.notes, ...(s.diario || []).map((d) => d.t)].join(' '))} ${String(s.telefono || s.whatsapp || '').replace(/\D/g, '')} `;
    pajar.set(p, t);
  }
  return t;
};
const casa = (p, palabras) => palabras.every((w) => textoWeb(p).includes(w));
const palabrasDe = (q) => normTxt(q).split(' ').filter(Boolean);
const COMPARA = {
  reciente: (a, b) => (b.filesUpdatedAt || b.createdAt || 0) - (a.filesUpdatedAt || a.createdAt || 0),
  nombre: (a, b) => a.name.localeCompare(b.name, 'es'),
  probabilidad: (a, b) => (sale(b).prob ?? -1) - (sale(a).prob ?? -1),
  enviada: (a, b) => (fechasDe(b).enviada || 0) - (fechasDe(a).enviada || 0),
  importe: (a, b) => (sale(b).importe ?? -1) - (sale(a).importe ?? -1),
};
function filtradas({ sinEtapa = false } = {}) {
  const w = palabrasDe(fw.q);
  return S.projects
    .filter(
      (p) =>
        (sinEtapa || fw.etapa === 'todas' || etapaDe(p) === fw.etapa) &&
        (!fw.sector || normTxt(sectorDe(p)) === normTxt(fw.sector)) &&
        (!fw.zona || (fw.zona === 'Sin zona' ? !puebloDeWeb(p) : puebloDeWeb(p) === fw.zona)) &&
        (!fw.canal || canalDe(p) === fw.canal) &&
        (!w.length || casa(p, w))
    )
    .sort(COMPARA[fw.orden] || COMPARA.reciente);
}
// Los grupos del muro, en el orden en que se leen de izquierda a derecha.
function gruposWebs(lista) {
  const g = agrupaWebs();
  if (!g) return [{ nombre: '', lista }];
  const m = new Map();
  const mete = (k, p) => (m.has(k) ? m.get(k).push(p) : m.set(k, [p]));
  if (g === 'etapa') {
    for (const p of lista) mete(etapaDe(p), p);
    return Object.keys(ETAPAS).filter((k) => m.has(k)).map((k) => ({ nombre: ETAPAS[k].label, etapa: k, lista: m.get(k) }));
  }
  if (g === 'zona') {
    for (const p of lista) mete(puebloDeWeb(p) || 'Sin zona', p);
    return [...PUEBLOS, 'Otros', 'Sin zona'].filter((k) => m.has(k)).map((k) => ({ nombre: k, lista: m.get(k) }));
  }
  if (g === 'fecha') {
    const lunes = (ms) => {
      const d = new Date(ms);
      return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
    };
    const esta = lunes(Date.now());
    for (const p of [...lista].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))) {
      const l = lunes(p.createdAt || 0);
      const n = Math.round((esta - l) / (7 * DAY));
      mete(n <= 0 ? 'Esta semana' : n === 1 ? 'La semana pasada' : n < 6 ? `Semana del ${fmtDia(l)}` : 'Antes', p);
    }
    return [...m].map(([nombre, l]) => ({ nombre, lista: l }));
  }
  // Sectores: los que tienen una sola web van juntos al final.
  for (const p of lista) mete(sectorDe(p) || 'Sin sector', p);
  const L = [...m].map(([nombre, l]) => ({ nombre, lista: l })).sort((a, b) => b.lista.length - a.lista.length || a.nombre.localeCompare(b.nombre, 'es'));
  const sueltos = L.filter((x) => x.lista.length < 2);
  if (sueltos.length < 3 || L.length < 8) return L;
  return [...L.filter((x) => x.lista.length > 1), { nombre: 'Sectores con una web', lista: sueltos.flatMap((x) => x.lista) }];
}

// ---------------------------------------------------------------- la vista
function renderWebs() {
  const modo = modoWebs();
  const raiz = $('.webs');
  if (ui.animate || !raiz || raiz.dataset.modo !== modo) {
    pon(
      `<section class="webs m-${modo}" data-modo="${modo}">
        ${modo === 'muro' ? '<div class="mira" id="w-mira"></div><div class="rotulos" id="w-rot"></div>' : ''}
        <header class="w-cab">
          <div class="w-tit"><h1>Webs</h1><p class="sub" id="w-sub"></p></div>
          <label class="search">${icon('search')}<input id="q" class="libre" placeholder="Nombre, sector, teléfono…" value="${esc(fw.q)}" spellcheck="false"><button type="button" id="q-x" title="Borrar">${icon('close')}</button></label>
          <div class="seg" id="w-modo"></div>
          <button class="btn primary" data-act="add">${icon('plus')}Añadir web</button>
        </header>
        <div class="w-filtros" id="w-filtros"></div>
        <div class="w-cuerpo" id="w-cuerpo"></div>
        ${modo === 'muro' ? '<aside class="w-panel" id="w-panel"></aside><div class="w-riel no-arrastra" id="w-riel"></div>' : ''}
      </section>`,
      { con3d: modo === 'muro' }
    );
    ui.wSig = null;
    virt = null;
    const q = $('#q');
    q.oninput = () => {
      fw.q = q.value;
      pintaWebs();
    };
    $('#q-x').onclick = () => {
      q.value = fw.q = '';
      q.focus();
      pintaWebs();
    };
  }
  pintaWebs();
}
function pintaWebs() {
  const modo = modoWebs();
  const lista = filtradas();
  const todas = S.projects.length;
  ui.wIds = lista.map((p) => p.id);
  if (ui.wSel && !ui.wIds.includes(ui.wSel)) ui.wSel = null;
  const obras = S.projects.filter((p) => p.building).length;
  const vend = S.projects.filter((p) => etapaDe(p) === 'vendida').length;
  trozo('#w-sub', esc(hayFiltro() ? `${lista.length} de ${plural(todas, 'web', 'webs')}` : [plural(todas, 'web', 'webs'), obras ? `${obras} en construcción` : '', plural(vend, 'vendida', 'vendidas')].filter(Boolean).join(' · ')));
  $('#q-x').hidden = !fw.q;
  trozo(
    '#w-modo',
    Object.entries(MODOS_W)
      .filter(([k]) => k !== 'muro' || Escena.hay3d)
      .map(([k, [ic, l]]) => `<button data-act="w-modo" data-m="${k}" class="${k === modo ? 'on' : ''}">${icon(ic)}<span>${l}</span></button>`)
      .join('')
  );
  trozo('#w-filtros', filtrosHtml(modo));
  const vacio = !lista.length;
  $('.webs').classList.toggle('sin', vacio);
  if (vacio) {
    virt = null;
    trozo(
      '#w-cuerpo',
      todas
        ? `<div class="empty"><h3>Nada por aquí</h3><p>Ninguna web coincide con lo que buscas.</p><button class="btn" data-act="w-limpia">${icon('close')}Quitar filtros</button></div>`
        : `<div class="empty"><h3>Aún no hay webs</h3><p>${V.movil ? 'Añade una web desde un ZIP o solo con su dirección, o trae las que ya tienes en el ordenador desde Ajustes.' : 'Añade una web desde su carpeta o un ZIP, o convierte una idea.'}</p><button class="btn primary" data-act="add">${icon('plus')}Añadir web</button></div>`
    );
  }
  if (modo === 'muro') pintaMuro(lista);
  else if (!vacio) pintaVirtual(modo, lista);
}
function filtrosHtml(modo) {
  const cuenta = {};
  for (const p of filtradas({ sinEtapa: true })) cuenta[etapaDe(p)] = (cuenta[etapaDe(p)] || 0) + 1;
  const total = Object.values(cuenta).reduce((a, b) => a + b, 0);
  const et = Object.keys(ETAPAS).filter((k) => cuenta[k] || fw.etapa === k);
  const sel = (que, ic, txt, valor) => `<button class="filtro ${valor ? 'on' : ''}" data-act="w-filtro" data-f="${que}">${icon(ic)}<span>${esc(valor || txt)}</span>${icon('chev')}</button>`;
  const guardados = (S.settings && S.settings.filtros) || [];
  return `<div class="chips"><button class="chip ${fw.etapa === 'todas' ? 'on' : ''}" data-act="w-etapa" data-e="todas">Todas<em>${total}</em></button>${et
    .map((k) => `<button class="chip ${fw.etapa === k ? 'on' : ''}" data-act="w-etapa" data-e="${k}">${aro(k)}${ETAPAS[k].label}<em>${cuenta[k] || 0}</em></button>`)
    .join('')}</div>
    <div class="filtros">
      ${sel('sector', 'tag', 'Sector', fw.sector)}
      ${sel('zona', 'pin', 'Zona', fw.zona)}
      ${sel('canal', 'call', 'Canal', fw.canal && CANALES[fw.canal])}
      <i class="raya"></i>
      ${modo === 'muro' ? `<button class="filtro" data-act="w-filtro" data-f="grupo" title="Cómo se agrupa el muro">${icon('muro')}<span>${AGRUPA_W[agrupaWebs()]}</span>${icon('chev')}</button>` : ''}
      <button class="filtro" data-act="w-filtro" data-f="orden" title="Orden">${icon('lista')}<span>${ORDEN_W[fw.orden]}</span>${icon('chev')}</button>
      <button class="filtro ${guardados.length ? '' : 'solo'}" data-act="w-filtro" data-f="guardados" title="Filtros guardados">${icon('filtro')}${guardados.length ? `<span>Guardados</span><em>${guardados.length}</em>` : ''}${icon('chev')}</button>
      ${hayFiltro() ? `<button class="filtro quita" data-act="w-limpia">${icon('close')}<span>Quitar</span></button>` : ''}
    </div>`;
}
function menuFiltro(que, anchor) {
  const otra = (k, v) => {
    fw[k] = v;
    pintaWebs();
  };
  const cuenta = (fn) => {
    const m = new Map();
    for (const p of S.projects) m.set(fn(p), (m.get(fn(p)) || 0) + 1);
    return m;
  };
  if (que === 'sector') {
    const m = cuenta((p) => sectorDe(p));
    m.delete('');
    const L = [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));
    return openMenu(anchor, [{ icon: 'grid', label: 'Todos los sectores', check: !fw.sector, fn: () => otra('sector', '') }, { sep: true }, ...L.map(([k, n]) => ({ icon: 'tag', label: k, n, check: fw.sector === k, fn: () => otra('sector', k) }))]);
  }
  if (que === 'zona') {
    const m = cuenta((p) => puebloDeWeb(p) || 'Sin zona');
    return openMenu(anchor, [{ icon: 'grid', label: 'Todas las zonas', check: !fw.zona, fn: () => otra('zona', '') }, { sep: true }, ...[...PUEBLOS, 'Otros', 'Sin zona'].filter((k) => m.get(k)).map((k) => ({ icon: 'pin', label: k, n: m.get(k), check: fw.zona === k, fn: () => otra('zona', k) }))]);
  }
  if (que === 'canal') {
    const m = cuenta((p) => canalDe(p));
    return openMenu(anchor, [{ icon: 'grid', label: 'Todos los canales', check: !fw.canal, fn: () => otra('canal', '') }, { sep: true }, ...Object.entries(CANALES).map(([k, l]) => ({ icon: CANAL_ICON[k], label: l, n: m.get(k) || 0, check: fw.canal === k, fn: () => otra('canal', k) }))]);
  }
  if (que === 'orden') return openMenu(anchor, Object.entries(ORDEN_W).map(([k, l]) => ({ icon: 'lista', label: l, check: fw.orden === k, fn: () => otra('orden', k) })));
  if (que === 'grupo')
    return openMenu(
      anchor,
      Object.entries(AGRUPA_W).map(([k, l]) => ({
        icon: 'muro',
        label: l,
        check: agrupaWebs() === k,
        fn: () => {
          store.set('websGrupo', (ui.wGrupo = k));
          ui.wAng = null;
          ui.wAlInicio = true;
          pintaWebs();
        },
      }))
    );
  const g = (S.settings && S.settings.filtros) || [];
  const pone = (f) => {
    fw = { ...filtroVacio(), ...f };
    delete fw.nombre;
    const q = $('#q');
    if (q) q.value = fw.q;
    pintaWebs();
  };
  openMenu(anchor, [
    g.length ? { titulo: 'Filtros guardados' } : { titulo: 'Guarda los filtros que más uses' },
    ...g.map((f) => ({ icon: 'filtro', label: f.nombre, fn: () => pone(f) })),
    g.length && { sep: true },
    { icon: 'plus', label: hayFiltro() ? 'Guardar el de ahora…' : 'Pon un filtro y podrás guardarlo', fn: () => hayFiltro() && guardarFiltro() },
    ...g.map((f) => ({
      icon: 'trash',
      label: `Borrar «${f.nombre}»`,
      fn: () =>
        run(async () => {
          await V.call('settings:update', { filtros: g.filter((x) => x !== f) });
          conDeshacer(`Filtro «${f.nombre}» borrado.`, () => V.call('settings:update', { filtros: g }));
        }),
    })),
  ]);
}
function guardarFiltro() {
  const partes = [fw.etapa !== 'todas' && ETAPAS[fw.etapa].label, fw.sector, fw.zona, fw.canal && CANALES[fw.canal], fw.q.trim()].filter(Boolean);
  modal({
    title: 'Guardar el filtro',
    sub: esc(partes.join(' · ')),
    body: `<label class="field"><span>Nombre</span><input data-n maxlength="40" value="${esc(partes.join(', ').slice(0, 40))}"></label>`,
    foot: '<button class="btn ghost" data-x>Cancelar</button><button class="btn primary" data-ok>Guardar</button>',
    onMount(el, close) {
      const n = $('[data-n]', el);
      const guarda = () => {
        const nombre = n.value.trim();
        if (!nombre) return n.focus();
        const otros = ((S.settings && S.settings.filtros) || []).filter((f) => f.nombre !== nombre);
        close();
        run(async () => {
          await V.call('settings:update', { filtros: [...otros, { nombre, ...fw }] });
          toast(`Filtro «${nombre}» guardado.`, 'ok');
        });
      };
      n.onkeydown = (e) => e.key === 'Enter' && guarda();
      $('[data-ok]', el).onclick = guarda;
      $('[data-x]', el).onclick = close;
    },
  });
}

// ---------------------------------------------------------------- muro
const PANEL_W = 384;
// Entre los filtros (que pueden ocupar una fila o dos) y la barra de abajo.
const zonaMuro = (w, h) => {
  const f = $('#w-filtros');
  const y = f ? f.offsetTop + f.offsetHeight + 24 : h * 0.17;
  return { x: 0, y, w, h: h - y - 62 };
};
const huecoMuro = (w, h) => (V.movil ? { x: 12, w: w - 24, h: h * 0.42 } : { x: 24, w: w - PANEL_W - 60, h });
function pintaMuro(lista) {
  const G = gruposWebs(lista);
  ui.wG = G;
  ui.wOrden = G.flatMap((g) => g.lista.map((p) => p.id));
  const sig = JSON.stringify(G.map((g) => [g.nombre, g.lista.map((p) => p.id)]));
  const grupos = G.map((g) => ({ nombre: g.nombre, ids: g.lista.map((p) => p.id) }));
  if (Escena.cual !== 'muro') {
    const vuelve = ui.pvVuelve;
    ui.pvVuelve = null;
    Escena.vista('muro', { grupos, zona: zonaMuro, hueco: huecoMuro, elegida: ui.wSel, en: ui.wAng, vuelve });
    Escena.alMover(rielMuro);
    const mira = $('#w-mira');
    let primero = null;
    Escena.escuchar(mira, {
      arrastra: true,
      vale: (id) => !!id,
      encima: (id, e) => {
        Escena.encima(id);
        const p = id && !ui.wSel && proj(id);
        ponGlobo(p ? `<b>${esc(p.name)}</b><span>${aro(etapaDe(p))}${esc([ETAPAS[etapaDe(p)].label, sale(p).pueblo].filter(Boolean).join(' · '))}</span>` : '', e && e.clientX, e && e.clientY);
      },
      clic: (id, e) => {
        // Dos clics seguidos: vista previa de la del primero (que ya ha salido del muro).
        if (e.detail >= 2) return primero && ACTIONS.preview(primero);
        if (id && id === ui.wSel) return ACTIONS.preview(id);
        primero = id;
        eligeWeb(id);
      },
    });
  } else if (sig !== ui.wSig) Escena.cambiar({ grupos, elegida: ui.wSel, alInicio: !!ui.wAlInicio });
  if (sig !== ui.wSig || !$('#w-rot').childElementCount) {
    trozo('#w-rot', G.map((g) => `<div class="rotulo"><span>${g.etapa ? aro(g.etapa) : ''}${esc(g.nombre)}<em>${g.lista.length}</em></span></div>`).join(''));
    const els = $$('#w-rot .rotulo');
    const m = Escena.muro;
    Escena.rotulos(
      G[0] && G[0].nombre
        ? els.map((el, i) => ({
            el,
            p: () => {
              const c = m.cols[i];
              if (!c) return null;
              const a = c.ini * m.paso - 0.8 / m.R;
              return [Math.sin(a) * m.R, 0.72 + (m.filas - 1) * 1.13 + 0.66, -Math.cos(a) * m.R];
            },
            dy: -22,
          }))
        : []
    );
    $('#w-rot').classList.toggle('sin', !(G[0] && G[0].nombre));
  }
  ui.wAlInicio = false;
  ui.wSig = sig;
  rielMuro();
  pintaPanelWeb();
}
// La barra de abajo: dónde estás dentro del muro, y un salto a cada grupo.
function rielMuro() {
  const r = $('#w-riel');
  const m = Escena.muro;
  if (!r || !m.cols.length) return;
  ui.wAng = m.a;
  const T = m.total || 1;
  const cabe = m.max - m.min < 0.001;
  r.hidden = cabe;
  if (cabe) return;
  trozo(
    r,
    `<div class="riel-g">${m.cols
      .map((c, i) => {
        const g = (ui.wG || [])[i];
        const w = ((c.n * m.paso) / T) * 100;
        return `<button data-act="w-salta" data-a="${(c.ini * m.paso + (m.semi || 0) * 0.94 - m.paso * 0.62).toFixed(3)}" style="left:${(((c.ini * m.paso) / T) * 100).toFixed(2)}%;width:${w.toFixed(2)}%" title="${esc(g ? `${g.nombre || 'Todas'} · ${g.lista.length}` : '')}"><i></i>${w > 7 && g && g.nombre ? `<span>${esc(g.nombre)}</span>` : ''}</button>`;
      })
      .join('')}</div><b class="riel-luz"></b>`
  );
  const ini = Math.max(0, (m.a - m.semi) / T);
  const fin = Math.min(1, (m.a + m.semi) / T);
  const luz = $('.riel-luz', r);
  luz.style.left = (ini * 100).toFixed(2) + '%';
  luz.style.width = ((fin - ini) * 100).toFixed(2) + '%';
}
function eligeWeb(id) {
  if (ui.wSel === id) return;
  ui.wSel = id;
  ponGlobo('');
  Escena.encima(null);
  if (modoWebs() === 'muro') {
    Escena.cambiar({ elegida: id });
    pintaPanelWeb();
  } else virt && virt.pinta(true);
}
function pintaPanelWeb() {
  const el = $('#w-panel');
  const p = ui.wSel && proj(ui.wSel);
  if (!el) return;
  el.classList.toggle('on', !!p);
  if (!p) return;
  const s = sale(p);
  const f = fechasDe(p);
  const tel = s.telefono || s.whatsapp;
  const d = (k, v) => (v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : '');
  const nota = diarioDe(p).slice(-1)[0];
  const n = ui.wOrden.indexOf(p.id);
  el.dataset.id = p.id;
  trozo(
    el,
    `<div class="wp-alto">
      <div class="wp-nav"><button class="redondo" data-act="w-mueve" data-n="-1" title="Anterior (←)">${icon('back')}</button><span>${n + 1} de ${ui.wOrden.length}</span><button class="redondo" data-act="w-mueve" data-n="1" title="Siguiente (→)">${icon('der')}</button><button class="redondo fin" data-act="w-cierra" title="Dejarla en el muro (Esc)">${icon('close')}</button></div>
      <div class="etqs">${etapaChip(p)}${vbEtiqueta(p)}${p.building ? '<span class="etq suave">En construcción</span>' : ''}</div>
      <h2>${esc(p.name)}</h2>
      ${clienteDe(p) ? `<p class="client">${esc(clienteDe(p))}</p>` : ''}
      ${p.description ? `<p class="desc">${esc(p.description)}</p>` : ''}
      <dl class="wp-datos">
        ${d('Sector', esc(sectorDe(p)))}
        ${d('Zona', esc([s.pueblo, s.zona].filter(Boolean).join(' · ')))}
        ${d('Contacto', esc([canalDe(p) && CANALES[canalDe(p)], VIA_DATO[canalDe(p)] && VIA_DATO[canalDe(p)](p), tel && !['whatsapp', 'llamada'].includes(canalDe(p)) ? telBonito(tel) : ''].filter(Boolean).join(' · ')))}
        ${d('Probabilidad', esc(pct(s.prob)))}
        ${d('Enviada', f.enviada ? esc(hace(f.enviada)) : '')}
        ${d('Importe', s.importe != null ? esc(fmtEuros(s.importe)) : esc(p.price || ''))}
        ${d('Publicada', s.url ? `<button class="enlace-btn" data-act="url-open">${esc(hostDe(s.url))}</button>` : '')}
        ${d('Versión', esc(fmtWhen(p.filesUpdatedAt)))}
        ${V.movil ? '' : d('Carpeta', origenWeb(p))}
      </dl>
      ${nota ? `<p class="wp-nota">${icon('nota')}<span>${esc(nota.t)}<small>${esc(fmtWhen(nota.at))}</small></span></p>` : ''}
    </div>
    <div class="wp-acc">
      <button class="btn primary grande" data-act="preview" ${p.hasFiles ? '' : 'disabled'}>${icon('eye')}Vista previa<kbd>↵</kbd></button>
      <div class="wp-fila">
        <button class="btn" data-act="venta">${icon('tag')}Venta</button>
        <button class="btn" data-act="mejora-pedir" ${p.hasFiles ? '' : 'disabled'}>${icon('wand')}Mejoras</button>
        <button class="btn icon" data-act="zip" ${p.hasFiles ? '' : 'disabled'} title="Descargar ZIP (se guarda en Descargas)">${icon('download')}</button>
        <button class="btn icon" data-act="more" title="Más">${icon('more')}</button>
      </div>
    </div>`
  );
}
const origenWeb = (p) => (p.origin ? (p.originOk ? `<span title="${esc(p.origin)}"><i class="dot ok"></i>Enlazada a su carpeta</span>` : `<span title="${esc(p.origin)}"><i class="dot off"></i>Su carpeta ya no está; queda la copia</span>`) : '<span><i class="dot"></i>Copia propia</span>');
// Pasa a otra web del muro: una arriba o abajo, o a la columna de al lado.
function mueveWeb(n) {
  const L = modoWebs() === 'muro' ? ui.wOrden : ui.wIds;
  if (!L || !L.length) return;
  const i = ui.wSel ? L.indexOf(ui.wSel) + n : 0;
  const id = L[Math.max(0, Math.min(L.length - 1, i))];
  eligeWeb(id);
  if (modoWebs() === 'muro') {
    const a = Escena.anguloDe(id);
    if (a != null && Math.abs(a - Escena.muro.a) > Escena.muro.semi * 0.6) Escena.irA(a);
  } else if (virt) virt.muestra(id);
}
function websTecla(e) {
  if (e.ctrlKey || e.altKey || e.metaKey) return false;
  const m = Escena.muro;
  const muro = modoWebs() === 'muro';
  const paso = { ArrowUp: muro ? -1 : -(virt ? virt.cols : 1), ArrowDown: muro ? 1 : virt ? virt.cols : 1, ArrowLeft: muro ? -m.filas : -1, ArrowRight: muro ? m.filas : 1 }[e.key];
  if (paso) {
    e.preventDefault();
    // Sin ninguna elegida, las flechas desplazan el muro.
    if (muro && !ui.wSel && /Left|Right/.test(e.key)) Escena.irA((m.ir ?? m.a) + Math.sign(paso) * m.paso * 2);
    else mueveWeb(paso);
    return true;
  }
  if (e.key === 'Enter' && ui.wSel && !(e.target.closest && e.target.closest('button, a'))) {
    e.preventDefault();
    ACTIONS.preview(ui.wSel, virt && virt.nodo(ui.wSel));
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- fichas y lista: solo lo que se ve
let virt = null;
function fichaWeb(p) {
  const s = sale(p);
  const f = fechasDe(p);
  const cv = miniUrl(p); // la miniatura basta para el tamaño de la ficha: la portada entera gasta el triple
  return `<div class="cover" data-act="preview">
      ${cv ? `<img src="${cv}" alt="" draggable="false" decoding="async">` : `<div class="cover-ph">${esc(p.name)}<small>${p.hasFiles ? 'Preparando portada…' : 'Sin archivos todavía'}</small></div>`}
      ${p.building ? '<span class="tag-build">En construcción</span>' : ''}
      ${p.hasFiles ? `<button class="cover-play" data-act="preview">${icon('play')}Vista previa</button>` : ''}
    </div>
    <div class="card-body">
      <div class="etqs">${etapaChip(p)}${vbEtiqueta(p)}${p.price ? `<span class="etq suave">${esc(p.price)}</span>` : ''}</div>
      <h2 title="${esc(p.name)}">${esc(p.name)}</h2>
      <p class="client">${esc([s.sector, s.pueblo].filter(Boolean).join(' · ') || p.client || ' ')}</p>
      <p class="desc" title="${esc([p.client, p.description].filter(Boolean).join(' — '))}">${esc(p.description || p.client || '')}</p>
      <p class="meta">${V.movil ? '' : origenWeb(p)}<span>Versión: ${esc(fmtWhen(p.filesUpdatedAt))}</span>${etapaDe(p) === 'vendida' ? `<span>Vendida ${esc(hace(f.vendida || p.statusAt))}</span>` : f.enviada ? `<span>Enviada ${esc(hace(f.enviada))}</span>` : ''}</p>
      <div class="card-actions">
        <button class="btn small primary grow" data-act="preview" ${p.hasFiles ? '' : 'disabled'}>${icon('eye')}Vista previa</button>
        <button class="btn small" data-act="venta" title="Datos de venta: contacto, mensaje, etapa…">${icon('tag')}Venta</button>
        <button class="btn small icon ghost" data-act="mejora-pedir" ${p.hasFiles ? '' : 'disabled'} title="Pedir mejoras: apunta qué hay que cambiar en esta web" aria-label="Pedir mejoras">${icon('wand')}</button>
        ${V.movil ? '' : `<button class="btn small icon ghost" data-act="zip" ${p.hasFiles ? '' : 'disabled'} title="Descargar ZIP (se guarda en Descargas)" aria-label="Descargar ZIP">${icon('download')}</button>`}
        <button class="btn small icon ghost" data-act="more" title="Más">${icon('more')}</button>
      </div>
    </div>`;
}
const COLUMNAS_W = [
  ['Web', 'nombre'],
  ['Etapa', ''],
  ['Sector', ''],
  ['Zona', ''],
  ['Contacto', ''],
  ['Prob.', 'probabilidad'],
  ['Enviada', 'enviada'],
  ['Importe', 'importe'],
  ['Versión', 'reciente'],
  ['', ''],
];
function filaWeb(p) {
  const s = sale(p);
  const f = fechasDe(p);
  const tel = s.telefono || s.whatsapp;
  return `<span class="lw">${miniCover(p)}<span><button class="nombre" data-act="venta" title="Datos de venta">${esc(p.name)}</button><small>${esc(clienteDe(p))}</small></span></span>
    <span>${etapaChip(p)}</span>
    <span class="corta">${esc(sectorDe(p) || '—')}</span>
    <span class="corta">${esc([s.pueblo, s.zona].filter(Boolean).join(' · ') || '—')}</span>
    <span class="corta">${canalDe(p) ? icon(CANAL_ICON[canalDe(p)]) : ''}${esc((VIA_DATO[canalDe(p)] && VIA_DATO[canalDe(p)](p)) || (tel && telBonito(tel)) || '—')}</span>
    <span class="num">${esc(pct(s.prob) || '—')}</span>
    <span class="num">${esc(fmtDia(f.enviada) || '—')}</span>
    <span class="num">${s.importe != null ? esc(fmtEuros(s.importe)) : '—'}</span>
    <span class="num">${esc(fmtDia(p.filesUpdatedAt) || '—')}</span>
    <span class="lw-acc"><button class="btn small icon ghost" data-act="preview" ${p.hasFiles ? '' : 'disabled'} title="Vista previa">${icon('eye')}</button><button class="btn small icon ghost" data-act="more" title="Más">${icon('more')}</button></span>`;
}
function pintaVirtual(modo, lista) {
  const caja = $('#w-cuerpo');
  if (!virt || virt.modo !== modo || !caja.contains(virt.el)) {
    caja._html = null;
    caja.innerHTML = modo === 'lista' ? `<div class="lista-cab" id="w-lcab"></div><div class="virtual lista" id="w-v"></div>` : '<div class="virtual grid" id="w-v"></div>';
    virt = Virtual($('#w-v'), modo);
  }
  if (modo === 'lista')
    trozo(
      '#w-lcab',
      COLUMNAS_W.map(([l, o]) => (o ? `<button data-act="w-orden" data-o="${o}" class="${fw.orden === o ? 'on' : ''}">${l}${fw.orden === o ? icon('chev') : ''}</button>` : `<span>${l}</span>`)).join('')
    );
  virt.datos(lista.map((p) => p.id));
}
// Rejilla virtual: crea solo las filas que caben en pantalla (y una de margen) y reutiliza lo ya hecho.
function Virtual(el, modo) {
  const nodos = new Map();
  let ids = [];
  let cols = 1;
  let alto = 0;
  let an = 0;
  let pend = 0;
  const HUECO = modo === 'lista' ? 0 : 20;
  const cuerpo = modo === 'lista' ? (V.movil ? 76 : 58) : V.movil ? 216 : 230;
  const mide = () => {
    const w = el.clientWidth;
    cols = modo === 'lista' ? 1 : Math.max(1, Math.floor((w + HUECO) / (286 + HUECO)));
    an = (w - HUECO * (cols - 1)) / cols;
    alto = (modo === 'lista' ? 0 : an / 1.6) + cuerpo + HUECO;
    el.style.height = Math.ceil(ids.length / cols) * alto + 'px';
  };
  function pinta(todo) {
    pend = 0;
    if (!el.isConnected) return fin();
    const dentro = el.getBoundingClientRect().top - main.getBoundingClientRect().top;
    const f0 = Math.max(0, Math.floor(-dentro / alto) - 1);
    const f1 = Math.ceil((main.clientHeight - dentro) / alto) + 1;
    const ver = new Map();
    for (let i = f0 * cols; i < Math.min(ids.length, f1 * cols); i++) ver.set(ids[i], i);
    for (const [id, n] of nodos)
      if (!ver.has(id)) {
        n.remove();
        nodos.delete(id);
      }
    const entra = lona.classList.contains('entra');
    for (const [id, i] of ver) {
      const p = proj(id);
      if (!p) continue;
      let n = nodos.get(id);
      const nuevo = !n;
      if (nuevo) {
        n = document.createElement('article');
        n.dataset.id = id;
        nodos.set(id, n);
        if (entra) n.style.setProperty('--i', Math.min(14, i));
      }
      if (nuevo || todo) trozo(n, modo === 'lista' ? filaWeb(p) : fichaWeb(p));
      n.className = (modo === 'lista' ? 'fila-w' : 'card') + (ui.wSel === id ? ' sel' : '');
      n.style.width = an + 'px';
      n.style.translate = `${(i % cols) * (an + HUECO)}px ${Math.floor(i / cols) * alto}px`;
      if (nuevo) el.appendChild(n);
    }
  }
  const alDesplazar = () => {
    if (!pend) pend = requestAnimationFrame(() => pinta(false));
  };
  const ro = new ResizeObserver(() => {
    mide();
    pinta(false);
  });
  const fin = () => {
    main.removeEventListener('scroll', alDesplazar);
    ro.disconnect();
  };
  main.addEventListener('scroll', alDesplazar, { passive: true });
  ro.observe(el);
  // Las fichas se inclinan un poco hacia el ratón.
  if (modo === 'fichas' && !quieto.matches) {
    let ult = null;
    el.addEventListener('pointermove', (e) => {
      const c = e.target.closest('.card');
      if (ult && ult !== c) ult.style.removeProperty('--gx'), ult.style.removeProperty('--gy');
      ult = c;
      if (!c) return;
      const r = c.getBoundingClientRect();
      c.style.setProperty('--gy', (((e.clientX - r.left) / r.width - 0.5) * 7).toFixed(2) + 'deg');
      c.style.setProperty('--gx', ((0.5 - (e.clientY - r.top) / r.height) * 4).toFixed(2) + 'deg');
    });
    el.addEventListener('pointerleave', () => {
      if (ult) ult.style.removeProperty('--gx'), ult.style.removeProperty('--gy');
      ult = null;
    });
  }
  return {
    el,
    modo,
    get cols() {
      return cols;
    },
    pinta,
    nodo: (id) => nodos.get(id),
    datos(l) {
      const otras = l.join() !== ids.join();
      ids = l;
      mide();
      if (otras && main.scrollTop > el.offsetTop && !ui.animate && document.activeElement === $('#q')) main.scrollTop = 0;
      pinta(true);
    },
    muestra(id) {
      const i = ids.indexOf(id);
      if (i < 0) return;
      const y = el.offsetTop + Math.floor(i / cols) * alto;
      if (y < main.scrollTop + 150) main.scrollTop = y - 150;
      else if (y + alto > main.scrollTop + main.clientHeight) main.scrollTop = y + alto - main.clientHeight + 20;
      pinta(true);
    },
  };
}

const WEBS_ACTIONS = {
  'w-modo': (_id, b) => {
    store.set('websModo', (ui.wModo = b.dataset.m));
    ui.animate = true;
    main.scrollTop = 0;
    render();
  },
  'w-etapa': (_id, b) => {
    fw.etapa = b.dataset.e;
    ui.wAlInicio = true;
    pintaWebs();
  },
  'w-filtro': (_id, b) => menuFiltro(b.dataset.f, b),
  'w-orden': (_id, b) => {
    fw.orden = b.dataset.o;
    pintaWebs();
  },
  'w-limpia': () => {
    limpiaFiltros();
    const q = $('#q');
    if (q) q.value = '';
    ui.wAlInicio = true;
    pintaWebs();
  },
  'w-salta': (_id, b) => Escena.irA(+b.dataset.a),
  'w-mueve': (_id, b) => mueveWeb(+b.dataset.n),
  'w-cierra': () => eligeWeb(null),
};
