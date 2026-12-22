// Cola de publicación: de una en una y solo versiones con visto bueno.
// Une la biblioteca (qué web, qué versión está aprobada) con cloudflare.js (wrangler).
const ventas = require('./ventas');
const { CfError } = require('./cloudflare');

const hostDe = (u) => {
  try {
    return new URL(String(u)).hostname.toLowerCase();
  } catch {
    return '';
  }
};
// Errores que harían fallar igual al resto de la cola: se para y se deja todo para después.
const PARAN = ['sin-herramienta', 'sin-node', 'node-viejo', 'sin-sesion', 'varias-cuentas', 'sin-subdominio', 'sin-conexion', 'limite'];

class Publicador {
  // o = { lib, cf, subdominio(): string, onSubdominio(sub), onChange(), onSynced(id), onPublicada(p, res, info), onError(p, error) }
  constructor(o) {
    this.o = o;
    this.lib = o.lib;
    this.cf = o.cf;
    this.cola = [];
    this.actual = null; // { id, child, cancelado }
    this.trabajos = {}; // id → { estado: 'cola' | 'publicando' | 'esperando' | 'error', paso, error: { tipo, msg, abrir }, at }
    this.corriendo = null;
  }

  cambio() {
    if (this.o.onChange) this.o.onChange();
  }
  set(id, t) {
    this.trabajos[id] = { ...t, at: Date.now() };
    this.cambio();
  }
  quitar(id) {
    if (this.trabajos[id]) {
      delete this.trabajos[id];
      this.cambio();
    }
  }

  // Solo entra en la cola una web cuya versión actual tiene el visto bueno del usuario.
  encolar(id) {
    const p = this.lib.project(id);
    if (!p) throw new Error('No existe esa web');
    if (!ventas.aprobadaVigente(p)) throw new CfError('sin-visto-bueno', `${p.name} no tiene tu visto bueno en esta versión: ábrela en la vista previa y dáselo antes de publicarla.`);
    const nombre = (p.sale.publicada && !p.sale.publicada.manual && p.sale.publicada.proyecto) || ventas.nombreProyecto(p.slug);
    if ((this.lib.data.cfBloqueados || []).includes(nombre)) throw new CfError('bloqueada', `${p.name} se quitó de Cloudflare porque no interesó: no se vuelve a publicar.`);
    if (this.cola.includes(id) || (this.actual && this.actual.id === id)) return false;
    this.cola.push(id);
    this.set(id, { estado: 'cola', paso: 'En cola' });
    this.arrancar();
    return true;
  }
  // Saca una web de la cola o corta la que se está publicando.
  cancelar(id) {
    const i = this.cola.indexOf(id);
    if (i >= 0) {
      this.cola.splice(i, 1);
      this.quitar(id);
      return true;
    }
    if (this.actual && this.actual.id === id) {
      this.actual.cancelado = true;
      if (this.actual.child) this.cf.cancelar(this.actual.child);
      return true;
    }
    if (this.trabajos[id]) this.quitar(id);
    return false;
  }
  cancelarTodo() {
    for (const id of [...this.cola]) this.cancelar(id);
    if (this.actual) this.cancelar(this.actual.id);
  }
  ocupado() {
    return !!this.actual || this.cola.length > 0;
  }

  arrancar() {
    if (this.corriendo) return this.corriendo;
    this.corriendo = (async () => {
      // Un respiro para que quien encola varias de golpe las vea todas «en cola» antes de empezar.
      await Promise.resolve();
      while (this.cola.length) {
        const id = this.cola.shift();
        this.actual = { id, child: null, cancelado: false };
        try {
          await this.procesar(id);
        } catch (e) {
          this.fallo(id, e);
        }
        this.actual = null;
      }
    })().finally(() => {
      this.corriendo = null;
      this.cambio();
    });
    return this.corriendo;
  }
  // Para las pruebas: espera a que la cola se vacíe.
  async vacia() {
    while (this.corriendo) await this.corriendo;
  }

  fallo(id, e) {
    const p = this.lib.project(id);
    const tipo = (e && e.tipo) || 'desconocido';
    if (tipo === 'cancelado') {
      this.quitar(id);
      return;
    }
    const msg = e && e.tipo ? e.message : `No se pudo publicar: ${(e && e.message) || e}`;
    if (!e || !e.tipo) console.error('publicar', id, e);
    const error = { tipo, msg, ...(e && e.abrir ? { abrir: e.abrir } : {}) };
    this.cf.log(`${p ? p.slug : id}: NO publicada · ${tipo} · ${msg}`);
    this.set(id, { estado: 'error', paso: '', error });
    if (PARAN.includes(tipo)) for (const otro of this.cola.splice(0)) this.set(otro, { estado: 'error', paso: '', error });
    if (p && this.o.onError) this.o.onError(p, error);
  }

