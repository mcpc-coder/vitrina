#!/usr/bin/env python3
"""img.py - utilidades de imagen para el taller (Pillow).

Subcomandos:
  fit     ENTRADA SALIDA.jpg --max 1400 [--q 78]
          Redimensiona el lado largo a --max (nunca amplía), corrige la
          orientación EXIF y guarda JPEG progresivo.
  crop    ENTRADA SALIDA.jpg --w 1200 --h 800 [--gravity center|top|bottom|left|right] [--q 78]
          Recorte tipo "cover": escala hasta cubrir WxH y recorta lo que sobra.
  contact DIR SALIDA.jpg [--cols 5] [--thumb 260]
          Hoja de contactos con el nombre de archivo bajo cada miniatura.
          Si hay más de 30 fotos genera varias hojas: SALIDA-1.jpg, SALIDA-2.jpg...
  info    ENTRADA [ENTRADA...]
          Tamaño en píxeles, formato y peso.

Ejemplos:
  python img.py fit "fotos/IMG_01.jpg" "src/img/portada.jpg" --max 1600 --q 80
  python img.py crop "fotos/a.jpg" "src/img/a.jpg" --w 800 --h 800 --gravity top
  python img.py contact "research/fotos" "research/contacto.jpg"
  python img.py info "src/img/portada.jpg"
"""
import argparse
import math
import os
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

try:
    from PIL import Image, ImageDraw, ImageFont, ImageOps
except ImportError:
    print("ERROR: falta Pillow (from PIL import Image).", file=sys.stderr)
    sys.exit(2)

Image.MAX_IMAGE_PIXELS = 200_000_000
EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".tif", ".tiff", ".avif", ".heic"}


def die(msg, code=1):
    print("ERROR: " + msg, file=sys.stderr)
    sys.exit(code)


def kb(n):
    return f"{n / 1024:.1f} KB"


def load(path):
    if not os.path.isfile(path):
        die(f"no existe el archivo: {path}")
    try:
        im = Image.open(path)
        im.load()
    except Exception as e:
        die(f"no se puede abrir como imagen: {path} ({e})")
    try:
        im = ImageOps.exif_transpose(im)
    except Exception:
        pass
    return im


def to_rgb(im, bg=(255, 255, 255)):
    if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
        im = im.convert("RGBA")
        base = Image.new("RGB", im.size, bg)
        base.paste(im, mask=im.split()[-1])
        return base
    if im.mode != "RGB":
        return im.convert("RGB")
    return im


def save_jpg(im, out, q):
    d = os.path.dirname(os.path.abspath(out))
    os.makedirs(d, exist_ok=True)
    im = to_rgb(im)
    try:
        im.save(out, "JPEG", quality=q, optimize=True, progressive=True, subsampling="4:2:0")
    except Exception as e:
        die(f"no se pudo guardar {out} ({e})")
    print(f"OK {out}  {im.width}x{im.height}  {kb(os.path.getsize(out))}")


def cmd_fit(a):
    im = load(a.entrada)
    w, h = im.size
    long_side = max(w, h)
    if long_side > a.max:
        s = a.max / long_side
        im = im.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS)
    save_jpg(im, a.salida, a.q)


def cmd_crop(a):
    if a.w <= 0 or a.h <= 0:
        die("--w y --h deben ser positivos")
    im = load(a.entrada)
    w, h = im.size
    s = max(a.w / w, a.h / h)
    nw, nh = max(a.w, round(w * s)), max(a.h, round(h * s))
    im = im.resize((nw, nh), Image.LANCZOS)
    dx, dy = nw - a.w, nh - a.h
    g = a.gravity
    x = 0 if g == "left" else dx if g == "right" else dx // 2
    y = 0 if g == "top" else dy if g == "bottom" else dy // 2
    im = im.crop((x, y, x + a.w, y + a.h))
    if s > 1.0:
        print(f"AVISO: la imagen original ({w}x{h}) es más pequeña que el recorte; se ha ampliado x{s:.2f}")
    save_jpg(im, a.salida, a.q)


