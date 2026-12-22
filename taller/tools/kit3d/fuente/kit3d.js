/* kit3d.js · Piezas 3D de estudio para una web: geometría, materiales, luz, sombras y movimiento, sin librerías (WebGL 2).
   Se mueve → luz horneada, sombra y contacto. Se para → en un segundo se afina con 48 luces reales y deja de dibujar.
   Sin gráfica o con «reducir movimiento» queda la imagen fija que saca fija.py. Cómo se usa: KIT3D.md. Ejemplos: demo/src. */
(function (W) {
'use strict';
const D = W.document, PI = Math.PI, { abs, sin: sen, cos, hypot: hyp, min, max } = Math,
  lim = (x, a, b) => x < a ? a : x > b ? b : x, mez = (a, b, t) => a + (b - a) * t, nor = v => { const l = hyp(...v) || 1; return v.map(x => x / l); },
  cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], pto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  suave = (a, b, x) => { x = lim((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); },
  lin = h => Array.isArray(h) ? h : [1, 3, 5].map(i => { const c = parseInt((h.length < 5 ? h.replace(/\w/g, '$&$&') : h).substr(i, 2), 16) / 255; return c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); });

/* ════════ 1 · GEOMETRÍA ════════ X derecha, Y arriba, Z hacia quien mira. Todo devuelve una Malla y sus métodos se encadenan. */
class Malla {
  constructor() { this.v = []; this.i = []; }                 // 8 números por vértice: sitio, normal, uv (u < -.5 = canto, sin textura)
  get n() { return this.v.length / 8; }
  pon(...a) { this.v.push(...a); return this.n - 1; }
  red(nu, nv, f) {                                            // rejilla f(s, t) → los 8 números
    const b = this.n, w = nu + 1; let i, j; for (j = 0; j <= nv; j++) for (i = 0; i <= nu; i++) this.v.push(...f(i / nu, j / nv, i, j));
    for (j = 0; j < nv; j++) for (i = 0; i < nu; i++) { const a = b + j * w + i; this.i.push(a, a + 1, a + w + 1, a, a + w + 1, a + w); } return this;
  }
  cada(f) { const v = this.v; for (let k = 0; k < v.length; k += 8) { const r = f([v[k], v[k + 1], v[k + 2]], [v[k + 3], v[k + 4], v[k + 5]]); for (let j = 0; j < 3; j++) { v[k + j] = r[0][j]; v[k + 3 + j] = r[1][j]; } } return this; }
  mueve(x, y = 0, z = 0) { return this.cada((p, n) => [[p[0] + x, p[1] + y, p[2] + z], n]); }
  gira(eje, a) { const c = cos(a), s = sen(a), i = { x: 1, y: 2, z: 0 }[eje], j = (i + 1) % 3, g = q => { const r = q.slice(); r[i] = q[i] * c - q[j] * s; r[j] = q[i] * s + q[j] * c; return r; }; return this.cada((p, n) => [g(p), g(n)]); }
  escala(x, y = x, z = x) { this.cada((p, n) => [[p[0] * x, p[1] * y, p[2] * z], nor([n[0] / x, n[1] / y, n[2] / z])]); if (x * y * z < 0) this.i.reverse(); return this; }
  /* envuelve lo plano en un cilindro de eje Y y radio R (etiquetas): la losa tiene que llevar nx */
  dobla(R) { return this.cada((p, n) => { const a = p[0] / R, c = cos(a), s = sen(a), r = R + p[2]; return [[r * s, p[1], r * c], [n[0] * c + n[2] * s, n[1], n[2] * c - n[0] * s]]; }); }
  une(...ms) { ms.forEach(m => { const b = this.n; for (const x of m.v) this.v.push(x); for (const x of m.i) this.i.push(x + b); }); return this; }
  copia() { const m = new Malla(); m.v = this.v.slice(); m.i = this.i.slice(); return m; }
  /* parte por la mitad las aristas más largas que L, sin abrir grietas: el tapado por vértice necesita vértices */
  parte(L) { const v = this.v; for (let r = 0; r < 5; r++) { const I = this.i, K = new Map(); let o = null, k;
    const m = (a, b) => { const A = a * 8, B = b * 8, x = v[A] - v[B], y = v[A + 1] - v[B + 1], z = v[A + 2] - v[B + 2]; if (x * x + y * y + z * z < L * L) return -1; const h = a < b ? a * 1e6 + b : b * 1e6 + a; let q = K.get(h); if (q === undefined) { q = v.length; for (let j = 0; j < 8; j++) v.push((v[A + j] + v[B + j]) / 2); const l = hyp(v[q + 3], v[q + 4], v[q + 5]) || 1; v[q + 3] /= l; v[q + 4] /= l; v[q + 5] /= l; K.set(h, q /= 8); } return q; };
    for (k = 0; k < I.length; k += 3) { let a = I[k], b = I[k + 1], c = I[k + 2], x = m(a, b), y = m(b, c), z = m(c, a); const n = (x >= 0) + (y >= 0) + (z >= 0); if (!n) { if (o) o.push(a, b, c); continue; } if (!o) o = I.slice(0, k); if (n === 3) { o.push(a, x, z, x, b, y, z, y, c, x, y, z); continue; }
      while (n === 1 ? x < 0 : z >= 0) [a, b, c, x, y, z] = [b, c, a, y, z, x]; if (n === 1) o.push(a, x, c, x, b, c); else o.push(x, b, y, a, x, y, a, y, c); } if (!o) break; this.i = o; } return this; }
  /* cada triángulo mira hacia donde dice su normal */
  orienta() { const v = this.v, I = this.i; for (let k = 0; k < I.length; k += 3) { const a = I[k] * 8, b = I[k + 1] * 8, c = I[k + 2] * 8, n = cruz([v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]], [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]]); if (n[0] * (v[a + 3] + v[b + 3] + v[c + 3]) + n[1] * (v[a + 4] + v[b + 4] + v[c + 4]) + n[2] * (v[a + 5] + v[b + 5] + v[c + 5]) < 0) { const t = I[k + 1]; I[k + 1] = I[k + 2]; I[k + 2] = t; } } return this; }
}
/* filas de un canto redondeado: [cuánto entra, z, normal hacia fuera, normal en z] */
const canto = (g, b, n) => { const f = []; for (let k = 0; k <= n; k++) { const a = k / n * PI / 2; f.push([b * (1 - sen(a)), g / 2 - b * (1 - cos(a)), sen(a), cos(a)]); } return f.concat(f.slice().reverse().map(q => [q[0], -q[1], q[2], -q[3]])); };
/* losa redondeada de w × h × g. o = { r: esquina, b: bisel, nx, ny: divisiones de la cara, n: tramos de la esquina } */
function losa(w, h, g, o = {}) {
  const M = new Malla(), r = lim(o.r || 0, .002, min(w, h) / 2 - 1e-4), b = min(o.b === undefined ? g * .25 : o.b, g / 2, r), n = o.n || (r > .05 ? 10 : 4), nx = o.nx || 1, ny = o.ny || 1, col = []; let k, j;
  for (k = 0; k <= n; k++) { const a = k / n * PI / 2; col.push([-w / 2 + r - r * cos(a), h / 2 - r + r * sen(a), -cos(a), sen(a)]); }
  for (k = 1; k < nx; k++) col.push([mez(-w / 2 + r, w / 2 - r, k / nx), h / 2, 0, 1]);
  for (k = n; k >= 0; k--) { const c = col[k]; col.push([-c[0], c[1], -c[2], c[3]]); }
  const N = col.length, an = [], lado = s => { for (j = 1; j < ny; j++) an.push([s * w / 2, s * mez(-1, 1, j / ny) * (h / 2 - r), s, 0]); };
  col.forEach(c => an.push([c[0], -c[1], c[2], -c[3]])); lado(1); for (k = N - 1; k >= 0; k--) an.push(col[k]); lado(-1);
  for (const s of [1, -1]) M.red(N - 1, ny, (a, t, i) => { const c = col[i], x = c[0] - c[2] * b, y = (c[1] - c[3] * b) * (2 * t - 1); return [x, y, s * g / 2, 0, 0, s, s > 0 ? x / w + .5 : -1, s > 0 ? y / h + .5 : -1]; });
  const f = canto(g, b, o.nb || 4); M.red(an.length, f.length - 1, (a, t, i, q) => { const c = an[i % an.length], e = f[q]; return [c[0] - c[2] * e[0], c[1] - c[3] * e[0], e[1], c[2] * e[2], c[3] * e[2], e[3], -1, -1]; });
  return M.orienta();
}
/* redondea las esquinas de un perfil [[x, y, radio], …] */
function redondea(p, n = 5) {
  const o = []; p.forEach((b, i) => { const a = p[i - 1], c = p[i + 1]; if (!a || !c || !b[2]) { o.push([b[0], b[1]]); return; }
    const l1 = hyp(b[0] - a[0], b[1] - a[1]), l2 = hyp(c[0] - b[0], c[1] - b[1]), f = min(b[2], l1 * .49, l2 * .49), p1 = [0, 1].map(k => b[k] + (a[k] - b[k]) * f / l1), p2 = [0, 1].map(k => b[k] + (c[k] - b[k]) * f / l2);
    for (let k = 0; k <= n; k++) { const t = k / n, s = 1 - t; o.push([0, 1].map(q => s * s * p1[q] + 2 * t * s * b[q] + t * t * p2[q])); } }); return o;
}
/* torno de eje Y: perfil [[radio, altura, redondeo], …] de abajo arriba por fuera y de arriba abajo por dentro. u = vuelta (.5 = delante), v = recorrido.
   Los quiebros de menos de 40° salen suaves; los demás, en arista */
function torno(p, o = {}) {
  const q = redondea(p, o.n || 5), M = new Malla(), seg = o.seg || 72, tr = []; let k, L = 0, l = 0;
  for (k = 0; k < q.length - 1; k++) { const x = q[k + 1][0] - q[k][0], y = q[k + 1][1] - q[k][1], d = hyp(x, y); if (d > 1e-6) { tr.push([q[k], q[k + 1], y / d, -x / d, d]); L += d; } }
  const une = (a, b) => a && b && a[2] * b[2] + a[3] * b[3] > .76 ? nor([a[2] + b[2], a[3] + b[3]]) : null;
  tr.forEach((t, i) => { const n1 = une(tr[i - 1], t) || [t[2], t[3]], n2 = une(t, tr[i + 1]) || [t[2], t[3]], d = M.i.length;
    M.red(seg, 1, (s, e) => { const a = (s - .5) * 2 * PI, x = sen(a), z = cos(a), P = e ? t[1] : t[0], N = e ? n2 : n1; return [P[0] * x, P[1], P[0] * z, N[0] * x, N[1], N[0] * z, s, (l + e * t[4]) / L]; }); l += t[4];
    const c = M.i.splice(d); for (k = 0; k < c.length; k += 6) { if (t[0][0] > 1e-6) M.i.push(c[k], c[k + 1], c[k + 2]); if (t[1][0] > 1e-6) M.i.push(c[k + 3], c[k + 4], c[k + 5]); } });
  return M;
}
const bola = (f, o) => { const p = []; for (let k = 0; k <= 32; k++) p.push(f(k / 32, k / 32 * PI)); p[0][0] = p[32][0] = 0; return torno(p, { seg: o.seg || 48 }); },
  esfera = (r, o = {}) => bola((t, a) => [r * sen(a), -r * cos(a)], o), gota = (r, h, o = {}) => bola((t, a) => [r * sen(a) * Math.pow(1 - t * .999, .55) * 1.25, -r * cos(a) + (h - 2 * r) * t * t * t], o);
