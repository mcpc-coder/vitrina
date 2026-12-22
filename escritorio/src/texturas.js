// Texturas comprimidas para la gráfica (BC1): ocupan ocho veces menos que la imagen suelta y la gráfica las
// lee tal cual, sin descomprimirlas. Se hacen una vez por portada y se guardan junto a las miniaturas.
// Cada archivo lleva la imagen y todas sus versiones reducidas, una detrás de otra.

const x5 = (v) => (v << 3) | (v >> 2);
const x6 = (v) => (v << 2) | (v >> 4);
// Para un color liso: la pareja de extremos que mejor da cada valor al mezclarlos a dos tercios.
const tablaLisa = (n, x) => {
  const t = new Uint8Array(512);
  for (let v = 0; v < 256; v++) {
    let mejor = 1e9;
    for (let a = 0; a < n; a++)
      for (let b = 0; b < n; b++) {
        const e = Math.abs((2 * x(a) + x(b)) / 3 - v) + Math.abs(x(a) - x(b)) * 0.02;
        if (e < mejor) {
          mejor = e;
          t[v * 2] = a;
          t[v * 2 + 1] = b;
        }
      }
  }
  return t;
};
const ALDERECHO = [0, 2, 3, 1];
const ALREVES = [1, 3, 2, 0];
let L5 = null;
let L6 = null;
const lin = Float32Array.from({ length: 256 }, (_, i) => Math.pow(i / 255, 2.2));
const gam = Uint8Array.from({ length: 4097 }, (_, i) => Math.round(Math.pow(i / 4096, 1 / 2.2) * 255));

