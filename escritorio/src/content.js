// Apartado «Contenido»: perfil de Instagram para presentarse y publicaciones de prueba.
// Las imágenes se generan aquí mismo a partir de las webs reales (capturas al día).
const { BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const SEED = {
  profile: { name: 'Tu nombre · webs', handle: 'tu_usuario', bio: 'Webs para negocios de tu zona.\nEncargos por privado', why: 'Es un ejemplo: pulsa «Editar perfil» y pon tu nombre, tu usuario y tu biografía.', alternatives: [] },
  posts: [
    {
      id: 'presentacion',
      template: 'manifiesto',
      title: 'Presentación',
      caption: 'Hago webs para negocios de la zona.\n\nSi tienes un negocio y quieres una, escríbeme por privado.\n\n#diseñoweb #webdesign #desarrolloweb',
    },
  ],
};

const MOVIL = {
  width: 375,
  height: 812,
  deviceScaleFactor: 3,
  ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

class Content {
  constructor(lib, urlFor) {
    this.lib = lib;
    this.urlFor = urlFor;
    this.dir = path.join(lib.root, 'contenido');
    this.shotsDir = path.join(this.dir, 'capturas');
    fs.mkdirSync(this.shotsDir, { recursive: true });
    this.busy = null;
  }
  ensure() {
    const d = this.lib.data;
    if (!d.content) d.content = JSON.parse(JSON.stringify(SEED));
    return d.content;
  }
  imgPath(id) {
    return path.join(this.dir, id + '.png');
  }
  vidPath(id) {
    return path.join(this.dir, id + '.mp4');
  }
  stamp(file) {
    try {
      return Math.round(fs.statSync(file).mtimeMs);
    } catch {
      return 0;
    }
  }
  snapshot() {
    const c = this.ensure();
    return {
      ...c,
      dir: this.dir,
      rendering: !!this.busy,
      avatar: this.stamp(this.imgPath('perfil')),
      posts: c.posts.map((p) => ({ ...p, img: this.stamp(this.imgPath(p.id)), vid: p.video ? this.stamp(this.vidPath(p.id)) : 0 })),
    };
  }
  missing() {
    const c = this.ensure();
    return !this.stamp(this.imgPath('perfil')) || c.posts.some((p) => !p.video && !this.stamp(this.imgPath(p.id)));
  }

  // Captura una web en escritorio (1440×900) o móvil (375×812 a 3×) con su emulación táctil.
  async shoot(webId, mode, query) {
    const movil = mode === 'movil';
    const w = new BrowserWindow({
      show: false,
      width: movil ? MOVIL.width : 1440,
      height: movil ? MOVIL.height : 900,
      webPreferences: { offscreen: true, partition: 'vitrina-contenido', backgroundThrottling: false },
    });
    try {
      w.webContents.setAudioMuted(true);
      w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      // Primero una página vacía: sin página cargada, las órdenes de emulación no responden.
      await w.loadURL('about:blank');
      const dbg = w.webContents.debugger;
      dbg.attach('1.3');
      const cmd = (m, p = {}) =>
        Promise.race([dbg.sendCommand(m, p), wait(15000).then(() => Promise.reject(new Error('sin respuesta: ' + m)))]);
      if (movil) {
        await cmd('Emulation.setDeviceMetricsOverride', { width: MOVIL.width, height: MOVIL.height, deviceScaleFactor: 1, mobile: true });
        await cmd('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
        await cmd('Emulation.setUserAgentOverride', { userAgent: MOVIL.ua, platform: 'Android' });
      } else {
        // Tamaño fijo aunque la pantalla sea más baja (Windows recorta la ventana al alto de la pantalla).
        await cmd('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      }
      await Promise.race([w.loadURL(this.urlFor(webId, query)), wait(20000)]);
      await wait(movil ? 9000 : 7000);
      const vp = movil ? { width: MOVIL.width, height: MOVIL.height, scale: 3 } : { width: 1440, height: 900, scale: 1 };
      const r = await cmd('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, ...vp } });
      fs.writeFileSync(path.join(this.shotsDir, `${webId}-${mode}.png`), Buffer.from(r.data, 'base64'));
    } finally {
      if (!w.isDestroyed()) w.destroy();
    }
  }

  // Pinta una plantilla (perfil o publicación) a PNG con su tamaño exacto.
  async paint(id, template, data, size) {
    const w = new BrowserWindow({
      show: false,
      width: size.width,
      height: size.height,
      useContentSize: true,
      webPreferences: { offscreen: true, partition: 'vitrina-plantillas' },
    });
    try {
      await w.loadFile(path.join(__dirname, 'content', 'post.html'));
      const dbg = w.webContents.debugger;
      dbg.attach('1.3');
      const cmd = (m, p = {}) =>
        Promise.race([dbg.sendCommand(m, p), wait(15000).then(() => Promise.reject(new Error('sin respuesta: ' + m)))]);
      // El lienzo mide lo que tiene que medir aunque la pantalla sea más baja que 1350 px.
      await cmd('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: 1, mobile: false });
      await w.webContents.executeJavaScript(`window.pintar(${JSON.stringify({ template, ...data })})`);
      await wait(400);
      const r = await cmd('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: 1 } });
      fs.writeFileSync(this.imgPath(id), Buffer.from(r.data, 'base64'));
    } finally {
      if (!w.isDestroyed()) w.destroy();
    }
  }

  async render(opts = {}) {
    // Si llega otro encargo mientras se pinta, se vuelve a pintar al terminar (con los datos nuevos).
    if (this.busy) {
      this.again = { reshoot: !!(opts.reshoot || (this.again && this.again.reshoot)), onChange: opts.onChange };
      return this.busy.then(() => this.queued);
    }
    const { reshoot = false, onChange } = opts;
    this.busy = (async () => {
      onChange && onChange();
      const c = this.ensure();
      // La publicación enseña las tres primeras webs de la biblioteca.
      const webs = this.lib.data.projects.slice(0, 3);
      for (const [webId, mode, q] of webs.map((p) => [p.id, 'escritorio', p.captureQuery || ''])) {
        const f = path.join(this.shotsDir, `${webId}-${mode}.png`);
        if (!reshoot && fs.existsSync(f)) continue;
        if (!fs.existsSync(path.join(this.lib.webDir(webId), 'index.html'))) continue;
        try {
          await this.shoot(webId, mode, q);
        } catch (e) {
          console.error('captura', webId, mode, e);
        }
      }
      const shot = (webId, mode) => {
        const f = path.join(this.shotsDir, `${webId}-${mode}.png`);
        return fs.existsSync(f) ? pathToFileURL(f).href + '?v=' + this.stamp(f) : '';
      };
      const fontsUrl = pathToFileURL(path.join(__dirname, 'renderer', 'fonts')).href;
      const common = { handle: c.profile.handle, fonts: fontsUrl };
      await this.paint('perfil', 'perfil', common, { width: 1080, height: 1080 });
      onChange && onChange();
      for (const p of c.posts) {
        // Los vídeos ya traen su archivo y su portada: no se pintan.
        if (p.video) continue;
        const data = {
          ...common,
          webs: webs.map((w) => ({ nombre: w.name, img: shot(w.id, 'escritorio') })).filter((w) => w.img),
        };
        await this.paint(p.id, p.template, data, { width: 1080, height: 1350 });
        onChange && onChange();
      }
    })().finally(() => {
      this.busy = null;
      const next = this.again;
      this.again = null;
      this.queued = next ? this.render(next) : null;
      onChange && onChange();
    });
    return this.busy;
  }
}

module.exports = { Content };
