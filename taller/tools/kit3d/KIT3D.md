# Kit 3D · cómo se hace una pieza

`kit3d.js` (49 KB, 22 con gzip) es el motor. **No se toca a mano**: se edita `fuente/kit3d.js` y se lanza `python tools/kit3d/fuente/compacta.py`.

## En la web
1. Copia `kit3d.js` y tu `pieza.js` a `src/`. En la página: `<script>@@JS:kit3d.js@@</script>`, detrás `<script>@@JS:pieza.js@@</script>`.
2. `<div class="pieza"><img src="@@IMG:img/miel-1366.webp@@" alt="…"><canvas id="c-miel"></canvas></div>`. La caja lleva **alto propio en CSS**. Con `<picture>` se da otra imagen para el móvil.
3. `Kit3D.cerca(caja, () => { const S = tarroDeMiel(lienzo, { fondo: '#f7f3ec' }); … })`: primero sale el texto y lo de abajo se monta al acercarse.
4. Imagen fija: `python tools/kit3d/fija.py x src/img --crear miel`, `build.py`, `fija.py dist/index.html src/img`, `build.py`. Repítelo cada vez que cambie la pieza. Se ve mientras carga, sin gráfica y con «reducir movimiento».

## La pieza
```js
function taza(cv, op) { const { torno } = Kit3D;
  return Kit3D(cv, Object.assign({ fondo: '#fff', giro: -.4, cabeceo: .2, piezas: [
    { k: 'taza', ancla: [0, .5, .4], partes: [[torno([[0,0],[.3,0,.05],[.4,.8,.02],[.36,.8,.02],[.28,.06,.05],[0,.06]]), { m: 'ceramica', c: '#f2ede2' }]] },
    { k: 'cafe', en: [0, .7, 0], ab: [0, 1.3, 0], partes: [[torno([[.35, 0], [0, 0]]), { m: 'lacado', c: '#2a1408' }]] }] }, op)); }
```
X derecha, Y arriba, Z hacia quien mira. Haz que mida 1–3 unidades. `en`/`ab` = sitio cerrado/abierto, `gira`/`giraAb` en radianes (z·y·x), `ancla` = punto del rótulo, `oculta`, `toca:false`, `grupo`, `muelle`, `luz:{c,k,en,eje,r}` (aro de radio r; 0 = punto).

**Geometría** (se encadenan `.mueve .gira('x',a) .escala .dobla(R) .une(…) .copia()`): `losa(w,h,g,{r,b,nx,ny})` · `torno([[radio,alto,redondeo],…],{seg,n})`, por fuera de abajo arriba y por dentro al revés · `extruye(contorno,{g,b,huecos})` · `tubo(puntos,r,{cerrado,n,r(t)})` · `esfera(r)` · `gota(r,h)` · `piel((s,t)=>[x,y,z],nu,nv,{g})` papel, tela, cinta · `traza(pathSVG,n,escala)` logo real → contorno · `redondea(perfil)` · `lienzo(w,h,dibuja)`.

**Materiales** `m`: mate (plástico técnico) goma metal cepillado madera lacado ceramica papel carton tela masa glasa cuero piedra led liquido vidrio. Con `c` color, `c2` segundo (veta, mota, tostado, oro), `ru` rugosidad, `ba` barniz, `esc` grano más fino, `eje` ('x','y','z','vuelta','vueltaZ') del cepillado o la veta, `tex` imagen o lienzo, `rel` relieve (rojo = altura, verde = oro estampado, azul = barniz) con `rk`, `fina:1` si es algo pegado. Líquido: `lleno:[radio,abajo,arriba]`, `turbio`, `etiqueta:[medio ángulo,y0,y1]`; vidrio: `pared` = grosor/radio.

**Opciones**: `luz` 'claro'|'oscuro' (o un plató propio), `fondo`, `acento`, `giro`, `cabeceo`, `cabeceoAb`, `cabeceoMin` (lo más bajo que deja mirar el ratón: con suelo o mueble apoyado, 0,03 para no ver el suelo por debajo), `tope`, `libre` (vuelta entera), `vuelve` s, `margen` [arriba,der,abajo,izq] o función (w,h,abierto), `abierto`, `suelo:false`, `flota`, `comparte:true` (varias piezas, un solo contexto), `partir`, `alTocar(k,S)`, `alPintar(anclas)`.
**Escena**: `S.abre(v) S.elige(k) S.pon(k,{p,r,oculta}) S.enciende(v) S.acerca(k,f,{p,x,y})` (cámara f veces más cerca del ancla de k, que queda en (x, y) de -1 a 1; `S.acerca()` vuelve) `S.gira(a) S.color(k,i,c) S.textura(k,i,lienzo) S.anclas() S.abierta S.estado()`.

## Trampas
- `fondo` es **el color exacto** de la página: el vidrio y las sombras se mezclan con él.
- Tope: 65.536 vértices. Si te pasas: `partir` mayor, `nb:1` en dientes y tornillos, menos `seg`.
- Manchas en una cara lisa: lo pegado encima necesita `fina:1`; un disco sale mejor con `losa` (`r` = radio, `ny:8`) que con `extruye`.
- Metal plano de frente = oscuro. Gíralo, cepíllalo o hazlo curvo.
- `piel` no puede doblarse sobre sí misma: el borde sale roto.
- Papel sobre un tarro: `losa` con `nx:48` y `.dobla(R + .004)`.
- Letras en lienzo de 1.000 px o más. Nada de marcas ajenas.
- La cámara no gira, gira la pieza. Los botones van en HTML, con teclado.
- Con 2 o más piezas pequeñas, `comparte:true`. Captura solo con `S.estado().parada`.
- Chrome por turnos (`tools/turno.py`) y con la gráfica de verdad.

## Oficio → objeto que se luce
| Oficio | Objeto · qué hace |
|---|---|
| Apicultor | tarro · se abre |
| Electricista | automático y aro · enciende |
| Relojero | reloj · capas |
| Cerrajero | bombín cortado · entra la llave |
| Fontanero | grifo · se despieza |
| Pastelería | tarta · sale la porción |
| Panadería | hogaza · corte y miga |
| Cafetería | taza · sube el café |
| Heladería | cucurucho · cambia de sabor |
| Óptica | gafas · se pliegan, otro cristal |
| Zapatero | zapato · suela, tapa y piel |
| Joyería | anillo · otra piedra |
| Perfumería | frasco · sube el tapón |
| Ceramista | cuenco · otro esmalte |
| Carpintero | ensamble · encaja |
| Tapicero | cojín o silla · otra tela |
| Encuadernador | libro · lomo, tapa, cosido |
| Imprenta | tarjeta · papel, oro, barniz |
| Dentista | muela y corona · encaja |
| Taller de coches | disco y pinza · capas |
| Bicicletas | buje o piñón · despiece |
| Informática | portátil · capas |
| Vinos | botella · copa que se llena |
| Barbería | navaja · se abre |
| Persianas y toldos | cajón · sube y baja |

- **No pises métodos del kit** en el objeto que devuelve (`S.paso`, `S.afina`, `S.estado`, `S.viva`, `S.ve`…): el bucle llama a `S.paso(dt)` y, si lo cambias, no se dibuja nada y no salta ningún error. Pon tus funciones con otro nombre (`S.etapa`).
