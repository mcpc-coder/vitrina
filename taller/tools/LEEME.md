# Herramientas del taller

Python 3.12 con `pip install playwright pillow` y `playwright install chromium`. Todas tienen `--help`, aceptan rutas con espacios (entrecomíllalas) y salen con código distinto de 0 si fallan.
`T` = la carpeta `_sistema\taller` (la ruta completa, donde la hayas puesto). Ejemplos con un negocio `sol`.

## web.py: volcar una página pública
```
python "T\tools\web.py" "https://www.instagram.com/panaderia.sol/" --out "T\webs\sol\research\ig" [--scroll 6] [--min 300] [--max-imgs 60] [--mobile]
```
Guarda `page.txt` (título, URL, description e innerText), `page.png` (página completa, máx. 6000 px de alto), `links.txt` (texto TAB href, con tel:/wa.me) e `imgs\NN.jpg` (≥ `--min` px de ancho, el candidato mayor de srcset, background-image y og:image) más `imgs\index.txt` (archivo, tamaño, alt, URL de origen: sirve para apuntar la fuente).
Rechaza las cookies opcionales y cierra las ventanas de «inicia sesión» (Instagram). Corta a los 90 s. `--scroll` = pantallas que baja; súbelo (10–15) en perfiles con muchas fotos.

## img.py: fotos
```
python "T\tools\img.py" fit  "research\ig\imgs\03.jpg" "src\img\portada.jpg" --max 1400 --q 78
python "T\tools\img.py" crop "research\ig\imgs\07.jpg" "src\img\pan.jpg" --w 800 --h 800 --gravity top
python "T\tools\img.py" contact "research\ig\imgs" "research\contacto.jpg" [--cols 5] [--thumb 260]
python "T\tools\img.py" info "src\img\portada.jpg"
```
`fit` reduce el lado largo (no amplía), corrige la orientación EXIF y guarda JPEG progresivo. `crop` hace un recorte tipo cover y avisa si tiene que ampliar. `contact` hace una hoja con nombre y tamaño bajo cada foto, para mirarlas todas con Read (más de 30 fotos: `contacto-1.jpg`, `contacto-2.jpg`…).

## fonts.py: Google Fonts en woff2
```
python "T\tools\fonts.py" "Fraunces" --weights 400,700 --italic --out "T\webs\sol\src\fonts"
python "T\tools\fonts.py" "Bebas Neue" --weights 400 --text "PANADERÍA SOL Abierto 0123456789·" --out "T\webs\sol\src\fonts"
```
Descarga el subconjunto latin (cubre áéíóúñü¿¡€), o con `--text` solo esos caracteres (va bien para titulares; incluye mayúsculas, acentos, signos y espacio). Imprime el bloque `@font-face` con `@@FONT:fonts/…woff2@@` y lo guarda en `fonts\<familia>.css`. Si la familia es variable, Google da un solo archivo para todos los pesos: `fraunces-400-700.woff2` con `font-weight:400 700`. Si el nombre está mal, te sugiere el correcto y te dice qué pesos hay.

## build.py: montar dist\index.html
```
python "T\tools\build.py" "T\webs\sol"
```
Lee `src\index.html` y resuelve los marcadores, también dentro de los CSS/JS incluidos. Las rutas son relativas a `src\`:
`<style>@@CSS:style.css@@</style>` · `<script>@@JS:engine.js@@</script>` · `<img src="@@IMG:img/portada.jpg@@">` y `url(@@IMG:img/fondo.jpg@@)` (data URI de jpg, png, webp, svg o gif) · `url(data:font/woff2;base64,@@FONT:fonts/x.woff2@@)` · `@@TXT:img/logo.svg@@` (texto tal cual).
El informe da el peso total y el de cada imagen y fuente. Marcador sin resolver = ERROR, con código de salida 1. URL externa en src, href (fuera de `<a>`) o url() = aviso. Más de 1600 KB = aviso. Una imagen incrustada varias veces también da aviso.

## qa.py: pruebas antes de entregar
```
python "T\tools\qa.py" "T\webs\sol\dist\index.html" --out "T\webs\sol\qa" [--full 390,1366] [--no-perf]
```
Prueba en 390×844 (Android, táctil, DPR 2), 768×1024, 1024×768 y 1366×768 sobre file://. Mira errores de consola y de JS, peticiones externas (se bloquean y se cuentan) y desbordamiento horizontal pantalla a pantalla, y dice qué elemento lo causa. En 390 comprueba:
- que haya un `[data-cta]` visible en la primera pantalla;
- los enlaces wa.me (con el texto decodificado) y tel:;
- título, meta description y `noindex`;
- táctiles de menos de 40 px, imágenes rotas y texto que se sale de su caja;
- que no quede contenido invisible.

Además hace una pasada con `prefers-reduced-motion: reduce` y mide el rendimiento con la CPU 4 veces más lenta: 4 s de scroll y 2 s en reposo.
Capturas: `m390-01.jpg…` y `d1366-01.jpg…` de cada pantalla; de 768 y 1024, solo la primera (`d768-01.jpg`, `d1024-01.jpg`). Escribe `qa.json` y en consola APTO / NO APTO / AVISO por comprobación.
Código de salida: **0 = APTO, 2 = NO APTO, 1 = la herramienta falló**. Un bloque oculto a propósito (diapositivas apiladas con opacidad 0) se excluye poniendo `data-qa-ignore` en su contenedor.

## Flujo completo
1. **Fuentes**: ejecuta `fonts.py` dos veces (texto y titulares) con `--out "T\webs\<slug>\src\fonts"`. Pega los bloques @font-face en `src\fonts.css` (o al principio de `style.css`) e inclúyelo con `@@CSS:fonts.css@@` dentro de `style.css`.
2. **Fotos**: usa `web.py` en cada fuente pública (IG, Facebook, Booksy…) para sacar `research\…\imgs`. Revísalas con `img.py contact` y Read, y pásalas a `src\img\` con `img.py fit --max 1400 --q 76` o `crop`. Apunta el origen, que sale de `imgs\index.txt`.
3. **Build**: con `src\index.html` + `style.css` + `engine.js`, ejecuta `build.py "T\webs\<slug>"`. Corrige los ERROR y los avisos de URL externa. Mantén el peso por debajo de 1600 KB.
4. **QA**: ejecuta `qa.py "...\dist\index.html" --out "...\qa"`. Repite hasta que salga `RESULTADO: APTO` y desbordamiento 0. Después mira con Read las capturas `m390-*` y `d1366-*` una a una y lee los AVISOS: táctiles pequeños, texto cortado, invisibles y rendimiento.

## Límites conocidos
- web.py: Instagram y Facebook sin sesión solo enseñan lo público (las primeras 12 publicaciones o el muro de acceso). Las imágenes salen al tamaño que sirve la web, que puede ser pequeño (Booksy, unos 306 px). Los vídeos no se descargan. Si la página bloquea bots, puede salir vacía o con «HTTP 403».
- qa.py: las capturas se toman 350 ms después de cada scroll, así que una aparición más lenta puede salir a medias. El rendimiento es orientativo (Chromium sin GPU). El desbordamiento que esconde `overflow-x:clip` no cuenta, y es lo esperado.
- build.py: no minifica. Una imagen usada dos veces se incrusta dos veces (mejor reutilizarla con una clase CSS).