/* superficie libre: f(s, t) → [x, y, z], s y t de 0 a 1. o.g = grosor, con dorso y cantos (papel, tela, cinta) */
function piel(f, nu, nv, o = {}) {
  const M = new Malla(), e = 1e-3, g = o.g || 0, en = (s, t) => { const a = f(s - e, t), b = f(s + e, t), c = f(s, t - e), d = f(s, t + e); return [f(s, t), nor(cruz(b.map((x, i) => x - a[i]), d.map((x, i) => x - c[i])))]; },
    cara = (s, t, k) => { const q = en(s, t); return [...q[0].map((x, i) => x + q[1][i] * (k > 0 ? g : 0)), ...q[1].map(x => x * k), k > 0 ? s : -1, k > 0 ? t : -1]; };
  M.red(nu, nv, (s, t) => cara(s, t, 1)); if (!g) return M; M.red(nu, nv, (s, t) => cara(s, t, -1));
  [[0, 1], [1, 1], [0, 0], [1, 0]].forEach(([k, h]) => M.red(h ? nv : nu, 1, (a, z) => { const s = h ? k : a, t = h ? a : k, q = en(s, t), d = f(s + (h ? .01 - k * .02 : 0), t + (h ? 0 : .01 - k * .02)), n = nor(q[0].map((x, i) => x - d[i])); return [...q[0].map((x, i) => x + q[1][i] * g * z), ...n, -1, -1]; }));
  return M.orienta();
}
/* triángulos de un contorno con huecos (orejas, con puente a cada hueco) */
function triangula(P, H) {
  const V = P.slice(), area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), T = []; let L = P.map((_, i) => i);
  const corta = (a, b, c, d) => area(a, b, c) * area(a, b, d) < -1e-14 && area(c, d, a) * area(c, d, b) < -1e-14, der = l => max(...l.map(i => V[i][0]));
  H.map(h => { const b = V.length; h.forEach(q => V.push(q)); return h.map((_, i) => b + i); }).sort((a, b) => der(b) - der(a)).forEach(h => {
    let m = 0; h.forEach((i, k) => { if (V[i][0] > V[h[m]][0]) m = k; }); const A = V[h[m]], ar = (l, B) => l.some((i, k) => corta(A, B, V[i], V[l[(k + 1) % l.length]])),
      k = (L.map((i, k) => [hyp(V[i][0] - A[0], V[i][1] - A[1]), k]).sort((a, b) => a[0] - b[0]).find(c => !ar(L, V[L[c[1]]]) && !ar(h, V[L[c[1]]])) || [0, 0])[1];
    L = L.slice(0, k + 1).concat(h.slice(m), h.slice(0, m + 1), L.slice(k)); });
  for (let s = 0, k = 0; L.length > 3 && s < 3 * L.length;) { const n = L.length, a = L[k % n], b = L[(k + 1) % n], c = L[(k + 2) % n], x = area(V[a], V[b], V[c]);
    if (s > 2 * n || x > -1e-12 && (x < 1e-12 || !L.some(i => i !== a && i !== b && i !== c && area(V[a], V[b], V[i]) > 1e-12 && area(V[b], V[c], V[i]) > 1e-12 && area(V[c], V[a], V[i]) > 1e-12))) { if (x > 1e-12) T.push(a, b, c); L.splice((k + 1) % n, 1); s = 0; } else { s++; k++; } }
  if (L.length === 3) T.push(...L); return T;
}
/* silueta extruida y biselada: c = [[x, y], …] cerrado; o = { g: grosor, b: bisel, huecos: [contornos] }. La cara lleva textura sobre su caja */
function extruye(c, o = {}) {
  const M = new Malla(), g = o.g || .1, b = min(o.b === undefined ? g * .15 : o.b, g / 2), f = canto(g, b, o.nb || 3);
  const prep = (p, s) => { let A = 0; p.forEach((q, i) => { const r = p[(i + 1) % p.length]; A += q[0] * r[1] - r[0] * q[1]; }); if (A * s < 0) p = p.slice().reverse(); const n = p.length, e = p.map((q, i) => { const r = p[(i + 1) % n], l = hyp(r[0] - q[0], r[1] - q[1]) || 1; return [(r[1] - q[1]) / l, (q[0] - r[0]) / l]; });
    return p.map((q, i) => { const a = e[(i + n - 1) % n], d = e[i], k = a[0] * d[0] + a[1] * d[1], m = max(1 + k, .35), j = k > .7 && nor([a[0] + d[0], a[1] + d[1]]); return { q, a: j || a, d: j || d, m: [(a[0] + d[0]) / m, (a[1] + d[1]) / m] }; }); };
  const A = [prep(c, 1), ...(o.huecos || []).map(h => prep(h, -1))], den = A.map(a => a.map(v => [v.q[0] - v.m[0] * b, v.q[1] - v.m[1] * b])), T = triangula(den[0], den.slice(1)), xs = c.map(q => q[0]), ys = c.map(q => q[1]), x0 = min(...xs), y0 = min(...ys), w = max(...xs) - x0, h = max(...ys) - y0;
  for (const s of [1, -1]) { const k = M.n; den.forEach(d => d.forEach(q => M.pon(q[0], q[1], s * g / 2, 0, 0, s, s > 0 ? (q[0] - x0) / w : -1, s > 0 ? (q[1] - y0) / h : -1))); T.forEach(i => M.i.push(i + k)); }
  A.forEach(a => a.forEach((v, i) => { const z = a[(i + 1) % a.length]; M.red(1, f.length - 1, (s, t, e, q) => { const V = e ? z : v, n = e ? z.a : v.d, F = f[q]; return [V.q[0] - V.m[0] * F[0], V.q[1] - V.m[1] * F[0], F[1], n[0] * F[2], n[1] * F[2], F[3], -1, -1]; }); }));
  return M.orienta();
}
/* tubo por una curva que pasa por los puntos; o = { seg, n: tramos, cerrado, r(t): por cuánto se multiplica el radio } */
function tubo(pts, r, o = {}) {
  const N = pts.length, n = o.n || N * 8, C = o.cerrado, M = new Malla(), seg = o.seg || 16, P = t => { const x = C ? t * N : t * (N - 1), i = min(Math.floor(x), C ? N - 1 : N - 2), f = x - i, [a, b, c, d] = [-1, 0, 1, 2].map(k => C ? pts[(i + k + N) % N] : pts[lim(i + k, 0, N - 1)]); return [0, 1, 2].map(k => .5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f)); };
  const F = []; let k, u; for (k = 0; k <= n; k++) { const t = k / n, p = P(t), q = P(C ? (t + .998) % 1 : max(0, t - .002)), T = nor(P(C ? (t + .002) % 1 : min(1, t + .002)).map((x, i) => x - q[i])); if (!u) u = cruz(T, abs(T[1]) < .9 ? [0, 1, 0] : [1, 0, 0]); u = nor(u.map((x, i) => x - T[i] * pto(u, T))); F.push({ p, T, u, w: cruz(T, u) }); }
  if (C) { const a = F[0], b = F[n], g = Math.atan2(pto(b.u, a.w), pto(b.u, a.u)); F.forEach((f, i) => { const x = -g * i / n, c = cos(x), s = sen(x), U = f.u.map((q, j) => q * c + f.w[j] * s); f.w = f.w.map((q, j) => q * c - f.u[j] * s); f.u = U; }); }
  const R = t => o.r ? o.r(t) * r : r, an = (f, a) => f.u.map((x, q) => x * cos(a) + f.w[q] * sen(a)); M.red(seg, n, (s, t, i, j) => { const f = F[j], m = an(f, s * 2 * PI); return [...f.p.map((x, q) => x + m[q] * R(t)), ...m, t, s]; });
  if (!C) [[0, -1], [n, 1]].forEach(([j, s]) => { const f = F[j], k = M.n, N = f.T.map(x => x * s); M.pon(...f.p, ...N, -1, -1); for (let i = 0; i <= seg; i++) { const m = an(f, i / seg * 2 * PI); M.pon(...f.p.map((x, q) => x + m[q] * R(j / n)), ...N, -1, -1); if (i) M.i.push(k, k + i, k + i + 1); } });
  return M.orienta();
}
/* puntos de un path de SVG (con la Y hacia arriba), para extruir un logo o una silueta de verdad */
function traza(d, n = 120, e = 1) { const p = D.createElementNS('http://www.w3.org/2000/svg', 'path'), o = []; p.setAttribute('d', d); const L = p.getTotalLength(); for (let k = 0; k < n; k++) { const q = p.getPointAtLength(L * k / n); o.push([q.x * e, -q.y * e]); } return o; }
function lienzo(w, h, f) { const c = D.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; }

/* ════════ 2 · LUZ ════════ el plató son datos: suelo, horizonte, cielo y cajas [dirección, derecha, medio ancho, medio alto, borde, color]. La primera es la luz principal. */
const LUZ = {
  claro: { suelo: [.60, .59, .57], hor: [.25, .25, .254], cielo: [.38, .39, .41], e: 1.34, cajas: [
    [[-.52, .62, .60], [.80, 0, .60], .42, .37, .04, [8, 7.85, 7.6]], [[.04, 1, -.12], [1, 0, 0], 1.2, .62, .22, [1.3, 1.3, 1.32]], [[.94, .16, .34], [0, 1, 0], 1.15, .08, .025, [6.6, 6.8, 7.1]],
    [[0, .10, -1], [1, 0, 0], 1.5, .95, .45, [1.3, 1.285, 1.26]], [[-.80, .26, -.52], [0, 1, 0], 1, .09, .03, [5.5, 5.5, 5.5]], [[.25, -.02, 1], [1, 0, 0], 1.3, .7, .6, [.58, .57, .55]]] },
  oscuro: { suelo: [.10, .10, .11], hor: [.07, .072, .08], cielo: [.22, .23, .26], e: .95, cajas: [
    [[-.48, .64, .60], [.80, 0, .60], .48, .40, .04, [7, 6.85, 6.6]], [[.04, 1, -.2], [1, 0, 0], 1.2, .5, .2, [1.7, 1.74, 1.85]], [[.94, .12, .30], [0, 1, 0], 1.2, .10, .03, [6, 6.3, 6.8]],
    [[0, .10, -1], [1, 0, 0], 1.3, .8, .5, [.20, .21, .24]], [[-.84, .20, -.48], [0, 1, 0], 1.1, .12, .04, [6, 6.2, 6.6]], [[.25, -.02, 1], [1, 0, 0], .75, .5, .4, [.34, .345, .36]]] }
}, v3 = a => 'vec3(' + a.map(x => x.toFixed(5)).join() + ')';
/* del plató salen: 9 coeficientes de difusa, la luz principal y las luces del afinado (todas con la misma energía) */
function plato(L, N) {
  const B = L.cajas.map(c => { const n = nor(c[0]), u = nor(c[1].map((x, i) => x - n[i] * pto(c[1], n))); return { n, u, v: cruz(n, u), a: c[2], h: c[3], b: c[4], c: c[5] }; }),
    una = (b, d) => { const k = pto(d, b.n); return k < .02 ? 0 : (1 - suave(b.a - b.b, b.a + b.b, abs(pto(d, b.u) / k))) * (1 - suave(b.h - b.b, b.h + b.b, abs(pto(d, b.v) / k))); },
    cel = [], sh = Array.from({ length: 9 }, () => [0, 0, 0]), kc = [0, 0, 0], kd = [0, 0, 0], NT = 40, NF = 80, R3 = [0, 1, 2],
    Y = d => [.282095, .488603 * d[1], .488603 * d[2], .488603 * d[0], 1.092548 * d[0] * d[1], 1.092548 * d[1] * d[2], .315392 * (3 * d[2] * d[2] - 1), 1.092548 * d[0] * d[2], .546274 * (d[0] * d[0] - d[1] * d[1])]; let S = 0, i, j, k;
  for (i = 0; i < NT; i++) for (j = 0; j < NF; j++) { const t = (i + .5) / NT * PI, f = (j + .5) / NF * 2 * PI, d = [sen(t) * cos(f), cos(t), sen(t) * sen(f)], w = sen(t) * PI / NT * 2 * PI / NF, c = R3.map(q => mez(L.hor[q], d[1] < 0 ? L.suelo[q] : L.cielo[q], suave(0, .75, abs(d[1])))), y = Y(d);
    B.forEach((b, q) => { const s = una(b, d); if (s) R3.forEach(k => { c[k] += b.c[k] * s; if (!q) { kc[k] += b.c[k] * s * w; kd[k] += d[k] * s * w; } }); });
    for (k = 0; k < 9; k++) R3.forEach(q => { sh[k][q] += c[q] * y[k] * (k ? k < 4 ? 2 / 3 : .25 : 1) * w; }); const l = (c[0] + c[1] + c[2]) / 3; S += l * w; cel.push([S, d, c, l]); }
  const dif = d => { const y = Y(nor(d)); return R3.map(q => sh.reduce((s, c, i) => s + c[q] * y[i], 0)); }, e = L.e * 3 / dif([-.1, .35, .93]).reduce((a, b) => a + b), luces = [];
  for (k = 0; k < N; k++) { const c = cel[cel.findIndex(c => c[0] >= S * ((.5 + k * .618033989) % 1) * .9999)]; luces.push({ d: nor(c[1].map((q, z) => q + .06 * (((k * [.755, .57, .33][z]) % 1) - .5))), c: c[2].map(q => q / c[3] * S * e / PI) }); }
  return { sh: sh.flat().map(x => x * e), key: { d: nor(kd), c: kc.map(x => x * e / PI) }, luces, e, arriba: dif([0, 1, 0]).map(x => x * e),
    glsl: 'vec3 estudio(vec3 d){vec3 c=mix(' + v3(L.hor) + ',d.y<0.?' + v3(L.suelo) + ':' + v3(L.cielo) + ',smoothstep(0.,.75,abs(d.y)));' + B.map(b => 'c+=' + v3(b.c) + '*caja(d,' + [v3(b.n), v3(b.u), v3(b.v)] + ',vec2(' + b.a.toFixed(4) + ',' + b.h.toFixed(4) + '),' + b.b.toFixed(4) + ');').join('') + 'return c*' + e.toFixed(5) + ';}' };
}

