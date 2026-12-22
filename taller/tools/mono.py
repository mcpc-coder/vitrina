# -*- coding: utf-8 -*-
"""Prueba «del mono» sobre las webs ya entregadas: toca botones y controles al azar y mira si algo se rompe.

  python mono.py [slug …] [--toques 70] [--semilla 7]

Por cada web, en móvil (390x844): toca al azar botones, chips, casillas, deslizadores y campos de texto
(nunca enlaces que salen de la página), y al final comprueba:
  - que no ha saltado ningún error de JavaScript;
  - que en el texto visible no aparece «undefined», «NaN», «null» ni «[object Object]»;
  - que los enlaces wa.me llevan un texto decodificable, sin esas palabras, y el teléfono de la ficha;
  - que no ha aparecido desbordamiento horizontal.
Sirve para cazar roturas tras un arreglo en engine.js. No sustituye a mirar la pieza estrella.
"""
import sys, os, io, re, json, random, urllib.parse

sys.stdout.reconfigure(encoding="utf-8")
T = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUZON = os.path.dirname(os.path.dirname(T))
FICHAS = os.path.join(BUZON, "_sistema", "fichas")
MALAS = re.compile(r"\bundefined\b|\bNaN\b|\[object Object\]|\bnull\b")

JS_LISTA = """() => {
  const vis = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    return r.width > 8 && r.height > 8 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05; };
  const sel = 'button, [role=button], input, select, textarea, label, summary, [data-act], [tabindex="0"]';
  const out = [];
  document.querySelectorAll(sel).forEach((e, i) => {
    if (e.closest('a[href]')) return;
    if (!vis(e) || e.disabled) return;
    e.setAttribute('data-mono', i);
    out.push({ i, tag: e.tagName, type: e.type || '', txt: (e.textContent || e.value || '').trim().slice(0, 30) });
  });
  return out;
}"""


def probar(br, slug, toques, semilla):
    fp = os.path.join(FICHAS, slug + ".json")
    idx = os.path.join(BUZON, slug, "index.html")
    f = json.load(io.open(fp, encoding="utf-8-sig"))
    tel = re.sub(r"\D", "", f.get("telefono") or "")[-9:]
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1, is_mobile=True, has_touch=True,
                         locale="es-ES", timezone_id="Europe/Madrid")
    pg = ctx.new_page()
    errores = []
    pg.on("console", lambda m: errores.append(m.text[:200]) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errores.append(str(e)[:200]))
    pg.add_init_script("window.open = () => null; navigator.clipboard && (navigator.clipboard.writeText = async () => {});")
    pg.route("**/*", lambda r: r.continue_() if r.request.url.startswith("file:") or r.request.url.startswith("data:") else r.abort())
    pg.goto("file:///" + idx.replace("\\", "/"), wait_until="load")
    pg.wait_for_timeout(700)
    rnd = random.Random(semilla)
    hechos = 0
    for n in range(toques):
        lista = pg.evaluate(JS_LISTA)
        if not lista:
            break
        e = rnd.choice(lista)
        loc = pg.locator('[data-mono="%d"]' % e["i"]).first
        try:
            loc.scroll_into_view_if_needed(timeout=800)
            if e["tag"] == "INPUT" and e["type"] == "range":
                loc.evaluate("(el, v) => { const a = +el.min || 0, b = +el.max || 100; el.value = a + (b - a) * v; el.dispatchEvent(new Event('input', {bubbles: true})); el.dispatchEvent(new Event('change', {bubbles: true})); }", rnd.random())
            elif e["tag"] in ("INPUT", "TEXTAREA") and e["type"] in ("text", "search", "textarea", "tel", ""):
                loc.fill(rnd.choice(["Lucía", "Toby & Cía <3", "mañana 10:30", "ñandú «x»", ""]), timeout=800)
            elif e["tag"] == "SELECT":
                n_op = loc.evaluate("el => el.options.length")
                if n_op:
                    loc.select_option(index=rnd.randrange(n_op), timeout=800)
            else:
                loc.click(timeout=800, force=True, no_wait_after=True)
            hechos += 1
        except Exception:
            pass
        pg.wait_for_timeout(45)
        if not pg.url.startswith("file:"):
            errores.append("la página navegó fuera: " + pg.url[:120])
            pg.go_back()
    pg.wait_for_timeout(500)
    prob = []
    if errores:
        prob.append("errores de JavaScript: %s" % errores[:3])
    texto = pg.evaluate("() => document.body.innerText")
    m = MALAS.findall(texto)
    if m:
        ej = [texto[max(0, x.start() - 40):x.end() + 30].replace("\n", " ") for x in list(MALAS.finditer(texto))[:2]]
        prob.append("texto roto en pantalla (%s): %s" % (", ".join(sorted(set(m))), ej))
    over = pg.evaluate("() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth")
    if over > 1:
        prob.append("desborde horizontal de %dpx tras tocar" % over)
    was = pg.evaluate("() => [...document.querySelectorAll('a[href*=\"wa.me/\"]')].map(a => a.getAttribute('href'))")
    ejemplo = ""
    for href in set(was):
        num = re.sub(r"\D", "", href.split("wa.me/")[1].split("?")[0])[-9:]
        if tel and num != tel:
            prob.append("wa.me a otro número: %s" % num)
        if "?text=" in href:
            try:
                txt = urllib.parse.unquote(href.split("?text=", 1)[1])
            except Exception:
                prob.append("texto de WhatsApp mal codificado")
                continue
            if MALAS.search(txt):
                prob.append("mensaje de WhatsApp roto: «%s»" % txt[:160].replace("\n", " ⏎ "))
            if len(txt) > len(ejemplo):
                ejemplo = txt
    ctx.close()
    return hechos, prob, ejemplo


def main():
    args = sys.argv[1:]
    toques, semilla = 70, 7
    for flag in ("--toques", "--semilla"):
        if flag in args:
            i = args.index(flag)
            v = int(args[i + 1])
            del args[i:i + 2]
            if flag == "--toques":
                toques = v
            else:
                semilla = v
    slugs = args or sorted(n[:-5] for n in os.listdir(FICHAS) if n.endswith(".json") and os.path.isfile(os.path.join(T, "webs", n[:-5], "ficha.json")))
    from playwright.sync_api import sync_playwright
    malas = 0
    with sync_playwright() as pw:
        __import__("turno").entrar(minutos=12)  # cola del navegador: tools/turno.py
        br = pw.chromium.launch()
        for slug in slugs:
            try:
                hechos, prob, ejemplo = probar(br, slug, toques, semilla)
            except Exception as e:
                hechos, prob, ejemplo = 0, ["no se pudo probar: %s" % str(e)[:160]], ""
            malas += bool(prob)
            print("%s %-22s %3d toques%s" % ("MAL" if prob else "OK ", slug, hechos, ("  · WhatsApp: «" + ejemplo[:110].replace("\n", " ⏎ ") + "…»") if ejemplo else ""))
            for p in prob:
                print("      · " + p)
        br.close()
    print("%d webs, %d con problemas" % (len(slugs), malas))


if __name__ == "__main__":
    main()
