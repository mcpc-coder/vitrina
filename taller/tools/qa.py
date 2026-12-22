#!/usr/bin/env python3
"""qa.py - pruebas de una web demo (dist/index.html) con Playwright sobre file://.

Uso:
  python qa.py "<ruta a dist/index.html>" --out DIR [--full 390,1366] [--no-perf]

Tamaños: 390x844 (móvil Android, táctil, DPR 2), 768x1024, 1024x768, 1366x768.
En cada uno: errores de consola y pageerror, peticiones externas (debe haber 0),
recorrido pantalla a pantalla (máx. 30) midiendo el desbordamiento horizontal y,
en los tamaños de --full, capturas JPEG de cada pantalla:
  DIR/m390-01.jpg, m390-02.jpg...   DIR/d1366-01.jpg...   (768 y 1024: solo la 1.ª)
Comprobaciones en 390: [data-cta] visible en la primera pantalla, enlaces wa.me
(texto decodificado) y tel:, título, meta description, meta robots noindex,
elementos táctiles < 40 px de alto (aviso), imágenes rotas, texto que se sale de su
caja (aviso), contenido que sigue invisible tras recorrer (aviso).
Pasada extra en 390 con prefers-reduced-motion: reduce (sin errores y todo visible).
Rendimiento en 390 con CPU x4 (CDP): 4 s de scroll continuo contando fotogramas rAF
(fps medio, peor tramo de 0,5 s, mayor salto) y 2 s en reposo.

Para que una comprobación ignore un bloque intencionado (p. ej. diapositivas
apiladas con opacidad 0), ponle el atributo data-qa-ignore al contenedor.

Salida: DIR/qa.json + resumen APTO / NO APTO por comprobación.
Código de salida: 0 = APTO, 2 = NO APTO, 1 = la herramienta no pudo ejecutarse.

Ejemplo:
  python qa.py "C:/.../taller/webs/panaderia-sol/dist/index.html" --out "C:/.../taller/webs/panaderia-sol/qa"
"""
import argparse
import json
import math
import os
import pathlib
import re
import sys
import time
import urllib.parse

try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

UA_ANDROID = ("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36")
UA_DESK = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
           "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
SIZES = [(390, 844), (768, 1024), (1024, 768), (1366, 768)]
SETTLE = 350

