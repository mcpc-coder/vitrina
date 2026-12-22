# VITRINA

Para llevar las webs que haces a negocios: revisarlas, dar el visto bueno, escribir al negocio y seguir la venta.
Hay dos versiones, con las mismas pantallas y las mismas reglas:

- **Móvil y tableta** (iPhone, iPad y Android): se abre en el navegador y se instala con su icono. Funciona sin internet.
- **Ordenador** (Windows).

Los datos se quedan en cada aparato. Si los conectas entre sí, pasan cifrados por un repositorio **privado** aparte. En este, que es público, no hay ninguno y no deben subirse nunca.

## Instalar en el móvil

Instálala **antes** de meter datos: en el iPhone y el iPad, la app instalada no ve lo que guardaste en Safari.

- **iPhone y iPad:** abre la dirección en Safari → Compartir → «Añadir a pantalla de inicio».
- **Android:** abre la dirección en Chrome → menú (tres puntos) → «Instalar aplicación».

## Móvil y ordenador a la vez

En Ajustes → «Móvil y ordenador a la vez». Se hace una vez en cada aparato, empezando por el que tiene los datos:

1. Crea en GitHub un repositorio **privado** llamado `vitrina-datos`.
2. Crea una clave («fine-grained token») que solo valga para ese repositorio, con permiso «Contents: Read and write».
3. Pega la clave y pon una contraseña de sincronización, la misma en todos los aparatos.

- Los datos se cifran antes de salir. Sin la contraseña no se leen, y si se olvida nadie puede recuperarla.
- Los cambios pasan solos en menos de un minuto con la app abierta. Sin internet se sigue trabajando y se juntan al volver.
- Si se cambia lo mismo en dos sitios, vale lo último. Si uno quita una web y otro la ha tocado, no se quita.
- El aspecto, Cloudflare y las carpetas son de cada aparato.
- Si pierdes un móvil, borra su clave en GitHub.

Sin conectarlos también se puede: Ajustes → «Guardar copia» y «Recuperar copia o traer datos». Guarda una copia de vez en cuando.

## Pedir cambios

Abre Claude Code en la carpeta de este repositorio y dile, con tus palabras, qué quieres cambiar. Por ejemplo: «en Hoy, haz más grande el botón de WhatsApp» y «súbelo cuando esté probado». Al subirlo a GitHub se publica solo en un par de minutos y la app avisa: «Hay una versión nueva».

## Qué hay en cada carpeta

| Carpeta | Qué es |
|---|---|
| `escritorio` | La app de Windows (Electron). Sus pantallas, en `src/renderer`, y la sincronización, en `src/sincro.js`, las usa también el móvil. |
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
node movil/pruebas/sincro.mjs        # la sincronización, con varios aparatos de mentira
node movil/pruebas/sincro.mjs azar 1
python movil/pruebas/sincro_app.py   # el ordenador y el móvil a la vez
python movil/pruebas/pantallas.py 744 820 1180 1024   # iPad
python movil/pruebas/ipad.py         # en un iPad: de pie, tumbado, al girarlo y a media pantalla
python movil/pruebas/safari.py       # en el motor de Safari (antes: playwright install webkit, y «caminos.py copia»)
```

Para probar el escritorio sin tocar los datos de verdad: `VITRINA_DATA` y `VITRINA_BUZON` a carpetas de prueba, y `VITRINA_TEST=1`.

Las letras llevan su licencia OFL junto a ellas. El resto del código no tiene licencia de uso libre.
