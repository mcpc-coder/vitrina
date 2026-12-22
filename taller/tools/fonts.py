#!/usr/bin/env python3
"""fonts.py - descarga woff2 de Google Fonts listos para incrustar con build.py.

Uso:
  python fonts.py "<Familia>" --weights 400,700 [--italic] [--text "caracteres"] --out DIR

- Sin --text descarga el subconjunto "latin" (cubre áéíóúñü¿¡€).
- Con --text pide a Google solo esos caracteres (subconjunto mínimo; ideal
  para tipografías de titulares). Incluye todos los que uses, también
  mayúsculas, acentos, signos y espacio.
- --italic descarga además la cursiva de cada peso (archivo con sufijo "i").
- Guarda DIR/<familia-slug>-<peso>[i].woff2 (si la familia es variable, un solo
  archivo <slug>-<min>-<max>[i].woff2 con font-weight:min max) y DIR/<familia-slug>.css, e imprime
  el bloque @font-face con url(data:font/woff2;base64,@@FONT:archivo@@)
  para pegar en tu CSS (build.py lo sustituye por el base64).

Ejemplos:
  python fonts.py "Fraunces" --weights 400,700 --italic --out "webs/mi-slug/src/fonts"
  python fonts.py "Bebas Neue" --weights 400 --text "PANADERÍA Abierto 0123456789" --out "src/fonts"
"""
import argparse
import difflib
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
MUST = "áéíóúñü¿¡€ÁÉÍÓÚÑÜ"


def die(msg, code=1):
    print("ERROR: " + msg, file=sys.stderr)
    sys.exit(code)


