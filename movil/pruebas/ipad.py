"""La app en un iPad (motor de Safari): de pie, tumbado, girándolo y compartiendo pantalla. Datos inventados."""
import sys
from playwright.sync_api import sync_playwright
from comun import RAIZ, CAPT, MIRA, Movil, servidor

mal = 0


def ok(si, t, x=''):
    global mal
    mal += not si
    print('  bien ' if si else '  MAL  ', t, '' if si else x)


FORMA = "[document.documentElement.classList.contains('tableta'), document.documentElement.classList.contains('ancha')]"
LUNA = "S.projects.find(p=>p.name.includes('Luna')).id"
_s, url = servidor()
with sync_playwright() as pw:
    nav = pw.webkit.launch()
    ctx = nav.new_context(**{**pw.devices['iPad Pro 11'], 'user_agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'}, locale='es-ES', service_workers='block')
    ctx.add_init_script("Object.defineProperty(navigator,'platform',{get:()=>'MacIntel'});Object.defineProperty(navigator,'maxTouchPoints',{get:()=>5})")  # así se presenta un iPad
    pg = ctx.new_page()
    pg.set_default_timeout(10000)
    err = []
    pg.on('pageerror', lambda e: err.append(str(e)[:300]))
    pg.goto(url)
    pg.wait_for_selector('[data-conecta]')
    ok(pg.evaluate(FORMA) == [True, False], 'de pie: forma de tableta', pg.evaluate(FORMA))
    t = pg.inner_text('.modal')
    ok('este iPad' in t and 'este móvil' not in t and 'Compartir' in t, 'dice «iPad» y cómo instalarla en él', t)
    pg.wait_for_timeout(500)
    ok(not pg.evaluate(MIRA), 'la bienvenida cabe', pg.evaluate(MIRA))
    pg.screenshot(path=str(CAPT / 'ipad-bienvenida.png'))
    pg.fill('[data-n]', 'Persona de Prueba')
    pg.click('.bienvenida [data-ok]')
    pg.wait_for_selector('.bienvenida', state='detached')
    pg.evaluate('traerModal()')
    with pg.expect_file_chooser() as f:
        pg.click('[data-elige]')
    f.value.set_files(str(RAIZ / '.pruebas/copia.zip'))
    pg.click('[data-modo="juntar"]')
    pg.wait_for_selector('.modal', state='detached')
    pg.wait_for_timeout(800)

    for v in ('webs', 'zonas', 'estadisticas', 'mejoras', 'ideas', 'contenido', 'hoy'):
        pg.tap(f'.nav-item[data-view="{v}"]')
        pg.wait_for_timeout(350)
        ok(pg.evaluate('ui.view') == v and pg.locator('.nav-item.on').count() == 1, f'la barra lleva a «{v}»', pg.evaluate('ui.view'))

    def cabe(que, sel='.menu'):
        pg.wait_for_timeout(350)
        r = pg.evaluate("(s)=>{const r=document.querySelector(s).getBoundingClientRect();return [r.left,r.top,innerWidth-r.right,innerHeight-r.bottom].map(Math.round)}", sel)
        ok(min(r) >= 0, que, r)
        return r

    pg.tap('#btn-mas')
    cabe('el menú «Más» cabe junto a su botón')
    ok('Mejoras' not in pg.inner_text('.menu'), 'y no repite lo que ya está en la barra')
    pg.screenshot(path=str(CAPT / 'ipad-menu.png'))
    pg.mouse.click(600, 300)
    pg.wait_for_selector('.menu', state='detached')
    pg.tap('.nav-item[data-view="webs"]')
    pg.wait_for_timeout(400)
    for b in pg.locator('.card [data-act="more"]').all():
        b.tap()
        r = cabe('el menú de una web cabe junto a ella')
        pg.evaluate('closeMenu()')
        pg.wait_for_timeout(320)

    # Girarlo con una web abierta: no se vuelve a cargar y se puede dar el visto bueno
    pg.evaluate(f'ACTIONS.preview({LUNA})')
    pg.wait_for_selector('.pv-pantalla iframe')
    pg.wait_for_timeout(1500)
    pg.evaluate("document.querySelector('.pv-pantalla iframe').__mismo = true")
    pg.set_viewport_size({'width': 1194, 'height': 834})
    pg.wait_for_timeout(700)
    ok(pg.evaluate(FORMA) == [True, True], 'tumbado: dos columnas', pg.evaluate(FORMA))
    ok(pg.evaluate("document.querySelector('.pv-pantalla iframe').__mismo === true"), 'al girar no se recarga la web que se está viendo')
    for m, w in (('desktop', 1000), ('tablet', 780), ('movil', 400)):
        pg.tap(f'#pv-seg [data-mode="{m}"]')
        pg.wait_for_timeout(400)
        a = pg.evaluate("document.querySelector('.pv-equipo').getBoundingClientRect().width")
        ok(a >= w, f'se ve como en «{m}»', a)
    ok(not [x for x in pg.evaluate(MIRA) if ' i. ' not in x], 'la vista previa cabe', pg.evaluate(MIRA))
    pg.screenshot(path=str(CAPT / 'ipad-previa.png'))
    pg.tap('.pv-bar [data-act="pv-back"]')
    pg.wait_for_timeout(500)
    ok(pg.locator('.nav-item.on').is_visible(), 'al volver está la barra')

    # Ficha de venta: escribir y girar no pierde lo escrito
    pg.evaluate(f'ventaModal({LUNA})')
    pg.fill('[data-nueva-nota]', 'a medias')
    pg.set_viewport_size({'width': 834, 'height': 1194})
    pg.wait_for_timeout(700)
    ok(pg.input_value('[data-nueva-nota]') == 'a medias', 'girarlo no borra lo que se está escribiendo')
    cabe('la ficha cabe', '.modal.cajon')
    pg.evaluate('modals[modals.length-1]()')
    pg.wait_for_timeout(400)

    # Compartiendo pantalla con otra app: como en un móvil
    pg.set_viewport_size({'width': 375, 'height': 1194})
    pg.wait_for_timeout(600)
    ok(pg.evaluate(FORMA) == [False, False] and not pg.locator('.solo-tableta').first.is_visible(), 'en media pantalla se ve como en un móvil', pg.evaluate(FORMA))
    ok(not pg.evaluate(MIRA), 'y cabe', pg.evaluate(MIRA))
    pg.set_viewport_size({'width': 1194, 'height': 834})
    pg.wait_for_timeout(600)
    pg.tap('.nav-item[data-view="hoy"]')
    pg.wait_for_timeout(600)
    pg.screenshot(path=str(CAPT / 'ipad-hoy.png'))
    ok(not pg.evaluate(MIRA), 'y al volver a pantalla completa, bien', pg.evaluate(MIRA))
    ok(not err, 'sin errores', err)
    nav.close()

    # El 3D, en los dos sentidos
    for tam in ((820, 1180), (1180, 820)):
        m = Movil(pw, url, tam, grafica=True)
        m.abre().presenta()
        m.trae(RAIZ / '.pruebas/copia.zip')
        m.js("run(() => V.call('settings:update', { calidad: 'ligera' }))")
        m.pg.wait_for_timeout(2500)
        for v in ('hoy', 'webs'):
            m.js(f"go('{v}')")
            if v == 'webs':
                m.js("() => { const b=document.querySelector('[data-act=\"w-modo\"][data-modo=muro]'); if (b) b.click() }")
            m.pg.wait_for_timeout(2600)
            r = m.js(MIRA)
            ok(not r, f'3D a {tam[0]} de ancho en «{v}»', r)
            if v == 'hoy' and tam[0] > 1000:
                a = m.js("document.querySelector('#h-frente').getBoundingClientRect().right / innerWidth")
                ok(a < 0.6, 'el texto no se mete en las placas', a)
            m.foto(f'ipad-3d-{tam[0]}-{v}')
        ok(m.js('Escena.hay3d') is True, 'el 3D está encendido')
        ok(not m.errores, 'sin errores con el 3D', m.errores)
        m.cierra()
print('IPAD', 'BIEN' if not mal else f'MAL ({mal})')
sys.exit(1 if mal else 0)
