'use strict';
// Taller: alta y edición de webs, su menú «más», el ZIP, las ideas y el contenido de Instagram.
// Solo define funciones; usa las utilidades de app.js, que ya existen cuando se llaman.

const COLORS = { naranja: '#FF5B2E', amarillo: '#EDB54E', verde: '#62D49D', azul: '#79AEFF', rosa: '#FF7EB6', lila: '#B497FF' };

// ---------------------------------------------------------------- acciones de una web
async function doZip(id, saveAs = false) {
  const p = proj(id);
  const t = toast(`Preparando el ZIP de ${p.name}…`, 'work', { ms: 0 });
  try {
    const r = await V.call('project:zip', id, saveAs);
    t.close();
    if (!r) return;
    toast(`ZIP listo en ${saveAs ? baseName(r.path.replace(/[\\/][^\\/]+$/, '')) : 'Descargas'}: ${baseName(r.path)} · ${fmtSize(r.size)}`, 'ok', {
      action: { label: 'Mostrar', fn: () => V.call('reveal', r.path) },
      ms: 9000,
    });
  } catch (e) {
    t.close();
    toast('No se pudo hacer el ZIP: ' + e.message, 'error', { ms: 7000 });
  }
}

function webMenu(id, anchor) {
  const p = proj(id);
  openMenu(anchor, [
    p.origin && { icon: 'refresh', label: 'Buscar cambios en su carpeta', fn: () => syncOne(id) },
    p.hasFiles && { icon: 'globe', label: 'Abrir en el navegador', fn: () => V.call('project:openBrowser', id) },
    p.hasFiles && { icon: 'zip', label: 'Guardar ZIP como…', fn: () => doZip(id, true) },
    p.hasFiles && { icon: 'camera', label: 'Rehacer portada', fn: () => run(() => V.call('project:cover', id)).then(() => toast('Haciendo la portada en segundo plano…')) },
    { sep: true },
    { icon: 'tag', label: 'Datos de venta…', fn: () => ventaModal(id) },
    p.hasFiles && { icon: 'wand', label: 'Pedir mejoras…', fn: () => mejoraModal(id) },
    S.cf && S.cf.conectado && vbDe(p).aprobada && sale(p).url && { icon: 'cloud', label: 'Volver a publicar en Cloudflare', fn: () => publicar(id) },
    vbDe(p).aprobada && { icon: 'close', label: 'Quitar el visto bueno', fn: () => quitarVistoBueno(id) },
    sale(p).publicada && !sale(p).publicada.manual && sale(p).publicada.proyecto && { icon: 'trash', label: 'Quitar de Cloudflare…', danger: true, fn: () => REVISION_ACTIONS['cf-borrar'](id) },
    { icon: 'edit', label: 'Editar datos…', fn: () => webModal(p) },
    { icon: p.building ? 'check' : 'wand', label: p.building ? 'Marcar como terminada' : 'Marcar en construcción', fn: () => run(() => V.call('project:update', id, { building: !p.building })) },
    { icon: 'folder', label: 'Abrir carpeta de la copia', fn: () => V.call('project:openFolder', id) },
    p.origin && p.originOk && { icon: 'folder', label: 'Abrir carpeta de trabajo', fn: () => V.call('project:openOrigin', id) },
    { sep: true },
    { icon: 'trash', label: 'Quitar de VITRINA…', danger: true, fn: () => deleteWeb(id) },
  ]);
}

async function syncOne(id) {
  const p = proj(id);
  const t = toast(`Buscando cambios en ${p.name}…`, 'work', { ms: 0 });
  try {
    const r = await V.call('project:sync', id);
    t.close();
    if (r.changed) toast(`${p.name}: versión nueva traída de su carpeta.`, 'ok');
    else if (r.reason === 'origen-no-disponible') toast(`La carpeta de ${p.name} ya no existe. Se conserva la última copia.`, 'info', { ms: 7000 });
    else toast(`${p.name} ya estaba al día.`, 'ok');
  } catch (e) {
    t.close();
    toast(e.message, 'error');
  }
}

