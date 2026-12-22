#!/usr/bin/env python3
"""web.py - vuelca una página pública: texto, captura, enlaces e imágenes.

Uso:
  python web.py "<url>" --out DIR [--scroll 6] [--min 300] [--max-imgs 60] [--mobile]

Guarda en DIR:
  page.txt    título, URL final, meta description y el innerText de la página
  page.png    captura de página completa (altura máx. 6000 px)
  links.txt   enlaces (texto <TAB> href), sin repetir; tel:, mailto: y wa.me incluidos
  imgs/NN.jpg imágenes de al menos --min px de ancho (el candidato mayor de srcset;
              también background-image y og:image), convertidas a JPEG
  imgs/index.txt  NN.jpg <TAB> ancho x alto <TAB> alt <TAB> URL de origen

Rechaza las cookies opcionales si aparece aviso (Rechazar, Rechazar todo,
Solo necesarias, Decline optional cookies, Only allow essential...).
--scroll N: número de pantallas que baja para que cargue el contenido perezoso.
Tiempo total máximo: 90 s (lo ya guardado se conserva).

Ejemplos:
  python web.py "https://www.instagram.com/panaderia.sol/" --out "webs/sol/research/ig"
  python web.py "https://booksy.com/es-es/12345_peluqueria" --out "research/booksy" --scroll 10 --min 400
"""
import argparse
import base64
import concurrent.futures as cf
import hashlib
import io
import os
import re
import sys
import threading
import time
import urllib.parse
import urllib.request

try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

TOTAL = 90.0
T0 = time.time()
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
UA_MOB = ("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 "
          "(KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36")


def left():
    return TOTAL - (time.time() - T0)


def log(msg):
    print(msg, flush=True)


def die(msg, code=1):
    print("ERROR: " + msg, file=sys.stderr, flush=True)
    sys.exit(code)


def watchdog():
    print(f"ERROR: tiempo total superado ({TOTAL:.0f} s). Se conserva lo guardado hasta ahora.",
          file=sys.stderr, flush=True)
    os._exit(3)


REJECT_JS = r"""
() => {
  const pats = [
    /^rechazar( todo| todas| todas las cookies| cookies opcionales| las cookies opcionales| cookies no esenciales)?$/i,
    /^(s[oó]lo|solo|usar s[oó]lo|permitir s[oó]lo)( las)? (cookies )?(necesarias|esenciales)( cookies)?$/i,
    /^permitir s[oó]lo las cookies esenciales$/i,
    /^decline( all| optional cookies)?$/i,
    /^only allow essential( cookies)?$/i,
    /^reject( all| all cookies| optional cookies)?$/i,
    /^no acepto$/i, /^denegar( todo)?$/i, /^continuar sin aceptar$/i,
    /^necessary cookies only$/i, /^use necessary cookies only$/i
  ];
  const els = [...document.querySelectorAll('button, [role=button], a, input[type=button], input[type=submit], div[tabindex]')];
  const vis = e => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e);
    return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05; };
  for (const p of pats) {
    for (const e of els) {
      const t = (e.innerText || e.value || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
      if (t.length < 60 && p.test(t) && vis(e)) { e.setAttribute('data-webpy-reject', '1'); return t; }
    }
  }
  return null;
}
"""

