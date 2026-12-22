# -*- coding: utf-8 -*-
"""Captura asentada de una web entregada: python mirar.py <slug> <y> [ancho alto] -> qa-final/<slug>-y<y>.jpg
Hace scroll poco a poco hasta y, espera 2 s y captura (para distinguir un fallo real de una animación a medias)."""
import sys, os
from playwright.sync_api import sync_playwright
T = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUZON = os.path.dirname(os.path.dirname(T))
slug, y = sys.argv[1], int(sys.argv[2])
w, h = (int(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (390, 844)
out = os.path.join(T, "qa-final", "%s-y%d-%d.jpg" % (slug, y, w))
with sync_playwright() as pw:
    __import__("turno").entrar(minutos=6)  # cola del navegador: tools/turno.py
    br = pw.chromium.launch()
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=1, is_mobile=w < 700, has_touch=w < 700, locale="es-ES", timezone_id="Europe/Madrid")
    pg = ctx.new_page()
    pg.goto("file:///" + os.path.join(BUZON, slug, "index.html").replace("\\", "/"), wait_until="load")
    pg.wait_for_timeout(800)
    for yy in range(0, y + 1, 300):
        pg.evaluate("y => scrollTo(0, y)", yy)
        pg.wait_for_timeout(120)
    pg.evaluate("y => scrollTo(0, y)", y)
    pg.wait_for_timeout(2200)
    pg.screenshot(path=out, type="jpeg", quality=75)
    br.close()
print(out)