def get_font(size):
    for name in ("arial.ttf", "segoeui.ttf", "DejaVuSans.ttf", "LiberationSans-Regular.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except Exception:
            continue
    try:
        return ImageFont.load_default(size=size)
    except Exception:
        return ImageFont.load_default()


def fit_text(draw, text, font, maxw):
    if draw.textlength(text, font=font) <= maxw:
        return text
    base, ext = os.path.splitext(text)
    while base and draw.textlength(base + "…" + ext, font=font) > maxw:
        base = base[:-1]
    return base + "…" + ext


def cmd_contact(a):
    if not os.path.isdir(a.dir):
        die(f"no existe la carpeta: {a.dir}")
    files = sorted(
        f for f in os.listdir(a.dir)
        if os.path.splitext(f)[1].lower() in EXTS and os.path.isfile(os.path.join(a.dir, f))
    )
    if not files:
        die(f"no hay imágenes en {a.dir}")
    per = 30
    cols, t = max(1, a.cols), max(60, a.thumb)
    pad, label = 8, 22
    font = get_font(13)
    pages = [files[i:i + per] for i in range(0, len(files), per)]
    root, ext = os.path.splitext(a.salida)
    if not ext:
        ext = ".jpg"
    outs = []
    for pi, chunk in enumerate(pages, 1):
        rows = math.ceil(len(chunk) / cols)
        W = cols * (t + pad) + pad
        H = rows * (t + label + pad) + pad
        sheet = Image.new("RGB", (W, H), (34, 34, 34))
        dr = ImageDraw.Draw(sheet)
        for i, f in enumerate(chunk):
            r, c = divmod(i, cols)
            x0 = pad + c * (t + pad)
            y0 = pad + r * (t + label + pad)
            p = os.path.join(a.dir, f)
            try:
                im = Image.open(p)
                im.load()
                im = to_rgb(ImageOps.exif_transpose(im), (60, 60, 60))
                ow, oh = im.size
                im.thumbnail((t, t), Image.LANCZOS)
                sheet.paste(im, (x0 + (t - im.width) // 2, y0 + (t - im.height) // 2))
                txt = f"{f}  {ow}x{oh}"
                if dr.textlength(txt, font=font) > t:
                    txt = f
            except Exception:
                dr.rectangle((x0, y0, x0 + t, y0 + t), outline=(200, 60, 60))
                txt = f + " (ilegible)"
            dr.text((x0, y0 + t + 4), fit_text(dr, txt, font, t), fill=(235, 235, 235), font=font)
        out = a.salida if len(pages) == 1 else f"{root}-{pi}{ext}"
        save_jpg(sheet, out, 82)
        outs.append(out)
    print(f"{len(files)} imágenes en {len(outs)} hoja(s)")


def cmd_info(a):
    bad = 0
    for p in a.entrada:
        if not os.path.isfile(p):
            print(f"ERROR: no existe {p}", file=sys.stderr)
            bad += 1
            continue
        try:
            with Image.open(p) as im:
                fmt = im.format
                ow, oh = im.size
                try:
                    im2 = ImageOps.exif_transpose(im)
                    w, h = im2.size
                except Exception:
                    w, h = ow, oh
            rot = "" if (w, h) == (ow, oh) else f" (EXIF girada; en bruto {ow}x{oh})"
            print(f"{p}  {w}x{h}{rot}  {fmt}  {kb(os.path.getsize(p))}")
        except Exception as e:
            print(f"ERROR: {p} no es una imagen legible ({e})", file=sys.stderr)
            bad += 1
    if bad:
        sys.exit(1)


def main():
    ap = argparse.ArgumentParser(
        prog="img.py",
        description="Redimensionar, recortar, hoja de contactos e info de imágenes.",
        epilog="Ejemplos:" + __doc__.split("Ejemplos:")[1],
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    sub = ap.add_subparsers(dest="cmd", metavar="{fit,crop,contact,info}")
    sub.required = True

    p = sub.add_parser("fit", help="redimensiona el lado largo a --max y guarda JPEG progresivo")
    p.add_argument("entrada")
    p.add_argument("salida")
    p.add_argument("--max", type=int, default=1400, help="lado largo máximo en px (por defecto 1400)")
    p.add_argument("--q", type=int, default=78, help="calidad JPEG 1-95 (por defecto 78)")
    p.set_defaults(fn=cmd_fit)

    p = sub.add_parser("crop", help="recorte tipo cover a WxH")
    p.add_argument("entrada")
    p.add_argument("salida")
    p.add_argument("--w", type=int, required=True)
    p.add_argument("--h", type=int, required=True)
    p.add_argument("--gravity", choices=["center", "top", "bottom", "left", "right"], default="center")
    p.add_argument("--q", type=int, default=78)
    p.set_defaults(fn=cmd_crop)

    p = sub.add_parser("contact", help="hoja(s) de contactos de una carpeta (30 fotos por hoja)")
    p.add_argument("dir")
    p.add_argument("salida")
    p.add_argument("--cols", type=int, default=5)
    p.add_argument("--thumb", type=int, default=260, help="lado de la miniatura en px")
    p.set_defaults(fn=cmd_contact)

    p = sub.add_parser("info", help="tamaño y peso")
    p.add_argument("entrada", nargs="+")
    p.set_defaults(fn=cmd_info)

    a = ap.parse_args()
    if hasattr(a, "q") and not (1 <= a.q <= 95):
        die("--q debe estar entre 1 y 95")
    if hasattr(a, "max") and a.max <= 0:
        die("--max debe ser positivo")
    a.fn(a)


if __name__ == "__main__":
    main()