/* ════════ 3 · MATERIALES ════════ q: [rugosidad, metal, barniz, rugosidad del barniz]; h: altura del relieve en o; f: lo que cambia. Solo se compilan los que usa la escena.
   En f hay: o (punto de la pieza), G (normal), al (color), ru, me, ba, rb, ss (luz que atraviesa), te (pelusa), an (cepillado), em (luz propia), uC2 (segundo color), n3 y fbm (ruido), fi(f) (apaga el grano que no cabe en un píxel). */
const MAT = {
  mate: { q: [.46, 0, 0, 0], h: 'n3(o*230.)*.0005*fi(230.)', f: 'ru+=.05*(n3(o*40.)-.5);' },
  goma: { q: [.70, 0, 0, 0], h: '(n3(o*150.)+.6*n3(o*340.))*.0013*fi(150.)', f: 'f0=vec3(.035);' },
  metal: { q: [.09, 1, 0, 0], f: 'ru+=.05*max(fbm(o*5.)-.45,0.);' },
  cepillado: { q: [.30, 1, 0, 0], h: 'raya(o)*.0005*fi(130.)', f: 'float y=raya(o);al*=.88+.2*y;ru+=.10*(y-.5);an=.6;' },
  madera: { q: [.50, 0, .55, .22], h: 'n3(o*vec3(200.,9.,200.))*.0011*fi(200.)',
    f: 'vec3 p=uEj==0?o.yxz:uEj==2?o.xzy:o;vec2 k=p.xz*vec2(1.,.42)+vec2(.35,.9)+.10*vec2(fbm(p*vec3(1.2,.5,1.2)),fbm(p*vec3(1.1,.45,1.1)+9.));float a=length(k)*13.+.5*fbm(p*vec3(3.,.8,3.)),s=fract(a),t=smoothstep(0.,.72,s)*(1.-smoothstep(.84,1.,s)),y=n3(p*vec3(150.,3.5,150.)),w=n3(p*vec3(300.,11.,300.)+5.);al=mix(uC,uC2,clamp(.60*t+.55*(y-.45)+.25*(fbm(p*vec3(2.,.6,2.))-.5),0.,1.));al*=1.-.42*smoothstep(.66,.95,w)*fi(220.);ru+=.12*(y-.5);' },
  lacado: { q: [.38, 0, 1, .035] },
  ceramica: { q: [.55, 0, 1, .08], h: 'fbm(o*9.)*.0035', f: 'al=mix(al*al*.9+al*.06,al,smoothstep(.25,.95,ao));al=mix(al,uC2,.85*smoothstep(.79,.84,n3(o*41.))*smoothstep(.35,.6,n3(o*13.)));' },
  papel: { q: [.80, 0, 0, 0], h: 'fbm(o*vec3(95.,60.,95.))*.0007*fi(95.)', f: 'al*=.955+.09*fbm(o*vec3(60.,38.,60.));ss=.30;' },
  carton: { q: [.88, 0, 0, 0], h: '(fbm(o*70.)+.2*n3(o*vec3(20.,230.,20.)))*.0013*fi(70.)', f: 'float y=n3(o*vec3(34.,190.,34.)),w=n3(o*vec3(120.,50.,120.)+3.);al*=.95+.07*y;al=mix(al,al*.7,.35*smoothstep(.82,.94,w));al=mix(al,vec3(.8,.72,.58),.35*smoothstep(.84,.95,n3(o*90.+8.)));ss=.2;' },
  tela: { q: [.92, 0, 0, 0], h: 'hilo(o).x*.0050*fi(60.)', f: 'vec2 y=hilo(o);al*=mix(.93,.50+.58*y.x,fi(60.))*(.90+.2*fbm(o*11.))*(.94+.12*y.y);te=1.;' },
  masa: { q: [.60, 0, .55, .20], h: 'fbm(o*16.)*.016+n3(o*75.)*.0018', f: 'float a=G.y*.55+.45*(fbm(o*3.1)-.5)*2.,y=smoothstep(-.25,.75,a);al=mix(uC,uC2,y);al=mix(al,uC2*uC2*1.1,.55*smoothstep(.55,1.15,a+.5*(fbm(o*7.)-.5)));al*=.90+.2*n3(o*60.);ss=.55;ba*=smoothstep(-.1,.5,a);' },
  glasa: { q: [.42, 0, 1, .10], h: 'fbm(o*5.)*.006', f: 'ss=.55;' },
  cuero: { q: [.52, 0, .25, .34], h: 'poro(o)*.0042*fi(60.)', f: 'float y=poro(o);al*=.72+.36*y;al*=.86+.28*fbm(o*4.);ru+=.12*(1.-y);' },
  piedra: { q: [.34, 0, .8, .10], f: 'vec3 p=o*1.9+1.3*vec3(fbm(o*1.7),fbm(o*1.7+5.),fbm(o*1.7+9.));float a=abs(fbm(p)-.5),y=1.-smoothstep(0.,.030,a),w=1.-smoothstep(0.,.014,abs(fbm(p*2.3+4.)-.5));al=mix(uC,uC2,clamp(.75*y+.30*w+.22*smoothstep(.5,.75,fbm(p*.7+2.)),0.,1.));ss=.15;' },
  led: { q: [.5, 0, 0, 0], f: 'em=mix(uLc/max(uLc.r,max(uLc.g,uLc.b)),vec3(1.),.35)*uLk*mix(.85,2.,pow(max(dot(N,V),0.),.6));al=mix(vec3(.86),vec3(.2),min(uLk,1.));' },
  liquido: { q: [.04, 0, 0, 0], v: 1 }, vidrio: { q: [.02, 0, 0, 0], v: 2 }
};

