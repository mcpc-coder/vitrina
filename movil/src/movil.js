'use strict';
// Lo que en el móvil se hace de otra manera que en Windows. Se carga el último y cambia solo esas piezas;
// todo lo demás (pantallas, reglas y textos) es el código del escritorio.

const CON_DEDO = matchMedia('(pointer: coarse)').matches;
// El iPad dice que es un Mac: se le reconoce por la pantalla táctil.
const esIpad = /iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const APARATO = esIpad ? 'iPad' : 'móvil';
// Tableta: barra al lado y más columnas. Se mira la pantalla entera para que el teclado no la cambie, y el
// ancho de la ventana para que, compartiendo pantalla con otra app, se vea como en un móvil.
function ponForma() {
  const t = innerWidth >= 700 && Math.min(screen.width, screen.height) >= 600;
  const a = t && innerWidth >= 1000;
  if (ui.tableta === t && ui.ancha === a) return false;
  ui.tableta = t;
  ui.ancha = a;
  document.documentElement.classList.toggle('tableta', t);
  document.documentElement.classList.toggle('ancha', a);
  return true;
}
ponForma();
addEventListener('resize', () => {
  if (!ponForma() || !S.listo) return;
  pintaMarco();
  if (ui.view === 'preview') return; // la vista previa se encaja sola, sin volver a cargar la web
  const y = main.scrollTop;
  render();
  main.scrollTop = y;
});
// Los archivos elegidos en el móvil: se abre su selector y se devuelven.
function elige({ acepta = '', varios = false } = {}) {
  return new Promise((ok) => {
    const i = document.createElement('input');
    i.type = 'file';
    if (acepta) i.accept = acepta;
    i.multiple = varios;
    i.style.display = 'none';
    document.body.appendChild(i);
    const fin = (l) => {
      i.remove();
      ok(l);
    };
    i.onchange = () => fin([...i.files]);
    i.oncancel = () => fin([]);
    i.click();
  });
}
const ZIP_O_WEB = '.zip,.html,.htm,application/zip,text/html';
const ZIP_O_JSON = '.zip,.json,.txt,application/zip,application/json,text/plain';

// ---------------------------------------------------------------- sacar un archivo: compartir o guardar
// El botón de compartir solo funciona recién pulsado, así que primero se prepara y luego se enseña esta hoja.
function entregar({ nombre, blob, size }, { titulo, texto = '', hecho = null, archivos = null }) {
  const files = archivos || [new File([blob], nombre, { type: blob.type || 'application/zip' })];
  let puede = false;
  try {
    puede = !!navigator.canShare && navigator.canShare({ files });
  } catch {}
  modal({
    title: titulo,
    sub: `${esc(nombre)} · ${esc(fmtSize(size || blob.size))}`,
    clase: 'entrega',
    foco: false,
    body: `${texto ? `<p class="hint">${texto}</p>` : ''}
      <div class="apila">
        ${puede ? `<button class="btn primary grande" data-comparte>${icon('subir')}Compartir…</button>` : ''}
        <a class="btn grande ${puede ? '' : 'primary'}" data-guarda download="${esc(nombre)}">${icon('download')}Guardar en el ${APARATO}</a>
      </div>
      ${puede ? '' : '<p class="hint">Este navegador no deja compartir este tipo de archivo: guárdalo y lo tendrás en Descargas.</p>'}`,
    foot: '<button class="btn ghost" data-x>Cerrar</button>',
    onMount(el, close) {
      const u = URL.createObjectURL(blob);
      const a = $('[data-guarda]', el);
      a.href = u;
      const listo = (msg) => {
        close();
        if (hecho) hecho();
        toast(msg, 'ok');
      };
      a.onclick = () => {
        setTimeout(() => {
          listo('Guardado en Descargas.');
          setTimeout(() => URL.revokeObjectURL(u), 60000);
        }, 300);
      };
      const c = $('[data-comparte]', el);
      if (c)
        c.onclick = async () => {
          try {
            await navigator.share({ files, title: nombre });
            listo('Compartido.');
          } catch (e) {
            if (e.name !== 'AbortError') toast(`El ${APARATO} no ha dejado compartirlo. Usa «Guardar en el ${APARATO}».`, 'error', { ms: 7000 });
          }
        };
      $('[data-x]', el).onclick = close;
    },
  });
}
ICONS.subir = sv('<path d="M12 15V4M7.5 8L12 3.5 16.5 8"/><path d="M6 11H5a1 1 0 0 0-1 1v7.5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V12a1 1 0 0 0-1-1h-1"/>');

doZip = async function (id) {
  const p = proj(id);
  const t = toast(`Preparando el ZIP de ${p.name}…`, 'work', { ms: 0 });
  try {
    const r = await V.call('project:zip', id);
    t.close();
    entregar(r, { titulo: 'ZIP listo', texto: `Para publicarla: súbelo a Cloudflare con el nombre <b>${esc(p.proyecto || p.slug)}</b> y luego pega aquí la dirección que te dé.` });
  } catch (e) {
    t.close();
    toast(e.message, 'error', { ms: 7000 });
  }
};
saveImage = (id) =>
  run(async () => {
    const r = await V.call('content:save', id);
    entregar(r, { titulo: /mp4$/.test(r.nombre) ? 'Vídeo listo' : 'Imagen lista' });
  });
contentUrl = (name, stamp, ext = 'png') => V.rutaImg(S.content.dir, `${name}.${ext}`, stamp);

// Al abrir una ventana se quitan los avisos de antes, que la taparían. Lo último se deshace también desde «Más».
const modalPC = modal;
modal = function (o) {
  $$('#toasts .toast:not(.work):not(.error)').forEach((t) => t.remove());
  // Sin saltar al primer campo: en el móvil sacaría el teclado y taparía lo que hay que leer.
  return modalPC(/buscador/.test(o.clase || '') ? o : { ...o, foco: false });
};

