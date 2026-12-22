# -*- coding: utf-8 -*-
"""Mejoras que el usuario escribe en VITRINA (texto + imágenes) para que Claude las aplique a las webs.

  python mejoras.py pendientes [--json]
        -> peticiones sin aplicar, más antiguas primero: id, web, cuándo, primeras palabras, imágenes y
           si la web tiene fuentes en el taller.
  python mejoras.py ver <id> [--json]
        -> texto completo, rutas absolutas de las imágenes (ábrelas con Read), qué hay que editar
           (taller/webs/<carpeta>/src/ o <buzón>/<carpeta>/index.html) y la ficha de la web.
  python mejoras.py responder <id> --estado en-curso|aplicada|no-aplicada|duda --texto "…" [--webs a,b]
        -> escribe respuesta.json (nunca toca pedido.json).
  python mejoras.py historial [--web <carpeta>] [--json]
        -> peticiones ya respondidas (y retiradas), las más recientes primero.

  --buzon <carpeta>   para pruebas; por defecto, el buzón real (la carpeta del Escritorio).

Contrato con VITRINA: cada petición es <buzón>/_sistema/mejoras/<id>/ con pedido.json (solo lo escribe
VITRINA) y las imágenes («01.png»…), y respuesta.json (solo lo escribe Claude). Pendiente = sin
respuesta.json, o con estado «en-curso», y sin «retirada»: true. El <id> se puede abreviar con su
comienzo o con su final («k3fd») si solo hay una petición que encaje.
"""
import sys, os, io, json, time, argparse, datetime

sys.stdout.reconfigure(encoding="utf-8")
sys.stderr.reconfigure(encoding="utf-8")
T = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUZON = os.path.dirname(os.path.dirname(T))
ESTADOS = ("en-curso", "aplicada", "no-aplicada", "duda")


def leer(p):
    with io.open(p, encoding="utf-8-sig") as f:
        return json.load(f)


def escribir_atomico(p, data):
    tmp = p + ".tmp"
    with io.open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, p)


def fecha(ms):
    try:
        return datetime.datetime.fromtimestamp(float(ms) / 1000).strftime("%d/%m/%Y %H:%M")
    except Exception:
        return "?"


def base_mejoras(buzon):
    return os.path.join(buzon, "_sistema", "mejoras")


def objetivo(buzon, carpeta):
    """Qué hay que editar para una web: fuentes del taller o el index.html del buzón."""
    src = os.path.join(T, "webs", carpeta, "src")
    idx = os.path.join(buzon, carpeta, "index.html")
    fic = os.path.join(buzon, "_sistema", "fichas", carpeta + ".json")
    o = {"carpeta": carpeta, "fuentes": os.path.isdir(src), "src": src if os.path.isdir(src) else None,
         "proyectoTaller": os.path.join(T, "webs", carpeta) if os.path.isdir(src) else None,
         "index": idx if os.path.isfile(idx) else None, "ficha": fic if os.path.isfile(fic) else None}
    o["editar"] = o["src"] or o["index"]
    return o


def webs_con_ficha(buzon):
    d = os.path.join(buzon, "_sistema", "fichas")
    if not os.path.isdir(d):
        return []
    out = []
    for n in sorted(os.listdir(d)):
        if n.endswith(".json") and os.path.isfile(os.path.join(buzon, n[:-5], "index.html")):
            out.append(n[:-5])
    return out


def cargar(buzon):
    """Todas las peticiones con su estado. Las carpetas sin pedido.json legible se ignoran (o se marcan)."""
    base = base_mejoras(buzon)
    out = []
    if not os.path.isdir(base):
        return out
    for n in sorted(os.listdir(base)):
        d = os.path.join(base, n)
        pj = os.path.join(d, "pedido.json")
        if not os.path.isdir(d) or not os.path.isfile(pj):
            continue
        r = {"id": n, "dir": d, "pedido": None, "respuesta": None, "error": None}
        try:
            p = leer(pj)
            if not isinstance(p, dict):
                raise ValueError("pedido.json no es un objeto")
            r["pedido"] = p
        except Exception as e:
            r["error"] = "pedido.json ilegible (¿a medio escribir?): %s" % e
        rj = os.path.join(d, "respuesta.json")
        if os.path.isfile(rj):
            try:
                r["respuesta"] = leer(rj)
            except Exception as e:
                r["respuesta"] = {"estado": "?", "texto": "respuesta.json ilegible: %s" % e}
        p = r["pedido"] or {}
        imgs = [str(i) for i in (p.get("imagenes") or [])]
        r["imagenes"] = [os.path.join(d, i) for i in imgs]
        r["faltanImagenes"] = [i for i in imgs if not os.path.isfile(os.path.join(d, i))]
        r["reciente"] = time.time() - os.path.getmtime(pj) < 4
        r["completa"] = not r["error"] and not r["faltanImagenes"] and not r["reciente"]
        r["creada"] = p.get("creada") or int(os.path.getmtime(pj) * 1000)
        r["alcance"] = "todas" if p.get("alcance") == "todas" else "web"
        w = p.get("web") or {}
        r["carpeta"] = w.get("carpeta") if r["alcance"] == "web" else None
        r["nombre"] = (w.get("nombre") or w.get("carpeta") or "?") if r["alcance"] == "web" else "todas"
        r["retirada"] = bool(p.get("retirada"))
        est = (r["respuesta"] or {}).get("estado")
        r["estado"] = "retirada" if r["retirada"] else (est or "pendiente")
        r["pendiente"] = not r["retirada"] and (r["respuesta"] is None or est == "en-curso")
        out.append(r)
    out.sort(key=lambda r: (r["creada"], r["id"]))
    return out


