# VITRINA

Para llevar las webs que haces a negocios: revisarlas, dar el visto bueno, escribir al negocio y seguir la venta.
Hay dos versiones, con las mismas pantallas y las mismas reglas:

- **Móvil** (iPhone y Android): se abre en el navegador y se instala con su icono. Funciona sin internet.
- **Ordenador** (Windows).

Los datos de cada uno se quedan en su móvil o en su ordenador. Aquí no hay ninguno, y no deben subirse nunca.

## Instalar en el móvil

Instálala **antes** de meter datos: en el iPhone, la app instalada no ve lo que guardaste en Safari.

- **iPhone:** abre la dirección en Safari → Compartir → «Añadir a pantalla de inicio».
- **Android:** abre la dirección en Chrome → menú (tres puntos) → «Instalar aplicación».

El móvil y el ordenador no se ponen al día solos. Para llevar los datos de uno a otro: Ajustes → «Guardar copia» y «Recuperar copia o traer datos». Guarda una copia a menudo.

## Pedir cambios

Abre Claude Code en la carpeta de este repositorio y dile, con tus palabras, qué quieres cambiar. Por ejemplo: «en Hoy, haz más grande el botón de WhatsApp» y «súbelo cuando esté probado». Al subirlo a GitHub se publica solo en un par de minutos y la app avisa: «Hay una versión nueva».

## Qué hay en cada carpeta

| Carpeta | Qué es |
|---|---|
| `escritorio` | La app de Windows (Electron). Sus pantallas, en `src/renderer`, las usa también el móvil. |
| `movil` | Lo propio del móvil: dónde se guardan los datos (`src/puerta.js`, `disco.js`, `zip.js`), las diferencias de pantalla (`src/movil.js`, `movil.css`) y las pruebas. |
| `taller` | Las herramientas con las que se hacen las webs. |
| `.github` | La publicación automática. |

## Para quien toque el código

Un cambio en `escritorio/src/renderer` llega a las dos versiones. Donde tienen que ser distintas se mira `V.movil`.

```
cd escritorio
npm ci
npm start                          # abre la app de Windows

node movil/montar.mjs              # monta la app del móvil en publicado/
python movil/pruebas/datos.py      # negocios inventados para probar
python movil/pruebas/pantallas.py 360 390 430
python movil/pruebas/caminos.py
python movil/pruebas/extras.py
python movil/pruebas/escritorio.py
```

Para probar el escritorio sin tocar los datos de verdad: `VITRINA_DATA` y `VITRINA_BUZON` a carpetas de prueba, y `VITRINA_TEST=1`.

Las letras llevan su licencia OFL junto a ellas. El resto del código no tiene licencia de uso libre.
