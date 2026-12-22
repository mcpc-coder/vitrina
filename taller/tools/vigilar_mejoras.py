# -*- coding: utf-8 -*-
"""Espera hasta que el usuario guarde alguna mejora en VITRINA y entonces la anuncia y termina.

  python vigilar_mejoras.py [--cada 5] [--max-horas 12] [--buzon <carpeta>]

Pensado para dejarlo en segundo plano dentro de una sesión de Claude: mientras no hay nada, no gasta nada;
cuando aparece una petición pendiente (carpeta en <buzón>/_sistema/mejoras/<id>/ con pedido.json, sin
respuesta.json definitiva y sin «retirada»), imprime una línea por petición y sale. Claude las aplica y
vuelve a lanzarlo.

Una petición solo cuenta cuando está completa: pedido.json lleva al menos 4 segundos sin cambiar y están
todas las imágenes que nombra (VITRINA escribe primero las imágenes y al final el pedido).
"""
import sys, os, io, json, time

sys.stdout.reconfigure(encoding="utf-8")
T = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUZON = os.path.dirname(os.path.dirname(T))


def arg(nombre, defecto):
    if nombre in sys.argv:
        return sys.argv[sys.argv.index(nombre) + 1]
    return defecto


def pendientes(buzon):
    base = os.path.join(buzon, "_sistema", "mejoras")
    out = []
    if not os.path.isdir(base):
        return out
    for n in sorted(os.listdir(base)):
        d = os.path.join(base, n)
        pj = os.path.join(d, "pedido.json")
        if not os.path.isfile(pj):
            continue
        try:
            if time.time() - os.path.getmtime(pj) < 4:
                continue
            p = json.load(io.open(pj, encoding="utf-8-sig"))
        except Exception:
            continue                                   # a medio escribir: se mira en la siguiente vuelta
        if not isinstance(p, dict) or p.get("retirada"):
            continue
        if any(not os.path.isfile(os.path.join(d, str(i))) for i in (p.get("imagenes") or [])):
            continue
        rj = os.path.join(d, "respuesta.json")
        if os.path.isfile(rj):
            try:
                r = json.load(io.open(rj, encoding="utf-8-sig"))
                if (r or {}).get("estado") != "en-curso":
                    continue                           # ya respondida
            except Exception:
                continue
        web = (p.get("web") or {}).get("nombre") or ("todas las webs" if p.get("alcance") == "todas" else "?")
        texto = " ".join(str(p.get("texto") or "").split())
        out.append("%s | %s | %d imagen(es) | %s" % (p.get("id") or n, web, len(p.get("imagenes") or []), texto[:140]))
    return out


def main():
    cada = float(arg("--cada", "5"))
    tope = time.time() + float(arg("--max-horas", "12")) * 3600
    buzon = arg("--buzon", BUZON)
    while time.time() < tope:
        p = pendientes(buzon)
        if p:
            for linea in p:
                print("MEJORA PENDIENTE: " + linea)
            return
        time.sleep(cada)
    print("SIN NOVEDAD: no ha llegado ninguna mejora en este tiempo")


if __name__ == "__main__":
    main()