def buscar(buzon, ident):
    todas = cargar(buzon)
    exacta = [r for r in todas if r["id"] == ident]
    if exacta:
        return exacta[0]
    if os.path.sep in ident or "/" in ident or ident in ("", ".", ".."):
        sys.exit("id no válido: %s" % ident)
    c = [r for r in todas if r["id"].startswith(ident) or r["id"].endswith(ident)]
    if len(c) == 1:
        return c[0]
    if not c:
        sys.exit("No hay ninguna petición con id «%s» en %s" % (ident, base_mejoras(buzon)))
    sys.exit("«%s» encaja con varias peticiones: %s" % (ident, ", ".join(r["id"] for r in c)))


def resumen_texto(p, n=12):
    pal = " ".join(str((p or {}).get("texto") or "").split()).split(" ")
    return " ".join(pal[:n]) + (" …" if len(pal) > n else "")


def fila(r, buzon):
    o = objetivo(buzon, r["carpeta"]) if r["carpeta"] else None
    return {
        "id": r["id"], "web": r["carpeta"] or "todas", "nombre": r["nombre"], "creada": r["creada"],
        "cuando": fecha(r["creada"]), "texto": resumen_texto(r["pedido"]), "imagenes": len(r["imagenes"]),
        "fuentes": (o["fuentes"] if o else None), "estado": r["estado"], "completa": r["completa"],
        "aviso": r["error"] or ("faltan imágenes: " + ", ".join(r["faltanImagenes"]) if r["faltanImagenes"] else "")
                 or ("recién guardada (espera unos segundos)" if r["reciente"] else ""),
    }


def cmd_pendientes(a):
    filas = [fila(r, a.buzon) for r in cargar(a.buzon) if r["pendiente"] or r["error"]]
    if a.json:
        print(json.dumps(filas, ensure_ascii=False, indent=2))
        return
    if not filas:
        print("No hay mejoras pendientes en %s" % base_mejoras(a.buzon))
        return
    print("%d mejora(s) pendiente(s):" % len(filas))
    for f in filas:
        if f["web"] == "todas":
            donde = "todas las webs"
        else:
            donde = "%s (%s)" % (f["web"], "fuentes en el taller" if f["fuentes"] else "web antigua: se edita su index.html")
        extra = " [EN CURSO]" if f["estado"] == "en-curso" else ""
        print("- %s%s\n    %s · %s · %d imagen(es)\n    «%s»" % (f["id"], extra, donde, f["cuando"], f["imagenes"], f["texto"]))
        if f["aviso"]:
            print("    AVISO: " + f["aviso"])


def cmd_ver(a):
    r = buscar(a.buzon, a.id)
    p = r["pedido"] or {}
    if r["carpeta"]:
        objs = [objetivo(a.buzon, r["carpeta"])]
    else:
        objs = [objetivo(a.buzon, c) for c in webs_con_ficha(a.buzon)]
    fichas = {}
    for o in objs:
        if o["ficha"]:
            try:
                fichas[o["carpeta"]] = leer(o["ficha"])
            except Exception as e:
                fichas[o["carpeta"]] = {"error": str(e)}
    if a.json:
        print(json.dumps({"id": r["id"], "carpetaPeticion": r["dir"], "estado": r["estado"], "pendiente": r["pendiente"],
                          "completa": r["completa"], "alcance": r["alcance"], "web": p.get("web"), "creada": r["creada"],
                          "texto": p.get("texto") or "", "imagenes": r["imagenes"], "faltanImagenes": r["faltanImagenes"],
                          "objetivos": objs, "fichas": fichas if r["carpeta"] else None, "respuesta": r["respuesta"],
                          "error": r["error"]}, ensure_ascii=False, indent=2))
        return
    print("Petición: %s" % r["id"])
    print("Carpeta:  %s" % r["dir"])
    print("Creada:   %s · estado: %s" % (fecha(r["creada"]), r["estado"]))
    if r["error"]:
        print("AVISO: " + r["error"])
    if r["carpeta"]:
        w = p.get("web") or {}
        print("Web:      %s (carpeta %s, proyecto de Cloudflare %s)" % (w.get("nombre") or "?", r["carpeta"], w.get("proyecto") or "?"))
    else:
        print("Alcance:  TODAS las webs (%d con ficha en el buzón)" % len(objs))
    print("\nLo que pide el usuario:\n" + "-" * 60)
    print(str(p.get("texto") or "").strip() or "(sin texto)")
    print("-" * 60)
    if r["imagenes"]:
        print("\nImágenes adjuntas (ábrelas con Read):")
        for i in r["imagenes"]:
            print("  " + i + ("   <- NO EXISTE" if not os.path.isfile(i) else ""))
    else:
        print("\nSin imágenes.")
    print("\nQué editar:")
    for o in objs:
        if o["fuentes"]:
            print("  %s: fuentes en %s  (build.py + qa.py + entregar.py webs --solo %s)" % (o["carpeta"], o["src"], o["carpeta"]))
        elif o["index"]:
            print("  %s: web antigua, sin fuentes -> editar directamente %s" % (o["carpeta"], o["index"]))
        else:
            print("  %s: NO se encuentra ni src/ en el taller ni index.html en el buzón" % o["carpeta"])
    if r["carpeta"]:
        print("\nFicha (%s):" % (objs[0]["ficha"] or "no hay ficha en el buzón"))
        f = fichas.get(r["carpeta"])
        if f:
            print(json.dumps(f, ensure_ascii=False, indent=2))
    if r["respuesta"]:
        print("\nRespuesta actual: %s" % json.dumps(r["respuesta"], ensure_ascii=False))


