// Monta la app del móvil en «publicado/»: junta los archivos del escritorio (tal cual) con los del móvil.
// Uso: node movil/montar.mjs
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = join(aqui, '..');
const esc = join(raiz, 'escritorio/src');
const mov = join(aqui, 'src');
const sale = join(raiz, 'publicado');
const lee = (...p) => readFileSync(join(...p), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');

rmSync(sale, { recursive: true, force: true });
mkdirSync(sale, { recursive: true });

// Pantallas del escritorio
for (const f of readdirSync(join(esc, 'renderer')).filter((n) => /\.(js|css)$/.test(n))) writeFileSync(join(sale, f), lee(esc, 'renderer', f));
cpSync(join(esc, 'renderer/fonts'), join(sale, 'fonts'), { recursive: true });

// Datos: los módulos del escritorio, envueltos para que se carguen en el navegador
const modulos = ['ventas', 'estado', 'library', 'buzon', 'mejoras', 'aprendizaje', 'limpia', 'sincro'].map((m) => `Modulos[${JSON.stringify(m)}] = function (module, exports, require, Buffer) {\n${lee(esc, m + '.js')}\n};`);
writeFileSync(join(sale, 'nucleo.js'), [lee(mov, 'zip.js'), lee(mov, 'disco.js'), ...modulos, lee(mov, 'puerta.js')].join('\n;\n'));

// Lo propio del móvil
for (const f of ['index.html', 'movil.css', 'movil.js', 'visor.html', 'visor.js', 'manifest.webmanifest']) writeFileSync(join(sale, f), lee(mov, f));
cpSync(join(mov, 'iconos'), join(sale, 'iconos'), { recursive: true });
writeFileSync(join(sale, '.nojekyll'), '');

// Lo que se guarda para funcionar sin internet, con una versión que cambia si cambia cualquier archivo
const todos = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? todos(join(d, n)) : [join(d, n)]));
const lista = todos(sale).filter((f) => !/\.nojekyll$|\.txt$/.test(f)).sort();
const h = createHash('sha1');
for (const f of lista) h.update(relative(sale, f)).update(readFileSync(f));
h.update(lee(mov, 'sw.js'));
const version = h.digest('hex').slice(0, 10);
writeFileSync(join(sale, 'sw.js'), lee(mov, 'sw.js').replace('__VERSION__', version).replace('__LISTA__', JSON.stringify(lista.map((f) => relative(sale, f).replace(/\\/g, '/')))));
console.log(`publicado/ listo · versión ${version} · ${lista.length} archivos`);
