'use strict';
// Motor 3D de VITRINA (WebGL2, sin librerías). Dibuja placas de cristal con la portada de cada web dentro,
// en un plató con una caja de luz arriba, una tira fría a la izquierda y otra cálida detrás.
// Solo sabe de placas, cámara y luz; dónde va cada placa lo decide escena.js.
// Dibuja únicamente cuando se le pide: no tiene bucle propio.
(function (W) {
  const AN = 1.6; // ancho de una placa (el alto es 1)
  const GR = 0.052; // grosor
  const MINI = [256, 160]; // textura de cada placa
  const HD = [800, 500]; // textura de las que están en primer plano
  const HUECOS_HD = 5;

  // ---------------------------------------------------------------- geometría
  // Placa de esquinas redondeadas con canto pulido: cara, chaflán, canto, chaflán y trasera.
  function mallaPlaca() {
    const v = [];
    const ix = [];
    const r = 0.045;
    const b = 0.011;
    const per = [];
    const N = 7;
    for (const [cx, cy, a0] of [[AN / 2 - r, 0.5 - r, 0], [-AN / 2 + r, 0.5 - r, 90], [-AN / 2 + r, -0.5 + r, 180], [AN / 2 - r, -0.5 + r, 270]])
      for (let i = 0; i < N; i++) {
        const a = ((a0 + (90 * i) / (N - 1)) * Math.PI) / 180;
        per.push([cx + r * Math.cos(a), cy + r * Math.sin(a), Math.cos(a), Math.sin(a)]);
      }
    const M = per.length;
    const pon = (x, y, z, nx, ny, nz, k) => (v.push(x, y, z, nx, ny, nz, k), v.length / 7 - 1);
    const cara = (z, nz, k) => {
      const c = pon(0, 0, z, 0, 0, nz, k);
      const ini = v.length / 7;
      for (const p of per) pon(p[0] - p[2] * b, p[1] - p[3] * b, z, 0, 0, nz, k);
      for (let i = 0; i < M; i++) {
        const a = ini + i;
        const s = ini + ((i + 1) % M);
        nz > 0 ? ix.push(c, a, s) : ix.push(c, s, a);
      }
    };
    cara(GR / 2, 1, 0);
    cara(-GR / 2, -1, 2);
    // Perfil del canto, de delante a atrás: [hacia dentro, z, normal afuera, normal z]
    const perfil = [];
    for (let i = 0; i <= 3; i++) {
      const a = (i / 3) * (Math.PI / 2);
      perfil.push([b * (1 - Math.sin(a)), GR / 2 - b * (1 - Math.cos(a)), Math.sin(a), Math.cos(a)]);
    }
    for (let i = 3; i >= 0; i--) {
      const a = (i / 3) * (Math.PI / 2);
      perfil.push([b * (1 - Math.sin(a)), -(GR / 2 - b * (1 - Math.cos(a))), Math.sin(a), -Math.cos(a)]);
    }
    const base = v.length / 7;
    for (const [d, z, no, nz] of perfil) for (const p of per) pon(p[0] - p[2] * d, p[1] - p[3] * d, z, p[2] * no, p[3] * no, nz, 1);
    for (let f = 0; f < perfil.length - 1; f++)
      for (let i = 0; i < M; i++) {
        const a = base + f * M + i;
        const s = base + f * M + ((i + 1) % M);
        ix.push(a, a + M, s, s, a + M, s + M);
      }
    return { v: new Float32Array(v), i: new Uint16Array(ix) };
  }
  // El punto rojo de «vendida»: un botón lacado.
  function mallaPunto() {
    const v = [];
    const ix = [];
    const R = 0.058;
    const H = 0.026;
    const perfil = [];
    for (let i = 0; i <= 9; i++) {
      const a = (i / 9) * (Math.PI / 2);
      const n = Math.hypot(Math.sin(a) / R, Math.cos(a) / H);
      perfil.push([R * Math.sin(a), H * Math.cos(a), Math.sin(a) / R / n, Math.cos(a) / H / n]);
    }
    const M = 40;
    perfil.forEach(([r, z, no, nz]) => {
      for (let i = 0; i < M; i++) {
        const a = (i / M) * Math.PI * 2;
        v.push(r * Math.cos(a), r * Math.sin(a), z, no * Math.cos(a), no * Math.sin(a), nz, 3);
      }
    });
    for (let f = 0; f < perfil.length - 1; f++)
      for (let i = 0; i < M; i++) {
        const a = f * M + i;
        const s = f * M + ((i + 1) % M);
        ix.push(a, a + M, s, s, a + M, s + M);
      }
    return { v: new Float32Array(v), i: new Uint16Array(ix) };
  }

  // ---------------------------------------------------------------- sombreado
  const CAB = `#version 300 es
precision highp float;precision highp sampler2DArray;
uniform vec3 uOjo,uR,uU,uZ;uniform vec4 uLente,uFoco,uPx;uniform vec3 uFondo,uPozo,uPared;uniform float uDia;
float ruido(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
vec3 rayo(vec2 n){return normalize(uR*((n.x-uLente.z)*uLente.x)+uU*((n.y-uLente.w)*uLente.y)-uZ);}
/* La sala: suelo y pared sin línea de horizonte, con un pozo de luz bajo las piezas. */
float borde(){return smoothstep(0.,.20,gl_FragCoord.y/uPx.y);}
vec3 sala(){vec2 n=gl_FragCoord.xy/uPx.xy*2.-1.;vec3 d=rayo(n);float m=borde();vec3 c=uFondo;
 float az=dot(d,uR)/max(.2,-dot(d,uZ));float w=exp(-(d.y-.10)*(d.y-.10)*5.)*exp(-az*az*1.1);c+=uPared*w*m;
 if(d.y<-.002){float t=-uOjo.y/d.y;vec2 p=(uOjo+d*t).xz-uFoco.xz;c+=uPozo*exp(-dot(p,p)/(uFoco.w*uFoco.w))*m;}
 return c;}
vec3 sale(vec3 c){c=pow(max(c,0.),vec3(.45454545));vec2 q=gl_FragCoord.xy;return c+(ruido(q)+ruido(q.yx+vec2(47.,17.))-1.)/255.;}
`;
  const VS_SALA = `#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,.99999,1.);}`;
  const FS_SALA = CAB + `out vec4 o;void main(){o=vec4(sale(sala()),1.);}`;

  const VS_PLACA = `#version 300 es
precision highp float;
layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in float aK;
layout(location=3) in vec3 iPos;layout(location=4) in vec4 iQ;layout(location=5) in vec4 iDat;layout(location=6) in vec4 iTex;layout(location=7) in vec3 iCol;
uniform mat4 uVP;uniform float uEsp,uPunto;
out vec3 vW,vN,vL;out vec2 vT;flat out vec4 vDat,vTex;flat out vec3 vCol;flat out float vK;
vec3 gira(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
void main(){vec3 l=aP;if(uPunto>.5){l*=max(iDat.w,.0001);l+=vec3(.69,-.39,${(GR / 2).toFixed(4)});}
 vec3 w=gira(iQ,l*iDat.x)+iPos;vW=w;vN=gira(iQ,aN);vL=aP;vT=aP.xy/vec2(${AN},1.)+.5;vDat=iDat;vTex=iTex;vCol=iCol;vK=aK;
 if(uEsp>.5)w.y=-w.y;gl_Position=uVP*vec4(w,1.);if(uPunto>.5&&iDat.w<.01)gl_Position=vec4(2.,2.,2.,1.);}`;
  const FS_PLACA = CAB + `
in vec3 vW,vN,vL;in vec2 vT;flat in vec4 vDat,vTex;flat in vec3 vCol;flat in float vK;out vec4 o;
uniform sampler2DArray uMini,uGrande;uniform float uEsp,uGiro;uniform vec3 uVer;
float caja(vec3 d,vec3 c,vec3 u,vec2 h,float b){float k=dot(d,c);if(k<.02)return 0.;vec3 v=cross(c,u);vec2 p=abs(vec2(dot(d,u),dot(d,v))/k);vec2 s=1.-smoothstep(h-b,h+b,p);return s.x*s.y;}
vec3 plato(vec3 d,float r){float cs=cos(uGiro),sn=sin(uGiro);d=vec3(cs*d.x+sn*d.z,d.y,-sn*d.x+cs*d.z);float b=.03+r*.9;
 vec3 c=mix(mix(vec3(.018,.019,.022),vec3(.10,.105,.115),smoothstep(-.4,1.,d.y)),mix(vec3(.42,.425,.44),vec3(.86,.87,.89),smoothstep(-.4,1.,d.y)),uDia);
 c+=vec3(1.,.985,.96)*mix(4.6,3.0,uDia)*caja(d,normalize(vec3(-.10,.86,.50)),vec3(1.,0.,0.),vec2(1.05,.34),b)/(1.+r);
 c+=vec3(.80,.90,1.)*mix(2.6,1.6,uDia)*caja(d,normalize(vec3(-.93,.16,.34)),vec3(0.,0.,1.),vec2(.16,1.1),b)/(1.+r);
 c+=vec3(1.,.83,.66)*mix(3.2,1.6,uDia)*caja(d,normalize(vec3(.88,.20,-.42)),vec3(0.,0.,1.),vec2(.18,1.0),b)/(1.+1.5*r);
 return c;}
vec3 foto(vec2 u,float lod){vec3 c=vCol;if(vTex.z>.001){vec3 m=vTex.y>=0.?texture(uGrande,vec3(u.x,1.-u.y,vTex.y),lod).rgb:texture(uMini,vec3(u.x,1.-u.y,vTex.x),lod).rgb;c=mix(c,m,vTex.z);}return c;}
vec3 difusa(vec2 u,float lod){vec3 c=vCol;if(vTex.z>.001)c=mix(c,textureLod(uMini,vec3(u.x,1.-u.y,vTex.x),lod).rgb,vTex.z);return c;}
void main(){
 float pres=vDat.y;vec3 fondo=sala();float alto=vW.y;float k=pres;
 if(uEsp>.5){k*=mix(.36,.34,uDia)*exp(-alto*2.6)*smoothstep(.86,.12,alto)*borde();if(k<.006){discard;}}
 if(pres<.004)discard;
 vec3 N=normalize(vN),V=normalize(uVer-vW);float nv=max(dot(N,V),0.);vec3 R=reflect(-V,N);vec3 c;
 vec3 L=normalize(vec3(-.20,.86,.50));float nl=dot(N,L);
 vec2 u=clamp(vT,.004,.996);
 if(vK<.5){
  /* La cara: la portada detrás del cristal. Junto al borde, el chaflán la dobla un poco. */
  vec2 q=vec2(abs(vL.x)-${(AN / 2).toFixed(3)},abs(vL.y)-.5);float dist=-max(q.x,q.y);
  vec3 p=foto(u,uEsp>.5?1.3+alto*5.:-.5);
  float luz=mix(.90,.97,uDia)+mix(.16,.06,uDia)*clamp(nl,0.,1.);
  c=p*luz*vDat.z;
  float f=.04+.96*pow(1.-nv,5.);vec3 es=plato(R,.03);
  c=c*(1.-f)+es*f*mix(1.,.62,uDia)*(.35+.65*vDat.z);
  c+=difusa(clamp(1.-u,0.,1.),4.)*.16*smoothstep(.016,0.,dist)*vDat.z;
  if(vDat.w>.01){float ds=length(vL.xy-vec2(.694,-.402));c*=1.-.5*min(1.,vDat.w)*smoothstep(.088,.046,ds);}
 }else if(vK<1.5){
  /* El canto: la luz viaja por dentro del cristal y sale teñida con los colores de la portada. */
  vec3 den=difusa(u,3.2);float z=abs(vL.z)/${(GR / 2).toFixed(4)};
  vec3 vid=mix(den,vec3(.80,.86,.86),mix(.20,.46,uDia));
  float f=.06+.94*pow(1.-nv,4.);
  c=vid*(mix(.30,.60,uDia)+.62*clamp(nl*.7+.3,0.,1.))*(.72+.5*z*z)*vDat.z;
  float fino=clamp(length(fwidth(vN))*1.1,0.,1.);
  c+=plato(R,.16+fino*.8)*(f*.8+.10)*(.45+.55*vDat.z);
 }else if(vK<2.5){
  /* La trasera: satinada. */
  vec3 den=difusa(vec2(1.-u.x,u.y),3.6);c=mix(den*.42,vec3(mix(.055,.62,uDia)),.55)*(.55+.6*clamp(nl,0.,1.))*vDat.z;
  float f=.04+.5*pow(1.-nv,4.);c+=plato(R,.5)*f;
 }else{
  vec3 al=vec3(.88,.055,.02);float f=.05+.95*pow(1.-nv,5.);c=al*(.34+.78*clamp(nl*.8+.2,0.,1.))+plato(R,.05)*f*1.5;
 }
 o=vec4(sale(mix(fondo,c,k)),1.);
}`;
  const VS_SOMBRA = `#version 300 es
precision highp float;layout(location=0) in vec4 iA;layout(location=1) in vec4 iB;uniform mat4 uVP;out vec2 vP;flat out vec4 vB;
void main(){vec2 e=vec2(gl_VertexID&1,(gl_VertexID>>1)&1)*2.-1.;vec2 m=iB.xy+iB.z*1.6;vP=e*m;vB=iB;vec2 d=vec2(cos(iA.z),sin(iA.z));vec2 w=iA.xy+vP.x*d+vP.y*vec2(-d.y,d.x);gl_Position=uVP*vec4(w.x,.0005,w.y,1.);}`;
  const FS_SOMBRA = `#version 300 es
precision highp float;in vec2 vP;flat in vec4 vB;uniform vec4 uPx;out vec4 o;
float s(float x,float h,float b){return .5*(tanh((x+h)/b*1.3)-tanh((x-h)/b*1.3));}
void main(){float a=s(vP.x,vB.x,vB.z)*s(vP.y,vB.y,vB.z)*vB.w*smoothstep(0.,.18,gl_FragCoord.y/uPx.y);o=vec4(0.,0.,0.,a);}`;
  // Plano pintado en el suelo (Zonas): una textura con las carreteras.
  const VS_PLANO = `#version 300 es
precision highp float;uniform mat4 uVP;uniform vec4 uCaja;out vec2 vU;void main(){vec2 e=vec2(gl_VertexID&1,(gl_VertexID>>1)&1);vU=e;gl_Position=uVP*vec4(uCaja.x+e.x*uCaja.z,.0002,uCaja.y+e.y*uCaja.w,1.);}`;
  const FS_PLANO = `#version 300 es
precision highp float;in vec2 vU;uniform sampler2D uT;uniform float uA;uniform vec3 uTinta;uniform vec4 uPx;out vec4 o;void main(){float a=texture(uT,vU).a*uA*smoothstep(0.,.2,gl_FragCoord.y/uPx.y);o=vec4(uTinta*a,a);}`;

  // ---------------------------------------------------------------- cuentas
  const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) o[i * 4 + j] = a[j] * b[i * 4] + a[4 + j] * b[i * 4 + 1] + a[8 + j] * b[i * 4 + 2] + a[12 + j] * b[i * 4 + 3];
    return o;
  };
  // Giro a partir de yaw (Y), cabeceo (X) y ladeo (Z), en ese orden.
  const giro = (yaw = 0, cab = 0, lad = 0) => {
    const [cy, sy, cx, sx, cz, sz] = [Math.cos(yaw / 2), Math.sin(yaw / 2), Math.cos(cab / 2), Math.sin(cab / 2), Math.cos(lad / 2), Math.sin(lad / 2)];
    return [cy * sx * cz + sy * cx * sz, sy * cx * cz - cy * sx * sz, cy * cx * sz - sy * sx * cz, cy * cx * cz + sy * sx * sz];
  };
  const gira = (q, v, inv) => {
    const s = inv ? -1 : 1;
    const [x, y, z, w] = [q[0] * s, q[1] * s, q[2] * s, q[3]];
    const tx = 2 * (y * v[2] - z * v[1]);
    const ty = 2 * (z * v[0] - x * v[2]);
    const tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
  };
  const lineal = (hex) => [1, 3, 5].map((i) => Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.2));

  const LUZ = {
    noche: { dia: 0, fondo: '#101113', pozo: [0.026, 0.0275, 0.031], pared: [0.0135, 0.0145, 0.017], sombra: 0.86, tinta: [0.62, 0.64, 0.68] },
    dia: { dia: 1, fondo: '#E7E8EA', pozo: [0.15, 0.15, 0.148], pared: [0.1, 0.1, 0.1], sombra: 0.3, tinta: [0.16, 0.17, 0.19] },
  };

  W.Motor3D = function (cv) {
    let g = null;
    try {
      g = cv.getContext('webgl2', { alpha: false, antialias: true, depth: true, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: false });
    } catch {}
    if (!g) return null;
    const inf = g.getExtension('WEBGL_debug_renderer_info');
    const grafica = String(inf ? g.getParameter(inf.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER));
    const placas = []; // { p: posición…, capa, hd, tex, col, dot }
    let P = {};
    let gl = {};
    let cap = 0;
    let perdido = false;
    const luz = { ...mezcla(LUZ.noche, LUZ.noche, 0) };
    const cam = { yaw: 0, pit: 0.2, dist: 7, foco: [0, 0.5, 0], fov: 30, lx: 0, ly: 0, pozo: [0, 0, 4] };
    const M = { vp: null, ojo: [0, 0, 0], r: [1, 0, 0], u: [0, 1, 0], z: [0, 0, 1], tx: 1, ty: 1 };

    function mezcla(a, b, k) {
      const m = (x, y) => x + (y - x) * k;
      const f = [lineal(a.fondo), lineal(b.fondo)];
      return { dia: m(a.dia, b.dia), fondo: f[0].map((x, i) => m(x, f[1][i])), pozo: a.pozo.map((x, i) => m(x, b.pozo[i])), pared: a.pared.map((x, i) => m(x, b.pared[i])), sombra: m(a.sombra, b.sombra), tinta: a.tinta.map((x, i) => m(x, b.tinta[i])) };
    }
    function programa(v, f) {
      const p = g.createProgram();
      for (const [t, s] of [[g.VERTEX_SHADER, v], [g.FRAGMENT_SHADER, f]]) {
        const x = g.createShader(t);
        g.shaderSource(x, s);
        g.compileShader(x);
        g.attachShader(p, x);
        if (!g.getShaderParameter(x, g.COMPILE_STATUS) && !g.isContextLost()) throw new Error(g.getShaderInfoLog(x));
      }
      g.linkProgram(p);
      if (!g.getProgramParameter(p, g.LINK_STATUS) && !g.isContextLost()) throw new Error(g.getProgramInfoLog(p));
      const u = {};
      const n = g.getProgramParameter(p, g.ACTIVE_UNIFORMS) || 0;
      for (let i = 0; i < n; i++) {
        const a = g.getActiveUniform(p, i);
        u[a.name] = g.getUniformLocation(p, a.name);
      }
      return { p, u };
    }
    const INST = 18; // números por placa
    function malla(m) {
      const vao = g.createVertexArray();
      g.bindVertexArray(vao);
      const vb = g.createBuffer();
      g.bindBuffer(g.ARRAY_BUFFER, vb);
      g.bufferData(g.ARRAY_BUFFER, m.v, g.STATIC_DRAW);
      [[0, 3, 0], [1, 3, 12], [2, 1, 24]].forEach(([l, n, o]) => {
        g.enableVertexAttribArray(l);
        g.vertexAttribPointer(l, n, g.FLOAT, false, 28, o);
      });
      const ib = g.createBuffer();
      g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, ib);
      g.bufferData(g.ELEMENT_ARRAY_BUFFER, m.i, g.STATIC_DRAW);
      g.bindBuffer(g.ARRAY_BUFFER, gl.inst);
      [[3, 3, 0], [4, 4, 3], [5, 4, 7], [6, 4, 11], [7, 3, 15]].forEach(([l, n, o]) => {
        g.enableVertexAttribArray(l);
        g.vertexAttribPointer(l, n, g.FLOAT, false, INST * 4, o * 4);
        g.vertexAttribDivisor(l, 1);
      });
      g.bindVertexArray(null);
      return { vao, n: m.i.length };
    }
    function montar() {
      P = { sala: programa(VS_SALA, FS_SALA), placa: programa(VS_PLACA, FS_PLACA), sombra: programa(VS_SOMBRA, FS_SOMBRA), plano: programa(VS_PLANO, FS_PLANO) };
      gl = { inst: g.createBuffer(), som: g.createBuffer(), vacio: g.createVertexArray() };
      // Texturas comprimidas: casi todas las gráficas las admiten. Si no, se suben como imágenes sueltas.
      const s3 = !W.vitrina.movil && g.getExtension('WEBGL_compressed_texture_s3tc_srgb');
      gl.bc = s3 ? s3.COMPRESSED_SRGB_S3TC_DXT1_EXT : 0;
      gl.placa = malla(mallaPlaca());
      gl.punto = malla(mallaPunto());
      gl.vsom = g.createVertexArray();
      g.bindVertexArray(gl.vsom);
      g.bindBuffer(g.ARRAY_BUFFER, gl.som);
      [0, 1].forEach((l) => {
        g.enableVertexAttribArray(l);
        g.vertexAttribPointer(l, 4, g.FLOAT, false, 32, l * 16);
        g.vertexAttribDivisor(l, 1);
      });
      g.bindVertexArray(null);
      cap = 0;
      g.enable(g.DEPTH_TEST);
      g.enable(g.CULL_FACE);
      g.depthFunc(g.LEQUAL);
    }
    const aniso = () => {
      const e = g.getExtension('EXT_texture_filter_anisotropic');
      if (e) g.texParameterf(g.TEXTURE_2D_ARRAY, e.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, g.getParameter(e.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    };
    function pila([w, h], n) {
      const t = g.createTexture();
      g.bindTexture(g.TEXTURE_2D_ARRAY, t);
      g.texStorage3D(g.TEXTURE_2D_ARRAY, Math.floor(Math.log2(Math.max(w, h))) + 1, gl.bc || g.SRGB8_ALPHA8, w, h, n);
      g.texParameteri(g.TEXTURE_2D_ARRAY, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
      g.texParameteri(g.TEXTURE_2D_ARRAY, g.TEXTURE_MAG_FILTER, g.LINEAR);
      g.texParameteri(g.TEXTURE_2D_ARRAY, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
      g.texParameteri(g.TEXTURE_2D_ARRAY, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      aniso();
      return t;
    }
    // Sitio para las texturas de n placas. Si hay que crecer, se vacía y hay que volver a subirlas (devuelve true).
    function reservar(n) {
      if (gl.mini && n <= cap) return false;
      if (gl.mini) g.deleteTexture(gl.mini);
      cap = Math.min(g.getParameter(g.MAX_ARRAY_TEXTURE_LAYERS), Math.max(16, Math.ceil(n / 16) * 16 + 8));
      gl.mini = pila(MINI, cap);
      if (!gl.hd) gl.hd = pila(HD, HUECOS_HD);
      return true;
    }
    function soltar() {
      if (gl.mini) g.deleteTexture(gl.mini);
      if (gl.hd) g.deleteTexture(gl.hd);
      gl.mini = gl.hd = null;
      cap = 0;
    }
    const sucias = { mini: false, hd: false };
    function subir(que, capa, bitmap) {
      if (perdido || !gl[que] || (que === 'mini' && capa >= cap)) return false;
      g.bindTexture(g.TEXTURE_2D_ARRAY, gl[que]);
      g.texSubImage3D(g.TEXTURE_2D_ARRAY, 0, 0, 0, capa, bitmap.width, bitmap.height, 1, g.RGBA, g.UNSIGNED_BYTE, bitmap);
      sucias[que] = true;
      return true;
    }
    // La imagen y sus reducciones vienen ya hechas y comprimidas, una detrás de otra.
    function subirHecha(que, capa, b) {
      if (perdido || !gl[que] || !gl.bc || (que === 'mini' && capa >= cap)) return false;
      let [w, h] = que === 'mini' ? MINI : HD;
      g.bindTexture(g.TEXTURE_2D_ARRAY, gl[que]);
      for (let n = 0, o = 0; o < b.length; n++) {
        const peso = Math.ceil(w / 4) * Math.ceil(h / 4) * 8;
        g.compressedTexSubImage3D(g.TEXTURE_2D_ARRAY, n, 0, 0, capa, w, h, 1, gl.bc, b, o, peso);
        o += peso;
        w = Math.max(1, w >> 1);
        h = Math.max(1, h >> 1);
      }
      return true;
    }
    function plano(canvas, caja) {
      if (!gl.plano) {
        gl.plano = g.createTexture();
      }
      g.bindTexture(g.TEXTURE_2D, gl.plano);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, canvas);
      g.generateMipmap(g.TEXTURE_2D);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      const e = g.getExtension('EXT_texture_filter_anisotropic');
      if (e) g.texParameterf(g.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      gl.caja = caja;
    }

    try {
      montar();
    } catch (e) {
      console.warn('3D:', e.message);
      return null;
    }

    // ---------------------------------------------------------------- cámara
    function encuadrar() {
      const { yaw, pit, dist, foco, fov, lx, ly } = cam;
      const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pit), Math.sin(pit)];
      M.r = [cy, 0, -sy];
      M.z = [sy * cp, sp, cy * cp];
      M.u = [M.z[1] * M.r[2] - M.z[2] * M.r[1], M.z[2] * M.r[0] - M.z[0] * M.r[2], M.z[0] * M.r[1] - M.z[1] * M.r[0]];
      M.ojo = foco.map((f, i) => f + M.z[i] * dist);
      const asp = cv.width / Math.max(1, cv.height);
      M.ty = Math.tan((fov * Math.PI) / 360);
      M.tx = M.ty * asp;
      const n = Math.max(0.05, dist * 0.04);
      const f = dist + 60;
      // lx, ly: desplazamiento de la lente, para centrar el asunto en una parte del lienzo.
      const pr = new Float32Array([1 / M.tx, 0, 0, 0, 0, 1 / M.ty, 0, 0, -lx, -ly, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]);
      const d = (a) => -(a[0] * M.ojo[0] + a[1] * M.ojo[1] + a[2] * M.ojo[2]);
      const v = new Float32Array([M.r[0], M.u[0], M.z[0], 0, M.r[1], M.u[1], M.z[1], 0, M.r[2], M.u[2], M.z[2], 0, d(M.r), d(M.u), d(M.z), 1]);
      M.vp = mul(pr, v);
    }
    // Punto del mundo → [x, y] en 0…1 del lienzo y distancia (negativa si queda detrás).
    function aPantalla(x, y, z) {
      const m = M.vp;
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      return [0.5 + (0.5 * (m[0] * x + m[4] * y + m[8] * z + m[12])) / w, 0.5 - (0.5 * (m[1] * x + m[5] * y + m[9] * z + m[13])) / w, w];
    }
    function rayo(u, v) {
      const a = (u * 2 - 1 - cam.lx) * M.tx;
      const b = (1 - v * 2 - cam.ly) * M.ty;
      const d = [0, 1, 2].map((i) => M.r[i] * a + M.u[i] * b - M.z[i]);
      const l = Math.hypot(...d);
      return d.map((x) => x / l);
    }
    // Placa bajo un punto del lienzo (0…1): índice o -1.
    function tocar(u, v, vale) {
      const d = rayo(u, v);
      let mejor = -1;
      let dm = 1e9;
      for (let i = 0; i < placas.length; i++) {
        const q = placas[i];
        if (q.e[8] < 0.5 || (vale && !vale(i))) continue;
        const o = gira([q.e[3], q.e[4], q.e[5], q.e[6]], [M.ojo[0] - q.e[0], M.ojo[1] - q.e[1], M.ojo[2] - q.e[2]], true);
        const r = gira([q.e[3], q.e[4], q.e[5], q.e[6]], d, true);
        const h = [(AN / 2) * q.e[7], 0.5 * q.e[7], (GR / 2) * q.e[7]];
        let a = 0;
        let b = 1e9;
        for (let k = 0; k < 3 && a <= b; k++) {
          if (Math.abs(r[k]) < 1e-7) {
            if (Math.abs(o[k]) > h[k]) a = 1e10;
            continue;
          }
          const t1 = (-h[k] - o[k]) / r[k];
          const t2 = (h[k] - o[k]) / r[k];
          a = Math.max(a, Math.min(t1, t2));
          b = Math.min(b, Math.max(t1, t2));
        }
        if (a <= b && a < dm) {
          dm = a;
          mejor = i;
        }
      }
      return mejor;
    }

    // ---------------------------------------------------------------- dibujar
    let datos = new Float32Array(0);
    let sombras = new Float32Array(0);
    function dibujar({ espejo = true, giroLuz = 0, planoA = 0 } = {}) {
      if (perdido || g.isContextLost() || cv.width < 2) return;
      for (const q of ['mini', 'hd'])
        if (sucias[q] && gl[q]) {
          g.bindTexture(g.TEXTURE_2D_ARRAY, gl[q]);
          g.generateMipmap(g.TEXTURE_2D_ARRAY);
          sucias[q] = false;
        }
      encuadrar();
      const n = placas.length;
      if (datos.length < n * INST) {
        datos = new Float32Array((n + 32) * INST);
        sombras = new Float32Array((n + 32) * 8);
      }
      let m = 0;
      let s = 0;
      let puntos = 0;
      for (let i = 0; i < n; i++) {
        const q = placas[i];
        const e = q.e;
        if (e[8] < 0.004 || e[7] < 0.004) continue;
        const o = m * INST;
        datos[o] = e[0]; datos[o + 1] = e[1]; datos[o + 2] = e[2];
        const l = Math.hypot(e[3], e[4], e[5], e[6]) || 1;
        datos[o + 3] = e[3] / l; datos[o + 4] = e[4] / l; datos[o + 5] = e[5] / l; datos[o + 6] = e[6] / l;
        datos[o + 7] = e[7]; datos[o + 8] = Math.min(1, e[8]); datos[o + 9] = e[9]; datos[o + 10] = e[10];
        datos[o + 11] = q.capa; datos[o + 12] = q.hd; datos[o + 13] = q.tex; datos[o + 14] = i;
        datos[o + 15] = q.col[0]; datos[o + 16] = q.col[1]; datos[o + 17] = q.col[2];
        if (e[10] > 0.01) puntos++;
        m++;
        // Sombra de contacto: la huella de la placa en el suelo, más difusa cuanto más alta está.
        const Q = [e[3] / l, e[4] / l, e[5] / l, e[6] / l];
        const X = gira(Q, [1, 0, 0]);
        const Y = gira(Q, [0, 1, 0]);
        const Z = gira(Q, [0, 0, 1]);
        const bajo = e[1] - e[7] * ((AN / 2) * Math.abs(X[1]) + 0.5 * Math.abs(Y[1]) + (GR / 2) * Math.abs(Z[1]));
        if (bajo < 1.5 && q.som > 0) {
          const k = s * 8;
          const h = Math.max(0, bajo);
          sombras[k] = e[0]; sombras[k + 1] = e[2]; sombras[k + 2] = Math.atan2(X[2], X[0]); sombras[k + 3] = 0;
          sombras[k + 4] = (AN / 2) * e[7] * Math.hypot(X[0], X[2]);
          sombras[k + 5] = e[7] * (0.5 * Math.hypot(Y[0], Y[2]) + (GR / 2) * Math.hypot(Z[0], Z[2]));
          sombras[k + 6] = 0.05 + h * 0.6 + 0.07 * e[7];
          sombras[k + 7] = (luz.sombra * Math.min(1, e[8]) * q.som) / (1 + h * 5);
          s++;
        }
      }
      g.viewport(0, 0, cv.width, cv.height);
      const comun = (p) => {
        g.useProgram(p.p);
        const u = p.u;
        if (u.uVP) g.uniformMatrix4fv(u.uVP, false, M.vp);
        if (u.uOjo) g.uniform3fv(u.uOjo, M.ojo);
        if (u.uR) g.uniform3fv(u.uR, M.r);
        if (u.uU) g.uniform3fv(u.uU, M.u);
        if (u.uZ) g.uniform3fv(u.uZ, M.z);
        if (u.uLente) g.uniform4f(u.uLente, M.tx, M.ty, cam.lx, cam.ly);
        if (u.uFoco) g.uniform4f(u.uFoco, cam.pozo[0], 0, cam.pozo[1], cam.pozo[2]);
        if (u.uPx) g.uniform4f(u.uPx, cv.width, cv.height, 0, 0);
        if (u.uFondo) g.uniform3fv(u.uFondo, luz.fondo);
        if (u.uPozo) g.uniform3fv(u.uPozo, luz.pozo);
        if (u.uPared) g.uniform3fv(u.uPared, luz.pared);
        if (u.uDia) g.uniform1f(u.uDia, luz.dia);
      };
      // 1. La sala tapa el lienzo entero: no hace falta limpiar el color.
      g.depthMask(true);
      g.clearDepth(1);
      g.clear(g.DEPTH_BUFFER_BIT);
      g.disable(g.BLEND);
      g.disable(g.DEPTH_TEST);
      comun(P.sala);
      g.bindVertexArray(gl.vacio);
      g.drawArrays(g.TRIANGLES, 0, 3);
      if (planoA > 0.01 && gl.plano) {
        g.enable(g.BLEND);
        g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
        g.disable(g.CULL_FACE);
        comun(P.plano);
        g.uniform4fv(P.plano.u.uCaja, gl.caja);
        g.uniform1f(P.plano.u.uA, planoA);
        g.uniform3fv(P.plano.u.uTinta, luz.tinta);
        g.activeTexture(g.TEXTURE0);
        g.bindTexture(g.TEXTURE_2D, gl.plano);
        g.uniform1i(P.plano.u.uT, 0);
        g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
        g.disable(g.BLEND);
        g.enable(g.CULL_FACE);
      }
      g.enable(g.DEPTH_TEST);
      if (!m || !gl.mini) return;
      g.bindBuffer(g.ARRAY_BUFFER, gl.inst);
      g.bufferData(g.ARRAY_BUFFER, datos.subarray(0, m * INST), g.DYNAMIC_DRAW);
      const pinta = (esp) => {
        const u = P.placa.u;
        comun(P.placa);
        // El reflejo se mira desde debajo del suelo: cambia el punto de vista y el sentido de las caras.
        g.uniform3f(u.uVer, M.ojo[0], esp ? -M.ojo[1] : M.ojo[1], M.ojo[2]);
        g.uniform1f(u.uEsp, esp ? 1 : 0);
        g.uniform1f(u.uGiro, giroLuz);
        g.uniform1i(u.uMini, 0);
        g.uniform1i(u.uGrande, 1);
        g.activeTexture(g.TEXTURE0);
        g.bindTexture(g.TEXTURE_2D_ARRAY, gl.mini);
        g.activeTexture(g.TEXTURE1);
        g.bindTexture(g.TEXTURE_2D_ARRAY, gl.hd);
        g.frontFace(esp ? g.CW : g.CCW);
        g.uniform1f(u.uPunto, 0);
        g.bindVertexArray(gl.placa.vao);
        g.drawElementsInstanced(g.TRIANGLES, gl.placa.n, g.UNSIGNED_SHORT, 0, m);
        if (puntos) {
          g.uniform1f(u.uPunto, 1);
          g.bindVertexArray(gl.punto.vao);
          g.drawElementsInstanced(g.TRIANGLES, gl.punto.n, g.UNSIGNED_SHORT, 0, m);
        }
        g.frontFace(g.CCW);
      };
      if (espejo) {
        pinta(true);
        g.clear(g.DEPTH_BUFFER_BIT);
      }
      if (s) {
        g.enable(g.BLEND);
        g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);
        g.disable(g.DEPTH_TEST);
        g.disable(g.CULL_FACE);
        comun(P.sombra);
        g.bindBuffer(g.ARRAY_BUFFER, gl.som);
        g.bufferData(g.ARRAY_BUFFER, sombras.subarray(0, s * 8), g.DYNAMIC_DRAW);
        g.bindVertexArray(gl.vsom);
        g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, s);
        g.enable(g.CULL_FACE);
        g.enable(g.DEPTH_TEST);
        g.disable(g.BLEND);
      }
      pinta(false);
      g.bindVertexArray(null);
    }

    const M3 = {
      cv,
      cam,
      placas,
      grafica,
      porPrograma: /swiftshader|llvmpipe|softpipe|software|basic render/i.test(grafica),
      AN,
      GR,
      MINI,
      HD,
      HUECOS_HD,
      nueva: () => ({ e: new Float64Array(11), v: new Float64Array(11), o: new Float64Array(11), espera: 0, som: 1, capa: 0, hd: -1, tex: 0, col: [0.1, 0.1, 0.11] }),
      reservar,
      soltar,
      subir,
      subirHecha,
      comprime: () => !!gl.bc,
      plano,
      encuadrar,
      aPantalla,
      rayo,
      tocar,
      dibujar,
      ojo: () => M.ojo,
      conTexturas: () => !!gl.mini,
      // Luz de la sala: 0 noche … 1 día.
      luz: (k) => Object.assign(luz, mezcla(LUZ.noche, LUZ.dia, k)),
      medida(w, h, dpr) {
        const a = Math.max(1, Math.round(w * dpr));
        const b = Math.max(1, Math.round(h * dpr));
        if (cv.width === a && cv.height === b) return false;
        cv.width = a;
        cv.height = b;
        return true;
      },
      alVolver: null,
    };
    cv.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      perdido = true;
    });
    cv.addEventListener('webglcontextrestored', () => {
      try {
        montar();
        gl.mini = gl.hd = null;
        perdido = false;
        M3.alVolver && M3.alVolver();
      } catch (e) {
        console.warn('3D:', e.message);
      }
    });
    return M3;
  };
  W.Motor3D.giro = giro;
  W.Motor3D.gira = gira;
})(typeof window === 'undefined' ? globalThis : window);