def cmd_responder(a):
    r = buscar(a.buzon, a.id)
    texto = (a.texto or "").strip()
    if not texto:
        sys.exit("Falta --texto: di qué se ha cambiado, por qué no, o qué pregunta hay.")
    if a.webs is not None:
        webs = [w.strip() for w in a.webs.split(",") if w.strip()]
    elif r["carpeta"]:
        webs = [r["carpeta"]]
    else:
        webs = []
    if r["retirada"]:
        print("AVISO: el usuario ha retirado esta petición; se escribe la respuesta igualmente.", file=sys.stderr)
    resp = {"estado": a.estado, "texto": texto, "webs": webs, "cuando": int(time.time() * 1000)}
    escribir_atomico(os.path.join(r["dir"], "respuesta.json"), resp)
    print("respuesta.json escrita en %s: %s" % (r["dir"], a.estado))


def cmd_historial(a):
    filas = []
    for r in cargar(a.buzon):
        if r["pendiente"] or r["error"]:
            continue
        resp = r["respuesta"] or {}
        if a.web and a.web != r["carpeta"] and a.web not in (resp.get("webs") or []):
            continue
        f = fila(r, a.buzon)
        f["respuesta"] = resp.get("texto") or ""
        f["respondida"] = fecha(resp.get("cuando")) if resp.get("cuando") else ""
        f["websCambiadas"] = resp.get("webs") or []
        f["_orden"] = resp.get("cuando") or r["creada"]
        filas.append(f)
    filas.sort(key=lambda f: f["_orden"], reverse=True)
    for f in filas:
        f.pop("_orden")
    if a.json:
        print(json.dumps(filas, ensure_ascii=False, indent=2))
        return
    if not filas:
        print("Todavía no hay mejoras respondidas" + (" para %s" % a.web if a.web else "") + ".")
        return
    for f in filas:
        print("- %s · %s · %s · pedida %s%s" % (f["id"], f["web"], f["estado"].upper(), f["cuando"],
                                                ", respondida " + f["respondida"] if f["respondida"] else ""))
        print("    pidió: «%s»" % f["texto"])
        if f["respuesta"]:
            print("    respuesta: %s" % f["respuesta"])


def main():
    ap = argparse.ArgumentParser(description="Mejoras del usuario (VITRINA -> taller)")
    ap.add_argument("--buzon", default=BUZON, help="carpeta del buzón (por defecto, la real)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("pendientes")
    s.add_argument("--json", action="store_true")
    s = sub.add_parser("ver")
    s.add_argument("id")
    s.add_argument("--json", action="store_true")
    s = sub.add_parser("responder")
    s.add_argument("id")
    s.add_argument("--estado", required=True, choices=ESTADOS)
    s.add_argument("--texto", required=True)
    s.add_argument("--webs", default=None, help="carpetas cambiadas, separadas por comas")
    s = sub.add_parser("historial")
    s.add_argument("--web", default=None)
    s.add_argument("--json", action="store_true")
    # --buzon también vale detrás del subcomando
    argv = sys.argv[1:]
    if "--buzon" in argv:
        i = argv.index("--buzon")
        if i + 1 < len(argv):
            argv = ["--buzon", argv[i + 1]] + argv[:i] + argv[i + 2:]
    a = ap.parse_args(argv)
    a.buzon = os.path.abspath(a.buzon)
    {"pendientes": cmd_pendientes, "ver": cmd_ver, "responder": cmd_responder, "historial": cmd_historial}[a.cmd](a)


if __name__ == "__main__":
    main()
