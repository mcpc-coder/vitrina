"""La VITRINA de Windows y la app del móvil sincronizándose de verdad, con datos inventados y un GitHub de mentira."""
import json, os, shutil, subprocess, sys, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
from comun import RAIZ, CAPT, Movil, servidor, MIRA

P = RAIZ / '.pruebas'
datos, buzon = P / 'datos-sincro', P / 'buzon-sincro'
shutil.rmtree(datos, ignore_errors=True)
shutil.rmtree(buzon, ignore_errors=True)
shutil.copytree(P / 'buzon', buzon)
GH = subprocess.Popen(['node', str(RAIZ / 'movil/pruebas/github_falso.mjs'), '9391'], stdout=subprocess.PIPE)
GH.stdout.readline()
API = 'http://127.0.0.1:9391'
TOKEN, CLAVE = 'github_pat_prueba_0000000000000000', 'una contraseña larga'
env = {**os.environ, 'VITRINA_DATA': str(datos), 'VITRINA_BUZON': str(buzon), 'VITRINA_DESCARGAS': str(P / 'descargas'), 'VITRINA_TEST': '1', 'VITRINA_CDP': '9378', 'VITRINA_GITHUB': API}
env.pop('ELECTRON_RUN_AS_NODE', None)
exe = RAIZ / 'escritorio/node_modules/electron/dist/electron.exe'
mal = 0


def ok(si, t, x=''):
    global mal
    mal += not si
    print('  bien ' if si else '  MAL  ', t, '' if si else x)