// ---------------------------------------------------------------- menús: hojas que suben desde abajo
const menuPC = openMenu;
const cierraMenuPC = closeMenu;
let velo = null;
closeMenu = function () {
  if (velo) {
    const v = velo;
    velo = null;
    v.classList.add('fuera');
    setTimeout(() => v.remove(), 260); // se queda un momento para tragarse la pulsación de fuera
  }
  cierraMenuPC();
};
openMenu = function (ancla, items) {
  const l = items
    .filter((x) => x && x.label !== 'Quitar de Cloudflare…')
    .map((x) => (x.label === 'Guardar ZIP como…' ? { ...x, label: 'Sacar el ZIP…' } : x));
  const suelto = !ancla || !ancla.getBoundingClientRect || ancla === main;
  menuPC(suelto ? main : ancla, l);
  if (ui.tableta && !suelto) {
    // Con sitio de sobra, el menú sale junto a lo que se ha pulsado.
    const r = ancla.getBoundingClientRect();
    openMenuEl.classList.add('junto');
    const an = openMenuEl.offsetWidth;
    const al = openMenuEl.offsetHeight;
    const x = r.left + an > innerWidth - 12 ? r.right - an : r.left;
    const y = r.bottom + 6 + al > innerHeight - 12 ? r.top - al - 6 : r.bottom + 6;
    openMenuEl.style.left = Math.max(12, Math.min(x, innerWidth - an - 12)) + 'px';
    openMenuEl.style.top = Math.max(12, Math.min(y, innerHeight - al - 12)) + 'px';
  } else openMenuEl.removeAttribute('style');
  velo = document.createElement('div');
  velo.className = 'menu-velo' + (ui.tableta && !suelto ? ' claro' : '');
  velo.onclick = closeMenu;
  document.body.insertBefore(velo, openMenuEl);
};
webMenu = function (id, ancla) {
  const p = proj(id);
  openMenu(ancla, [
    { icon: 'tag', label: 'Datos de venta…', fn: () => ventaModal(id) },
    sale(p).url && { icon: 'globe', label: 'Abrir en el navegador', fn: () => run(() => V.call('project:openBrowser', id)) },
    p.hasFiles && !p.soloUrl && { icon: 'zip', label: 'Sacar el ZIP…', fn: () => doZip(id) },
    p.hasFiles && { icon: 'wand', label: 'Pedir mejoras…', fn: () => mejoraModal(id) },
    vbDe(p).aprobada && { icon: 'close', label: 'Quitar el visto bueno', fn: () => quitarVistoBueno(id) },
    { sep: true },
    { icon: 'refresh', label: p.soloUrl || !p.hasFiles ? 'Poner sus archivos…' : 'Cambiar sus archivos…', fn: () => cambiaArchivos(id) },
    { icon: 'camera', label: 'Poner una captura de portada…', fn: () => ponPortada(id) },
    { icon: 'edit', label: 'Editar datos…', fn: () => webModal(p) },
    { icon: p.building ? 'check' : 'wand', label: p.building ? 'Marcar como terminada' : 'Marcar en construcción', fn: () => run(() => V.call('project:update', id, { building: !p.building })) },
    { sep: true },
    { icon: 'trash', label: 'Quitar de VITRINA…', danger: true, fn: () => deleteWeb(id) },
  ]);
};
async function cambiaArchivos(id) {
  const p = proj(id);
  const [f] = await elige({ acepta: ZIP_O_WEB });
  if (!f) return;
  const t = toast('Leyendo la web…', 'work', { ms: 0 });
  await run(async () => {
    await V.call('project:replace', id, { type: 'zip', file: f });
    toast(`${p.name}: versión nueva puesta.${vbDe(proj(id)).revisar ? ' Mírala y dale el visto bueno.' : ''}`, 'ok');
  });
  t.close();
}
async function ponPortada(id) {
  const [f] = await elige({ acepta: 'image/*' });
  if (!f) return;
  await run(async () => {
    await V.call('project:portada', id, f);
    toast('Portada puesta.', 'ok');
  });
}
deleteWeb = async function (id) {
  const p = proj(id);
  const ok = await confirmModal({ title: 'Quitar ' + p.name, text: `Se borra de este ${APARATO}: la web, sus datos de venta y sus notas. No se puede deshacer. Si está publicada, sigue publicada.`, ok: 'Quitar', danger: true });
  if (!ok) return;
  if (ui.view === 'preview' && ui.pvId === id) go(vistaVolver());
  while (modals.length) modals[modals.length - 1]();
  await run(async () => {
    await V.call('project:delete', id);
    toast(`${p.name} quitada.`, 'ok');
  });
};

// ---------------------------------------------------------------- añadir o editar una web
webModal = function (p = null) {
  const ed = !!p;
  const f = p || { name: '', client: '', description: '', building: false, price: '', notes: '', slug: '' };
  let tipo = 'zip';
  let file = null;
  modal({
    title: ed ? 'Editar web' : 'Añadir web',
    foco: false,
    body: `
      ${
        ed
          ? ''
          : `<div class="choice" id="src">
        <button type="button" data-src="zip" class="on"><b>${icon('zip')}Con sus archivos</b>Un ZIP o un index.html que tengas en el ${APARATO}.</button>
        <button type="button" data-src="nada"><b>${icon('edit')}A mano</b>Solo nombre, teléfono y su dirección si ya está publicada.</button>
      </div>
      <button type="button" class="picked elige" id="picked">${icon('download')}<span>Elegir el ZIP o el index.html</span></button>`
      }
      <label class="field"><span>Nombre</span><input data-f="name" value="${esc(f.name)}" placeholder="Nombre del negocio" autocomplete="off"></label>
      ${
        ed
          ? ''
          : `<label class="field"><span>Teléfono</span><input data-v="telefono" type="tel" placeholder="612 34 56 78" autocomplete="off"></label>
      <label class="field"><span>Dirección de la web <em>(si ya está publicada)</em></span><input data-v="url" type="url" inputmode="url" placeholder="https://…" spellcheck="false" autocapitalize="off" autocomplete="off"></label>
      <label class="field"><span>Pueblo</span><input data-v="pueblo" list="w-pueblos" placeholder="Madrid" autocomplete="off"><datalist id="w-pueblos">${PUEBLOS.map((x) => `<option value="${x}">`).join('')}</datalist></label>`
      }
      ${ed ? '' : '<details class="mas-campos"><summary>Más datos</summary>'}
      <label class="field"><span>Cliente</span><input data-f="client" value="${esc(f.client)}" placeholder="Para quién es"></label>
      <label class="field"><span>Descripción</span><textarea data-f="description" rows="3" placeholder="De qué va, qué la hace especial">${esc(f.description)}</textarea></label>
      <label class="field"><span>Precio</span><input data-f="price" value="${esc(f.price)}" placeholder="Ej.: 1.200 €"></label>
      ${ed ? `<label class="field"><span>Nombre para Cloudflare y el ZIP</span><input data-f="slug" value="${esc(f.slug)}" spellcheck="false" autocapitalize="off"></label>` : ''}
      <label class="field"><span>Notas</span><textarea data-f="notes" rows="3" placeholder="Qué falta, qué hay que confirmar…">${esc(f.notes)}</textarea></label>
      <label class="toggle"><input type="checkbox" data-f="building" ${f.building ? 'checked' : ''}><i></i>En construcción</label>
      ${ed ? '' : '</details>'}`,
    foot: `<button class="btn ghost" data-cancel>Cancelar</button><button class="btn primary" data-save>${ed ? 'Guardar' : 'Añadir web'}</button>`,
    onMount(el, close) {
      const val = (k) => {
        const i = $(`[data-f="${k}"]`, el);
        return i.type === 'checkbox' ? i.checked : i.value.trim();
      };
      const pk = $('#picked', el);
      if (pk)
        pk.onclick = async () => {
          const [x] = await elige({ acepta: ZIP_O_WEB });
          if (!x) return;
          file = x;
          $('span:last-child', pk).textContent = `${x.name} · ${fmtSize(x.size)}`;
          pk.classList.add('puesto');
          const n = $('[data-f="name"]', el);
          if (!n.value.trim()) {
            const t = x.name.replace(/\.(zip|html?)$/i, '').replace(/[-_ ]?web$/i, '').replace(/[-_]+/g, ' ').trim();
            if (t && t !== 'index') n.value = t.charAt(0).toUpperCase() + t.slice(1);
          }
        };
      $$('#src button', el).forEach(
        (b) =>
          (b.onclick = () => {
            tipo = b.dataset.src;
            $$('#src button', el).forEach((x) => x.classList.toggle('on', x === b));
            pk.hidden = tipo === 'nada';
          })
      );
      $('[data-cancel]', el).onclick = close;
      $('[data-save]', el).onclick = async () => {
        const x = { name: val('name'), client: val('client'), description: val('description'), building: val('building'), price: val('price'), notes: val('notes') };
        if (!x.name) {
          $('[data-f="name"]', el).focus();
          return toast('Ponle un nombre a la web.', 'error');
        }
        if (ed) {
          x.slug = val('slug');
          close();
          return run(() => V.call('project:update', p.id, x));
        }
        if (tipo === 'zip' && !file) return toast('Elige el ZIP o el index.html de la web, o pulsa «A mano».', 'error');
        const v = (k) => $(`[data-v="${k}"]`, el).value.trim();
        const url = v('url');
        if (url && !esUrl(url)) return toast('Esa dirección no parece una página web.', 'error');
        const d = v('telefono').replace(/\D/g, '').replace(/^0034|^34(?=\d{9}$)/, '');
        if (v('telefono') && d.length < 9) return toast('A ese teléfono le faltan cifras.', 'error');
        const movil = /^[67]\d{8}$/.test(d);
        const venta = { url, pueblo: v('pueblo'), telefono: v('telefono'), ...(movil ? { whatsapp: '34' + d, tipoTelefono: 'movil', canal: 'whatsapp' } : /^[89]\d{8}$/.test(d) ? { tipoTelefono: 'fijo', canal: 'llamada' } : {}) };
        const btn = $('[data-save]', el);
        btn.disabled = true;
        btn.textContent = 'Añadiendo…';
        try {
          await V.call('project:create', x, { type: tipo, file }, venta);
          close();
          limpiaFiltros();
          go('webs');
          toast(`${x.name} añadida.`, 'ok');
        } catch (e) {
          btn.disabled = false;
          btn.textContent = 'Añadir web';
          toast(e.message, 'error', { ms: 7000 });
        }
      };
    },
  });
};
convertModal = function (id) {
  const i = idea(id);
  modal({
    title: 'Convertir en web',
    sub: `«${esc(i.title)}» pasará a Webs como <b>Por revisar</b> y en construcción.`,
    foco: false,
    body: `<div class="choice" id="cv">
        <button type="button" data-src="template"><b>${icon('doc')}Empezar con plantilla</b>Crea una página inicial con el título y la idea. Luego la cambias por la buena.</button>
        <button type="button" data-src="zip"><b>${icon('zip')}Ya tengo la web</b>Elige su ZIP o su index.html.</button>
      </div>
      <div class="sect">Encargo listo para pedírsela a Claude</div>
      <div class="brief">${esc(briefFor(i))}</div>`,
    foot: `<button class="btn ghost" data-cancel>Cancelar</button><button class="btn primary" data-copy>${icon('copy')}Copiar encargo</button>`,
    onMount(el, close) {
      $('[data-cancel]', el).onclick = close;
      $('[data-copy]', el).onclick = () => run(() => copy(briefFor(i), 'Encargo copiado. Pégalo en Claude para que empiece la web.'));
      $$('#cv button', el).forEach(
        (b) =>
          (b.onclick = async () => {
            const type = b.dataset.src;
            let file = null;
            if (type === 'zip') {
              [file] = await elige({ acepta: ZIP_O_WEB });
              if (!file) return;
            }
            close();
            await run(async () => {
              await V.call('idea:convert', id, { type, file });
              limpiaFiltros();
              go('webs');
              toast(`«${i.title}» ya está en Webs.`, 'ok');
            });
          })
      );
    },
  });
};

