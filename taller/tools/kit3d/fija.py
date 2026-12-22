"""fija.py · La imagen fija de cada pieza, hecha con la propia pieza, afinada y sobre el color de la página (--transparente si el fondo no es liso).

    python tools/kit3d/fija.py <pagina.html> <carpeta de salida> [--tam 1366,390] [--lado 900] [--calidad 80] [--antes "S.abre(1)"]

Abre la página con la gráfica de verdad (pide turno solo), recorre Kit3D.escenas y guarda <nombre>-<ancho>.webp, con el nombre del id del
lienzo sin «c-». Luego se pone en la web como <img src="@@IMG:img/miel-1366.webp@@"> dentro de la caja del lienzo. La primera vez la imagen
aún no existe: deja un archivo vacío de 1 × 1 con --crear miel,cuadro y vuelve a montar.
"""
import argparse, base64, io, os, subprocess, sys
from pathlib import Path
A = Path(__file__).resolve()
p = argparse.ArgumentParser(); p.add_argument('pagina'); p.add_argument('salida'); p.add_argument('--tam', default='1366,390'); p.add_argument('--lado', type=int, default=900); p.add_argument('--calidad', type=int, default=80); p.add_argument('--antes', default=''); p.add_argument('--crear', default=''); p.add_argument('--transparente', action='store_true')
a = p.parse_args(); sal = Path(a.salida); sal.mkdir(parents=True, exist_ok=True)
from PIL import Image, ImageColor
if a.crear:
    for n in a.crear.split(','):
        for t in a.tam.split(','):
            f = sal / f'{n}-{t}.webp'
            if not f.exists(): Image.new('RGBA', (1, 1)).save(f)
    sys.exit(print('huecos creados; monta la página y vuelve a lanzarme sin --crear'))
if not os.environ.get('KIT3D_TURNO'): sys.exit(subprocess.run([sys.executable, str(A.parent.parent / 'turno.py'), '--min', '5', '--', sys.executable, str(A)] + sys.argv[1:], env={**os.environ, 'KIT3D_TURNO': '1', 'PYTHONIOENCODING': 'utf-8'}).returncode)
from playwright.sync_api import sync_playwright
mal = 0
def guarda(im, f, fondo):
    """WebP redondea los colores lisos: se corre cada canal hasta que el borde vuelva con el color de la página"""
    d, mejor = [0, 0, 0], (99, None); W, H = im.size; borde = [(x, y) for x in range(0, W, 9) for y in (0, H - 1)] + [(x, y) for y in range(0, H, 9) for x in (0, W - 1)]
    for _ in range(8):
        b_ = io.BytesIO(); Image.merge('RGB', [k.point(lambda v, q=q: max(0, min(255, v + q))) for k, q in zip(im.split(), d)]).save(b_, 'WEBP', quality=a.calidad, method=6); q = Image.open(b_).convert('RGB')
        e = [sorted(q.getpixel(p_)[c] for p_ in borde)[len(borde) // 2] - fondo[c] for c in range(3)]; m = max(map(abs, e))
        if m < mejor[0]: mejor = (m, b_.getvalue())
        if not m: break
        c = max(range(3), key=lambda c: abs(e[c])); d[c] -= 1 if e[c] > 0 else -1
    f.write_bytes(mejor[1]); return '· el borde se desvía %d de 255 del color de la página' % mejor[0]
with sync_playwright() as w:
    b = w.chromium.launch(headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
    try:
        for t in a.tam.split(','):
            m = int(t) < 600; pg = b.new_page(viewport={'width': int(t), 'height': 844 if m else 768}, is_mobile=m, has_touch=m); pg.goto(Path(a.pagina).resolve().as_uri())
            pg.evaluate('(async()=>{for(let y=0;y<document.body.scrollHeight;y+=innerHeight){scrollTo(0,y);await new Promise(r=>setTimeout(r,750))}})()')
            for i in range(pg.evaluate('Kit3D.escenas.length')):
                pg.evaluate('i=>Kit3D.escenas[i].cv.scrollIntoView({block:"center"})', i)
                try: pg.wait_for_function('i=>Kit3D.escenas[i].fija||Kit3D.escenas[i].estado().listo', arg=i, timeout=30000)
                except Exception: pass
                r = pg.evaluate('([i,l,antes])=>{const S=Kit3D.escenas[i],c=S.cv,n=(c.id||"pieza"+i).replace(/^c-/,"");if(S.fija||!S.estado().listo)return[n];if(antes)(new Function("S",antes))(S);const k=l/Math.max(c.clientWidth,c.clientHeight);return[n,S.foto(Math.round(c.clientWidth*k),Math.round(c.clientHeight*k)),S.o.fondo]}', [i, a.lado if not m else min(a.lado, 800), a.antes])
                if len(r) < 2: print('MAL ', r[0], t, 'no ha arrancado el 3D'); mal = 1; continue
                im = Image.open(io.BytesIO(base64.b64decode(r[1].split(',')[1]))).convert('RGBA'); f = sal / f'{r[0]}-{t}.webp'; borde = ''
                if a.transparente: im.save(f, quality=a.calidad, method=6, alpha_quality=95)
                else: fo = Image.new('RGBA', im.size, r[2]); fo.alpha_composite(im); borde = guarda(fo.convert('RGB'), f, ImageColor.getrgb(r[2]))
                print(f.name, f'{im.width}×{im.height}', round(f.stat().st_size / 1024), 'KB', borde)
            pg.close()
    finally: b.close()
sys.exit(mal)
