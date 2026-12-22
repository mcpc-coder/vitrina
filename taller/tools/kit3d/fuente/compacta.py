"""compacta.py · fuente/kit3d.js (se lee y se toca) → ../kit3d.js (la que va en las webs): quita comentarios y espacios y acorta nombres internos.
    python tools/kit3d/fuente/compacta.py        después de cualquier cambio en la fuente"""
import re, sys, gzip, collections, itertools, subprocess
from pathlib import Path
A = Path(__file__).resolve().parent
t = (A / 'kit3d.js').read_text(encoding='utf8')
T = re.compile(r"(?P<com>/\*.*?\*/|//[^\n]*)|(?P<str>'(?:\\.|[^'\\])*'|\"(?:\\.|[^\"\\])*\")|(?P<reg>(?<=[(,=:?] )/(?![*/ ])(?:\\.|[^/\\\n])+/[gimsuy]*|(?<=\()/(?![*/ ])(?:\\.|[^/\\\n])+/[gimsuy]*)|(?P<num>(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?)|(?P<id>[A-Za-z_$][\w$]*)|(?P<esp>\s+)|(?P<op>.)", re.S)
tk = [(m.lastgroup, m.group()) for m in T.finditer(t)]
tk = [(k, v) for k, v in tk if k not in ('com', 'esp')]
# cadenas de GLSL contiguas
o = []
for k, v in tk:
    if k == 'str' and v[0] == "'" and len(o) > 1 and o[-1] == ('op', '+') and o[-2][0] == 'str' and o[-2][1][0] == "'": o.pop(); o[-1] = ('str', o[-1][1][:-1] + v[1:])
    else: o.append((k, v))
# constantes de WebGL por su número
GL = dict(TEXTURE_2D=3553, FRAMEBUFFER=36160, RENDERBUFFER=36161, READ_FRAMEBUFFER=36008, DRAW_FRAMEBUFFER=36009, COLOR_ATTACHMENT0=36064, DEPTH_ATTACHMENT=36096, RGBA16F=34842, RGBA=6408, RGBA8=32856, SRGB8_ALPHA8=35907, HALF_FLOAT=5131, UNSIGNED_BYTE=5121, UNSIGNED_INT=5125, FLOAT=5126, FLOAT_VEC2=35664, FLOAT_VEC3=35665, FLOAT_VEC4=35666, FLOAT_MAT4=35676, LINEAR=9729, NEAREST=9728, LINEAR_MIPMAP_LINEAR=9987, REPEAT=10497, CLAMP_TO_EDGE=33071, TEXTURE_MIN_FILTER=10241, TEXTURE_MAG_FILTER=10240, TEXTURE_WRAP_S=10242, TEXTURE_WRAP_T=10243, TEXTURE_COMPARE_MODE=34892, COMPARE_REF_TO_TEXTURE=34894, DEPTH_COMPONENT24=33190, DEPTH_COMPONENT=6402, DEPTH_TEST=2929, BLEND=3042, CULL_FACE=2884, FRONT=1028, BACK=1029, ONE=1, ONE_MINUS_SRC_ALPHA=771, FUNC_ADD=32774, MAX=32776, COLOR_BUFFER_BIT=16384, DEPTH_BUFFER_BIT=256, ARRAY_BUFFER=34962, ELEMENT_ARRAY_BUFFER=34963, STATIC_DRAW=35044, TRIANGLES=4, TRIANGLE_STRIP=5, POINTS=0, LEQUAL=515, POLYGON_OFFSET_FILL=32823, LINK_STATUS=35714, ACTIVE_UNIFORMS=35718, FRAGMENT_SHADER=35632, VERTEX_SHADER=35633, TEXTURE0=33984, MAX_SAMPLES=36183, NONE=0, UNPACK_FLIP_Y_WEBGL=37440)
i = 0; q = []
while i < len(o):
    if o[i][1] in ('g',) and i + 2 < len(o) and o[i + 1][1] == '.' and o[i + 2][1] in GL: q.append(('num', str(GL[o[i + 2][1]]))); i += 3; continue
    if i + 4 < len(o) and [x[1] for x in o[i:i + 4]] == ['T', '.', 'g', '.'] and o[i + 4][1] in GL: q.append(('num', str(GL[o[i + 4][1]]))); i += 5; continue
    q.append(o[i]); i += 1
