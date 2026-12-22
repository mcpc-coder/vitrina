"""La app en el motor de Safari (WebKit, como en un iPhone): habla con GitHub y se conecta. GitHub de mentira y datos inventados."""
import subprocess, sys
from playwright.sync_api import sync_playwright
from comun import RAIZ, CAPT, Movil, servidor

API, TOKEN, CLAVE = 'http://127.0.0.1:9392', 'github_pat_prueba_0000000000000000', 'Una contraseña larga 1'
GH = subprocess.Popen(['node', str(RAIZ / 'movil/pruebas/github_falso.mjs'), '9392'], stdout=subprocess.PIPE)
GH.stdout.readline()
mal = 0


def ok(si, t, x=''):
    global mal
    mal += not si
    print('  bien ' if si else '  MAL  ', t, '' if si else x)


def puente(r):
    try:
        r.fulfill(response=r.fetch(url=r.request.url.replace('https://api.github.com', API)))
    except Exception:
        try:
            r.abort()
        except Exception:  # la página se ha recargado a media petición
            pass


VE = "window.vitrina.call('state').then(s=>s.projects.map(p=>p.name+p.hasFiles).sort().join())"
CONECTA = "([token,clave])=>window.vitrina.call('sincro:conectar',{token,clave}).then(r=>JSON.stringify(r),e=>'ERROR '+e.message)"
try:
    with sync_playwright() as pw:
        _s, url = servidor()
        a = Movil(pw, url)
        a.ctx.route('https://api.github.com/**', puente)
        a.abre().presenta()
        a.trae(RAIZ / '.pruebas/copia.zip')  # la deja «caminos.py copia»
        print('primero:', a.js(CONECTA, [TOKEN, CLAVE]))
        nav = pw.webkit.launch()
        ctx = nav.new_context(**pw.devices['iPhone 13'], locale='es-ES', service_workers='block')
        pg = ctx.new_page()
        pg.set_default_timeout(15000)
        err = []
        pg.on('pageerror', lambda e: err.append(str(e)[:300]))
        pg.on('console', lambda m: m.type == 'error' and 'interactive-widget' not in m.text and err.append(m.text[:300]))
        pg.goto(url)
        pg.wait_for_selector('[data-conecta]')
        # contra el GitHub de verdad, con una clave que no existe: tiene que contestar GitHub, no «sin conexión»
        r = pg.evaluate(CONECTA, ['github_pat_' + 'x' * 30, CLAVE])
        ok('Sin conexi' not in r and r.startswith('ERROR'), 'Safari habla con el GitHub de verdad', r)
        print('        ', r)
        err.clear()
        ctx.route('https://api.github.com/**', puente)
        pg.click('[data-conecta]')
        pg.fill('[data-sin-token]', TOKEN)
        pg.fill('[data-sin-pass]', 'otra contraseña')
        pg.click('[data-sin="conectar"]')
        pg.wait_for_selector('[data-sin-mal]:visible')
        ok('no es la de la sincronizaci' in pg.inner_text('[data-sin-mal]'), 'si la contraseña no es, lo dice y se queda escrito', pg.inner_text('[data-sin-mal]'))
        pg.click('[data-sin="ver"]')
        ok(pg.get_attribute('[data-sin-pass]', 'type') == 'text' and pg.input_value('[data-sin-pass]') == 'otra contraseña', 'se puede ver lo escrito y no se borra')
        pg.screenshot(path=str(CAPT / 'safari-mal.png'))
        pg.fill('[data-sin-token]', ' ' + TOKEN + '\n')
        pg.fill('[data-sin-pass]', CLAVE)
        pg.click('[data-sin="conectar"]')
        try:
            pg.wait_for_selector('[data-sin="ya"]', timeout=30000)
            ok(True, 'conecta')
        except Exception:
            ok(False, 'conecta', pg.locator('.toast').all_inner_texts())
        pg.screenshot(path=str(CAPT / 'safari.png'))
        ok(pg.evaluate(VE) == a.js(VE) != '', 'y tiene las mismas webs, con su página', [pg.evaluate(VE), a.js(VE)])
        pg.wait_for_timeout(1500)
        pg.reload()
        pg.wait_for_timeout(3000)
        ok(pg.evaluate("window.vitrina.call('state').then(s=>s.sincro.activo)") is True, 'sigue conectado al volver a abrir')
        ok(not err, 'sin errores', err)
        nav.close()
        a.cierra()
finally:
    GH.kill()
print('SAFARI', 'BIEN' if not mal else f'MAL ({mal})')
sys.exit(1 if mal else 0)