// ---------------------------------------------------------------- escribir: la otra app se abre en la misma pulsación
let bloqueada = '';
V.on('bloqueada', (url) => {
  bloqueada = url;
  modal({
    title: 'Ábrelo desde aquí',
    sub: `El ${APARATO} no ha dejado abrirlo solo.`,
    foco: false,
    clase: 'entrega',
    body: `<div class="apila"><a class="btn primary grande" target="_blank" rel="noopener" href="${esc(url)}">${icon('globe')}Abrir</a></div><p class="hint">Si era para enviar un mensaje, al volver pulsa «Marcar enviada».</p>`,
    foot: '<button class="btn ghost" data-x>Cerrar</button>',
    onMount(el, close) {
      $('[data-x]', el).onclick = close;
      $('a', el).addEventListener('click', () => setTimeout(close, 400));
    },
  });
});
const escribirMovil = (via, solo, aviso) => async (id, b) => {
  const x = tarjetaDe(b);
  const text = textoDe(x);
  bloqueada = '';
  const abre = V.call('sale:open', id, via, text); // lo primero: si se espera a algo, el móvil no deja abrir la app
  b.disabled = true;
  try {
    await abre;
    await guardarMensaje(id, x.kind, text);
    if (sale(proj(id)).canal !== via) await V.call('sale:update', id, { canal: via });
    if (bloqueada) return;
    if (solo && S.settings && S.settings.autoEnviada) await marcarEnviada(id, x.kind, { via });
    else toast(aviso, solo ? 'info' : 'ok', { ms: 9000 });
  } catch (e) {
    toast(e.message, 'error', { ms: 7000 });
  } finally {
    b.disabled = false;
  }
};
Object.assign(ACTIONS, {
  wa: escribirMovil('whatsapp', true, 'WhatsApp abierto. Cuando lo mandes, pulsa «Marcar enviada».'),
  correo: escribirMovil('correo', true, 'Correo abierto. Cuando lo mandes, pulsa «Marcar enviada».'),
  ig: escribirMovil('instagram', false, 'Mensaje copiado. Pégalo en su Instagram y vuelve a «Marcar enviada».'),
  fb: escribirMovil('facebook', false, 'Mensaje copiado. Pégalo en su Facebook y vuelve a «Marcar enviada».'),
  'buzon-open': () => traerModal(),
  // El nombre se copia y se ve qué hay que hacer con él.
  'mejora-hecha': (_id, b) => {
    const m = mejoraDe(b);
    if (m) run(() => V.call('mejora:hecha', m.id, !m.respuesta));
  },
  'mejora-carpeta': (_id, b) => {
    const m = mejoraDe(b);
    if (m) copiaEncargo([m]);
  },
  'mejoras-palabra': () => copiaEncargo((S.mejoras || []).filter((m) => m.pendiente)),
});