/* ════════ 4 · SOMBREADO ════════ */
const AH = 256, NL = 48, CAB = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2DShadow;\n',
  VT = CAB + 'out vec2 v;void main(){v=vec2(gl_VertexID&1,gl_VertexID>>1)*2.;gl_Position=vec4(v*2.-1.,0.,1.);}',
  /* horneado del brillo: un atlas de 384 × 256 con 6 rugosidades en mapa octaédrico */
  FE = CAB + 'in vec2 v;out vec4 oC;uniform float uR;float caja(vec3 d,vec3 c,vec3 u,vec3 w,vec2 h,float b){float k=dot(d,c);if(k<.02)return 0.;vec2 p=abs(vec2(dot(d,u),dot(d,w))/k);vec2 s=1.-smoothstep(h-b,h+b,p);return s.x*s.y;}ESTUDIO' +
    'void main(){vec2 q=v*2.-1.;vec3 N=vec3(q.x,1.-abs(q.x)-abs(q.y),q.y);if(N.y<0.)N.xz=(1.-abs(N.zx))*vec2(N.x<0.?-1.:1.,N.z<0.?-1.:1.);N=normalize(N);if(uR<.01){oC=vec4(estudio(N),1.);return;}vec3 X=normalize(abs(N.y)<.9?cross(N,vec3(0.,1.,0.)):cross(N,vec3(1.,0.,0.))),Y=cross(N,X),c=vec3(0.);float a=uR*uR,s=0.;' +
    'for(int i=0;i<160;i++){float e=(float(i)+.5)/160.,f=float(i)*2.39996323,k=sqrt((1.-e)/(1.+(a*a-1.)*e)),t=sqrt(1.-k*k);vec3 H=X*cos(f)*t+Y*sin(f)*t+N*k,L=2.*dot(N,H)*H-N;float w=dot(N,L);if(w>0.){c+=estudio(L)*w;s+=w;}}oC=vec4(c/s,1.);}',
  /* pasada auxiliar. uMo 0: sombra vista desde la luz; 1: huella en el suelo; 2 y 3: cuánto tapa el resto a cada vértice, cerrado y abierto */
  VA = CAB + 'layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;uniform mat4 uVP,uM;uniform vec4 uCo;uniform float uPi;uniform int uMo;out vec3 q;out float h,c;void main(){vec4 p=uM*vec4(aP,1.);h=max(p.y-uCo.w,0.);if(uMo>1){vec3 N=normalize(mat3(uM)*aN);c=max(dot(N,uCo.xyz),0.);q=(uVP*vec4(p.xyz+N*uPi,1.)).xyz*.5+.5;gl_PointSize=1.;gl_Position=vec4((vec2(gl_VertexID&255,gl_VertexID>>8)+.5)/128.-1.,0.,1.);}else gl_Position=uVP*p;}',
  FA = CAB + 'in float h;out vec4 oC;uniform vec4 uCo;uniform float uPi;void main(){oC=vec4(uCo.rgb,1.)*exp(-h*uPi);}',
  FV = CAB + 'in vec3 q;in float h,c;out vec4 oC;uniform vec4 uCo;uniform int uMo;uniform sampler2DShadow uS;void main(){float s=0.;for(int i=0;i<4;i++)s+=texture(uS,q+vec3(float(i&1)-.5,float(i>>1)-.5,0.)*.0016)*.25;if(uCo.y<0.)s*=1.-.6*exp(3.*h/uCo.y);oC=uMo==2?vec4(c*s,c,0.,0.):vec4(0.,0.,c*s,c);}',
  VS = CAB + 'layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=2)in vec2 aU;uniform mat4 uVP,uM;uniform float uAb;uniform sampler2D uAO;out vec3 vP,vN,vO;out vec2 vU;out float vA;void main(){vec4 p=uM*vec4(aP,1.);vP=p.xyz;vN=mat3(uM)*aN;vO=aP;vU=aU;vec4 a=texelFetch(uAO,ivec2(gl_VertexID&255,gl_VertexID>>8),0);vA=mix(a.x/max(a.y,.01),a.z/max(a.w,.01),uAb);gl_Position=uVP*p;}',
  COMUN = 'uniform vec3 uOjo,uC,uC2,uSh[9],uKd,uKi,uLd,uLi,uAz,uFo,uTin,uE0,uLc;uniform vec4 uQ,uTx,uG,uEt;uniform vec2 uRes;uniform mat4 uM,uLm;uniform float uAf,uSel,uApa,uSu,uEs,uPi,uLk,uSb,uBo;uniform int uMa,uEj;uniform sampler2D uT,uH,uE,uN,uB;uniform sampler2DShadow uS,uS2;' +
    'vec2 octo(vec3 d){d/=abs(d.x)+abs(d.y)+abs(d.z);vec2 p=d.xz;if(d.y<0.)p=(1.-abs(d.zx))*vec2(d.x<0.?-1.:1.,d.z<0.?-1.:1.);return p*.5+.5;}' +
    'vec3 difusa(vec3 n){return max(uSh[0]*.282095+(uSh[1]*n.y+uSh[2]*n.z+uSh[3]*n.x)*.488603+(uSh[4]*n.x*n.y+uSh[5]*n.y*n.z+uSh[7]*n.x*n.z)*1.092548+uSh[6]*.315392*(3.*n.z*n.z-1.)+uSh[8]*.546274*(n.x*n.x-n.y*n.y),0.);}' +
    'vec3 tira(vec2 p,int i){vec3 k=i==0?vec3(0.,0.,256.):i==1?vec3(256.,0.,128.):vec3(256.+float((i-2)&1)*64.,128.+float((i-2)>>1)*64.,64.);return textureLod(uE,(k.xy+clamp(p*k.z,.5,k.z-.5))/vec2(384.,256.),0.).rgb;}' +
    'vec3 brillo(vec3 d,float r){vec2 p=octo(d);float x=r<.14?r/.14:r<.3?1.+(r-.14)/.16:r<.5?2.+(r-.3)/.2:r<.75?3.+(r-.5)/.25:4.+(r-.75)/.25;int i=int(min(x,4.));return mix(tira(p,i),tira(p,i+1),min(x-float(i),1.));}' +
    'float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}float tomas(sampler2DShadow m,vec3 p,vec3 n,float e,float z){vec3 q=(uLm*vec4(p+n*uPi*2.2,1.)).xyz*.5+.5;q.z=min(q.z,1.)-z;if(uAf>.5){vec2 g=gl_FragCoord.xy+5.588238*uAf;q.xy+=(vec2(ign(g),ign(g.yx+vec2(47.,17.)))-.5)*e;}float s=0.;for(int i=0;i<9;i++)s+=texture(m,q+vec3(float(i%3)-1.,float(i/3)-1.,0.)*e);return s/9.;}/*sombra: lo cercano, nítida; lo lejano, ancha*/float som(sampler2DShadow m,vec3 p,vec3 n,float e){float a=tomas(m,p,n,e,0.);return uAf<.5?a:clamp(tomas(m,p,n,e*8.,.05)-(1.-a)*tomas(m,p,n,e,.05),0.,1.);}float lum(vec3 c){return dot(c,vec3(.3,.5,.2));}' +
    /* luz propia de un aro (o de un punto, si su radio es 0) sobre lo que tiene cerca */
    '\n#ifdef LED\nuniform vec4 uAr[LED];uniform vec3 uAe[LED];vec3 foco(vec3 P,vec3 N,vec3 R,vec3 dif,vec3 f0,float r){vec3 c=vec3(0.);for(int i=0;i<LED;i++){vec3 C=uAr[i].xyz,e=uAe[i],x=normalize(abs(e.y)<.9?cross(e,vec3(0.,1.,0.)):cross(e,vec3(1.,0.,0.))),y=cross(e,x);float ra=uAr[i].w,n=ra>0.?8.:1.;for(float k=0.;k<n;k++){vec3 l=C+ra*(x*cos(k*.785398)+y*sin(k*.785398))-P;float d=dot(l,l);c+=dif*max(dot(N,l)/sqrt(d)*.8+.2,0.)/(d+.03)/n;}' +
      'float b=dot(R,e),t=dot(C-P,e)/(abs(b)<.02?.02:b);vec3 q=P+R*max(t,0.)-C;q-=e*dot(q,e);vec3 l=normalize(C+ra*normalize(q+x*1e-3)-P);float a=max(r*r,.02);c+=f0*pow(max(dot(l,R),0.),1./(a*a))*(.056/(a+.06))*step(0.,t);}return c*uLc*uLk;}\n#endif\n',
  FS = CAB + 'in vec3 vP,vN,vO;in vec2 vU;in float vA;out vec4 oC;' + COMUN +
    'float pu;float fi(float f){return clamp(1.5-pu*f*1.1,0.,1.);}float n3(vec3 p){vec3 i=floor(p),f=p-i;f*=f*(3.-2.*f);vec2 g=textureLod(uN,(i.xy+vec2(37.,239.)*i.z+f.xy+.5)/256.,0.).yx;return mix(g.x,g.y,f.z);}float fbm(vec3 p){return n3(p)*.54+n3(p*2.03+7.)*.28+n3(p*4.1+3.)*.18;}FUNCIONES' +
    'float alto(vec3 o){ALTURAS return 0.;}' +
    'vec3 bulto(vec3 N,float a,float b,float c){vec3 X=dFdx(vP),Y=dFdy(vP),p=cross(Y,N),q=cross(N,X);float d=dot(X,p);return normalize(abs(d)*N-sign(d)*((b-a)*p+(c-a)*q));}' +
    'float firme(float r,vec3 n){vec3 a=dFdx(n),b=dFdy(n);return sqrt(sqrt(min(r*r*r*r+min(dot(a,a)+dot(b,b),.36)*.5,1.)));}' +
    'vec3 fres(vec3 f0,float r,float nv){vec4 k=r*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04);float a=min(k.x*k.x,exp2(-9.28*nv))*k.x+k.y;vec2 ab=vec2(-1.04,1.04)*a+k.zw;return f0*ab.x+mix(vec3(clamp(50.*f0.g,0.,1.)),f0,step(.2,f0.r)*.7)*ab.y;}' +
    'float tapa(float nv,float ao,float r){return clamp(pow(nv+ao,exp2(-16.*r-1.))-1.+ao,0.,1.);}float piso(vec3 d){return d.y<0.?1.-.62*exp(3.*max(vP.y-uSu,0.)/d.y):1.;}' +
    '\n#ifdef TRANS\nvec4 vaso(vec3 N,vec3 V){float nv=max(dot(N,V),1e-3),F=.04+.96*pow(1.-nv,5.);vec3 R=reflect(-V,N),s=brillo(R,uQ.x)*F*piso(R);s*=1.+2.5*smoothstep(1.5,4.,lum(s)/F);' +
      /* líquido: el rayo entra, se dobla, cruza el cilindro uG = (radio, abajo, arriba) y vuelve a doblarse al salir. Lo que recorre decide el color */
      'if(uMa==LIQ){float z=length(uM[1].xyz),n=1.47,rr=uG.x*z;vec3 e=uM[1].xyz/z,c=vP-uM[3].xyz,T=refract(-V,N,1./n);float y=dot(c,e),ty=dot(T,e);vec3 h=c-e*y,k=T-e*ty,Z;float a=max(dot(k,k),1e-4),b=dot(h,k),t=(sqrt(max(b*b-a*(dot(h,h)-rr*rr),0.))-b)/a,f=((ty<0.?uG.y:uG.z)*z-y)/(abs(ty)<1e-4?1e-4:ty);if(f<t&&f>0.){t=f;Z=e*sign(ty);}else Z=normalize(h+k*t);vec3 X=vP+T*t,S=refract(T,-Z,n);if(dot(S,S)<.1)S=reflect(T,-Z);' +
        'vec3 q=exp(log(max(uC,vec3(.002)))*(.10+.90*pow(t/(2.*rr),1.7))),B=pow(brillo(S,.20)*piso(S),vec3(1.5))*.75,m=(inverse(uM)*vec4(X,1.)).xyz;' +
        /* la etiqueta, vista por detrás */
        'if(uEt.x>0.)B=mix(B,vec3(.40,.38,.34),.85*(1.-smoothstep(uEt.x-.012,uEt.x+.012,abs(atan(m.x,m.z))))*smoothstep(uEt.y-.01,uEt.y+.01,m.y)*(1.-smoothstep(uEt.z-.01,uEt.z+.01,m.y)));' +
        'return vec4(B*q+uKi*pow(q,vec3(.8))*pow(max(dot(Z,-uKd),0.),3.)*.9+uC2*(difusa(N)+difusa(-V))*.5*(1.-.7*q)*uTx.w+s*smoothstep(.9,.98,dot(N,e)),1.);}' +
      /* vidrio: reflejo nítido y, donde la mirada solo cruza pared, el plató doblado: el filo claro y oscuro de un vaso */
      'bool f=gl_FrontFacing;float p=sqrt(max(1.-nv*nv,0.)),e=vU.x<-.5?1.:uG.w>0.?smoothstep(1.-uG.w*1.15,1.-uG.w*.55,p):smoothstep(.80,.99,p)*.7,d=2.*(acos(nv)-asin(p/1.5)),z=uG.y>-8.?smoothstep(uG.y,uG.y-.025,vO.y):0.;e=max(e,z*.5*(.6+.8*smoothstep(.2,.9,abs(dot(N,uKd)))));vec3 S=-V*cos(d)+normalize(nv*V-N+1e-4)*sin(d),k=mix(mix(vec3(1.),uC,.35+.65*e),uC2,z*mix(.25,.85,smoothstep(uG.y-.10,uG.y,vO.y))),b=brillo(S,.06)*k;' +
      'float a=clamp(.022+.80*e*(f?1.:.45)+uTx.w,0.,.94);return vec4(b*a*.92+s*(f?1.:.55),a);}\n#endif\n' +
    'void main(){vec3 V=normalize(uOjo-vP),N=normalize(vN);if(!gl_FrontFacing)N=-N;pu=length(fwidth(vO))*uEs;' +
      '\n#ifdef TRANS\nif(uMa>=LIQ0){vec4 c=vaso(N,V);c.rgb+=uAz*uSel*.10*c.a;oC=mix(c,vec4(uFo,1.)*c.a,uApa*.45);return;}\n#endif\n' +
      'vec3 G=N,o=vO*uEs,al=uC,em=vec3(0.),f0=vec3(.04);float ru=uQ.x,me=uQ.y,ba=uQ.z,rb=uQ.w,ao=clamp(vA,0.,1.),ss=0.,te=0.,an=0.,tx=step(-.5,vU.x);vec4 hh=vec4(0.);' +
      '\n#ifdef TEX\nif(uTx.x*tx>.5){vec4 t=texture(uT,vU,uAf>.5?-.8:0.);al=mix(al,t.rgb,t.a);}if(uTx.y*tx!=0.)hh=texture(uH,vU);\n#endif\nMATERIALES' +
      '\n#ifdef TEX\nif(uTx.y*tx!=0.){me=mix(me,1.,hh.g);al=mix(al,uC2,hh.g);ru=mix(ru,.20,hh.g);ba=max(ba,hh.b);rb=mix(rb,.06,hh.b);}\n#endif\n' +
      '{vec3 X=dFdx(o),Y=dFdy(o);float a=alto(o),b=alto(o+X),c=alto(o+Y);\n#ifdef TEX\nif(uTx.y*tx!=0.){float k=uTx.y*uEs;a+=k*hh.r;b+=k*texture(uH,vU+dFdx(vU)).r;c+=k*texture(uH,vU+dFdy(vU)).r;}\n#endif\nN=bulto(N,a/uEs,b/uEs,c/uEs);}' +
      'vec3 dif=al*(1.-me),B=N;f0=mix(f0,al,me);float nv=max(dot(N,V),1e-3),r2=firme(ru,G);' +
      'if(an>0.){vec3 a=uEj==2||uEj==4?cross(uM[uEj/2].xyz,vP-uM[3].xyz):uM[min(uEj,2)].xyz;a=normalize(a-G*dot(a,G)+1e-5);B=normalize(mix(N,cross(cross(a,V),a),an*smoothstep(0.,.3,length(cross(a,G)))));}' +
      'vec3 R=reflect(-V,B);float ho=min(1.+dot(R,G),1.),cl=dot(N,uLd),v=cl>-.4?som(uS,vP,G,uAf>.5?.0022:.0021):0.;' +
      '\n#ifdef TRANS\nvec3 pasa=v*mix(uTin,vec3(1.),som(uS2,vP,G,.002));\n#else\nvec3 pasa=vec3(v);\n#endif\n' +
      /* difusa: en marcha, la horneada menos la sombra principal; afinando, una luz por fotograma */
      'float w=mix(max(cl,0.),pow(max((cl+.45)/1.45,0.),1.5)*.78,ss);vec3 L=uAf>.5?uLi*w*pasa*piso(uLd)+(1.-ao)*difusa(N)*al*.30+ss*.14*al*difusa(-N):max(difusa(N)-uLi*w*(1.-pasa),0.)*mix(ao,1.,.25*ss)+(1.-ao)*difusa(N)*al*.22+ss*al*.14*difusa(-N);' +
      'float oc=tapa(nv,ao,r2)*piso(R)*ho*ho,vr=dot(R,uLd);oc*=uAf>.5?(vr>0.&&cl>0.?mix(.35,1.,v):1.):mix(1.,v,.55*max(vr,0.));' +
      'vec3 c=dif*L+fres(f0,r2,nv)*brillo(R,r2)*oc;if(te>0.)c+=(al*.6+.06)*pow(1.-nv,3.)*difusa(N)*ao*.55;' +
      'if(ba>0.){float n2=max(dot(G,V),1e-3),F=(.04+.96*pow(1.-n2,5.))*ba;vec3 q=reflect(-V,normalize(mix(G,N,.35)));c=c*(1.-F)+F*brillo(q,firme(rb,G))*tapa(n2,ao,.1)*piso(q)*mix(1.,v,.3);}' +
      '\n#ifdef LED\nc+=foco(vP,N,R,dif,f0,r2)*mix(ao,1.,.2);\n#endif\n' +
      'c+=em+uAz*uSel*(.012+.24*pow(1.-nv,2.5));oC=vec4(mix(c,uFo,uApa*.45),1.);}',
  /* suelo: solo sombra. La de un líquido sale teñida */
  VF = CAB + 'uniform mat4 uVP;uniform vec4 uCa;uniform float uSu;out vec3 vP;void main(){vP=vec3(uCa.x+(float(gl_VertexID&1)*2.-1.)*uCa.w*3.2,uSu,uCa.z+(float(gl_VertexID>>1)*2.-1.)*uCa.w*3.2);gl_Position=uVP*vec4(vP,1.);}',
  FF = CAB + 'in vec3 vP;out vec4 oC;uniform vec4 uCa;' + COMUN + 'vec2 huella(vec2 p,float l,float s){vec2 a=vec2(0.);for(int i=0;i<25;i++){vec2 k=vec2(float(i%5)-2.,float(i/5)-2.);a+=textureLod(uB,p+k*s/256.,l).rg*exp(-dot(k,k)*.35);}return a*.1145;}' +
    'void main(){vec3 U=vec3(0.,1.,0.);float w=lum(uLi)*max(uLd.y,0.)/lum(uE0);vec2 oc;' +
    'if(uAf>.5){float e=.003+.004/max(uLd.y,.12),v=som(uS,vP,U,e),v2=1.;\n#ifdef TRANS\nv2=som(uS2,vP,U,e);\n#endif\noc=w*vec2(1.-v,v*(1.-v2));}else{vec2 p=(vP.xz-uCa.xz)/uCa.w*.5+.5,a=huella(p,1.5,2.6),b=huella(p,4.,15.),s=huella(p+uLd.xz/uLd.y*.15,3.2,10.);a=1.-(1.-.85*a*a)*(1.-.7*b);oc=w*vec2(s.x,s.y*(1.-s.x))+(1.-w)*vec2(a.x,a.y*(1.-a.x));}' +
    'oc.y*=1.6;float m=min(uTin.r,min(uTin.g,uTin.b)),a=uSb*(oc.x+oc.y*(1.-m));vec3 c=uFo*(uTin-m)*oc.y*uSb;' +
    '\n#ifdef LED\nc+=foco(vP,U,U,max(uFo,.03),vec3(0.),1.);\n#endif\n' +
    'vec2 e=min(gl_FragCoord.xy,uRes-gl_FragCoord.xy)/uRes;oC=vec4(c,a)*smoothstep(0.,uBo,e.x)*smoothstep(0.,uBo,e.y)*(1.-smoothstep(.55,1.5,length(vP.xz-uCa.xz)/uCa.w));}',
  /* a la pantalla: tono neutro de Khronos (no vira el color de marca) y mezcla exacta con el color de la página: sombras, vidrios y brillos salen como se verían encima */
  FX = CAB + 'out vec4 oC;uniform sampler2D uR,uA;uniform vec3 uFo;uniform vec2 uW;vec3 rgb(vec3 c){return mix(c*12.92,1.055*pow(max(c,1e-4),vec3(.41667))-.055,step(.0031308,c));}vec3 tono(vec3 c){float x=min(c.r,min(c.g,c.b)),q;c-=x<.08?x-6.25*x*x:.04;q=max(c.r,max(c.g,c.b));if(q<.76)return c;float n=1.-.0576/(q-.52);return mix(vec3(n),c*n/q,1./(.15*(q-n)+1.));}' +
    'void main(){ivec2 p=ivec2(gl_FragCoord.xy);if(uW.y<0.){oC=min(texelFetch(uR,p,0),vec4(12.));return;}vec4 z0=texelFetch(uA,p,0)*uW.x,s=z0;if(uW.y>0.&&z0.a<.98){float w=1.;for(int i=0;i<9;i++){vec4 q=texelFetch(uA,p+ivec2(i%3,i/3)-1,0)*uW.x;if(i!=4&&distance(q,z0)<.035){s+=q;w++;}}s/=w;}vec4 t=max(mix(texelFetch(uR,p,0),s,uW.y),0.);float a=min(t.a,1.);vec3 f=rgb(uFo),r=clamp(rgb(uFo*(1.-a)+a*tono(min(t.rgb/max(a,1e-4),2.))+max(t.rgb-2.*a,0.)),0.,1.),k=max(1.-r/max(f,.004),(r-f)/max(1.-f,.004));float z=t.a>.999?1.:clamp(max(k.r,max(k.g,k.b)),0.,1.);' +
    'oC=vec4(clamp(r-f*(1.-z)+(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.*step(.002,z),0.,z),z);}',
  FUN = { raya: 'float raya(vec3 o){vec3 q=uEj==0?o:uEj==1?o.yxz:uEj==2?vec3(atan(o.x,o.z)*.5,length(o.xz),o.y):uEj==4?vec3(atan(o.x,o.y)*.5,length(o.xy),o.z):o.zyx;return n3(q*vec3(4.,330.,330.))*.6+n3(q*vec3(9.,140.,140.)+4.)*.4;}',
    hilo: 'vec2 hilo(vec3 o){vec3 n=abs(cross(dFdx(vO),dFdy(vO)));vec2 t=(n.z>n.x&&n.z>n.y?o.xy:n.x>n.y?o.zy:o.xz)*52.,i=floor(t);float u=sin(t.x*3.14159),w=sin(t.y*3.14159),k=mod(i.x+i.y,2.);return vec2(mix(abs(u)*(.55+.45*abs(w)),abs(w)*(.55+.45*abs(u)),k),n3(vec3(i*.37,k*9.)));}',
    poro: 'float poro(vec3 o){float a=abs(n3(o*46.)-.5),b=abs(n3(o*71.+5.)-.5);return smoothstep(0.,.16,min(a,b*1.1))*(.82+.18*n3(o*180.));}' };

