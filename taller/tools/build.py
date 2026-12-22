#!/usr/bin/env python3
"""build.py - monta dist/index.html autocontenido desde src/.

Uso:
  python build.py "<carpeta del proyecto>"      (la que contiene src/)

Marcadores (rutas relativas a src/, se resuelven también dentro de los
CSS/JS incluidos, de forma recursiva):
  @@CSS:style.css@@        contenido del archivo tal cual   -> <style>@@CSS:style.css@@</style>
  @@JS:engine.js@@         contenido del archivo tal cual   -> <script>@@JS:engine.js@@</script>
  @@IMG:img/portada.jpg@@  data URI completo (jpg, png, webp, svg, gif, avif)
                           -> <img src="@@IMG:img/portada.jpg@@" alt="...">
                           -> background-image:url(@@IMG:img/fondo.jpg@@)
  @@FONT:fonts/x-400.woff2@@  solo el base64
                           -> src:url(data:font/woff2;base64,@@FONT:fonts/x-400.woff2@@) format('woff2')
  @@TXT:img/logo.svg@@     texto tal cual (p. ej. un SVG en línea)

Informe: peso total, peso por imagen y por fuente, y avisos:
  - marcador sin resolver o archivo inexistente  -> ERROR (código de salida 1)
  - URL externa http(s) en src/href/url() fuera de enlaces <a>  -> aviso
  - peso total > 1600 KB  -> aviso

Ejemplo:
  python build.py "C:/.../taller/webs/panaderia-sol"
"""
import argparse
import base64
import os
import re
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

MARK = re.compile(r"@@(CSS|JS|IMG|FONT|TXT):([^@\r\n]{1,300}?)@@")
ANY_MARK = re.compile(r"@@[A-Z]{2,5}:[^@\r\n]{0,300}@@")
MIME_EXT = {
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
    ".svg": "image/svg+xml", ".gif": "image/gif", ".avif": "image/avif", ".ico": "image/x-icon",
}
LIMIT_KB = 1600


def sniff(data):
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    if data[4:12] in (b"ftypavif", b"ftypavis"):
        return "image/avif"
    head = data[:600].lstrip().lower()
    if head.startswith(b"<svg") or head.startswith(b"<?xml") and b"<svg" in data[:2000].lower():
        return "image/svg+xml"
    return None


class Builder:
    def __init__(self, src):
        self.src = src
        self.errors = []
        self.warnings = []
        self.imgs = {}    # ruta -> [bytes, usos]
        self.fonts = {}   # ruta -> [bytes, usos]
        self.cache = {}

    def path(self, rel, kind):
        rel = rel.strip().replace("\\", "/").lstrip("/")
        p = os.path.normpath(os.path.join(self.src, rel))
        if os.path.isfile(p):
            return p, rel
        if kind == "FONT":
            alt = os.path.join(self.src, "fonts", os.path.basename(rel))
            if os.path.isfile(alt):
                return alt, "fonts/" + os.path.basename(rel)
        return None, rel

    def read_bytes(self, p):
        if p not in self.cache:
            with open(p, "rb") as fh:
                self.cache[p] = fh.read()
        return self.cache[p]

    def read_text(self, p, rel):
        data = self.read_bytes(p)
        try:
            t = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            self.warnings.append(f"{rel} no es UTF-8; se lee como latin-1 (revisa acentos)")
            t = data.decode("latin-1")
        return t

    def resolve(self, text, where, stack):
        def rep(m):
            kind, rel = m.group(1), m.group(2)
            p, rel = self.path(rel, kind)
            if not p:
                self.errors.append(f"{where}: no existe el archivo de {m.group(0)} (buscado en src/{rel})")
                return m.group(0)
            if kind in ("CSS", "JS"):
                if p in stack:
                    self.errors.append(f"{where}: inclusión circular de {rel}")
                    return ""
                if len(stack) > 12:
                    self.errors.append(f"{where}: demasiada anidación incluyendo {rel}")
                    return ""
                t = self.read_text(p, rel)
                if kind == "JS" and re.search(r"</script", t, re.I):
                    self.warnings.append(f"{rel} contiene '</script'; escríbelo como '<\\/script' o romperá la página")
                if kind == "CSS" and re.search(r"</style", t, re.I):
                    self.warnings.append(f"{rel} contiene '</style'")
                return self.resolve(t, rel, stack + [p])
            if kind == "TXT":
                return self.read_text(p, rel)
            data = self.read_bytes(p)
            if kind == "FONT":
                ent = self.fonts.setdefault(rel, [len(data), 0])
                ent[1] += 1
                if not data[:4] == b"wOF2":
                    self.warnings.append(f"{rel} no parece woff2 (firma {data[:4]!r})")
                return base64.b64encode(data).decode("ascii")
            # IMG
            ext = os.path.splitext(p)[1].lower()
            mime = sniff(data)
            if mime is None:
                mime = MIME_EXT.get(ext)
                if mime is None:
                    self.errors.append(f"{where}: {rel} no es una imagen reconocible (jpg, png, webp, svg, gif, avif)")
                    return m.group(0)
            elif MIME_EXT.get(ext) and MIME_EXT[ext] != mime:
                self.warnings.append(f"{rel}: la extensión dice {MIME_EXT[ext]} pero el contenido es {mime} (se usa {mime})")
            ent = self.imgs.setdefault(rel, [len(data), 0])
            ent[1] += 1
            return f"data:{mime};base64," + base64.b64encode(data).decode("ascii")

        return MARK.sub(rep, text)


