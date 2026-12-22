// Publicar en Cloudflare como Worker de archivos estáticos (gratis) con wrangler, la herramienta oficial
// de Cloudflare. Ver docs/cloudflare-workers.md, que manda sobre docs/cloudflare.md.
// Este módulo no depende de Electron: main.js le pasa las rutas y las funciones que tocan el sistema,
// así se puede probar con node y un wrangler de mentira (pruebas/wrangler-falso.js).
//
// VITRINA nunca lee, guarda ni enseña tokens: la sesión la guarda wrangler en su propia carpeta y aquí
// solo se le pregunta «whoami». Lo único que se guarda es el id de la cuenta elegida y el subdominio
// workers.dev de la cuenta, que no son secretos.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TIEMPOS = { version: 30000, whoami: 60000, deploy: 300000, ensayo: 120000, login: 150000, logout: 30000 };
const LIMITE_WORKERS = 100; // plan gratuito: 100 Workers por cuenta
const AVISO_WORKERS = 90;
const FECHA_COMPATIBILIDAD = '2026-11-01';
const ONBOARDING = 'https://dash.cloudflare.com/?to=/:account/workers/onboarding';

const MENSAJES = {
  'sin-herramienta': 'Falta la herramienta de Cloudflare (wrangler) en el buzón. Mientras tanto, puedes subir la web a mano.',
  'sin-node': 'No encuentro Node.js en este PC, y la herramienta de Cloudflare lo necesita. Indica dónde está node.exe en Ajustes.',
  'node-viejo': 'El Node.js de este PC es antiguo para la herramienta de Cloudflare (pide la versión 22.12 o más nueva).',
  'sin-sesion': 'VITRINA no está conectada a tu cuenta de Cloudflare.',
  'varias-cuentas': 'Tu usuario de Cloudflare tiene varias cuentas: elige en Ajustes en cuál se publica.',
  'sin-subdominio': 'Tu cuenta de Cloudflare aún no tiene dirección workers.dev. Elígela una vez aquí y vuelve a publicar.',
  limite: 'Has llegado al máximo de 100 webs publicadas gratis en Cloudflare. Borra en Cloudflare las de negocios que no interesan y vuelve a publicar.',
  'sin-conexion': 'No hay conexión con Cloudflare. Comprueba Internet y vuelve a intentarlo.',
  tiempo: 'Cloudflare ha tardado demasiado en contestar.',
  cancelado: 'Publicación cancelada.',
  'sin-visto-bueno': 'La web ha cambiado y esa versión no tiene tu visto bueno: vuelve a mirarla.',
  'sin-archivos': 'Esta web aún no tiene archivos que publicar.',
  ocupado: 'Ya hay una conexión con Cloudflare en marcha.',
};

class CfError extends Error {
  constructor(tipo, msg, extra = {}) {
    super(msg || MENSAJES[tipo] || 'Cloudflare ha devuelto un error.');
    this.tipo = tipo;
    Object.assign(this, extra);
  }
}

// ---------- utilidades ----------
function existe(p) {
  try {
    return !!p && fs.statSync(p).isFile();
  } catch {
    return false;
  }
}
function buscarEnPath(nombres, env = process.env) {
  const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH');
  const dirs = String((key && env[key]) || '')
    .split(path.delimiter)
    .map((d) => d.trim().replace(/^"|"$/g, ''))
    .filter(Boolean);
  for (const d of dirs) for (const n of nombres) if (existe(path.join(d, n))) return path.join(d, n);
  return '';
}

// Dónde están wrangler y node. VITRINA_WRANGLER (solo pruebas) apunta a un wrangler de mentira.
function localizar({ buzonDir = '', settings = {}, env = process.env, execPath = process.execPath, esElectron = !!process.versions.electron } = {}) {
  const candidatos = [
    env.VITRINA_WRANGLER,
    settings.cfWrangler,
    buzonDir && path.join(buzonDir, '_sistema', 'herramientas', 'cloudflare', 'node_modules', 'wrangler', 'bin', 'wrangler.js'),
  ].filter(Boolean);
  const wrangler = candidatos.find(existe) || '';
  let node = existe(settings.cfNode) ? settings.cfNode : buscarEnPath(process.platform === 'win32' ? ['node.exe'] : ['node'], env);
  // El propio ejecutable de VITRINA como Node (ELECTRON_RUN_AS_NODE=1) NO vale: comprobado el 3/12/2026 con una
  // copia del ejecutable (Electron 45.3.4, Node 24.22.3). Arranca como Node, pero wrangler lee mal sus argumentos
  // (su analizador trata distinto a las aplicaciones Electron empaquetadas), imprime la ayuda y sale con 1.
  // Hace falta un node de verdad: el del PATH o el que se indique en Ajustes. Fuera de Electron, execPath ya lo es.
  if (!node && execPath && !esElectron) node = execPath;
  return { wrangler, node, electronNode: false, falso: !!env.VITRINA_WRANGLER };
}

