/* whatsapp.js · Cierre por el canal real. Móvil (6xx/7xx) → https://wa.me/34XXXXXXXXX?text=… (encodeURIComponent).
   Fijo (8xx/9xx) → tel:+34… y botón «Copiar el pedido».
   Los enlaces se reescriben cada vez que cambia la pieza estrella: el href siempre lleva el mensaje actual. */
(function (root) {
  'use strict';

  function limpio(tel) { return String(tel).replace(/\D/g, '').replace(/^0034|^34(?=\d{9}$)/, ''); }
  function esMovil(tel) { return /^[67]\d{8}$/.test(limpio(tel)); }
  function bonito(tel) { var t = limpio(tel); return /^[67]/.test(t) ? t.replace(/(\d{3})(\d{2})(\d{2})(\d{2})/, '$1 $2 $3 $4') : t.replace(/(\d{2})(\d{3})(\d{2})(\d{2})/, '$1 $2 $3 $4'); }

  /* Mensaje con saludo + líneas «• …» + cierre. Saltos de línea \n: wa.me los respeta. */
  function mensaje(negocio, lineas, cierre) {
    var L = ['Hola, ' + negocio + '.'];
    (lineas || []).filter(Boolean).forEach(function (l) { L.push(/^[•\-·]/.test(l) ? l : '• ' + l); });
    if (cierre) L.push(cierre);
    return L.join('\n');
  }

  function enlaceWa(tel, texto) { return 'https://wa.me/34' + limpio(tel) + (texto ? '?text=' + encodeURIComponent(texto) : ''); }
  function enlaceTel(tel) { return 'tel:+34' + limpio(tel); }

  /* Copiar al portapapeles con alternativa para navegadores viejos / sin permisos */
  function copiar(texto, ok) {
    function viejo() {
      var ta = document.createElement('textarea'); ta.value = texto; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:0;top:0;opacity:0'; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); ok && ok(); } catch (e) {} ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(ok, viejo); else viejo();
  }

  /* Conecta todos los [data-cta] (o el selector que digas) al teléfono y al texto que devuelva textoFn().
     Llama a la función devuelta cada vez que cambie la pieza estrella. */
  function conectar(tel, textoFn, sel) {
    var movil = esMovil(tel);
    function actualizar() {
      var txt = textoFn ? textoFn() : '';
      [].forEach.call(document.querySelectorAll(sel || '[data-cta]'), function (a) {
        if (movil) { a.href = enlaceWa(tel, txt); a.target = '_blank'; a.rel = 'noopener'; }
        else { a.href = enlaceTel(tel); a.removeAttribute('target'); }
      });
      [].forEach.call(document.querySelectorAll('[data-copiar]'), function (b) {
        b.hidden = movil;                                     // con WhatsApp no hace falta copiar
        if (!b._listo) { b._listo = 1; var base = b.textContent;
          b.addEventListener('click', function () { copiar(textoFn ? textoFn() : '', function () { b.textContent = 'Copiado'; setTimeout(function () { b.textContent = base; }, 1800); }); }); }
      });
    }
    actualizar();
    return actualizar;
  }

  var api = { limpio: limpio, esMovil: esMovil, bonito: bonito, mensaje: mensaje, enlaceWa: enlaceWa, enlaceTel: enlaceTel, copiar: copiar, conectar: conectar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Cierre = api;
})(this);

/* Ejemplo (encargo de tarta):
   var refrescar = Cierre.conectar('600000000', function () {
     return Cierre.mensaje('Nombre del negocio', ['Tarta de ' + sabor, 'Para ' + pax + ' personas', dia && 'Para el ' + dia],
                           '¿Me decís precio y si llegáis a tiempo? Gracias.');
   });
   … y en cada cambio de la pieza: refrescar();
   HTML: <a class="btn" data-cta href="https://wa.me/34600000000">Pedir por WhatsApp</a> <button type="button" data-copiar hidden>Copiar el pedido</button> */
