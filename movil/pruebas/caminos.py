"""Pruebas de principio a fin, pulsando como una persona. Uso: python movil/pruebas/caminos.py camino|copia|cerrar|muchas|version"""
import sys, json, time, shutil, tempfile, urllib.parse, datetime, zipfile, io, re
from comun import *

mal = []


def vale(que, bien, detalle=''):
    print(('  bien  ' if bien else '  MAL   ') + que + (f' → {detalle}' if detalle != '' and not bien else ''))
    if not bien:
        mal.append(que)


def anade(m, z, nombre):
    pg = m.pg
    pg.click('[data-view=webs]')
    pg.locator('#main .btn:has-text("Añadir")').first.click()
    with pg.expect_file_chooser() as f:
        pg.click('#picked')
    f.value.set_files(str(ARCH / f'{z}.zip'))
    pg.fill('[data-f=name]', nombre)
    pg.click('.modal [data-save]')
    pg.wait_for_selector('.modal', state='detached')


# Todo lo guardado, tal cual: metadatos y archivos con su huella.
TODO = '''async () => {
  const s = await V.call('state');
  const r = await V.call('copia:hacer');
  const b = new Uint8Array(await r.blob.arrayBuffer());
  let t = ''; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(t);
}'''


def saca(m):
    import base64
    z = zipfile.ZipFile(io.BytesIO(base64.b64decode(m.js(TODO))))
    assert z.testzip() is None
    return {n: z.read(n) for n in z.namelist()}


