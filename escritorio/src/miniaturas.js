// Miniaturas de las portadas (448 px de ancho): lo justo para las fichas y para las placas 3D.
// La portada grande (800 px) solo se lee para la pieza que está en primer plano.
const fs = require('fs');
const path = require('path');

const { Taller, pesoDe } = require('./texturas');

const ANCHO = 448;
// Texturas de las placas 3D, ya comprimidas: la de todas y la de las que están en primer plano.
const TEXTURAS = { t1: [256, 160], t2: [800, 500] };

class Miniaturas {
  // portada(id) → ruta de la portada grande; imagen = nativeImage de Electron; onHecha() avisa de que hay nuevas.
  constructor({ dir, portada, imagen, onHecha = () => {}, taller = new Taller() }) {
    Object.assign(this, { dir, portada, imagen, onHecha, taller, haciendo: new Map() });
    fs.mkdirSync(dir, { recursive: true });
    this.hay = new Map(); // id → sello de la portada de la que salió
    this.cola = [];
    this.timer = null;
    this.fallos = new Map();
    const todo = fs.readdirSync(dir);
    for (const n of todo) {
      const m = n.match(/^(.+)-(\d+)\.jpg$/);
      if (!m) continue;
      const antes = this.hay.get(m[1]);
      if (antes && antes >= +m[2]) this.borra(m[1], +m[2]);
      else {
        if (antes) this.borra(m[1], antes);
        this.hay.set(m[1], +m[2]);
      }
    }
    // Texturas que se quedaron sin su miniatura.
    for (const n of todo) {
      const m = n.match(/^(.+)-(\d+)\.t[12]$/);
      if (m && this.hay.get(m[1]) !== +m[2]) fs.rm(path.join(dir, n), { force: true }, () => {});
    }
  }
  ruta(id, sello, ext = 'jpg') {
    return path.join(this.dir, `${id}-${sello}.${ext}`);
  }
  borra(id, sello) {
    for (const ext of ['jpg', 't1', 't2']) fs.rm(this.ruta(id, sello, ext), { force: true }, () => {});
  }
  // Sello de la miniatura al día de una web (0 si aún no está). Si falta, la pone en la cola.
  de(id, sello) {
    if (!sello) return 0;
    if (this.hay.get(id) === sello) return sello;
    if (!this.cola.some((x) => x.id === id) && (this.fallos.get(id) || 0) < 3) this.cola.push({ id, sello });
    this.sigue();
    return this.hay.get(id) || 0; // mientras tanto sirve la anterior
  }
  sigue() {
    if (this.timer || !this.cola.length) return;
    // De una en una y con aire entre medias: encoger una imagen para el programa unos milisegundos.
    this.timer = setTimeout(() => {
      this.timer = null;
      const { id, sello } = this.cola.shift();
      try {
        this.hacer(id, sello);
      } catch (e) {
        this.fallos.set(id, (this.fallos.get(id) || 0) + 1);
        console.error('miniatura', id, e.message);
      }
      if (this.cola.length) {
        if (this.cola.length % 24 === 0) this.onHecha();
        this.sigue();
      } else this.onHecha();
    }, 14);
  }
  hacer(id, sello) {
    const img = this.imagen.createFromPath(this.portada(id));
    if (img.isEmpty()) throw new Error('portada vacía');
    const buf = img.resize({ width: ANCHO, quality: 'best' }).toJPEG(80);
    const f = this.ruta(id, sello);
    fs.writeFileSync(f + '.tmp', buf);
    fs.renameSync(f + '.tmp', f);
    const antes = this.hay.get(id);
    this.hay.set(id, sello);
    if (antes && antes !== sello) this.borra(id, antes);
  }
  async datos(id) {
    const sello = this.hay.get(id);
    if (!sello) return null;
    return fs.promises.readFile(this.ruta(id, sello)).catch(() => null);
  }
  // La textura 3D de una web, lista para la gráfica. Si no está hecha, se hace y se guarda. null si no se puede.
  async textura(id, que = 't1') {
    const sello = this.hay.get(id);
    if (!sello || !TEXTURAS[que]) return null;
    const [w, h] = TEXTURAS[que];
    const f = this.ruta(id, sello, que);
    const b = await fs.promises.readFile(f).catch(() => null);
    if (b && b.length === pesoDe(w, h)) return b;
    if (!this.haciendo.has(f))
      this.haciendo.set(
        f,
        (async () => {
          const img = this.imagen.createFromPath(this.portada(id));
          if (img.isEmpty()) return null;
          const t = await this.taller.comprimir(img.resize({ width: w, height: h, quality: 'best' }).toBitmap({ scaleFactor: 1 }), w, h);
          if (this.hay.get(id) === sello) {
            await fs.promises.writeFile(f + '.tmp', t);
            await fs.promises.rename(f + '.tmp', f);
          }
          return t;
        })()
          .catch((e) => (console.error('textura', id, e.message), null))
          .finally(() => this.haciendo.delete(f))
      );
    return this.haciendo.get(f);
  }
  // Las que falten, de una en una y sin prisa, para que estén hechas cuando se abra el muro.
  async adelantar(sigue = () => true) {
    for (const id of [...this.hay.keys()]) {
      if (!sigue()) return;
      if (fs.existsSync(this.ruta(id, this.hay.get(id), 't1'))) continue;
      await this.textura(id);
    }
  }
  quita(id) {
    const s = this.hay.get(id);
    if (s) this.borra(id, s);
    this.hay.delete(id);
    this.cola = this.cola.filter((x) => x.id !== id);
  }
}

module.exports = { Miniaturas, ANCHO };
