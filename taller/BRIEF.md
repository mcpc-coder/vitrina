# PLIEGO DEL TALLER · webs para negocios locales

La meta: que el dueño la abra en el móvil y piense «esta es mi tienda, y hace algo que me ahorra trabajo». Cada web trabaja solo dentro de `webs\<slug>\` (`research\`, `src\`, `dist\`, `qa\`).

## 1. Regla que manda: nada inventado
Solo entra lo que sale de una fuente pública del negocio, apuntada en `research.md`. Si no se puede comprobar, no se pone o va a «por confirmar con el dueño». Nunca: precios supuestos, años de historia, promesas de plazos, servicios «típicos del sector», premios ni cifras redondas. Reseñas literales, 15 palabras como mucho, con nombre e inicial.

## 2. Investigación
- Antes de nada: que no tenga ya web propia (el campo vacío de Google Maps no basta; busca nombre + ciudad) y que haya una vía para escribirle.
- `research.md`: nombre exacto, dirección, teléfono (móvil o fijo), horario, oferta real, qué piden y de qué se quejan en las reseñas, identidad (colores, letras y motivos de su rótulo y su local), el trabajo que debe hacer la web y el canal de cierre, dudas por confirmar e inventario de fotos con su origen.
- Fotos: primero las del propietario. Nunca personas reconocibles ni fotos de banco de imágenes.

## 3. Concepto (10 líneas en `concept.md` antes de construir)
Una idea propia sacada de SU rótulo, SU local o SU manera de trabajar, no de la categoría. Paleta de 4 a 6 colores de su identidad, dos tipografías, portada y pieza estrella.
- **Pieza estrella interactiva** que hace el trabajo de la web y termina en el canal real: un encargo, un presupuesto, una reserva. Con datos reales. Nunca empieza vacía.
- No repitas concepto ni pareja de tipografías entre webs.
- Tono cercano. Fuera «soluciones», «premium», «experiencia única», «pasión» y las frases de relleno.

## 4. Construcción
- Un solo `dist\index.html` autocontenido (`build.py` mete fuentes y fotos), sin peticiones externas. Menos de 1,6 MB.
- Móvil primero: nombre, titular y botón principal (`data-cta`) visibles sin bajar en 390×844 y enteros en 320×568.
- Un solo protagonista en la portada: una foto suya grande o una pieza 3D creíble (`tools\kit3d\KIT3D.md`). Nada de dibujos hechos con código que quieran parecer reales.
- El logo es el suyo, tal cual. Si no hay, el nombre escrito. Nunca se redibuja.
- Rendimiento: un único bucle de animación que se duerme cuando nada se mueve (`tools\snippets\motor.js`); solo `transform` y `opacity`; respeta `prefers-reduced-motion`; sin JavaScript se lee todo.
- «Abierto ahora» con `tools\snippets\abierto-ahora.js`, horario completo, cómo llegar y la nota del pie (`tools\snippets\pie.html`).
- `https://wa.me/34XXXXXXXXX?text=…` solo si es móvil. El mensaje lleva solo lo que el visitante ha marcado, y todo lo que se marca se puede quitar.
- Contraste AA y foco visible con teclado.

## 5. Pruebas (no se entrega sin pasarlas)
`qa.py` limpio en 4 tamaños y `anchos.py` sin nada fuera de la pantalla. Mira las capturas una a una, del móvil y del escritorio, y corrige todo lo raro. Usa la pieza estrella entera y lee el texto que genera. Relee cada dato contra `research.md`. Mejor si revisa alguien que no la ha construido.

## 6. Mensaje para el dueño
Corto (450 caracteres como mucho), de tú, sin precio y sin presión: quién eres, algo concreto y verdadero de su negocio, qué hace la web en una frase y `{URL}` literal. Además, `recordatorio` (1 o 2 frases para unos días después) y, si el teléfono es fijo, `guionLlamada`.
