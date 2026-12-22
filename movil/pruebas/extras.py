"""Teclado, 3D ligero, aviso de copia, mejoras para Claude y botón atrás. Uso: python movil/pruebas/extras.py"""
import datetime
from comun import *
from caminos import vale, mal, anade

s, url = servidor()
with sync_playwright() as pw:
    m = Movil(pw, url, grafica=True)
    pg = m.pg
    try:
        pg.clock.install(time=datetime.datetime(2026, 12, 22, 10, 0))
        m.abre().presenta()
        for z, n in (('pan-luna', 'Panadería Luna Ñandú'), ('taller-tuerca', 'Taller La Tuerca Feliz'), ('flores-abril', 'Flores de Abril y Compañía')):
            anade(m, z, n)
        m.trae(*[ARCH / f'{z}.txt' for z in ('pan-luna', 'taller-tuerca', 'flores-abril')])
        m.js("ACTIONS.preview(S.projects.find(p=>p.name.includes('Luna')).id)")
        m.espera('!!(ui.pv && ui.pv.panes[0] && ui.pv.panes[0].cargada)')
        pg.click('#pv-vb')
        pg.wait_for_timeout(500)
        m.js("V.call('sale:update', S.projects.find(p=>p.name.includes('Luna')).id, {url:'https://luna.pages.dev'})")
        m.js("go('hoy')")
        pg.wait_for_timeout(500)
        # teclado abierto: la pantalla útil se queda en 844-340
        campo = '#h-frente [data-msg]'
        ver = '''(q) => { const r = document.querySelector(q).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), innerHeight] }'''
        m.js("document.documentElement.style.setProperty('--alto-app','')")
        pg.set_viewport_size({'width': 390, 'height': 504})
        pg.locator(campo).scroll_into_view_if_needed()
        pg.focus(campo)
        m.js("document.body.classList.add('escribe')")
        m.js('alVer()')
        pg.wait_for_timeout(700)
        a, b = m.js(ver, campo), m.js(ver, '#h-frente [data-act=wa]')
        vale('con el teclado se ve lo que se escribe', a[1] > 60 and a[0] < 504 and a[1] <= b[0] + 12, a)
        vale('y el botón de WhatsApp no queda tapado', b[1] <= b[2], b)
        m.foto('teclado-hoy')
        m.js("document.activeElement.blur()")
        m.js("ventaModal(S.projects[0].id)")
        pg.focus('.modal [data-f=notes]'); m.js("document.body.classList.add('escribe'); alVer()"); pg.wait_for_timeout(700)
        a, b = m.js(ver, '.modal [data-f=notes]'), m.js(ver, '.modal [data-save]')
        vale('en una ventana, igual', a[1] <= b[0] + 2 and b[1] <= b[2] and a[0] > 0, (a, b))
        m.foto('teclado-venta')
        m.js('while (modals.length) modals[modals.length-1]()'); m.js("document.body.classList.remove('escribe')")
        pg.set_viewport_size({'width': 390, 'height': 844}); m.js('mide()')
        # atrás de Android
        m.js("go('webs')"); m.js("ajustesModal()"); m.js('atras()')
        vale('«atrás» cierra la ventana y no la app', m.js('modals.length') == 0 and m.js('ui.view') == 'webs')
        # encargo
        idl = m.js("S.projects.find(p=>p.name.includes('Luna')).id")
        m.js("(id) => mejoraModal(id)", idl)
        pg.fill('.modal [data-texto]', 'Botón más grande & «ñ»')
        with pg.expect_file_chooser() as f:
            pg.click('[data-elegir]')
        f.value.set_files(str(RAIZ / 'movil/src/iconos/192.png'))
        pg.wait_for_timeout(500)
        pg.locator('.modal-foot .btn').last.click(); pg.wait_for_timeout(600)
        m.js("go('mejoras')"); pg.wait_for_timeout(300)
        vale('la captura de la mejora se ve', m.js("[...document.querySelectorAll('.mej img')].some(i=>i.naturalWidth>0)"))
        pg.click('.mej [data-act=mejora-carpeta]'); pg.wait_for_selector('.entrega')
        t = m.js('navigator.clipboard.readText()')
        vale('«Copiar encargo» deja el texto listo', 'Botón más grande & «ñ»' in t and 'Panadería Luna Ñandú' in t, t)
        m.foto('encargo'); m.js('while (modals.length) modals[modals.length-1]()')
        pg.click('.mej [data-act=mejora-hecha]'); m.espera('!S.mejoras[0].pendiente')
        vale('se marca como hecha', True)
        # 7 días sin copia
        vale('hoy no pide copia', not pg.locator('#tira:visible').count())
        pg.clock.set_system_time(datetime.datetime(2026, 12, 30, 10, 0)); m.abre()
        vale('a los 7 días recuerda guardar una copia', 'sin guardar una copia' in pg.inner_text('#tira'))
        m.foto('aviso-copia')
        # 3D ligero
        m.cierra()
        m = Movil(pw, url, grafica=True)
        pg = m.pg
        m.abre().presenta()
        for z in ('pan-luna', 'taller-tuerca', 'flores-abril'):
            anade(m, z, z)
        m.js("V.call('settings:update', {calidad:'ligera'})")
        pg.wait_for_timeout(1000)
        vale('el 3D se enciende', m.js('Escena.modo') == 'ligera', m.js('Escena.modo') + ' (hace falta gráfica en este ordenador)')
        CUENTA = """async () => { if (!window.__n) { window.__n = { v: 0 }; const P = WebGL2RenderingContext.prototype;
          for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const f = P[k]; P[k] = function (...a) { __n.v++; return f.apply(this, a) } } }
          const a = __n.v; await new Promise((r) => setTimeout(r, 1000)); return __n.v - a }"""
        for v in ('hoy', 'webs', 'estadisticas', 'zonas'):
            m.js(f"go('{v}')")
            if v == 'webs':
                pg.locator('.w-cab .seg button').first.click()
            pg.wait_for_timeout(2800)
            m.foto('3d-' + v)
            n = m.js(CUENTA)
            vale(f'3D en {v}: parado no dibuja nada', n == 0, n)
            x = m.js(MIRA)
            vale(f'3D en {v}: nada cortado', not x, x[:4])
        pg.click('[data-view=webs]'); pg.click('[data-view=webs]')
        pg.wait_for_timeout(2500)
        pg.touchscreen.tap(110, 530)
        pg.wait_for_timeout(1500)
        vale('tocar una web del muro la elige', bool(m.js('ui.wSel')))
        m.foto('3d-webs2')
    except Exception as e:
        mal.append('se para'); print('SE PARA', str(e)[:700]); m.foto('extras-fallo')
    vale('sin errores', not m.errores, m.errores[:5])
    m.cierra()
print('EXTRAS BIEN' if not mal else mal)