  async procesar(id) {
    const { lib, cf } = this;
    let p = lib.project(id);
    if (!p) return this.quitar(id);
    this.set(id, { estado: 'publicando', paso: 'Preparando…' });
    // Antes de nada, traer la última versión de su carpeta: si ha cambiado mientras esperaba,
    // ya no es la que el usuario aprobó y no se publica.
    if (p.origin) {
      const r = await lib.syncProject(id).catch(() => ({ changed: false }));
      if (r.changed && this.o.onSynced) this.o.onSynced(id);
    }
    p = lib.project(id);
    if (!p) return this.quitar(id);
    if (!ventas.aprobadaVigente(p)) throw new CfError('sin-visto-bueno', `${p.name} ha cambiado mientras esperaba y la versión nueva no tiene tu visto bueno. Vuelve a mirarla.`);
    const a = { ...p.sale.aprobada };
    const stamp = p.filesUpdatedAt || 0;
    // Se comprueba otra vez justo antes de cada despliegue (cloudflare.js lo llama).
    const sigueAprobada = () => {
      const q = lib.project(id);
      if (!q || q !== p || (q.filesUpdatedAt || 0) !== stamp || !ventas.aprobadaVigente(q)) return false;
      const b = q.sale.aprobada;
      if (b.at !== a.at || b.stamp !== a.stamp) return false;
      // Con huella guardada, lo que hay en disco tiene que ser exactamente lo que se aprobó.
      return true;
    };
    // Con huella guardada, lo que hay en disco tiene que ser exactamente lo que se aprobó.
    if (a.hash && (await lib.firmaAsync(id)) !== a.hash) throw new CfError('sin-visto-bueno', `${p.name} ha cambiado desde tu visto bueno. Vuelve a mirarla.`);
    // Nueva versión de una web ya publicada por VITRINA: mismo nombre y misma dirección.
    const antes = p.sale.publicada && !p.sale.publicada.manual ? p.sale.publicada : null;
    const proyecto = (antes && antes.proyecto) || ventas.nombreProyecto(p.slug);
    const res = await cf.publicar({
      proyecto,
      archivos: lib.publishFiles(id),
      subdominio: this.o.subdominio ? this.o.subdominio() : '',
      comprobarVistoBueno: sigueAprobada,
      cancelado: () => !!(this.actual && this.actual.id === id && this.actual.cancelado),
      ref: (child) => this.actual && (this.actual.child = child),
      onPaso: (paso) => this.set(id, { estado: 'publicando', paso }),
    });
    // El subdominio workers.dev de la cuenta se apunta en cuanto se ve (no es secreto).
    if (res.subdominio && this.o.onSubdominio && (!this.o.subdominio || this.o.subdominio() !== res.subdominio)) this.o.onSubdominio(res.subdominio);
    if (!lib.project(id)) return this.quitar(id);
    if (!res.responde) {
      // Subida, pero la dirección aún no enseña la web: no pasa a «Por enviar» hasta que responda.
      cf.log(`${p.slug}: desplegada en ${res.url}, esperando a que responda`);
      this.set(id, { estado: 'esperando', paso: 'Publicada. Esperando a que Cloudflare la enseñe…', res, aprobada: a });
      return;
    }
    this.apuntar(p, res, a);
  }

  // «Volver a comprobar» una web desplegada cuya dirección aún no respondía.
  async recomprobar(id) {
    const t = this.trabajos[id];
    const p = this.lib.project(id);
    if (!t || t.estado !== 'esperando' || !p) return false;
    this.set(id, { ...t, paso: 'Comprobando que la dirección responde…', comprobando: true });
    const ok = await this.cf.comprobar(t.res, { esperaMs: 20000 }).catch(() => false);
    if (!this.lib.project(id)) return false;
    if (!ok) {
      this.set(id, { estado: 'esperando', paso: 'Publicada. Esperando a que Cloudflare la enseñe…', res: t.res, aprobada: t.aprobada });
      return false;
    }
    this.apuntar(p, t.res, t.aprobada);
    return true;
  }

  apuntar(p, res, a) {
    const s = p.sale;
    const now = Date.now();
    const antes = s.url || '';
    const nueva = !s.publicada || !!s.publicada.manual || s.publicada.proyecto !== res.proyecto;
    s.url = res.url;
    s.publicada = { at: now, stamp: a.stamp || 0, ...(a.hash ? { hash: a.hash } : {}), proyecto: res.proyecto, url: res.url, version: res.version || '', og: res.og || '' };
    const pasa = ['por-revisar', 'por-subir'].includes(s.etapa);
    if (pasa) ventas.setEtapa(p, 'subida', { now });
    this.cf.log(`${p.slug}: publicada en ${res.url}${nueva ? ' (web nueva en Cloudflare)' : ' (actualizada)'}`);
    delete this.trabajos[p.id];
    if (this.o.onPublicada) this.o.onPublicada(p, res, { nueva, pasa, cambiaDireccion: !!antes && hostDe(antes) !== hostDe(res.url) });
    this.cambio();
  }
}

module.exports = { Publicador, hostDe, PARAN };