// ---------------------------------------------------------------- mejoras: el encargo, listo para pegárselo a Claude
function encargoDe(l) {
  const g = new Map();
  for (const m of [...l].reverse()) {
    const p = webDeMejora(m);
    const k = m.alcance === 'todas' ? 'Todas mis webs' : (p && p.name) || (m.web && m.web.nombre) || 'Web';
    if (!g.has(k)) g.set(k, { p: m.alcance === 'todas' ? null : p, l: [] });
    g.get(k).l.push(m);
  }
  const t = [...g].map(([n, { p, l: ms }]) =>
    [`${n}${p && sale(p).url ? ` (${sale(p).url})` : ''}:`, ...ms.map((m, i) => `${i + 1}. ${m.texto || 'Lo que se ve en las capturas.'}${m.imagenes.length ? ` (${plural(m.imagenes.length, 'captura adjunta', 'capturas adjuntas')})` : ''}`)].join('\n')
  );
  return ['Quiero estos cambios en mis páginas web. Haz solo lo que pido y no te inventes ningún dato del negocio.', ...t, 'Te adjunto la web en un ZIP. Cuando termines, devuélveme otro ZIP con el index.html en la raíz.'].join('\n\n');
}
async function copiaEncargo(l) {
  if (!l.length) return toast('No hay ninguna mejora pendiente.');
  const texto = encargoDe(l);
  const p = l.length === 1 && webDeMejora(l[0]);
  const imgs = l.flatMap((m) => m.imagenes);
  await run(async () => {
    await copy(texto, 'Encargo copiado. Pégalo en el chat de Claude.');
    if (!imgs.length && !(p && p.hasFiles && !p.soloUrl)) return;
    modal({
      title: 'Encargo copiado',
      sub: 'Pégalo en Claude y adjunta también:',
      foco: false,
      clase: 'entrega',
      body: `<div class="apila">${p && p.hasFiles && !p.soloUrl ? `<button class="btn grande" data-zip>${icon('zip')}El ZIP de la web</button>` : ''}${imgs.length ? `<button class="btn grande" data-img>${icon('image')}${plural(imgs.length, 'captura', 'capturas')}</button>` : ''}</div><div class="brief">${esc(texto)}</div>`,
      foot: '<button class="btn primary" data-x>Hecho</button>',
      onMount(el, close) {
        $('[data-x]', el).onclick = close;
        const z = $('[data-zip]', el);
        if (z) z.onclick = () => doZip(p.id);
        const im = $('[data-img]', el);
        if (im)
          im.onclick = () =>
            run(async () => {
              const r = (await Promise.all(l.filter((m) => m.imagenes.length).map((m) => V.call('mejora:imagenes', m.id)))).flat();
              const files = r.map((x, i) => new File([x.blob], `captura-${i + 1}.${x.nombre.split('.').pop()}`, { type: x.blob.type }));
              if (r.length === 1 || (navigator.canShare && navigator.canShare({ files }))) entregar({ ...r[0], nombre: r.length === 1 ? files[0].name : plural(r.length, 'captura', 'capturas'), size: r.reduce((a, x) => a + x.size, 0) }, { titulo: 'Capturas', archivos: files });
              else r.forEach((x, i) => entregar({ ...x, nombre: files[i].name }, { titulo: `Captura ${i + 1} de ${r.length}` }));
            });
      },
    });
  });
}

