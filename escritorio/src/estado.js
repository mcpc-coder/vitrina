// Lo que ve la interfaz, por diferencias: la primera vez va entero y después solo las webs y los
// apartados que cambian (antes viajaba todo, 1,4 MB, en cada cambio).
class Estado {
  // calcular() → { projects: [{ id, … }], …apartados }; enviar(cambios) los manda a la ventana.
  constructor({ calcular, enviar, espera = 25 }) {
    this.calcular = calcular;
    this.enviar = enviar;
    this.espera = espera;
    this.n = 0;
    this.listo = false;
    this.sucio = false;
    this.timer = null;
    this.webs = new Map();
    this.apartados = {};
    this.orden = '';
  }
  // Estado completo: lo pide la ventana al abrirse.
  completo() {
    const e = this.calcular();
    this.webs = new Map(e.projects.map((p) => [p.id, JSON.stringify(p)]));
    this.orden = e.projects.map((p) => p.id).join();
    this.apartados = {};
    for (const k of Object.keys(e)) if (k !== 'projects') this.apartados[k] = this.huella(k, e[k]);
    this.listo = true;
    this.sucio = false;
    return { ...e, n: ++this.n };
  }
  // El estudio de prospectos es grande y solo cambia cuando se vuelve a leer: se compara por referencia.
  huella(k, v) {
    return k === 'prospectos' ? v : JSON.stringify(v);
  }
  tocar() {
    this.sucio = true;
    if (!this.listo || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      const c = this.sacar();
      if (c) this.enviar(c);
    }, this.espera);
  }
  // Cambios desde el último envío, o null si no hay ninguno.
  sacar() {
    if (!this.listo || !this.sucio) return null;
    this.sucio = false;
    clearTimeout(this.timer);
    this.timer = null;
    const e = this.calcular();
    const out = {};
    const webs = [];
    const nuevas = new Map();
    for (const p of e.projects) {
      const j = JSON.stringify(p);
      nuevas.set(p.id, j);
      if (this.webs.get(p.id) !== j) webs.push(p);
    }
    const orden = e.projects.map((p) => p.id).join();
    if (webs.length) out.webs = webs;
    if (orden !== this.orden) out.orden = e.projects.map((p) => p.id);
    this.webs = nuevas;
    this.orden = orden;
    for (const k of Object.keys(e)) {
      if (k === 'projects') continue;
      const h = this.huella(k, e[k]);
      if (h === this.apartados[k]) continue;
      this.apartados[k] = h;
      (out.apartados ||= {})[k] = e[k];
    }
    if (!out.webs && !out.orden && !out.apartados) return null;
    out.n = ++this.n;
    return out;
  }
}

module.exports = { Estado };