// Entorno limpio para wrangler: solo pasa lo imprescindible. Así nunca le llegan las variables con las que
// detecta agentes de IA (CLAUDECODE, CURSOR_TRACE_ID, GEMINI_CLI, CODEX_THREAD_ID, OPENCODE*, AI_AGENT…),
// con las que cambia de comportamiento, ni un CLOUDFLARE_API_TOKEN que hubiera en el sistema.
const HEREDAR = new Set(
  ['SystemRoot', 'windir', 'SystemDrive', 'PATH', 'TEMP', 'TMP', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'HOME', 'APPDATA', 'LOCALAPPDATA', 'ProgramData', 'ComSpec', 'PATHEXT', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'XDG_CONFIG_HOME'].map(
    (k) => k.toUpperCase()
  )
);
// Por si alguna vez se amplía la lista de arriba: estas no pasan nunca.
const DE_AGENTE = /^(CLAUDECODE|CLAUDE_CODE.*|CURSOR_TRACE_ID|GEMINI_CLI|CODEX_THREAD_ID|CODEX_.*|OPENCODE.*|AI_AGENT|AGENT|REPL_ID|REPLIT_MODE|AIDER_.*|AMP_CURRENT_THREAD_ID|AUGMENT_AGENT|QWEN_CODE|CRUSH|CODEIUM_EDITOR_APP_ROOT|CLINE.*|TERM_PROGRAM|GIT_PAGER|PAGER|CLOUDFLARE_API_TOKEN|CLOUDFLARE_API_KEY|CLOUDFLARE_EMAIL|CI)$/i;
function entorno(base = process.env, extra = {}, { electronNode = false, falso = false } = {}) {
  const env = {};
  for (const k of Object.keys(base)) {
    const K = k.toUpperCase();
    if (DE_AGENTE.test(K)) continue;
    if (HEREDAR.has(K) || (falso && K.startsWith('WRANGLER_FALSO'))) env[k] = base[k];
  }
  Object.assign(env, {
    WRANGLER_SEND_METRICS: 'false',
    DO_NOT_TRACK: '1',
    WRANGLER_SEND_ERROR_REPORTS: 'false',
    WRANGLER_NO_SKILLS_UPDATE_PROMPTS: 'true',
    FORCE_COLOR: '0',
    NO_COLOR: '1',
    WRANGLER_LOG: 'log',
  });
  if (electronNode) env.ELECTRON_RUN_AS_NODE = '1';
  for (const [k, v] of Object.entries(extra)) if (v != null && v !== '' && !DE_AGENTE.test(k)) env[k] = String(v);
  return env;
}

// Lo que va al registro: sin direcciones de autorización, sin correos y sin nada que parezca un token.
function sinSecretos(t) {
  return String(t || '')
    .replace(/(https:\/\/dash\.cloudflare\.com\/oauth2\/auth)\?\S*/g, '$1?…')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '«correo»')
    .replace(/\b[A-Za-z0-9_-]{40,}\b/g, '«…»');
}

function matarArbol(child) {
  if (!child || child.exitCode != null) return;
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { shell: false, windowsHide: true, stdio: 'ignore' }).on('error', () => {});
    else child.kill('SIGKILL');
  } catch {}
}