async function deleteWeb(id) {
  const p = proj(id);
  const ok = await confirmModal({
    title: 'Quitar ' + p.name,
    text: 'Se quita de VITRINA y su copia va a la Papelera de reciclaje. La carpeta de trabajo original no se toca.',
    ok: 'Quitar',
    danger: true,
  });
  if (!ok) return;
  if (ui.view === 'preview' && ui.pvId === id) ACTIONS['pv-back']();
  await run(() => V.call('project:delete', id));
  toast(`${p.name} quitada. La copia está en la Papelera.`, 'ok');
}

// ---------------------------------------------------------------- formulario de web
function webModal(p = null) {
  const editing = !!p;
  const f = p ? { ...p } : { name: '', client: '', description: '', status: 'pendiente', building: true, price: '', notes: '', slug: '' };
  let src = { type: 'folder', path: null };
  const filesNew = `
    <div class="sect">Archivos de la web</div>
    <div class="choice" id="src">
      <button type="button" data-src="folder" class="on"><b>${icon('link')}Carpeta</b>La que tiene el index.html. Queda enlazada: cada cambio que se haga ahí llega solo.</button>
      <button type="button" data-src="zip"><b>${icon('zip')}ZIP</b>Un ZIP con la web. Se guarda una copia.</button>
      <button type="button" data-src="template"><b>${icon('doc')}Plantilla</b>Una página inicial «en construcción» para empezar.</button>
    </div>
    <div class="picked" id="picked">Elige la carpeta…</div>`;
  const filesEdit = editing
    ? `
    <div class="sect">Archivos</div>
    <div class="files-box">
      <div class="path">${
        p.origin
          ? `${p.originOk ? 'Enlazada a' : '<b style="color:var(--pendiente)">Carpeta no disponible:</b>'} ${esc(p.origin)}`
          : 'Copia propia, sin carpeta enlazada.'
      }</div>
      <div class="row">
        <button type="button" class="btn small" data-x="link">${icon('link')}${p.origin ? 'Cambiar carpeta…' : 'Enlazar carpeta…'}</button>
        <button type="button" class="btn small" data-x="zip">${icon('zip')}Reemplazar con un ZIP…</button>
        ${p.origin ? `<button type="button" class="btn small ghost" data-x="unlink">Desenlazar</button>` : ''}
      </div>
    </div>`
    : '';

  modal({
    title: editing ? 'Editar web' : 'Añadir web',
    wide: true,
    body: `
      <div class="two">
        <label class="field"><span>Nombre</span><input data-f="name" value="${esc(f.name)}" placeholder="Nombre de la web"></label>
        <label class="field"><span>Cliente</span><input data-f="client" value="${esc(f.client)}" placeholder="Para quién es"></label>
      </div>
      <label class="field"><span>Descripción</span><textarea data-f="description" rows="3" placeholder="De qué va, qué la hace especial">${esc(f.description)}</textarea></label>
      <div class="two" style="align-items:center">
        <label class="toggle"><input type="checkbox" data-f="building" ${f.building ? 'checked' : ''}><i></i>En construcción</label>
        <p class="hint" style="margin:0">${editing ? 'La etapa de venta, el contacto y los mensajes están en «Venta».' : 'Entrará como «Por revisar». El contacto y los mensajes se apuntan luego en «Venta».'}</p>
      </div>
      <div class="two">
        <label class="field"><span>Precio</span><input data-f="price" value="${esc(f.price)}" placeholder="Ej.: 1.200 €"></label>
        ${editing ? `<label class="field"><span>Nombre del ZIP</span><input data-f="slug" value="${esc(f.slug)}" placeholder="nombre-web"></label>` : '<div></div>'}
      </div>
      <label class="field"><span>Notas</span><textarea data-f="notes" rows="3" placeholder="Qué falta, qué hay que confirmar con el cliente…">${esc(f.notes)}</textarea></label>
      ${editing ? filesEdit : filesNew}`,
    foot: `<button class="btn ghost" data-cancel>Cancelar</button><button class="btn primary" data-save>${editing ? 'Guardar' : 'Añadir web'}</button>`,
    onMount(el, close) {
      const val = (k) => {
        const i = $(`[data-f="${k}"]`, el);
        return i.type === 'checkbox' ? i.checked : i.value.trim();
      };
      const picked = $('#picked', el);
      const showPicked = () => {
        if (!picked) return;
        if (src.type === 'template') picked.innerHTML = 'Se creará una página inicial con el nombre y la descripción.';
        else if (src.path) picked.innerHTML = `${src.type === 'zip' ? 'ZIP' : 'Carpeta'}: <b>${esc(src.path)}</b>`;
        else picked.innerHTML = src.type === 'zip' ? 'Elige el ZIP…' : 'Elige la carpeta…';
      };
      $$('#src button', el).forEach(
        (b) =>
          (b.onclick = async () => {
            const type = b.dataset.src;
            let path = null;
            if (type !== 'template') {
              path = await V.call('pick', type);
              if (!path) return;
            }
            src = { type, path };
            $$('#src button', el).forEach((x) => x.classList.toggle('on', x === b));
            const n = $('[data-f="name"]', el);
            if (!n.value.trim() && path) n.value = baseName(path).replace(/\.zip$/i, '').replace(/[-_]+/g, ' ');
            showPicked();
          })
      );
      if (editing) {
        $('[data-x="link"]', el).onclick = async () => {
          const path = await V.call('pick', 'folder');
          if (!path) return;
          close();
          await run(async () => {
            await V.call('project:replace', p.id, { type: 'folder', path });
            toast(`${p.name} enlazada a ${baseName(path)}.`, 'ok');
          });
        };
        $('[data-x="zip"]', el).onclick = async () => {
          const path = await V.call('pick', 'zip');
          if (!path) return;
          close();
          await run(async () => {
            await V.call('project:replace', p.id, { type: 'zip', path });
            toast(`${p.name}: archivos reemplazados con ${baseName(path)}.`, 'ok');
          });
        };
        const ul = $('[data-x="unlink"]', el);
        if (ul)
          ul.onclick = async () => {
            close();
            await run(() => V.call('project:unlink', p.id));
            toast(`${p.name} ya no se actualiza desde su carpeta.`, 'ok');
          };
      }
      $('[data-cancel]', el).onclick = close;
      $('[data-save]', el).onclick = async () => {
        const fields = {
          name: val('name'),
          client: val('client'),
          description: val('description'),
          building: val('building'),
          price: val('price'),
          notes: val('notes'),
        };
        if (!fields.name) {
          $('[data-f="name"]', el).focus();
          return toast('Ponle un nombre a la web.', 'error');
        }
        if (editing) {
          fields.slug = val('slug');
          close();
          return run(() => V.call('project:update', p.id, fields));
        }
        if (src.type !== 'template' && !src.path) return toast(src.type === 'zip' ? 'Elige el ZIP de la web.' : 'Elige la carpeta de la web.', 'error');
        const btn = $('[data-save]', el);
        btn.disabled = true;
        btn.textContent = 'Añadiendo…';
        try {
          await V.call('project:create', fields, src);
          close();
          limpiaFiltros();
          go('webs');
          toast(`${fields.name} añadida.`, 'ok');
        } catch (e) {
          btn.disabled = false;
          btn.textContent = 'Añadir web';
          toast(e.message, 'error', { ms: 7000 });
        }
      };
    },
  });
}