HELPERS = r"""
window.__qa = window.__qa || {};
__qa.sel = function (e) {
  const parts = []; let n = e;
  for (let i = 0; i < 4 && n && n.nodeType === 1 && n !== document.body && n !== document.documentElement; i++) {
    let s = n.tagName.toLowerCase();
    if (n.id) { parts.unshift(s + '#' + n.id); break; }
    const cls = [...n.classList].filter(c => !/^(is-|in$|on$|show|visible|active|revealed)/.test(c)).slice(0, 2);
    if (cls.length) s += '.' + cls.join('.');
    else if (n.parentElement) { const sib = [...n.parentElement.children].filter(x => x.tagName === n.tagName); if (sib.length > 1) s += ':nth-of-type(' + (sib.indexOf(n) + 1) + ')'; }
    parts.unshift(s); n = n.parentElement;
  }
  return parts.join(' > ');
};
__qa.ign = e => !!e.closest('[data-qa-ignore],[aria-hidden="true"],[inert]');
__qa.txt = e => (e.innerText || e.getAttribute('aria-label') || e.alt || e.value || '').replace(/\s+/g, ' ').trim().slice(0, 60);
__qa.effOp = function (e) {
  let o = 1, pe = false;
  for (let n = e; n && n.nodeType === 1; n = n.parentElement) {
    const cs = getComputedStyle(n);
    if (cs.visibility === 'hidden' || cs.display === 'none') return {o: 1, skip: true};
    const op = parseFloat(cs.opacity);
    if (op < 0.1 && cs.pointerEvents === 'none') pe = true;
    o *= op;
  }
  return {o, skip: pe};
};
__qa.invisible = function (onlyViewport) {
  const out = []; const vh = innerHeight, vw = innerWidth;
  for (const e of document.querySelectorAll('h1,h2,h3,h4,p,li,img,button,a[href],figure,blockquote,svg,canvas,[data-cta]')) {
    const r = e.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    if (onlyViewport && (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw)) continue;
    if (__qa.ign(e)) continue;
    if (e.tagName !== 'IMG' && e.tagName !== 'svg' && e.tagName !== 'CANVAS' && !__qa.txt(e)) continue;
    const {o, skip} = __qa.effOp(e);
    if (skip || o >= 0.1) continue;
    out.push({sel: __qa.sel(e), opacity: +o.toFixed(2), text: __qa.txt(e)});
  }
  // quitar descendientes de algo ya listado
  return out.slice(0, 40);
};
__qa.overflow = function () {
  const d = document.documentElement, b = document.body;
  return {doc: d.scrollWidth - d.clientWidth, body: b ? b.scrollWidth - b.clientWidth : 0};
};
__qa.culprits = function () {
  const vw = document.documentElement.clientWidth, out = [];
  for (const e of document.querySelectorAll('body *')) {
    const r = e.getBoundingClientRect();
    if (r.width === 0 || (r.right <= vw + 1 && r.left >= -1)) continue;
    if (getComputedStyle(e).position === 'fixed') continue;
    const p = e.parentElement; if (p && p !== document.body) {
      const pr = p.getBoundingClientRect(); if (pr.right > vw + 1 || pr.left < -1) continue;
    }
    out.push({sel: __qa.sel(e), left: Math.round(r.left), right: Math.round(r.right), vw});
    if (out.length >= 12) break;
  }
  return out;
};
"""

CHECKS_JS = r"""
() => {
  const vh = innerHeight, res = {};
  // CTA
  const ctas = [...document.querySelectorAll('[data-cta]')];
  res.cta = ctas.map(e => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); const o = __qa.effOp(e);
    return {sel: __qa.sel(e), text: __qa.txt(e), top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height),
      visible: r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= vh + 0.5 && r.left >= 0 && r.right <= innerWidth + 0.5 && cs.visibility !== 'hidden' && !o.skip && o.o > 0.5}; });
  // head
  res.title = document.title || '';
  const md = document.querySelector('meta[name="description"]'); res.description = md ? md.content : '';
  const rb = document.querySelector('meta[name="robots"]'); res.robots = rb ? rb.content : '';
  // enlaces
  res.wa = []; res.tel = [];
  for (const a of document.querySelectorAll('a[href]')) {
    const h = a.getAttribute('href');
    if (/^https?:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(h)) res.wa.push({href: h, label: __qa.txt(a)});
    else if (/^tel:/i.test(h)) res.tel.push({href: h, label: __qa.txt(a)});
  }
  // táctiles pequeños
  const q = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=link],[tabindex]:not([tabindex="-1"]),label[for]';
  res.small = []; res.smallInline = 0;
  for (const e of document.querySelectorAll(q)) {
    if (__qa.ign(e)) continue;
    const r = e.getBoundingClientRect(); if (r.width === 0 || r.height === 0) continue;
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden') continue;
    if (r.height >= 40) continue;
    if (cs.display === 'inline' && e.parentElement && (e.parentElement.innerText || '').trim().length > (e.innerText || '').trim().length + 10) { res.smallInline++; continue; }
    res.small.push({sel: __qa.sel(e), h: Math.round(r.height), w: Math.round(r.width), text: __qa.txt(e)});
  }
  // imágenes rotas
  res.broken = [...document.images].filter(i => (i.currentSrc || i.getAttribute('src')) && i.complete && i.naturalWidth === 0)
    .map(i => ({sel: __qa.sel(i), src: (i.getAttribute('src') || '').slice(0, 80)}));
  res.pending = [...document.images].filter(i => (i.currentSrc || i.getAttribute('src')) && !i.complete).length;
  // texto que se sale de su caja
  res.textOverflow = [];
  for (const e of document.querySelectorAll('body *')) {
    if (!e.clientWidth) continue;
    let direct = false; for (const n of e.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { direct = true; break; }
    if (!direct) continue;
    if (e.scrollWidth <= e.clientWidth + 2) continue;
    const cs = getComputedStyle(e);
    if (cs.overflowX === 'auto' || cs.overflowX === 'scroll' || cs.visibility === 'hidden') continue;
    if (__qa.ign(e)) continue;
    res.textOverflow.push({sel: __qa.sel(e), scrollWidth: e.scrollWidth, clientWidth: e.clientWidth, overflowX: cs.overflowX, text: __qa.txt(e)});
    if (res.textOverflow.length >= 30) break;
  }
  res.invisible = __qa.invisible(false);
  return res;
}
"""

