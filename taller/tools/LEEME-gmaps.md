# gmaps.py: datos de Google Maps (Playwright headless, sin instalar nada)

1. Ficha completa: `python gmaps.py place "Nombre del negocio Madrid" --out "C:/ruta con espacios/negocio" [--reviews 90] [--photos 45]`. Genera `maps.json`, `maps.txt` (todo legible, con reseñas y respuestas del dueño) y `fotos/NN.jpg` (hasta 1600 px).
2. Con una URL de Maps: `python gmaps.py place "https://www.google.com/maps/place/..." --out DIR`. Es lo más seguro cuando el nombre es ambiguo (las URL salen de `search`).
3. Lista: `python gmaps.py search "peluquería canina Pinto" --out pinto.json --max 12`. Abre cada ficha para dar web y teléfono fiables, con pausas de 1 a 3 s entre fichas (unos 4 s por ficha). `--rapido` lee solo la lista: más rápido, pero sin web.
4. stdout termina con una línea JSON de resumen (`ok`, `web`, `telefono`, `resenas`, `fotos`, `vistaLimitada`, `coincidenciaDudosa`). El progreso va a stderr (`--quiet` lo calla). `--headed` muestra el navegador, `--timeout N` fija el límite en segundos.
5. Códigos de salida: 0 ok, 1 error, 2 sin resultados o solo una localidad o ningún parecido, 3 tiempo agotado (se guarda lo parcial), 4 captcha o «tráfico inusual» de Google (PARAR y esperar).
6. `coincidencia` dice si Google abrió la ficha directamente o si se eligió el mejor resultado de una lista (con la puntuación). Si empieza por «AVISO», compruébalo. Por debajo de 0,30 no se abre nada y sale con 2, listando los candidatos con su URL.
7. Probado en paralelo (10 a la vez, unos 40 s en total). Cada ejecución lanza su propio Chromium y una ficha tarda de 20 a 30 s. Hay un tope duro de 240 s por ficha (watchdog), y en `search` de 90 s + 22 s × `--max`.
8. LIMITACIÓN PRINCIPAL: sin sesión, Google Maps muestra una «vista limitada». Solo da unas 5 reseñas (las «más relevantes»), no se pueden ordenar por recientes ni paginar, y la galería trae unas 10 fotos sin la pestaña «Del propietario». Las fotos se completan con las de las reseñas (`pestana: "Reseñas"`), con lo que salen unas 13 a 20 por ficha.
9. Si Google quita la vista limitada, el código ya intenta ordenar por recientes, hacer scroll hasta N reseñas y usar las pestañas «Del propietario» y «Todas».
10. `search` sin sesión: la lista de Google acaba en unos 10 a 20 resultados aunque `--max` sea mayor. Para tener más, lanza consultas más concretas (otra categoría, barrio o localidad).
11. La pestaña Información (atributos y descripción) no existe en muchas fichas en la vista limitada, así que `atributos` y `descripcion` suelen salir vacíos. Si no hay horario, sale «(sin dato)»: la ficha pone «Añadir horario».
12. Algunas reseñas y respuestas del dueño terminan en «…» tal como las sirve Google, sin botón «Más». No hay forma de leer el resto sin sesión.
13. `telefono` es el texto visible («612 34 56 78») y `web` es el href real del botón de sitio web (a veces Instagram o una web de cadena con utm).
14. Se descartan las fotos de menos de 400 px de lado mayor (o menos de 250 de lado menor) y los duplicados por URL y por contenido.
15. Muchas ejecuciones seguidas desde la misma IP pueden provocar el captcha (salida 4). Si pasa, espera unos minutos antes de relanzar.