// ---------------------------------------------------------------- ideas
function renderIdeas() {
  const open = S.ideas.filter((i) => !i.convertedTo).length;
  const done = S.ideas.length - open;
  const cards = S.ideas
    .map((i, n) => {
      const web = i.convertedTo && proj(i.convertedTo);
      return `<article class="idea c-${esc(i.color)}" data-id="${i.id}" style="animation-delay:${n * 40}ms">
        ${web ? `<span class="badge-done">${icon('check')}Ya es web</span>` : ''}
        <h3>${esc(i.title)}</h3>
        ${i.client ? `<p class="client">${esc(i.client)}</p>` : ''}
        ${i.description ? `<p class="desc">${esc(i.description)}</p>` : ''}
        ${i.refs ? `<p class="refs">${esc(i.refs)}</p>` : ''}
        <div class="idea-foot">
          <span class="when">${fmtWhen(i.createdAt)}</span>
          ${
            web
              ? `<button class="btn small" data-act="idea-web">${icon('eye')}Ver web</button>`
              : `<button class="btn small primary" data-act="idea-convert">${icon('wand')}Convertir en web</button>`
          }
          <button class="btn small icon ghost" data-act="idea-more" title="Más">${icon('more')}</button>
        </div>
      </article>`;
    })
    .join('');
  pon(`<section class="view">
    <div class="view-head">
      <div><h1>Ideas</h1><p class="sub">${esc(
        S.ideas.length ? [plural(open, 'idea por hacer', 'ideas por hacer'), done ? plural(done, 'convertida en web', 'convertidas en web') : ''].filter(Boolean).join(' · ') : 'Webs que todavía no existen'
      )}</p></div>
      <div class="head-actions"><button class="btn primary" data-act="idea-new">${icon('plus')}Nueva idea</button></div>
    </div>
    ${
      S.ideas.length
        ? `<div class="ideas">${cards}</div>`
        : `<div class="empty"><h3>Apunta aquí la próxima web</h3><p>Guarda cada idea con su cliente y sus referencias. Cuando la quieras hacer, conviértela en web: empieza con una plantilla${V.movil ? '' : ', enlaza la carpeta donde se trabaje'} o importa un ZIP.</p><button class="btn primary" data-act="idea-new">${icon('plus')}Nueva idea</button></div>`
    }
  </section>`);
}