def check_external(html, warnings):
    seen = set()
    html = re.sub(r"(<script[^>]*>)(.*?)(</script>)", lambda m: m.group(1) + m.group(3), html, flags=re.I | re.S)
    # atributos src/href/srcset/poster/data en etiquetas que no sean <a>
    for m in re.finditer(r"<([a-zA-Z][\w-]*)\b([^>]*)>", html):
        tag = m.group(1).lower()
        attrs = m.group(2)
        if tag == "a":
            continue
        for am in re.finditer(r"\b(src|href|srcset|poster|data|action|xlink:href)\s*=\s*[\"']?\s*((?:https?:)?//[^\"'\s>]+)", attrs, re.I):
            key = (tag, am.group(2)[:120])
            if key not in seen:
                seen.add(key)
                warnings.append(f"URL externa en <{tag} {am.group(1)}>: {am.group(2)[:120]}")
    for m in re.finditer(r"url\(\s*[\"']?((?:https?:)?//[^\"')\s]+)", html, re.I):
        if m.group(1) not in seen:
            seen.add(m.group(1))
            warnings.append(f"URL externa en url(): {m.group(1)[:120]}")
    for m in re.finditer(r"@import\s+[\"']((?:https?:)?//[^\"']+)", html, re.I):
        warnings.append(f"@import externo: {m.group(1)[:120]}")


def main():
    ap = argparse.ArgumentParser(
        prog="build.py",
        description="Monta dist/index.html autocontenido resolviendo marcadores @@...@@ desde src/.",
        epilog="Marcadores" + __doc__.split("Marcadores", 1)[1],
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    ap.add_argument("proyecto", help="carpeta del proyecto (contiene src/index.html)")
    ap.add_argument("--out", help="archivo de salida (por defecto <proyecto>/dist/index.html)")
    a = ap.parse_args()

    proj = os.path.abspath(a.proyecto)
    if os.path.basename(proj).lower() == "src" and os.path.isfile(os.path.join(proj, "index.html")):
        proj = os.path.dirname(proj)
    src = os.path.join(proj, "src")
    index = os.path.join(src, "index.html")
    if not os.path.isfile(index):
        print(f"ERROR: no existe {index}", file=sys.stderr)
        sys.exit(1)

    b = Builder(src)
    html = b.resolve(b.read_text(index, "index.html"), "index.html", [os.path.abspath(index)])

    left = sorted(set(ANY_MARK.findall(html)))
    for mk in left:
        msg = f"marcador sin resolver: {mk}"
        if not any(mk in e for e in b.errors):
            b.errors.append(msg)

    check_external(html, b.warnings)

    out = a.out or os.path.join(proj, "dist", "index.html")
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    data = html.encode("utf-8")
    with open(out, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(html)

    total = len(data) / 1024
    img_b64 = sum(n * u for n, u in b.imgs.values()) * 4 / 3 / 1024
    font_b64 = sum(n * u for n, u in b.fonts.values()) * 4 / 3 / 1024
    print(f"dist: {out}")
    print(f"Peso total: {total:.1f} KB  (imágenes ~{img_b64:.0f} KB, fuentes ~{font_b64:.0f} KB, "
          f"código/texto ~{max(0, total - img_b64 - font_b64):.0f} KB; base64 incluido)")
    if b.imgs:
        print(f"Imágenes ({len(b.imgs)}):")
        for rel, (n, u) in sorted(b.imgs.items(), key=lambda kv: -kv[1][0]):
            extra = f"  x{u} (se incrusta {u} veces)" if u > 1 else ""
            print(f"  {n / 1024:7.1f} KB  {rel}{extra}")
            if u > 1:
                b.warnings.append(f"{rel} se incrusta {u} veces; reutilízala vía CSS (clase/variable) para no duplicar peso")
            if n > 300 * 1024:
                b.warnings.append(f"{rel} pesa {n / 1024:.0f} KB; redúcela con img.py fit (--max 1400 --q 75)")
    if b.fonts:
        print(f"Fuentes ({len(b.fonts)}):")
        for rel, (n, u) in sorted(b.fonts.items()):
            extra = f"  x{u}" if u > 1 else ""
            print(f"  {n / 1024:7.1f} KB  {rel}{extra}")
    if total > LIMIT_KB:
        b.warnings.append(f"peso {total:.0f} KB > {LIMIT_KB} KB; reduce fotos (img.py fit --max 1200 --q 72) o fuentes (--text)")
    for w in b.warnings:
        print("AVISO: " + w)
    for e in b.errors:
        print("ERROR: " + e)
    if b.errors:
        print(f"NO APTO: {len(b.errors)} error(es). dist/index.html escrito pero está roto.")
        sys.exit(1)
    print("OK" + (f" con {len(b.warnings)} aviso(s)" if b.warnings else ""))


if __name__ == "__main__":
    main()
