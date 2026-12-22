"""Comprueba que VITRINA de escritorio arranca desde el código, siempre con datos de prueba."""
import json, os, shutil, subprocess, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

RAIZ = Path(__file__).resolve().parents[2]
P = RAIZ / '.pruebas'
datos, desc = P / 'datos-escritorio', P / 'descargas'
shutil.rmtree(datos, ignore_errors=True)
env = {**os.environ, 'VITRINA_DATA': str(datos), 'VITRINA_BUZON': str(P / 'buzon'), 'VITRINA_DESCARGAS': str(desc), 'VITRINA_TEST': '1', 'VITRINA_CDP': '9377'}
env.pop('ELECTRON_RUN_AS_NODE', None)
exe = RAIZ / 'escritorio/node_modules/electron/dist/electron.exe'
proc = subprocess.Popen([str(exe), '.'], cwd=RAIZ / 'escritorio', env=env)
ok = False
try:
    with sync_playwright() as pw:
        for _ in range(40):
            try:
                nav = pw.chromium.connect_over_cdp('http://127.0.0.1:9377')
                break
            except Exception:
                time.sleep(0.5)
        pag = None
        for _ in range(40):
            pag = next((p for c in nav.contexts for p in c.pages if 'index.html' in p.url), None)
            if pag:
                break
            time.sleep(0.25)
        fallos = []
        pag.on('pageerror', lambda e: fallos.append(str(e)))
        pag.wait_for_selector('.app.lista, .lista .app', timeout=15000)
        time.sleep(3)
        for v in ('hoy', 'webs', 'estadisticas', 'zonas', 'mejoras', 'ideas', 'contenido'):
            pag.click(f'.nav-item[data-view="{v}"]')
            time.sleep(0.5)
        estado = pag.evaluate("window.vitrina.call('state').then(s=>({webs:s.projects.map(p=>p.name),pros:(s.prospectos.prospectos||s.prospectos||[]).length}))")
        print(json.dumps(estado, ensure_ascii=False), 'errores:', fallos)
        ok = len(estado['webs']) == 3 and not fallos
        (P / 'capturas').mkdir(exist_ok=True)
        pag.click('.nav-item[data-view="hoy"]')
        time.sleep(1.5)
        pag.screenshot(path=str(P / 'capturas/escritorio.png'))
        nav.close()
finally:
    subprocess.run(['taskkill', '/PID', str(proc.pid), '/T', '/F'], capture_output=True)
print('ESCRITORIO', 'BIEN' if ok else 'MAL')
sys.exit(0 if ok else 1)