def arranca():
    return subprocess.Popen([str(exe), os.environ.get('VITRINA_APP', '.')], cwd=RAIZ / 'escritorio', env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def pagina(pw):
    for _ in range(60):
        try:
            nav = pw.chromium.connect_over_cdp('http://127.0.0.1:9378')
            pg = next((p for c in nav.contexts for p in c.pages if 'index.html' in p.url), None)
            if pg:
                pg.wait_for_selector('.app.lista, .lista .app', timeout=15000)
                return nav, pg
            nav.close()
        except Exception:
            pass
        time.sleep(0.3)
    raise RuntimeError('la VITRINA de prueba no abre')


def hasta(f, que, s=20):
    fin = time.time() + s
    v = None
    while time.time() < fin:
        v = f()
        if v:
            return ok(True, que)
        mo.pg.wait_for_timeout(250)
    ok(False, que, v)


EST = "window.vitrina.call('state').then(s=>s.projects.map(p=>({id:p.id,name:p.name,etapa:p.sale.etapa,tel:p.sale.telefono,dia:(p.sale.diario||[]).length,cover:!!p.cover,has:p.hasFiles,vb:p.vb.aprobada})))"
LLAMA = "([c,...a])=>window.vitrina.call(c,...a).then(r=>r===undefined?null:r)"
proc = arranca()
try:
    with sync_playwright() as pw:
        nav, pc = pagina(pw)
        _s, url = servidor()
        mo = Movil(pw, url)

        def puente(r):
            q = r.request
            try:
                r.fulfill(response=r.fetch(url=q.url.replace('https://api.github.com', API)))
            except Exception:
                r.abort()
        mo.ctx.route('https://api.github.com/**', puente)
        mo.abre()
        fallos = []
        pc.on('pageerror', lambda e: fallos.append(str(e)))
        hasta(lambda: len(pc.evaluate(EST)) == 3, 'el ordenador tiene sus tres webs')

        # Conectar el ordenador por Ajustes, como el usuario
        pc.evaluate("ajustesModal('sincro')")
        time.sleep(0.6)
        pc.screenshot(path=str(CAPT / 'sincro-pc-antes.png'))
        pc.fill('[data-sin-token]', TOKEN)
        pc.fill('[data-sin-pass]', CLAVE)
        pc.click('[data-sin="conectar"]')
        pc.wait_for_selector('[data-sin="ya"]', timeout=20000)
        time.sleep(0.5)
        pc.screenshot(path=str(CAPT / 'sincro-pc.png'))
        pc.keyboard.press('Escape')
        ok(b'github_pat' not in (datos / 'sincro-clave.bin').read_bytes(), 'en Windows la clave queda cifrada')
        ok(TOKEN not in (datos / 'sincro.json').read_text('utf-8'), 'y no está en ningún otro archivo')

        # Conectar el móvil desde la bienvenida
        mo.foto('sincro-bienvenida')
        mo.pg.click('[data-conecta]')
        mo.pg.wait_for_selector('#sincro-box [data-sin-token]')
        mo.pg.wait_for_timeout(400)
        r = [x for x in mo.js(MIRA)]
        ok(not r, 'la pantalla del móvil cabe y se pulsa bien', r)
        mo.foto('sincro-movil-antes')
        mo.pg.fill('[data-sin-token]', TOKEN)
        mo.pg.fill('[data-sin-pass]', CLAVE)
        mo.pg.click('[data-sin="conectar"]')
        mo.pg.wait_for_selector('[data-sin="ya"]', timeout=30000)
        mo.foto('sincro-movil')
        mo.pg.keyboard.press('Escape')
        a, b = pc.evaluate(EST), mo.js(EST)
        clave = lambda l: sorted((x['id'], x['name'], x['etapa'], x['tel'], x['has']) for x in l)
        ok(clave(a) == clave(b), 'el móvil tiene las mismas webs, con su página', [a, b])
        w = next(x['id'] for x in b if 'Luna' in x['name'])
        h = mo.js("(id)=>window.vitrina.call('vista:pagina',id).then(r=>r.html)", w)
        ok('Panadería Luna' in h and 'data:image' in h, 'la web se ve en el móvil con sus imágenes')
        ok(mo.js("window.vitrina.call('state').then(s=>s.prospectos.prospectos.length)") == 15, 'llegan los prospectos')

        # Del móvil al ordenador, sin pulsar nada
        mo.js(LLAMA, ['vista:cargada', w, mo.js("(id)=>window.vitrina.call('state').then(s=>s.projects.find(p=>p.id===id).filesUpdatedAt)", w)])
        mo.js(LLAMA, ['web:aprobar', w])
        mo.js(LLAMA, ['mejora:crear', {'alcance': 'web', 'id': w, 'texto': 'El título más grande', 'imagenes': []}])
        mo.pg.wait_for_timeout(4000)
        pc.evaluate("window.vitrina.call('sincro:ya')")
        hasta(lambda: next(x for x in pc.evaluate(EST) if x['id'] == w)['etapa'] == 'por-subir', 'el visto bueno del móvil llega al ordenador')
        ped = list((buzon / '_sistema/mejoras').glob('*/pedido.json'))
        ok(len(ped) == 1 and json.loads(ped[0].read_text('utf-8'))['web']['carpeta'] == 'pan-luna', 'la mejora queda en el buzón, con su carpeta', ped)

        # Del ordenador al móvil: datos y una versión nueva de la página
        pc.evaluate(LLAMA, ['sale:update', w, {'diario': [{'at': int(time.time() * 1000), 't': 'Llamar el lunes'}]}])
        ix = buzon / 'pan-luna/index.html'
        ix.write_text(ix.read_text('utf-8').replace('<h1>', '<h1>Versión 2 '), 'utf-8')
        pc.evaluate("window.vitrina.call('sync:all')")
        mo.pg.wait_for_timeout(4000)
        mo.js("window.dispatchEvent(new Event('online'))")
        hasta(lambda: next(x for x in mo.js(EST) if x['id'] == w)['dia'] == 1, 'la nota del ordenador llega al móvil sola')
        h = mo.js("(id)=>window.vitrina.call('vista:pagina',id).then(r=>r.html)", w)
        ok('Versión 2' in h, 'y la página nueva también')
        ok(not next(x for x in mo.js(EST) if x['id'] == w)['vb'], 'que pide verla otra vez')

        # Sin internet se sigue trabajando
        urllib.request.urlopen(API + '/_/caida')
        o = next(x['id'] for x in b if 'Tuerca' in x['name'])
        mo.js(LLAMA, ['sale:update', o, {'telefono': '600000099'}])
        pc.evaluate(LLAMA, ['sale:update', o, {'zona': 'Polígono'}])
        mo.pg.wait_for_timeout(4500)
        ok(mo.js("window.vitrina.call('state').then(s=>s.sincro.estado)") == 'sin-red', 'sin conexión lo dice y no molesta')
        urllib.request.urlopen(API + '/_/sana')
        mo.js("window.vitrina.call('sincro:ya')")
        pc.evaluate("window.vitrina.call('sincro:ya')")
        mo.js("window.vitrina.call('sincro:ya')")
        z = "(id)=>window.vitrina.call('state').then(s=>{const p=s.projects.find(p=>p.id===id).sale;return p.telefono+p.zona})"
        ok(mo.js(z, o) == pc.evaluate(z, o) == '600000099Polígono', 'al volver se juntan los dos cambios', [mo.js(z, o), pc.evaluate(z, o)])

        # Cerrar el ordenador nada más cambiar algo: lo manda antes de irse
        f = next(x['id'] for x in b if 'Flores' in x['name'])
        pc.evaluate(LLAMA, ['project:delete', f])
        pc.evaluate('setTimeout(()=>window.close(),50)')
        try:
            proc.wait(15)
        except subprocess.TimeoutExpired:
            ok(False, 'el ordenador cierra')
        mo.js("window.vitrina.call('sincro:ya')")
        ok(len(mo.js(EST)) == 2, 'lo último antes de cerrar llega al móvil', mo.js(EST))
        mo.js(LLAMA, ['idea:create', {'title': 'Idea desde el móvil'}])
        mo.js("window.vitrina.call('sincro:ya')")
        mo.pg.reload()
        mo.espera('typeof S !== "undefined" && !!S.listo')
        ok(mo.js("S.sincro.activo") is True, 'el móvil sigue conectado al volver a abrir')
        proc = arranca()
        nav, pc = pagina(pw)
        hasta(lambda: pc.evaluate("window.vitrina.call('state').then(s=>s.ideas.length)") == 1, 'el ordenador, al abrir, recibe lo del móvil')
        ok(len(pc.evaluate(EST)) == 2, 'y la web quitada no vuelve a entrar del buzón')
        for q in (pc, mo.pg):
            q.evaluate("S.sincro={activo:true,estado:'error',error:'prueba de aviso'}; 0")
        hasta(lambda: pc.evaluate("typeof sincroAviso") == 'string' and mo.js("typeof sincroAviso") == 'string', 'el aviso de parada está puesto en los dos')
        x = json.loads(urllib.request.urlopen(API + '/_/log').read())
        ok(not any(s in x['todo'] for s in ('Luna', '600000', 'Tuerca', '<h1>', 'pan-luna')), 'en la nube no hay nada legible')
        ok(not fallos, 'sin errores en el ordenador', fallos)
        e = [y for y in mo.errores if '503' not in y]
        ok(not e, 'sin errores en el móvil', e)
        mo.cierra()
        nav.close()
finally:
    subprocess.run(['taskkill', '/PID', str(proc.pid), '/T', '/F'], capture_output=True)
    GH.kill()
print('SINCRO', 'BIEN' if not mal else f'MAL ({mal})')
sys.exit(1 if mal else 0)
