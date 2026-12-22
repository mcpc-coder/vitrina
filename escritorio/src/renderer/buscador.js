'use strict';
// El buscador (Ctrl+K): webs, teléfonos, notas, negocios del estudio, ideas, vistas y acciones, todo con el teclado.
// Solo define funciones; usa las utilidades de app.js, ventas.js, webs.js y revision.js.

const recientes = {
  lista: () => store.get('recientes', []).filter((id) => proj(id)),
  apunta: (id) => store.set('recientes', [id, ...store.get('recientes', []).filter((x) => x !== id)].slice(0, 6)),
};

function accionesBuscador() {
  const rev = porRevisar();
  const d = hoyData();
  const a = (ic, t, fn, extra = '', sub = '') => ({ tipo: 'accion', icon: ic, t, sub, fn, busca: normTxt(`${t} ${extra}`) });
  return [
    rev.length && a('eye', `Revisar las webs que esperan (${rev.length})`, () => (go('hoy'), ACTIONS.preview(rev[0].id)), 'visto bueno repasar'),
    d.enviar.length && a('wa', `Escribir a las que tocan (${d.enviar.length})`, () => ((ui.cola = 'mensaje'), go('hoy')), 'enviar mensaje whatsapp'),
    d.seguimiento.length && a('reloj', `Mandar los recordatorios (${d.seguimiento.length})`, () => ((ui.cola = 'recordatorio'), go('hoy')), 'seguimiento volver a escribir'),
    ...Object.entries(VISTAS).map(([k, v], i) => ({ ...a({ hoy: 'hoy', webs: 'muro', estadisticas: 'datos', zonas: 'map', mejoras: 'wand', ideas: 'bulb', contenido: 'megaphone' }[k], `Ir a ${v.nombre}`, () => go(k), 'vista'), tecla: `Ctrl ${i + 1}` })),
    a('plus', 'Añadir una web', () => webModal(), 'nueva carpeta zip plantilla'),
    a('bulb', 'Apuntar una idea', () => ideaModal(), 'nueva'),
    a('wand', 'Pedir una mejora', () => mejoraModal(null), 'cambiar claude'),
    a('undo', 'Deshacer lo último', () => deshacer(), 'ctrl z'),
    a(temaDe() === 'dia' ? 'luna' : 'sun', temaDe() === 'dia' ? 'Apagar la luz (noche)' : 'Encender la luz (día)', () => $('#btn-luz').click(), 'tema oscuro claro modo'),
    a('gear', 'Abrir Ajustes', () => ajustesModal(), 'configuracion plantillas mensajes 3d'),
    a('cloud', 'Abrir Cloudflare', () => ACTIONS['cf-open'](), 'publicar navegador'),
    a('refresh', 'Buscar cambios en las carpetas', () => $('#btn-sync').click(), 'sincronizar'),
    a('folder', 'Abrir el buzón', () => V.call('buzon:open'), 'carpeta'),
    a('folder', 'Abrir la biblioteca', () => V.call('library:open'), 'carpeta'),
    d.subir.length && a('zip', `Guardar todos los ZIP (${d.subir.length})`, () => zipTodos(), 'descargar subir'),
    ...((S.settings && S.settings.filtros) || []).map((f) => a('filtro', `Filtro: ${f.nombre}`, () => { fw = { ...filtroVacio(), ...f }; delete fw.nombre; go('webs'); }, 'webs guardado')),
  ].filter(Boolean);
}
// Cuánto casa un texto con lo escrito: todas las palabras tienen que estar; suma si empieza igual.
function puntos(texto, nombre, palabras) {
  let n = 0;
  for (const w of palabras) {
    const i = texto.indexOf(w);
    if (i < 0) return 0;
    n += i === 0 || texto[i - 1] === ' ' ? 2 : 1;
    if (nombre.startsWith(w)) n += 6;
    else if (nombre.includes(' ' + w)) n += 4;
    else if (nombre.includes(w)) n += 2;
  }
  return n;
}
function buscarTodo(q) {
  const palabras = palabrasDe(q);
  const cifras = q.replace(/\D/g, '');
  const tel = cifras.length >= 3 && cifras.length >= q.replace(/\s/g, '').length - 1 ? cifras.replace(/^34(?=\d{9}$)/, '') : '';
  const web = (p) => ({ tipo: 'web', p, t: p.name });
  const acc = accionesBuscador();
  if (!palabras.length) {
    const r = recientes.lista().map((id) => web(proj(id)));
    return [r.length && ['Últimas que abriste', r], ['Hacer', acc.slice(0, 12)]].filter(Boolean);
  }
  const orden = (L) => L.filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  const webs = orden(S.projects.map((p) => ({ ...web(p), n: tel ? (textoWeb(p).split(' ').some((x) => /^\d{6,}$/.test(x) && x.includes(tel)) ? 9 : 0) : puntos(textoWeb(p), normTxt(p.name), palabras) })));
  const conWeb = new Set(S.projects.map((p) => normTxt(p.name)));
  const pros = orden(
    ((S.prospectos && S.prospectos.prospectos) || [])
      .filter((x) => !conWeb.has(normTxt(x.negocio)))
      .map((x) => {
        const nom = normTxt(x.negocio);
        return { tipo: 'negocio', x, t: x.negocio, n: tel ? (String(x.telefono || '').replace(/\D/g, '').includes(tel) ? 8 : 0) : puntos(`${nom} ${normTxt([x.sector, x.pueblo, x.zona].join(' '))}`, nom, palabras) };
      })
  );
  const ideas = orden(S.ideas.map((i) => ({ tipo: 'idea', i, t: i.title, n: tel ? 0 : puntos(normTxt([i.title, i.client, i.description].join(' ')), normTxt(i.title), palabras) })));
  const hacer = tel ? [] : orden(acc.map((x) => ({ ...x, n: puntos(x.busca, normTxt(x.t), palabras) })));
  const g = [webs.length && ['Webs', webs.slice(0, 14)], hacer.length && ['Hacer', hacer.slice(0, 6)], ideas.length && ['Ideas', ideas.slice(0, 5)], pros.length && ['Negocios del estudio, sin web hecha', pros.slice(0, 10)]].filter(Boolean);
  // Si una acción casa mejor que cualquier web («ajustes»), va delante.
  if (hacer.length && webs.length && hacer[0].n > webs[0].n) g.sort((a, b) => (b[0] === 'Hacer') - (a[0] === 'Hacer'));
  return g;
}

