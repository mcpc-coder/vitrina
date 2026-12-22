"""Turnos para el navegador de pruebas. Lo usan solas qa.py, humo.py, mono.py, mirar.py, entregar.py, web.py y gmaps.py.

Para tus propias pruebas con Playwright:
    python tools/turno.py [--solo] [--min 6] -- python mi_prueba.py argumentos
Espera su turno por orden de llegada, ejecuta, y corta el programa si pasa de --min minutos.
--solo: nadie más a la vez todo el rato; si hay más de dos esperando no se concede y entra como las demás.
Hasta cuatro navegadores a la vez (MAXIMO = 4).
Si se sube MAXIMO: caben dos si queda 1 GB libre, tres si quedan 1,35 GB, cuatro si quedan 1,65 GB y cinco si quedan 2,4 GB.
Para medir fluidez basta con quedarse a solas mientras se mide: with turno.a_solas(): … (es lo que hace qa.py).
    python tools/turno.py --ver      quién está dentro y quién espera
"""
import atexit
import contextlib
import ctypes
import os
import subprocess
import sys
import threading
import time
from pathlib import Path

COLA = Path(__file__).resolve().parent.parent / "_turnos"
K = ctypes.windll.kernel32
MAXIMO = 4  # navegadores de pruebas a la vez, entre todas las conversaciones
_mio = None


def _vivo(pid):
    h = K.OpenProcess(0x1000, False, int(pid))
    if not h:
        return False
    c = ctypes.c_ulong()
    K.GetExitCodeProcess(h, ctypes.byref(c))
    K.CloseHandle(h)
    return c.value == 259


def _libre_mb():
    class M(ctypes.Structure):
        _fields_ = [("l", ctypes.c_ulong), ("c", ctypes.c_ulong)] + [(x, ctypes.c_ulonglong) for x in "abdefgh"]
    m = M()
    m.l = ctypes.sizeof(M)
    K.GlobalMemoryStatusEx(ctypes.byref(m))
    return m.b // 2**20


def _lista():
    """(archivo, pid, solo, dentro) por orden de llegada, quitando los de procesos muertos."""
    r = []
    for f in sorted(COLA.glob("*.t")):
        try:
            _, pid, tipo, est, *_ = f.name[:-2].split("_")
        except ValueError:
            continue
        if not _vivo(pid):
            f.unlink(missing_ok=True)
            continue
        r.append((f, int(pid), tipo if tipo != "par" else "", est == "on"))
    return r


class _Cerrojo:
    def __enter__(self):
        self.d = COLA / "cerrojo"
        while True:
            try:
                self.d.mkdir()
                return self
            except OSError:
                try:
                    if time.time() - self.d.stat().st_mtime > 10:
                        self.d.rmdir()
                except OSError:
                    pass
                time.sleep(0.1)

    def __exit__(self, *_):
        try:
            self.d.rmdir()
        except OSError:
            pass


def salir():
    global _mio
    if _mio:
        Path(_mio).unlink(missing_ok=True)
        _mio = None