def camino(pw, url):
    m = Movil(pw, url)
    pg = m.pg
    pg.clock.install(time=datetime.datetime(2026, 12, 22, 10, 0))
    m.abre().presenta()
    anade(m, 'pan-luna', 'Panadería Luna Ñandú')
    m.trae(ARCH / 'pan-luna.txt')
    web = 'S.projects[0]'
    vale('la ficha completa la web añadida, sin duplicarla', m.js('S.projects.length') == 1 and m.js(web + '.sale.whatsapp') != '')
    # sin verla no hay visto bueno
    pg.click('[data-view=hoy]')
    sin = m.js(f"V.call('sale:vistoBueno', {web}.id, {web}.filesUpdatedAt).then(()=>'dado',e=>e.message)")
    vale('sin ver la web no deja dar el visto bueno', sin != 'dado', sin)
    noenv = m.js(f"V.call('sale:open', {web}.id, 'whatsapp', 'hola').then(()=>'abierto',e=>e.message)")
    vale('sin visto bueno no deja escribir', noenv != 'abierto' and not m.js('__abiertas.length'), noenv)
    pg.click('#h-frente [data-act=vb-ver]')
    m.espera('!!(ui.pv && ui.pv.panes[0] && ui.pv.panes[0].cargada)')
    marco = [f for f in pg.frames if f != pg.main_frame][-1]
    vale('la web guardada se ve con su javascript', 'javascript funciona' in marco.inner_text('#js'), marco.inner_text('#js'))
    vale('y no puede tocar la app', marco.inner_text('#padre') == 'aislada', marco.inner_text('#padre'))
    vale('sus imágenes cargan', marco.evaluate('document.querySelector("#foto").naturalWidth') > 0)
    vale('su css carga', marco.evaluate('getComputedStyle(document.body).backgroundColor') == 'rgb(138, 75, 42)')
    marco.click('#ir')
    pg.wait_for_timeout(500)
    vale('sus enlaces internos bajan por la página', marco.evaluate('scrollY') > 500)
    m.foto('camino-previa')
    pg.click('#pv-vb')
    m.espera(web + '.sale.etapa === "por-subir"')
    vale('visto bueno dado: pasa a «Por subir»', True)
    if m.js('ui.view') != 'hoy':
        pg.click('[data-act=pv-back], .pv-bar > .redondo')
    pg.wait_for_timeout(400)
    m.foto('camino-publicar')
    # sacar el ZIP
    pg.click('#h-frente [data-act=zip]')
    with pg.expect_download() as d:
        pg.click('[data-guarda]')
    z = zipfile.ZipFile(d.value.path())
    vale('el ZIP lleva index.html en la raíz', 'index.html' in z.namelist() and 'css/estilo.css' in z.namelist(), z.namelist())
    pg.wait_for_selector('.modal', state='detached')
    pg.fill('#h-frente [data-url], #h-frente .url-in input', 'pan-luna-prueba.pages.dev')
    pg.click('#h-frente .url-in .btn')
    m.espera(web + '.sale.etapa === "subida"')
    vale('pegar la dirección la pasa a «Por enviar»', m.js(web + '.sale.url').startswith('https://pan-luna-prueba.pages.dev'), m.js(web + '.sale.url'))
    pg.wait_for_timeout(500)
    m.foto('camino-enviar')
    b = pg.locator('#h-frente [data-act=wa]').bounding_box()
    vale('el botón grande está al alcance del pulgar', b['y'] > 844 * .5 and b['y'] + b['height'] < 844 - 62, b)
    pg.click('#h-frente [data-act=wa]')
    m.espera('__abiertas.length > 0')
    u = urllib.parse.urlsplit(m.js('__abiertas[0]'))
    texto = urllib.parse.parse_qs(u.query)['text'][0]
    espera = 'Hola, ¿qué tal?\n\nHe preparado una web para Panadería Luna Ñandú: niños, piñas & 100 % cariño.\nhttps://pan-luna-prueba.pages.dev\n¡Un saludo!'
    vale('wa.me con el número bien', u.netloc == 'wa.me' and re.fullmatch(r'/34600000001', u.path) is not None, u.netloc + u.path)
    vale('y el mensaje exacto (tildes, eñes, & % y saltos)', texto.replace('.dev/', '.dev') == espera, texto)
    m.espera(web + '.sale.etapa === "enviada"')
    vale('queda como enviada', True)
    pg.click('.toast .btn')
    m.espera(web + '.sale.etapa === "subida"')
    vale('«Deshacer» la devuelve a por enviar', True)
    pg.wait_for_timeout(400)
    pg.click('#h-frente [data-act=wa]')
    m.espera(web + '.sale.etapa === "enviada"')
    vale('se vuelve a enviar', m.js('__abiertas.length') == 2)
    # cambia la fecha: 3 días y pico después toca el recordatorio
    vale('hoy aún no toca recordatorio', not pg.locator('#h-frente [data-act=wa]').count())
    pg.clock.set_system_time(datetime.datetime(2026, 12, 25, 11, 0))
    m.abre()
    vale('a los 3 días toca el recordatorio', pg.locator('#h-frente [data-act=wa]').count() == 1)
    m.foto('camino-recordatorio')
    m.js('window.__abiertas = []')
    pg.click('#h-frente [data-act=wa]')
    m.espera('__abiertas.length > 0')
    t = urllib.parse.parse_qs(urllib.parse.urlsplit(m.js('__abiertas[0]')).query)['text'][0]
    vale('con el texto del recordatorio', t.startswith('¿Pudiste verla? https://'), t)
    pg.wait_for_timeout(500)
    # un aviso propio para mañana
    m.js(f'ventaModal({web}.id, "aviso")')
    pg.fill('[data-aviso-nota]', 'Llamar por la mañana')
    pg.click('[data-aviso-en="1"]')
    pg.wait_for_timeout(300)
    pg.click('.modal [data-cancel] >> nth=-1')
    pg.clock.set_system_time(datetime.datetime(2026, 12, 26, 10, 0))
    m.abre()
    pg.wait_for_timeout(300)
    vale('el aviso sale al día siguiente', 'Llamar por la mañana' in pg.inner_text('#main'), pg.inner_text('#h-frente')[:200])
    m.foto('camino-aviso')
    # respondió y vendida, desde la lista
    m.js("document.querySelector('.fila.marcha, #main').scrollIntoView()")
    pg.locator('[data-act=resp][data-e=respondio], [data-r=respondio], .res:has-text("Respondió")').first.click()
    m.espera(web + '.sale.etapa === "respondio"')
    vale('apuntar «Respondió»', True)
    pg.wait_for_timeout(500)
    m.foto('camino-respondio')
    pg.locator('.res:has-text("Vendida")').first.click()
    pg.wait_for_selector('.modal.fiesta')
    pg.wait_for_timeout(600)
    m.foto('camino-vendida')
    pg.locator('.modal.fiesta input').first.fill('175')
    pg.locator('.modal.fiesta input').first.press('Enter')
    m.espera(web + '.sale.importe === 175')
    vale('vendida con su importe', m.js(web + '.sale.etapa') == 'vendida')
    # si la web cambia, el visto bueno se pierde
    m.js('while (modals.length) modals[modals.length-1]()')
    m.js(f'webMenu({web}.id, main)')
    with pg.expect_file_chooser() as f:
        pg.click('.menu button:has-text("Cambiar sus archivos")')
    f.value.set_files(str(ARCH / 'suelta.html'))
    pg.wait_for_timeout(800)
    r = m.js(f'(() => {{ const v = vbDe({web}); return [v.aprobada, v.revisar] }})()')
    vale('si la web cambia hay que darlo otra vez', r[0] is False, r)
    # a mano, solo con la dirección
    m.js("webModal()")
    pg.click('[data-src=nada]')
    pg.fill('[data-f=name]', 'Bar <img src=x onerror=window.__colado=1>')
    pg.fill('[data-v=telefono]', '910 00 00 00')
    pg.fill('[data-v=url]', 'https://ejemplo.invalid/')
    pg.click('.modal [data-save]')
    pg.wait_for_selector('.modal', state='detached')
    pg.wait_for_timeout(500)
    bar = m.js("(() => { const p = S.projects.find(p => p.name.startsWith('Bar')); return [p.soloUrl, p.sale.url, p.sale.canal, p.sale.etapa] })()")
    vale('una web solo con nombre, teléfono y dirección', bar[0] and bar[1].startswith('https://ejemplo.invalid') and bar[2] == 'llamada', bar)
    for v in ('hoy', 'webs', 'zonas', 'estadisticas'):
        pg.click(f'[data-view={v}]')
        pg.wait_for_timeout(200)
    vale('lo que entra es texto: no se ejecuta nada', not m.js('window.__colado'))
    m.errores[:] = [e for e in m.errores if 'ejemplo.invalid' not in e and 'ERR_NAME' not in e]
    vale('sin errores en la consola', not m.errores, m.errores[:4])
    m.cierra()


