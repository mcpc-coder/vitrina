#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""gmaps.py - extrae datos de fichas de Google Maps (Playwright, Chromium headless).

Comandos:
  place "<consulta o URL de Maps>" --out DIR [--reviews 90] [--photos 45]
  search "<consulta>" --out FILE.json [--max 40]

Codigos de salida: 0 ok | 1 error general/argumentos | 2 sin resultados |
                   3 tiempo agotado | 4 Google bloquea (captcha / trafico inusual)
"""
import argparse
import concurrent.futures as cf
import difflib
import hashlib
import json
import os
import random
import re
import struct
import sys
import threading
import time
import traceback
import unicodedata
import urllib.parse
import urllib.request

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
DIAS = ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"]
DIAS_ACENTO = {"miercoles": "miércoles", "sabado": "sábado"}

EXIT_OK, EXIT_ERR, EXIT_NOTFOUND, EXIT_TIMEOUT, EXIT_BLOCKED = 0, 1, 2, 3, 4


class Blocked(Exception):
    pass


class NotFound(Exception):
    pass


class TiempoAgotado(Exception):
    pass


T0 = time.time()
VERBOSE = True


def log(*a):
    if VERBOSE:
        print(f"[{time.time() - T0:5.1f}s]", *a, file=sys.stderr, flush=True)


def die(code, msg):
    print(f"ERROR: {msg}", file=sys.stderr, flush=True)
    sys.stdout.flush()
    os._exit(code)


# ---------------------------------------------------------------- utilidades
def norm(s):
    s = unicodedata.normalize("NFKD", s or "")
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


STOP = {"de", "del", "la", "el", "los", "las", "y", "en", "a", "s", "l", "sl", "slu"}


def _parecido(t, toks):
    return t in toks or any(difflib.SequenceMatcher(None, t, q).ratio() > 0.85 for q in toks)


def similitud(nombre, consulta):
    """0..1. Cuanto del nombre esta en la consulta y cuanto de la consulta explica el nombre."""
    nt = [t for t in norm(nombre).split() if t not in STOP]
    qt = [t for t in norm(consulta).split() if t not in STOP]
    if not nt or not qt:
        return 0.0
    cover_n = sum(1 for t in nt if _parecido(t, qt)) / len(nt)
    cover_q = sum(1 for t in qt if _parecido(t, nt)) / len(qt)
    return round(cover_n * (0.4 + 0.6 * cover_q), 3)


def con_hl(url):
    p = urllib.parse.urlsplit(url)
    q = urllib.parse.parse_qsl(p.query, keep_blank_values=True)
    q = [(k, v) for k, v in q if k != "hl"] + [("hl", "es")]
    return urllib.parse.urlunsplit((p.scheme, p.netloc, p.path, urllib.parse.urlencode(q), p.fragment))


def search_url(q):
    return ("https://www.google.com/maps/search/?api=1&query="
            + urllib.parse.quote(q) + "&hl=es")


def latlng_from_url(url):
    m = re.search(r"!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)", url or "")
    if not m:
        m = re.search(r"@(-?\d+\.\d+),(-?\d+\.\d+)", url or "")
    if m:
        return float(m.group(1)), float(m.group(2))
    return None, None


def limpiar_web(href):
    if not href:
        return ""
    try:
        p = urllib.parse.urlsplit(href)
        if p.netloc.endswith("google.com") and p.path.startswith("/url"):
            q = dict(urllib.parse.parse_qsl(p.query))
            return q.get("q") or q.get("url") or href
    except Exception:
        pass
    return href


def num(s):
    if s is None:
        return None
    s = str(s)
    m = re.search(r"\d+(?:[.,]\d+)?", s)
    if not m:
        return None
    return float(m.group(0).replace(",", "."))


def entero(s):
    if s is None:
        return None
    d = re.sub(r"[^\d]", "", str(s))
    return int(d) if d else None


def foto_grande(url):
    """Normaliza una URL de googleusercontent al mayor tamano (w1600-h1600)."""
    url = url.replace("&amp;", "&")
    m = re.match(r"(https://lh\d\.googleusercontent\.com/[^=\s\"')]+)", url)
    if not m:
        return None, None
    base = m.group(1)
    base = re.sub(r"^https://lh\d\.", "https://lh3.", base)
    return base + "=w1600-h1600-k-no", base


def es_foto_lugar(url):
    path = urllib.parse.urlsplit(url).path
    # /a/ y /a-/ son avatares de usuarios; ggms = videos
    return bool(re.match(r"^/(p|gps-cs-s|gps-cs|gps-proxy|grass-cs|geougc|place-photos)/", path))


def img_size(data):
    """(ancho, alto, tipo) de JPEG/PNG/WEBP/GIF sin dependencias."""
    try:
        if data[:8] == b"\x89PNG\r\n\x1a\n":
            w, h = struct.unpack(">II", data[16:24])
            return w, h, "png"
        if data[:6] in (b"GIF87a", b"GIF89a"):
            w, h = struct.unpack("<HH", data[6:10])
            return w, h, "gif"
        if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
            chunk = data[12:16]
            if chunk == b"VP8 ":
                w, h = struct.unpack("<HH", data[26:30])
                return w & 0x3FFF, h & 0x3FFF, "webp"
            if chunk == b"VP8L":
                b = data[21:25]
                w = 1 + (((b[1] & 0x3F) << 8) | b[0])
                h = 1 + (((b[3] & 0xF) << 10) | (b[2] << 2) | ((b[1] & 0xC0) >> 6))
                return w, h, "webp"
            if chunk == b"VP8X":
                w = 1 + int.from_bytes(data[24:27], "little")
                h = 1 + int.from_bytes(data[27:30], "little")
                return w, h, "webp"
        if data[:2] == b"\xff\xd8":
            i = 2
            while i < len(data) - 9:
                if data[i] != 0xFF:
                    i += 1
                    continue
                marker = data[i + 1]
                if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                    h, w = struct.unpack(">HH", data[i + 5:i + 9])
                    return w, h, "jpeg"
                if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:
                    i += 2
                    continue
                seg = struct.unpack(">H", data[i + 2:i + 4])[0]
                i += 2 + seg
    except Exception:
        pass
    return 0, 0, "?"


def descargar(url, timeout=25, intentos=3):
    last = None
    for k in range(intentos):
        try:
            req = urllib.request.Request(url, headers={
                "User-Agent": UA, "Accept": "image/jpeg,image/*;q=0.8",
                "Referer": "https://www.google.com/"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:  # noqa
            last = e
            time.sleep(1 + k)
    raise last


# ---------------------------------------------------------------- watchdog
class Watchdog:
    def __init__(self, seconds, on_timeout):
        self.t = threading.Timer(seconds, self._fire)
        self.t.daemon = True
        self.on_timeout = on_timeout
        self.seconds = seconds

    def _fire(self):
        try:
            self.on_timeout()
        except Exception:
            pass
        die(EXIT_TIMEOUT, f"tiempo maximo agotado ({self.seconds:.0f} s); "
                          "se ha guardado lo obtenido hasta ahora si habia algo")

    def start(self):
        self.t.start()

    def cancel(self):
        self.t.cancel()


# ---------------------------------------------------------------- navegador
class Navegador:
    def __init__(self, headed=False):
        from playwright.sync_api import sync_playwright
        self._pw_cm = sync_playwright()
        self.pw = self._pw_cm.start()
        last = None
        for k in range(3):
            try:
                __import__("turno").entrar(minutos=15)  # cola del navegador: tools/turno.py
                self.browser = self.pw.chromium.launch(
                    headless=not headed,
                    args=["--disable-blink-features=AutomationControlled", "--lang=es-ES",
                          "--disable-dev-shm-usage", "--no-first-run",
                          "--no-default-browser-check"])
                break
            except Exception as e:
                last = e
                log("fallo al lanzar Chromium, reintento:", e)
                time.sleep(2 + 2 * k)
        else:
            raise RuntimeError(f"no se pudo lanzar Chromium: {last}")
        self.ctx = self.browser.new_context(
            locale="es-ES", timezone_id="Europe/Madrid", user_agent=UA,
            viewport={"width": 1300, "height": 900},
            extra_http_headers={"Accept-Language": "es-ES,es;q=0.9"})
        self.ctx.route(re.compile(r".*\.(woff2?|ttf|otf)(\?.*)?$"), lambda r: r.abort())
        self.page = self.ctx.new_page()
        self.page.set_default_timeout(15000)
        self.page.set_default_navigation_timeout(45000)

    def close(self):
        for f in (lambda: self.ctx.close(), lambda: self.browser.close(), lambda: self._pw_cm.__exit__(None, None, None)):
            try:
                f()
            except Exception:
                pass


def check_blocked(page):
    url = page.url or ""
    if "/sorry/" in url or "google.com/sorry" in url:
        raise Blocked("Google pide captcha (pagina /sorry/). Detente y espera antes de reintentar.")
    try:
        body, ui_maps = page.evaluate(
            "() => [(document.body && document.body.innerText || '').slice(0, 3000),"
            " !!document.querySelector('div[role=\"main\"], #searchboxinput, div[role=\"feed\"]')]")
    except Exception:
        body, ui_maps = "", True
    if ui_maps:  # la interfaz de Maps esta cargada: el texto puede venir de una resena
        return
    b = body.lower()
    if ("tráfico inusual" in b or "unusual traffic" in b or "no soy un robot" in b
            or "i'm not a robot" in b or "recaptcha" in b):
        raise Blocked("Google muestra captcha / 'trafico inusual'. Detente y espera antes de reintentar.")


def pasar_consent(page):
    if "consent.google" not in (page.url or ""):
        return False
    log("pantalla de consentimiento: pulsando Rechazar")
    for sel in ['button[aria-label*="Rechazar"]', 'button:has-text("Rechazar todo")',
                'form[action*="consent"] button']:
        try:
            loc = page.locator(sel).first
            if loc.count():
                loc.click(timeout=8000)
                break
        except Exception:
            continue
    try:
        page.wait_for_url(re.compile(r"google\.[a-z.]+/maps"), timeout=20000)
    except Exception:
        pass
    return True


JS_ESTADO = r"""
() => {
  const feed = document.querySelector('div[role="feed"]');
  const h1 = [...document.querySelectorAll('div[role="main"] h1, h1.DUwDvf')]
              .find(h => {
                const t = (h.innerText || '').trim();
                if (!t || /^Resultados$/i.test(t)) return false;
                const m = h.closest('div[role="main"]');
                return !(m && m.querySelector('div[role="feed"]'));
              });
  const txt = (document.body && document.body.innerText || '').slice(0, 4000);
  const nores = /no (se ha|hemos) (podido )?encontr|Google Maps no encuentra|No se han encontrado resultados/i.test(txt);
  return {place: !!h1, name: h1 ? h1.innerText.trim() : '', feed: !!feed,
          cards: feed ? feed.querySelectorAll('a.hfpxzc').length : 0, nores};
}
"""


def abrir(page, url, deadline, esperar=40):
    """Navega y espera a ficha o lista. Devuelve 'place' | 'list'."""
    last = None
    for intento in range(3):
        if time.time() > deadline:
            break
        try:
            log(f"abriendo ({intento + 1}/3): {url[:110]}")
            page.goto(url, wait_until="domcontentloaded")
            t_end = min(time.time() + esperar, deadline)
            consent_done = False
            while time.time() < t_end:
                if "consent.google" in (page.url or "") and not consent_done:
                    pasar_consent(page)
                    consent_done = True
                    continue
                check_blocked(page)
                try:
                    st = page.evaluate(JS_ESTADO)
                except Exception:
                    st = {}
                if st.get("place"):
                    page.wait_for_timeout(1200)
                    return "place"
                if st.get("feed") and st.get("cards", 0) > 0:
                    page.wait_for_timeout(800)
                    return "list"
                if st.get("nores"):
                    raise NotFound("Google Maps no encuentra resultados para la consulta")
                page.wait_for_timeout(500)
            # feed sin tarjetas = lista vacia
            st = page.evaluate(JS_ESTADO)
            if st.get("feed"):
                raise NotFound("la busqueda devuelve una lista vacia")
            last = RuntimeError("la pagina no mostro ni ficha ni lista a tiempo")
        except (Blocked, NotFound):
            raise
        except Exception as e:
            last = e
            log("fallo al abrir:", str(e).splitlines()[0][:200])
        if time.time() > deadline:
            break
        time.sleep(2 + 2 * intento)
    if last is None or time.time() > deadline:
        raise TiempoAgotado(f"no dio tiempo a abrir Google Maps ({last or 'limite alcanzado'})")
    raise RuntimeError(f"no se pudo abrir Google Maps tras 3 intentos: {last}")


# ---------------------------------------------------------------- lista
JS_TARJETAS = r"""
() => {
  const T = el => el ? (el.innerText || el.textContent || '').trim() : '';
  const out = [];
  for (const a of document.querySelectorAll('div[role="feed"] a.hfpxzc')) {
    const card = a.closest('div.Nv2PK') || a.parentElement;
    const nombre = a.getAttribute('aria-label') || T(card.querySelector('.qBF1Pd'));
    let nota = T(card.querySelector('span.MW4etd'));
    let num = T(card.querySelector('span.UY7F9'));
    const img = card.querySelector('span[role="img"][aria-label]');
    const imgl = img ? img.getAttribute('aria-label') : '';
    const lines = [...card.querySelectorAll('.W4Efsd')]
       .filter(d => !d.querySelector('.W4Efsd')).map(T).filter(Boolean);
    const webA = card.querySelector('a[data-value="Sitio web"], a[aria-label*="sitio web"], a[aria-label*="Sitio web"]');
    const tel = T(card.querySelector('span.UsdlK'));
    out.push({nombre, nota, num, imgl, lines, web: webA ? webA.href : '', telefono: tel, mapsUrl: a.href,
              texto: T(card).slice(0, 600)});
  }
  const fin = !!document.querySelector('span.HlvSq') ||
     /Has llegado al final de la lista/i.test(T(document.querySelector('div[role="feed"]')));
  return {cards: out, fin};
}
"""


def tarjetas(page, maximo, deadline):
    vistos, ultimo, quietos = {}, 0, 0
    while time.time() < deadline:
        res = page.evaluate(JS_TARJETAS)
        for c in res["cards"]:
            vistos.setdefault(c["mapsUrl"], c)
        if len(vistos) >= maximo or res["fin"]:
            break
        if len(vistos) == ultimo:
            quietos += 1
            if quietos >= 6:
                break
        else:
            quietos = 0
        ultimo = len(vistos)
        page.evaluate("() => { const f = document.querySelector('div[role=\"feed\"]'); if (f) f.scrollTop = f.scrollHeight; }")
        page.wait_for_timeout(1300)
        check_blocked(page)
    out = []
    for c in list(vistos.values())[:maximo]:
        cat, dirc = "", ""
        for ln in c["lines"]:
            parts = [p.strip() for p in re.split(r"\s*·\s*", ln) if p.strip()]
            if not parts:
                continue
            if re.match(r"^\d[,.]\d", parts[0]) or re.match(r"^(No hay rese|Sin rese)", parts[0]):
                continue
            if not cat and not re.search(r"(Abierto|Cerrado|Abre|Cierra)", parts[0]):
                cat = parts[0]
                dirc = parts[1] if len(parts) > 1 else ""
                break
        nota = num(c["nota"])
        n = entero(c["num"])
        if nota is None and c["imgl"]:
            nota = num(c["imgl"])
            m = re.search(r"([\d.]+)\s*rese", c["imgl"])
            n = entero(m.group(1)) if m else n
        out.append({"nombre": c["nombre"], "categoria": cat, "nota": nota, "numResenas": n,
                    "direccion": dirc, "telefono": c["telefono"], "web": limpiar_web(c["web"]),
                    "mapsUrl": c["mapsUrl"]})
    return out


# ---------------------------------------------------------------- ficha
JS_FICHA = r"""
() => {
  const T = el => el ? (el.innerText || el.textContent || '').trim() : '';
  const mains = [...document.querySelectorAll('div[role="main"]')];
  const main = mains.reverse().find(m => m.querySelector('h1')) || document;
  const h1 = main.querySelector('h1.DUwDvf') || main.querySelector('h1');
  const q = s => main.querySelector(s);
  const strip = (s, pref) => (s || '').replace(new RegExp('^\\s*' + pref + '\\s*:?\\s*', 'i'), '').trim();
  // categoria
  let categoria = T(q('button.DkEaL')) || T(q('button[jsaction*="category"]'));
  // nota / resenas
  let nota = '', nres = '';
  const f7 = q('div.F7nice');
  if (f7) {
    const s = f7.querySelector('span[aria-hidden="true"]');
    nota = T(s);
    const c = f7.querySelector('span[aria-label*="rese"]');
    nres = c ? c.getAttribute('aria-label') : '';
    if (!nres) { const m = T(f7).match(/\(([\d.\s]+)\)/); if (m) nres = m[1]; }
  }
  if (!nota) { const r = q('span[role="img"][aria-label*="estrella"]'); if (r) nota = r.getAttribute('aria-label'); }
  // direccion
  const ad = q('[data-item-id="address"]');
  let direccion = ad ? (T(ad.querySelector('.Io6YTe')) || strip(ad.getAttribute('aria-label'), 'Dirección')) : '';
  // web
  let web = '';
  const au = q('a[data-item-id="authority"]') || (q('[data-item-id="authority"]') && q('[data-item-id="authority"]').closest('a'));
  if (au) web = au.href || au.getAttribute('href') || '';
  // telefono
  const ph = q('[data-item-id^="phone:tel:"]');
  let telefono = '', telefonoRaw = '';
  if (ph) {
    telefono = T(ph.querySelector('.Io6YTe')) || strip(ph.getAttribute('aria-label'), 'Teléfono');
    telefonoRaw = ph.getAttribute('data-item-id').replace('phone:tel:', '');
  }
  // otros items (plus code, etc.)
  const items = {};
  for (const el of main.querySelectorAll('[data-item-id]')) {
    const id = el.getAttribute('data-item-id');
    if (!id || items[id]) continue;
    const v = T(el.querySelector('.Io6YTe')) || (el.getAttribute('aria-label') || '');
    if (v) items[id] = v;
  }
  // descripcion editorial
  const desc = [];
  for (const s of ['div.PYvSYb', 'div.WeS02d .PYvSYb', '.y0K5Df']) {
    const d = T(q(s)); if (d && !desc.includes(d)) desc.push(d);
  }
  // horario
  const dias = ['lunes','martes','miercoles','jueves','viernes','sabado','domingo'];
  const nd = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const horario = {};
  for (const tr of main.querySelectorAll('tr')) {
    const tds = tr.querySelectorAll('td, th');
    if (tds.length < 2) continue;
    const d0 = nd(T(tds[0])).split(/[\s(]/)[0];
    const day = dias.find(d => d0.startsWith(d));
    if (!day || horario[day]) continue;
    let h = '';
    const lis = tds[1].querySelectorAll('li');
    if (lis.length) h = [...lis].map(T).filter(Boolean).join(', ');
    if (!h) h = T(tds[1]).split('\n').map(x => x.trim()).filter(Boolean).join(', ');
    if (!h) h = tds[1].getAttribute('aria-label') || '';
    const extra = T(tds[0]).split('\n').slice(1).join(' ').trim();
    horario[day] = (h + (extra ? ' (' + extra + ')' : '')).trim();
  }
  if (Object.keys(horario).length < 7) {
    for (const el of main.querySelectorAll('[aria-label]')) {
      const al = el.getAttribute('aria-label');
      if (!/horario/i.test(al) || !/;/.test(al)) continue;
      for (const part of al.split(/;/)) {
        const m = part.trim().match(/^([^,]+),\s*(.+)$/);
        if (!m) continue;
        const day = dias.find(d => nd(m[1]).startsWith(d));
        if (day && !horario[day]) horario[day] = m[2].replace(/\.?\s*(Ocultar|Mostrar)[^.]*horario.*$/i, '').trim();
      }
      if (Object.keys(horario).length >= 7) break;
    }
  }
  const estadoHorario = T(q('[data-item-id="oh"]')) || T(q('.o0Svhf')) || '';
  return {nombre: T(h1), categoria, nota, nres, direccion, web, telefono, telefonoRaw, items,
          descripcion: desc, horario, estadoHorario, url: location.href};
}
"""

JS_TABS = r"""
() => [...document.querySelectorAll('button[role="tab"]')].map((b, i) => ({
  i, text: (b.innerText || '').trim(), label: b.getAttribute('aria-label') || '',
  sel: b.getAttribute('aria-selected')}))
"""


def click_tab(page, patron):
    tabs = page.evaluate(JS_TABS)
    for t in tabs:
        if re.search(patron, t["text"] + " " + t["label"], re.I):
            page.locator('button[role="tab"]').nth(t["i"]).click(timeout=8000)
            return True
    return False


def expandir_horario(page):
    for sel in ['[data-item-id="oh"]', 'div.OMl5r', '[jsaction*="openhours"]',
                '[aria-label*="Mostrar el horario"]', '[aria-label*="horario de la semana"]']:
        try:
            loc = page.locator(sel).first
            if loc.count() and loc.is_visible():
                loc.click(timeout=4000)
                page.wait_for_timeout(900)
                return True
        except Exception:
            continue
    return False


JS_ABOUT = r"""
() => {
  const T = el => el ? (el.innerText || el.textContent || '').trim() : '';
  const mains = [...document.querySelectorAll('div[role="main"]')];
  const main = mains.reverse().find(m => m.querySelector('h1')) || document;
  const reg = main.querySelector('div[role="region"][aria-label^="Información"], div[aria-label^="Información"]') || main;
  const atributos = [];
  const sections = [...reg.querySelectorAll('h2')];
  for (const h of sections) {
    const sec = h.parentElement;
    const titulo = T(h).replace(/\s+/g, ' ');
    const items = [...sec.querySelectorAll('li')].map(li => {
      const s = li.querySelector('[aria-label]');
      const tx = T(li);
      let v = tx || (s ? s.getAttribute('aria-label') : '');
      const lab = s ? (s.getAttribute('aria-label') || '') : '';
      v = v.replace(/\s+/g, ' ').trim();
      if (/^No /i.test(lab) && !/^No /i.test(v)) v = 'No: ' + v;
      return v;
    }).filter(Boolean);
    for (const it of items) atributos.push(titulo ? titulo + ': ' + it : it);
  }
  const descs = [];
  for (const el of reg.querySelectorAll('div, p, span')) {
    if (el.children.length > 0) continue;
    const t = T(el);
    if (t.length > 90 && !descs.includes(t)) descs.push(t);
  }
  return {atributos, descs};
}
"""

JS_MARCAR_SCROLL = r"""
(sel) => {
  document.querySelectorAll('[data-gm-scroll]').forEach(e => e.removeAttribute('data-gm-scroll'));
  let el = document.querySelector(sel);
  while (el && el !== document.body) {
    const s = getComputedStyle(el);
    if ((s.overflowY === 'auto' || s.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 5) {
      el.setAttribute('data-gm-scroll', '1'); return true;
    }
    el = el.parentElement;
  }
  return false;
}
"""

JS_RESENAS = r"""
() => {
  const T = el => el ? (el.innerText || el.textContent || '').trim() : '';
  const out = []; const seen = new Set();
  for (const r of document.querySelectorAll('div[data-review-id].jftiEf, div[data-review-id][aria-label]')) {
    const id = r.getAttribute('data-review-id');
    if (seen.has(id)) continue; seen.add(id);
    const resp = r.querySelector('.CDe7pd');
    const textEl = [...r.querySelectorAll('.wiI7pd')].find(e => !resp || !resp.contains(e));
    let estrellas = null;
    const st = r.querySelector('[role="img"][aria-label*="estrella"]');
    if (st) { const m = st.getAttribute('aria-label').match(/(\d+(?:[.,]\d+)?)/); if (m) estrellas = parseFloat(m[1].replace(',', '.')); }
    else { const f = r.querySelector('.fzvQIb'); if (f) { const m = T(f).match(/(\d+)\s*\/\s*5/); if (m) estrellas = +m[1]; } }
    const cuando = T(r.querySelector('.rsqaWe')) || T(r.querySelector('.xRkPPb')).split(' en ')[0] || '';
    let respuesta = '', respCuando = '';
    if (resp) {
      const t = resp.querySelector('.wiI7pd');
      respuesta = t ? T(t) : T(resp).replace(/^Respuesta del propietario\s*/i, '');
      respCuando = T(resp.querySelector('.DZSIDd'));
    }
    let texto = textEl ? T(textEl) : '';
    const extras = [...r.querySelectorAll('.PBK6be')].map(e => {
      const ls = T(e).split('\n').map(x => x.trim()).filter(Boolean);
      return ls.length >= 2 ? ls[0] + ': ' + ls.slice(1).join(' ') : ls.join(' ');
    }).filter(Boolean);
    if (extras.length) texto = (texto + (texto ? '\n' : '') + extras.join('\n')).trim();
    const autorEl = r.querySelector('.d4r55');
    const fotos = r.querySelectorAll('button.Tya61d').length;
    out.push({id, autor: autorEl ? T(autorEl) : (r.getAttribute('aria-label') || ''), estrellas, cuando,
              texto, respuestaDueno: respuesta, respuestaCuando: respCuando, fotos});
  }
  return out;
}
"""

JS_EXPANDIR = r"""
() => {
  let n = 0;
  for (const b of document.querySelectorAll('div[data-review-id] button')) {
    const t = (b.innerText || '').trim();
    const al = b.getAttribute('aria-label') || '';
    if (t === 'Más' || al === 'Ver más' || /expandReview|expandOwner/.test(b.getAttribute('jsaction') || '')) {
      if (b.getAttribute('aria-expanded') === 'true') continue;
      try { b.click(); n++; } catch (e) {}
    }
  }
  return n;
}
"""


def leer_resenas(page, n_obj, deadline, n_total):
    if n_obj <= 0:
        return []
    if not click_tab(page, r"^Rese|Rese.as"):
        log("no hay pestana de resenas")
        return []
    try:
        page.wait_for_selector("div[data-review-id]", timeout=12000)
    except Exception:
        log("no aparecen resenas")
        return []
    page.wait_for_timeout(800)
    limitada = vista_limitada(page)
    ESTADO_VISTA["limitada"] = ESTADO_VISTA["limitada"] or limitada
    # ordenar por mas recientes (sin sesion Google lo bloquea con un aviso de inicio de sesion)
    if not limitada:
        try:
            sb = page.locator('button[aria-label*="Ordenar"], button[data-value="Ordenar"]').first
            if sb.count():
                sb.click(timeout=5000)
                page.wait_for_timeout(800)
                if cerrar_modal_login(page):
                    raise RuntimeError("Google pide iniciar sesion para ordenar")
                mi = page.locator('[role="menuitemradio"]:has-text("Más recientes")').first
                mi.wait_for(timeout=5000)
                mi.click(timeout=5000)
                page.wait_for_timeout(2000)
                log("resenas ordenadas por mas recientes")
                ESTADO_VISTA["orden"] = "más recientes"
        except Exception as e:
            log("no se pudo ordenar resenas (sigo):", str(e).splitlines()[0][:120])
            cerrar_modal_login(page)
            try:
                page.keyboard.press("Escape")
            except Exception:
                pass
    else:
        log("Google muestra la 'vista limitada' (sin sesion): solo unas pocas resenas, sin ordenar")
    objetivo = min(n_obj, n_total) if n_total else n_obj
    resenas, ultimo, quietos = [], 0, 0
    max_quietos = 3 if limitada else 8
    while time.time() < deadline:
        cnt = page.evaluate("() => new Set([...document.querySelectorAll('div[data-review-id]')].map(e => e.getAttribute('data-review-id'))).size")
        if cnt >= objetivo:
            break
        if cnt == ultimo:
            quietos += 1
            if quietos >= max_quietos:
                log("las resenas dejan de cargar en", cnt)
                break
        else:
            quietos = 0
        ultimo = cnt
        page.evaluate(JS_MARCAR_SCROLL, "div[data-review-id]")
        page.evaluate("() => { const e = document.querySelector('[data-gm-scroll]'); if (e) e.scrollTop = e.scrollHeight; }")
        page.wait_for_timeout(900 if quietos < 3 else 1600)
        if quietos == 4:
            # pequeno meneo para disparar la carga
            page.evaluate("() => { const e = document.querySelector('[data-gm-scroll]'); if (e) e.scrollTop = e.scrollHeight - e.clientHeight - 400; }")
            page.wait_for_timeout(500)
    for _ in range(3):
        n = page.evaluate(JS_EXPANDIR)
        if not n:
            break
        page.wait_for_timeout(700)
    cerrar_modal_login(page)
    resenas = page.evaluate(JS_RESENAS)
    resenas = [r for r in resenas if r["autor"] or r["texto"]]
    log(f"resenas leidas: {len(resenas)}")
    return resenas[:n_obj]


ESTADO_VISTA = {"limitada": False, "orden": "más relevantes (orden de Google)"}


def vista_limitada(page):
    try:
        return bool(page.evaluate("() => /vista limitada de Google Maps/i.test(document.body.innerText)"))
    except Exception:
        return False


def cerrar_modal_login(page):
    """Cierra el aviso 'Inicia sesion para disfrutar...' si aparece. True si lo habia."""
    try:
        if page.evaluate("() => /Inicia sesión para disfrutar/i.test(document.body.innerText)"):
            b = page.locator('div[role="dialog"] button:has-text("Cerrar"), button:has-text("Cerrar")').first
            if b.count():
                b.click(timeout=3000)
                page.wait_for_timeout(500)
            return True
    except Exception:
        pass
    return False


JS_FOTOS_RESENAS = r"""
() => {
  const urls = [];
  for (const el of document.querySelectorAll('div[data-review-id] button[style*="googleusercontent"], div[data-review-id] [style*="googleusercontent"]')) {
    const m = (el.getAttribute('style') || '').match(/https:\/\/lh\d\.googleusercontent\.com\/[^"')\s]+/);
    if (m) urls.push(m[0]);
  }
  return urls;
}
"""


JS_FOTOS = r"""
() => {
  const urls = [];
  const take = s => {
    if (!s) return;
    const re = /https:\/\/lh\d\.googleusercontent\.com\/[^"')\s]+/g;
    let m; while ((m = re.exec(s))) urls.push(m[0]);
  };
  const root = document.querySelectorAll('a[data-photo-index]').length ? document.querySelectorAll('a[data-photo-index]') : [document.body];
  for (const r of root) {
    for (const el of [r, ...r.querySelectorAll('[style*="googleusercontent"], img')]) {
      take(el.getAttribute && el.getAttribute('style'));
      if (el.tagName === 'IMG') take(el.getAttribute('src'));
    }
  }
  return {urls, n: document.querySelectorAll('a[data-photo-index]').length};
}
"""


def abrir_galeria(page):
    for sel in ['button[aria-label^="Foto de"]', 'button[jsaction*="heroHeaderImage"]',
                'div.ZKCDEc button', 'button[aria-label*="Ver fotos"]', 'button[aria-label*="foto"]']:
        try:
            loc = page.locator(sel).first
            if loc.count():
                loc.click(timeout=6000)
                page.wait_for_selector("a[data-photo-index]", timeout=12000)
                page.wait_for_timeout(1200)
                return True
        except Exception:
            continue
    return False


def recoger_pestana(page, n_max, deadline):
    vistos = []
    quietos, ultimo = 0, -1
    page.evaluate(JS_MARCAR_SCROLL, "a[data-photo-index]")
    while time.time() < deadline and len(vistos) < n_max:
        res = page.evaluate(JS_FOTOS)
        for u in res["urls"]:
            if es_foto_lugar(u):
                big, base = foto_grande(u)
                if base and base not in [b for _, b in vistos]:
                    vistos.append((big, base))
        if len(vistos) == ultimo:
            quietos += 1
            if quietos >= 5:
                break
        else:
            quietos = 0
        ultimo = len(vistos)
        page.evaluate("() => { const e = document.querySelector('[data-gm-scroll]'); if (e) e.scrollTop += e.clientHeight * 0.9; }")
        page.wait_for_timeout(700)
    return vistos


def leer_fotos(page, place_url, n_obj, deadline, extra_resenas=None):
    if n_obj <= 0:
        return []
    out = []
    bases = set()
    try:
        page.goto(place_url, wait_until="domcontentloaded")
        page.wait_for_selector("h1", timeout=20000)
        page.wait_for_timeout(1500)
    except Exception as e:
        log("no se pudo recargar la ficha para fotos:", e)
    plan = []
    tabs = []
    if abrir_galeria(page):
        tabs = page.evaluate(JS_TABS)
        log("pestanas de fotos:", [t["text"] or t["label"] for t in tabs] or "(ninguna: vista limitada)")
    else:
        log("no se pudo abrir la galeria de fotos")
        plan = None
    if plan is not None:
        if any(re.search(r"propietario", t["text"] + t["label"], re.I) for t in tabs):
            plan.append(("Del propietario", r"propietario"))
        plan.append(("Todas", r"^Tod|^All"))
    for nombre, patron in plan or []:
        if time.time() > deadline or len(out) >= n_obj * 2:
            break
        try:
            if not click_tab(page, patron):
                if nombre != "Todas":
                    continue
            page.wait_for_timeout(1500)
        except Exception as e:
            log("no se pudo pulsar la pestana", nombre, e)
            continue
        got = recoger_pestana(page, n_obj * 2, deadline)
        nuevos = 0
        for big, base in got:
            if base in bases:
                continue
            bases.add(base)
            out.append({"url": big, "pestana": nombre})
            nuevos += 1
        log(f"fotos en '{nombre}': {nuevos} nuevas")
    nuevos = 0
    for u in extra_resenas or []:
        if not es_foto_lugar(u):
            continue
        big, base = foto_grande(u)
        if base and base not in bases:
            bases.add(base)
            out.append({"url": big, "pestana": "Reseñas"})
            nuevos += 1
    if nuevos:
        log(f"fotos de las resenas: {nuevos} nuevas")
    return out


def descargar_fotos(cands, carpeta, n_obj, deadline):
    os.makedirs(carpeta, exist_ok=True)
    resultados = [None] * len(cands)

    def tarea(i):
        if time.time() > deadline:
            return i, None
        try:
            data = descargar(cands[i]["url"])
            return i, data
        except Exception as e:
            log("descarga fallida:", cands[i]["url"][:80], e)
            return i, None

    with cf.ThreadPoolExecutor(max_workers=8) as ex:
        futs = [ex.submit(tarea, i) for i in range(len(cands))]
        try:
            for f in cf.as_completed(futs, timeout=max(5, deadline - time.time())):
                i, data = f.result()
                resultados[i] = data
        except cf.TimeoutError:
            log("tiempo de descarga agotado; guardo las que haya")
    fotos, hashes, desc = [], set(), 0
    for c, data in zip(cands, resultados):
        if len(fotos) >= n_obj:
            break
        if not data:
            continue
        w, h, tipo = img_size(data)
        if max(w, h) < 400 or min(w, h) < 250:
            desc += 1
            continue
        hsh = hashlib.sha1(data).hexdigest()
        if hsh in hashes:
            desc += 1
            continue
        hashes.add(hsh)
        nombre = f"{len(fotos) + 1:02d}.jpg"
        if tipo not in ("jpeg", "?"):
            try:
                from PIL import Image
                import io
                im = Image.open(io.BytesIO(data)).convert("RGB")
                buf = io.BytesIO()
                im.save(buf, "JPEG", quality=92)
                data = buf.getvalue()
            except Exception:
                pass
        with open(os.path.join(carpeta, nombre), "wb") as fh:
            fh.write(data)
        fotos.append({"archivo": "fotos/" + nombre, "url": c["url"], "pestana": c["pestana"],
                      "ancho": w, "alto": h})
    if desc:
        log(f"fotos descartadas (pequenas o duplicadas): {desc}")
    return fotos


def leer_ficha_basica(page):
    d = page.evaluate(JS_FICHA)
    if len(d["horario"]) < 7:
        if expandir_horario(page):
            d2 = page.evaluate(JS_FICHA)
            if len(d2["horario"]) > len(d["horario"]):
                d["horario"] = d2["horario"]
            try:
                page.keyboard.press("Escape")
            except Exception:
                pass
    lat, lng = latlng_from_url(page.url)
    horario = {}
    for dia in DIAS:
        horario[DIAS_ACENTO.get(dia, dia)] = d["horario"].get(dia, "")
    nres = entero(d["nres"])
    return {
        "nombre": d["nombre"], "categoria": d["categoria"], "direccion": d["direccion"],
        "telefono": d["telefono"], "telefonoInternacional": d["telefonoRaw"],
        "web": limpiar_web(d["web"]), "nota": num(d["nota"]), "numResenas": nres,
        "horario": horario, "descripcion": "\n\n".join(d["descripcion"]),
        "plusCode": d["items"].get("oloc", ""), "mapsUrl": page.url, "lat": lat, "lng": lng,
    }


def esperar_latlng(page, segundos=6):
    t = time.time() + segundos
    while time.time() < t:
        if latlng_from_url(page.url)[0] is not None and "/place/" in page.url:
            return
        page.wait_for_timeout(400)


# ---------------------------------------------------------------- salida texto
def texto_ficha(d):
    L = []
    L.append(f"{d['nombre']}")
    L.append("=" * max(10, len(d["nombre"])))
    L.append(f"Categoría:  {d['categoria']}")
    L.append(f"Dirección:  {d['direccion']}")
    L.append(f"Teléfono:   {d['telefono']}")
    L.append(f"Web:        {d['web'] or '(sin web)'}")
    nota = "" if d["nota"] is None else str(d["nota"]).replace(".", ",")
    L.append(f"Nota:       {nota} ({d['numResenas'] or 0} reseñas)")
    L.append(f"Maps:       {d['mapsUrl']}")
    L.append(f"Coordenadas: {d['lat']}, {d['lng']}")
    L.append(f"Coincidencia: {d['coincidencia']}")
    L.append("")
    L.append("HORARIO")
    for k, v in d["horario"].items():
        L.append(f"  {k:<10} {v or '(sin dato)'}")
    if d.get("descripcion"):
        L += ["", "DESCRIPCIÓN", d["descripcion"]]
    if d.get("atributos"):
        L += ["", "ATRIBUTOS"] + [f"  - {a}" for a in d["atributos"]]
    L += ["", f"RESEÑAS ({len(d['resenas'])} capturadas)"]
    for i, r in enumerate(d["resenas"], 1):
        est = "" if r["estrellas"] is None else f"{r['estrellas']:g}★"
        L.append("")
        L.append(f"[{i}] {r['autor']} · {est} · {r['cuando']}")
        if r["texto"]:
            L.append(r["texto"])
        else:
            L.append("(solo puntuación, sin texto)")
        if r.get("respuestaDueno"):
            cuando = f" ({r['respuestaCuando']})" if r.get("respuestaCuando") else ""
            L.append(f"  > Respuesta del propietario{cuando}: {r['respuestaDueno']}")
    L += ["", f"FOTOS ({len(d['fotos'])})"]
    for f in d["fotos"]:
        L.append(f"  {f['archivo']}  [{f['pestana']}] {f.get('ancho', '')}x{f.get('alto', '')}  {f['url']}")
    return "\n".join(L) + "\n"


def guardar_place(out_dir, d):
    os.makedirs(out_dir, exist_ok=True)
    tmp = os.path.join(out_dir, "maps.json.tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(d, fh, ensure_ascii=False, indent=2)
    os.replace(tmp, os.path.join(out_dir, "maps.json"))
    with open(os.path.join(out_dir, "maps.txt"), "w", encoding="utf-8") as fh:
        fh.write(texto_ficha(d))


# ---------------------------------------------------------------- comandos
def cmd_place(a):
    limite = a.timeout
    deadline = T0 + limite - min(25, limite * 0.15)
    estado = {"data": None}

    def parcial():
        if estado["data"]:
            d = dict(estado["data"])
            d["incompleto"] = True
            guardar_place(a.out, d)

    wd = Watchdog(limite, parcial)
    wd.start()
    nav = Navegador(a.headed)
    page = nav.page
    try:
        es_url = a.consulta.startswith("http")
        url = con_hl(a.consulta) if es_url else search_url(a.consulta)
        tipo = abrir(page, url, deadline)
        coincidencia = ""
        if tipo == "list":
            cards = tarjetas(page, 12, min(deadline, time.time() + 25))
            if not cards:
                raise NotFound("la lista de resultados esta vacia")
            puntuadas = sorted(((similitud(c["nombre"], a.consulta) +
                                 (0.05 if any(t in norm(c["direccion"]) for t in norm(a.consulta).split()) else 0), i, c)
                                for i, c in enumerate(cards)), key=lambda x: (-x[0], x[1]))
            sc, _, best = puntuadas[0]
            otros = ", ".join(f"{c['nombre']} ({s:.2f})" for s, _, c in puntuadas[1:4])
            coincidencia = (f"lista de {len(cards)} resultados; abierto el que mejor casa: "
                            f"'{best['nombre']}' (similitud {sc:.2f}). Otros: {otros}")
            if sc < 0.3:
                cands = "; ".join(f"{c['nombre']} -> {c['mapsUrl']}" for _, _, c in puntuadas[:6])
                raise NotFound(f"ningun resultado de la lista se parece a la consulta (mejor: "
                               f"'{best['nombre']}', similitud {sc:.2f}). Candidatos: {cands}")
            if sc < 0.6:
                coincidencia = "AVISO coincidencia dudosa. " + coincidencia
            log(coincidencia)
            tipo = abrir(page, con_hl(best["mapsUrl"]), deadline)
            if tipo != "place":
                raise RuntimeError("no se pudo abrir la ficha elegida")
        esperar_latlng(page)
        base = leer_ficha_basica(page)
        if not base["categoria"] and not base["telefono"] and base["numResenas"] is None:
            raise NotFound(f"Google devuelve '{base['nombre']}', que parece una localidad o zona, "
                           "no un negocio. Prueba con otro nombre o pasa la URL de la ficha.")
        if not coincidencia:
            if es_url:
                coincidencia = "ficha abierta desde la URL indicada"
            else:
                s = similitud(base["nombre"], a.consulta)
                coincidencia = f"ficha directa (Google abrio la ficha); similitud nombre/consulta {s:.2f}"
                if s < 0.6:
                    coincidencia = "AVISO coincidencia dudosa: " + coincidencia
        place_url = base["mapsUrl"]
        log(f"ficha: {base['nombre']} | {base['categoria']} | {base['telefono']} | {base['web']}")
        data = {"nombre": base["nombre"], "categoria": base["categoria"], "direccion": base["direccion"],
                "telefono": base["telefono"], "telefonoInternacional": base["telefonoInternacional"],
                "web": base["web"], "nota": base["nota"], "numResenas": base["numResenas"],
                "horario": base["horario"], "descripcion": base["descripcion"], "atributos": [],
                "mapsUrl": place_url, "lat": base["lat"], "lng": base["lng"], "plusCode": base["plusCode"],
                "coincidencia": coincidencia, "consulta": a.consulta,
                "fecha": time.strftime("%Y-%m-%d %H:%M"), "resenas": [], "fotos": []}
        estado["data"] = data
        # informacion / atributos
        try:
            if click_tab(page, r"^Informaci|Informaci.n de|^Acerca"):
                page.wait_for_timeout(1800)
                ab = page.evaluate(JS_ABOUT)
                data["atributos"] = ab["atributos"]
                extra = [x for x in ab["descs"] if x not in data["descripcion"]]
                if extra:
                    data["descripcion"] = "\n\n".join([data["descripcion"]] + extra).strip()
                log(f"atributos: {len(data['atributos'])}")
        except Exception as e:
            log("no se pudo leer Informacion:", str(e).splitlines()[0][:150])
        # resenas
        try:
            t_res = min(deadline - 70, time.time() + 100) if a.photos else deadline
            data["resenas"] = leer_resenas(page, a.reviews, t_res, data["numResenas"])
        except Exception as e:
            log("fallo leyendo resenas (sigo):", str(e).splitlines()[0][:150])
            try:
                data["resenas"] = page.evaluate(JS_RESENAS)[:a.reviews]
            except Exception:
                pass
        for r in data["resenas"]:
            r.pop("id", None)
        fotos_resenas = []
        try:
            fotos_resenas = page.evaluate(JS_FOTOS_RESENAS)
        except Exception:
            pass
        data["vistaLimitada"] = ESTADO_VISTA["limitada"]
        data["ordenResenas"] = ESTADO_VISTA["orden"]
        if ESTADO_VISTA["limitada"]:
            data["aviso"] = ("Google Maps sin sesion muestra una 'vista limitada': solo unas pocas resenas "
                             "(las 'mas relevantes'), sin ordenar ni paginar, y la galeria reducida.")
        estado["data"] = data
        # fotos
        if a.photos:
            try:
                cands = leer_fotos(page, place_url, a.photos, deadline - 25, fotos_resenas)
                log(f"candidatas a foto: {len(cands)}")
                data["fotos"] = descargar_fotos(cands, os.path.join(a.out, "fotos"), a.photos, deadline)
            except Exception as e:
                log("fallo con las fotos (sigo):", str(e).splitlines()[0][:150])
        guardar_place(a.out, data)
        wd.cancel()
        dias_ok = sum(1 for v in data["horario"].values() if v)
        resp = sum(1 for r in data["resenas"] if r.get("respuestaDueno"))
        print(json.dumps({"ok": True, "nombre": data["nombre"], "web": data["web"], "telefono": data["telefono"],
                          "nota": data["nota"], "numResenas": data["numResenas"], "horarioDias": dias_ok,
                          "resenas": len(data["resenas"]), "respuestasDueno": resp,
                          "fotos": len(data["fotos"]), "vistaLimitada": data["vistaLimitada"],
                          "coincidenciaDudosa": data["coincidencia"].startswith("AVISO"),
                          "out": os.path.abspath(a.out)}, ensure_ascii=False))
        return EXIT_OK
    finally:
        nav.close()


def cmd_search(a):
    limite = a.timeout or (90 + a.max * 22)
    deadline = T0 + limite - 15
    estado = {"res": None}

    def parcial():
        if estado["res"] is not None:
            with open(a.out, "w", encoding="utf-8") as fh:
                json.dump(estado["res"], fh, ensure_ascii=False, indent=2)

    wd = Watchdog(limite, parcial)
    wd.start()
    nav = Navegador(a.headed)
    page = nav.page
    try:
        tipo = abrir(page, search_url(a.consulta), deadline)
        if tipo == "place":
            esperar_latlng(page)
            b = leer_ficha_basica(page)
            if not b["categoria"] and not b["telefono"] and b["numResenas"] is None:
                raise NotFound(f"Google devuelve '{b['nombre']}', que parece una localidad o zona, no negocios")
            res = [{"nombre": b["nombre"], "categoria": b["categoria"], "nota": b["nota"],
                    "numResenas": b["numResenas"], "direccion": b["direccion"], "telefono": b["telefono"],
                    "web": b["web"], "mapsUrl": b["mapsUrl"]}]
            log("Google abrio directamente una ficha (un solo resultado)")
        else:
            res = tarjetas(page, a.max, min(deadline, time.time() + 90))
            log(f"tarjetas en la lista: {len(res)}")
            if len(res) < a.max:
                log(f"AVISO: Google solo da {len(res)} resultados para esta busqueda (sin sesion la lista "
                    "es corta); para mas, repite con consultas mas concretas (otra categoria o barrio)")
            estado["res"] = res
            if not a.rapido:
                for i, r in enumerate(res):
                    if time.time() > deadline - 10:
                        log("tiempo agotandose: el resto queda con datos de la lista")
                        break
                    time.sleep(random.uniform(1.0, 3.0))
                    try:
                        t = abrir(page, con_hl(r["mapsUrl"]), min(deadline, time.time() + 40), esperar=25)
                        if t != "place":
                            continue
                        esperar_latlng(page, 3)
                        b = leer_ficha_basica(page)
                        r["telefono"] = b["telefono"]
                        r["web"] = b["web"]
                        r["direccion"] = b["direccion"] or r["direccion"]
                        r["categoria"] = b["categoria"] or r["categoria"]
                        if b["nota"] is not None:
                            r["nota"] = b["nota"]
                        if b["numResenas"] is not None:
                            r["numResenas"] = b["numResenas"]
                        r["mapsUrl"] = b["mapsUrl"] or r["mapsUrl"]
                        r["fichaLeida"] = True
                        log(f"[{i + 1}/{len(res)}] {r['nombre']} | {r['telefono']} | {r['web']}")
                    except Blocked:
                        estado["res"] = res
                        parcial()
                        raise
                    except Exception as e:
                        log(f"[{i + 1}] no se pudo leer la ficha de {r['nombre']}: {str(e).splitlines()[0][:120]}")
                        r["fichaLeida"] = False
        estado["res"] = res
        d = os.path.dirname(os.path.abspath(a.out))
        os.makedirs(d, exist_ok=True)
        with open(a.out, "w", encoding="utf-8") as fh:
            json.dump(res, fh, ensure_ascii=False, indent=2)
        wd.cancel()
        print(json.dumps({"ok": True, "resultados": len(res),
                          "conWeb": sum(1 for r in res if r.get("web")),
                          "sinWeb": sum(1 for r in res if not r.get("web")),
                          "out": os.path.abspath(a.out)}, ensure_ascii=False))
        for r in res:
            print(f"- {r['nombre']} | {r.get('categoria', '')} | {r.get('nota')} ({r.get('numResenas')}) | "
                  f"{r.get('telefono', '')} | {r.get('web') or 'SIN WEB'}")
        return EXIT_OK
    finally:
        nav.close()


class _Parser(argparse.ArgumentParser):
    def error(self, message):  # errores de uso -> codigo 1 (el 2 es "sin resultados")
        self.print_usage(sys.stderr)
        print(f"ERROR: {message}", file=sys.stderr, flush=True)
        os._exit(EXIT_ERR)


def main():
    global VERBOSE
    p = _Parser(
        prog="gmaps.py",
        description="Extrae datos de Google Maps (ficha completa o lista de busqueda) con Chromium headless.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=("Ejemplos:\n"
                '  python gmaps.py place "Nombre del negocio Madrid" --out "C:/ruta con espacios/negocio"\n'
                '  python gmaps.py place "https://www.google.com/maps/place/..." --out dir --reviews 60 --photos 30\n'
                '  python gmaps.py search "peluqueria canina Pinto" --out lista.json --max 20\n\n'
                "Salida: 0 ok, 1 error, 2 sin resultados, 3 tiempo agotado, 4 captcha/bloqueo de Google."))
    sub = p.add_subparsers(dest="cmd", required=True)
    pp = sub.add_parser("place", help="ficha completa: datos, horario, resenas y fotos")
    pp.add_argument("consulta", help="texto de busqueda (nombre + localidad) o URL de Google Maps")
    pp.add_argument("--out", required=True, help="carpeta de salida (maps.json, maps.txt, fotos/)")
    pp.add_argument("--reviews", type=int, default=90, help="resenas a capturar (def. 90; 0 = ninguna)")
    pp.add_argument("--photos", type=int, default=45, help="fotos a descargar (def. 45; 0 = ninguna)")
    pp.add_argument("--timeout", type=int, default=240, help="limite total en segundos (def. 240)")
    ps = sub.add_parser("search", help="lista de negocios con web y telefono verificados en cada ficha")
    ps.add_argument("consulta", help='p.ej. "peluqueria canina Pinto"')
    ps.add_argument("--out", required=True, help="archivo JSON de salida")
    ps.add_argument("--max", type=int, default=40, help="maximo de resultados (def. 40)")
    ps.add_argument("--rapido", action="store_true", help="no abrir cada ficha (web/telefono menos fiables)")
    ps.add_argument("--timeout", type=int, default=0, help="limite total en s (def. 90 + 22*max)")
    for x in (pp, ps):
        x.add_argument("--headed", action="store_true", help="mostrar el navegador (depurar)")
        x.add_argument("--quiet", action="store_true", help="sin progreso en stderr")
    a = p.parse_args()
    VERBOSE = not a.quiet
    try:
        return cmd_place(a) if a.cmd == "place" else cmd_search(a)
    except Blocked as e:
        die(EXIT_BLOCKED, f"BLOQUEO DE GOOGLE: {e}")
    except TiempoAgotado as e:
        die(EXIT_TIMEOUT, f"tiempo agotado: {e}")
    except NotFound as e:
        die(EXIT_NOTFOUND, f"sin resultados: {e}")
    except KeyboardInterrupt:
        die(EXIT_ERR, "interrumpido")
    except Exception as e:
        if VERBOSE:
            traceback.print_exc()
        die(EXIT_ERR, f"{type(e).__name__}: {str(e).splitlines()[0] if str(e) else ''}")


if __name__ == "__main__":
    code = main()
    sys.stdout.flush()
    sys.stderr.flush()
    os._exit(code or 0)