// ---------------------------------------------------------------- vista previa
delete PV_MODOS.ambos;
if (store.get('pvModoMovil', '') !== 'puesto') {
  store.set('pvMode', ui.tableta ? 'tablet' : 'movil');
  store.set('pvModoMovil', 'puesto');
}
emula = () => Promise.resolve();
nuevoEquipo = function (dev) {
  const pv = ui.pv;
  const el = document.createElement('div');
  el.className = 'pv-hueco';
  el.innerHTML = '<div class="pv-equipo"><div class="pv-pantalla"></div></div>';
  const caja = $('.pv-pantalla', el);
  const x = { dev, el, lista: true, cargada: false, pagina: 'index.html', vivo: () => ui.pv === pv && pv.panes.includes(x) };
  let turno = 0;
  const carga = async () => {
    const n = ++turno;
    const p = proj(pv.id);
    if (!p) return;
    const vale = () => n === turno && x.vivo() && pv.id === p.id;
    x.cargada = false;
    const l = $('#pv-loading');
    if (l) l.classList.add('on');
    const lista = (stamp) => {
      if (!vale()) return;
      x.cargada = true;
      if (x.pagina === 'index.html') V.call('vista:cargada', p.id, stamp).catch(() => {});
      const q = $('#pv-loading');
      if (q) q.classList.remove('on');
      previaLista();
    };
    try {
      if (p.soloUrl) {
        if (!navigator.onLine) throw new Error('Esta web solo tiene su dirección: para verla hace falta internet.');
        const u = new URL(sale(p).url);
        if (u.protocol !== 'https:') throw new Error('Esa dirección no es segura (http). Ábrela en el navegador desde «Más».');
        const f = document.createElement('iframe');
        // Es otra página de internet: se queda en su sitio y no puede mover ni leer la app.
        f.setAttribute('sandbox', 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox' + (u.origin === location.origin ? '' : ' allow-same-origin'));
        f.referrerPolicy = 'no-referrer';
        const stamp = p.filesUpdatedAt || 0;
        f.onload = () => lista(stamp);
        f.src = u.href;
        caja.replaceChildren(f);
        return;
      }
      const r = await V.call('vista:pagina', p.id, x.pagina);
      if (!vale()) return;
      let f = $('iframe[data-visor]', caja);
      if (!f) {
        f = document.createElement('iframe');
        f.dataset.visor = '1';
        const ya = new Promise((ok) => (f.onload = ok));
        f.src = 'visor.html';
        caja.replaceChildren(f);
        await ya;
      }
      if (!vale() || !f.contentWindow) return;
      f.contentWindow.mostrar(r.html, {
        alCargar: () => lista(r.stamp),
        alNavegar: (pag) => {
          const k = pag.replace(/^\.?\//, '').toLowerCase() || 'index.html';
          const d = r.paginas.includes(k) ? k : r.paginas.includes(k.replace(/\/$/, '') + '/index.html') ? k.replace(/\/$/, '') + '/index.html' : r.paginas.includes(k + '.html') ? k + '.html' : '';
          if (!d) return toast('Esa página no está en los archivos de esta web.');
          x.pagina = d;
          carga();
        },
      });
    } catch (e) {
      if (!vale()) return;
      caja.innerHTML = `<div class="pv-fallo"><p>${esc(e.message)}</p></div>`;
      const q = $('#pv-loading');
      if (q) q.classList.remove('on');
      $('#pv-velo').classList.remove('on');
      $('.previa').classList.add('lista');
    }
  };
  x.wv = {
    loadURL: () => {
      x.pagina = 'index.html';
      return carga();
    },
    reload: () => {
      x.pagina = 'index.html';
      return carga();
    },
  };
  setTimeout(carga, 0);
  return x;
};
encajaPrevia = function () {
  const st = $('#pv-stage');
  if (!st || !ui.pv || !ui.pv.panes[0]) return;
  const modo = pvModo();
  st.dataset.modo = modo;
  const W = st.clientWidth;
  const H = st.clientHeight;
  if (!W || !H) return;
  const w = { movil: Math.min(W, 430), tablet: 820, desktop: PC }[modo];
  const s = Math.min(1, W / w);
  const x = ui.pv.panes[0];
  const eq = $('.pv-equipo', x.el);
  eq.className = 'pv-equipo pc';
  const pa = $('.pv-pantalla', x.el);
  pa.style.width = w + 'px';
  pa.style.height = Math.round(H / s) + 'px';
  eq.style.transform = s < 1 ? `scale(${s})` : '';
  x.el.style.width = Math.round(w * s) + 'px';
  x.el.style.height = H + 'px';
  $('#pv-info').textContent = '';
};
const barraPreviaPC = barraPrevia;
barraPrevia = function () {
  barraPreviaPC();
  const p = proj(ui.pvId);
  const s = $('.previa');
  if (!p || !s) return;
  // De una web que solo tiene dirección: siempre a mano, por si no se deja ver aquí dentro.
  let a = $('.pv-fuera', s);
  if (p.soloUrl && !a) $('#pv-stage').insertAdjacentHTML('beforebegin', `<button class="pv-fuera" data-act="pv-browser">${icon('globe')}<span>¿No se ve bien? Abrir en el navegador</span></button>`);
  else if (!p.soloUrl && a) a.remove();
};
Object.assign(ACTIONS, {
  'pv-cover': (id) => ponPortada(id),
  'pv-browser': (id) => run(() => V.call('project:openBrowser', id)),
  'pv-mas': (id, b) => {
    const p = proj(id);
    openMenu(b, [
      { icon: 'refresh', label: 'Recargar', fn: () => pvReload() },
      { icon: 'nota', label: 'Apuntar una nota…', fn: () => ventaModal(id, 'nota') },
      p.faltas && { icon: 'wand', label: 'Qué le falta', fn: () => ACTIONS['pv-falta'](id) },
      { sep: true },
      ...[
        ['movil', 'phone', 'Verla como en un móvil'],
        ['tablet', 'tablet', 'Verla como en una tableta'],
        ['desktop', 'monitor', 'Verla como en un ordenador'],
      ].map(([k, ic, l]) => ({ icon: ic, label: l, check: pvModo() === k, fn: () => ponModo(k) })),
      { sep: true },
      { icon: 'more', label: 'Todo lo demás…', fn: () => webMenu(id, main) },
    ]);
  },
});
volverPrevia = async () => ui.view === 'preview' && go(vistaVolver());

// ---------------------------------------------------------------- aspecto
calidadQueToca = () => (S.settings && S.settings.calidad === 'ligera' && !quieto.matches ? 'ligera' : 'plana');
// En Zonas y Estadísticas los rótulos del 3D no caben en un móvil: van siempre en plano, que se lee mejor.
const hay3dPC = Object.getOwnPropertyDescriptor(Escena, 'hay3d').get;
Object.defineProperty(Escena, 'hay3d', { get: () => hay3dPC.call(Escena) && ui.view !== 'zonas' && ui.view !== 'estadisticas' });
const sobrado = () => CON_DEDO && (navigator.deviceMemory || 4) >= 6 && (navigator.hardwareConcurrency || 2) >= 6 && !quieto.matches;
const ponTemaPC = ponTema;
ponTema = function () {
  ponTemaPC();
  $('meta[name=theme-color]').content = temaPuesto === 'dia' ? '#E7E8EA' : '#101113';
  store.set('tema', temaPuesto);
};
const pintaMarcoPC = pintaMarco;
pintaMarco = function () {
  pintaMarcoPC();
  document.body.dataset.vista = ui.view;
  const v = ui.view === 'preview' ? vistaVolver() : ui.view;
  $('#btn-mas').classList.toggle('on', !ui.tableta && ['mejoras', 'ideas', 'contenido'].includes(v));
  $('#c-mas').textContent = (!ui.tableta && mejorasPendientes()) || '';
  const t = $('#tira');
  const pide = S.movil && S.movil.pideCopia && !ui.sinCopia && ui.view === 'hoy';
  t.hidden = !(versionNueva || pide);
  t.innerHTML = versionNueva ? `${icon('refresh')}<span>Hay una versión nueva de VITRINA</span><b>Actualizar</b>` : `${icon('download')}<span>Llevas ${S.movil ? S.movil.dias : 0} días sin guardar una copia</span><b>Guardar</b>`;
  t.onclick = versionNueva ? actualizar : () => copiaModal();
};
$('#btn-mas').onclick = (e) => {
  const m = mejorasPendientes();
  const n = S.ideas.filter((i) => !i.convertedTo).length;
  openMenu(e.currentTarget, [
    ...(ui.tableta ? [] : [
      { icon: 'wand', label: 'Mejoras', n: m || null, check: ui.view === 'mejoras', fn: () => go('mejoras') },
      { icon: 'bulb', label: 'Ideas', n: n || null, check: ui.view === 'ideas', fn: () => go('ideas') },
      { icon: 'megaphone', label: 'Contenido', check: ui.view === 'contenido', fn: () => go('contenido') },
      { sep: true },
    ]),
    { icon: 'undo', label: pila.length ? `Deshacer: ${pila[pila.length - 1].msg}` : 'Nada que deshacer', fn: () => deshacer() },
    { icon: 'plus', label: 'Añadir una web…', fn: () => webModal() },
    { icon: 'download', label: 'Traer datos…', fn: () => traerModal() },
    { icon: 'subir', label: 'Guardar copia…', fn: () => copiaModal() },
    { icon: 'gear', label: 'Ajustes…', fn: () => ajustesModal() },
  ]);
};
$('#btn-ajustes').onclick = () => ajustesModal();

// ---------------------------------------------------------------- buscador
const accionesPC = accionesBuscador;
accionesBuscador = () => {
  const a = (ic, t, fn, extra) => ({ tipo: 'accion', icon: ic, t, sub: '', fn, busca: normTxt(`${t} ${extra}`) });
  return [
    ...accionesPC().filter((x) => !/^(Buscar cambios en|Abrir el buzón|Abrir la biblioteca|Guardar todos los ZIP)/.test(x.t)).map(({ tecla: _t, ...x }) => x),
    a('subir', 'Guardar una copia', () => copiaModal(), 'exportar seguridad'),
    a('download', 'Traer datos, fichas o prospectos', () => traerModal(), 'importar recuperar copia ordenador json'),
  ];
};

// ---------------------------------------------------------------- copias y datos
async function copiaModal() {
  const t = toast('Preparando la copia…', 'work', { ms: 0 });
  await run(async () => {
    const r = await V.call('copia:hacer');
    entregar(r, {
      titulo: 'Copia lista',
      texto: `Lleva ${plural(r.webs, 'web', 'webs')} con sus datos de venta. Guárdala fuera del ${APARATO} (Drive, iCloud, tu correo…): si lo pierdes, con ella lo recuperas todo.`,
      hecho: () => V.call('copia:hecha').catch(() => {}),
    });
  });
  t.close();
}
function traerModal() {
  modal({
    title: 'Traer datos',
    sub: 'Antes de tocar nada verás qué hay dentro.',
    foco: false,
    body: `
      <button type="button" class="picked elige" data-elige>${icon('download')}<span>Elegir archivos</span></button>
      <ul class="lista-hint">
        <li><b>Tu VITRINA del ordenador:</b> el ZIP de la carpeta «biblioteca», o su vitrina.json (sin las páginas).</li>
        <li><b>Una copia de este ${APARATO}:</b> el ZIP que hizo «Guardar copia».</li>
        <li><b>Fichas de webs o prospectos:</b> uno o varios archivos JSON.</li>
      </ul>
      <label class="field"><span>O pega aquí el texto de las fichas o de los prospectos</span><textarea data-pega rows="5" placeholder="{ … }" spellcheck="false" autocapitalize="off"></textarea></label>`,
    foot: '<button class="btn ghost" data-x>Cancelar</button><button class="btn primary" data-ok>Mirar el texto</button>',
    onMount(el, close) {
      const mira = async (files, texto) => {
        const t = toast('Mirando qué hay…', 'work', { ms: 0 });
        try {
          const r = await V.call('traer:mirar', files, texto);
          close();
          resumenModal(r);
        } catch (e) {
          toast(e.message, 'error', { ms: 9000 });
        }
        t.close();
      };
      $('[data-elige]', el).onclick = async () => {
        const l = await elige({ acepta: ZIP_O_JSON, varios: true });
        if (l.length) mira(l, '');
      };
      $('[data-ok]', el).onclick = () => {
        const v = $('[data-pega]', el).value.trim();
        if (!v) return toast('Elige un archivo o pega el texto primero.');
        mira([], v);
      };
      $('[data-x]', el).onclick = close;
    },
  });
}
function resumenModal(r) {
  const c = r.copia;
  const l = [];
  if (c) {
    l.push(`<li><b>${plural(c.webs, 'web', 'webs')}</b>${c.nombres.length ? `: ${esc(c.nombres.join(', '))}${c.webs > c.nombres.length ? '…' : ''}` : ''}</li>`);
    l.push(`<li>${c.zip ? `${c.conArchivos} con su página guardada` : 'Sin las páginas: solo sus datos de venta'}</li>`);
    if (c.ideas) l.push(`<li>${plural(c.ideas, 'idea', 'ideas')}</li>`);
    if (c.fecha) l.push(`<li>Copia de ${esc(fmtWhen(c.fecha))}</li>`);
    if (c.yaEstan) l.push(`<li>${c.yaEstan === c.webs ? 'Todas ya están' : `${c.yaEstan} ya ${c.yaEstan === 1 ? 'está' : 'están'}`} en este ${APARATO}</li>`);
  }
  if (r.fichas.length) l.push(`<li><b>${plural(r.fichas.length, 'ficha', 'fichas')}</b>: ${r.fichas.slice(0, 8).map((f) => `${esc(f.nombre)} (${f.hay ? 'completa la que hay' : 'web nueva'})`).join(', ')}</li>`);
  if (r.prospectos) l.push(`<li><b>${plural(r.prospectos, 'prospecto', 'prospectos')}</b>${r.habiaProspectos ? `: sustituyen a los ${r.habiaProspectos} de ahora` : ''}</li>`);
  const elegir = c && r.aqui > 0;
  modal({
    title: 'Esto es lo que hay',
    foco: false,
    body: `<ul class="lista-hint grande">${l.join('')}</ul>
      ${elegir ? `<div class="apila"><button class="btn primary grande" data-modo="juntar">${icon('plus')}Juntar con lo que tengo</button><button class="btn grande" data-modo="sustituir">${icon('refresh')}Sustituirlo todo</button></div>
      <p class="hint"><b>Juntar</b> añade lo que falta y no cambia lo que ya tienes. <b>Sustituir</b> borra lo de este ${APARATO} y deja solo lo de la copia.</p>` : ''}`,
    foot: `<button class="btn ghost" data-x>Cancelar</button>${elegir ? '' : '<button class="btn primary" data-modo="juntar">Traerlo</button>'}`,
    onMount(el, close) {
      $('[data-x]', el).onclick = close;
      $$('[data-modo]', el).forEach(
        (b) =>
          (b.onclick = async () => {
            const modo = b.dataset.modo;
            if (modo === 'sustituir' && !(await confirmModal({ title: 'Sustituirlo todo', text: `Se borra lo que hay ahora en este ${APARATO} (${plural(S.projects.length, 'web', 'webs')}) y se pone lo de la copia. No se puede deshacer.`, ok: 'Sustituir', danger: true }))) return;
            $$('[data-modo]', el).forEach((x) => (x.disabled = true));
            const t = toast('Trayendo los datos…', 'work', { ms: 0 });
            try {
              const x = await V.call('traer:aplicar', r.token, modo);
              close();
              pila.length = 0;
              const p = [x.webs && plural(x.webs, 'web traída', 'webs traídas'), x.nuevas && plural(x.nuevas, 'web nueva', 'webs nuevas'), x.puestas && `${x.puestas} al día`, x.prospectos && plural(x.prospectos, 'prospecto', 'prospectos')].filter(Boolean);
              toast(p.length ? `Hecho: ${p.join(', ')}.` : 'Ya lo tenías todo.', 'ok', { ms: 7000 });
              ui.animate = true;
              render();
            } catch (e) {
              $$('[data-modo]', el).forEach((y) => (y.disabled = false));
              toast(e.message, 'error', { ms: 9000 });
            }
            t.close();
          })
      );
    },
  });
}

// ---------------------------------------------------------------- ajustes
const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const esIphone = esIpad || /iPhone|iPod/.test(navigator.userAgent);
let ofrece = null; // Android: el aviso de instalar, guardado para cuando se pulse
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  ofrece = e;
});
const comoInstalar = () =>
  esIphone ? 'En Safari, pulsa Compartir y luego «Añadir a pantalla de inicio».' : 'En Chrome, abre el menú (los tres puntos) y pulsa «Instalar aplicación».';