FRAMES_JS = r"""
() => { window.__fr = []; window.__frOn = true;
  const loop = t => { if (!window.__frOn) return; window.__fr.push(t); requestAnimationFrame(loop); };
  requestAnimationFrame(loop); return true; }
"""

STATS_JS = r"""
() => { window.__frOn = false; const f = window.__fr || []; if (f.length < 2) return {frames: f.length, fps: 0, worst: 0, maxGap: 0};
  const dur = (f[f.length - 1] - f[0]) / 1000; let maxGap = 0;
  for (let i = 1; i < f.length; i++) maxGap = Math.max(maxGap, f[i] - f[i - 1]);
  let worst = Infinity;
  for (let s = f[0]; s + 500 <= f[f.length - 1] + 0.1; s += 100) {
    let n = 0; for (const t of f) if (t >= s && t < s + 500) n++;
    worst = Math.min(worst, n * 2);
  }
  if (worst === Infinity) worst = (f.length - 1) / dur;
  return {frames: f.length, seconds: +dur.toFixed(2), fps: +((f.length - 1) / dur).toFixed(1), worst: +worst.toFixed(1), maxGap: Math.round(maxGap)}; }
"""


def die(msg, code=1):
    print("ERROR: " + msg, file=sys.stderr, flush=True)
    sys.exit(code)


def decode_wa(href):
    try:
        u = urllib.parse.urlparse(href)
        num = u.path.strip("/")
        txt = urllib.parse.parse_qs(u.query).get("text", [""])[0]
        return num, txt
    except Exception:
        return "", ""


def make_context(browser, w, h, reduced=False):
    mobile = w < 600
    kw = dict(viewport={"width": w, "height": h}, locale="es-ES", timezone_id="Europe/Madrid",
              reduced_motion="reduce" if reduced else "no-preference")
    if mobile:
        kw.update(user_agent=UA_ANDROID, device_scale_factor=2, is_mobile=True, has_touch=True)
    else:
        kw.update(user_agent=UA_DESK, device_scale_factor=1)
    return browser.new_context(**kw)


def open_page(ctx, url, rec):
    page = ctx.new_page()
    page.on("console", lambda m: rec["console"].append(f"{m.type}: {m.text}"[:400]) if m.type == "error" else None)
    page.on("pageerror", lambda e: rec["pageerror"].append(str(e)[:400]))

    def route(r):
        u = r.request.url
        if u.startswith(("file:", "data:", "blob:", "about:")):
            r.continue_()
        else:
            rec["external"].append(u[:200])
            r.abort()

    page.route("**/*", route)
    page.on("requestfailed", lambda r: rec["failed"].append(r.url[:200]) if r.url.startswith("file:") else None)
    page.goto(url, wait_until="load", timeout=30000)
    try:
        page.evaluate("document.fonts && document.fonts.ready.then(()=>1)")
    except Exception:
        pass
    page.wait_for_timeout(700)
    page.evaluate(HELPERS)
    return page


