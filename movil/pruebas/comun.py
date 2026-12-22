"""Lo común de las pruebas: sirve publicado/ en http://localhost:<puerto>/vitrina/ y abre un navegador como el de un móvil."""
import http.server, os, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

RAIZ = Path(__file__).resolve().parents[2]
ARCH = RAIZ / '.pruebas/archivos'
CAPT = RAIZ / '.pruebas/capturas'
CAPT.mkdir(parents=True, exist_ok=True)
sys.stdout.reconfigure(encoding='utf-8')


class Servidor(http.server.ThreadingHTTPServer):
    def handle_error(self, *a):  # el navegador se cierra a media descarga: no importa
        pass


class Mano(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        p = path.split('?')[0].split('#')[0]
        if not p.startswith('/vitrina/'):
            return str(RAIZ / 'no-existe')
        return str(RAIZ / 'publicado' / (p[len('/vitrina/'):] or 'index.html'))

    def log_message(self, *a):
        pass


def servidor():
    # Con VITRINA_WEB se prueba la dirección publicada en vez de la de este ordenador.
    if os.environ.get('VITRINA_WEB'):
        return None, os.environ['VITRINA_WEB']
    s = Servidor(('127.0.0.1', 0), Mano)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s, f'http://localhost:{s.server_port}/vitrina/'


class Movil:
    """Un móvil de mentira con su propia memoria."""

    def __init__(self, pw, url, tam=(390, 844), tema='dark', sw='block', perfil=None, grafica=False):
        op = dict(viewport={'width': tam[0], 'height': tam[1]}, device_scale_factor=2, has_touch=True, is_mobile=True, color_scheme=tema,
                  locale='es-ES', timezone_id='Europe/Madrid', service_workers=sw, accept_downloads=True,
                  user_agent='Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36')
        self.nav = None
        if perfil:
            self.ctx = pw.chromium.launch_persistent_context(str(perfil), **op)
        else:
            self.nav = pw.chromium.launch(channel='chromium', args=['--use-angle=d3d11', '--ignore-gpu-blocklist']) if grafica else pw.chromium.launch()
            self.ctx = self.nav.new_context(**op)
        self.ctx.add_init_script("window.__abiertas=[]; window.__abre=(u)=>{window.__abiertas.push(u)}")
        self.ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin=url.split('/vitrina')[0])
        self.errores = []
        self.pg = self.ctx.pages[0] if perfil else self.ctx.new_page()
        self.pg.on('pageerror', lambda e: self.errores.append('pageerror ' + str(e)[:400]))
        self.pg.on('console', lambda m: m.type == 'error' and self.errores.append('consola ' + m.text[:300]))
        self.pg.set_default_timeout(8000)
        self.url = url

    def abre(self):
        self.pg.goto(self.url)
        self.pg.wait_for_selector('.app.lista, .lista .app', state='visible')
        self.espera('typeof S !== "undefined" && !!S.listo')
        self.pg.wait_for_timeout(500)
        return self

    def presenta(self):
        if self.pg.locator('.bienvenida').count():
            self.pg.fill('[data-n]', 'Persona de Prueba')
            self.pg.click('.bienvenida [data-ok]')
            self.pg.wait_for_selector('.bienvenida', state='detached')
        return self

    def trae(self, *archivos, modo=None):
        """Trae datos por el mismo sitio que el usuario: Ajustes → traer datos → elegir."""
        self.pg.evaluate('traerModal()')
        with self.pg.expect_file_chooser() as f:
            self.pg.click('[data-elige]')
        f.value.set_files([str(a) for a in archivos])
        self.pg.click(f'[data-modo="{modo or "juntar"}"]')
        self.espera('!document.querySelector(".toast.work")')
        self.pg.wait_for_timeout(300)

    def espera(self, expr, ms=8000):
        # wait_for_function usa eval y la CSP de la app no lo deja: se pregunta desde fuera.
        for _ in range(ms // 50):
            if self.pg.evaluate(expr):
                return
            self.pg.wait_for_timeout(50)
        raise TimeoutError('no llega: ' + expr)

    def js(self, t, *a):
        return self.pg.evaluate(t, *a)

    def foto(self, nombre):
        self.pg.wait_for_timeout(350)
        self.pg.screenshot(path=str(CAPT / f'{nombre}.png'))

    def cierra(self):
        self.ctx.close()
        if self.nav:
            self.nav.close()


# Lo que se sale, lo que se corta y lo que es demasiado pequeño para el dedo.
MIRA = r'''() => {
  const W = innerWidth, mal = [];
  const ve = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.opacity !== '0' && s.display !== 'none' };
  const dice = (e) => `${e.tagName.toLowerCase()}.${String(e.className.baseVal ?? e.className).split(' ').join('.')} «${(e.textContent || e.value || e.title || '').trim().slice(0, 30)}»`;
  const corre = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/auto|scroll/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1 && !p.matches('#main, .modal-body')) return true; if (p.matches('svg, .pv-pantalla')) return true } return false };
  const capa = [...document.querySelectorAll('.menu, .scrim:not(.fuera), .tapa')].pop();
  const raiz = capa || document.body;
  for (const c of [document.scrollingElement, document.querySelector('#main'), ...document.querySelectorAll('.modal-body')]) if (c && c.scrollWidth > c.clientWidth + 1) mal.push(`se desplaza de lado: ${dice(c).slice(0, 40)} ${c.scrollWidth}>${c.clientWidth}`);
  for (const e of raiz.querySelectorAll('*')) {
    if (!ve(e) || corre(e) || e.closest('svg') !== null && e.tagName !== 'svg') continue;
    const r = e.getBoundingClientRect();
    if (r.right > W + 1.5 || r.left < -1.5) mal.push(`se sale: ${dice(e)} ${Math.round(r.left)}..${Math.round(r.right)}`);
    if (e.matches('.btn, h1, h2, h3, .kpi b, .chip, .filtro, .etq, .toast span, .seg button') && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).textOverflow !== 'ellipsis') mal.push(`cortado: ${dice(e)} ${e.scrollWidth}>${e.clientWidth}`);
    if (e.matches('button, a[href], input:not([type=checkbox]):not([type=file]), textarea, select, label.toggle, label.casilla') && !e.disabled) {
      const d = getComputedStyle(e, '::after'); const alto = d.position === 'absolute' && d.content !== 'none' ? Math.max(r.height, parseFloat(d.height) || 0) : r.height;
      if (alto < 43.5 && !e.matches('.hint .enlace-btn, .miga button, .pueblo-cab *')) mal.push(`pequeño: ${dice(e)} ${Math.round(r.width)}x${Math.round(alto)}`);
    }
  }
  return [...new Set(mal)];
}'''