def entrar(solo=False, minutos=15, nombre=None, cortar=True):
    """Bloquea hasta que toca. Repetirlo en el mismo programa, o dentro de otro que ya tiene turno, no hace nada."""
    global _mio
    if _mio or os.environ.get("TURNO_DENTRO"):
        return
    COLA.mkdir(exist_ok=True)
    nombre = "".join(c for c in (nombre or Path(sys.argv[0]).stem) if c.isalnum() or c == "-")[:24]
    base = f"{time.time_ns():020d}_{os.getpid()}_{'solo' if solo else 'par'}"
    f = COLA / f"{base}_off_{nombre}.t"
    f.write_text("")
    _mio = str(f)
    atexit.register(salir)
    t0 = time.time()
    while True:
        with _Cerrojo():
            L = _lista()
            dentro = [x for x in L if x[3]]
            espera = [x for x in L if not x[3]]
            if espera and espera[0][1] == os.getpid():
                libre = _libre_mb()
                n = len(dentro)
                if solo:
                    ok = not dentro
                else:
                    ok = not n or (n < MAXIMO and not any(x[2] for x in dentro) and (n < 2 and libre > 1000 or n < 3 and libre > 1350 or n < 4 and libre > 1650 or n < 5 and libre > 2400))
                if ok and (libre > 900 or time.time() - t0 > 300):
                    g = COLA / f"{base}_on_{nombre}.t"
                    f.rename(g)
                    _mio = str(g)
                    break
        time.sleep(1)
    os.environ["TURNO_DENTRO"] = _mio   # lo heredan los programas de dentro: comparten este turno
    e = time.time() - t0
    if e > 3:
        print(f"[turno] {nombre}: he esperado {e:.0f} s", flush=True)
    if cortar:
        def tope():
            time.sleep(minutos * 60)
            print(f"[turno] {nombre}: {minutos} min y no acaba; lo corto para no bloquear a las demás", flush=True)
            salir()
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(os.getpid())], capture_output=True)
        threading.Thread(target=tope, daemon=True).start()


def _tipo(f, t):
    """Cambia el tipo de un turno (par / quiere / solo) sin perder el sitio."""
    v = f.name.split("_")
    v[2] = t
    g = f.with_name("_".join(v))
    f.rename(g)
    return g


@contextlib.contextmanager
def a_solas(tope=150):
    """Dentro de un turno: espera a que los demás acaben (o estén parados esperando lo mismo), mide, y deja seguir.
    Mientras alguien lo pide no entra nadie nuevo. Si pasan `tope` segundos, mide igual."""
    f = Path(_mio or os.environ.get("TURNO_DENTRO") or "nada")   # el mío o el del programa que me ha lanzado
    if not f.is_file():
        yield False
        return
    t0 = time.time()
    with _Cerrojo():
        f = _tipo(f, "quiere")
    solo = False
    while True:
        with _Cerrojo():
            otros = [x for x in _lista() if x[3] and x[0].name != f.name]
            antes = [x for x in otros if x[2] == "quiere" and x[0].name < f.name]
            solo = all(x[2] == "quiere" for x in otros) and not antes
            if solo or (time.time() - t0 > tope and not any(x[2] == "solo" for x in otros)):
                f = _tipo(f, "solo")
                break
        time.sleep(0.5)
    try:
        yield solo
    finally:
        with _Cerrojo():
            _tipo(f, "par")


def main():
    a = sys.argv[1:]
    if a[:1] == ["--ver"]:
        for f, pid, solo, on in _lista():
            print("DENTRO" if on else "espera", pid, solo, f.name.split("_")[-1][:-2], f"{(time.time_ns() - int(f.name[:20])) / 6e10:.1f} min")
        print("libre", _libre_mb(), "MB")
        return 0
    if "--" not in a:
        print(__doc__)
        return 2
    i = a.index("--")
    op, cmd = a[:i], a[i + 1:]
    m = float(op[op.index("--min") + 1]) if "--min" in op else 6
    n = next((Path(x).stem for x in cmd if x.endswith((".py", ".js"))), cmd[0])
    solo = "--solo" in op
    if solo and sum(1 for x in _lista() if not x[3]) > 2:
        solo = False
        print(f"[turno] {n}: hay cola, así que entra sin quedarse a solas. La fluidez la mide qa.py, que sí se queda a solas; no la compares con esta.", flush=True)
    entrar(solo=solo, nombre=n, cortar=False)
    p = subprocess.Popen(cmd, env={**os.environ, "PYTHONUNBUFFERED": "1"})
    try:
        return p.wait(m * 60)
    except subprocess.TimeoutExpired:
        print(f"[turno] {n}: más de {m:g} min; lo corto para no bloquear a las demás", flush=True)
        subprocess.run(["taskkill", "/T", "/F", "/PID", str(p.pid)], capture_output=True)
        return 124


if __name__ == "__main__":
    sys.exit(main())