ajustesModal = function () {
  const st = S.settings || {};
  const def = S.settingsDefault || {};
  const m = S.movil || {};
  const op = (attr, lista, cur) => lista.map(([k, l]) => `<button type="button" data-${attr}="${k}" class="${cur === k ? 'on' : ''}">${l}</button>`).join('');
  modal({
    title: 'Ajustes',
    foco: false,
    clase: 'ajustes',
    body: `
      <div class="sect">Móvil y ordenador a la vez</div>
      <div class="files-box cf-box" id="sincro-box"></div>
      <div class="sect">Tus datos</div>
      <div class="apila">
        <button class="btn grande" data-copia>${icon('subir')}Guardar copia</button>
        <button class="btn grande" data-trae>${icon('download')}Recuperar copia o traer datos</button>
      </div>
      <p class="hint">${m.copia ? `Última copia: ${esc(fmtWhen(m.copia))}.` : 'Aún no has guardado ninguna copia.'} Con «traer datos» entran tu VITRINA del ordenador, fichas y prospectos.${m.persistente ? '' : ' El móvil podría borrar lo guardado si se queda sin sitio: guarda copias a menudo.'}</p>
      ${instalada() ? '' : `<div class="sect">Instalar</div><p class="hint">${comoInstalar()}${esIphone ? ' Hazlo antes de meter datos: la app instalada no ve lo que guardes en Safari.' : ''}</p>${ofrece ? `<div class="apila"><button class="btn grande" data-instala>${icon('phone')}Instalar en este móvil</button></div>` : ''}`}
      <div class="sect">Aspecto</div>
      <div class="field"><span>Luz</span><div class="seg-field" id="a-tema">${op('tema', [['auto', `Como el ${APARATO}`], ['noche', 'Noche'], ['dia', 'Día']], st.tema || 'auto')}</div></div>
      <div class="field"><span>3D</span><div class="seg-field" id="a-cal">${op('cal', [['plana', 'Sin 3D'], ['ligera', 'Ligero']], calidadQueToca())}</div></div>
      <p class="hint">Sin 3D gasta menos batería. El ligero solo trabaja cuando algo se mueve.</p>
      <div class="sect">Mensajes por defecto</div>
      <label class="field"><span>Primer mensaje · {NEGOCIO} y {URL} se cambian solos</span><textarea data-f="plantillaMensaje" rows="6">${esc(st.plantillaMensaje || '')}</textarea></label>
      <label class="field"><span>Recordatorio</span><textarea data-f="plantillaRecordatorio" rows="4">${esc(st.plantillaRecordatorio || '')}</textarea></label>
      <p class="hint">Se usan en las webs que no tienen mensaje propio. <button type="button" class="enlace-btn" data-reset>Volver a los textos de fábrica</button></p>
      <div class="sect">Envío</div>
      <label class="toggle"><input type="checkbox" data-f="autoEnviada" ${st.autoEnviada ? 'checked' : ''}><i></i><span>Marcar como enviada al abrir WhatsApp</span></label>
      <label class="field"><span>Días hasta el recordatorio</span><input data-f="diasSeguimiento" type="number" inputmode="numeric" min="1" max="30" value="${esc(st.diasSeguimiento || 3)}"></label>
      <label class="field"><span>Dirección que abre «Abrir Cloudflare»</span><input data-f="cloudflareUrl" type="url" value="${esc(st.cloudflareUrl || '')}" placeholder="${esc(def.cloudflareUrl || '')}" spellcheck="false" autocapitalize="off"></label>`,
    foot: '<button class="btn ghost" data-cancel>Cerrar</button><button class="btn primary" data-save>Guardar</button>',
    onMount(el, close) {
      sincroBoxMount($('#sincro-box', el));
      const seg = (sel, attr, fn) =>
        $$(`${sel} button`, el).forEach(
          (b) =>
            (b.onclick = () => {
              $$(`${sel} button`, el).forEach((x) => x.classList.toggle('on', x === b));
              fn(b.dataset[attr]);
            })
        );
      seg('#a-tema', 'tema', (v) => run(() => V.call('settings:update', { tema: v })));
      seg('#a-cal', 'cal', (v) =>
        run(async () => {
          await V.call('settings:update', { calidad: v });
          if (v === 'ligera' && Escena.sinGrafica) {
            toast(`Este ${APARATO} no puede con el 3D: VITRINA sigue sin él.`);
            await V.call('settings:update', { calidad: 'plana' });
            $$('#a-cal button', el).forEach((x) => x.classList.toggle('on', x.dataset.cal === 'plana'));
          }
        })
      );
      $('[data-reset]', el).onclick = () => {
        $('[data-f="plantillaMensaje"]', el).value = def.plantillaMensaje || '';
        $('[data-f="plantillaRecordatorio"]', el).value = def.plantillaRecordatorio || '';
      };
      $('[data-copia]', el).onclick = () => copiaModal();
      $('[data-trae]', el).onclick = () => {
        close();
        traerModal();
      };
      const ins = $('[data-instala]', el);
      if (ins)
        ins.onclick = () => {
          ofrece.prompt();
          ofrece = null;
          close();
        };
      $('[data-cancel]', el).onclick = close;
      $('[data-save]', el).onclick = () =>
        run(async () => {
          const v = (k) => $(`[data-f="${k}"]`, el).value.trim();
          await V.call('settings:update', { plantillaMensaje: v('plantillaMensaje'), plantillaRecordatorio: v('plantillaRecordatorio'), cloudflareUrl: v('cloudflareUrl'), autoEnviada: $('[data-f="autoEnviada"]', el).checked, diasSeguimiento: v('diasSeguimiento') });
          close();
          toast('Ajustes guardados.', 'ok');
        });
    },
  });
};

