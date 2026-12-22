'use strict';
// ZIP sin librerías: leer (con comprobación de cada archivo) y escribir. Usa el compresor que ya trae el navegador.
const Zip = (() => {
  const TABLA = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    TABLA[n] = c >>> 0;
  }
  const crc32 = (u8) => {
    let c = 0xffffffff;
    for (let i = 0; i < u8.length; i++) c = TABLA[(c ^ u8[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const MAX = 1500 * 1024 * 1024;
  const roto = () => new Error('Ese ZIP está roto o a medias. No se ha tocado nada.');
  const pasa = async (u8, flujo) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(flujo)).arrayBuffer());

  // Los ZIP de Windows traen los nombres con tildes en la tabla antigua del MS-DOS.
  const CP850 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´­±‗¾¶§÷¸°¨·¹³²■ ';
  function nombreDe(b, utf8) {
    try {
      return new TextDecoder('utf-8', { fatal: !utf8 }).decode(b);
    } catch {
      return [...b].map((x) => (x < 128 ? String.fromCharCode(x) : CP850[x - 128])).join('');
    }
  }

  async function leer(blob) {
    const cola = new Uint8Array(await blob.slice(Math.max(0, blob.size - 66000)).arrayBuffer());
    const dv = new DataView(cola.buffer);
    let f = -1;
    for (let i = cola.length - 22; i >= 0; i--)
      if (dv.getUint32(i, true) === 0x06054b50) {
        f = i;
        break;
      }
    if (f < 0) throw new Error('Ese archivo no es un ZIP, o está roto. No se ha tocado nada.');
    const n = dv.getUint16(f + 10, true);
    const largo = dv.getUint32(f + 12, true);
    const desde = dv.getUint32(f + 16, true);
    if (n === 0xffff || desde === 0xffffffff) throw new Error('Ese ZIP es demasiado grande para el móvil.');
    if (desde + largo > blob.size) throw roto();
    const ind = new Uint8Array(await blob.slice(desde, desde + largo).arrayBuffer());
    const d = new DataView(ind.buffer);
    const entradas = [];
    let p = 0;
    let total = 0;
    for (let k = 0; k < n; k++) {
      if (p + 46 > ind.length || d.getUint32(p, true) !== 0x02014b50) throw roto();
      const marca = d.getUint16(p + 8, true);
      const metodo = d.getUint16(p + 10, true);
      const hora = d.getUint16(p + 12, true);
      const dia = d.getUint16(p + 14, true);
      const crc = d.getUint32(p + 16, true);
      const comp = d.getUint32(p + 20, true);
      const tam = d.getUint32(p + 24, true);
      const ln = d.getUint16(p + 28, true);
      const lx = d.getUint16(p + 30, true);
      const lc = d.getUint16(p + 32, true);
      const pos = d.getUint32(p + 42, true);
      const nombre = nombreDe(ind.subarray(p + 46, p + 46 + ln), !!(marca & 0x800)).replace(/\\/g, '/');
      p += 46 + ln + lx + lc;
      if (nombre.endsWith('/')) continue;
      total += tam;
      if (total > MAX) throw new Error('Ese ZIP ocupa demasiado para el móvil.');
      if (marca & 1) throw new Error('Ese ZIP tiene contraseña. Quítasela y prueba otra vez.');
      entradas.push({
        nombre,
        tam,
        mtime: new Date(1980 + (dia >> 9), ((dia >> 5) & 15) - 1, dia & 31, hora >> 11, (hora >> 5) & 63, (hora & 31) * 2).getTime() || Date.now(),
        async leer() {
          const c = new DataView(await blob.slice(pos, pos + 30).arrayBuffer());
          if (c.byteLength < 30 || c.getUint32(0, true) !== 0x04034b50) throw roto();
          const ini = pos + 30 + c.getUint16(26, true) + c.getUint16(28, true);
          let u = new Uint8Array(await blob.slice(ini, ini + comp).arrayBuffer());
          if (metodo === 8) {
            if (!self.DecompressionStream) throw new Error('Este navegador es antiguo y no sabe abrir ZIP. Actualiza el móvil.');
            u = await pasa(u, new DecompressionStream('deflate-raw')).catch(() => {
              throw roto();
            });
          } else if (metodo !== 0) throw new Error('Ese ZIP está comprimido de una forma que no sé abrir.');
          if (u.length !== tam || crc32(u) !== crc) throw roto();
          return u;
        },
      });
    }
    return entradas;
  }

  // archivos = [{ nombre, datos: Uint8Array | () => Promise<Uint8Array>, mtime }] → Blob
  async function crear(archivos) {
    const partes = [];
    const indice = [];
    let pos = 0;
    const te = new TextEncoder();
    for (const a of archivos) {
      const u = typeof a.datos === 'function' ? await a.datos() : a.datos;
      const nom = te.encode(a.nombre);
      const crc = crc32(u);
      let c = u;
      let metodo = 0;
      if (self.CompressionStream && u.length > 60 && !/\.(jpe?g|png|webp|gif|mp4|woff2|zip)$/i.test(a.nombre)) {
        const z = await pasa(u, new CompressionStream('deflate-raw')).catch(() => u);
        if (z.length < u.length) [c, metodo] = [z, 8];
      }
      const f = new Date(a.mtime || Date.now());
      const hora = (f.getHours() << 11) | (f.getMinutes() << 5) | (f.getSeconds() >> 1);
      const dia = (Math.max(0, f.getFullYear() - 1980) << 9) | ((f.getMonth() + 1) << 5) | f.getDate();
      const comun = (v, o) => {
        v.setUint16(o, 20, true);
        v.setUint16(o + 2, 0x800, true);
        v.setUint16(o + 4, metodo, true);
        v.setUint16(o + 6, hora, true);
        v.setUint16(o + 8, dia, true);
        v.setUint32(o + 10, crc, true);
        v.setUint32(o + 14, c.length, true);
        v.setUint32(o + 18, u.length, true);
        v.setUint16(o + 22, nom.length, true);
      };
      const l = new DataView(new ArrayBuffer(30));
      l.setUint32(0, 0x04034b50, true);
      comun(l, 4);
      const e = new DataView(new ArrayBuffer(46));
      e.setUint32(0, 0x02014b50, true);
      e.setUint16(4, 20, true);
      comun(e, 6);
      e.setUint32(42, pos, true);
      partes.push(l.buffer, nom, c);
      indice.push(e.buffer, nom);
      pos += 30 + nom.length + c.length;
    }
    const li = indice.reduce((s, x) => s + x.byteLength, 0);
    const fin = new DataView(new ArrayBuffer(22));
    fin.setUint32(0, 0x06054b50, true);
    fin.setUint16(8, archivos.length, true);
    fin.setUint16(10, archivos.length, true);
    fin.setUint32(12, li, true);
    fin.setUint32(16, pos, true);
    return new Blob([...partes, ...indice, fin.buffer], { type: 'application/zip' });
  }
  return { leer, crear };
})();
