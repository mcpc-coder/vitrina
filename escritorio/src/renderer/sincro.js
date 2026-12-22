'use strict';
// «Móvil y ordenador a la vez», en Ajustes. La misma caja en Windows y en el móvil.
const SINCRO_CLAVE_WEB = 'https://github.com/settings/personal-access-tokens/new?name=VITRINA&description=Sincronizar+VITRINA&contents=write&expires_in=365';
const SINCRO_REPO_WEB = 'https://github.com/new?name=vitrina-datos&visibility=private';
const sincroS = () => S.sincro || {};

function sincroBoxHtml() {
  const s = sincroS();
  const otro = V.movil ? 'el ordenador' : 'el móvil';
  const web = (que, url, texto) => (V.movil ? `<a class="btn small" href="${url}" target="_blank" rel="noopener">${icon('globe')}${texto}</a>` : `<button type="button" class="btn small" data-sin="${que}">${icon('globe')}${texto}</button>`);
  if (s.activo) {
    const [cls, txt] =
      s.estado === 'error'
        ? ['mal', esc(s.error)]
        : s.estado === 'sin-red'
          ? ['aviso', esc(s.error)]
          : s.estado === 'trabajando'
            ? ['espera', 'Pasando los cambios…']
            : ['bien', `Al día.${s.cambio ? ` Último cambio: ${esc(fmtWhen(s.cambio))}.` : ''}`];
    return `<p class="cf-l ${cls}"><i></i><span>${txt}</span></p>
      ${(s.grandes || []).length ? `<p class="cf-l aviso"><i></i><span>Demasiado grandes para pasarlas (van sus datos, no la página): ${esc(s.grandes.join(', '))}.</span></p>` : ''}
      <div class="row">
        <button type="button" class="btn small" data-sin="ya">${icon('refresh')}Poner al día ahora</button>
        <button type="button" class="btn small ghost" data-sin="quitar">Dejar de sincronizar aquí</button>
      </div>`;
  }
  return `<p class="hint">Lo que cambies aquí aparece en ${otro}, y al revés. Los datos pasan cifrados por un repositorio privado de tu GitHub: sin la contraseña que pongas abajo no se pueden leer.</p>
    <div class="row">${V.movil ? '' : web('repo', SINCRO_REPO_WEB, '1. Crear el repositorio')}${web('clave', SINCRO_CLAVE_WEB, V.movil ? `Crear la clave de este ${APARATO}` : '2. Crear la clave')}</div>
    <p class="hint">${V.movil ? '' : 'El repositorio se llama «vitrina-datos» y tiene que ser <b>privado</b>. '}Al crear la clave: en «Repository access» elige «Only select repositories» y marca solo «vitrina-datos»; en permisos, «Contents» tiene que poner «Read and write». Cada aparato puede tener la suya: si pierdes ${V.movil ? `el ${APARATO}` : 'el móvil'}, borras solo esa.</p>
    <label class="field"><span>Clave de GitHub</span><input data-sin-token type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…"></label>
    <label class="field"><span>Contraseña de sincronización · la misma en todos los aparatos, 10 letras o más</span><input data-sin-pass type="password" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
    <p class="hint">Apúntala: si se olvida, nadie puede recuperarla. Tus datos de este aparato no se pierden, pero habría que volver a conectar.</p>
    <p class="cf-l mal" data-sin-mal role="alert" hidden><i></i><span></span></p>
    <div class="row"><button type="button" class="btn small primary" data-sin="conectar">${icon('link')}Conectar</button><button type="button" class="btn small ghost" data-sin="ver">${icon('eye')}Ver lo escrito</button></div>`;
}
function sincroBoxRefresh() {
  const el = document.getElementById('sincro-box');
  if (!el || el.dataset.ocupada) return;
  const html = sincroBoxHtml();
  if (el._html === html) return;
  el._html = html;
  el.innerHTML = html;
}
function sincroBoxMount(el) {
  sincroBoxRefresh();
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-sin]');
    if (!b || b.disabled) return;
    const que = b.dataset.sin;
    let t = null;
    const mal = $('[data-sin-mal]', el);
    if (que === 'ver') {
      for (const i of [$('[data-sin-token]', el), $('[data-sin-pass]', el)]) i.type = i.type === 'password' ? 'text' : 'password';
      return;
    }
    if (mal) mal.hidden = true;
    try {
      if (que === 'clave' || que === 'repo') return void (await V.call('sincro:web', que));
      if (que === 'quitar' && !(await confirmModal({ title: 'Dejar de sincronizar', text: 'Este aparato se queda con lo que tiene ahora y deja de recibir y mandar cambios. No se borra nada.', ok: 'Dejar de sincronizar' }))) return;
      b.disabled = true;
      if (que === 'conectar') {
        const token = $('[data-sin-token]', el).value;
        const clave = $('[data-sin-pass]', el).value;
        el.dataset.ocupada = '1'; // lo escrito no se borra mientras tanto
        t = toast('Conectando y juntando los datos…', 'work', { ms: 0 });
        const r = await V.call('sincro:conectar', { token, clave });
        toast(r.nueva ? `Conectado. ${plural(r.webs, 'web guardada', 'webs guardadas')} y listas para el otro aparato.` : `Conectado. Ahora aquí hay ${plural(r.webs, 'web', 'webs')}.`, 'ok', { ms: 8000 });
      } else if (que === 'ya') {
        await V.call('sincro:ya');
        toast('Todo al día.', 'ok');
      } else if (que === 'quitar') await V.call('sincro:quitar');
    } catch (x) {
      // Al conectar, el motivo se queda escrito junto al botón: así da tiempo a leerlo y corregirlo.
      if (que === 'conectar' && mal && mal.isConnected) {
        $('span', mal).textContent = x.message;
        mal.hidden = false;
        mal.scrollIntoView({ block: 'center' });
      } else toast(x.message, 'error', { ms: 9000 });
    } finally {
      if (t) t.close();
      delete el.dataset.ocupada;
      if (b.isConnected) b.disabled = false;
      sincroBoxRefresh();
    }
  });
}
// Si la sincronización se para por algo que tiene que arreglar el usuario, se dice una vez.
let sincroAviso = '';
V.on('cambios', () =>
  setTimeout(() => {
    sincroBoxRefresh();
    const s = sincroS();
    const x = s.activo && s.estado === 'error' ? s.error : '';
    if (x && x !== sincroAviso && !document.getElementById('sincro-box')) toast(`Sincronización parada: ${x}`, 'error', { ms: 12000, action: { label: 'Ajustes', fn: () => ajustesModal('sincro') } });
    sincroAviso = x;
  }, 0)
);