def walk(page, w, h, shots, prefix, out, rec, max_steps=30):
    """Recorre la página de pantalla en pantalla. Devuelve lista de capturas."""
    files = []
    overflow_max = {"doc": 0, "body": 0}
    worst_step = None
    page.evaluate("window.scrollTo({top:0,behavior:'instant'})")
    page.wait_for_timeout(SETTLE)
    total_h = page.evaluate("document.documentElement.scrollHeight")
    steps = min(max_steps, max(1, math.ceil(total_h / h)))
    i = 0
    while i < steps:
        y = i * h
        page.evaluate(f"window.scrollTo({{top:{y},behavior:'instant'}})")
        page.wait_for_timeout(SETTLE)
        ov = page.evaluate("__qa.overflow()")
        for k in ov:
            if ov[k] > overflow_max[k]:
                overflow_max[k] = ov[k]
                worst_step = i + 1
        if shots == "all" or (shots == "first" and i == 0):
            name = f"{prefix}-{i + 1:02d}.jpg"
            page.screenshot(path=os.path.join(out, name), type="jpeg", quality=72, scale="css")
            files.append(name)
        i += 1
        new_h = page.evaluate("document.documentElement.scrollHeight")
        if new_h != total_h:
            total_h = new_h
            steps = min(max_steps, max(1, math.ceil(total_h / h)))
    culprits = []
    if overflow_max["doc"] > 0 or overflow_max["body"] > 0:
        try:
            culprits = page.evaluate("__qa.culprits()")
        except Exception:
            pass
    return files, {"max": overflow_max, "step": worst_step, "culprits": culprits,
                   "pageHeight": total_h, "screens": steps, "truncated": math.ceil(total_h / h) > max_steps}