// ---------------------------------------------------------------- la primera vez
function bienvenida() {
  const def = (S.settings && S.settings.plantillaMensaje) || '';
  modal({
    title: 'Esta es tu VITRINA',
    sub: `Lo que escribas se queda en este ${APARATO}, salvo que lo conectes con tu ordenador.`,
    foco: false,
    clase: 'bienvenida',
    body: `
      ${instalada() ? '' : `<div class="files-box aviso-caja"><b>Instálala antes de meter datos</b><p>${comoInstalar()}${esIphone ? ' Luego ábrela desde su icono: lo que guardes aquí, en Safari, no aparece en la app instalada.' : ''}</p></div>`}
      <button type="button" class="btn grande" data-conecta>${icon('link')}Conectar con mi ordenador</button>
      <button type="button" class="btn grande" data-trae>${icon('download')}Traer mi VITRINA desde un archivo</button>
      <p class="hint">Conectado, los dos se ponen al día solos. Si la traes, vienen también tu nombre y tus mensajes. Si empiezas de cero, rellena esto:</p>
      <label class="field"><span>Tu nombre (o vuestros nombres)</span><input data-n maxlength="80" autocomplete="off"></label>
      <label class="field"><span>Cómo te presentas a los negocios · {URL} se cambia por la dirección de su web</span><textarea data-m rows="6">${esc(def)}</textarea></label>`,
    foot: '<button class="btn primary grande" data-ok>Empezar</button>',
    onMount(el, close) {
      $('[data-trae]', el).onclick = () => {
        close();
        traerModal();
      };
      $('[data-conecta]', el).onclick = () => {
        close();
        ajustesModal();
      };
      $('[data-ok]', el).onclick = () => {
        const mensaje = $('[data-m]', el).value.trim();
        if (mensaje && !mensaje.includes('{URL}')) return toast('Deja {URL} en el mensaje: ahí va la dirección de cada web.', 'error', { ms: 7000 });
        run(async () => {
          await V.call('presentarse', { nombre: $('[data-n]', el).value.trim(), mensaje });
          close();
          toast('Listo. Añade tu primera web en «Webs».', 'ok');
        });
      };
    },
  });
}

