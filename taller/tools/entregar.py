# -*- coding: utf-8 -*-
"""Entrega de las webs del taller al buzón de VITRINA.

  python entregar.py webs        -> copia dist/index.html de cada web terminada a <BUZON>/<slug>/,
                                    escribe su ficha en <BUZON>/_sistema/fichas/, hace el ZIP para
                                    Cloudflare y genera <BUZON>/MENSAJES DE HOY.html
  python entregar.py webs --solo a,b
                                 -> entrega solo esas webs (carpetas del taller); MENSAJES DE HOY.html se
                                    regenera igualmente con todas las fichas
  --buzon <carpeta>              -> escribe en otro buzón (para pruebas); por defecto, el real

Una web cuenta como terminada si tiene dist/index.html y ficha.json en T/webs/<slug>/.
"""
import sys, os, json, io, re, shutil, zipfile, html, datetime, unicodedata, hashlib

sys.stdout.reconfigure(encoding="utf-8")
T = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUZON = os.path.dirname(os.path.dirname(T))
FICHAS = os.path.join(BUZON, "_sistema", "fichas")
ZIPS = os.path.join(BUZON, "_para subir a Cloudflare")
HOY = datetime.date.today().isoformat()


def leer(p):
    with io.open(p, encoding="utf-8-sig") as f:
        return json.load(f)