// Texto del error de wrangler → tipo que VITRINA sabe explicar.
function clasificar(out) {
  const t = String(out || '');
  if (/Wrangler requires at least Node/i.test(t)) return 'node-viejo';
  if (/More than one account available but unable to select one/i.test(t)) return 'varias-cuentas';
  if (/register a workers\.dev subdomain|\[code: 10063\]/i.test(t)) return 'sin-subdominio';
  if (/necessary to set a CLOUDFLARE_API_TOKEN|You are not authenticated|"loggedIn"\s*:\s*false|Not logged in|Authentication error|Invalid access token|\[code: 10000\]|\[code: 9109\]/i.test(t)) return 'sin-sesion';
  // El texto exacto del tope de Workers lo pone la API de Cloudflare (no está en wrangler): se reconoce por aproximación.
  if (/exceeded the (limit|maximum)|(limit|maximum)( number)? of (\d+ )?(workers|scripts)|too many (workers|scripts)|script limit|\[code: 10037\]/i.test(t)) return 'limite';
  if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|UND_ERR|fetch failed|getaddrinfo|token-refresh-unreachable|socket hang up|network (error|request failed)/i.test(t)) return 'sin-conexion';
  return '';
}
// La línea útil de un error de wrangler («X [ERROR] …»), para enseñarla cuando no se reconoce.
function lineaError(out) {
  const lineas = String(out || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const i = lineas.findIndex((l) => /\[ERROR\]/.test(l));
  const l = i >= 0 ? [lineas[i].replace(/^.*\[ERROR\]\s*/, ''), lineas[i + 1] && !/Logs were written/.test(lineas[i + 1]) ? lineas[i + 1] : ''].filter(Boolean).join(' ') : lineas.filter((x) => !/wrangler \d|^─+$|Logs were written/.test(x)).pop() || '';
  return sinSecretos(l).slice(0, 300);
}
// Página de Cloudflare donde se elige el subdominio workers.dev (sale en el propio error).
function onboardingDe(out) {
  const m = String(out || '').match(/https:\/\/dash\.cloudflare\.com\/[A-Za-z0-9]+\/workers\/onboarding/);
  return m ? m[0] : ONBOARDING;
}
function errorDe(r, porDefecto = '') {
  if (r.cancelado) return new CfError('cancelado');
  if (r.agotado) return new CfError('tiempo');
  const tipo = clasificar(r.out) || porDefecto;
  if (tipo === 'sin-subdominio') return new CfError(tipo, '', { abrir: onboardingDe(r.out) });
  if (tipo === 'limite') {
    const l = lineaError(r.out);
    return new CfError(tipo, MENSAJES.limite + (l ? ` Cloudflare dice: «${l}»` : ''));
  }
  if (tipo) return new CfError(tipo);
  const l = lineaError(r.out);
  return new CfError('desconocido', l ? `Cloudflare ha devuelto un error: ${l}` : 'Cloudflare ha devuelto un error que no reconozco. Mira el registro en Ajustes.');
}

// ---------- la orden ----------
// La ÚNICA orden con la que se publica. Solo archivos: sin script, rutas, dominios, variables ni nada más.
// Eso es lo que la mantiene gratis (docs/cloudflare-workers.md §1 y §5).
function ordenDeploy(carpeta, proyecto, { seco = false } = {}) {
  if (!/^[a-z0-9]([a-z0-9-]{0,56}[a-z0-9])?$/.test(String(proyecto))) throw new CfError('desconocido', `«${proyecto}» no vale como nombre en Cloudflare (solo minúsculas, cifras y guiones).`);
  return ['deploy', '--assets', carpeta, '--name', proyecto, '--compatibility-date', FECHA_COMPATIBILIDAD, ...(seco ? ['--dry-run'] : [])];
}
// Lo que dice wrangler cuando el despliegue ha ido bien: la línea «Deployed <proyecto> triggers» y la dirección.
function leerDeploy(out, proyecto) {
  const t = String(out || '');
  const esc = String(proyecto).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const desplegado = new RegExp('(^|\\n)\\s*Deployed ' + esc + ' triggers\\b').test(t);
  const m = t.match(new RegExp('https://' + esc + '\\.([a-z0-9-]+)\\.workers\\.dev\\b', 'i'));
  const v = t.match(/Current Version ID:\s*([0-9a-f-]{8,})/i);
  return {
    desplegado,
    url: m ? `https://${proyecto}.${m[1].toLowerCase()}.workers.dev` : '',
    subdominio: m ? m[1].toLowerCase() : '',
    version: v ? v[1] : '',
    sinDestino: /No targets deployed for/i.test(t),
    yaSubido: /No updated asset files to upload/i.test(t),
  };
}

// ---------- vista previa de WhatsApp ----------
// Las webs del buzón traen og:image apuntando a una dirección supuesta. En la copia que se publica se
// reescribe con la dirección real: cualquier og:image (o twitter:image) que acabe en /portada.jpg.
// Devuelve cómo ha quedado: 'ok' ya apuntaba ahí · 'corregida' · 'sin' la web no lleva imagen de vista previa.
function corregirOg(html, base) {
  const destino = String(base).replace(/\/+$/, '') + '/portada.jpg';
  let og = 'sin';
  let viejo = '';
  let out = String(html).replace(/<meta\b[^>]*>/gi, (tag) => {
    if (!/\b(property|name)\s*=\s*["'](og:image(:secure_url)?|twitter:image)["']/i.test(tag)) return tag;
    const c = tag.match(/\bcontent\s*=\s*(["'])([^"']*)\1/i);
    if (!c || !/\/portada\.jpg(\?[^"']*)?$/i.test(c[2])) return tag;
    if (c[2] === destino) {
      if (og === 'sin') og = 'ok';
      return tag;
    }
    if (!viejo) viejo = c[2].replace(/\/portada\.jpg(\?.*)?$/i, '');
    og = 'corregida';
    return tag.replace(c[0], `content=${c[1]}${destino}${c[1]}`);
  });
  // og:url que apuntara a la misma dirección supuesta: también se pone al día.
  if (viejo) {
    out = out.replace(/<meta\b[^>]*>/gi, (tag) => {
      if (!/\bproperty\s*=\s*["']og:url["']/i.test(tag)) return tag;
      const c = tag.match(/\bcontent\s*=\s*(["'])([^"']*)\1/i);
      if (!c || c[2].replace(/\/+$/, '') !== viejo) return tag;
      return tag.replace(c[0], `content=${c[1]}${String(base).replace(/\/+$/, '')}/${c[1]}`);
    });
  }
  return { html: out, og };
}

// ---------- comprobación de que la dirección responde ----------
// De verdad: GET sin caché. «fetch» lo pone main.js (el de Electron, que respeta el proxy del sistema).
function comprobadorHttp(fetchFn) {
  return async (url) => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetchFn(url, { method: 'GET', redirect: 'follow', cache: 'no-store', headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' }, signal: ctl.signal });
      const type = (r.headers && r.headers.get && r.headers.get('content-type')) || '';
      const body = /^text\/html/i.test(type) ? (await r.text()).slice(0, 400000) : '';
      return { status: r.status, type, body };
    } finally {
      clearTimeout(t);
    }
  };
}
// Solo para pruebas: «responde» lo que el wrangler de mentira dejó en <dir>/publicado/<host>/.
function comprobadorDeDisco(dir) {
  return async (url) => {
    const u = new URL(url);
    const estado = path.join(dir, 'estado.json');
    try {
      const e = JSON.parse(fs.readFileSync(estado, 'utf8'));
      if (e.httpFallos > 0) {
        e.httpFallos--;
        fs.writeFileSync(estado, JSON.stringify(e, null, 2));
        return { status: 404, type: 'text/plain', body: '' };
      }
    } catch {}
    const rel = u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname.slice(1));
    const f = path.join(dir, 'publicado', u.hostname, rel);
    if (!existe(f)) return { status: 404, type: 'text/plain', body: '' };
    const ext = path.extname(f).toLowerCase();
    return ext === '.html' ? { status: 200, type: 'text/html; charset=utf-8', body: fs.readFileSync(f, 'utf8') } : { status: 200, type: ext === '.jpg' ? 'image/jpeg' : 'application/octet-stream', body: '' };
  };
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const tituloDe = (html) => {
  const m = String(html).match(/<title[^>]*>[\s\S]*?<\/title>/i);
  return m ? m[0] : '';
};
function borrar(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
  } catch {}
}

class Cloudflare {
  // o = { localizar(): {wrangler,node,electronNode,falso}, dir (carpeta propia en userData), cuentaId(): string,
  //       comprobar(url): {status,type,body}, env?, extraEnv?, esperaMs?, intervaloMs?, tiempos? ({version, whoami} en ms; para pruebas) }
  constructor(o) {
    this.o = o;
    this.dir = o.dir;
    this.trabajo = path.join(o.dir, 'trabajo');
    this.logFile = path.join(o.dir, 'registro.log');
    this.vivos = new Set();
    this.loginChild = null;
    this.versiones = {};
    this.tiempos = { ...TIEMPOS, ...(o.tiempos || {}) };
  }

  herramienta() {
    const l = this.o.localizar();
    return { wrangler: !!l.wrangler, node: !!l.node, electronNode: !!l.electronNode, rutaWrangler: l.wrangler, rutaNode: l.node };
  }

  log(texto) {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      // El registro no crece sin fin: al pasar de 1 MB se queda con el final.
      try {
        if (fs.statSync(this.logFile).size > 1024 * 1024) {
          const t = fs.readFileSync(this.logFile, 'utf8');
          fs.writeFileSync(this.logFile, '… (registro recortado)\n' + t.slice(-300 * 1024), 'utf8');
        }
      } catch {}
      const d = new Date();
      const hora = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
      fs.appendFileSync(this.logFile, `[${hora}] ${sinSecretos(texto).replace(/\r?\n/g, '\n    ')}\n`, 'utf8');
    } catch {}
  }

  // Lanza wrangler sin shell, con los argumentos en lista, sin terminal (modo no interactivo),
  // con tiempo máximo y pudiendo cancelarlo. Devuelve { code, stdout, stderr, out, agotado, cancelado }.
  run(args, { timeout = 60000, onData = null, extraEnv = {}, ref = null, callar = false, cwd = null } = {}) {
    const l = this.o.localizar();
    if (!l.wrangler) return Promise.reject(new CfError('sin-herramienta'));
    if (!l.node) return Promise.reject(new CfError('sin-node'));
    const donde = cwd || this.trabajo;
    fs.mkdirSync(donde, { recursive: true });
    const env = entorno(
      this.o.env || process.env,
      { WRANGLER_CACHE_DIR: path.join(this.dir, 'cache'), CLOUDFLARE_ACCOUNT_ID: this.o.cuentaId ? this.o.cuentaId() : '', ...(this.o.extraEnv || {}), ...extraEnv },
      { electronNode: l.electronNode, falso: l.falso }
    );
    return new Promise((resolve) => {
      const t0 = Date.now();
      let stdout = '';
      let stderr = '';
      let out = '';
      let agotado = false;
      let child;
      try {
        child = spawn(l.node, [l.wrangler, ...args], { cwd: donde, env, shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      } catch (e) {
        this.log(`wrangler ${args.join(' ')}\nNo se pudo lanzar: ${e.message}`);
        return resolve({ code: -1, stdout: '', stderr: String(e.message), out: String(e.message), agotado: false, cancelado: false });
      }
      this.vivos.add(child);
      if (ref) ref(child);
      const timer = setTimeout(() => {
        agotado = true;
        matarArbol(child);
      }, timeout);
      const add = (cual) => (d) => {
        if (cual === 'out') stdout += d;
        else stderr += d;
        out += d;
        if (onData) {
          try {
            onData(String(d), out);
          } catch {}
        }
      };
      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');
      child.stdout.on('data', add('out'));
      child.stderr.on('data', add('err'));
      let hecho = false;
      const fin = (code) => {
        if (hecho) return;
        hecho = true;
        clearTimeout(timer);
        this.vivos.delete(child);
        const cancelado = !!child.cancelado;
        this.log(
          `wrangler ${args.join(' ')}\n→ ${agotado ? 'tiempo agotado' : cancelado ? 'cancelado' : 'código ' + code} · ${((Date.now() - t0) / 1000).toFixed(1)} s${callar ? '' : '\n' + out.trim().slice(0, 6000)}`
        );
        resolve({ code, stdout, stderr, out, agotado, cancelado });
      };
      child.on('error', (e) => {
        out += '\n' + e.message;
        fin(-1);
      });
      child.on('close', (code) => fin(code == null ? -1 : code));
    });
  }
  cancelar(child) {
    if (!child) return;
    child.cancelado = true;
    matarArbol(child);
  }
  cancelarTodo() {
    for (const c of this.vivos) this.cancelar(c);
  }

  // «wrangler --version»: comprueba que la herramienta arranca con el node que hay (también cuando el
  // «node» es el propio ejecutable de VITRINA). Se recuerda por pareja node + wrangler.
  async version({ forzar = false } = {}) {
    const l = this.o.localizar();
    if (!l.wrangler) throw new CfError('sin-herramienta');
    if (!l.node) throw new CfError('sin-node');
    const clave = l.node + '|' + l.wrangler;
    if (!forzar && this.versiones[clave]) return this.versiones[clave];
    const r = await this.run(['--version'], { timeout: this.tiempos.version });
    // Tarda mucho a veces en este PC: no es que la herramienta esté rota, así que se dice aparte.
    if (r.agotado) throw new CfError('tiempo', 'La herramienta de Cloudflare tarda demasiado en arrancar en este PC.');
    const m = r.stdout.match(/(\d+\.\d+\.\d+)/);
    if (r.code !== 0 || !m) {
      if (clasificar(r.out) === 'node-viejo') throw new CfError('node-viejo');
      throw new CfError('desconocido', `La herramienta de Cloudflare no arranca: ${lineaError(r.out) || 'sin respuesta'}`);
    }
    return (this.versiones[clave] = m[1]);
  }

  // ---------- sesión ----------
  // { sesion: 'si' | 'no' | 'desconocida', cuentas: [{ id, name }], error }. Nunca devuelve el token ni el correo.
  async whoami() {
    const r = await this.run(['whoami', '--json'], { timeout: this.tiempos.whoami, callar: true });
    let j = null;
    const a = r.stdout.indexOf('{');
    const b = r.stdout.lastIndexOf('}');
    if (a >= 0 && b > a) {
      try {
        j = JSON.parse(r.stdout.slice(a, b + 1));
      } catch {}
    }
    if (j && j.loggedIn === true) {
      const cuentas = (Array.isArray(j.accounts) ? j.accounts : [])
        .filter((x) => x && x.id)
        .map((x) => ({ id: String(x.id).slice(0, 80), name: String(x.name || x.id).slice(0, 120) }));
      this.log(`whoami: sesión iniciada · ${cuentas.length === 1 ? '1 cuenta' : cuentas.length + ' cuentas'}`);
      return { sesion: 'si', cuentas, error: '' };
    }
    if (j && j.loggedIn === false) {
      this.log('whoami: sin sesión');
      return { sesion: 'no', cuentas: [], error: '' };
    }
    const e = errorDe(r);
    this.log(`whoami: ${e.tipo} · ${lineaError(r.out)}`);
    if (e.tipo === 'sin-sesion') return { sesion: 'no', cuentas: [], error: '' };
    return { sesion: 'desconocida', cuentas: [], error: e.message, tipo: e.tipo };
  }

  // Lo que la app enseña de la conexión. «whoami» manda: si contesta, ya se sabe si hay sesión y que la
  // herramienta arranca. «--version» solo se mira cuando whoami no contesta, para ver si la herramienta está
  // rota de verdad. Y si whoami no llega a tiempo o no hay red, no tumba una sesión que ya estaba confirmada.
  async estado(anterior = {}) {
    const sinRespuesta = (e) => ({ sesion: 'desconocida', cuentas: [], error: (e && (e.message || String(e))) || '', tipo: (e && e.tipo) || '' });
    let r = await this.whoami().catch(sinRespuesta);
    if (r.sesion === 'desconocida' && r.tipo === 'tiempo') {
      this.log('estado: whoami no ha contestado a tiempo; se pregunta otra vez');
      r = await this.whoami().catch(sinRespuesta);
    }
    if (r.sesion !== 'desconocida') return { sesion: r.sesion, cuentas: r.cuentas, error: '', herramientaError: '', version: anterior.version || '' };
    // Solo «no contesta» o «no hay red» son motivo para mantener la sesión confirmada. Cualquier otro fallo
    // (herramienta rota, Node viejo, respuesta que no se entiende) se diagnostica de nuevo con version().
    if (anterior.sesion === 'si' && (r.tipo === 'tiempo' || r.tipo === 'sin-conexion')) {
      this.log('estado: whoami sin respuesta (' + r.tipo + '); se mantiene la sesión ya confirmada');
      return { sesion: 'si', cuentas: anterior.cuentas || [], error: r.error, herramientaError: '', version: anterior.version || '' };
    }
    try {
      return { sesion: 'desconocida', cuentas: [], error: r.error, herramientaError: '', version: await this.version() };
    } catch (e) {
      if (e.tipo === 'tiempo') return { sesion: 'desconocida', cuentas: [], error: r.error, herramientaError: '', version: '' };
      return { sesion: 'desconocida', cuentas: [], error: '', herramientaError: e.message || String(e), version: '' };
    }
  }

  // «wrangler login --browser=false»: imprime la dirección, VITRINA la abre en el navegador y el usuario
  // pulsa «Allow» él mismo. Espera 2 minutos como mucho.
  async login({ onUrl } = {}) {
    if (this.loginChild) throw new CfError('ocupado');
    let abierta = false;
    try {
      const r = await this.run(['login', '--browser=false'], {
        timeout: TIEMPOS.login,
        ref: (c) => (this.loginChild = c),
        callar: true,
        onData: (_d, todo) => {
          if (abierta) return;
          const m = todo.match(/Visit this link to authenticate:\s*(\S+)/) || todo.match(/Opening a link in your default browser:\s*(\S+)/);
          if (m && /^https:\/\/dash\.cloudflare\.com\//.test(m[1])) {
            abierta = true;
            if (onUrl) onUrl(m[1]);
          }
        },
      });
      if (r.code === 0 && /Successfully logged in/i.test(r.out)) {
        this.log('login: sesión iniciada');
        return true;
      }
      this.log(`login: no completado · ${lineaError(r.out.replace(/Visit this link to authenticate:.*/g, ''))}`);
      if (r.cancelado) throw new CfError('cancelado', 'Conexión cancelada.');
      if (r.agotado || /Timed out waiting for authorization code/i.test(r.out)) throw new CfError('tiempo', 'No se ha completado a tiempo (hay 2 minutos). Pulsa otra vez «Conectar con Cloudflare» y acepta en la página que se abre.');
      if (/Consent denied/i.test(r.out)) throw new CfError('denegado', 'En la página de Cloudflare se ha rechazado el permiso. Vuelve a conectar y pulsa «Allow».');
      if (/could not bind to|port is already in use/i.test(r.out)) throw new CfError('puerto', 'Otro programa está usando el puerto 8976 de este PC, que Cloudflare necesita para conectar. Ciérralo o reinicia el PC y vuelve a intentarlo.');
      if (/logged in with an API Token/i.test(r.out)) throw new CfError('token', 'Este PC tiene puesto un token de Cloudflare (CLOUDFLARE_API_TOKEN) y no deja conectar de la forma normal.');
      if (!abierta && !clasificar(r.out)) throw new CfError('desconocido', 'La herramienta de Cloudflare no ha dado la dirección para conectar. Mira el registro.');
      throw errorDe(r);
    } finally {
      this.loginChild = null;
    }
  }
  cancelarLogin() {
    this.cancelar(this.loginChild);
  }
  async logout() {
    const r = await this.run(['logout'], { timeout: TIEMPOS.logout });
    if (r.code !== 0 && !/Not logged in/i.test(r.out)) throw errorDe(r);
    return true;
  }

  // Quita una web de Cloudflare (borra su Worker). No toca nada de VITRINA.
  async borrar(proyecto) {
    if (!/^[a-z0-9]([a-z0-9-]{0,56}[a-z0-9])?$/.test(String(proyecto))) throw new CfError('desconocido', 'Ese nombre no vale en Cloudflare.');
    const r = await this.run(['delete', '--name', proyecto, '--force'], { timeout: TIEMPOS.whoami, cwd: this.trabajo });
    if (r.code === 0 && /Successfully deleted/i.test(r.out)) return true;
    // Si ya no existía allí, también vale: el resultado es el mismo.
    if (/does not exist|not found|\[code: 10007\]|\[code: 10090\]/i.test(r.out)) return true;
    throw errorDe(r);
  }

  // ---------- publicar ----------
  // Copia la web a una carpeta temporal (sitio) junto a otra vacía (trabajo, el cwd de wrangler).
  preparar(archivos, proyecto, base) {
    const index = (archivos || []).find((f) => f.rel.toLowerCase() === 'index.html');
    if (!index) throw new CfError('sin-archivos');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrina-publicar-'));
    const sitio = path.join(tmp, 'sitio');
    const trabajo = path.join(tmp, 'trabajo');
    fs.mkdirSync(sitio);
    fs.mkdirSync(trabajo);
    const t = { tmp, sitio, trabajo, index: path.join(sitio, 'index.html'), original: '', og: 'sin', titulo: '', hayPortada: false, n: 0 };
    try {
      for (const f of archivos) {
        const to = path.resolve(sitio, ...f.rel.split('/'));
        if (!to.startsWith(path.resolve(sitio) + path.sep)) continue;
        fs.mkdirSync(path.dirname(to), { recursive: true });
        if (f === index) t.original = fs.readFileSync(f.abs, 'utf8');
        else {
          fs.copyFileSync(f.abs, to);
          if (f.rel.toLowerCase() === 'portada.jpg') t.hayPortada = true;
        }
        t.n++;
      }
      t.titulo = tituloDe(t.original);
      this.escribirIndex(t, base);
    } catch (e) {
      borrar(tmp);
      throw e;
    }
    return t;
  }
  // index.html de la copia, con la imagen de vista previa apuntando a la dirección real (si ya se sabe).
  escribirIndex(t, base) {
    const r = base ? corregirOg(t.original, base) : { html: t.original, og: /og:image/i.test(t.original) ? 'pendiente' : 'sin' };
    t.og = r.og;
    fs.writeFileSync(t.index, r.html, 'utf8');
  }

  async desplegar(t, proyecto, job) {
    const r = await this.run(ordenDeploy(t.sitio, proyecto), { timeout: TIEMPOS.deploy, cwd: t.trabajo, ref: job.ref });
    const d = leerDeploy(r.out, proyecto);
    if (r.code !== 0 || !d.desplegado || !d.url) {
      if (r.cancelado || r.agotado || clasificar(r.out)) throw errorDe(r);
      if (/differs from the remote configuration/i.test(r.out))
        throw new CfError('tocada', 'Esa web se cambió a mano en el panel de Cloudflare y la herramienta no la pisa sin preguntar. Bórrala allí (o súbela a mano) y vuelve a publicar.');
      if (/already exists in your account/i.test(r.out)) throw new CfError('ya-existe', `En tu cuenta de Cloudflare ya hay algo llamado «${proyecto}» que la herramienta no reconoce como suyo. Bórralo allí o sube la web a mano.`);
      if (r.code !== 0) throw errorDe(r);
      if (d.sinDestino) throw new CfError('sin-destino', 'Cloudflare ha subido la web pero no le ha dado dirección («No targets deployed»). Mira el registro en Ajustes o súbela a mano.');
      throw new CfError('desconocido', `Cloudflare no ha confirmado la publicación${lineaError(r.out) ? ': ' + lineaError(r.out) : ''}. Mira el registro en Ajustes.`);
    }
    return d;
  }

  // Publica una web como Worker de archivos estáticos.
  // job = { proyecto, archivos: [{abs, rel}], subdominio (el de la cuenta, si ya se conoce),
  //         comprobarVistoBueno(), cancelado(), onPaso(texto), ref(child) }
  // Devuelve { url, subdominio, proyecto, version, og, despliegues, responde, titulo, hayPortada }.
  async publicar(job) {
    const paso = (t) => job.onPaso && job.onPaso(t);
    const vivo = () => {
      if (job.cancelado && job.cancelado()) throw new CfError('cancelado');
    };
    const proyecto = job.proyecto;
    const conocido = /^[a-z0-9-]+$/.test(String(job.subdominio || '')) ? String(job.subdominio) : '';
    paso('Preparando los archivos…');
    const t = this.preparar(job.archivos, proyecto, conocido ? `https://${proyecto}.${conocido}.workers.dev` : '');
    try {
      // Justo antes de desplegar: la versión que se va a subir tiene que seguir teniendo el visto bueno.
      vivo();
      if (job.comprobarVistoBueno && !job.comprobarVistoBueno()) throw new CfError('sin-visto-bueno');
      paso('Subiendo a Cloudflare…');
      let d = await this.desplegar(t, proyecto, job);
      let despliegues = 1;
      if (d.subdominio !== conocido && /og:image/i.test(t.original)) {
        // No se sabía el subdominio de la cuenta (o ha cambiado): ahora sí. Se corrige la imagen de vista
        // previa y se vuelve a desplegar (solo sube el index.html cambiado).
        const antes = fs.readFileSync(t.index, 'utf8');
        this.escribirIndex(t, d.url);
        if (fs.readFileSync(t.index, 'utf8') !== antes) {
          this.log(`og:image corregida en la copia → ${d.url}/portada.jpg`);
          vivo();
          if (job.comprobarVistoBueno && !job.comprobarVistoBueno()) throw new CfError('sin-visto-bueno');
          paso('Poniendo su dirección en la vista previa de WhatsApp…');
          d = await this.desplegar(t, proyecto, job);
          despliegues = 2;
        }
      }
      const res = { url: d.url, subdominio: d.subdominio, proyecto, version: d.version, og: t.og === 'pendiente' ? 'sin' : t.og, despliegues, responde: false, titulo: t.titulo, hayPortada: t.hayPortada };
      paso('Comprobando que la dirección responde…');
      res.responde = await this.comprobar(res, { cancelado: job.cancelado });
      return res;
    } finally {
      borrar(t.tmp);
    }
  }

  // Ensayo en seco (docs/cloudflare-workers.md §6): la misma orden con --dry-run. No publica ni necesita sesión.
  // Comprueba que node y wrangler arrancan y leen los archivos de una web.
  async ensayo(job) {
    const t = this.preparar(job.archivos, job.proyecto, '');
    try {
      const r = await this.run(ordenDeploy(t.sitio, job.proyecto, { seco: true }), { timeout: TIEMPOS.ensayo, cwd: t.trabajo, ref: job.ref });
      const leidos = r.out.match(/Read (\d+) files? from the assets directory/);
      if (r.code === 0 && /--dry-run: exiting now/.test(r.out)) return { ok: true, archivos: leidos ? +leidos[1] : t.n };
      throw errorDe(r);
    } finally {
      borrar(t.tmp);
    }
  }

  // GET de / y de /portada.jpg cada 3 s durante ~90 s como mucho: tienen que dar 200 (un 404 los primeros
  // segundos de un Worker nuevo es normal).
  async comprobar(res, { cancelado = null, esperaMs = this.o.esperaMs ?? 90000, intervaloMs = this.o.intervaloMs ?? 3000 } = {}) {
    const fin = Date.now() + esperaMs;
    const v = encodeURIComponent(res.version || Date.now());
    let ultimo = '';
    for (;;) {
      if (cancelado && cancelado()) throw new CfError('cancelado');
      try {
        const r = await this.o.comprobar(`${res.url}/?v=${v}`);
        ultimo = `HTTP ${r.status}`;
        if (r.status === 200 && (!res.titulo || !r.body || String(r.body).includes(res.titulo))) {
          if (!res.hayPortada) break;
          const j = await this.o.comprobar(`${res.url}/portada.jpg?v=${v}`);
          ultimo = `portada.jpg HTTP ${j.status}`;
          if (j.status === 200) break;
        } else if (r.status === 200) ultimo = 'responde, pero aún con otra versión';
      } catch (e) {
        ultimo = e.name === 'AbortError' ? 'sin respuesta' : String(e.message || e).slice(0, 120);
      }
      if (Date.now() + intervaloMs > fin) {
        this.log(`comprobación de ${res.url}: no responde a tiempo (${ultimo})`);
        return false;
      }
      await espera(intervaloMs);
    }
    this.log(`comprobación de ${res.url}: responde bien`);
    return true;
  }
}

module.exports = {
  Cloudflare,
  CfError,
  MENSAJES,
  TIEMPOS,
  LIMITE_WORKERS,
  AVISO_WORKERS,
  FECHA_COMPATIBILIDAD,
  ONBOARDING,
  localizar,
  entorno,
  sinSecretos,
  clasificar,
  lineaError,
  onboardingDe,
  ordenDeploy,
  leerDeploy,
  corregirOg,
  comprobadorHttp,
  comprobadorDeDisco,
  buscarEnPath,
};