let buscando = null;
function abrirBuscador() {
  if (buscando) return buscando();
  closeMenu();
  let plano = [];
  let sel = 0;
  const cerrar = modal({
    title: '',
    clase: 'buscador',
    foco: false,
    body: `<label class="b-in">${icon('search')}<input placeholder="Nombre, teléfono, sector, o lo que quieras hacer" spellcheck="false" aria-label="Buscar"></label>
      <div class="b-res" role="listbox"></div>
      <div class="b-pie"><span><kbd>↑</kbd><kbd>↓</kbd>moverte</span><span data-k1><kbd>↵</kbd><em></em></span><span data-k2><kbd>Ctrl ↵</kbd><em></em></span><span><kbd>Esc</kbd>cerrar</span></div>`,
    alCerrar: () => (buscando = null),
    onMount(el, close) {
      const q = $('input', el);
      const res = $('.b-res', el);
      const ayuda = { web: ['su ficha de venta', 'vista previa'], negocio: ['copiar su nombre', 'verlo en Zonas'], idea: ['abrirla', ''], accion: ['hacerlo', ''] };
      const marca = (mueve) => {
        $$('.b-item', res).forEach((b, i) => {
          b.classList.toggle('on', i === sel);
          if (i === sel && mueve) b.scrollIntoView({ block: 'nearest' });
        });
        const x = plano[sel];
        const [a, b] = x ? ayuda[x.tipo] : ['', ''];
        $('[data-k1]', el).hidden = !a;
        $('[data-k2]', el).hidden = !b;
        $('[data-k1] em', el).textContent = a;
        $('[data-k2] em', el).textContent = b;
      };
      const item = (x, i) => {
        if (x.tipo === 'web') {
          const p = x.p;
          const s = sale(p);
          const m = miniUrl(p);
          const tel = s.telefono || s.whatsapp;
          return `<button class="b-item" role="option" data-i="${i}"><span class="b-mini">${m ? `<img src="${m}" alt="" decoding="async">` : ''}</span><span class="b-t">${esc(p.name)}<small>${esc([s.sector, s.pueblo, tel && telBonito(tel)].filter(Boolean).join(' · ') || p.client || '')}</small></span><span class="b-et">${aro(etapaDe(p))}${esc(ETAPAS[etapaDe(p)].label)}</span></button>`;
        }
        if (x.tipo === 'negocio') return `<button class="b-item" role="option" data-i="${i}">${icon('pin')}<span class="b-t">${esc(x.t)}<small>${esc([x.x.sector, x.x.pueblo, x.x.zona, x.x.telefono && telBonito(x.x.telefono)].filter(Boolean).join(' · '))}</small></span><span class="b-et">${x.x.prob == null ? '' : esc(pct(x.x.prob))}</span></button>`;
        if (x.tipo === 'idea') return `<button class="b-item" role="option" data-i="${i}">${icon('bulb')}<span class="b-t">${esc(x.t)}<small>${esc(x.i.client || '')}</small></span></button>`;
        return `<button class="b-item" role="option" data-i="${i}">${icon(x.icon)}<span class="b-t">${esc(x.t)}</span>${x.tecla ? `<kbd>${x.tecla}</kbd>` : ''}</button>`;
      };
      const pinta = () => {
        const g = buscarTodo(q.value);
        plano = g.flatMap((x) => x[1]);
        sel = 0;
        let n = 0;
        res.innerHTML = plano.length ? g.map(([t, L]) => `<div class="b-grupo"><h4>${esc(t)}</h4>${L.map((x) => item(x, n++)).join('')}</div>`).join('') : `<p class="b-nada">No encuentro «${esc(q.value.trim())}» ni en tus webs ni en el estudio.</p>`;
        res.scrollTop = 0;
        marca();
      };
      const hace1 = (i, ctrl) => {
        const x = plano[i];
        if (!x) return;
        close();
        if (x.tipo === 'web') {
          recientes.apunta(x.p.id);
          if (ctrl && x.p.hasFiles) abrePrevia(x.p.id);
          else ventaModal(x.p.id);
        } else if (x.tipo === 'negocio') {
          if (ctrl) {
            ui.zona = puebloKey(x.x.pueblo);
            const z = ui.zona;
            if (ui.view !== 'zonas') go('zonas');
            ui.zona = z;
            ui.animate = true;
            render();
          } else copy(x.x.negocio + (x.x.pueblo ? ', ' + x.x.pueblo : ''), 'Nombre copiado.');
        } else if (x.tipo === 'idea') {
          if (x.i.convertedTo && proj(x.i.convertedTo)) ventaModal(x.i.convertedTo);
          else ideaModal(x.i);
        } else x.fn();
      };
      q.oninput = pinta;
      el.addEventListener('keydown', (e) => {
        const n = plano.length;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          if (n) sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
          marca(true);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          hace1(sel, e.ctrlKey);
        }
      });
      res.addEventListener('pointermove', (e) => {
        const b = e.target.closest('.b-item');
        if (b && +b.dataset.i !== sel) (sel = +b.dataset.i), marca();
      });
      res.addEventListener('click', (e) => {
        const b = e.target.closest('.b-item');
        if (b) hace1(+b.dataset.i, e.ctrlKey);
      });
      pinta();
      q.focus();
    },
  });
  buscando = cerrar;
}