// px: RGB seguidos (3 bytes por punto).
function nivel(px, w, h, sal, o) {
  const R = new Float32Array(16);
  const G = new Float32Array(16);
  const B = new Float32Array(16);
  let ix = new Uint8Array(16);
  let mejor = new Uint8Array(16);
  let a = new Int32Array(6); // extremos en 5-6-5: los que se prueban y los mejores
  let q = new Int32Array(6);
  const cambia = () => {
    let t = ix;
    ix = mejor;
    mejor = t;
    t = a;
    a = q;
    q = t;
  };
  const pon = (c0, c1, bits) => {
    sal[o++] = c0 & 255;
    sal[o++] = c0 >> 8;
    sal[o++] = c1 & 255;
    sal[o++] = c1 >> 8;
    sal[o++] = bits & 255;
    sal[o++] = (bits >>> 8) & 255;
    sal[o++] = (bits >>> 16) & 255;
    sal[o++] = (bits >>> 24) & 255;
  };
  const lim = (v, n) => (v < 0 ? 0 : v > n ? n : (v + 0.5) | 0);
  let err = 0;
  const reparte = (e0r, e0g, e0b, e1r, e1g, e1b) => {
    a[0] = lim((e0r * 31) / 255, 31);
    a[1] = lim((e0g * 63) / 255, 63);
    a[2] = lim((e0b * 31) / 255, 31);
    a[3] = lim((e1r * 31) / 255, 31);
    a[4] = lim((e1g * 63) / 255, 63);
    a[5] = lim((e1b * 31) / 255, 31);
    const r0 = x5(a[0]), g0 = x6(a[1]), b0 = x5(a[2]), r1 = x5(a[3]), g1 = x6(a[4]), b1 = x5(a[5]);
    const dr = r1 - r0, dg = g1 - g0, db = b1 - b0;
    const d2 = dr * dr + dg * dg + db * db || 1;
    err = 0;
    for (let i = 0; i < 16; i++) {
      let t = ((R[i] - r0) * dr + (G[i] - g0) * dg + (B[i] - b0) * db) / d2;
      const k = t <= 0 ? 0 : t >= 1 ? 3 : (t * 3 + 0.5) | 0;
      ix[i] = k;
      t = k / 3;
      const er = r0 + dr * t - R[i], eg = g0 + dg * t - G[i], eb = b0 + db * t - B[i];
      err += er * er + eg * eg + eb * eb;
    }
  };
  for (let y = 0; y < h; y += 4)
    for (let x = 0; x < w; x += 4) {
      let mr = 0, mg = 0, mb = 0;
      for (let j = 0, i = 0; j < 4; j++)
        for (let k = 0; k < 4; k++, i++) {
          const p = (Math.min(y + j, h - 1) * w + Math.min(x + k, w - 1)) * 3;
          mr += R[i] = px[p];
          mg += G[i] = px[p + 1];
          mb += B[i] = px[p + 2];
        }
      mr /= 16;
      mg /= 16;
      mb /= 16;
      let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0;
      for (let i = 0; i < 16; i++) {
        const r = R[i] - mr, g = G[i] - mg, b = B[i] - mb;
        rr += r * r;
        rg += r * g;
        rb += r * b;
        gg += g * g;
        gb += g * b;
        bb += b * b;
      }
      if (rr + gg + bb < 24) {
        // Liso: las mesas de color grandes salen exactas, sin escalones.
        const r = Math.round(mr) * 2, g = Math.round(mg) * 2, b = Math.round(mb) * 2;
        const c0 = (L5[r] << 11) | (L6[g] << 5) | L5[b];
        const c1 = (L5[r + 1] << 11) | (L6[g + 1] << 5) | L5[b + 1];
        if (c0 > c1) pon(c0, c1, 0xaaaaaaaa);
        else if (c0 < c1) pon(c1, c0, 0xffffffff);
        else pon(c0, c1, 0);
        continue;
      }
      // Dirección en la que más varía el color del bloque.
      let ar = rr >= gg && rr >= bb ? rr : gg >= bb ? rg : rb;
      let ag = rr >= gg && rr >= bb ? rg : gg >= bb ? gg : gb;
      let ab = rr >= gg && rr >= bb ? rb : gg >= bb ? gb : bb;
      for (let n = 0; n < 4; n++) {
        const r = ar * rr + ag * rg + ab * rb, g = ar * rg + ag * gg + ab * gb, b = ar * rb + ag * gb + ab * bb;
        const m = Math.max(Math.abs(r), Math.abs(g), Math.abs(b)) || 1;
        ar = r / m;
        ag = g / m;
        ab = b / m;
      }
      const l = Math.sqrt(ar * ar + ag * ag + ab * ab) || 1;
      ar /= l;
      ag /= l;
      ab /= l;
      let t0 = 1e9, t1 = -1e9;
      for (let i = 0; i < 16; i++) {
        const t = (R[i] - mr) * ar + (G[i] - mg) * ag + (B[i] - mb) * ab;
        if (t < t0) t0 = t;
        if (t > t1) t1 = t;
      }
      reparte(mr + ar * t0, mg + ag * t0, mb + ab * t0, mr + ar * t1, mg + ag * t1, mb + ab * t1);
      cambia();
      let eMejor = err;
      // Se afinan los extremos con el reparto que ha salido.
      for (let n = 0; n < 2 && eMejor > 0; n++) {
        let aa = 0, ab2 = 0, b2 = 0, xr = 0, xg = 0, xb = 0, yr = 0, yg = 0, yb = 0;
        for (let i = 0; i < 16; i++) {
          const b = mejor[i] / 3, a = 1 - b;
          aa += a * a;
          ab2 += a * b;
          b2 += b * b;
          xr += a * R[i];
          xg += a * G[i];
          xb += a * B[i];
          yr += b * R[i];
          yg += b * G[i];
          yb += b * B[i];
        }
        const det = aa * b2 - ab2 * ab2;
        if (Math.abs(det) < 1e-6) break;
        reparte((xr * b2 - yr * ab2) / det, (xg * b2 - yg * ab2) / det, (xb * b2 - yb * ab2) / det, (yr * aa - xr * ab2) / det, (yg * aa - xg * ab2) / det, (yb * aa - xb * ab2) / det);
        if (err >= eMejor) break;
        eMejor = err;
        cambia();
      }
      const c0 = (q[0] << 11) | (q[1] << 5) | q[2];
      const c1 = (q[3] << 11) | (q[4] << 5) | q[5];
      // Posición 0, 1/3, 2/3 y 1 → código, con el extremo mayor siempre delante.
      const cod = c0 > c1 ? ALDERECHO : ALREVES;
      let bits = 0;
      if (c0 !== c1) for (let i = 0; i < 16; i++) bits |= cod[mejor[i]] << (i * 2);
      if (c0 > c1) pon(c0, c1, bits >>> 0);
      else pon(c1, c0, bits >>> 0);
    }
  return o;
}

// Tamaños de cada reducción, hasta un solo punto.
function cadena(w, h) {
  const out = [];
  for (let n = Math.floor(Math.log2(Math.max(w, h))) + 1; n > 0; n--) {
    out.push([w, h]);
    w = Math.max(1, w >> 1);
    h = Math.max(1, h >> 1);
  }
  return out;
}
const bytesDe = (w, h) => Math.ceil(w / 4) * Math.ceil(h / 4) * 8;
const pesoDe = (w, h) => cadena(w, h).reduce((a, [x, y]) => a + bytesDe(x, y), 0);

