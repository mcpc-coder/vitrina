"""Datos de prueba: negocios inventados, sin teléfonos reales. Lo escribe todo en .pruebas/ (no se sube)."""
import io, json, shutil, zipfile
from pathlib import Path
from PIL import Image, ImageDraw

RAIZ = Path(__file__).resolve().parents[2]
SALIDA = RAIZ / '.pruebas'
NEGOCIOS = [
    ('pan-luna', 'Panadería Luna Ñandú', 'Madrid', 'Panadería', '600000001', '#8a4b2a'),
    ('taller-tuerca', 'Taller La Tuerca Feliz', 'Pinto', 'Taller mecánico', '600000002', '#234a6b'),
    ('flores-abril', 'Flores de Abril y Compañía del Jardín', 'Aranjuez', 'Floristería', '600000003', '#3f6b3a'),
]


def portada(nombre, color, tam=(1200, 630)):
    im = Image.new('RGB', tam, color)
    d = ImageDraw.Draw(im)
    d.rectangle((60, 60, tam[0] - 60, tam[1] - 60), outline='white', width=8)
    d.text((100, 100), nombre, fill='white', font_size=60)
    b = io.BytesIO()
    im.save(b, 'JPEG', quality=80)
    return b.getvalue()


def web(nombre, color, tel):
    """Una web de varios archivos, con lo que suele romper un visor: css aparte, imagen, anclas, localStorage."""
    html = f'''<!doctype html><html lang="es"><head><meta charset="utf-8"><title>{nombre}</title>
<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="css/estilo.css"></head>
<body><h1>{nombre}</h1><img id="foto" src="img/foto.jpg" alt="foto"><p><a id="ir" href="#final">Bajar al final</a></p>
<p id="js">sin javascript</p><p id="padre"></p><div style="height:1800px"></div><h2 id="final">Final</h2>
<a href="tel:{tel}">Llamar</a><script src="js/uno.js"></script></body></html>'''
    js = '''document.getElementById("js").textContent="javascript funciona";
try{localStorage.setItem("a","1");document.getElementById("js").textContent+=" y guarda "+localStorage.getItem("a")}catch(e){document.getElementById("js").textContent+=" pero localStorage falla"}
try{document.getElementById("padre").textContent="AGUJERO "+parent.document.title}catch(e){document.getElementById("padre").textContent="aislada"}'''
    return {
        'index.html': html.encode(),
        'css/estilo.css': f'body{{margin:0;padding:24px;font-family:sans-serif;background:{color};color:#fff}}h1{{font-size:34px}}img{{width:100%;background:url(../img/foto.jpg)}}a{{color:#fff}}'.encode(),
        'js/uno.js': js.encode(),
        'img/foto.jpg': portada('foto', '#777777', (600, 400)),
        'portada.jpg': portada(nombre, color),
    }


def zip_de(archivos, dentro=''):
    b = io.BytesIO()
    with zipfile.ZipFile(b, 'w', zipfile.ZIP_DEFLATED) as z:
        for k, v in archivos.items():
            z.writestr(dentro + k, v)
    return b.getvalue()


def ficha(slug, nombre, pueblo, sector, tel, **mas):
    return {
        'slug': slug + '-prueba', 'carpeta': slug, 'nombre': nombre, 'cliente': f'{nombre} · {sector.lower()}, {pueblo}',
        'descripcion': 'Web de prueba con encargos por WhatsApp', 'pueblo': pueblo, 'zona': '', 'sector': sector, 'telefono': tel,
        'tipoTelefono': 'movil', 'whatsapp': tel, 'canal': 'whatsapp',
        'mensaje': f'Hola, ¿qué tal?\n\nHe preparado una web para {nombre}: niños, piñas & 100 % cariño.\n{{URL}}\n¡Un saludo!',
        'recordatorio': '¿Pudiste verla? {URL}', 'confirmar': ['¿Abrís los domingos?'], **mas,
    }


def main():
    shutil.rmtree(SALIDA / 'buzon', ignore_errors=True)
    buzon = SALIDA / 'buzon'
    (buzon / '_sistema/fichas').mkdir(parents=True)
    zips = SALIDA / 'archivos'
    zips.mkdir(parents=True, exist_ok=True)
    for slug, nombre, pueblo, sector, tel, color in NEGOCIOS:
        w = web(nombre, color, tel)
        for k, v in w.items():
            p = buzon / slug / k
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(v)
        f = json.dumps(ficha(slug, nombre, pueblo, sector, tel), ensure_ascii=False, indent=1)
        (buzon / f'_sistema/fichas/{slug}.json').write_text(f, 'utf-8')
        (zips / f'{slug}.txt').write_text(f, 'utf-8')
        (zips / f'{slug}.zip').write_bytes(zip_de(w, slug + '/'))
    (zips / 'suelta.html').write_text('<!doctype html><title>Suelta</title><h1>Una web de un solo archivo</h1>', 'utf-8')
    pros = {'actualizado': '2026-12-01', 'prospectos': [
        {'negocio': f'Negocio inventado {i}', 'sector': s, 'pueblo': p, 'zona': 'Centro', 'direccion': 'Calle Falsa 1', 'telefono': f'6000001{i:02d}',
         'tipoTelefono': 'movil', 'nota': 4.5, 'resenas': 30 + i, 'web': 'No tiene', 'demo': 'Por hacer', 'gancho': 'Piden encargos por teléfono', 'prob': 0.3 + i / 40}
        for i, (s, p) in enumerate([(s, p) for p in ('Madrid', 'Pinto', 'Aranjuez', 'Las Rozas', 'Alcobendas') for s in ('Panadería', 'Peluquería', 'Taller mecánico')])]}
    t = json.dumps(pros, ensure_ascii=False)
    (buzon / '_sistema/prospectos.json').write_text(t, 'utf-8')
    (zips / 'prospectos.txt').write_text(t, 'utf-8')
    (zips / 'roto.zip').write_bytes(b'PK\x03\x04 esto no es un zip')
    (zips / 'otra-cosa.zip').write_bytes(zip_de({'fotos/a.txt': b'hola'}))
    print(SALIDA)


if __name__ == '__main__':
    main()
