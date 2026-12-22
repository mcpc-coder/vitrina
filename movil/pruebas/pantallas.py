"""Recorre todas las pantallas y ventanas en los tres tamaños y avisa de lo cortado, montado o demasiado pequeño.
Uso: python movil/pruebas/pantallas.py [360|390|430|744|820|1180|1024] [dark|light]"""
import sys
from comun import *

TAM = {'360': (360, 740), '390': (390, 844), '430': (430, 932),
       # iPad: mini de pie, normal de pie y tumbado, Pro de pie
       '744': (744, 1133), '820': (820, 1180), '1180': (1180, 820), '1024': (1024, 1366)}
cuales = [a for a in sys.argv[1:] if a in TAM] or ['390']
tema = 'light' if 'light' in sys.argv else 'dark'

PREPARA = '''async () => {
  const id = (n) => S.projects.find((p) => p.name.includes(n)).id;
  const luna = id('Luna') , tuerca = id('Tuerca'), abril = id('Abril');
  const vb = async (i) => { const r = await V.call('vista:pagina', i, 'index.html'); await V.call('vista:cargada', i, r.stamp); await V.call('sale:vistoBueno', i, r.stamp) };
  window.__ids = { luna, tuerca, abril };
  return S.projects.map((p) => [p.name, p.hasFiles, p.sale.etapa]);
}'''