function ideaModal(i = null) {
  const editing = !!i;
  const f = i ? { ...i } : { title: '', client: '', description: '', refs: '', color: 'naranja' };
  modal({
    title: editing ? 'Editar idea' : 'Nueva idea',
    sub: editing ? '' : 'Apúntala ahora; cuando toque hacerla, la conviertes en web.',
    body: `
      <div class="two">
        <label class="field"><span>Título</span><input data-f="title" value="${esc(f.title)}" placeholder="Ej.: Web para la tienda de discos"></label>
        <label class="field"><span>Cliente</span><input data-f="client" value="${esc(f.client)}" placeholder="Para quién sería"></label>
      </div>
      <label class="field"><span>La idea</span><textarea data-f="description" rows="4" placeholder="Qué es, cómo se navega, qué la hace distinta…">${esc(f.description)}</textarea></label>
      <label class="field"><span>Referencias y notas</span><textarea data-f="refs" rows="3" placeholder="Enlaces, webs que gustan, colores, contenidos que hay…">${esc(f.refs)}</textarea></label>
      <div class="field"><span>Color</span><div class="swatches" id="sw">${Object.entries(COLORS)
        .map(([k, c]) => `<button type="button" data-c="${k}" title="${k}" style="--c:${c}" class="${f.color === k ? 'on' : ''}"></button>`)
        .join('')}</div></div>`,
    foot: `${editing ? '' : ''}<button class="btn ghost" data-cancel>Cancelar</button><button class="btn primary" data-save>${editing ? 'Guardar' : 'Guardar idea'}</button>`,
    onMount(el, close) {
      $$('#sw button', el).forEach(
        (b) =>
          (b.onclick = () => {
            f.color = b.dataset.c;
            $$('#sw button', el).forEach((x) => x.classList.toggle('on', x === b));
          })
      );
      $('[data-cancel]', el).onclick = close;
      $('[data-save]', el).onclick = async () => {
        const v = (k) => $(`[data-f="${k}"]`, el).value.trim();
        const fields = { title: v('title'), client: v('client'), description: v('description'), refs: v('refs'), color: f.color };
        if (!fields.title) {
          $('[data-f="title"]', el).focus();
          return toast('Ponle un título a la idea.', 'error');
        }
        close();
        if (editing) await run(() => V.call('idea:update', i.id, fields));
        else {
          await run(() => V.call('idea:create', fields));
          toast('Idea guardada.', 'ok');
        }
      };
    },
  });
}