// ---------------------------------------------------------------- el dedo
// iOS no suelta el campo al pulsar un botón: sin esto, la pantalla no se pondría al día.
main.addEventListener(
  'click',
  (e) => {
    const a = document.activeElement;
    if (e.target.closest('[data-act]') && a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && main.contains(a) && !a.matches('.libre')) a.blur();
    // La imagen grande de «Hoy» abre la web, y el icono de una nota la guarda.
    if (e.target.closest('#h-plana')) {
      const id = webDeKey(ui.hoyPrimera || ':');
      if (id) ACTIONS.preview(id);
    }
  },
  true
);
document.addEventListener('click', (e) => {
  const ic = e.target.closest('.nota-in .ic');
  const i = ic && ic.parentElement.querySelector('input');
  if (!i) return;
  if (i.value.trim()) i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  else i.focus();
});
// Deslizar la tarjeta de «Hoy»: a la izquierda, saltar; a la derecha, volver. Los botones siguen ahí.
let dedo = null;
main.addEventListener(
  'touchstart',
  (e) => {
    const t = e.touches[0];
    dedo = ui.view === 'hoy' && e.touches.length === 1 && e.target.closest('#h-frente, #h-plana') && !e.target.closest('textarea, input') && t.clientX > 24 && t.clientX < innerWidth - 24 ? { x: t.clientX, y: t.clientY } : null;
  },
  { passive: true }
);
main.addEventListener(
  'touchend',
  (e) => {
    if (!dedo) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - dedo.x;
    const dy = Math.abs(t.clientY - dedo.y);
    dedo = null;
    if (dy > 45 || Math.abs(dx) < 75) return;
    if (dx < 0) saltar();
    else volver();
  },
  { passive: true }
);
// El teclado: la app se encoge a lo que queda a la vista y se quita la barra de abajo.
const vv = window.visualViewport;
const conTeclado = (el) => !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(checkbox|radio|file|button|date|range)$/.test(el.type)));
function mide() {
  const r = document.documentElement;
  if (vv && vv.scale < 1.05) {
    r.style.setProperty('--alto-app', Math.round(vv.height) + 'px');
    r.style.setProperty('--sube-app', Math.round(vv.offsetTop) + 'px');
  }
}
if (vv) {
  vv.addEventListener('resize', mide);
  vv.addEventListener('scroll', mide);
  mide();
}
function alVer() {
  const a = document.activeElement;
  if (!conTeclado(a)) return;
  const env = a.matches('[data-msg]') && a.closest('.envio');
  const d = env && $('.envio-acc', env);
  (d || a.closest('.field, .nota-in, .url-in') || a).scrollIntoView({ block: d ? 'end' : 'center', behavior: 'smooth' });
}
document.addEventListener('focusin', (e) => {
  if (!CON_DEDO || !conTeclado(e.target)) return;
  document.body.classList.add('escribe');
  clearTimeout(alVer.t);
  alVer.t = setTimeout(alVer, 320);
});
document.addEventListener('focusout', () => setTimeout(() => !conTeclado(document.activeElement) && document.body.classList.remove('escribe'), 120));

// El botón «atrás» de Android cierra lo que esté abierto en vez de salir de la app.
function atras() {
  if (openMenuEl) closeMenu();
  else if (modals.length) modals[modals.length - 1]();
  else if (ui.view === 'preview') go(vistaVolver());
  else if (ui.view === 'zonas' && ui.zona) ACTIONS['zona-back']();
  else if (ui.view !== 'hoy') go('hoy');
  else return false;
  return true;
}
if (!esIphone) {
  history.replaceState({ v: 0 }, '');
  history.pushState({ v: 1 }, '');
  addEventListener('popstate', () => {
    if (atras()) history.pushState({ v: 1 }, '');
    else history.back();
  });
}

// Al volver a la app otro día, los avisos y recordatorios de hoy tienen que estar puestos.
let diaVisto = startOfDay(Date.now());
function otroDia() {
  if (document.hidden || !S.listo || startOfDay(Date.now()) === diaVisto) return;
  diaVisto = startOfDay(Date.now());
  V.refrescar();
  render();
}
document.addEventListener('visibilitychange', otroDia);
setInterval(otroDia, 60000);

// ---------------------------------------------------------------- versión nueva
let versionNueva = null;
async function actualizar() {
  await run(() => flushMensajes());
  versionNueva.postMessage('ya');
}
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker
    .register('sw.js', { updateViaCache: 'none' })
    .then((r) => {
      const espera = () => {
        if (!r.waiting || !navigator.serviceWorker.controller) return;
        versionNueva = r.waiting;
        if (S.listo) pintaMarco();
      };
      espera();
      r.addEventListener('updatefound', () => r.installing && r.installing.addEventListener('statechange', espera));
      let ult = Date.now();
      document.addEventListener('visibilitychange', () => {
        if (document.hidden || Date.now() - ult < 60000) return;
        ult = Date.now();
        r.update().catch(() => {});
      });
    })
    .catch(() => {});
  let recarga = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!habia || recarga) return;
    recarga = true;
    location.reload();
  });
}

// ---------------------------------------------------------------- una sola VITRINA abierta a la vez
// Dos a la vez se pisarían los datos: la segunda pregunta, y si se usa, la primera se para.
const NOMBRE_CANDADO = 'vitrina' + location.pathname.replace(/[^/]*$/, '');
function pantallaAviso(titulo, texto, boton, fn) {
  $('#layer').innerHTML = `<div class="tapa"><h2>${esc(titulo)}</h2><p>${esc(texto)}</p><button class="btn primary grande">${esc(boton)}</button></div>`;
  $('#layer button').onclick = fn;
}
function candado(robar) {
  if (!navigator.locks) return Promise.resolve(true);
  return new Promise((ok) => {
    navigator.locks
      .request(NOMBRE_CANDADO, robar ? { steal: true } : { ifAvailable: true }, (l) => {
        ok(!!l);
        return l ? new Promise(() => {}) : null; // se tiene mientras la app esté abierta
      })
      .catch(() => {
        document.body.classList.add('parada');
        pantallaAviso('VITRINA está abierta en otro sitio', 'La estás usando en otra ventana. Para no mezclar los datos, esta se ha parado.', 'Seguir aquí', () => location.reload());
      });
  });
}
(async () => {
  hydrateIcons();
  for (let i = 0; i < 5; i++) {
    if (await candado(false)) return V.empezar();
    await new Promise((r) => setTimeout(r, 300));
  }
  document.documentElement.classList.add('lista');
  pantallaAviso('VITRINA ya está abierta', `Parece que la tienes abierta en otra ventana de este ${APARATO}.`, 'Usar aquí', async () => {
    $('#layer').innerHTML = '';
    await candado(true);
    V.empezar();
  });
})();
V.call('state').then(
  () =>
    setTimeout(() => {
      if (!S.movil.presentado && !S.projects.length) bienvenida();
      else if (sobrado() && !S.movil.aviso3d && S.projects.length > 2 && calidadQueToca() === 'plana') {
        V.call('movil:apunta', { aviso3d: true }).catch(() => {});
        toast(`Tu ${APARATO} puede con las webs en 3D.`, 'info', { ms: 10000, action: { label: 'Probar', fn: () => run(() => V.call('settings:update', { calidad: 'ligera' })) } });
      }
    }, 300),
  (e) => {
    console.error(e);
    document.documentElement.classList.add('lista');
    pantallaAviso('No se han podido abrir tus datos', `${e.message}. No se ha borrado nada.`, 'Volver a intentarlo', () => location.reload());
  }
);
// El contenido de Instagram se dibuja la primera vez que se entra.
const pintaContenido = VISTAS.contenido.pinta;
VISTAS.contenido.pinta = () => {
  pintaContenido();
  if (S.content && !S.content.avatar && !S.content.rendering && !ui.contPedido) {
    ui.contPedido = true;
    run(() => V.call('content:render'));
  }
};
ACTIONS['content-render'] = () =>
  run(async () => {
    await V.call('content:render');
    toast('Imágenes rehechas con las webs al día.', 'ok');
  });