/* ════════ 5 · TALLER ════════ lo que comparten las escenas de un mismo contexto: programas, luz, ruido y lienzos intermedios */
let compartido = null;
function Taller(cv) {
  const g = cv.getContext('webgl2', { alpha: true, antialias: false, depth: false, premultipliedAlpha: true, powerPreference: 'high-performance' }); if (!g || g.isContextLost()) return null;
  if (!g.getExtension('EXT_color_buffer_float') && !g.getExtension('EXT_color_buffer_half_float')) return null;
  const Z = g.TEXTURE_2D, inf = g.getExtension('WEBGL_debug_renderer_info'), par = g.getExtension('KHR_parallel_shader_compile'), ani = g.getExtension('EXT_texture_filter_anisotropic'), HF = [g.RGBA16F, g.RGBA, g.HALF_FLOAT], R8 = [g.RGBA8, g.RGBA, g.UNSIGNED_BYTE],
    T = { g, cv, w: 0, h: 0, prog: {}, luz: {}, lenta: /swiftshader|llvmpipe|softpipe|software|basic render/i.test(inf ? g.getParameter(inf.UNMASKED_RENDERER_WEBGL) : '') },
    prog = (v, f, d = '') => { const p = g.createProgram(), s = [v, f].map((t, i) => { const x = g.createShader(i ? g.FRAGMENT_SHADER : g.VERTEX_SHADER); g.shaderSource(x, t.replace('precision', d + 'precision')); g.compileShader(x); g.attachShader(p, x); return x; }); g.linkProgram(p); return { p, s }; },
    tex = (f, w, h, dt, fil, o = {}) => { const t = g.createTexture(); g.bindTexture(Z, t); g.texImage2D(Z, 0, f[0], w, h, 0, f[1], f[2], dt || null); [[g.TEXTURE_MIN_FILTER, o.mip || fil], [g.TEXTURE_MAG_FILTER, fil], [g.TEXTURE_WRAP_S, o.rep || g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, o.rep || g.CLAMP_TO_EDGE]].forEach(q => g.texParameteri(Z, q[0], q[1])); return t; },
    marco = (c, d) => { const f = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, f); if (c) g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, Z, c, 0); else { g.drawBuffers([g.NONE]); g.readBuffer(g.NONE); } if (d) g.framebufferTexture2D(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, Z, d, 0); return f; };
  /* usar un programa devuelve pon(nombre, valor). Los errores no se preguntan hasta aquí: preguntar antes frena el arranque */
  T.usa = P => {
    if (!P.u) { if (!g.getProgramParameter(P.p, g.LINK_STATUS)) { if (g.isContextLost()) throw 0; throw new Error(P.s.map(s => g.getShaderInfoLog(s)).join('\n') + g.getProgramInfoLog(P.p)); }
      P.u = {}; for (let i = 0, n = g.getProgramParameter(P.p, g.ACTIVE_UNIFORMS); i < n; i++) { const a = g.getActiveUniform(P.p, i), l = g.getUniformLocation(P.p, a.name); P.u[a.name.replace('[0]', '')] = { [g.FLOAT]: v => g.uniform1f(l, v), [g.FLOAT_VEC2]: v => g.uniform2fv(l, v), [g.FLOAT_VEC3]: v => g.uniform3fv(l, v), [g.FLOAT_VEC4]: v => g.uniform4fv(l, v), [g.FLOAT_MAT4]: v => g.uniformMatrix4fv(l, false, v) }[a.type] || (v => g.uniform1i(l, v)); } }
    g.useProgram(P.p); return (k, v) => { const f = P.u[k]; if (f) f(v); };
  };
  T.hecho = P => !par || g.isContextLost() || g.getProgramParameter(P.p, par.COMPLETION_STATUS_KHR);
  T.ata = (i, t) => { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(Z, t); };
  [T.s, T.s2] = [0, 1].map(() => { const t = tex([g.DEPTH_COMPONENT24, g.DEPTH_COMPONENT, g.UNSIGNED_INT], 1024, 1024, null, g.LINEAR); g.texParameteri(Z, g.TEXTURE_COMPARE_MODE, g.COMPARE_REF_TO_TEXTURE); return { t, f: marco(null, t) }; });
  T.vacia = tex(R8, 1, 1, new Uint8Array(4).fill(255), g.LINEAR); T.b = tex(R8, 256, 256, null, g.LINEAR, { mip: g.LINEAR_MIPMAP_LINEAR }); T.fb = marco(T.b);
  { const n = 65536, a = new Uint8Array(n), d = new Uint8Array(n * 4); let s = 7, i; for (i = 0; i < n; i++) { s = s * 16807 % 2147483647; a[i] = s >> 8; } for (i = 0; i < n; i++) { d[i * 4 + 1] = a[i]; d[i * 4] = a[(((i >> 8) + 239) & 255) * 256 + (((i & 255) + 37) & 255)]; } T.ruido = tex(R8, 256, 256, d, g.LINEAR, { rep: g.REPEAT }); }
  T.vao0 = g.createVertexArray(); T.px = prog(VT, FX); T.pa = prog(VA, FA); T.pv = prog(VA, FV); T.todo = () => { g.bindVertexArray(T.vao0); g.drawArrays(g.TRIANGLES, 0, 3); };
  /* el plató se hornea una vez por tipo de luz */
  T.pide = L => { const k = typeof L === 'string' ? L : JSON.stringify(L); if (!T.luz[k]) { const l = T.luz[k] = plato(LUZ[L] || L, NL); l.p = prog(VT, FE.replace('ESTUDIO', l.glsl)); } return T.luz[k]; };
  T.hornea = l => { if (l.t) return; l.t = tex(HF, 384, 256, null, g.LINEAR); const f = marco(l.t), u = T.usa(l.p); g.disable(g.DEPTH_TEST); g.disable(g.BLEND); [[0, 0, 256, 0], [256, 0, 128, .14], [256, 128, 64, .3], [320, 128, 64, .5], [256, 192, 64, .75], [320, 192, 64, 1]].forEach(q => { g.viewport(q[0], q[1], q[2], q[2]); u('uR', q[3]); T.todo(); }); g.deleteFramebuffer(f); };
  /* programa de una escena: solo sus materiales */
  T.escena = (ms, d) => { const k = ms + d; if (T.prog[k]) return T.prog[k]; const s = ms.map(m => MAT[m].h + MAT[m].f).join(), junta = f => ms.map(f).join(''), v = ms.findIndex(m => MAT[m].v);
    const f = FS.replace('FUNCIONES', Object.keys(FUN).map(n => s.indexOf(n + '(') > -1 ? FUN[n] : '').join('')).replace('ALTURAS', junta((m, i) => MAT[m].h ? 'if(uMa==' + i + ')return ' + MAT[m].h + ';' : '')).replace('MATERIALES', junta((m, i) => MAT[m].f ? 'if(uMa==' + i + '){' + MAT[m].f + '}' : ''));
    if (v > -1) d += '#define TRANS\n#define LIQ0 ' + v + '\n#define LIQ ' + ms.indexOf('liquido') + '\n'; return T.prog[k] = { m: prog(VS, f, d), f: prog(VF, FF, d) }; };
  T.imagen = (src, color) => { const t = g.createTexture(); g.bindTexture(Z, t); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true); g.texImage2D(Z, 0, color ? g.SRGB8_ALPHA8 : g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, src); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); g.generateMipmap(Z); g.texParameteri(Z, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); if (ani) g.texParameterf(Z, ani.TEXTURE_MAX_ANISOTROPY_EXT, 8); return t; };
  T.nuevoAO = () => { const t = tex(HF, 256, AH, null, g.NEAREST); return { t, f: marco(t) }; };
  /* lienzos intermedios: crecen hasta la escena mayor y se comparten */
  let viejo; T.talla = (w, h) => { if (w <= T.w && h <= T.h) return; w = T.w = max(w, T.w); h = T.h = max(h, T.h); if (viejo) viejo(); T.duenyo = null;
    const F = g.FRAMEBUFFER, R = g.RENDERBUFFER, rb = (fb, a, f, m) => { const r = g.createRenderbuffer(); g.bindRenderbuffer(R, r); if (m) g.renderbufferStorageMultisample(R, min(4, g.getParameter(g.MAX_SAMPLES)), f, w, h); else g.renderbufferStorage(R, f, w, h); g.bindFramebuffer(F, fb); g.framebufferRenderbuffer(F, a, R, r); return r; };
    const ts = [0, 0, 0].map(() => tex(HF, w, h, null, g.NEAREST)), fs = ts.map(t => marco(t)); [T.tR, T.tI, T.tA] = ts; [T.fR, T.fI, T.fA] = fs; fs.push(T.fM = g.createFramebuffer()); const rs = [rb(T.fM, g.COLOR_ATTACHMENT0, g.RGBA16F, 1), rb(T.fM, g.DEPTH_ATTACHMENT, g.DEPTH_COMPONENT24, 1), rb(T.fI, g.DEPTH_ATTACHMENT, g.DEPTH_COMPONENT24)];
    viejo = () => { fs.forEach(f => g.deleteFramebuffer(f)); ts.forEach(t => g.deleteTexture(t)); rs.forEach(r => g.deleteRenderbuffer(r)); }; };
  return T;
}

