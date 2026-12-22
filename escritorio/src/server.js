// Servidor local (solo 127.0.0.1) que sirve cada web de la biblioteca en /w/<id>/
// para que funcionen igual que publicadas: módulos JS, modelos 3D, audio con saltos, etc.
const http = require('http');
const fs = require('fs');
const path = require('path');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.pdf': 'application/pdf',
};

function start(webDirFor, preferredPort = 47615) {
  const handler = (req, res) => {
    const send = (code, body, type = 'text/plain; charset=utf-8') => {
      res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      res.end(body);
    };
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'Método no permitido');
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    } catch {
      return send(400, 'Ruta no válida');
    }
    const m = pathname.match(/^\/w\/([a-z0-9-]+)(\/.*)?$/i);
    if (!m) return send(404, 'No encontrado');
    if (!m[2]) {
      res.writeHead(301, { Location: `/w/${m[1]}/` + (new URL(req.url, 'http://x').search || '') });
      return res.end();
    }
    const root = path.resolve(webDirFor(m[1]));
    let file = path.resolve(root, '.' + m[2]);
    if (file !== root && !file.startsWith(root + path.sep)) return send(403, 'Prohibido');
    let st;
    try {
      st = fs.statSync(file);
      if (st.isDirectory()) {
        if (!m[2].endsWith('/')) {
          res.writeHead(301, { Location: pathname + '/' });
          return res.end();
        }
        file = path.join(file, 'index.html');
        st = fs.statSync(file);
      }
    } catch {
      return send(404, 'No encontrado: ' + m[2]);
    }
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const headers = {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'Accept-Ranges': 'bytes',
      'Last-Modified': st.mtime.toUTCString(),
    };
    const range = req.headers.range && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (range && st.size > 0) {
      let a = range[1] === '' ? null : parseInt(range[1], 10);
      let b = range[2] === '' ? null : parseInt(range[2], 10);
      if (a === null) {
        a = Math.max(0, st.size - (b || 0));
        b = st.size - 1;
      } else if (b === null || b >= st.size) b = st.size - 1;
      if (a > b || a >= st.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
        return res.end();
      }
      res.writeHead(206, { ...headers, 'Content-Range': `bytes ${a}-${b}/${st.size}`, 'Content-Length': b - a + 1 });
      if (req.method === 'HEAD') return res.end();
      return fs.createReadStream(file, { start: a, end: b }).on('error', () => res.destroy()).pipe(res);
    }
    res.writeHead(200, { ...headers, 'Content-Length': st.size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  };

  return new Promise((resolve, reject) => {
    const srv = http.createServer(handler);
    srv.keepAliveTimeout = 2000;
    const listen = (port) => {
      srv.once('error', (err) => {
        if (err.code === 'EADDRINUSE' && port !== 0) listen(0);
        else reject(err);
      });
      srv.listen(port, '127.0.0.1', () => {
        const { port: p } = srv.address();
        resolve({ server: srv, port: p, base: `http://127.0.0.1:${p}` });
      });
    };
    listen(preferredPort);
  });
}

module.exports = { start };