function briefFor(i) {
  return [
    `Quiero que me hagas una web: «${i.title}»${i.client ? `, para ${i.client}` : ''}.`,
    i.description,
    i.refs ? `Referencias y notas:\n${i.refs}` : '',
    'Hazla en castellano, en una carpeta con index.html y assets/, que funcione bien en móvil, y prepara un ZIP con index.html en la raíz listo para subir.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

function convertModal(id) {
  const i = idea(id);
  modal({
    title: 'Convertir en web',
    sub: `«${esc(i.title)}» pasará a Webs como <b>Por revisar</b> y en construcción.`,
    wide: true,
    body: `
      <div class="choice" id="cv">
        <button type="button" data-src="template"><b>${icon('doc')}Empezar con plantilla</b>Crea una página inicial con el título y la idea. Luego la reemplazas o enlazas su carpeta.</button>
        <button type="button" data-src="folder"><b>${icon('link')}Enlazar carpeta</b>Si ya se está haciendo en una carpeta: cada cambio llegará solo.</button>
        <button type="button" data-src="zip"><b>${icon('zip')}Importar ZIP</b>Si ya tienes la web en un ZIP.</button>
      </div>
      <div class="sect">Encargo listo para pedírsela a Claude</div>
      <div class="brief">${esc(briefFor(i))}</div>`,
    foot: `<button class="btn ghost left" data-copy>${icon('copy')}Copiar encargo</button><button class="btn ghost" data-cancel>Cancelar</button>`,
    onMount(el, close) {
      $('[data-cancel]', el).onclick = close;
      $('[data-copy]', el).onclick = async () => {
        await V.call('clipboard', briefFor(i));
        toast('Encargo copiado. Pégalo en Claude para que empiece la web.', 'ok');
      };
      $$('#cv button', el).forEach(
        (b) =>
          (b.onclick = async () => {
            const type = b.dataset.src;
            let path = null;
            if (type !== 'template') {
              path = await V.call('pick', type);
              if (!path) return;
            }
            close();
            const t = toast('Convirtiendo en web…', 'work', { ms: 0 });
            try {
              await V.call('idea:convert', id, { type, path });
              t.close();
              limpiaFiltros();
              go('webs');
              toast(`«${i.title}» ya está en Webs.`, 'ok');
            } catch (e) {
              t.close();
              toast(e.message, 'error', { ms: 7000 });
            }
          })
      );
    },
  });
}

function ideaMenu(id, anchor) {
  const i = idea(id);
  openMenu(anchor, [
    {
      icon: 'copy',
      label: 'Copiar encargo para Claude',
      fn: async () => {
        await V.call('clipboard', briefFor(i));
        toast('Encargo copiado al portapapeles.', 'ok');
      },
    },
    { icon: 'edit', label: 'Editar…', fn: () => ideaModal(i) },
    !i.convertedTo && { icon: 'wand', label: 'Convertir en web…', fn: () => convertModal(id) },
    { sep: true },
    {
      icon: 'trash',
      label: 'Borrar idea…',
      danger: true,
      fn: async () => {
        if (await confirmModal({ title: 'Borrar idea', text: `Se borra «${i.title}». ${i.convertedTo ? 'La web que salió de ella se queda.' : ''}`, ok: 'Borrar', danger: true }))
          run(() => V.call('idea:delete', id));
      },
    },
  ]);
}

// ---------------------------------------------------------------- contenido (Instagram)
function contentUrl(name, stamp, ext = 'png') {
  const f = `${S.content.dir}\\${name}.${ext}`.replace(/\\/g, '/');
  return 'file:///' + encodeURI(f).replace(/#/g, '%23') + '?v=' + stamp;
}
async function saveImage(id) {
  await run(async () => {
    const out = await V.call('content:save', id);
    toast(`${/\.mp4$/i.test(out) ? 'Vídeo guardado' : 'Imagen guardada'} en Descargas: ${baseName(out)}`, 'ok', { action: { label: 'Mostrar', fn: () => V.call('reveal', out) }, ms: 8000 });
  });
}

function renderContent() {
  const c = S.content;
  if (!c) {
    pon('<section class="view"><p class="sub">Cargando…</p></section>');
    return;
  }
  const pr = c.profile;
  const short = pr.name.split('·')[0].trim();
  const posts = c.posts
    .map(
      (p, n) => `<button class="ig-post" data-act="post-open" data-post="${p.id}" style="animation-delay:${n * 60}ms" title="${esc(p.title)}">
        ${p.img ? `<img src="${contentUrl(p.id, p.img)}" alt="" draggable="false">` : `<span class="ig-ph">${c.rendering ? '<span class="spinner"></span>' : 'Sin imagen'}</span>`}
        ${p.video ? `<span class="ig-reel">${icon('play')}Vídeo</span>` : ''}
        <span class="ig-post-title">${esc(p.title)}</span>
      </button>`
    )
    .join('');
  pon(`<section class="view">
    <div class="view-head">
      <div><h1>Contenido</h1><p class="sub">Tu cuenta de Instagram para presentarte · ${plural(c.posts.length, 'publicación de prueba', 'publicaciones de prueba')}</p></div>
      <div class="head-actions">
        ${V.movil ? '' : `<button class="btn ghost" data-act="content-folder">${icon('folder')}Carpeta</button>`}
        <button class="btn" data-act="content-render" ${c.rendering ? 'disabled' : ''}>${icon('refresh')}${c.rendering ? 'Preparando imágenes…' : 'Rehacer con las webs al día'}</button>
      </div>
    </div>
    <div class="ig">
      <div class="ig-head">
        <div class="ig-avatar">${c.avatar ? `<img src="${contentUrl('perfil', c.avatar)}" alt="" draggable="false">` : '<span class="ig-ph"><span class="spinner"></span></span>'}</div>
        <div class="ig-info">
          <div class="ig-top"><span class="ig-handle">${esc(pr.handle)}</span><button class="btn small" data-act="profile-edit">${icon('edit')}Editar perfil</button></div>
          <div class="ig-stats"><span><b>${c.posts.length}</b> publicaciones</span><span><b>0</b> seguidores</span><span><b>0</b> seguidos</span></div>
          <div class="ig-name">${esc(pr.name)}</div>
          <div class="ig-bio">${esc(pr.bio)}</div>
          <div class="ig-actions">
            <button class="btn small primary" data-act="avatar-save" ${c.avatar ? '' : 'disabled'}>${icon('download')}Descargar foto de perfil</button>
            <button class="btn small" data-act="bio-copy">${icon('copy')}Copiar biografía</button>
            <button class="btn small ghost" data-act="handle-copy">${icon('copy')}Copiar usuario</button>
          </div>
        </div>
        <aside class="ig-why">
          <div class="sect">Por qué «${esc(short)}»</div><p>${esc(pr.why || '')}</p>
          ${pr.alternatives && pr.alternatives.length ? `<div class="sect">Otras opciones</div><p>${pr.alternatives.map(esc).join('<br>')}</p>` : ''}
        </aside>
      </div>
      <div class="ig-tabs"><span>${icon('grid')}Publicaciones</span></div>
      <div class="ig-grid">${posts}</div>
      <p class="hint ig-note">Son pruebas para ver el estilo. Antes de publicar la web de un cliente, confirma que te deja enseñarla, y comprueba en Instagram que el nombre de usuario esté libre.</p>
    </div>
  </section>`);
}

function postModal(id) {
  const c = S.content;
  const p = c.posts.find((x) => x.id === id);
  if (!p) return;
  let timer = null;
  const save = (text) => V.call('content:update', { postId: id, caption: text }).catch(() => {});
  modal({
    title: p.title,
    sub: p.video ? 'Vídeo vertical de 1080 × 1920 (Reel) y su texto.' : 'Imagen de 1080 × 1350 (formato vertical de Instagram) y su texto.',
    wide: true,
    body: `<div class="post-view">
      <div class="post-img">${p.video && p.vid ? `<video src="${contentUrl(p.id, p.vid, 'mp4')}" ${p.img ? `poster="${contentUrl(p.id, p.img)}"` : ''} controls playsinline preload="metadata"></video>` : p.img ? `<img src="${contentUrl(p.id, p.img)}" alt="">` : '<span class="ig-ph">Preparando…</span>'}</div>
      <div class="post-side">
        <div class="ig-mini">${c.avatar ? `<img src="${contentUrl('perfil', c.avatar)}" alt="">` : ''}<b>${esc(c.profile.handle)}</b></div>
        <label class="field"><span>Texto de la publicación</span><textarea data-cap rows="14">${esc(p.caption)}</textarea></label>
        <div class="cap-count" data-count></div>
      </div>
    </div>`,
    foot: `<button class="btn ghost left" data-copy>${icon('copy')}Copiar texto</button><button class="btn" data-img ${(p.video ? p.vid : p.img) ? '' : 'disabled'}>${icon('download')}${p.video ? 'Descargar vídeo' : 'Descargar imagen'}</button><button class="btn primary" data-ok>Hecho</button>`,
    onMount(el, close) {
      el.classList.add('xwide');
      const ta = $('[data-cap]', el);
      const count = () => ($('[data-count]', el).textContent = `${ta.value.length} / 2.200 caracteres · ${(ta.value.match(/#[\p{L}\p{N}_]+/gu) || []).length} etiquetas`);
      count();
      ta.oninput = () => {
        count();
        clearTimeout(timer);
        timer = setTimeout(() => save(ta.value), 600);
      };
      $('[data-copy]', el).onclick = () => copy(ta.value, 'Texto copiado. Pégalo al publicar.');
      $('[data-img]', el).onclick = () => saveImage(id);
      $('[data-ok]', el).onclick = () => {
        clearTimeout(timer);
        save(ta.value);
        close();
      };
    },
  });
}

function profileModal() {
  const pr = S.content.profile;
  modal({
    title: 'Editar perfil',
    body: `
      <div class="two">
        <label class="field"><span>Nombre (sale en negrita y se puede buscar)</span><input data-f="name" value="${esc(pr.name)}"></label>
        <label class="field"><span>Usuario</span><input data-f="handle" value="${esc(pr.handle)}"></label>
      </div>
      <label class="field"><span>Biografía</span><textarea data-f="bio" rows="4">${esc(pr.bio)}</textarea></label>
      <div class="cap-count" data-count></div>`,
    foot: `<button class="btn ghost" data-cancel>Cancelar</button><button class="btn primary" data-save>Guardar</button>`,
    onMount(el, close) {
      const bio = $('[data-f="bio"]', el);
      const count = () => {
        const n = [...bio.value].length;
        const c = $('[data-count]', el);
        c.textContent = `${n} / 150 caracteres${n > 150 ? ' · Instagram no deja más de 150' : ''}`;
        c.style.color = n > 150 ? 'var(--danger)' : '';
      };
      bio.oninput = count;
      count();
      $('[data-cancel]', el).onclick = close;
      $('[data-save]', el).onclick = async () => {
        const v = (k) => $(`[data-f="${k}"]`, el).value.trim();
        close();
        await run(() => V.call('content:update', { profile: { name: v('name'), handle: v('handle'), bio: bio.value.trim() } }));
        toast('Perfil guardado.', 'ok');
      };
    },
  });
}

