// Un GitHub de mentira, en memoria, con lo justo que usa la sincronización. No sale nada a internet.
import http from 'node:http';
import { createHash } from 'node:crypto';

export function githubFalso() {
  const g = { archivos: new Map(), privado: true, fallo: null, viejo: null, log: [], puts: 0, token: 'github_pat_prueba_0000000000000000' };
  const sha = (b) => createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
  g.sha = sha;
  g.server = http.createServer(async (q, r) => {
    const trozos = [];
    for await (const t of q) trozos.push(t);
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-None-Match, X-GitHub-Api-Version', 'Access-Control-Allow-Methods': 'GET, PUT, DELETE', 'Access-Control-Expose-Headers': 'ETag, Retry-After, X-RateLimit-Remaining' };
    const di = (n, x, cab = {}) => {
      r.writeHead(n, { ...cors, ...cab });
      r.end(x === undefined ? '' : Buffer.isBuffer(x) ? x : JSON.stringify(x));
    };
    if (q.method === 'OPTIONS') return di(204);
    const u = decodeURIComponent(q.url.split('?')[0]);
    if (u.startsWith('/_/')) {
      const x = u.slice(3);
      if (x === 'log') return di(200, { archivos: [...g.archivos.keys()], puts: g.puts, todo: Buffer.concat([...g.archivos.values()]).toString('latin1') });
      if (x === 'publico') g.privado = false;
      if (x === 'privado') g.privado = true;
      if (x === 'caida') g.fallo = () => 503;
      if (x === 'sana') g.fallo = null;
      return di(200, {});
    }
    g.log.push(q.method + ' ' + u);
    const f = g.fallo && g.fallo(q.method, u);
    if (f === 'corta') return q.socket.destroy();
    if (typeof f === 'number') return di(f, { message: 'fallo' });
    if (q.headers.authorization !== 'Bearer ' + g.token) return di(401, { message: 'Bad credentials' });
    if (u === '/user') return di(200, { login: 'prueba' });
    if (u === '/repos/prueba/vitrina-datos') return di(200, { private: g.privado });
    const m = u.match(/^\/repos\/prueba\/vitrina-datos\/contents\/(.+)$/);
    if (!m) return di(404, {});
    const k = m[1];
    if (q.method === 'GET') {
      if (k === 'a') {
        const l = [...g.archivos].filter(([n]) => n.startsWith('a/'));
        return l.length ? di(200, l.map(([n, b]) => ({ name: n.slice(2), sha: sha(b) }))) : di(404, {});
      }
      const b = (g.viejo && g.viejo(k)) || g.archivos.get(k);
      if (!b) return di(404, {});
      const et = `"${sha(b)}"`;
      if (q.headers['if-none-match'] === et) return di(304, undefined, { ETag: et });
      return di(200, b, { ETag: et });
    }
    const c = JSON.parse(Buffer.concat(trozos).toString() || '{}');
    const hay = g.archivos.get(k);
    if (q.method === 'PUT') {
      if (hay && !c.sha) return di(422, { message: "sha wasn't supplied" });
      if (hay ? c.sha !== sha(hay) : c.sha) return di(409, { message: 'no coincide' });
      const b = Buffer.from(c.content, 'base64');
      g.archivos.set(k, b);
      g.puts++;
      if (g.trasPut && g.trasPut(k) === 'corta') return q.socket.destroy(); // se guardó, pero la respuesta no llega
      return di(hay ? 200 : 201, { content: { sha: sha(b) } });
    }
    if (q.method === 'DELETE') {
      g.archivos.delete(k);
      return di(200, {});
    }
    di(405, {});
  });
  g.abre = (p = 0) => new Promise((ok) => g.server.listen(p, '127.0.0.1', () => ok(`http://127.0.0.1:${g.server.address().port}`)));
  return g;
}
if (process.argv[1] && process.argv[1].endsWith('github_falso.mjs')) console.log(await githubFalso().abre(+process.argv[2] || 0));
