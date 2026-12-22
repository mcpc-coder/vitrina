# VITRINA · buzón y taller de webs

Esta carpeta es el **buzón** que lee la app VITRINA (Electron, en `..\programa\VITRINA.exe`). Todo lo que entra aquí con su ficha aparece solo en VITRINA.

> **Quién usa esta copia** (rellénalo en tu ordenador, no en el repositorio, que es público):
>
> - Nombre: TU NOMBRE
> - Zona y tipo de negocio: TU ZONA
> - Cómo te presentas: «Hola, soy TU NOMBRE, de TU ZONA. … {URL}»
> - Trato: de tú o de vosotros, en singular o en plural

## Qué hay aquí

| Ruta | Qué es |
|---|---|
| `<slug>\index.html` + `portada.jpg` | Una web terminada (un solo archivo, autocontenido) y su imagen de vista previa para WhatsApp (1200×630). VITRINA copia la carpeta a su biblioteca. |
| `_sistema\fichas\<slug>.json` | Ficha de venta de esa web. VITRINA crea o completa la tarjeta con ella. |
| `_sistema\prospectos.json` | Opcional: tu lista de negocios. La pinta la vista «Zonas». |
| `_sistema\mejoras\<id>\` | Cambios que se piden desde VITRINA. |
| `_sistema\herramientas\cloudflare\` | Wrangler, la herramienta oficial de Cloudflare. Se instala con `npm ci` dentro de esa carpeta (hace falta Node). |
| `_para subir a Cloudflare\` | El ZIP de cada web, con index.html y portada.jpg en la raíz. |
| `_sistema\taller\` | El taller: pliego, herramientas, fuentes de cada web y código de la app. |

## La ficha

Todo es opcional menos tener la carpeta con su `index.html`. Ejemplo inventado:

```json
{
  "slug": "ejemplo-madrid",
  "carpeta": "ejemplo",
  "nombre": "Negocio de ejemplo",
  "cliente": "Negocio de ejemplo · carpintería, Madrid",
  "descripcion": "Qué hace la web, en una frase",
  "pueblo": "Madrid",
  "zona": "",
  "sector": "Carpintería",
  "telefono": "",
  "tipoTelefono": "movil",
  "whatsapp": "",
  "instagram": "",
  "facebook": "",
  "email": "",
  "asunto": "",
  "canal": "whatsapp",
  "mensaje": "Hola. … {URL} …",
  "recordatorio": "…",
  "guionLlamada": "",
  "confirmar": ["Dudas que hay que preguntar al dueño"],
  "notas": ""
}
```

- `slug`: nombre del proyecto en Cloudflare. `carpeta`: la carpeta de la web aquí dentro.
- `canal`: `whatsapp`, `instagram`, `facebook`, `correo`, `llamada` o `visita`.
- `{URL}` se deja literal: VITRINA lo cambia por la dirección publicada.
- `etapa` (opcional): `enviada`, `respondio`, `interesado`, `vendida` o `no-interesa`. «Por subir» y «subida» no se aceptan por ficha: ahí solo se llega con el visto bueno dado en la app.
- Lo que se cambie a mano en VITRINA manda sobre la ficha.

`prospectos.json` es `{"actualizado": "AAAA-MM-DD", "prospectos": [{"negocio", "sector", "pueblo", "zona", "direccion", "telefono", "tipoTelefono", "nota", "resenas", "web": "No tiene"|"Sí tiene", "demo": "Por hacer"|"Hecha", "gancho", "prob": 0 a 1}]}`.

## Hacer una web nueva

En `_sistema\taller\webs\<slug>\`: investigar → concepto → construir → probar → revisar, siguiendo `_sistema\taller\BRIEF.md`. Ahí van `research\`, `concept.md`, `src\`, `dist\index.html`, `qa\` y `ficha.json`. Luego:

1. `python _sistema\taller\tools\build.py "_sistema\taller\webs\<slug>"`
2. `python _sistema\taller\tools\qa.py "_sistema\taller\webs\<slug>\dist\index.html" --out "_sistema\taller\webs\<slug>\qa"`
3. `python _sistema\taller\tools\entregar.py webs --solo <slug>`: la copia al buzón, pone las etiquetas de vista previa, captura `portada.jpg`, escribe la ficha, hace el ZIP y regenera `MENSAJES DE HOY.html`.
4. `python _sistema\taller\tools\humo.py <slug>` y `mono.py <slug>`.

Las herramientas necesitan Python 3.12 con `playwright` y `pillow`, y Chromium (`playwright install chromium`). Detalle en `_sistema\taller\tools\LEEME.md`.

## Mejoras

En VITRINA se apunta lo que hay que cambiar de una web (o de todas), con imágenes si hace falta. Cada petición es `_sistema\mejoras\<id>\`: `pedido.json` (solo lo escribe VITRINA, no se toca) + `01.png`…, y Claude contesta en `respuesta.json`.

- Listar: `python _sistema\taller\tools\mejoras.py pendientes`. Ver una: `mejoras.py ver <id>`. Contestar: `mejoras.py responder <id> --estado en-curso|aplicada|no-aplicada|duda --texto "…"`.
- Aplicar: cambio mínimo en `taller\webs\<carpeta>\src\` → `build.py` → `qa.py` → `entregar.py webs --solo <carpeta>` → `humo.py` y `mono.py` → `mejoras.py responder`. Las webs sin fuentes en el taller se editan en `<carpeta>\index.html`.
- **Cuando el usuario diga «mejoras» en el chat**: listar las pendientes y aplicarlas todas.
- Tras aplicarla, la web vuelve a «Por revisar»: hay que darle otra vez el visto bueno en la app.

## Reglas

- **Nada inventado** en las webs: cada dato sale de una fuente pública del negocio y queda apuntado en `research.md`. Lo dudoso va a `confirmar`.
- Enlaces `wa.me` solo si el teléfono es móvil; si es fijo, `tel:`.
- Las webs de propuesta llevan `noindex` y la nota del pie «Propuesta de web preparada por … No es todavía su web oficial».
- En el código de una web no puede quedar el nombre ni el teléfono de otro negocio, ni en comentarios. Los nombres que haya que vigilar se apuntan en `AJENOS`, en `tools\entregar.py`.
- No se publica nada ni se escribe a nadie sin que el usuario lo pida.

## Cambiar la app

El código está en `_sistema\taller\vitrina-app\app\`. `python _sistema\taller\vitrina-app\pack.py` genera `dist\app.asar`; con VITRINA cerrada, se copia sobre `..\programa\resources\app.asar` guardando antes el anterior.

Los pueblos y el mapa de «Zonas» están en `src\ventas.js`, `src\renderer\ventas.js` (`PUEBLOS` y `PUEBLO_VARIANTES`, iguales en los dos) y `src\renderer\zonas.js`.

Para probar sin tocar la biblioteca de verdad: variables `VITRINA_DATA` (otra carpeta de datos), `VITRINA_BUZON` (otro buzón) y `VITRINA_TEST=1`.