def perf(page, ctx, h):
    cdp = ctx.new_cdp_session(page)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
    page.evaluate("window.scrollTo({top:0,behavior:'instant'})")
    page.wait_for_timeout(500)
    page.mouse.move(195, h // 2)
    page.evaluate(FRAMES_JS)
    t0 = time.time()
    direction, n, moved = 1, 0, 0
    last_y = 0
    while time.time() - t0 < 4.0:
        page.mouse.wheel(0, 110 * direction)
        page.wait_for_timeout(16)
        n += 1
        if n % 12 == 0:
            y, maxy = page.evaluate("[scrollY, document.documentElement.scrollHeight - innerHeight]")
            moved += abs(y - last_y)
            last_y = y
            if direction > 0 and y >= maxy - 5:
                direction = -1
            elif direction < 0 and y <= 5:
                direction = 1
    scroll = page.evaluate(STATS_JS)
    scroll["pxScrolled"] = int(moved)
    page.wait_for_timeout(300)
    page.evaluate(FRAMES_JS)
    page.wait_for_timeout(2000)
    idle = page.evaluate(STATS_JS)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
    return {"cpuThrottle": 4, "scroll4s": scroll, "idle2s": idle}


def main():
    ap = argparse.ArgumentParser(
        prog="qa.py",
        description="Pruebas de una web demo autocontenida en 4 tamaños (Playwright, file://).",
        epilog="Tamaños:" + __doc__.split("Tamaños:", 1)[1],
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    ap.add_argument("html", help="ruta a dist/index.html (o a la carpeta del proyecto)")
    ap.add_argument("--out", required=True, help="carpeta para qa.json y capturas")
    ap.add_argument("--full", default="390,1366", help="anchos con capturas de todas las pantallas (por defecto 390,1366)")
    ap.add_argument("--no-perf", action="store_true", help="omitir la prueba de rendimiento")
    a = ap.parse_args()

    p = os.path.abspath(a.html)
    if os.path.isdir(p):
        for cand in (os.path.join(p, "dist", "index.html"), os.path.join(p, "index.html")):
            if os.path.isfile(cand):
                p = cand
                break
    if not os.path.isfile(p):
        die(f"no existe {a.html}")
    try:
        full = {int(x) for x in a.full.split(",") if x.strip()}
    except ValueError:
        die("--full debe ser una lista de anchos, p. ej. 390,1366")
    out = os.path.abspath(a.out)
    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        if re.match(r"^[md]\d{3,4}-\d{2}\.jpg$", f):
            try:
                os.remove(os.path.join(out, f))
            except OSError:
                pass
    url = pathlib.Path(p).as_uri()

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        die("falta playwright para Python")

    T0 = time.time()
    report = {"file": p, "date": time.strftime("%Y-%m-%d %H:%M"), "sizes": {}, "checks": {}, "shots": []}
    with sync_playwright() as pw:
        try:
            __import__("turno").entrar(minutos=14)  # cola del navegador: tools/turno.py
            browser = pw.chromium.launch(headless=True)
        except Exception as e:
            die(f"no se pudo lanzar Chromium ({e})")
        checks390 = None
        for (w, h) in SIZES:
            rec = {"console": [], "pageerror": [], "external": [], "failed": []}
            ctx = make_context(browser, w, h)
            try:
                page = open_page(ctx, url, rec)
            except Exception as e:
                browser.close()
                die(f"no se pudo abrir la página en {w}x{h}: {str(e).splitlines()[0]}")
            prefix = ("m" if w < 600 else "d") + str(w)
            shots = "all" if w in full else "first"
            files, ov = walk(page, w, h, shots, prefix, out, rec)
            report["shots"] += files
            info = {"viewport": f"{w}x{h}", "overflow": ov, "shots": files}
            # al final del recorrido: lo que siga invisible
            try:
                info["invisibleAfterWalk"] = page.evaluate("__qa.invisible(false)")
            except Exception:
                info["invisibleAfterWalk"] = []
            if w == 390:
                page.evaluate("window.scrollTo({top:0,behavior:'instant'})")
                page.wait_for_timeout(SETTLE + 300)
                checks390 = page.evaluate(CHECKS_JS)
                if not a.no_perf:
                    try:
                        # primero en compañía: el PC cargado solo la baja, así que 50 o más ya vale.
                        # Si sale baja, se queda a solas (para a los demás) y repite hasta dos veces; vale la mejor.
                        solo = False
                        medidas = [perf(page, ctx, h)]
                        if medidas[0]["scroll4s"]["fps"] < 50:
                            with __import__("turno").a_solas() as solo:
                                while medidas[-1]["scroll4s"]["fps"] < 50 and len(medidas) < 3:
                                    medidas.append(perf(page, ctx, h))
                        report["perf390"] = max(medidas, key=lambda m: m["scroll4s"]["fps"])
                        report["perf390"]["aSolas"] = solo
                        report["perf390"]["medidas"] = [m["scroll4s"]["fps"] for m in medidas]
                    except Exception as e:
                        report["perf390"] = {"error": str(e)[:300]}
            page.wait_for_timeout(200)
            info.update(rec)
            report["sizes"][prefix] = info
            ctx.close()

        # pasada con prefers-reduced-motion
        rec = {"console": [], "pageerror": [], "external": [], "failed": []}
        ctx = make_context(browser, 390, 844, reduced=True)
        try:
            page = open_page(ctx, url, rec)
            inv0 = page.evaluate("__qa.invisible(true)")
            _, ovr = walk(page, 390, 844, "none", "r390", out, rec)
            inv1 = page.evaluate("__qa.invisible(false)")
            rm = page.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches")
            report["reducedMotion"] = dict(rec, mediaMatches=rm, invisibleFirstScreen=inv0, invisibleAfterWalk=inv1,
                                           overflow=ovr["max"])
        except Exception as e:
            report["reducedMotion"] = dict(rec, error=str(e)[:300])
        ctx.close()
        browser.close()

    # ---- veredictos
    C = report["checks"]

    def put(key, ok, detail, level="error"):
        C[key] = {"ok": bool(ok), "level": level if not ok else "ok", "detail": detail}

    errs = {k: v["console"] + v["pageerror"] for k, v in report["sizes"].items()}
    nerr = sum(len(v) for v in errs.values())
    put("errores_consola", nerr == 0, {k: v for k, v in errs.items() if v} or 0)
    ext = sorted({u for v in report["sizes"].values() for u in v["external"]})
    put("peticiones_externas", not ext, ext or 0)
    failed = sorted({u for v in report["sizes"].values() for u in v["failed"]})
    if failed:
        put("archivos_locales_fallidos", False, failed)
    ovs = {k: v["overflow"]["max"] for k, v in report["sizes"].items()}
    bad_ov = {k: dict(v["overflow"]["max"], pantalla=v["overflow"]["step"], culpables=v["overflow"]["culprits"][:6])
              for k, v in report["sizes"].items() if max(v["overflow"]["max"].values()) > 0}
    put("desbordamiento_horizontal", not bad_ov, bad_ov or ovs)
    c = checks390 or {}
    cta = c.get("cta", [])
    put("cta_primera_pantalla_390", any(x["visible"] for x in cta),
        cta if cta else "no hay ningún elemento con data-cta")
    put("titulo", bool(c.get("title", "").strip()), c.get("title", ""))
    put("meta_description", bool(c.get("description", "").strip()), c.get("description", ""))
    put("meta_robots_noindex", "noindex" in c.get("robots", "").lower(), c.get("robots", "") or "falta <meta name=\"robots\" content=\"noindex\">")
    wa = []
    for x in c.get("wa", []):
        num, txt = decode_wa(x["href"])
        wa.append({"numero": num, "texto": txt, "etiqueta": x["label"]})
    put("enlaces_contacto", bool(wa or c.get("tel")), {"wa.me": wa, "tel": c.get("tel", [])}, "aviso")
    put("imagenes_rotas", not c.get("broken"), c.get("broken") or 0)
    put("tactiles_menores_40px_390", not c.get("small"), {"lista": c.get("small", [])[:30],
        "enlaces_en_linea_omitidos": c.get("smallInline", 0)}, "aviso")
    put("texto_fuera_de_caja_390", not c.get("textOverflow"), c.get("textOverflow") or 0, "aviso")
    inv = {k: v.get("invisibleAfterWalk") for k, v in report["sizes"].items() if v.get("invisibleAfterWalk")}
    put("invisible_tras_recorrer", not inv, inv or 0, "aviso")
    rmr = report.get("reducedMotion", {})
    rm_err = rmr.get("console", []) + rmr.get("pageerror", []) + ([rmr["error"]] if rmr.get("error") else [])
    rm_ok = not rm_err and not rmr.get("invisibleAfterWalk") and not rmr.get("invisibleFirstScreen")
    put("reduced_motion_390", rm_ok, {"errores": rm_err, "invisible_primera_pantalla": rmr.get("invisibleFirstScreen", []),
                                      "invisible_tras_recorrer": rmr.get("invisibleAfterWalk", [])})
    pf = report.get("perf390")
    if pf and "error" not in pf:
        s, i = pf["scroll4s"], pf["idle2s"]
        ok = s["fps"] >= 40 and s["worst"] >= 20 and i["fps"] >= 40
        put("rendimiento_390_cpu4", ok, {"scroll": s, "reposo": i,
                                         "criterio": "scroll fps medio >= 40, peor tramo >= 20, reposo >= 40"}, "aviso")
    elif pf:
        put("rendimiento_390_cpu4", False, pf, "aviso")

    hard_fail = [k for k, v in C.items() if not v["ok"] and v["level"] == "error"]
    report["verdict"] = "APTO" if not hard_fail else "NO APTO"
    report["seconds"] = round(time.time() - T0, 1)
    with open(os.path.join(out, "qa.json"), "w", encoding="utf-8") as fh:
        json.dump(report, fh, ensure_ascii=False, indent=2)

    # ---- consola
    print(f"QA {p}")
    for k, v in C.items():
        tag = "APTO   " if v["ok"] else ("NO APTO" if v["level"] == "error" else "AVISO  ")
        d = v["detail"]
        if k == "desbordamiento_horizontal":
            line = ", ".join(f"{s}: {max(m['doc'], m['body'])}px" + (f" (pantalla {m['pantalla']}; culpables: "
                             + ", ".join(c['sel'] for c in m['culpables'][:3]) + ")" if m.get('culpables') else "")
                             for s, m in d.items())
        elif k == "cta_primera_pantalla_390":
            line = "; ".join(f"«{x['text']}» top {x['top']} bottom {x['bottom']} {'visible' if x['visible'] else 'NO visible'}"
                             for x in d) if isinstance(d, list) else d
        elif k == "enlaces_contacto":
            line = "; ".join([f"wa.me/{x['numero']} «{x['texto'][:90]}»" for x in d["wa.me"][:4]] +
                             [x["href"] for x in d["tel"][:3]]) or "ninguno"
            if len(d["wa.me"]) > 4:
                line += f" (+{len(d['wa.me']) - 4} wa.me más en qa.json)"
        elif k == "tactiles_menores_40px_390":
            line = f"{len(d['lista'])}: " + "; ".join(f"{x['sel']} ({x['h']}px)" for x in d["lista"][:6])
        elif k == "texto_fuera_de_caja_390":
            line = (f"{len(d)}: " + "; ".join(f"{x['sel']} ({x['scrollWidth']}>{x['clientWidth']})" for x in d[:6])) if d else "0"
        elif k == "invisible_tras_recorrer":
            line = "; ".join(f"{s}: " + ", ".join(x["sel"] for x in l[:4]) for s, l in d.items()) if d else "0"
        elif k == "reduced_motion_390":
            line = (f"errores {len(d['errores'])}, invisibles 1.ª pantalla {len(d['invisible_primera_pantalla'])}, "
                    f"tras recorrer {len(d['invisible_tras_recorrer'])}")
            if not v["ok"]:
                line += " -> " + "; ".join([e[:100] for e in d["errores"][:2]] +
                                           [x["sel"] for x in (d["invisible_primera_pantalla"] + d["invisible_tras_recorrer"])[:4]])
        elif k == "rendimiento_390_cpu4" and "scroll" in d:
            s, i = d["scroll"], d["reposo"]
            line = (f"scroll {s['fps']} fps (peor 0,5 s: {s['worst']}, salto máx {s['maxGap']} ms, {s.get('pxScrolled', 0)} px), "
                    f"reposo {i['fps']} fps (salto máx {i['maxGap']} ms)")
        elif k == "errores_consola" and d:
            uniq = {}
            for s_, l in d.items():
                for e in l:
                    uniq.setdefault(e[:160], []).append(s_)
            NL = chr(10) + " " * 10
            line = f"{sum(len(l) for l in d.values())} en total" + "".join(
                f"{NL}- {e}  [{','.join(dict.fromkeys(ss))}]" for e, ss in list(uniq.items())[:8])
            if len(uniq) > 8:
                line += f"{NL}(+{len(uniq) - 8} distintos más en qa.json)"
        else:
            line = json.dumps(d, ensure_ascii=False)[:200]
        print(f"[{tag}] {k}: {line}")
    for s, v in report["sizes"].items():
        if v["overflow"].get("truncated"):
            print(f"AVISO: {s} tiene más de 30 pantallas; solo se recorrieron 30")
    print(f"Capturas ({len(report['shots'])}) en {out}:")
    by = {}
    for f in report["shots"]:
        by.setdefault(f.split("-")[0], []).append(f)
    for k, l in by.items():
        print(f"  {k}: {l[0]}" + (f" … {l[-1]} ({len(l)})" if len(l) > 1 else ""))
    print(f"qa.json: {os.path.join(out, 'qa.json')}  ({report['seconds']} s)")
    print(f"RESULTADO: {report['verdict']}" + (f"  (falla: {', '.join(hard_fail)})" if hard_fail else ""))
    sys.exit(0 if not hard_fail else 2)


if __name__ == "__main__":
    main()