/* ════════ 6 · MOVIMIENTO ════════ muelles y un solo bucle para todas las escenas; se duerme cuando nada cambia */
class Muelle { constructor(x, k = 90, c = 16) { this.x = this.to = x; this.v = 0; this.k = k; this.c = c; }
  paso(dt) { if (this.x === this.to && !this.v) return false; for (let n = Math.ceil(dt / .012), d = dt / n; n--;) { this.v += ((this.to - this.x) * this.k - this.v * this.c) * d; this.x += this.v * d; } if (abs(this.v) < 8e-4 && abs(this.to - this.x) < 4e-4) this.ya(); return true; }
  ya() { this.x = this.to; this.v = 0; } }
const escenas = []; let corre = false, ult = 0, rueda = -1e3; W.addEventListener('scroll', () => { rueda = W.performance.now(); }, { passive: true, capture: true });   // mientras la página se mueve no se afina
const despierta = () => { if (!corre) { corre = true; ult = 0; W.requestAnimationFrame(bucle); } };
function bucle(t) { const real = ult ? (t - ult) / 1000 : 1 / 60, dt = lim(real, .001, .05), L = escenas.filter(s => s.viva && s.ve && !D.hidden); ult = t; let v = false, m = false; for (const s of L) { const r = s.paso(dt, real); if (r) v = true; if (r === 1) m = true; } if (!m && t - rueda < 180) v = v || L.some(s => !s.estado().parada); else if (!m) for (const s of L) if (s.afina()) { v = true; break; } if (v) W.requestAnimationFrame(bucle); else corre = false; }
const mul = (a, b) => { const o = new Float32Array(16); for (let i = 0; i < 16; i += 4) for (let j = 0; j < 4; j++) o[i + j] = a[j] * b[i] + a[4 + j] * b[i + 1] + a[8 + j] * b[i + 2] + a[12 + j] * b[i + 3]; return o; },
  /* sitio, giros (z · y · x) y escala */
  pose = (p, r, e) => { const [a, c, f] = r.map(cos), [b, d, h] = r.map(sen); return [f * c * e, h * c * e, -d * e, 0, (f * d * b - h * a) * e, (h * d * b + f * a) * e, c * b * e, 0, (f * d * a + h * b) * e, (h * d * a - f * b) * e, c * a * e, 0, ...p, 1]; },
  por = (m, p) => [0, 1, 2, 3].map(i => m[i] * p[0] + m[i + 4] * p[1] + m[i + 8] * p[2] + m[i + 12]), ESQ = [];
for (let k = 0; k < 27; k++) if (k !== 13) ESQ.push([k % 3 - 1, Math.floor(k / 3) % 3 - 1, Math.floor(k / 9) - 1]);