COLLECT_JS = r"""
(minW) => {
  const out = []; const seen = new Set();
  const abs = u => { try { return new URL(u, location.href).href; } catch (e) { return null; } };
  const best = (ss) => {
    if (!ss) return null; let bu = null, bw = -1;
    // separa candidatos por comas seguidas de espacio (las URL pueden llevar comas)
    for (const part of ss.split(/,\s+(?=\S)/)) {
      const m = part.trim().match(/^(\S+)(?:\s+(\d+(?:\.\d+)?)([wx]))?$/); if (!m) continue;
      let w = m[2] ? parseFloat(m[2]) * (m[3] === 'x' ? 1000 : 1) : 1;
      if (w > bw) { bw = w; bu = m[1]; }
    }
    return bu;
  };
  const add = (u, alt, w, how) => { if (!u) return; u = abs(u); if (!u || seen.has(u)) return;
    if (!/^(https?:|data:image\/)/.test(u)) return; seen.add(u); out.push({url: u, alt: alt || '', w: w || 0, how}); };
  for (const img of document.images) {
    const pic = img.closest('picture'); let cand = [];
    if (pic) for (const s of pic.querySelectorAll('source')) { const b = best(s.srcset || s.getAttribute('data-srcset')); if (b) cand.push(b); }
    const b = best(img.srcset || img.getAttribute('data-srcset'));
    if (b) cand.push(b);
    for (const k of ['data-src', 'data-lazy-src', 'data-original', 'data-full', 'data-large_image']) { const v = img.getAttribute(k); if (v) cand.push(v); }
    cand.push(img.currentSrc || img.src);
    const nw = img.naturalWidth || 0;
    // si se conoce el ancho natural y es pequeño, y no hay srcset mayor, se descarta luego al descargar
    add(cand[0], img.alt, nw, 'img');
  }
  for (const m of document.querySelectorAll('meta[property="og:image"], meta[name="twitter:image"]')) add(m.content, 'og:image', 0, 'meta');
  const all = document.querySelectorAll('body *'); let n = 0;
  for (const el of all) {
    if (++n > 6000) break;
    const bg = getComputedStyle(el).backgroundImage;
    if (!bg || bg === 'none') continue;
    const r = el.getBoundingClientRect(); if (r.width < minW * 0.5 && r.height < minW * 0.5) continue;
    for (const m of bg.matchAll(/url\(["']?([^"')]+)["']?\)/g)) add(m[1], (el.getAttribute('aria-label') || ''), 0, 'bg');
  }
  return out;
}
"""

LINKS_JS = r"""
() => [...document.querySelectorAll('a[href]')].filter(a =>
  !a.closest('[id*=cookie i],[class*=cookie i],[id*=consent i],[class*=consent i],[id*=Cybot],[id*=onetrust i],[id*=didomi i],[id*=usercentrics i]')
).map(a => [
  (a.innerText || a.getAttribute('aria-label') || a.title || '').replace(/\s+/g, ' ').trim().slice(0, 120),
  a.href
])
"""


def try_reject(page):
    frames = [page.main_frame] + [f for f in page.frames if f != page.main_frame]
    for fr in frames:
        try:
            t = fr.evaluate(REJECT_JS)
        except Exception:
            continue
        if t:
            try:
                fr.locator("[data-webpy-reject]").first.click(timeout=4000)
                log(f"Cookies: pulsado «{t}»")
                page.wait_for_timeout(900)
                return True
            except Exception as e:
                try:
                    fr.evaluate("() => document.querySelector('[data-webpy-reject]').click()")
                    log(f"Cookies: pulsado «{t}» (por JS)")
                    page.wait_for_timeout(900)
                    return True
                except Exception:
                    log(f"Cookies: no se pudo pulsar «{t}» ({e.__class__.__name__})")
    return False


CLOSE_JS = r"""
() => {
  let n = 0;
  for (const d of document.querySelectorAll('[role=dialog], [aria-modal=true]')) {
    if (/cookie|consent/i.test(d.innerText || '')) continue;
    const b = d.querySelector('[aria-label="Cerrar" i], [aria-label="Close" i], [aria-label="Cerrar diálogo" i], button[class*=close i]')
      || [...d.querySelectorAll('svg[aria-label]')].find(s => /^(cerrar|close)$/i.test(s.getAttribute('aria-label')));
    if (b) { (b.closest('button,[role=button]') || b).dispatchEvent(new MouseEvent('click', {bubbles: true})); n++; }
  }
  return n;
}
"""


def close_modals(page):
    """Cierra ventanas de 'inicia sesión' o similares que tapan la página."""
    try:
        n = page.evaluate(CLOSE_JS)
        if n:
            page.wait_for_timeout(500)
            log(f"Ventanas emergentes cerradas: {n}")
        return n
    except Exception:
        return 0


def fetch(url, referer, timeout):
    if url.startswith("data:"):
        try:
            return base64.b64decode(url.split(",", 1)[1])
        except Exception:
            return None
    req = urllib.request.Request(url, headers={
        "User-Agent": UA, "Referer": referer,
        "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        "Accept-Language": "es-ES,es;q=0.9",
    })
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read(25 * 1024 * 1024)


