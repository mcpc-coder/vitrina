# Dibuja los iconos del móvil a partir del logo del escritorio (la misma marca). Uso: python movil/pruebas/iconos.py
import pathlib, re
from playwright.sync_api import sync_playwright

RAIZ = pathlib.Path(__file__).resolve().parents[2]
SALE = RAIZ / 'movil/src/iconos'
SALE.mkdir(parents=True, exist_ok=True)
logo = (RAIZ / 'escritorio/src/renderer/img/logo.svg').read_text('utf8')
# A sangre: sin esquinas redondas ni borde (el móvil las pone), y la marca más pequeña para el recorte de Android.
sangre = re.sub(r'<rect width="256" height="256" rx="58"', '<rect width="256" height="256"', logo)
sangre = re.sub(r'<rect x="1.5"[^>]*/>', '', sangre)

def encoge(svg, k):
    i = svg.index('<!-- luz')
    d = 128 * (1 - k)
    return svg[:i] + f'<g transform="translate({d} {d}) scale({k})">' + svg[i:].replace('</svg>', '</g></svg>')

with sync_playwright() as p:
    b = p.chromium.launch()
    for nombre, svg, n in [('192', logo, 192), ('512', logo, 512), ('mascara-512', encoge(sangre, .8), 512), ('apple-180', encoge(sangre, .92), 180)]:
        pg = b.new_page(viewport={'width': n, 'height': n})
        pg.set_content(f'<style>body{{margin:0}}svg{{display:block;width:{n}px;height:{n}px}}</style>{svg}')
        pg.screenshot(path=str(SALE / f'{nombre}.png'), omit_background=True)
        pg.close()
    b.close()
print('iconos listos')