s, url = servidor()
total = 0
with sync_playwright() as pw:
    for t in cuales:
        m = Movil(pw, url, TAM[t], tema)
        pg = m.pg
        pref = f'{t}-{tema}-'

        def mira(nombre, foto=True):
            global total
            pg.wait_for_timeout(250 if TAM[t][0] < 700 else 520)
            mal = m.js(MIRA)
            total += len(mal)
            for x in mal[:14]:
                print(f'  [{t}] {nombre}: {x}')
            if foto:
                m.foto(pref + nombre)

        def cierra():
            m.js('() => { closeMenu(); while (modals.length) modals[modals.length - 1]() }')
            pg.wait_for_timeout(300)

        try:
            m.abre()
            mira('00-bienvenida')
            m.presenta()
            mira('01-hoy-vacia')
            for z in ('pan-luna', 'taller-tuerca', 'flores-abril'):
                m.js('webModal()')
                with pg.expect_file_chooser() as f:
                    pg.click('#picked')
                f.value.set_files(str(ARCH / f'{z}.zip'))
                pg.fill('[data-f=name]', {'pan-luna': 'Panadería Luna Ñandú', 'taller-tuerca': 'Taller La Tuerca Feliz', 'flores-abril': 'Flores de Abril y Compañía del Jardín'}[z])
                pg.click('[data-save]')
                pg.wait_for_selector('.modal', state='detached')
            m.trae(*[ARCH / f'{z}.txt' for z in ('pan-luna', 'taller-tuerca', 'flores-abril', 'prospectos')])
            pg.wait_for_timeout(4500)
            m.js("go('hoy')")
            mira('02-hoy-revisar')
            m.js("() => { document.querySelector('#main').scrollTop = 620 }")
            mira('03-hoy-listas')
            # visto bueno de una, viéndola
            for z in ('Luna', 'Tuerca'):
                m.js(f"ACTIONS.preview(S.projects.find(p=>p.name.includes('{z}')).id)")
                m.espera('!!document.querySelector("#pv-vb") && !document.querySelector("#pv-vb").disabled')
                mira('04-previa')
                pg.click('#pv-vb')
                pg.wait_for_timeout(700)
            m.js("go('hoy')")
            mira('05-hoy-publicar')
            m.js("run(() => V.call('sale:update', S.projects.find(p=>p.name.includes('Luna')).id, {url:'https://pan-luna-prueba.pages.dev'}))")
            pg.wait_for_timeout(500)
            m.js("go('hoy')")
            mira('06-hoy-enviar')
            m.js("() => { document.querySelector('#main').scrollTop = 700 }")
            mira('07-hoy-publicar-lista')
            lid = "S.projects.find(p=>p.name.includes('Luna')).id"
            m.js(f"webMenu({lid}, main)"); mira('08-menu-web'); cierra()
            m.js(f"ventaModal({lid})"); mira('09-venta')
            m.js("() => { document.querySelector('.modal-body').scrollTop = 900 }"); mira('10-venta-abajo')
            m.js("() => { document.querySelector('.modal-body').scrollTop = 9000 }"); mira('10b-venta-final'); cierra()
            m.js("webModal()"); mira('11-anadir'); pg.click('[data-src=nada]'); pg.click('.mas-campos summary'); mira('11b-anadir-mano'); cierra()
            m.js("ajustesModal()"); mira('12-ajustes'); m.js("() => { document.querySelector('.modal-body').scrollTop = 9000 }"); mira('13-ajustes-final'); cierra()
            m.js("traerModal()"); mira('14-traer'); cierra()
            m.js(f"mejoraModal({lid})"); mira('15-mejora')
            pg.fill('.modal textarea', 'Cambia el teléfono de la cabecera y pon la foto nueva del mostrador, que se vea entera en el móvil.')
            m.js("() => { const b=[...document.querySelectorAll('.modal-foot .btn')].pop(); b.click() }"); pg.wait_for_timeout(700)
            m.js("go('mejoras')"); mira('16-mejoras')
            m.js("go('ideas')"); mira('17-ideas')
            m.js("ideaModal ? ideaModal() : 0"); mira('18-idea'); cierra()
            m.js("go('contenido')"); pg.wait_for_timeout(2500); mira('19-contenido')
            m.js("() => { document.querySelector('#main').scrollTop = 500 }"); mira('19b-contenido')
            m.js("go('webs')"); mira('20-webs')
            m.js("() => { document.querySelector('#main').scrollTop = 420 }"); mira('20b-webs')
            m.js("() => { document.querySelector('[data-act=\"w-modo\"][data-modo=lista], .w-cab .seg button:last-child').click() }"); mira('21-webs-lista')
            # enviada, con respuesta, vendida
            m.js(f"run(() => marcarEnviada({lid}, 'primero', {{via:'whatsapp'}}))"); pg.wait_for_timeout(600)
            tid = "S.projects.find(p=>p.name.includes('Tuerca')).id"
            m.js(f"run(() => V.call('sale:update', {tid}, {{url:'https://tuerca-prueba.pages.dev', etapa:'vendida', importe: 1250}}))"); pg.wait_for_timeout(500)
            m.js("go('hoy')"); mira('22-hoy-varias')
            m.js("() => { document.querySelector('#main').scrollTop = 1500 }"); mira('23-hoy-marcha')
            m.js(f"celebrar({tid})"); pg.wait_for_timeout(900); mira('24-celebra'); cierra()
            m.js("go('zonas')"); mira('25-zonas')
            m.js("() => { document.querySelector('#main').scrollTop = 520 }"); mira('26-zonas-tabla')
            m.js("() => { ui.zona='Madrid'; ui.animate=true; render() }"); mira('27-zona-madrid')
            m.js("() => { document.querySelector('#main').scrollTop = 600 }"); mira('28-zona-prospectos')
            m.js("() => { document.querySelector('#main').scrollTop = 1300 }"); mira('28b-zona-prospectos')
            m.js("() => { ui.zona=null }")
            m.js("go('estadisticas')"); pg.wait_for_timeout(900); mira('29-estadisticas')
            for i, y in enumerate((600, 1200, 1800, 2400)):
                m.js(f"() => {{ document.querySelector('#main').scrollTop = {y} }}"); mira(f'30-estadisticas-{i}')
            pg.click('#btn-mas'); mira('31-mas'); cierra()
            pg.click('#btn-buscar'); mira('32-buscar'); pg.keyboard.type('luna'); mira('33-buscar-luna'); cierra()
            m.js(f"guionModal ? guionModal({lid}) : 0"); mira('34-guion'); cierra()
        except Exception as e:
            print('FALLO', t, str(e)[:700])
            m.foto(pref + 'fallo')
            total += 1
        for e in m.errores[:12]:
            print('  ERROR', e)
        total += len(m.errores)
        m.cierra()
print('PANTALLAS BIEN' if not total else f'{total} cosas que mirar')