def escribir(p, data):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with io.open(p, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def norm(s):
    s = unicodedata.normalize("NFD", str(s or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def digitos(s):
    return re.sub(r"\D", "", str(s or ""))


def normalizar_ficha(f, slug):
    tel = digitos(f.get("telefono"))
    if tel.startswith("34") and len(tel) == 11:
        tel = tel[2:]
    tipo = f.get("tipoTelefono") or ("movil" if tel[:1] in ("6", "7") else "fijo" if tel else "")
    tipo = "movil" if norm(tipo).startswith("mov") else "fijo" if norm(tipo).startswith("fij") else tipo
    wa = digitos(f.get("whatsapp"))
    if tipo == "movil" and not wa and tel:
        wa = "34" + tel
    if tipo != "movil" and wa.endswith(tel or "-"):
        wa = ""  # el fijo no es su WhatsApp, salvo que conste (entonces se pone «canal»: «whatsapp»)
        if (f.get("canal") or "").lower() == "whatsapp":
            wa = digitos(f.get("whatsapp"))
    canal = (f.get("canal") or ("whatsapp" if wa else "llamada")).lower()
    out = {
        "slug": slug,
        "carpeta": slug,
        "nombre": f.get("nombre") or slug,
        "cliente": f.get("cliente") or "",
        "descripcion": f.get("descripcion") or "",
        "notas": f.get("notas") or "",
        "pueblo": f.get("pueblo") or "",
        "zona": f.get("zona") or "",
        "sector": f.get("sector") or "",
        "telefono": f.get("telefono") or "",
        "tipoTelefono": tipo,
        "whatsapp": wa,
        "instagram": f.get("instagram") or "",
        "facebook": f.get("facebook") or "",
        "email": f.get("email") or "",
        "asunto": f.get("asunto") or "",
        "canal": canal,
        "mensaje": f.get("mensaje") or "",
        "recordatorio": f.get("recordatorio") or "",
        "guionLlamada": f.get("guionLlamada") or "",
        "confirmar": [c for c in (f.get("confirmar") or []) if c],
        "fotosAjenas": f.get("fotosAjenas") or "",
        "prospecto": f.get("prospecto") or f.get("nombre") or "",
        "prob": f.get("prob"),
        "url": f.get("url") or "",
        "etapa": f.get("etapa") or "",
        "veredicto": f.get("veredicto") or "",
        "pesoKB": f.get("pesoKB"),
        "creada": f.get("creada") or HOY,
    }
    if "{URL}" not in out["mensaje"] and out["mensaje"]:
        out["mensaje"] = out["mensaje"].rstrip() + " {URL}"
    # Fechas conocidas por etapa (AAAA-MM-DD), p. ej. {"enviada": "2026-12-01"}: VITRINA las usa la primera vez.
    fechas = {k: str(v) for k, v in (f.get("fechas") or {}).items() if re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(v))}
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(f.get("enviadaEl") or "")):
        fechas.setdefault("enviada", f["enviadaEl"])
    if fechas:
        out["fechas"] = fechas
    return out


# Nombres de otros negocios (webs anteriores) y jerga interna del taller: no pueden quedar en el código
# de la web de otro cliente, ni siquiera en comentarios (los fragmentos comunes los traían como ejemplo).
AJENOS = []  # p. ej. ["Nombre de otro cliente", "600000000"]
INTERNOS = ["webs de la casa", "BRIEF", "research.md", "estilo-casa", "concept.md"]


def _scripts_ok(h):
    """Compila con Node cada <script> en línea. Devuelve la lista de errores (vacía = todo bien)."""
    import subprocess, tempfile
    fuentes = []
    for m in re.finditer(r"<script\b([^>]*)>(.*?)</script>", h, re.I | re.S):
        at, src = m.group(1), m.group(2)
        if re.search(r"\bsrc\s*=", at, re.I) or not src.strip():
            continue
        tipo = re.search(r"\btype\s*=\s*[\"']?([^\"'\s>]+)", at, re.I)
        if tipo and tipo.group(1).lower() not in ("text/javascript", "application/javascript"):
            continue
        fuentes.append(src)
    prog = ("const vm=require('vm');let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const a=JSON.parse(s);"
            "const e=[];a.forEach((c,i)=>{try{new vm.Script(c)}catch(x){e.push('script '+(i+1)+': '+x.message)}});"
            "process.stdout.write(JSON.stringify(e))})")
    try:
        r = subprocess.run(["node", "-e", prog], input=json.dumps(fuentes).encode("utf-8"), capture_output=True, timeout=60)
        return json.loads(r.stdout.decode("utf-8") or "[]")
    except Exception as e:
        return ["no se pudo comprobar con node: %s" % e]


def limpiar_html(h, propios=()):
    """Quita los comentarios (/* */ y <!-- -->) que nombran a otros negocios o usan jerga interna.
    Devuelve (html, n_quitados, restos) donde restos son menciones ajenas que siguen fuera de comentarios."""
    mios = [norm(p) for p in propios if p]
    def ajeno(t):
        n = norm(t)
        return not any(n and (n in p or p in n) for p in mios)
    toks = [t for t in AJENOS + INTERNOS if ajeno(t)]
    original, quitados = h, 0
    for _ in range(400):
        mejor = None
        for t in toks:
            i = h.find(t)
            while i != -1:
                for ab, ci in (("/*", "*/"), ("<!--", "-->")):
                    a = h.rfind(ab, 0, i)
                    if a == -1 or h.find(ci, a + len(ab), i) != -1:
                        continue                      # no hay comentario abierto delante del token
                    c = h.find(ci, i)
                    if c == -1 or c - a > 6000:
                        continue
                    mejor = (a, c + len(ci))
                    break
                if mejor:
                    break
                i = h.find(t, i + 1)
            if mejor:
                break
        if not mejor:
            break
        h = h[:mejor[0]] + h[mejor[1]:]
        quitados += 1
    if quitados:
        antes, despues = _scripts_ok(original), _scripts_ok(h)
        if len(despues) > len(antes):                 # la limpieza rompió algo: se entrega sin tocar
            return original, 0, ["LIMPIEZA ANULADA (%s)" % "; ".join(despues[:2])] + [t for t in AJENOS if ajeno(t) and t in original]
    restos = [t for t in AJENOS if ajeno(t) and t in h]
    return h, quitados, restos


def proyecto_de(slug, pueblo):
    """Nombre del proyecto en Cloudflare (y de su dirección <proyecto>.pages.dev): slug + pueblo, para que
    no esté cogido por otra persona y la dirección diga de dónde es el negocio."""
    ps = norm(pueblo).replace(" ", "-")
    if not ps or ("-" + ps + "-") in ("-" + slug + "-"):
        return slug
    return (slug + "-" + ps)[:58].strip("-")


def con_vista_previa(h, proyecto, nombre):
    """Añade las etiquetas Open Graph para que el enlace, al mandarlo por WhatsApp, salga con el nombre del
    negocio, su descripción y la imagen portada.jpg (que va en el mismo ZIP). La imagen necesita dirección
    completa: se da por hecho que el proyecto de Cloudflare se llama como «proyecto»."""
    if 'property="og:image"' in h:
        return h
    t = re.search(r"<title>(.*?)</title>", h, re.I | re.S)
    d = re.search(r'<meta\s+name="description"\s+content="([^"]*)"', h, re.I)
    titulo = html.unescape(" ".join(t.group(1).split())) if t else nombre
    desc = html.unescape(d.group(1).strip()) if d else ""
    e = lambda s: html.escape(s, quote=True)
    tags = "\n".join([
        '<meta property="og:type" content="website">',
        '<meta property="og:locale" content="es_ES">',
        '<meta property="og:site_name" content="%s">' % e(nombre),
        '<meta property="og:title" content="%s">' % e(titulo),
        '<meta property="og:description" content="%s">' % e(desc),
        '<meta property="og:image" content="https://%s.pages.dev/portada.jpg">' % proyecto,
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
        '<meta name="twitter:card" content="summary_large_image">',
    ])
    if t:
        return h[:t.end()] + "\n" + tags + h[t.end():]
    return h.replace("<head>", "<head>\n" + tags, 1)


_PW = {}


SIN_ESTADO = r"""() => {
  /* la imagen se queda fija en WhatsApp: sin «Abierto · cierra a las…», que solo es verdad a ratos */
  const re = /^(abierto|cerrado)([ ]+ahora)?[ ]*([·:,.(–-].*)?$|^(abierto|cerrado)[ ]+(hoy|hasta|según).*$|^(cierra|abre)[ ]+(hoy|mañana|a las|el (lunes|martes|miércoles|jueves|viernes|sábado|domingo)).*$/i;
  /* y sin las frases que caducan («En diciembre te la regalamos»): van marcadas con data-caduca */
  const fuera = [...document.querySelectorAll('[data-caduca]')];
  for (const e of document.querySelectorAll('body *')) {
    if (e.children.length > 3 || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(e.tagName)) continue;
    const t = (e.textContent || '').replace(/\s+/g, ' ').trim();
    if (!t || t.length > 70 || !re.test(t)) continue;
    const r = e.getBoundingClientRect(); if (r.top > innerHeight || !r.width) continue;
    const c = e.closest('.estado,[data-estado],.neon-estado');
    fuera.push(c && c.textContent.trim().length <= 90 ? c : e);
  }
  for (const e of fuera) e.style.setProperty('visibility', 'hidden', 'important');
  /* si el borde de la imagen corta un botón, se cierra el hueco que han dejado */
  const corta = () => [...document.querySelectorAll('main a,main button')].some((e) => { const r = e.getBoundingClientRect(); return r.width > 90 && r.height > 34 && r.height < 90 && r.top < innerHeight && r.bottom > innerHeight - 8; });
  if (corta()) {
    const antes = fuera.map((e) => e.style.display);
    for (const e of fuera) e.style.setProperty('display', 'none', 'important');
    if (corta()) fuera.forEach((e, i) => { e.style.display = antes[i]; });
  }
  return corta();
}"""


def capturar_portada(index_path, out_jpg):
    """Captura 1200x630 del arranque de la web (la imagen de la vista previa de WhatsApp). Fija la hora en un
    momento en que el negocio esté abierto, para que la imagen no diga «Cerrado» para siempre."""
    if "b" not in _PW:
        from playwright.sync_api import sync_playwright
        _PW["p"] = sync_playwright().start()
        __import__("turno").entrar(minutos=12)  # cola del navegador: tools/turno.py
        _PW["b"] = _PW["p"].chromium.launch()
    mejor = None
    for cuando in ("2026-12-03T11:30:00+01:00", "2026-12-03T18:30:00+01:00", "2026-12-05T11:30:00+01:00", "2026-12-04T20:15:00+01:00",
                   "2026-12-01T19:10:00+01:00", "2026-11-30T18:40:00+01:00", "2026-12-02T10:15:00+01:00", "2026-12-06T12:00:00+01:00"):
        datos = None
        # si el borde corta un botón, se prueba con la ventana algo más grande y se reduce la imagen
        for ancho, alto in ((1200, 630), (1280, 672), (1360, 714), (1440, 756)):
            ctx = _PW["b"].new_context(viewport={"width": ancho, "height": alto}, device_scale_factor=1, locale="es-ES", timezone_id="Europe/Madrid")
            pg = ctx.new_page()
            pg.clock.set_fixed_time(datetime.datetime.fromisoformat(cuando))
            pg.goto("file:///" + index_path.replace("\\", "/"), wait_until="load")
            pg.wait_for_timeout(4200)
            abierto = pg.evaluate("() => { const e = document.querySelector('[data-estado]'); return e ? e.classList.contains('is-open') : null; }")
            cortado = pg.evaluate(SIN_ESTADO)
            if ancho == 1200:
                datos = pg.screenshot(type="jpeg", quality=82)
            elif not cortado:
                from io import BytesIO
                from PIL import Image
                im = Image.open(BytesIO(pg.screenshot(type="png"))).convert("RGB").resize((1200, 630), Image.LANCZOS)
                sal = BytesIO(); im.save(sal, "JPEG", quality=84, optimize=True); datos = sal.getvalue()
            ctx.close()
            if not cortado or abierto is False:
                break
        if mejor is None or abierto is not False:
            mejor = datos
        if abierto is not False:
            break
    with open(out_jpg, "wb") as fh:
        fh.write(mejor)


def usar_buzon(b):
    global BUZON, FICHAS, ZIPS
    BUZON = os.path.abspath(b)
    FICHAS = os.path.join(BUZON, "_sistema", "fichas")
    ZIPS = os.path.join(BUZON, "_para subir a Cloudflare")


def ya_entregada(slug):
    """Ficha que ya está en el buzón de una web del taller que no se entrega en esta pasada (--solo), con los
    mismos campos internos que pone webs(), para que MENSAJES DE HOY.html salga igual que en una pasada entera."""
    p = os.path.join(FICHAS, slug + ".json")
    if not os.path.isfile(p):
        return None
    try:
        f = leer(p)
    except Exception:
        return None
    f["_kb"] = f.get("pesoKB")
    f["_zip"] = (f.get("slug") or slug) + "-web.zip"
    return f


def webs(solo=None):
    base = os.path.join(T, "webs")
    listas, faltan = [], []
    hay = sorted(n for n in os.listdir(base) if os.path.isdir(os.path.join(base, n)))
    if solo is not None:
        desconocidas = [s for s in solo if s not in hay]
        for s in desconocidas:
            print("NO ESTÁ EN EL TALLER: %s (si es una web antigua, se edita directamente <buzón>/%s/index.html)" % (s, s))
        if desconocidas and len(desconocidas) == len(solo):
            sys.exit(1)
    entregadas = 0
    for slug in hay:
        d = os.path.join(base, slug)
        idx, fic = os.path.join(d, "dist", "index.html"), os.path.join(d, "ficha.json")
        if solo is not None and slug not in solo:
            f = None
            if os.path.isfile(idx) and os.path.isfile(fic):
                try:
                    f = ya_entregada(slug) if leer(fic).get("ok") is not False else None
                except Exception:
                    f = None
            if f:
                listas.append(f)
            continue
        if not (os.path.isfile(idx) and os.path.isfile(fic)):
            faltan.append(slug + (" (sin index)" if not os.path.isfile(idx) else " (sin ficha)"))
            continue
        try:
            cruda = leer(fic)
            f = normalizar_ficha(cruda, slug)
        except Exception as e:
            faltan.append("%s (ficha rota: %s)" % (slug, e))
            continue
        if cruda.get("ok") is False:
            faltan.append("%s (el revisor NO la da por buena: %s)" % (slug, str(cruda.get("veredicto") or "")[:160]))
            continue
        with io.open(idx, encoding="utf-8") as fh:
            pagina = fh.read()
        pagina, quitados, restos = limpiar_html(pagina, (f["nombre"], f["prospecto"], slug.replace("-", " ")))
        if not cruda.get("creada"):               # al volver a entregar (p. ej. tras una mejora) se conserva la fecha de alta
            try:
                f["creada"] = leer(os.path.join(FICHAS, slug + ".json")).get("creada") or f["creada"]
            except Exception:
                pass
        proyecto = proyecto_de(slug, f["pueblo"])
        f["slug"] = proyecto                      # nombre del proyecto en Cloudflare; la carpeta sigue siendo <slug>
        pagina = con_vista_previa(pagina, proyecto, f["nombre"])
        datos = pagina.encode("utf-8")
        dst = os.path.join(BUZON, slug)
        os.makedirs(dst, exist_ok=True)
        with open(os.path.join(dst, "index.html"), "wb") as fh:
            fh.write(datos)
        # portada.jpg (vista previa de WhatsApp): solo se vuelve a capturar si la página ha cambiado
        huella = hashlib.sha256(datos + SIN_ESTADO.encode('utf-8')).hexdigest()   # o si ha cambiado cómo se limpia la imagen
        qa = os.path.join(d, "qa")
        os.makedirs(qa, exist_ok=True)
        pj, ph = os.path.join(qa, "portada.jpg"), os.path.join(qa, "portada.sha")
        if not (os.path.isfile(pj) and os.path.isfile(ph) and open(ph).read().strip() == huella):
            capturar_portada(os.path.join(dst, "index.html"), pj)
            with open(ph, "w") as fh:
                fh.write(huella)
        shutil.copyfile(pj, os.path.join(dst, "portada.jpg"))
        f["pesoKB"] = round(len(datos) / 1024)
        escribir(os.path.join(FICHAS, slug + ".json"), f)
        os.makedirs(ZIPS, exist_ok=True)
        viejo_zip = os.path.join(ZIPS, slug + "-web.zip")
        zp = os.path.join(ZIPS, proyecto + "-web.zip")
        if viejo_zip != zp and os.path.isfile(viejo_zip):
            os.remove(viejo_zip)                  # ZIP de una pasada anterior, con el nombre antiguo
        with zipfile.ZipFile(zp, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
            z.writestr("index.html", datos)
            z.write(pj, "portada.jpg")
        f["_kb"] = f["pesoKB"]
        f["_zip"] = os.path.basename(zp)
        listas.append(f)
        entregadas += 1
        print("OK  %-22s %5d KB  %-12s %s  -> %s.pages.dev  (comentarios quitados: %d)" % (slug, f["_kb"], f["pueblo"], f["telefono"], proyecto, quitados))
        if restos:
            print("    AVISO %s: siguen menciones ajenas -> %s" % (slug, ", ".join(restos)))
    for x in faltan:
        print("FALTA", x)
    if "b" in _PW:
        _PW["b"].close()
        _PW["p"].stop()
        _PW.clear()
    pagina_mensajes(listas)
    print("%d webs entregadas en %s" % (entregadas, BUZON))
    if solo is not None and entregadas < len(solo):
        sys.exit(1)


def pagina_mensajes(listas):
    extra = []
    # también las fichas que ya estuvieran en el buzón (webs anteriores) y no vengan del taller de hoy
    if os.path.isdir(FICHAS):
        ya = {f["carpeta"] for f in listas}
        for n in sorted(os.listdir(FICHAS)):
            if n.endswith(".json") and n[:-5] not in ya:
                try:
                    f = leer(os.path.join(FICHAS, n))
                    if f.get("mensaje") or f.get("guionLlamada"):
                        f["_antigua"] = True
                        extra.append(f)
                except Exception:
                    pass
    datos = json.dumps(listas + extra, ensure_ascii=False).replace("</", "<\\/")
    page = PLANTILLA.replace("@@DATOS@@", datos).replace("@@FECHA@@", datetime.date.today().strftime("%d/%m/%Y"))
    with io.open(os.path.join(BUZON, "MENSAJES DE HOY.html"), "w", encoding="utf-8") as f:
        f.write(page)


PLANTILLA = r"""<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>VITRINA · Mensajes de hoy</title>
<style>
:root{--bg:#0F0D0B;--card:#191512;--line:#2B251F;--txt:#F4EBDD;--dim:#A99C8A;--ac:#FF5B2E;--ok:#7BD88F}
*{box-sizing:border-box;margin:0}body{background:var(--bg);color:var(--txt);font:16px/1.45 system-ui,"Segoe UI",sans-serif;padding:28px 18px 80px}
main{max-width:900px;margin:0 auto}h1{font-size:28px;letter-spacing:-.02em}p.sub{color:var(--dim);margin:.3em 0 1.6em}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px;margin:0 0 16px}
.card.hecha{opacity:.5}.top{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap}.top h2{font-size:20px}
.chip{font-size:12px;border:1px solid var(--line);border-radius:99px;padding:2px 9px;color:var(--dim)}
.chip.ac{color:var(--ac);border-color:var(--ac)}label{display:block;font-size:12px;color:var(--dim);margin:12px 0 4px;text-transform:uppercase;letter-spacing:.08em}
input,textarea{width:100%;background:#0F0D0B;color:var(--txt);border:1px solid var(--line);border-radius:9px;padding:10px 12px;font:inherit}
textarea{min-height:150px;resize:vertical}.row{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
button,a.btn{appearance:none;border:1px solid var(--line);background:#231d18;color:var(--txt);border-radius:9px;padding:10px 14px;font:600 14px/1 inherit;cursor:pointer;text-decoration:none;display:inline-block}
button.pri,a.pri{background:var(--ac);border-color:var(--ac);color:#16120E}button:hover,a.btn:hover{filter:brightness(1.15)}
ul{margin:6px 0 0 18px;color:var(--dim);font-size:14px}.ver{color:var(--dim);font-size:14px;margin-top:6px}.okk{color:var(--ok)}
details{margin-top:10px}summary{cursor:pointer;color:var(--dim);font-size:14px}
</style></head><body><main>
<h1>Mensajes de hoy</h1>
<p class="sub">@@FECHA@@ · 1) sube el ZIP de la carpeta «_para subir a Cloudflare» · 2) pega aquí la dirección publicada · 3) abre WhatsApp con el mensaje ya escrito. (Lo mismo está dentro de VITRINA, en «Hoy».)</p>
<div id="lista"></div>
</main>
<script>
const DATOS=@@DATOS@@;
const K='vitrina-mensajes-v1';let st={};try{st=JSON.parse(localStorage.getItem(K)||'{}')}catch(e){}
const save=()=>{try{localStorage.setItem(K,JSON.stringify(st))}catch(e){}};
const el=(t,a={},...c)=>{const n=document.createElement(t);for(const k in a){if(k==='class')n.className=a[k];else if(k.startsWith('on'))n.addEventListener(k.slice(2),a[k]);else n.setAttribute(k,a[k])}for(const x of c)n.append(x);return n};
const lista=document.getElementById('lista');
DATOS.forEach(f=>{
  const s=st[f.slug]=st[f.slug]||{};const esMovil=!!f.whatsapp;
  const ig=String(f.instagram||'').replace(/^@/,'').replace(/^https?:\/\/(www\.)?instagram\.com\//,'').replace(/[\/?].*$/,'');
  const url=el('input',{type:'url',placeholder:'https://'+f.slug+'.pages.dev',value:s.url||f.url||''});
  const base=(esMovil||ig||f.canal==='correo'||f.canal==='facebook')?(f.mensaje||''):(f.guionLlamada||f.mensaje||'');
  const ta=el('textarea',{});ta.value=s.msg||base;
  const texto=()=>ta.value.split('{URL}').join(url.value.trim()||'{URL}');
  const aviso=el('span',{class:'ver'});
  const card=el('div',{class:'card'+(s.hecha?' hecha':'')});
  const abrir=()=>{if(!url.value.trim()){aviso.textContent='Pega antes la dirección publicada.';url.focus();return}
    window.open('https://wa.me/'+f.whatsapp+'?text='+encodeURIComponent(texto()),'_blank');};
  const copiar=async()=>{try{await navigator.clipboard.writeText(texto());aviso.textContent='Copiado.';aviso.className='ver okk'}catch(e){ta.select();document.execCommand('copy')}};
  url.addEventListener('input',()=>{s.url=url.value;save()});ta.addEventListener('input',()=>{s.msg=ta.value;save()});
  card.append(
    el('div',{class:'top'},el('h2',{},f.nombre||f.slug),el('span',{class:'chip ac'},f.pueblo||''),el('span',{class:'chip'},f.sector||''),el('span',{class:'chip'},(f.telefono||'')+(esMovil?' · WhatsApp':' · fijo')),f._antigua?el('span',{class:'chip'},'web anterior'):''),
    f.veredicto?el('p',{class:'ver'},f.veredicto):'',
    el('label',{},'Dirección publicada (Cloudflare) · ZIP: '+(f._zip||f.slug+'-web.zip')),url,
    el('label',{},esMovil?'Mensaje de WhatsApp':f.canal==='correo'&&f.email?'Correo para '+f.email+' · es teléfono fijo, no tiene WhatsApp':f.canal==='facebook'&&f.facebook?'Mensaje para su Facebook · es teléfono fijo, no tiene WhatsApp':ig?'Mensaje para Instagram (@'+ig+') · es teléfono fijo, no tiene WhatsApp':'Guion para llamar o ir en persona · es teléfono fijo, no tiene WhatsApp'),ta,
    el('div',{class:'row'},
      esMovil?el('button',{class:'pri',onclick:abrir},'Abrir WhatsApp con el mensaje'):f.canal==='correo'&&f.email?el('button',{class:'pri',onclick:()=>{if(!url.value.trim()){aviso.textContent='Pega antes la dirección publicada.';url.focus();return}window.open('https://mail.google.com/mail/?view=cm&fs=1&to='+encodeURIComponent(f.email)+'&su='+encodeURIComponent(f.asunto||'Una web para '+f.nombre)+'&body='+encodeURIComponent(texto()),'_blank')}},'Abrir el correo con el mensaje'):f.canal==='facebook'&&f.facebook?el('button',{class:'pri',onclick:async()=>{if(!url.value.trim()){aviso.textContent='Pega antes la dirección publicada.';url.focus();return}await copiar();window.open('https://www.facebook.com/'+f.facebook,'_blank')}},'Copiar y abrir Facebook'):ig?el('button',{class:'pri',onclick:async()=>{if(!url.value.trim()){aviso.textContent='Pega antes la dirección publicada.';url.focus();return}await copiar();window.open('https://ig.me/m/'+ig,'_blank')}},'Copiar y abrir Instagram'):el('a',{class:'btn pri',href:'tel:+34'+String(f.telefono||'').replace(/\D/g,'')},'Llamar'),
      (!esMovil&&ig)?el('a',{class:'btn',href:'tel:+34'+String(f.telefono||'').replace(/\D/g,'')},'Llamar'):'',
      (esMovil&&ig)?el('a',{class:'btn',href:'https://www.instagram.com/'+ig+'/',target:'_blank',rel:'noopener'},'Instagram'):'',
      el('button',{onclick:copiar},'Copiar mensaje'),
      el('button',{onclick:()=>{s.hecha=!s.hecha;save();card.classList.toggle('hecha',!!s.hecha)}},'Marcar como enviada'),aviso));
  if((f.confirmar||[]).length||f.recordatorio||f.guionLlamada){const d=el('details',{},el('summary',{},'Por confirmar con el dueño, guion de llamada y recordatorio'));
    if(f.guionLlamada&&(esMovil||ig))d.append(el('p',{class:'ver'},'Si llamas o vas en persona: '+f.guionLlamada));
    if((f.confirmar||[]).length){const ul=el('ul');f.confirmar.forEach(c=>ul.append(el('li',{},c)));d.append(ul)}
    if(f.recordatorio)d.append(el('p',{class:'ver'},'Recordatorio (a los 3 días): '+f.recordatorio));
    if(f.fotosAjenas)d.append(el('p',{class:'ver'},'Fotos que no son suyas: '+f.fotosAjenas));card.append(d)}
  lista.append(card);
});
</script></body></html>
"""


if __name__ == "__main__":
    argv = sys.argv[1:]
    if "--buzon" in argv:
        i = argv.index("--buzon")
        usar_buzon(argv[i + 1])
        del argv[i:i + 2]
    solo = None
    if "--solo" in argv:
        i = argv.index("--solo")
        solo = [s.strip().strip("/\\") for s in (argv[i + 1] if i + 1 < len(argv) else "").split(",") if s.strip()]
        del argv[i:i + 2]
        if not solo:
            sys.exit("--solo necesita una o más carpetas separadas por comas")
    cmd = argv[0] if argv else ""
    if cmd == "webs":
        webs(solo)
    else:
        print(__doc__)
