'use strict';
// Las cuentas de «Estadísticas». Solo números: no toca la pantalla y se prueba en Node (pruebas/unidad.js).
// Todo sale de lo que hay apuntado en cada web; si falta una fecha o un importe, no se cuenta ni se adivina.
//
// Entrada: filas = [{ id, etapa, sector, zona, canal, importe, creada, aprobada, recordada, fechas: { etapa: ms } }]
const Estadisticas = (() => {
  const DIA = 86400000;
  const ORDEN = ['por-revisar', 'por-subir', 'subida', 'enviada', 'respondio', 'interesado', 'vendida'];
  const dia0 = (ms) => {
    const d = new Date(ms);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const masDias = (ms, n) => {
    const d = new Date(ms);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
  };
  const entreDias = (a, b) => Math.round((dia0(b) - dia0(a)) / DIA);
  const lunes = (ms) => {
    const d = new Date(ms);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
  };

  // ¿Ha llegado una web a esa etapa? Porque tiene la fecha o porque ya está ahí o más allá.
  const llego = (f, etapa) => {
    if (f.fechas[etapa]) return true;
    if (f.etapa === 'no-interesa') return false; // solo cuentan las fechas que dejó por el camino
    return ORDEN.indexOf(f.etapa) >= ORDEN.indexOf(etapa);
  };

  function resumen(filas) {
    const etapas = {};
    for (const f of filas) etapas[f.etapa] = (etapas[f.etapa] || 0) + 1;
    const enviadas = filas.filter((f) => llego(f, 'enviada'));
    const respuestas = enviadas.filter((f) => llego(f, 'respondio'));
    const vendidas = filas.filter((f) => f.etapa === 'vendida');
    const conImporte = vendidas.filter((f) => f.importe != null);
    const ingresos = conImporte.reduce((a, f) => a + f.importe, 0);
    return {
      total: filas.length,
      etapas,
      enviadas: enviadas.length,
      respuestas: respuestas.length,
      tasa: enviadas.length ? respuestas.length / enviadas.length : null,
      interesados: filas.filter((f) => llego(f, 'interesado')).length,
      ventas: vendidas.length,
      conversion: enviadas.length ? vendidas.filter((f) => llego(f, 'enviada')).length / enviadas.length : null,
      ingresos: Math.round(ingresos * 100) / 100,
      sinImporte: vendidas.length - conImporte.length,
      media: conImporte.length ? Math.round((ingresos / conImporte.length) * 100) / 100 : null,
      noInteresa: filas.filter((f) => f.etapa === 'no-interesa' && !f.descarte).length,
      sinTelefono: filas.filter((f) => f.descarte).length,
    };
  }

  // Hasta dónde ha llegado cada web: cada paso contiene al siguiente.
  function embudo(filas) {
    const pasos = [
      ['hechas', 'Hechas', filas.length],
      ['publicadas', 'Publicadas', filas.filter((f) => llego(f, 'subida') || f.fechas.enviada).length],
      ['enviadas', 'Enviadas', filas.filter((f) => llego(f, 'enviada')).length],
      ['respuestas', 'Han contestado', filas.filter((f) => llego(f, 'enviada') && llego(f, 'respondio')).length],
      ['interesados', 'Interesados', filas.filter((f) => llego(f, 'interesado')).length],
      ['ventas', 'Vendidas', filas.filter((f) => f.etapa === 'vendida').length],
    ];
    return pasos.map(([id, nombre, n], i) => ({ id, nombre, n, deAntes: i && pasos[i - 1][2] ? n / pasos[i - 1][2] : null, deTodo: filas.length ? n / filas.length : 0 }));
  }

  // Envíos, respuestas y ventas en el tiempo. tramo: 'dias14' | 'dias30' | 'semanas'
  function ritmo(filas, tramo, ahora) {
    const cubos = [];
    if (tramo === 'semanas') {
      const fechas = filas.flatMap((f) => [f.fechas.enviada, f.fechas.respondio, f.fechas.vendida]).filter(Boolean);
      const l = lunes(ahora);
      const semanas = Math.max(8, Math.min(26, fechas.length ? Math.round(entreDias(lunes(Math.min(...fechas)), l) / 7) + 1 : 0));
      for (let i = semanas - 1; i >= 0; i--) cubos.push({ ini: masDias(l, -7 * i), fin: masDias(l, -7 * i + 7) });
    } else {
      const n = tramo === 'dias30' ? 30 : 14;
      const h = dia0(ahora);
      for (let i = n - 1; i >= 0; i--) cubos.push({ ini: masDias(h, -i), fin: masDias(h, -i + 1) });
    }
    const cuenta = (c, k, si) => filas.filter((f) => f.fechas[k] >= c.ini && f.fechas[k] < c.fin && (!si || si(f))).length;
    return cubos.map((c) => ({
      ...c,
      enviadas: cuenta(c, 'enviada'),
      respuestas: cuenta(c, 'respondio', (f) => !!f.fechas.enviada),
      ventas: cuenta(c, 'vendida', (f) => f.etapa === 'vendida'),
    }));
  }

  // Respuesta por sector, zona o canal. Los grupos con más envíos, primero.
  function por(filas, campo) {
    const m = new Map();
    for (const f of filas) {
      if (!llego(f, 'enviada')) continue;
      const k = f[campo] || '';
      if (!m.has(k)) m.set(k, { nombre: k, enviadas: 0, respuestas: 0, interesados: 0, ventas: 0 });
      const g = m.get(k);
      g.enviadas++;
      if (llego(f, 'respondio')) g.respuestas++;
      if (llego(f, 'interesado')) g.interesados++;
      if (f.etapa === 'vendida') g.ventas++;
    }
    return [...m.values()].map((g) => ({ ...g, tasa: g.respuestas / g.enviadas })).sort((a, b) => b.enviadas - a.enviadas || b.respuestas - a.respuestas || String(a.nombre).localeCompare(String(b.nombre), 'es'));
  }

  const mediana = (v) => {
    if (!v.length) return null;
    const s = [...v].sort((a, b) => a - b);
    const i = s.length >> 1;
    return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
  };
  // Cuánto se tarda de un paso al siguiente. Solo las webs que tienen las dos fechas y en orden.
  function tiempos(filas) {
    const t = (id, nombre, a, b) => {
      const v = filas.map((f) => [a(f), b(f)]).filter(([x, y]) => x && y && y >= x).map(([x, y]) => (y - x) / DIA);
      return { id, nombre, n: v.length, mediana: mediana(v), max: v.length ? Math.max(...v) : null };
    };
    return [
      t('revisar', 'De hecha a tu visto bueno', (f) => f.creada, (f) => f.aprobada),
      t('publicar', 'Del visto bueno a publicada', (f) => f.fechas['por-subir'] || f.aprobada, (f) => f.fechas.subida),
      t('enviar', 'De publicada a enviada', (f) => f.fechas.subida, (f) => f.fechas.enviada),
      t('responder', 'De enviada a respuesta', (f) => f.fechas.enviada, (f) => f.fechas.respondio),
      t('vender', 'De enviada a venta', (f) => f.fechas.enviada, (f) => (f.etapa === 'vendida' ? f.fechas.vendida : null)),
    ];
  }

  // Cuánto llevan esperando las que se enviaron y siguen sin respuesta.
  function espera(filas, ahora, dias = 3) {
    const v = filas.filter((f) => f.etapa === 'enviada' && f.fechas.enviada).map((f) => entreDias(f.fechas.enviada, ahora));
    const tramos = [
      [`Menos de ${dias} días`, 0, dias - 1],
      [`De ${dias} a ${dias + 3} días`, dias, dias + 3],
      [`De ${dias + 4} a 14 días`, dias + 4, 14],
      ['Más de dos semanas', 15, Infinity],
    ].filter(([, a, b]) => b >= a);
    return { total: v.length, tramos: tramos.map(([nombre, a, b]) => ({ nombre, n: v.filter((x) => x >= a && x <= b).length })) };
  }

  // Ingresos de los últimos meses: solo el importe que se ha apuntado en cada venta.
  function ingresos(filas, ahora, n = 6) {
    const d = new Date(ahora);
    const meses = [];
    for (let i = n - 1; i >= 0; i--) {
      const ini = new Date(d.getFullYear(), d.getMonth() - i, 1).getTime();
      const fin = new Date(d.getFullYear(), d.getMonth() - i + 1, 1).getTime();
      const v = filas.filter((f) => f.etapa === 'vendida' && f.fechas.vendida >= ini && f.fechas.vendida < fin);
      meses.push({ ini, ventas: v.length, euros: Math.round(v.reduce((a, f) => a + (f.importe || 0), 0) * 100) / 100, sinImporte: v.filter((f) => f.importe == null).length });
    }
    return meses;
  }

  // Días seguidos enviando. La racha sigue viva si hoy todavía no se ha enviado pero ayer sí.
  function racha(filas, ahora, semanas = 12) {
    const porDia = new Map();
    for (const f of filas)
      if (f.fechas.enviada) {
        const k = dia0(f.fechas.enviada);
        porDia.set(k, (porDia.get(k) || 0) + 1);
      }
    const hoy = dia0(ahora);
    let actual = 0;
    for (let d = porDia.has(hoy) ? hoy : masDias(hoy, -1); porDia.has(d); d = masDias(d, -1)) actual++;
    let mejor = 0;
    let va = 0;
    let ant = null;
    for (const k of [...porDia.keys()].sort((a, b) => a - b)) {
      va = ant != null && masDias(ant, 1) === k ? va + 1 : 1;
      mejor = Math.max(mejor, va);
      ant = k;
    }
    const l = lunes(ahora);
    const cuadros = [];
    for (let i = -(semanas - 1) * 7; i < 7; i++) {
      const d = masDias(l, i);
      cuadros.push({ dia: d, n: porDia.get(d) || 0, futuro: d > hoy });
    }
    const top = [...porDia].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
    return { actual, mejor, hoy: porDia.get(hoy) || 0, dias: porDia.size, cuadros, record: top ? { dia: top[0], n: top[1] } : null };
  }

  return { ORDEN, DIA, dia0, lunes, llego, resumen, embudo, ritmo, por, tiempos, espera, ingresos, racha, mediana };
})();
if (typeof module !== 'undefined') module.exports = Estadisticas;