/* ════════ 7 · ESCENA ════════ */
function Kit3D(cv, op) {
  const caja = cv.parentNode, red = W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches, S = { cv, viva: false, ve: true }, ima = caja.querySelector('img'), previa = ima && ima.naturalWidth > 1 && !(op && op.entrada),
    o = S.o = Object.assign({ luz: 'claro', fondo: '#ffffff', acento: '#2f6fed', giro: -.45, cabeceo: .16, tope: 1.2, libre: false, vuelve: 2.2, margen: [.05, .05, .09, .05], abierto: 0, sombra: .92, borde: .14, dpr: 2, entrada: previa ? 0 : {}, escalon: .05, encendido: 1, lente: 5.2, zoom: 1, partir: .2 }, op);
  let T = null, P, L, vao, AO, w = 1, h = 1, cal = 0, lento = 0, quieto = false, sucia = true, horneado = false, n = 0, cam, listo = false, cx2 = null, e3 = +o.abierto, coge = null, iner = 0, base = 0, tv = 0, cuenta = 0, NA = NL, suelo = 1e9, nv = 0;
  const m1 = (x, k, c) => new Muelle(x, k, c), gy = m1(0, 70, 17), gp = m1(0, 70, 17), yaw = m1(o.giro, 30, 10), cab = m1(o.abierto && o.cabeceoAb || o.cabeceo, 40, 13), [zo, sx, sy] = [1, 0, 0].map(x => m1(x, 46, 13.5)), acm = m1(0, 26, 10.2), esc = m1(1, 60, 13), led = m1(+o.encendido, 60, 15), fondo = lin(o.fondo), azul = lin(o.acento), V = [], I = [], mats = [];

  /* ---- piezas: { k, partes: [[malla, { m, c, c2, ru, tex, rel… }], …], en: sitio, ab: sitio abierto, gira, giraAb, ancla, sal, luz } ---- */
  const Z = o.piezas.map((p, i) => {
    const z = Object.assign({ k: 'p' + i, en: [0, 0, 0], gira: [0, 0, 0], sal: .12, toca: true, i }, p), s = k => m1(0, k, 15); z.ab = z.ab || z.en; z.giraAb = z.giraAb || z.gira; z.ext = []; z.desde = nv; z.fin = e3; z.espera = 0;
    z.trozos = z.partes.map(([m, a]) => { a = typeof a === 'string' ? { m: a } : a; const M = MAT[a.m]; if (!M) throw new Error('Kit3D: no existe el material ' + a.m); if (mats.indexOf(a.m) < 0) mats.push(a.m); if (o.partir) m = m.copia().parte(o.partir); const d = I.length, v = m.v; for (const x of m.i) I.push(x + nv); for (const x of v) V.push(x); nv += m.n;
      /* puntos extremos: bastan para encuadrar sin recortar ni sobrar */
      const ex = new Set(ESQ.map(([a, b, c]) => { let r = -1e9, q = 0; for (let k = 0; k < v.length; k += 8) { const s = v[k] * a + v[k + 1] * b + v[k + 2] * c; if (s > r) { r = s; q = k; } } return q; })); ex.forEach(k => z.ext.push([v[k], v[k + 1], v[k + 2]]));
      const q = M.q.slice(), c = lin(a.c || '#cccccc'), f = a.lleno || [1, -9, 9]; [a.ru, a.me, a.ba, a.rb].forEach((x, j) => { if (x !== undefined) q[j] = x; });
      return { d, n: m.i.length, a, q, c, c2: a.c2 ? lin(a.c2) : a.m === 'madera' ? c.map((x, j) => x * [.50, .40, .30][j]) : c, v: M.v || 0, eje: { x: 0, y: 1, vuelta: 2, z: 3, vueltaZ: 4 }[a.eje || (a.m === 'madera' ? 'y' : 'x')], G: [f[0], f[1], f[2], a.pared || 0], et: [...(a.etiqueta || [0, 0, 0]), 0] }; });
    z.hasta = nv; z.mab = m1(e3, 46 - i * 1.2, 11.5); z.msel = s(130); z.mapa = s(90); z.ex = [0, 1, 2, 3, 4, 5].map(() => s(z.muelle || 120)); return z; });
  if (nv > 256 * AH) throw new Error('Kit3D: ' + nv + ' vértices; caben ' + 256 * AH);
  mats.sort((a, b) => (MAT[a].v || 0) - (MAT[b].v || 0));                       // líquido y vidrio, al final
  const trans = mats.some(m => MAT[m].v), luces = Z.filter(z => z.luz), liq = Z.map(z => z.trozos.find(t => t.v === 1)).find(Boolean), tintar = c => c.map(x => Math.pow(x, .55) * .62); let tinte = liq ? tintar(liq.c) : [.93, .95, .95];
  Object.assign(S, { triangulos: I.length / 3, vertices: nv, materiales: mats });

  /* matriz de una pieza; q = 'x' (donde está) o 'to' (adonde va) */
  const matriz = (z, q, giro) => { const a = q === 'x' ? z.mab.x : z.fin, s = z.msel[q], e = esc[q] * (1 + s * .035), c = cos(giro), d = sen(giro), E = (A, B, j) => [0, 1, 2].map(i => mez(A[i], B[i], a) + z.ex[i + j][q]); return mul([c, 0, -d, 0, 0, 1, 0, 0, d, 0, c, 0, 0, 0, z.sal * s, 1], pose(E(z.en, z.ab, 0), E(z.gira, z.giraAb, 3), e)); };
  /* suelo, centro y radio contando cerrado y abierto */
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const v of [0, 1]) Z.forEach(z => { z.fin = v; const m = matriz(z, 'to', 0); z.ext.forEach(p => { const q = por(m, p); for (let i = 0; i < 3; i++) { lo[i] = min(lo[i], q[i]); hi[i] = max(hi[i], q[i]); } if (!v || o.sueloAbierto) suelo = min(suelo, q[1]); }); z.fin = e3; });
  const cy = (lo[1] + hi[1]) / 2, rad = hyp(max(-lo[0], hi[0]), (hi[1] - lo[1]) / 2, max(-lo[2], hi[2])), DIS = rad * o.lente; if (typeof o.suelo === 'number') suelo = o.suelo; suelo -= o.flota || 0;

  /* la cámara está quieta y la pieza gira; zoom y desplazamiento los pone el encuadre */
  function camara(q, jx = 0, jy = 0) { const a = cab[q] + gp[q], c = cos(a), s = sen(a), n0 = DIS - rad * 2.6, f = DIS + rad * 3.6; return { ojo: [0, cy + s * DIS, c * DIS], vp: (z, X, Y) => mul([z / w * h, 0, 0, 0, 0, z, 0, 0, -X - jx, -Y - jy, (f + n0) / (n0 - f), -1, 0, 0, 2 * f * n0 / (n0 - f), 0], [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, -c * cy, -s * cy - DIS, 1]) }; }
  function marco(q, giro) { const vp = camara(q).vp(1, 0, 0), b = [9, -9, 9, -9]; Z.forEach(z => { if (z.oculta) return; const m = mul(vp, matriz(z, q, giro)); z.ext.forEach(p => { const r = por(m, p), x = r[0] / r[3], y = r[1] / r[3]; b[0] = min(b[0], x); b[1] = max(b[1], x); b[2] = min(b[2], y); b[3] = max(b[3], y); }); }); return b; }
  /* encuadre en reposo, dentro de los márgenes [arriba, derecha, abajo, izquierda] en tanto por uno */
  function reposo() { const b = marco('to', yaw.to), m = typeof o.margen === 'function' ? o.margen(cv.clientWidth, cv.clientHeight, !!e3) : o.margen, H = [2 * m[3] - 1, 1 - 2 * m[1], 2 * m[2] - 1, 1 - 2 * m[0]], z = zo.to = min((H[1] - H[0]) / (b[1] - b[0]), (H[3] - H[2]) / (b[3] - b[2])) * o.zoom; sx.to = (H[0] + H[1] - z * (b[0] + b[1])) / 2; sy.to = o.abajo ? H[2] - z * b[2] : (H[2] + H[3] - z * (b[2] + b[3])) / 2;
    if (acer) { const q = pieza(acer.k), r = por(mul(camara('to').vp(1, 0, 0), matriz(q, 'to', yaw.to + gy.to)), acer.p || q.ancla || [0, 0, 0]), f = zo.to = z * acer.f; sx.to = acer.x - f * r[0] / r[3]; sy.to = acer.y - f * r[1] / r[3]; } }
  /* y que nada se corte al girar o al abrirse: si hace falta, se aparta y se corre lo justo */
  function encuadra() { const b = marco('x', yaw.x + gy.x), z = min(zo.x, 1.97 / (b[1] - b[0]), 1.955 / (b[3] - b[2])); cam = [z, lim(sx.x, -.985 - z * b[0], .985 - z * b[1]), lim(sy.x, -.97 - z * b[2], .985 - z * b[3])]; const k = lim(acm.x, 0, 1); if (k > 0) cam = cam.map((c, i) => mez(c, [zo.x, sx.x, sy.x][i], k)); }
  const fijaYa = () => { [zo, sx, sy].forEach(m => m.ya()); encuadra(); if (o.alPintar) o.alPintar(anclas()); };

  /* ---- gráfica ---- */
  function monta() {
    const g = T.g; P = T.escena(mats, (luces.length ? '#define LED ' + luces.length + '\n' : '') + (Z.some(z => z.trozos.some(t => t.a.tex || t.a.rel)) ? '#define TEX\n' : '')); L = T.pide(o.luz); horneado = listo = false;
    vao = g.createVertexArray(); g.bindVertexArray(vao); [[g.ARRAY_BUFFER, new Float32Array(V)], [g.ELEMENT_ARRAY_BUFFER, new Uint32Array(I)]].forEach(b => { g.bindBuffer(b[0], g.createBuffer()); g.bufferData(b[0], b[1], g.STATIC_DRAW); });
    [3, 3, 2].forEach((k, i) => { g.enableVertexAttribArray(i); g.vertexAttribPointer(i, k, g.FLOAT, false, 32, i * 12); }); g.bindVertexArray(null);
    AO = T.nuevoAO(); Z.forEach(z => z.trozos.forEach(t => { t.t = t.a.tex && T.imagen(t.a.tex, true); t.h = t.a.rel && T.imagen(t.a.rel); }));
  }
  const dib = t => T.g.drawElements(T.g.TRIANGLES, t.n, T.g.UNSIGNED_INT, t.d * 4), cada = f => Z.forEach(z => { if (!z.oculta) z.trozos.forEach(t => f(t, z)); });
  /* mirar desde la luz d, con la bola B = [centro, radio] justa */
  function desde(d, B) { const x = nor(cruz(abs(d[1]) < .95 ? [0, 1, 0] : [1, 0, 0], d)), y = cruz(d, x), r = B[3] * 1.02; return [x[0] / r, y[0] / r, -d[0] / r, 0, x[1] / r, y[1] / r, -d[1] / r, 0, x[2] / r, y[2] / r, -d[2] / r, 0, -pto(x, B) / r, -pto(y, B) / r, pto(d, B) / r, 1]; }
  function esferaDe(M) { const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9], q = []; Z.forEach(z => { if (!z.oculta) z.ext.forEach(p => { const r = por(M[z.i], p); q.push(r); for (let k = 0; k < 3; k++) { a[k] = min(a[k], r[k]); b[k] = max(b[k], r[k]); } }); }); const c = a.map((x, k) => (x + b[k]) / 2); return [...c, max(.01, ...q.map(r => hyp(r[0] - c[0], r[1] - c[1], r[2] - c[2])))]; }
  function mapa(m, LM, M, tipo, todo) { const g = T.g, u = T.usa(T.pa); g.bindFramebuffer(g.FRAMEBUFFER, m.f); g.viewport(0, 0, 1024, 1024); g.enable(g.DEPTH_TEST); g.depthMask(true); g.clear(g.DEPTH_BUFFER_BIT); g.bindVertexArray(vao); g.disable(g.BLEND); g.enable(g.POLYGON_OFFSET_FILL); g.polygonOffset(1.5, 3); u('uVP', LM); u('uMo', 0); cada((t, z) => { if (t.v !== tipo || todo && (z.luz || t.a.fina)) return; u('uM', M[z.i]); dib(t); }); g.disable(g.POLYGON_OFFSET_FILL); }
  /* cuánto se tapan entre sí, vértice a vértice: 40 direcciones con el mismo mapa de sombra, cerrado y abierto */
  function hornea() {
    const g = T.g, ms = [esc, ...Z.map(z => z.mab), ...Z.flatMap(z => z.ex)], x = ms.map(m => m.x); T.hornea(L); g.bindFramebuffer(g.FRAMEBUFFER, AO.f); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); ms.forEach((m, i) => m.x = i ? 0 : 1);
    for (const v of [0, 1]) { Z.forEach(z => z.mab.x = v); const M = Z.map(z => matriz(z, 'x', 0)), B = esferaDe(M); for (let k = 0; k < 40; k++) { const y = 1 - (k + .5) / 20, r = Math.sqrt(1 - y * y), d = [r * cos(k * 2.39996), y, r * sen(k * 2.39996)], LM = desde(d, B); mapa(T.s, LM, M, 0, 1);
      const u = T.usa(T.pv); g.bindFramebuffer(g.FRAMEBUFFER, AO.f); g.viewport(0, 0, 256, AH); g.disable(g.DEPTH_TEST); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE); T.ata(5, T.s.t); u('uS', 5); u('uMo', 2 + v); u('uVP', LM); u('uPi', B[3] / 170); u('uCo', [...d, suelo]); Z.forEach(z => { u('uM', M[z.i]); g.drawArrays(g.POINTS, z.desde, z.hasta - z.desde); }); } }
    ms.forEach((m, i) => m.x = x[i]); horneado = true;
  }
  /* un fotograma en el marco f: af 0 = en marcha con la luz principal; 1 = una de las luces del afinado */
  function pinta(af, f, li, jx, jy) {
    const g = T.g, giro = yaw.x + gy.x, M = Z.map(z => matriz(z, 'x', giro)), B = esferaDe(M), c = camara('x', jx, jy), vp = c.vp(...cam), LM = desde(li.d, B), r = B[3] * 1.25; let u;
    mapa(T.s, LM, M, 0); if (trans) mapa(T.s2, LM, M, 1);
    if (!af && o.suelo !== false) { u = T.usa(T.pa); g.bindFramebuffer(g.FRAMEBUFFER, T.fb); g.viewport(0, 0, 256, 256); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); g.disable(g.DEPTH_TEST); g.enable(g.BLEND); g.blendEquation(g.MAX); u('uVP', [1 / r, 0, 0, 0, 0, 0, 0, 0, 0, 1 / r, 0, 0, -B[0] / r, -B[2] / r, 0, 1]); u('uMo', 1); u('uPi', 2.4 / B[3]); cada((t, z) => { if (t.v === 2) return; u('uM', M[z.i]); u('uCo', [1 - t.v, t.v, 0, suelo]); dib(t); }); g.blendEquation(g.FUNC_ADD); T.ata(6, T.b); g.generateMipmap(g.TEXTURE_2D); }
    g.bindFramebuffer(g.FRAMEBUFFER, f); g.viewport(0, 0, w, h); g.clearColor(0, 0, 0, 0); g.depthMask(true); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); [L.t, T.ruido, AO.t, T.s.t, T.b, T.s2.t].forEach((t, i) => T.ata(i + 2, t));
    const ar = [], ae = []; luces.forEach(z => { const m = M[z.i], l = z.luz, a = l.en || [0, 0, 0], p = por(m, a), q = por(m, a.map((x, i) => x + (l.eje || [0, 0, 1])[i])); ar.push(p[0], p[1], p[2], (l.r || 0) * esc.x); ae.push(...nor([0, 1, 2].map(i => q[i] - p[i]))); });
    const comun = { uVP: vp, uOjo: c.ojo, uSh: L.sh, uLd: li.d, uLi: li.c, uKd: L.key.d, uKi: L.key.c, uE0: L.arriba, uAz: azul, uFo: fondo, uTin: tinte, uLm: LM, uAf: af ? n + 1 : 0, uSu: suelo, uPi: B[3] / 512, uRes: [w, h], uT: 0, uH: 1, uE: 2, uN: 3, uAO: 4, uS: 5, uB: 6, uS2: 7, uLk: led.x, uAr: ar, uAe: ae, uLc: luces.length && lin(luces[0].luz.c || '#fff1dc').map(x => x * (luces[0].luz.k || 1)), uCa: [B[0], 0, B[2], r], uSb: o.sombra, uBo: o.borde }, pon = q => { for (const k in q) u(k, q[k]); };
    g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.disable(g.BLEND); g.disable(g.DEPTH_TEST); if (o.suelo !== false) { u = T.usa(P.f); pon(comun); g.bindVertexArray(T.vao0); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); }
    u = T.usa(P.m); pon(comun); g.bindVertexArray(vao); g.enable(g.DEPTH_TEST); g.depthFunc(g.LEQUAL);
    const una = (t, z) => { const a = t.a; pon({ uM: M[z.i], uAb: lim(z.mab.x, 0, 1), uSel: lim(z.msel.x, 0, 1), uApa: lim(z.mapa.x, 0, 1), uMa: mats.indexOf(a.m), uC: t.c, uC2: t.c2, uQ: t.q, uEj: t.eje, uEs: a.esc || 1, uG: t.G, uEt: t.et, uTx: [t.t ? 1 : 0, t.h ? (a.rk === undefined ? .012 : a.rk) : 0, 0, a.turbio === undefined ? (t.v === 1 ? .35 : 0) : a.turbio] }); T.ata(0, t.t || T.vacia); T.ata(1, t.h || T.vacia); dib(t); }, vid = [];
    cada((t, z) => { if (t.v < 2) una(t, z); else vid.push([por(mul(vp, M[z.i]), z.ext[0])[3], t, z]); });
    /* vidrio: de atrás adelante y primero su cara de dentro */
    if (vid.length) { g.enable(g.BLEND); g.depthMask(false); g.enable(g.CULL_FACE); vid.sort((a, b) => b[0] - a[0]).forEach(v => [g.FRONT, g.BACK].forEach(k => { g.cullFace(k); una(v[1], v[2]); })); g.disable(g.CULL_FACE); g.depthMask(true); g.disable(g.BLEND); } g.disable(g.DEPTH_TEST);
  }
  function copia(a, b, k) { const u = T.usa(T.px); T.ata(0, a); T.ata(1, b); u('uR', 0); u('uA', 1); u('uFo', fondo); u('uW', [1 / max(n, 1), k]); T.todo(); }
  function muestra(k) { const g = T.g; if (cx2 && (T.cv.width < w || T.cv.height < h)) { T.cv.width = max(w, T.cv.width); T.cv.height = max(h, T.cv.height); } g.bindFramebuffer(g.FRAMEBUFFER, null); g.viewport(0, 0, w, h); copia(T.tR, T.tA, k); if (cx2) { cx2.clearRect(0, 0, w, h); cx2.drawImage(T.cv, 0, T.cv.height - h, w, h, 0, 0, w, h); } }
  function dibuja() {
    const g = T.g; if (g.isContextLost()) return; T.talla(w, h); if (!horneado) hornea(); encuadra(); pinta(0, T.fM, L.key);
    g.bindFramebuffer(g.READ_FRAMEBUFFER, T.fM); g.bindFramebuffer(g.DRAW_FRAMEBUFFER, T.fR); g.blitFramebuffer(0, 0, w, h, 0, 0, w, h, g.COLOR_BUFFER_BIT, g.NEAREST); g.invalidateFramebuffer(g.READ_FRAMEBUFFER, [g.COLOR_ATTACHMENT0, g.DEPTH_ATTACHMENT]);
    n = 0; T.duenyo = S; muestra(0); cuenta++; if (!previa || cuenta > 1) visto(); if (!listo) { listo = true; if (o.alEstar) o.alEstar(S); } if (o.alPintar) o.alPintar(anclas());
  }
  const visto = () => caja.classList.add('k3d-lista'), hal = (i, b) => { let f = 1, r = 0; while (i) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r * 2 - 1; };
  function otra() { const g = T.g; if (!n) { g.bindFramebuffer(g.FRAMEBUFFER, T.fA); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); } pinta(1, T.fI, L.luces[n], hal(n + 1, 2) / w, hal(n + 1, 3) / h); g.bindFramebuffer(g.FRAMEBUFFER, T.fA); g.viewport(0, 0, w, h); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE); copia(T.tI, T.vacia, -1); g.disable(g.BLEND); n++; }
  S.afina = () => { if (!listo || T.g.isContextLost() || n >= NA) return false; if (T.duenyo !== S) { sucia = true; return true; } otra(); muestra(suave(5, NA * .8, n)); if (n >= NA) visto(); return n < NA; };

  /* ---- un paso: 0 = nada, 1 = se mueve, 2 = espera ---- */
  const todos = f => { [gy, gp, yaw, cab, zo, sx, sy, acm, esc, led].forEach(f); Z.forEach(z => [z.mab, z.msel, z.mapa, ...z.ex].forEach(f)); }, salta = () => { Z.forEach(z => { z.espera = 0; z.mab.to = z.fin; }); todos(m => m.ya()); };
  S.paso = (dt, real) => {
    if (!listo && !(T.hecho(P.m) && T.hecho(P.f) && T.hecho(L.p))) return 2;
    let v = false; if (!coge && abs(iner) > .02) { gy.to += iner * dt; if (!o.libre) gy.to = lim(gy.to, -o.tope, o.tope); iner *= Math.exp(-dt / .32); v = true; }
    Z.forEach(z => { if (z.espera > 0) { z.espera -= dt; v = true; if (z.espera <= 0) z.mab.to = z.fin; } });
    if (quieto) salta(); else todos(m => { if (m.paso(dt)) v = true; }); if (!v && !sucia) return 0; sucia = false;
    try { dibuja(); } catch (e) { if (e) falla(e); return 0; }
    /* solo si va lento: menos píxeles; si ni así, sin animación */
    if (v && cuenta > 6) { lento = real > .026 ? lento + 1 : max(0, lento - 1); if (lento > 14) { lento = 0; if (cal < 3) { cal++; NA = 28; mide(); } else if (real > .06) quieto = true; } }
    return v ? 1 : sucia ? 2 : 0;
  };
  function mide() { const a = S.w = cv.clientWidth || 1, b = S.h = cv.clientHeight || 1, r = min(o.dpr, W.devicePixelRatio || 1, Math.sqrt(1.7e6 / (a * b))) * [1, .78, .62, .5][cal], x = max(2, Math.round(a * r)), y = max(2, Math.round(b * r)); if (x !== w || y !== h) { w = x; h = y; if (S.viva) { cv.width = w; cv.height = h; } sucia = true; } reposo(); if (!S.viva) fijaYa(); else { if (!listo) [zo, sx, sy].forEach(m => m.ya()); despierta(); } }

  /* ---- lo que usa la página ---- */
  /* sitio de cada ancla en píxeles del lienzo: { k: [x, y, distancia] } */
  function anclas() { if (!cam) encuadra(); const vp = camara('x').vp(...cam), r = {}; Z.forEach(z => { if (!z.ancla) return; const q = por(mul(vp, matriz(z, 'x', yaw.x + gy.x)), z.ancla); r[z.k] = [(.5 + .5 * q[0] / q[3]) * cv.clientWidth, (.5 - .5 * q[1] / q[3]) * cv.clientHeight, q[3]]; }); return r; }
  /* qué pieza hay en un punto del lienzo: se prueban los triángulos de verdad y, si no, el ancla más cercana */
  function toca(x, y) {
    if (!cam) encuadra(); const vp = camara('x').vp(...cam), X = x / cv.clientWidth * 2 - 1, Y = 1 - y / cv.clientHeight * 2; let cerca = 1e9, k = '';
    Z.forEach(z => { if (!z.toca || z.oculta) return; const m = mul(vp, matriz(z, 'x', yaw.x + gy.x)), q = []; for (let i = z.desde; i < z.hasta; i++) { const a = por(m, V.slice(i * 8, i * 8 + 3)); q.push([a[0] / a[3] - X, a[1] / a[3] - Y, a[3]]); }
      z.trozos.forEach(t => { for (let i = t.d; i < t.d + t.n; i += 3) { const [a, b, c] = [0, 1, 2].map(j => q[I[i + j] - z.desde]), A = a[0] * b[1] - a[1] * b[0], B = b[0] * c[1] - b[1] * c[0], C = c[0] * a[1] - c[1] * a[0], e = min(a[2], b[2], c[2]); if (e < cerca && (A > 0 && B > 0 && C > 0 || A < 0 && B < 0 && C < 0)) { cerca = e; k = z.k; } } }); });
    if (!k) { const a = anclas(); let d = 26; for (const i in a) { const r = hyp(a[i][0] - x, a[i][1] - y); if (r < d) { d = r; k = i; } } } return k;
  }
  let acer = null;
  const cambia = () => { sucia = true; reposo(); if (S.viva) despierta(); else { salta(); fijaYa(); } }, pieza = k => Z.find(z => z.k === k);
  Object.defineProperty(S, 'abierta', { get: () => !!e3 });
  Object.assign(S, { anclas, toca, pieza,
    /* abre(1) reparte las piezas y abre(0) las junta, escalonadas; abre() cambia */
    abre(v) { e3 = v === undefined ? +!e3 : +v; cab.to = e3 && o.cabeceoAb || o.cabeceo; Z.forEach((z, i) => { z.fin = e3; z.espera = .001 + o.escalon * (e3 ? Z.length - 1 - i : i); }); cambia(); return e3; },
    elige(k) { Z.forEach(z => { const si = !!k && (z.grupo === k || z.k === k); z.msel.to = +si; z.mapa.to = +(!!k && !si); }); cambia(); },
    /* empuja una pieza sobre su sitio: pon('palanca', { r: [.6, 0, 0] }); con ya: 1, sin muelle */
    pon(k, q) { const z = pieza(k); (q.p || []).forEach((x, i) => z.ex[i].to = x); (q.r || []).forEach((x, i) => z.ex[i + 3].to = x); if (q.oculta !== undefined) z.oculta = q.oculta; cambia(); if (q.ya) [...z.ex, zo, sx, sy].forEach(m => m.ya()); },
    enciende(v) { led.to = +v; cambia(); },
    /* acerca('qr', 2.6) acerca la cámara hasta el ancla de la pieza (o el punto p) y la deja en (x, y) de la pantalla, de -1 a 1; acerca() vuelve */
    acerca(k, f, q) { q = q || {}; acer = k ? { k, f: f || 2.5, p: q.p, x: q.x || 0, y: q.y || 0 } : null; acm.to = +!!k; cambia(); }, gira(a) { gy.to = a; cambia(); },
    /* deja la pieza mirando a otro lado (a en radianes; PI = por detrás) y ahí vuelve al soltarla; v = vueltas enteras de más. giro() dice por dónde va */
    mira(a, v) { base = a; iner = 0; clearTimeout(tv); gy.to = a + (Math.round((gy.x - a) / (2 * PI)) + (v || 0)) * 2 * PI; cambia(); }, giro: () => gy.x,
    /* c2, segundo color. El de un líquido tiñe también su sombra */
    color(k, i, c, c2) { const t = pieza(k).trozos[i]; t.c = lin(c); if (c2) t.c2 = lin(c2); if (t.v === 1) tinte = tintar(t.c); cambia(); },
    textura(k, i, c) { const t = pieza(k).trozos[i]; t.a.tex = c; if (T) { T.g.deleteTexture(t.t); t.t = T.imagen(c, true); } cambia(); },
    /* imagen afinada y con fondo transparente: la pide fija.py */
    foto(a, b, k) { const g = [w, h]; w = cv.width = a; h = cv.height = b; salta(); reposo(); [zo, sx, sy].forEach(m => m.ya()); dibuja(); while (n < (k === undefined ? NL : k)) otra(); muestra(n ? 1 : 0); const r = cv.toDataURL('image/png'); [w, h] = [cv.width, cv.height] = g; cambia(); return r; },
    estado: () => ({ n, listo, cuenta, cal, quieto, w, h, parada: listo && n >= NA && !sucia }), para() { S.viva = false; }
  });
  function falla(e) { S.viva = false; S.fija = true; if (e && W.console) W.console.warn('Kit3D:', e.message || e); caja.classList.remove('k3d-va', 'k3d-lista'); caja.classList.add('k3d-fija'); salta(); reposo(); fijaYa(); if (o.alFallar) o.alFallar(S); }

  /* ---- dedo y ratón: en horizontal gira; en vertical, la página baja ---- */
  cv.style.touchAction = 'pan-y'; const K = () => 3.4 / max(300, cv.clientWidth), vuelve = () => { clearTimeout(tv); if (o.vuelve !== false) tv = setTimeout(() => { if (coge) return; iner = 0; gy.to = base + (o.libre ? Math.round((gy.x - base) / (2 * PI)) * 2 * PI : 0); gp.to = 0; despierta(); }, o.vuelve * 1000); };
  const suelta = () => { coge = null; caja.classList.remove('k3d-coge'); };
  cv.addEventListener('pointerdown', e => { if (e.button) return; clearTimeout(tv); coge = { x: e.clientX, y: e.clientY, a: gy.to, b: gp.to, mx: e.clientX, mt: e.timeStamp, v: 0 }; iner = 0; });
  W.addEventListener('pointermove', e => { if (!coge) return; const x = e.clientX - coge.x, y = e.clientY - coge.y, d = e.timeStamp - coge.mt; if (!coge.si) { if (hyp(x, y) < 7) return; coge.si = true; caja.classList.add('k3d-coge'); try { cv.setPointerCapture(e.pointerId); } catch (q) {} } if (!S.viva) return;
    if (d > 0) { coge.v = coge.v * .6 + (e.clientX - coge.mx) / d * 400; coge.mx = e.clientX; coge.mt = e.timeStamp; } gy.to = coge.a + x * K(); if (!o.libre) gy.to = lim(gy.to, -o.tope, o.tope); if (e.pointerType === 'mouse') gp.to = lim(coge.b + y * .003, Math.max(-.12 - o.cabeceo * .8, (o.cabeceoMin != null ? o.cabeceoMin : -9) - o.cabeceo), .4); despierta(); });
  W.addEventListener('pointerup', e => { if (!coge) return; const c = coge; suelta(); if (c.si) { if (e.timeStamp - c.mt < 60) iner = lim(c.v * K(), -7, 7); despierta(); vuelve(); return; } const r = cv.getBoundingClientRect(); if (o.alTocar) o.alTocar(toca(e.clientX - r.left, e.clientY - r.top), S); });
  W.addEventListener('pointercancel', () => { if (coge) { suelta(); vuelve(); } });

  /* ---- arranque ---- */
  escenas.push(S); caja.classList.add('k3d'); if (!previa) caja.classList.add('k3d-va');
  try {
    if (red && !Kit3D.forzar) throw 0;
    if (o.comparte) { T = compartido = compartido || Taller(D.createElement('canvas')); cx2 = cv.getContext('2d'); } else T = Taller(cv);
    if (!T || T.lenta && !Kit3D.forzar) { if (T && !o.comparte) { const x = T.g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } throw 0; }
    S.T = T; monta(); S.viva = true; const lc = T.cv;
    lc.addEventListener('webglcontextlost', e => { e.preventDefault(); caja.classList.remove('k3d-lista'); caja.classList.add('k3d-fija'); });
    lc.addEventListener('webglcontextrestored', () => { try { if (!o.comparte) T = Taller(cv); else { if (T === compartido) compartido = Taller(lc); T = compartido; } S.T = T; monta(); caja.classList.remove('k3d-fija'); sucia = true; despierta(); } catch (x) { falla(x); } });
  } catch (e) { falla(e); }
  mide(); if (W.ResizeObserver) new ResizeObserver(mide).observe(cv);
  if (W.IntersectionObserver) new IntersectionObserver(es => { S.ve = es[es.length - 1].isIntersecting; if (S.ve) despierta(); }, { rootMargin: '120px 0px' }).observe(cv); D.addEventListener('visibilitychange', despierta);
  if (S.viva && o.entrada) { yaw.x = o.giro + (o.entrada.giro === undefined ? -.75 : o.entrada.giro); esc.x = .9; if (e3) Z.forEach((z, i) => { z.mab.x = z.mab.to = 0; z.espera = .12 + o.escalon * (Z.length - 1 - i); }); }
  return S;
}
/* el lienzo va encima de la imagen fija; solo se ve uno de los dos */
D.head.appendChild(D.createElement('style')).textContent = '.k3d{position:relative}.k3d>canvas{position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity .3s;cursor:grab}.k3d-coge>canvas{cursor:grabbing}.k3d-lista>canvas{opacity:1}.k3d img{display:block;width:100%;height:100%;object-fit:contain;transition:visibility 0s .3s}.k3d-va img,.k3d-lista img{visibility:hidden}.k3d-fija img{visibility:visible!important}';
/* monta una pieza cuando falta menos de una pantalla para verla; la que ya se ve, la primera y después de pintar el texto */
const cerca = (e, f) => { const o = new IntersectionObserver(v => { if (v.some(q => q.isIntersecting)) { o.disconnect(); const r = e.getBoundingClientRect(); setTimeout(f, r.top < W.innerHeight && r.bottom > 0 ? 0 : 600); } }, { rootMargin: '90% 0px' }); o.observe(e); };
W.Kit3D = Object.assign(Kit3D, { cerca, Malla, losa, torno, extruye, tubo, esfera, gota, piel, traza, lienzo, redondea, Muelle, MAT, LUZ, escenas, lin, forzar: false });
})(window);