def get(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def slugify(s):
    s = s.lower().strip()
    s = re.sub(r"[^a-z0-9]+", "-", s)
    return s.strip("-")


def known_families():
    try:
        raw = get("https://fonts.google.com/metadata/fonts", timeout=30).decode("utf-8", "replace")
        raw = raw[raw.index("{"):]
        data = json.loads(raw)
        out = {}
        for f in data.get("familyMetadataList", []):
            out[f["family"]] = sorted((f.get("fonts") or {}).keys())
        return out
    except Exception:
        return None


def parse_ranges(s):
    rs = []
    for part in s.split(","):
        part = part.strip().upper().replace("U+", "")
        if not part:
            continue
        if "-" in part:
            a, b = part.split("-")
            rs.append((int(a, 16), int(b, 16)))
        elif "?" in part:
            rs.append((int(part.replace("?", "0"), 16), int(part.replace("?", "F"), 16)))
        else:
            rs.append((int(part, 16), int(part, 16)))
    return rs


def covers(ranges, ch):
    c = ord(ch)
    return any(a <= c <= b for a, b in ranges)


def main():
    ap = argparse.ArgumentParser(
        prog="fonts.py",
        description="Descarga woff2 (subconjunto latin o mínimo con --text) de Google Fonts.",
        epilog="Ejemplos:" + __doc__.split("Ejemplos:")[1],
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    ap.add_argument("familia", help='nombre exacto en Google Fonts, p. ej. "DM Serif Display"')
    ap.add_argument("--weights", default="400", help="pesos separados por comas (por defecto 400)")
    ap.add_argument("--italic", action="store_true", help="descarga también la cursiva de cada peso")
    ap.add_argument("--text", help="solo estos caracteres (subconjunto mínimo)")
    ap.add_argument("--out", required=True, help="carpeta de salida (p. ej. src/fonts)")
    a = ap.parse_args()

    fam = a.familia.strip()
    try:
        weights = sorted({int(w) for w in a.weights.replace(" ", "").split(",") if w})
    except ValueError:
        die("--weights debe ser una lista de números, p. ej. 400,700")
    if not weights or any(w < 1 or w > 1000 for w in weights):
        die("--weights fuera de rango (1-1000)")

    styles = [0, 1] if a.italic else [0]
    tuples = ";".join(f"{i},{w}" for i in styles for w in weights)
    q = "family=" + urllib.parse.quote(fam).replace("%20", "+") + ":ital,wght@" + tuples + "&display=swap"
    if a.text:
        txt = "".join(sorted(set(a.text)))
        q += "&text=" + urllib.parse.quote(txt, safe="")
    url = "https://fonts.googleapis.com/css2?" + q

    try:
        css = get(url).decode("utf-8")
    except urllib.error.HTTPError as e:
        body = ""
        try:
            body = e.read().decode("utf-8", "replace")[:300]
        except Exception:
            pass
        fams = known_families()
        if fams is not None:
            match = next((k for k in fams if k.lower() == fam.lower()), None)
            if match and match != fam:
                die(f'la familia se escribe "{match}" (mayúsculas/espacios). Repite con ese nombre.')
            if match:
                avail = ", ".join(fams[match])
                die(f'"{fam}" existe pero no con esos pesos/estilos ({a.weights}'
                    f'{" + cursiva" if a.italic else ""}). Disponibles: {avail}  '
                    "(i = cursiva; si aparece un rango como 100..900 es variable)")
            sug = difflib.get_close_matches(fam, list(fams), n=5, cutoff=0.5)
            if not sug:
                sug = [k for k in fams if fam.lower().split()[0] in k.lower()][:5]
            die(f'la familia "{fam}" no existe en Google Fonts.'
                + (" ¿Quizá: " + ", ".join(sug) + "?" if sug else "")
                + " Mira https://fonts.google.com")
        die(f"Google Fonts respondió {e.code} para {url}\n{body}")
    except Exception as e:
        die(f"no se pudo conectar con fonts.googleapis.com ({e})")

    blocks = re.findall(r"(/\*\s*([\w-]+)\s*\*/\s*)?@font-face\s*\{([^}]*)\}", css)
    if not blocks:
        die("respuesta inesperada de Google Fonts (sin @font-face):\n" + css[:400])

    os.makedirs(a.out, exist_ok=True)
    slug = slugify(fam)
    chosen = {}
    for _, subset, body in blocks:
        if not a.text and subset and subset != "latin":
            continue
        style = re.search(r"font-style:\s*(\w+)", body).group(1)
        weight = int(re.search(r"font-weight:\s*(\d+)", body).group(1))
        src = re.search(r"url\((https://[^)]+)\)\s*format\('(\w+)'\)", body)
        if not src:
            continue
        ur = re.search(r"unicode-range:\s*([^;]+);", body)
        chosen[(style, weight)] = (src.group(1), src.group(2), ur.group(1) if ur else "")

    if not chosen:
        die("no se encontró el subconjunto latin en la respuesta de Google Fonts")

    # prefijo del marcador relativo a src/ si --out está dentro de una carpeta src
    parts = os.path.abspath(a.out).replace("\\", "/").split("/")
    prefix = ""
    if "src" in parts:
        i = len(parts) - 1 - parts[::-1].index("src")
        prefix = "/".join(parts[i + 1:])
        prefix = prefix + "/" if prefix else ""

    # las fuentes variables devuelven el mismo archivo para varios pesos: se descarga una vez
    groups = {}
    for (style, weight), (furl, fmt, ur) in chosen.items():
        g = groups.setdefault((style, furl), {"weights": [], "fmt": fmt, "ur": ur})
        g["weights"].append(weight)

    out_css = []
    total = 0
    for (style, furl), g in sorted(groups.items(), key=lambda kv: (min(kv[1]["weights"]), kv[0][0] != "normal")):
        ws = sorted(g["weights"])
        if g["fmt"] != "woff2":
            die(f"Google devolvió {g['fmt']} en vez de woff2 (¿cambió el User-Agent?)")
        wtxt = str(ws[0]) if len(ws) == 1 else f"{ws[0]}-{ws[-1]}"
        fname = f"{slug}-{wtxt}{'i' if style == 'italic' else ''}.woff2"
        try:
            data = get(furl)
        except Exception as e:
            die(f"fallo al descargar {furl} ({e})")
        with open(os.path.join(a.out, fname), "wb") as fh:
            fh.write(data)
        total += len(data)
        if g["ur"] and not a.text:
            miss = [c for c in MUST if not covers(parse_ranges(g["ur"]), c)]
            if miss:
                print(f"AVISO: {fname} no cubre: {''.join(miss)}", file=sys.stderr)
        var = f" (variable: un solo archivo sirve {', '.join(map(str, ws))})" if len(ws) > 1 else ""
        print(f"OK {fname}  {len(data) / 1024:.1f} KB{var}", file=sys.stderr)
        fw = str(ws[0]) if len(ws) == 1 else f"{ws[0]} {ws[-1]}"
        out_css.append(
            "@font-face{font-family:'%s';font-style:%s;font-weight:%s;font-display:swap;"
            "src:url(data:font/woff2;base64,@@FONT:%s@@) format('woff2');}" % (fam, style, fw, prefix + fname)
        )

    req = {(("italic" if i else "normal"), w) for i in styles for w in weights}
    missing = req - set(chosen)
    for st, w in sorted(missing, key=lambda k: k[1]):
        print(f"AVISO: Google no devolvió {w} {st}", file=sys.stderr)

    if a.text:
        print(f"Subconjunto --text: {len(set(a.text))} caracteres. Solo se verán bien esos.", file=sys.stderr)
    print(f"Total {total / 1024:.1f} KB en {a.out}", file=sys.stderr)
    css_text = "\n".join(out_css) + "\n"
    with open(os.path.join(a.out, slug + ".css"), "w", encoding="utf-8") as fh:
        fh.write(css_text)
    note = "" if "src" in parts else " OJO: --out no está dentro de src/; ajusta la ruta de @@FONT: (relativa a src/)."
    print(f"Bloque guardado también en {os.path.join(a.out, slug + '.css')}.{note}", file=sys.stderr)
    print(css_text, end="")


if __name__ == "__main__":
    main()