o = q
# nombres internos: solo los que nunca son propiedad, clave ni atajo { a, b }
malos = set(); usos = collections.Counter(); nivel = []
for i, (k, v) in enumerate(o):
    if k != 'id': continue
    a = o[i - 1][1] if i else ''; b = o[i + 1][1] if i + 1 < len(o) else ''
    usos[v] += 1
    if a == '.' and not (i > 2 and o[i - 2][1] == '.'): malos.add(v)
    if b == ':' and a in '{,': malos.add(v)
    if a in '{,' and b in ',}':            # ¿atajo de objeto? busca la llave o el corchete que lo abre
        p = 0; j = i - 1
        while j >= 0:
            c = o[j][1]
            if o[j][0] == 'op':
                if c in ')]}': p += 1
                elif c in '([{':
                    if p == 0: break
                    p -= 1
            j -= 1
        if o[j][1] == '{': malos.add(v)
    if a in '{},;' and b == '(' : malos.add(v) if v in 'red cada mueve gira escala dobla une copia parte orienta pon paso ya n abre elige color enciende textura foto para get acerca'.split() else None
RES = set('W D Boolean abierta break case catch class const continue delete do else extends finally for function if in instanceof let new of return static super switch this throw try typeof var void while true false null undefined get set Array Object Math Map Set Float32Array Uint32Array Uint8Array Error ResizeObserver IntersectionObserver parseInt clearTimeout setTimeout window console String JSON constructor arguments name length Kit3D Infinity'.split())
todos = {v for k, v in o if k == 'id'}
cand = sorted((v for v in todos if v not in malos and v not in RES and len(v) > 2 and usos[v] * (len(v) - 2) > 2), key=lambda v: -usos[v] * len(v))
letras = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
libres = (a + b for a in letras for b in letras + '0123456789' if a + b not in todos and a + b not in ('do', 'if', 'in', 'of'))
M = dict(zip(cand, libres))
# propiedades internas (nadie de fuera las usa) y nombres dentro de los sombreadores
PROP = dict(zip('trozos desde hasta espera duenyo vacia ruido nuevoAO imagen escena hornea hecho talla todo lenta msel mapa mab giraAb_ prog vao0 luces arriba fin_ horneado'.split(), ('$' + c for c in letras)))
PROP = {k: v for k, v in PROP.items() if sum(1 for t in o if t[1] == k) > 1}
GLSL = dict(brillo='bri', difusa='dfs', huella='hu', tira='ti', octo='oc_', bulto='bu', firme='fm', fres='fr', tapa='tp', piso='pi', tomas='tm', som='so', lum='lu', ign='ig', foco='fo', vaso='va', tono='to', pasa='ps')
def sombra(v):                          # solo en los trozos de GLSL: los que llevan punto y coma o paréntesis y ningún espacio raro
    if not re.search(r"(uniform|float|vec[234]|void main|gl_|uCo|oC|brillo|al[*=]|n3\(|fbm\()", v): return v
    v = re.sub(r"\b(" + '|'.join(GLSL) + r")\b", lambda m: GLSL[m.group()], v)
    if 'smoothstep(' in v: v = re.sub(r"\bsmoothstep\(", 'SS(', v)
    return re.sub(r"(?<![\w.])0+(\.\d)", r"\1", v)
if '--mapa' in sys.argv: print(M)
s = ''; prev = ''
for i, (k, v) in enumerate(o):
    if k == 'id': v = {'const': 'let', 'true': '!0', 'false': '!1', 'undefined': 'void 0'}.get(v) or PROP.get(v) or M.get(v, v)
    elif k == 'num': v = re.sub(r'^0\.', '.', v)
    elif k == 'str': v = sombra(v)
    if s and (re.match(r'[\w$]', v[0]) and re.match(r'[\w$]', s[-1]) or v[0] == '.' and k == 'num' and s[-1].isdigit()): s += ' '
    if v == '}' and prev == ';': s = s[:-1]
    prev = v if k == 'op' else ''; s += v
s = s.replace("precision highp sampler2DShadow;", "precision highp sampler2DShadow;\\n#define SS smoothstep")
cab = "/* kit3d · piezas 3D de estudio en WebGL 2, sin librerías. Generado desde tools/kit3d/fuente: no se toca a mano. */\n"
(A.parent / 'kit3d.js').write_text(cab + s + '\n', encoding='utf8', newline='\n')
r = subprocess.run(['node', '--check', str(A.parent / 'kit3d.js')], capture_output=True, text=True)
print('kit3d.js', len((cab + s).encode()), 'bytes ·', len(gzip.compress((cab + s).encode())), 'con gzip ·', len(M), 'nombres acortados', '· sintaxis', 'bien' if not r.returncode else r.stderr[:600])