// bgra: lo que da nativeImage.toBitmap(). → Buffer con todas las reducciones comprimidas.
function comprimir(bgra, w, h) {
  if (bgra.length < w * h * 4) throw new Error('imagen incompleta');
  L5 ||= tablaLisa(32, x5);
  L6 ||= tablaLisa(64, x6);
  const sal = Buffer.alloc(pesoDe(w, h));
  let px = new Uint8Array(w * h * 3);
  for (let i = 0, j = 0; j < px.length; i += 4, j += 3) {
    px[j] = bgra[i + 2];
    px[j + 1] = bgra[i + 1];
    px[j + 2] = bgra[i];
  }
  let o = 0;
  const C = cadena(w, h);
  C.forEach(([a, b], n) => {
    o = nivel(px, a, b, sal, o);
    if (n === C.length - 1) return;
    const [a2, b2] = C[n + 1];
    const m = new Uint8Array(a2 * b2 * 3);
    for (let y = 0; y < b2; y++)
      for (let x = 0; x < a2; x++) {
        const dx = x * 2 + 1 < a ? 3 : 0;
        const dy = y * 2 + 1 < b ? a * 3 : 0;
        const s = (y * 2 * a + x * 2) * 3;
        const t = (y * a2 + x) * 3;
        for (let c = 0; c < 3; c++) m[t + c] = gam[((lin[px[s + c]] + lin[px[s + dx + c]] + lin[px[s + dy + c]] + lin[px[s + dx + dy + c]]) * 1024 + 0.5) | 0];
      }
    px = m;
  });
  return sal;
}
// Para las pruebas: un nivel comprimido → BGRA.
function descomprimir(buf, w, h, o = 0) {
  const out = Buffer.alloc(w * h * 4, 255);
  for (let y = 0; y < h; y += 4)
    for (let x = 0; x < w; x += 4, o += 8) {
      const c = [buf.readUInt16LE(o), buf.readUInt16LE(o + 2)].map((v) => [x5(v >> 11), x6((v >> 5) & 63), x5(v & 31)]);
      const cuatro = buf.readUInt16LE(o) > buf.readUInt16LE(o + 2);
      c.push(c[0].map((v, i) => (cuatro ? (2 * v + c[1][i]) / 3 : (v + c[1][i]) / 2)), c[0].map((v, i) => (cuatro ? (v + 2 * c[1][i]) / 3 : 0)));
      const bits = buf.readUInt32LE(o + 4);
      for (let i = 0; i < 16; i++) {
        const px = x + (i & 3), py = y + (i >> 2);
        if (px >= w || py >= h) continue;
        const k = c[(bits >>> (i * 2)) & 3];
        const p = (py * w + px) * 4;
        out[p] = Math.round(k[2]);
        out[p + 1] = Math.round(k[1]);
        out[p + 2] = Math.round(k[0]);
      }
    }
  return out;
}

// El trabajo se hace en un hilo aparte, que se cierra solo cuando lleva un rato sin nada que hacer:
// así VITRINA no se para ni un momento y no se queda gastando memoria.
class Taller {
  constructor({ descanso = 4000 } = {}) {
    Object.assign(this, { descanso, hilo: null, espera: new Map(), n: 0, reloj: null });
  }
  comprimir(bgra, w, h) {
    const { Worker } = require('worker_threads');
    clearTimeout(this.reloj);
    if (!this.hilo) {
      const codigo = `${require('fs').readFileSync(__filename, 'utf8')}
        const { parentPort } = require('worker_threads');
        parentPort.on('message', ({ n, px, w, h }) => {
          let r;
          try { const b = comprimir(px, w, h); r = { n, b: new Uint8Array(b) }; } catch (e) { r = { n, error: e.message }; }
          parentPort.postMessage(r, r.b ? [r.b.buffer] : []);
        });`;
      const hilo = (this.hilo = new Worker(codigo, { eval: true }));
      hilo.on('message', ({ n, b, error }) => {
        const e = this.espera.get(n);
        this.espera.delete(n);
        if (e) error ? e[1](new Error(error)) : e[0](Buffer.from(b.buffer, b.byteOffset, b.byteLength));
        if (!this.espera.size) this.reloj = setTimeout(() => this.cerrar(), this.descanso);
      });
      const cae = (e) => {
        if (this.hilo !== hilo) return;
        this.hilo = null;
        for (const [, mal] of this.espera.values()) mal(e instanceof Error ? e : new Error('hilo cerrado'));
        this.espera.clear();
      };
      hilo.on('error', cae);
      hilo.on('exit', cae);
    }
    const px = new Uint8Array(bgra); // copia propia: se le pasa entera al hilo
    const n = ++this.n;
    return new Promise((bien, mal) => {
      this.espera.set(n, [bien, mal]);
      this.hilo.postMessage({ n, px, w, h }, [px.buffer]);
    });
  }
  cerrar() {
    clearTimeout(this.reloj);
    const h = this.hilo;
    this.hilo = null;
    if (h) h.terminate();
  }
}

module.exports = { Taller, comprimir, descomprimir, cadena, bytesDe, pesoDe };
