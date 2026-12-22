"""Empaqueta vitrina-app/app en dist/app.asar (formato asar de Electron, con integridad por archivo).

Uso:  python pack.py            → dist/app.asar
      python pack.py <origen> <destino.asar>
"""
import hashlib, json, os, struct, sys

AQUI = os.path.dirname(os.path.abspath(__file__))
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(AQUI, 'app')
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(AQUI, 'dist', 'app.asar')
BLOQUE = 4 * 1024 * 1024
SALTAR = {'.DS_Store', 'Thumbs.db', 'desktop.ini'}


def integridad(data):
    bloques = [hashlib.sha256(data[i:i + BLOQUE]).hexdigest() for i in range(0, len(data), BLOQUE)] or [hashlib.sha256(b'').hexdigest()]
    return {'algorithm': 'SHA256', 'hash': hashlib.sha256(data).hexdigest(), 'blockSize': BLOQUE, 'blocks': bloques}


def main():
    cuerpo = bytearray()
    total = 0

    def carpeta(ruta):
        nonlocal total
        nodo = {'files': {}}
        for nombre in sorted(os.listdir(ruta)):
            if nombre in SALTAR or nombre.endswith(('.bak', '.tmp')):
                continue
            p = os.path.join(ruta, nombre)
            if os.path.isdir(p):
                nodo['files'][nombre] = carpeta(p)
            else:
                with open(p, 'rb') as f:
                    data = f.read()
                nodo['files'][nombre] = {'size': len(data), 'offset': str(len(cuerpo)), 'integrity': integridad(data)}
                cuerpo.extend(data)
                total += 1
        return nodo

    cabecera = json.dumps(carpeta(SRC), separators=(',', ':'), ensure_ascii=False).encode('utf-8')
    relleno = (4 - len(cabecera) % 4) % 4
    alineado = len(cabecera) + relleno
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    tmp = OUT + '.tmp'
    with open(tmp, 'wb') as f:
        f.write(struct.pack('<II', 4, 8 + alineado))
        f.write(struct.pack('<II', 4 + alineado, len(cabecera)))
        f.write(cabecera + b'\0' * relleno)
        f.write(cuerpo)
    os.replace(tmp, OUT)
    print(f'{OUT}: {total} archivos, {os.path.getsize(OUT)} bytes')


if __name__ == '__main__':
    main()