def copia(pw, url):
    m = Movil(pw, url)
    pg = m.pg
    m.abre().presenta()
    for z, n in (('pan-luna', 'Panadería Luna Ñandú'), ('taller-tuerca', 'Taller La Tuerca Feliz')):
        anade(m, z, n)
    m.trae(ARCH / 'pan-luna.txt', ARCH / 'taller-tuerca.txt', ARCH / 'prospectos.txt')
    m.js("V.call('sale:update', S.projects[0].id, {importe: 90, sector: 'Señalética'})")
    m.js("V.call('mejora:crear', {alcance:'web', web: S.projects[0].id, texto:'Más grande'}).catch(e=>console.log(e.message))")
    m.js("V.call('idea:create', {title:'Idea ñ', concept:'x'}).catch(e=>console.log(e.message))")
    pg.wait_for_timeout(300)
    antes = saca(m)
    m.js('copiaModal()')
    with pg.expect_download() as d:
        pg.click('[data-guarda]')
    zipf = RAIZ / '.pruebas/copia.zip'
    d.value.save_as(zipf)
    pg.wait_for_timeout(600)
    vale('la copia queda apuntada', m.js('S.movil.copia') > 0)
    nom = zipfile.ZipFile(zipf).namelist()
    vale('tiene la forma de la carpeta de Windows', any(n.endswith('vitrina.json') for n in nom) and any('/webs/' in n or n.startswith('webs/') for n in nom), nom[:8])
    # archivos que no valen: no tocan nada
    m.js("webModal()")
    m.js('while (modals.length) modals[modals.length-1]()')
    for malo in ('roto.zip', 'otra-cosa.zip', 'suelta.html'):
        r = m.js('''async ([t, n]) => { const b = Uint8Array.from(atob(t), (c) => c.charCodeAt(0)); try { await V.call('traer:mirar', [new File([b], n)], ''); return 'ENTRA' } catch (e) { return e.message } }''',
                 [__import__('base64').b64encode((ARCH / malo).read_bytes()).decode(), malo])
        vale(f'{malo} se rechaza con aviso', r != 'ENTRA', r)
        print('         ', r)
    r = m.js("V.call('traer:mirar', [], '{esto no es').then(()=>'ENTRA', e=>e.message)")
    vale('texto roto se rechaza', r != 'ENTRA', r)
    # una copia cortada por la mitad
    cortada = zipf.read_bytes()[: zipf.stat().st_size // 2]
    r = m.js('''async (t) => { const b = Uint8Array.from(atob(t), (c) => c.charCodeAt(0)); try { await V.call('traer:mirar', [new File([b], 'c.zip')], ''); return 'ENTRA' } catch (e) { return e.message } }''', __import__('base64').b64encode(cortada).decode())
    vale('una copia cortada se rechaza', r != 'ENTRA', r)
    vale('y todo sigue igual', iguala(antes, saca(m)))
    m.cierra()
    # otro móvil, vacío
    m = Movil(pw, url)
    m.abre()
    m.pg.click('.bienvenida [data-trae]')
    with m.pg.expect_file_chooser() as f:
        m.pg.click('[data-elige]')
    f.value.set_files(str(zipf))
    m.pg.wait_for_selector('[data-modo]')
    m.foto('copia-resumen')
    m.pg.click('[data-modo=juntar]')
    m.espera('S.projects.length === 2')
    m.pg.wait_for_timeout(500)
    desp = saca(m)
    vale('recuperada en otro móvil: todo idéntico', iguala(antes, desp, True))
    # juntar dos veces no duplica; sustituir deja lo de la copia
    m.trae(zipf, modo='juntar')
    vale('juntar otra vez no duplica', m.js('S.projects.length') == 2)
    m.js("V.call('project:delete', S.projects[0].id)")
    m.js("V.call('sale:update', S.projects[0].id, {importe: 5})")
    m.pg.evaluate('traerModal()')
    with m.pg.expect_file_chooser() as f:
        m.pg.click('[data-elige]')
    f.value.set_files(str(zipf))
    m.pg.wait_for_selector('[data-modo=sustituir]')
    m.foto('copia-elegir')
    m.pg.click('[data-modo=sustituir]')
    m.pg.locator('.confirma .btn.danger').click()
    m.espera('S.projects.length === 2')
    m.pg.wait_for_timeout(500)
    vale('sustituir deja exactamente la copia', iguala(antes, saca(m), True))
    vale('sin errores', not m.errores, m.errores[:4])
    m.cierra()


def iguala(a, b, di=False):
    """Mismos archivos y mismos datos. No cuenta la configuración propia de cada móvil."""
    if set(a) != set(b):
        print('          archivos distintos:', sorted(set(a) ^ set(b))[:8])
        return False
    for k in a:
        if a[k] == b[k]:
            continue
        if not k.endswith('.json'):
            print('          distinto:', k)
            return False
        x, y = json.loads(a[k]), json.loads(b[k])
        dif = [c for c in set(x) | set(y) if x.get(c) != y.get(c)] if isinstance(x, dict) else ['?']
        if dif:
            hojas = lambda v, p='': {q: w for c, u in (v.items() if isinstance(v, dict) else enumerate(v)) for q, w in hojas(u, f'{p}.{c}').items()} if isinstance(v, (dict, list)) else {p: v}
            hx, hy = hojas({c: x.get(c) for c in dif}), hojas({c: y.get(c) for c in dif})
            print('          distinto en', k, [(q, hx.get(q, '(no está)'), hy.get(q, '(no está)')) for q in sorted(set(hx) | set(hy)) if hx.get(q, 0) != hy.get(q, 0)][:12])
            return False
    return True


def cerrar(pw, url):
    perfil = Path(tempfile.mkdtemp(prefix='vitrina-'))
    m = Movil(pw, url, sw='allow', perfil=perfil)
    m.abre().presenta()
    anade(m, 'pan-luna', 'Panadería Luna Ñandú')
    m.pg.wait_for_timeout(1200)
    m.pg.click('[data-view=hoy]')
    vale('la app se queda guardada en el móvil', m.js("navigator.serviceWorker.ready.then(r => !!r.active)"))
    antes = saca(m)
    # dos ventanas a la vez
    p2 = m.ctx.new_page()
    p2.goto(url)
    p2.wait_for_selector('.tapa', timeout=8000)
    vale('una segunda ventana avisa en vez de mezclar datos', 'ya está abierta' in p2.inner_text('.tapa'))
    p2.click('.tapa .btn')
    p2.wait_for_selector('#h-frente')
    m.pg.wait_for_selector('.tapa')
    vale('«Usar aquí» para la otra', 'otro sitio' in m.pg.inner_text('.tapa'))
    m.cierra()
    m = Movil(pw, url, sw='allow', perfil=perfil)
    m.abre()
    vale('cerrar y abrir conserva los datos', m.js('S.projects.length') == 1 and iguala(antes, saca(m)))
    m.ctx.set_offline(True)
    m.abre()
    vale('sin internet abre', m.js('S.projects.length') == 1)
    m.js('ACTIONS.preview(S.projects[0].id)')
    m.espera('!!(ui.pv && ui.pv.panes[0] && ui.pv.panes[0].cargada)')
    m.pg.click('#pv-vb')
    m.espera('S.projects[0].sale.etapa === "por-subir"')
    vale('sin internet funciona: vista previa y visto bueno', True)
    m.foto('sin-internet')
    m.ctx.set_offline(False)
    m.errores[:] = [e for e in m.errores if 'ERR_INTERNET' not in e]
    vale('sin errores', not m.errores, m.errores[:4])
    m.cierra()
    shutil.rmtree(perfil, ignore_errors=True)


def version(pw, url):
    """Publica una versión nueva con la app abierta: avisa, y al pulsar se pone al día sin perder nada."""
    sw = RAIZ / 'publicado/sw.js'
    era = sw.read_text('utf-8')
    perfil = Path(tempfile.mkdtemp(prefix='vitrina-'))
    try:
        m = Movil(pw, url, sw='allow', perfil=perfil)
        m.abre().presenta()
        anade(m, 'pan-luna', 'Panadería Luna Ñandú')
        m.js("navigator.serviceWorker.ready.then(() => 1)")
        m.pg.reload()
        m.abre()
        sw.write_text(era.replace("'vitrina-", "'vitrina-nueva-", 1) + '\n// otra\n', 'utf-8')
        m.js("navigator.serviceWorker.getRegistration().then(r => r.update()).then(() => 1)")
        m.pg.wait_for_selector('#tira:visible')
        vale('avisa «Hay una versión nueva»', 'versión nueva' in m.pg.inner_text('#tira'))
        m.foto('version-nueva')
        with m.pg.expect_navigation():
            m.pg.click('#tira')
        m.espera('typeof S !== "undefined" && !!S.listo')
        vale('se actualiza y conserva los datos', m.js('S.projects.length') == 1)
        m.pg.wait_for_timeout(600)
        vale('y deja de avisar', not m.pg.locator('#tira:visible').count())
        vale('sin errores', not m.errores, m.errores[:4])
        m.cierra()
    finally:
        sw.write_text(era, 'utf-8')
        shutil.rmtree(perfil, ignore_errors=True)


def muchas(pw, url):
    """200 webs: listas fluidas con el procesador frenado 4 veces."""
    m = Movil(pw, url)
    m.abre().presenta()
    anade(m, 'pan-luna', 'Panadería Luna Ñandú')
    base = saca(m)
    k = [n for n in base if n.endswith('vitrina.json')][0]
    d = json.loads(base[k])
    p0 = d['projects'][0]
    carp = [n for n in base if '/' + p0['id'] in n or p0['slug'] in n]
    sale = dict(base)
    etapas = ['por-revisar', 'por-subir', 'subida', 'enviada', 'respondio', 'interesado', 'vendida', 'no-interesa']
    ids = [p0['id'], p0['slug']]
    for i in range(1, 200):
        p = json.loads(json.dumps(p0))
        p['id'] = p0['id'][:-4] + f'{i:04x}'
        p['slug'] = f"web-{i}"
        p['name'] = f'Negocio inventado {i}'
        p['sale'] = {**p.get('sale', {}), 'etapa': etapas[i % 8], 'telefono': '600000001', 'whatsapp': '34600000001', 'pueblo': ['Madrid', 'Pinto', 'Aranjuez'][i % 3], 'sector': ['Bar', 'Taller', 'Floristería'][i % 3], 'url': 'https://x.pages.dev'}
        for c in ('dir', 'folder', 'carpeta'):
            if c in p and isinstance(p[c], str):
                p[c] = p[c].replace(p0['id'], p['id']).replace(p0['slug'], p['slug'])
        d['projects'].append(p)
        for n in carp:
            sale[n.replace(p0['id'], p['id']).replace(p0['slug'], p['slug'])] = base[n]
    sale[k] = json.dumps(d).encode()
    b = io.BytesIO()
    with zipfile.ZipFile(b, 'w') as z:
        for n, v in sale.items():
            z.writestr(n, v)
    (RAIZ / '.pruebas/muchas.zip').write_bytes(b.getvalue())
    t = time.time()
    m.trae(RAIZ / '.pruebas/muchas.zip', modo='sustituir') if False else None
    m.js('traerModal()')
    with m.pg.expect_file_chooser() as f:
        m.pg.click('[data-elige]')
    f.value.set_files(str(RAIZ / '.pruebas/muchas.zip'))
    m.pg.wait_for_selector('[data-modo=sustituir]')
    m.pg.click('[data-modo=sustituir]')
    m.pg.locator('.confirma .btn.danger').click()
    m.espera('S.projects.length === 200', 40000)
    m.pg.wait_for_timeout(800)
    print(f'          traer 200 webs: {time.time() - t:.1f} s')
    vale('con archivos y portada', m.js('S.projects.filter(p => p.hasFiles && p.cover).length') == 200, m.js('S.projects.filter(p => p.hasFiles).length + " " + S.projects.filter(p => p.cover).length'))
    c = m.ctx.new_cdp_session(m.pg)
    c.send('Emulation.setCPUThrottlingRate', {'rate': 4})
    for v in ('hoy', 'webs', 'zonas', 'estadisticas'):
        ms = m.js('''async (v) => { const t = performance.now(); go(v); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); return performance.now() - t }''', v)
        vale(f'«{v}» abre en menos de 700 ms ({ms:.0f})', ms < 700, ms)
    for modo in ('ficha', 'lista'):
        m.js("go('webs')")
        m.pg.locator('.w-cab .seg button').nth(0 if modo == 'ficha' else 1).click()
        m.pg.wait_for_timeout(500)
        r = m.js('''async () => { const el = document.querySelector('#main'); const t = []; let a = performance.now(); for (let i = 0; i < 90; i++) { el.scrollTop += 60; await new Promise(requestAnimationFrame); const n = performance.now(); t.push(n - a); a = n } t.sort((x, y) => x - y); return [t[45], t[85], document.querySelectorAll('#main *').length] }''')
        vale(f'deslizar en {modo}: {r[0]:.0f} ms de media, {r[1]:.0f} en lo peor, {r[2]} piezas', r[1] < 60, r)
        m.foto('muchas-' + modo)
    vale('sin errores', not m.errores, m.errores[:4])
    m.cierra()


if __name__ == '__main__':
    s, url = servidor()
    with sync_playwright() as pw:
        for n in sys.argv[1:] or ['camino', 'copia', 'cerrar', 'version', 'muchas']:
            print(n.upper())
            try:
                {'camino': camino, 'copia': copia, 'cerrar': cerrar, 'version': version, 'muchas': muchas}[n](pw, url)
            except Exception as e:
                import traceback
                tb = traceback.extract_tb(e.__traceback__)
                l = [x for x in tb if 'caminos.py' in x.filename][-1]
                mal.append(f'{n} se para')
                print(f'  MAL    se para en la línea {l.lineno}: {l.line}\n          {str(e)[:500]}')
    print('TODO BIEN' if not mal else f'{len(mal)} MAL: {mal}')
    sys.exit(1 if mal else 0)
