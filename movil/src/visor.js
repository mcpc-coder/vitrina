'use strict';
// Enseña la web de un cliente encerrada: puede usar javascript, pero no ve ni toca nada de VITRINA.
// (El iframe va sin «allow-same-origin»: para el navegador es una página de otro sitio.)
(() => {
  // Lo que a una web le falta al estar encerrada, para que se comporte como publicada.
  function dentro() {
    for (const k of ['localStorage', 'sessionStorage']) {
      try {
        void window[k].length;
      } catch {
        const m = new Map();
        Object.defineProperty(window, k, {
          value: { getItem: (a) => (m.has(String(a)) ? m.get(String(a)) : null), setItem: (a, b) => void m.set(String(a), String(b)), removeItem: (a) => void m.delete(String(a)), clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } },
        });
      }
    }
    try {
      void document.cookie;
    } catch {
      Object.defineProperty(document, 'cookie', { get: () => '', set() {} });
    }
    for (const k of ['pushState', 'replaceState']) {
      const f = history[k].bind(history);
      history[k] = (...a) => {
        try {
          f(...a);
        } catch {}
      };
    }
    window.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a || e.defaultPrevented) return;
      const h = a.getAttribute('href').trim();
      if (h.startsWith('#')) {
        e.preventDefault();
        const id = decodeURIComponent(h.slice(1));
        const d = id && (document.getElementById(id) || document.getElementsByName(id)[0]);
        if (d) d.scrollIntoView({ behavior: 'smooth' });
        else if (!id || id === 'top') scrollTo({ top: 0, behavior: 'smooth' });
      } else if (/^(https?:)?\/\//i.test(h)) {
        a.target = '_blank';
        a.rel = 'noopener';
      } else if (!/^[a-z][a-z0-9+.-]*:/i.test(h)) {
        e.preventDefault();
        parent.postMessage({ vitrina: 'ir', pagina: h.split(/[?#]/)[0] }, '*');
      }
    });
  }
  const GUION = '<script>(' + dentro.toString() + ')()</' + 'script>';
  let marco = null;
  let navega = null;
  window.mostrar = (html, { alCargar, alNavegar }) => {
    navega = alNavegar;
    if (marco) marco.remove();
    marco = document.createElement('iframe');
    marco.setAttribute('sandbox', 'allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox');
    marco.setAttribute('allow', 'autoplay; fullscreen');
    const m = html.match(/<head(\s[^>]*)?>/i) || html.match(/<html(\s[^>]*)?>/i) || html.match(/^\s*<!doctype[^>]*>/i);
    const i = m ? m.index + m[0].length : 0;
    marco.srcdoc = html.slice(0, i) + GUION + html.slice(i);
    marco.onload = () => alCargar();
    document.body.appendChild(marco);
  };
  addEventListener('message', (e) => {
    if (marco && e.source === marco.contentWindow && e.data && e.data.vitrina === 'ir' && navega) navega(String(e.data.pagina || ''));
  });
})();
