# -*- coding: utf-8 -*-
"""Prueba de humo de las webs YA ENTREGADAS en el buzón (la copia limpia que se sube a Cloudflare).

  python humo.py                 -> todas las que tienen ficha en <BUZON>/_sistema/fichas
  python humo.py slug1 slug2     -> solo esas
  --cap <dir>                    -> guarda además una captura de la portada en móvil de cada una

Comprueba por web: errores de consola/página, peticiones externas, desborde horizontal en 390 y 1366,
que el botón principal [data-cta] se ve en la primera pantalla del móvil, que todos los tel:/wa.me
llevan el teléfono de la ficha (y ningún otro), noindex, nota del pie y que el ZIP contiene lo mismo.
"""
import sys, os, io, re, json, zipfile, hashlib

sys.stdout.reconfigure(encoding="utf-8")
T = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUZON = os.path.dirname(os.path.dirname(T))
FICHAS = os.path.join(BUZON, "_sistema", "fichas")
ZIPS = os.path.join(BUZON, "_para subir a Cloudflare")


def digitos(s):
    return re.sub(r"\D", "", str(s or ""))


def main():
    args = sys.argv[1:]
    cap = None
    if "--cap" in args:
        i = args.index("--cap")
        cap = args[i + 1]
        del args[i:i + 2]
        os.makedirs(cap, exist_ok=True)
    slugs = args or sorted(n[:-5] for n in os.listdir(FICHAS) if n.endswith(".json"))
    from playwright.sync_api import sync_playwright
    malas = 0
    with sync_playwright() as pw:
        __import__("turno").entrar(minutos=12)  # cola del navegador: tools/turno.py
        br = pw.chromium.launch()
        for slug in slugs:
            fp = os.path.join(FICHAS, slug + ".json")
            idx = os.path.join(BUZON, slug, "index.html")
            if not (os.path.isfile(fp) and os.path.isfile(idx)):
                print("—  %-24s sin ficha o sin index en el buzón" % slug)
                continue
            f = json.load(io.open(fp, encoding="utf-8-sig"))
            tel = digitos(f.get("telefono"))[-9:]
            h = io.open(idx, encoding="utf-8").read()
            prob, avisos = [], []
            if "noindex" not in h:
                prob.append("falta noindex")
            if "Propuesta de web preparada por" not in h:
                prob.append("falta la nota del pie")
            proyecto = f.get("slug") or slug
            zp = os.path.join(ZIPS, proyecto + "-web.zip")
            if os.path.isfile(zp):
                with zipfile.ZipFile(zp) as z:
                    nombres = sorted(z.namelist())
                    if nombres != ["index.html", "portada.jpg"]:
                        prob.append("ZIP con contenido raro: %s" % nombres)
                    elif hashlib.md5(z.read("index.html")).hexdigest() != hashlib.md5(open(idx, "rb").read()).hexdigest():
                        prob.append("el ZIP no coincide con la carpeta")
                    elif len(z.read("portada.jpg")) < 20000:
                        prob.append("portada.jpg demasiado pequeña")
            else:
                prob.append("falta el ZIP %s-web.zip" % proyecto)
            if not os.path.isfile(os.path.join(BUZON, slug, "portada.jpg")):
                prob.append("falta portada.jpg en la carpeta")
            if ('property="og:image" content="https://%s.pages.dev/portada.jpg"' % proyecto) not in h:
                prob.append("falta la etiqueta og:image del proyecto %s" % proyecto)
            datos = {}
            for nombre, vw, vh in (("m390", 390, 844), ("d1366", 1366, 768)):
                ctx = br.new_context(viewport={"width": vw, "height": vh}, device_scale_factor=1,
                                     is_mobile=(vw < 700), has_touch=(vw < 700), locale="es-ES", timezone_id="Europe/Madrid")
                pg = ctx.new_page()
                errores, externas = [], []
                pg.on("console", lambda m: errores.append(m.text[:160]) if m.type == "error" else None)
                pg.on("pageerror", lambda e: errores.append(str(e)[:160]))
                pg.on("request", lambda r: externas.append(r.url[:120]) if r.url.startswith("http") else None)
                pg.goto("file:///" + idx.replace("\\", "/"), wait_until="load")
                pg.wait_for_timeout(900)
                info = pg.evaluate("""() => {
                  const vw = innerWidth, vh = innerHeight;
                  const vis = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e);
                    return r.width > 20 && r.height > 20 && r.top >= 0 && r.bottom <= vh + 1 && r.left >= 0 && r.right <= vw + 1 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.5; };
                  const cta = [...document.querySelectorAll('[data-cta]')];
                  const hrefs = [...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href'));
                  return { over: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - vw,
                           ctas: cta.length, ctaVisible: cta.some(vis),
                           ctaTxt: (cta.find(vis) || cta[0] || {}).textContent || '',
                           tel: [...new Set(hrefs.filter(x => /^tel:/.test(x)))],
                           wa: [...new Set(hrefs.filter(x => /wa\\.me\\//.test(x)).map(x => x.split('?')[0]))],
                           alto: document.documentElement.scrollHeight, titulo: document.title };
                }""")
                # recorre la página para despertar apariciones y cazar errores tardíos
                for y in range(0, min(info["alto"], 16000), 700):
                    pg.evaluate("y => scrollTo(0, y)", y)
                    pg.wait_for_timeout(60)
                pg.evaluate("scrollTo(0, 0)")
                pg.wait_for_timeout(250)
                if cap and nombre == "m390":
                    pg.screenshot(path=os.path.join(cap, slug + "-m390.jpg"), type="jpeg", quality=72)
                info["errores"], info["externas"] = errores, externas
                datos[nombre] = info
                ctx.close()
            m, d = datos["m390"], datos["d1366"]
            for n, x in datos.items():
                if x["errores"]:
                    prob.append("%s errores: %s" % (n, x["errores"][:2]))
                if x["externas"]:
                    prob.append("%s peticiones externas: %s" % (n, x["externas"][:2]))
                if x["over"] > 1:
                    prob.append("%s desborde %dpx" % (n, x["over"]))
            if not m["ctas"]:
                prob.append("no hay [data-cta]")
            elif not m["ctaVisible"]:
                prob.append("el botón principal no se ve en la primera pantalla del móvil")
            nums = set(digitos(x)[-9:] for x in m["tel"] + m["wa"] + d["tel"] + d["wa"] if len(digitos(x)) >= 9)
            otros = nums - {tel}
            if tel and otros:
                # un segundo teléfono vale si es del propio negocio: tiene que constar en su dossier
                dossier = ""
                for rp in (os.path.join(T, "webs", slug, "research", "research.md"), os.path.join(T, "webs", slug, "research.md")):
                    if os.path.isfile(rp):
                        dossier = digitos(io.open(rp, encoding="utf-8", errors="replace").read())
                ajenos = sorted(n for n in otros if n not in dossier)
                if ajenos:
                    prob.append("enlaces a OTRO teléfono que no consta en su dossier: %s" % ajenos)
                else:
                    avisos.append("segundo teléfono del propio negocio (consta en su dossier): %s" % sorted(otros))
            if tel and tel not in nums:
                prob.append("ningún enlace lleva el teléfono de la ficha (%s) al cargar" % tel)
            if f.get("tipoTelefono") == "fijo" and (m["wa"] or d["wa"]):
                prob.append("es fijo pero hay enlaces wa.me")
            estado = "OK " if not prob else "MAL"
            malas += bool(prob)
            print("%s %-24s %5d KB  alto móvil %5d  botón: «%s»  tel:%s wa:%s" % (
                estado, slug, round(len(h.encode("utf-8")) / 1024), m["alto"], " ".join(m["ctaTxt"].split())[:38],
                len(m["tel"]), len(m["wa"])))
            for p in prob:
                print("      · " + p)
            for p in avisos:
                print("      (nota) " + p)
        br.close()
    print("%d webs probadas, %d con problemas" % (len(slugs), malas))


if __name__ == "__main__":
    main()
