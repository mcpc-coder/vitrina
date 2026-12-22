/* abierto-ahora.js · «Abierto ahora» con la hora real de Europe/Madrid (no la del móvil).
   Horario por día (0=domingo … 6=sábado) en minutos desde las 00:00, con tramos partidos y cierres
   pasada la medianoche (fin > 1440). */
(function (root) {
  'use strict';
  var DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

  /* Fecha y minuto actuales en Madrid. `fecha` permite probar con otra hora. */
  function ahoraMadrid(fecha) {
    var d = fecha || new Date(), o = {};
    try {
      new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(d).forEach(function (p) { o[p.type] = p.value; });
      var y = +o.year, mo = +o.month, da = +o.day;
      return { y: y, mo: mo, d: da, dow: new Date(Date.UTC(y, mo - 1, da)).getUTCDay(), min: (+o.hour % 24) * 60 + (+o.minute) };
    } catch (e) { /* navegador sin Intl: hora local del aparato */
      return { y: d.getFullYear(), mo: d.getMonth() + 1, d: d.getDate(), dow: d.getDay(), min: d.getHours() * 60 + d.getMinutes() };
    }
  }

  function hm(m) { m = ((m % 1440) + 1440) % 1440; return Math.floor(m / 60) + ':' + ('0' + (m % 60)).slice(-2); }
  function iso(t, add) { return new Date(Date.UTC(t.y, t.mo - 1, t.d + add)).toISOString().slice(0, 10); }

  /* Tramos de un día concreto (k días desde hoy), respetando cierres puntuales (festivos, vacaciones). */
  function tramos(H, t, k, cierres) {
    if (cierres && cierres.indexOf(iso(t, k)) > -1) return [];
    return H[(((t.dow + k) % 7) + 7) % 7] || [];
  }

  /* Devuelve { abierto, texto, corto, cierraEn } listo para pintar. */
  function estado(H, opts) {
    opts = opts || {};
    var t = ahoraMadrid(opts.fecha), cierres = opts.cierres || [], i, k, s;
    /* 1) ¿abierto por un tramo de hoy o por uno de ayer que pasa de medianoche? */
    var candidatos = tramos(H, t, 0, cierres).map(function (x) { return [x[0], x[1]]; })
      .concat(tramos(H, t, -1, cierres).filter(function (x) { return x[1] > 1440; }).map(function (x) { return [x[0] - 1440, x[1] - 1440]; }));
    for (i = 0; i < candidatos.length; i++) {
      s = candidatos[i];
      if (t.min >= s[0] && t.min < s[1]) {
        var queda = s[1] - t.min;
        return { abierto: true, cierraEn: queda,
          texto: queda <= 45 ? 'Abierto · cierra en ' + queda + ' min' : 'Abierto · cierra a las ' + (s[1] === 1440 ? '24:00' : hm(s[1])),
          corto: 'Abierto hasta las ' + (s[1] === 1440 ? '24:00' : hm(s[1])) };
      }
    }
    /* 2) cerrado: próximo tramo hoy, mañana o el día que toque (hasta 14 días por vacaciones) */
    s = tramos(H, t, 0, cierres);
    for (i = 0; i < s.length; i++) if (t.min < s[i][0]) return { abierto: false, texto: 'Cerrado · abre hoy a las ' + hm(s[i][0]), corto: 'Abre hoy a las ' + hm(s[i][0]) };
    for (k = 1; k <= 14; k++) {
      s = tramos(H, t, k, cierres);
      if (s.length) {
        var cuando = k === 1 ? 'mañana' : (k < 7 ? 'el ' + DIAS[(t.dow + k) % 7] : 'el ' + iso(t, k).slice(8, 10).replace(/^0/, '') + '/' + iso(t, k).slice(5, 7).replace(/^0/, ''));
        return { abierto: false, texto: 'Cerrado · abre ' + cuando + ' a las ' + hm(s[0][0]), corto: 'Abre ' + cuando + ' a las ' + hm(s[0][0]) };
      }
    }
    return { abierto: false, texto: 'Cerrado por ahora', corto: 'Cerrado' };
  }

  /* Texto de un día para la tabla: «10:00–14:00 y 17:00–20:00» o «Cerrado». */
  function textoDia(H, dow) {
    var s = H[dow] || [];
    return s.length ? s.map(function (x) { return hm(x[0]) + '–' + (x[1] === 1440 ? '24:00' : hm(x[1])); }).join(' y ') : 'Cerrado';
  }

  /* Uso en la página: pinta todos los [data-estado] y repite cada minuto.
     <p data-estado><i class="dot"></i><span></span></p>  → clase .is-open cuando abre. */
  function pintar(H, opts) {
    if (typeof document === 'undefined') return;
    function run() {
      var e = estado(H, opts);
      [].forEach.call(document.querySelectorAll('[data-estado]'), function (el) {
        el.classList.toggle('is-open', e.abierto); el.classList.toggle('is-closed', !e.abierto);
        var sp = el.querySelector('span') || el; sp.textContent = el.hasAttribute('data-corto') ? e.corto : e.texto;
      });
      var hoy = ahoraMadrid().dow;
      [].forEach.call(document.querySelectorAll('[data-dia]'), function (el) { el.classList.toggle('hoy', +el.getAttribute('data-dia') === hoy); });
    }
    run(); setInterval(run, 60000);
  }

  var api = { ahoraMadrid: ahoraMadrid, estado: estado, textoDia: textoDia, pintar: pintar, hm: hm, DIAS: DIAS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.AbiertoAhora = api;
})(this);

/* Ejemplo (tienda con horario partido):
   var H = {1:[[600,840],[1020,1200]], 2:[[630,840],[1020,1200]], 3:[[600,840],[1020,1200]],
            4:[[600,840],[1020,1200]], 5:[[600,840],[1020,1230]], 6:[[600,840]], 0:[]};
   AbiertoAhora.pintar(H, { cierres: ['2026-12-08', '2026-12-25'] });
   Bar que cierra a la 1:30 del sábado → 5:[[720,1530]] (1530 = 25:30). */
