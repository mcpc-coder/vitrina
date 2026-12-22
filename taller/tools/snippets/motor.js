/* motor.js · Un único bucle rAF para toda la página + measure() cacheado + apariciones + muelles.
   El bucle se DUERME cuando nada se mueve y se despierta con scroll, resize o kick(). */
(function (root) {
  'use strict';
  var W = root, D = W.document, H = D && D.documentElement;
  var ANIM = !!H && H.classList.contains('js-anim');   // la clase la pone el <script> del <head>

  /* ---- muelle crítico-amortiguado (independiente del fotograma). k=rigidez, c=amortiguación ---- */
  function Muelle(v, k, c) { this.x = v || 0; this.v = 0; this.to = this.x; this.k = k || 170; this.c = c || 18; }
  Muelle.prototype.paso = function (dt) {             // dt en segundos; devuelve true si sigue moviéndose
    var a = (this.to - this.x) * this.k - this.v * this.c;
    this.v += a * dt; this.x += this.v * dt;
    if (Math.abs(this.v) < 1e-3 && Math.abs(this.to - this.x) < 1e-3) { this.x = this.to; this.v = 0; return false; }
    return true;
  };
  Muelle.prototype.golpe = function (imp) { this.v += imp; };   // «bump» físico: añadir velocidad

  /* suavizado exponencial que no depende de los fps: x += (obj-x)*f(dt, tau) */
  function suave(dt, tau) { return 1 - Math.exp(-dt / tau); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* ---- estado del motor ---- */
  var piezas = [], geo = { vw: 0, vh: 0, sy: 0, ys: 0, vel: 0 }, corriendo = false, ultimo = 0, pendiente = 0;

  /* Registra una pieza: { el, medir(geo)?, scroll(geo)?, paso(dt, geo) → true si sigue viva, margen }.
     box se cachea en measure(); paso() solo corre si la pieza está en pantalla. */
  function anadir(p) { p.margen = p.margen == null ? 80 : p.margen; piezas.push(p); medirPieza(p); despertar(); return p; }
  function medirPieza(p) {
    if (p.el) { var r = p.el.getBoundingClientRect(); p.box = { t: r.top + W.scrollY, h: r.height }; }
    if (p.medir) p.medir(geo);
  }
  function visible(p) { return !p.box || (p.box.t + p.box.h > geo.ys - p.margen && p.box.t < geo.ys + geo.vh + p.margen); }
  /* donde ya está la página, no donde va el scroll suavizado: al volver arriba de golpe, visible() aún da falso */
  function enVista(p) { return p.box.t + p.box.h > geo.sy - p.margen && p.box.t < geo.sy + geo.vh + p.margen; }

  /* measure(): toda la geometría de golpe (nunca getBoundingClientRect dentro del bucle) */
  function measure() { pendiente = 0; geo.vw = W.innerWidth; geo.vh = W.innerHeight; geo.sy = W.scrollY; piezas.forEach(medirPieza); despertar(); }
  function programarMedida() { if (!pendiente) pendiente = W.requestAnimationFrame(measure); }

  function despertar() { if (!corriendo) { corriendo = true; ultimo = 0; W.requestAnimationFrame(bucle); } }

  function bucle(t) {
    var dt = ultimo ? Math.min(0.05, Math.max(0.001, (t - ultimo) / 1000)) : 1 / 60; ultimo = t;
    var y = W.scrollY, prev = geo.ys;
    geo.ys += (y - geo.ys) * suave(dt, 0.1); if (Math.abs(y - geo.ys) < 0.05) geo.ys = y;   // scroll suavizado
    geo.vel += ((geo.ys - prev) / dt - geo.vel) * suave(dt, 0.12);                           // px/s para inercias
    var vivo = Math.abs(y - geo.ys) > 0.05 || Math.abs(geo.vel) > 5;
    for (var i = 0; i < piezas.length; i++) {
      var p = piezas[i];
      if (!p.paso || !visible(p)) continue;
      if (p.paso(dt, geo)) vivo = true;
    }
    if (vivo) W.requestAnimationFrame(bucle); else { corriendo = false; geo.vel = 0; }
  }

  /* Lo que va pegado al scroll se pinta TAMBIÉN en el propio evento (sin esperar al rAF: no tiembla) */
  function alScroll() {
    geo.sy = W.scrollY;
    for (var i = 0; i < piezas.length; i++) { var p = piezas[i]; if (p.scroll && (visible(p) || enVista(p))) p.scroll(geo); }
    despertar();
  }

  /* ---- apariciones: .rv → .in una sola vez. Con data-escalon los hijos entran escalonados ---- */
  function apariciones(sel, alEntrar) {
    if (!ANIM || !('IntersectionObserver' in W)) return;
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        var el = e.target; el.classList.add('in'); io.unobserve(el);
        if (alEntrar) alEntrar(el);
      });
    }, { threshold: 0.15, rootMargin: '0px 0px -6% 0px' });
    [].forEach.call(D.querySelectorAll(sel || '.rv,.io,.sp'), function (el) {
      if (el.hasAttribute('data-escalon')) [].forEach.call(el.children, function (c, i) { c.style.setProperty('--i', i); });
      io.observe(el);
    });
  }

  /* Titulares que suben palabra a palabra (CSS: .sp .w{overflow:hidden} .sp .w>i{transform:translateY(110%)}) */
  function partirPalabras(sel) {
    if (!ANIM) return;
    [].forEach.call(D.querySelectorAll(sel || '.sp'), function (h) {
      var txt = h.textContent.trim(); h.setAttribute('aria-label', txt);
      h.innerHTML = txt.split(/\s+/).map(function (w, i) { return '<span class="w" aria-hidden="true"><i style="--i:' + i + '">' + w + '</i></span>'; }).join(' ');
    });
  }

  /* Canvas nítido con DPR máx. 2; devuelve true si cambió de tamaño (hay que redibujar) */
  function ajustarCanvas(cv, o) {
    var dpr = Math.min(2, W.devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight,
        pw = Math.max(1, Math.round(w * dpr)), ph = Math.max(1, Math.round(h * dpr)), cambio = cv.width !== pw || cv.height !== ph;
    if (cambio) { cv.width = pw; cv.height = ph; }
    o.W = w; o.H = h; o.dpr = dpr; return cambio;
  }

  if (D) {
    W.addEventListener('scroll', alScroll, { passive: true });
    W.addEventListener('resize', programarMedida);
    W.addEventListener('orientationchange', programarMedida);
    W.addEventListener('load', programarMedida);
    if (D.fonts && D.fonts.ready) D.fonts.ready.then(programarMedida);       // las fuentes cambian alturas
    if (W.ResizeObserver) new ResizeObserver(programarMedida).observe(D.body);
    geo.vw = W.innerWidth; geo.vh = W.innerHeight; geo.sy = geo.ys = W.scrollY;
  }

  var api = { ANIM: ANIM, anadir: anadir, measure: measure, kick: despertar, apariciones: apariciones, partirPalabras: partirPalabras,
              ajustarCanvas: ajustarCanvas, Muelle: Muelle, suave: suave, clamp: clamp, geo: geo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Motor = api;
})(typeof window !== 'undefined' ? window : this);

/* Ejemplo: cartel de la portada que se balancea con la velocidad del scroll (péndulo)
   var placa = document.querySelector('.placa'), m = new Motor.Muelle(0, 120, 14);
   Motor.anadir({ el: placa, paso: function (dt, g) {
     m.to = Motor.clamp(-g.vel * 0.004, -6, 6);
     var vivo = m.paso(dt); placa.style.transform = 'rotate(' + m.x.toFixed(2) + 'deg)'; return vivo; } });
   Motor.apariciones(); Motor.partirPalabras('.h2');
   Al pulsar algo:  m.golpe(40); Motor.kick();
   <head>: <script>if('IntersectionObserver' in window&&!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.classList.add('js-anim')</script> */