def main():
    ap = argparse.ArgumentParser(
        prog="web.py",
        description="Vuelca texto, captura, enlaces e imágenes de una página pública (Playwright).",
        epilog="Ejemplos:" + __doc__.split("Ejemplos:")[1],
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    ap.add_argument("url")
    ap.add_argument("--out", required=True, help="carpeta de salida")
    ap.add_argument("--scroll", type=int, default=6, help="pantallas que baja para cargar contenido (por defecto 6)")
    ap.add_argument("--min", type=int, default=300, help="ancho mínimo de imagen en px (por defecto 300)")
    ap.add_argument("--max-imgs", type=int, default=60, help="máximo de imágenes a guardar (por defecto 60)")
    ap.add_argument("--mobile", action="store_true", help="abrir como móvil (390x844) en vez de escritorio")
    a = ap.parse_args()

    url = a.url.strip()
    if not re.match(r"^https?://", url, re.I):
        url = "https://" + url
    out = os.path.abspath(a.out)
    imgdir = os.path.join(out, "imgs")
    os.makedirs(imgdir, exist_ok=True)

    t = threading.Timer(TOTAL, watchdog)
    t.daemon = True
    t.start()

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        die("falta playwright para Python")
    try:
        from PIL import Image, ImageOps
    except ImportError:
        die("falta Pillow")

    cands = []
    final_url = url
    with sync_playwright() as pw:
        try:
            __import__("turno").entrar(minutos=10)  # cola del navegador: tools/turno.py
            browser = pw.chromium.launch(headless=True, args=["--disable-blink-features=AutomationControlled"])
        except Exception as e:
            die(f"no se pudo lanzar Chromium ({e}). ¿Falta 'playwright install chromium'?")
        if a.mobile:
            ctx = browser.new_context(locale="es-ES", timezone_id="Europe/Madrid", user_agent=UA_MOB,
                                      viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                      is_mobile=True, has_touch=True)
        else:
            ctx = browser.new_context(locale="es-ES", timezone_id="Europe/Madrid", user_agent=UA,
                                      viewport={"width": 1366, "height": 900},
                                      extra_http_headers={"Accept-Language": "es-ES,es;q=0.9"})
        ctx.add_init_script("Object.defineProperty(navigator,'webdriver',{get:()=>undefined})")
        page = ctx.new_page()
        page.set_default_timeout(15000)
        try:
            resp = page.goto(url, wait_until="domcontentloaded", timeout=45000)
        except Exception as e:
            browser.close()
            die(f"no se pudo abrir {url}: {str(e).splitlines()[0]}")
        if resp is not None and resp.status >= 400:
            log(f"AVISO: la página respondió HTTP {resp.status}")
        try:
            page.wait_for_load_state("load", timeout=min(12000, max(1000, (left() - 60) * 1000)))
        except Exception:
            pass
        page.wait_for_timeout(1500)
        if not try_reject(page):
            page.wait_for_timeout(1500)
            if not try_reject(page):
                log("Cookies: no se vio aviso de cookies (o no se reconoció)")

        # scroll para cargar contenido perezoso
        vh = page.viewport_size["height"]
        for i in range(max(0, a.scroll)):
            if left() < 45:
                log("AVISO: scroll cortado por tiempo")
                break
            try:
                page.mouse.wheel(0, vh * 0.9)
                page.evaluate(f"window.scrollBy(0, {int(vh * 0.1)})")
            except Exception:
                pass
            page.wait_for_timeout(700)
            if i == 1:
                try_reject(page)
        try:
            page.wait_for_load_state("networkidle", timeout=min(4000, max(500, (left() - 40) * 1000)))
        except Exception:
            pass
        close_modals(page)
        final_url = page.url

        # texto
        try:
            title = page.title()
            desc = page.evaluate("() => (document.querySelector('meta[name=description]')||{}).content || ''")
            txt = page.evaluate("() => document.body ? document.body.innerText : ''")
        except Exception as e:
            title, desc, txt = "", "", f"(no se pudo leer el texto: {e})"
        with open(os.path.join(out, "page.txt"), "w", encoding="utf-8") as fh:
            fh.write(f"TÍTULO: {title}\nURL: {final_url}\nDESCRIPCIÓN: {desc}\nFECHA: {time.strftime('%Y-%m-%d %H:%M')}\n\n{txt}\n")
        log(f"page.txt  {len(txt)} caracteres  ({title[:80]})")

        # enlaces
        try:
            links = page.evaluate(LINKS_JS)
        except Exception:
            links = []
        seen, lines = set(), []
        for text, href in links:
            if not href or href.startswith("javascript:") or href in seen:
                continue
            seen.add(href)
            lines.append(f"{text}\t{href}")
        with open(os.path.join(out, "links.txt"), "w", encoding="utf-8") as fh:
            fh.write("\n".join(lines) + ("\n" if lines else ""))
        special = [l for l in lines if re.search(r"\t(tel:|mailto:|https?://(wa\.me|api\.whatsapp))", l)]
        log(f"links.txt {len(lines)} enlaces" + (f" (tel/mail/whatsapp: {len(special)})" if special else ""))

        # imágenes (antes de volver arriba, con todo cargado)
        try:
            cands = page.evaluate(COLLECT_JS, a.min)
        except Exception as e:
            log(f"AVISO: no se pudieron listar imágenes ({e.__class__.__name__})")

        # captura
        try:
            close_modals(page)
            page.evaluate("window.scrollTo(0, 0)")
            page.wait_for_timeout(600)
            h = page.evaluate("() => Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)")
            w = page.viewport_size["width"]
            clip = {"x": 0, "y": 0, "width": w, "height": min(int(h), 6000)}
            page.screenshot(path=os.path.join(out, "page.png"), full_page=True, clip=clip,
                            timeout=max(3000, min(25000, (left() - 15) * 1000)))
            log(f"page.png  {w}x{clip['height']}" + (f" (recortada; la página mide {h}px)" if h > 6000 else ""))
        except Exception as e:
            log(f"AVISO: no se pudo hacer la captura ({str(e).splitlines()[0][:120]})")
        try:
            browser.close()
        except Exception:
            pass

    # descarga de imágenes en paralelo
    cands = cands[: a.max_imgs * 4]
    results = {}
    budget = left() - 4

    def job(c):
        tl = max(2.0, min(15.0, left() - 4))
        try:
            return c, fetch(c["url"], final_url, tl)
        except Exception as e:
            return c, e

    saved = 0
    hashes = set()
    index = []
    small = 0
    fails = 0
    if cands and budget > 3:
        ex = cf.ThreadPoolExecutor(max_workers=8)
        futs = [ex.submit(job, c) for c in cands]
        try:
            for f in cf.as_completed(futs, timeout=max(1, budget)):
                c, data = f.result()
                results[c["url"]] = data
        except cf.TimeoutError:
            log("AVISO: descarga de imágenes cortada por tiempo")
        ex.shutdown(wait=False, cancel_futures=True)
        for c in cands:
            data = results.get(c["url"])
            if data is None or isinstance(data, Exception):
                fails += 1
                continue
            if saved >= a.max_imgs:
                break
            hsh = hashlib.md5(data).hexdigest()
            if hsh in hashes:
                continue
            try:
                im = Image.open(io.BytesIO(data))
                im.load()
                im = ImageOps.exif_transpose(im)
            except Exception:
                continue  # svg, ico u otro formato no rasterizable
            if im.width < a.min:
                small += 1
                continue
            hashes.add(hsh)
            if im.mode in ("RGBA", "LA", "P"):
                im = im.convert("RGBA")
                bg = Image.new("RGB", im.size, (255, 255, 255))
                bg.paste(im, mask=im.split()[-1])
                im = bg
            elif im.mode != "RGB":
                im = im.convert("RGB")
            saved += 1
            name = f"{saved:02d}.jpg"
            im.save(os.path.join(imgdir, name), "JPEG", quality=88, optimize=True)
            u = c["url"] if not c["url"].startswith("data:") else "data:(incrustada)"
            index.append(f"{name}\t{im.width}x{im.height}\t{c['alt'][:80]}\t{c['how']}\t{u}")
    with open(os.path.join(imgdir, "index.txt"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(index) + ("\n" if index else ""))
    log(f"imgs/     {saved} imágenes ≥{a.min}px (candidatas {len(cands)}, pequeñas {small}, fallidas {fails})")
    log(f"OK {out}  ({time.time() - T0:.1f} s)")


if __name__ == "__main__":
    main()
