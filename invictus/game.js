"use strict";
/* 인빅투스: 무너진 하늘 — 게임 코드
   1 화면과 전장, 2 갑옷 몸, 3 움직임, 4 빛·먼지·소리, 5 영웅 세 명, 6 싸움,
   7 상태 흐름, 8 입력, 9 화면 표시, 10 그래픽 품질, 11 멈춤과 설정, 12 영웅 고르기와 결과, 13 반복과 시작, 14 그림 자료 */
(() => {
/* ===== 1. 화면과 전장 ===== */
const T = THREE,
  V3 = T.Vector3,
  Q4 = T.Quaternion,
  R = Math.random,
  PI = Math.PI,
  $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t,
  rnd = (a, b) => a + R() * (b - a),
  damp = (a, b, l, dt) => a + (b - a) * (1 - Math.exp(-l * dt)),
  sstep = (a, b, x) => {
    x = clamp((x - a) / (b - a), 0, 1);
    return x * x * (3 - 2 * x);
  },
  wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)),
  hyp = Math.hypot;
class Spring {
  constructor(x = 0, k = 120, c = 14) {
    this.x = this.t = x;
    this.v = 0;
    this.k = k;
    this.c = c;
  }
  step(dt) {
    const n = Math.max(1, Math.ceil(dt / 0.01)),
      h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += ((this.t - this.x) * this.k - this.v * this.c) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  kick(v) {
    this.v += v;
  }
  set(x) {
    this.x = this.t = x;
    this.v = 0;
  }
}
const scene = new T.Scene(),
  cam = new T.PerspectiveCamera(52, 1, 0.08, 400),
  uT = { value: 0 },
  uHeal = { value: 0 },
  uBolt = { value: 0 };
scene.fog = new T.FogExp2(0x231a35, 0.0165);
let renderer,
  composer,
  bloom,
  finalP,
  lost = false;
const TEX = {};
const NOISE = `float hs(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); } float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hs(i), hs(i + vec2(1, 0)), f.x), mix(hs(i + vec2(0, 1)), hs(i + vec2(1, 1)), f.x), f.y); } float fb(vec2 p){ return ns(p) * .5 + ns(p * 2.1 + 3.) * .28 + ns(p * 4.3 + 7.) * .14 + ns(p * 9.1 + 1.) * .08; }`;
const FIN = {
  uniforms: { tDiffuse: { value: null }, t: { value: 0 }, ab: { value: 0 }, dr: { value: new T.Vector2(1, 0) }, vig: { value: 0 }, fl: { value: new T.Vector4(0, 0, 0, 0) } },
  vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float t, ab, vig; uniform vec2 dr; uniform vec4 fl; varying vec2 u; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); } void main(){ vec2 d = u - .5; vec3 c; if (ab > .002) { vec2 o = (d * .5 + dr * .25) * ab * .035; c = vec3(texture2D(tDiffuse, u - o).r, texture2D(tDiffuse, u).g, texture2D(tDiffuse, u + o).b); } else c = texture2D(tDiffuse, u).rgb; float q = dot(d, d); c *= 1. - smoothstep(.16, .7, q) * (.55 + vig * .6); float l = dot(c, vec3(.3, .55, .15)); c = mix(c, vec3(l) * vec3(.78, .86, 1.15), vig * .45); c += (h(u * 917. + fract(t)) - .5) * .022; c = mix(c, fl.rgb, fl.a); gl_FragColor = vec4(c, 1.); }`,
};
function initGL() {
  renderer = new T.WebGLRenderer({ canvas: $('#view'), antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.REVISION < 182 ? T.PCFSoftShadowMap : T.PCFShadowMap;
  const v = $('#view');
  /* 그래픽 장치가 끊기면 싸움을 멈추고 안내한다. 돌아오면 멈춘 자리에서 이어 간다 */
  v.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    onLost(true);
  });
  v.addEventListener('webglcontextrestored', () => {
    /* 옛 장치에 있던 것은 이미 사라졌으므로 버리지 않고 새로 만든다 */
    composer = null;
    sun.shadow.map = null;
    makeEnv();
    setQuality(lastG);
    lost = false;
    onLost(false);
  });
}
/* o = { res 해상도 배율, shw 그림자 0~2, ms 가장자리 다듬기 } */
let lastG = null;
function setQuality(o) {
  lastG = o;
  const w = innerWidth,
    h = innerHeight,
    pr = Math.min(devicePixelRatio || 1, o.cap) * o.res;
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  sun.castShadow = o.shw > 0;
  /* 휴대폰: 그림자는 두 장면에 한 번, 불빛은 절반만 */
  renderer.shadowMap.autoUpdate = !o.lite;
  LP.forEach((l, i) => (l.visible = !o.lite || i < 2));
  FLAMES.l?.forEach((l, i) => (l.visible = !o.lite || i < 1));
  const S = [512, 1024, 2048][o.shw];
  if (sun.shadow.mapSize.x !== S) {
    sun.shadow.mapSize.set(S, S);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  }
  if (composer) {
    composer.renderTarget1?.dispose();
    composer.renderTarget2?.dispose();
    composer.passes?.forEach((p) => p !== bloom && p !== finalP && p.dispose?.());
    composer.dispose?.();
    bloom?.dispose();
    finalP?.material?.dispose();
    finalP?.dispose?.();
  }
  const rt = new T.WebGLRenderTarget(Math.max(1, (w * pr) | 0), Math.max(1, (h * pr) | 0), { type: T.HalfFloatType, samples: o.ms });
  composer = new T.EffectComposer(renderer, rt);
  composer.setPixelRatio(pr);
  composer.setSize(w, h);
  composer.addPass(new T.RenderPass(scene, cam));
  bloom = new T.UnrealBloomPass(new T.Vector2(w / 2, h / 2), 0.5, 0.55, 1);
  /* 빛 번짐: 휴대폰은 절반 크기로 계산하고, 가장 가벼울 때는 끈다 */
  const bs = bloom.setSize.bind(bloom);
  bloom.setSize = (a, b) => bs(Math.max(2, a * o.blm), Math.max(2, b * o.blm));
  if (o.blm > 0) composer.addPass(bloom);
  composer.addPass(new T.OutputPass());
  finalP = new T.ShaderPass(FIN);
  composer.addPass(finalP);
}
/* 빛 */
const hemi = new T.HemisphereLight(0xa79fd6, 0x6a5058, 1.05),
  sun = new T.DirectionalLight(0xffc08c, 5.6),
  rim = new T.DirectionalLight(0x9a7aff, 2.3);
sun.castShadow = true;
sun.shadow.camera.left = sun.shadow.camera.bottom = -13;
sun.shadow.camera.right = sun.shadow.camera.top = 13;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 60;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.035;
sun.shadow.radius = 3;
scene.add(hemi, sun, sun.target, rim, rim.target);
const SUND = new V3(-0.62, 0.62, 0.48).normalize();
const LP = [];
for (let i = 0; i < 4; i++) {
  const l = new T.PointLight(0xffffff, 0, 11, 1.7);
  l.u = { t: 0, d: 1, p: 0 };
  scene.add(l);
  LP.push(l);
}
function light(p, c, w, d = 0.3) {
  let l = LP[0];
  for (const q of LP) {
    if (q.u.t <= 0) {
      l = q;
      break;
    }
    if (q.intensity < l.intensity) l = q;
  }
  l.position.copy(p);
  l.color.set(c);
  l.u.t = l.u.d = d;
  l.u.p = w;
}
/* 땅의 높낮이: 가운데 단, 투기장, 바깥 계단 네 칸, 회랑 */
const AR = 12,
  ST = 0.62,
  STN = 4,
  STH = 0.3,
  TER = STH * STN,
  WALL = 18.4,
  DAIS = 3.3;
function ground(x, z) {
  const r = hyp(x, z);
  if (r < DAIS) return 0.2;
  if (r < DAIS + 0.35) return 0.1;
  if (r < AR) return 0;
  const i = Math.floor((r - AR) / ST) + 1;
  return Math.min(i, STN) * STH;
}
/* 돌 재질: 어느 면에서 봐도 늘어나지 않게 세 방향에서 입힌다 */
let STONE = null;
function stoneMat(o = {}) {
  const m = new T.MeshStandardMaterial({ color: o.c ?? 0xffffff, roughness: 0.88, metalness: 0, vertexColors: !!o.vc, side: o.side ?? T.FrontSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.tS = { value: TEX.g_stone };
    s.uniforms.T = uT;
    s.uniforms.uK = { value: o.k ?? 0.34 };
    s.uniforms.uF = { value: o.floor ? 1 : 0 };
    s.uniforms.heal = uHeal;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 wP, wN;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n vec4 wq = vec4(position, 1.); vec3 nq = normal;\n#ifdef USE_INSTANCING\n wq = instanceMatrix * wq; nq = mat3(instanceMatrix) * nq;\n#endif\n wP = ${o.local ? 'wq.xyz' : '(modelMatrix * wq).xyz'}; wN = ${o.local ? 'nq' : 'mat3(modelMatrix) * nq'};`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D tS; uniform float T, uK, uF, heal; varying vec3 wP, wN; float gRune; ${NOISE}`)
      .replace(
        '#include <map_fragment>',
        `vec3 bw = pow(abs(normalize(wN)), vec3(6.)); bw /= bw.x + bw.y + bw.z; vec3 q = wP * uK; vec3 tx = texture2D(tS, q.zy).rgb * bw.x + texture2D(tS, q.xz).rgb * bw.y + texture2D(tS, q.xy).rgb * bw.z; float big = fb(wP.xz * .33 + wP.y * .4), sm = fb(wP.xz * 2.6 + wP.yy * 2.1); tx = mix(vec3(dot(tx, vec3(.33))), tx, .55) * vec3(1.02, .96, 1.06); diffuseColor.rgb *= tx * (.62 + big * .75) * (.8 + sm * .4); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12, .15, .09), smoothstep(.62, .8, fb(wP.xz * .8 + 11.)) * bw.y * .55); gRune = 0.;
 if (uF > .5) { float r = length(wP.xz), a = atan(wP.x, wP.z); float px = fwidth(r) + .004; float li = 0.; li += smoothstep(px + .035, px, abs(r - 3.05)); li += smoothstep(px + .02, px, abs(r - 2.72)); li += smoothstep(px + .05, px, abs(r - 11.2)) * .8; li += smoothstep(px + .02, px, abs(r - 10.7)) * .7; for (int i = 0; i < 3; i++) { float g = float(i) * 2.0944 + 1.5708; vec2 u = vec2(cos(g), sin(g)); float d = abs(dot(wP.xz, u) + 1.32); li += smoothstep(px + .03, px, d) * step(r, 2.7); } float sg = floor(a / 6.2832 * 36.), sf = fract(a / 6.2832 * 36.) - .5; vec2 gp = vec2(sf * r * 6.2832 / 36., r - 10.95); li += step(abs(gp.x), .28) * step(abs(gp.y), .15) * step(.5, ns(vec2(floor(gp.x * 11.) * 1.7 + sg * 5.1, floor(gp.y * 14.) * 3.3))) * smoothstep(12., 11.9, r); float se = min(abs(fract(a / 6.2832 * 24. ) - .5) * r * 6.2832 / 24., 9.); float jn = smoothstep(.03, .0, abs(se)) * step(3.6, r) * step(r, 10.5); jn = max(jn, smoothstep(.03, 0., min(abs(r - 5.4), abs(r - 8.)))); diffuseColor.rgb *= 1. - jn * .6; diffuseColor.rgb *= 1. - li * .5 * step(bw.x + bw.z, .5); gRune = li * step(r, 11.9) * step(.9, bw.y); float ck = abs(fb(wP.xz * .55 + 30.) - .5), ckk = smoothstep(.012, .0, ck) * smoothstep(.45, .7, ns(wP.xz * .21 + 3.)) * bw.y; diffuseColor.rgb *= 1. - ckk * .75; gRune += ckk * .5; }`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * (.8 + .35 * sm);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += mix(vec3(.55, .2, 1.25), vec3(1.2, .75, .3), heal) * gRune * (.32 + .22 * sin(T * 1.6 + length(wP.xz) * .8));');
  };
  m.customProgramCacheKey = () => 'st' + (o.floor ? 1 : 0) + (o.local ? 1 : 0);
  return m;
}
const SKYF = `uniform float T, heal, bolt; varying vec3 d; ${NOISE} void main(){ vec3 v = normalize(d); float y = v.y, a = atan(v.x, -v.z); vec3 lo = mix(vec3(.95, .46, .27), vec3(1., .72, .42), heal), md = mix(vec3(.36, .20, .42), vec3(.52, .50, .68), heal), hi = mix(vec3(.045, .04, .12), vec3(.16, .27, .55), heal); float side = .5 + .5 * dot(normalize(v.xz + 1e-4), normalize(vec2(-.62, .48))); lo = mix(lo * vec3(.55, .42, .75), lo, .35 + .65 * side); vec3 c = mix(lo, md, smoothstep(.0, .2, y)); c = mix(c, hi, smoothstep(.14, .7, y)); vec2 p = v.xz / (abs(y) + .22); float n = fb(p * 1.15 + vec2(T * .012, T * .006)), n2 = fb(p * 2.7 - vec2(T * .02, 0.) + n * 1.4); float cl = smoothstep(.42, .75, n * .6 + n2 * .45) * smoothstep(-.02, .12, y); vec3 cc = mix(vec3(.07, .055, .13), mix(vec3(.62, .30, .34), vec3(1., .8, .62), heal), smoothstep(.35, .0, y) * (.35 + .65 * side) + (n2 - .4) * .35); c = mix(c, cc, cl * mix(.86, .55, heal));
 vec2 rp = vec2(a, y - .56); float w = fb(vec2(a * 5., y * 6.)) - .5; float ln = abs(rp.y + w * .20 - sin(a * 3.) * .06); float arm = exp(-abs(a) * 1.5); float rf = smoothstep(.055 * arm, 0., ln) * smoothstep(1.5, .2, abs(a)); float br = abs(a + (fb(vec2(y * 7., 3.)) - .5) * .55 + .02); rf = max(rf, smoothstep(.028, 0., br) * smoothstep(.56, .5, y) * smoothstep(.2, .3, y)); float gl = exp(-ln * 7.) * arm * .5 + exp(-length(rp * vec2(.8, 1.7)) * 4.) * .55; float fk = .8 + .2 * sin(T * 3.) * ns(vec2(T * 4., 1.)); c += (vec3(.42, .17, .95) * gl * fk + vec3(1.5, 1.1, 2.4) * rf * 1.5) * (1. - heal) * (1. + bolt * 1.6); c += vec3(.4, .3, .7) * bolt * .22 * (1. - heal) * cl; c += vec3(1., .8, .5) * heal * exp(-length(vec2(a, y - .22)) * 3.) * .9; c = mix(vec3(.13, .10, .19), c, smoothstep(-.14, .015, y)); gl_FragColor = vec4(pow(c, vec3(1.9)) * 1.25, 1.); }`;
let skyM;
function makeEnv() {
  const g = new T.PMREMGenerator(renderer),
    s = new T.Scene(),
    m = new T.Mesh(new T.SphereGeometry(50, 32, 16), skyM.material);
  s.add(m);
  const add = (x, y, z, w, h, c, i) => {
    const q = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i), side: T.DoubleSide }));
    q.position.set(x, y, z);
    q.lookAt(0, 0, 0);
    s.add(q);
  };
  add(-14, 14, 11, 12, 8, 0xffd2a0, 7);
  add(16, 8, -10, 5, 14, 0x9a7cff, 3.5);
  add(12, 10, 14, 5, 9, 0xbcd4ff, 2);
  add(0, -8, 0, 40, 40, 0x2a2030, 0.6);
  const rt = g.fromScene(s, 0.02);
  scene.environment?.dispose?.();
  scene.environment = rt.texture;
  scene.environmentIntensity = 0.9;
  g.dispose();
}
const merge = (a) =>
  T.mergeGeometries(
    a.map((g) => {
      g = g.index ? g.toNonIndexed() : g;
      for (const k in g.attributes) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      return g;
    }),
  );
const tr = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => g.applyMatrix4(new T.Matrix4().compose(new V3(x, y, z), new Q4().setFromEuler(new T.Euler(rx, ry, rz)), new V3(sx, sy, sz)));
const box = (w, h, d, b = 0.04) => {
  const s = new T.Shape(),
    x = w / 2 - b,
    y = h / 2 - b;
  s.moveTo(-x, -y);
  s.lineTo(x, -y);
  s.lineTo(x, y);
  s.lineTo(-x, y);
  return new T.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 1 }).translate(0, 0, -d / 2 + b);
};
const inst = (geo, mat, L, sh = 1) => {
  const m = new T.InstancedMesh(geo, mat, L.length),
    o = new T.Object3D();
  L.forEach(([x, y, z, ry = 0, s = 1, rx = 0, rz = 0, sy], i) => {
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz, 'YXZ');
    o.scale.set(s, sy ?? s, s);
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
  });
  m.castShadow = !!sh;
  m.receiveShadow = true;
  m.frustumCulled = false;
  scene.add(m);
  return m;
};
function columnGeo(h, r0 = 0.42) {
  const pts = [
      [0, 0],
      [r0 * 1.55, 0],
      [r0 * 1.55, 0.16],
      [r0 * 1.4, 0.2],
      [r0 * 1.42, 0.3],
      [r0 * 1.15, 0.38],
      [r0 * 1.02, 0.5],
    ],
    g = [];
  g.push(
    new T.LatheGeometry(
      pts.map((p) => new T.Vector2(...p)),
      20,
    ),
  );
  const sh = new T.CylinderGeometry(r0 * 0.86, r0, h - 1, 28, 5, true).translate(0, 0.5 + (h - 1) / 2, 0),
    p = sh.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      a = Math.atan2(x, z),
      k = 1 - 0.075 * Math.abs(Math.sin(a * 7));
    p.setX(i, x * k);
    p.setZ(i, z * k);
  }
  sh.computeVertexNormals();
  g.push(sh);
  g.push(
    new T.LatheGeometry(
      [
        [r0 * 0.86, h - 0.5],
        [r0 * 1.0, h - 0.44],
        [r0 * 0.92, h - 0.38],
        [r0 * 1.25, h - 0.18],
        [r0 * 1.5, h - 0.14],
        [r0 * 1.5, h],
        [0, h],
      ].map((p) => new T.Vector2(...p)),
      20,
    ),
  );
  return merge(g);
}
const COLS = [];
/* 카메라가 부딪히는 바깥 기둥 */ const FLAMES = [];
function buildWorld() {
  skyM = new T.Mesh(
    new T.SphereGeometry(300, 40, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { T: uT, heal: uHeal, bolt: uBolt },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: SKYF,
    }),
  );
  skyM.renderOrder = -9;
  scene.add(skyM);
  makeEnv();
  scene.background = null;
  /* 바닥은 단면을 돌려 만든 진짜 계단 */
  const P = [
    [0, 0.2],
    [DAIS, 0.2],
    [DAIS + 0.02, 0.1],
    [DAIS + 0.35, 0.1],
    [DAIS + 0.37, 0],
    [AR, 0],
  ];
  for (let i = 0; i < STN; i++) {
    const r = AR + i * ST,
      y = i * STH;
    P.push([r, y + STH - 0.03], [r + 0.03, y + STH], [r + ST, y + STH]);
  }
  P[P.length - 1][0] = WALL + 1.4;
  P.push([WALL + 1.42, TER - 2.6], [WALL + 3.2, TER - 3.4], [WALL + 5, -9]);
  const pts = [];
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i],
      b = P[i + 1],
      n = Math.max(1, Math.ceil(hyp(a[0] - b[0], a[1] - b[1]) / 1.6));
    for (let k = 0; k < n; k++) pts.push(new T.Vector2(lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)));
  }
  pts.push(new T.Vector2(...P[P.length - 1]));
  let fl = new T.LatheGeometry(pts, 120).toNonIndexed();
  fl.computeVertexNormals();
  const nn = fl.attributes.normal,
    po = fl.attributes.position;
  if (nn.getY(4) < 0) {
    for (let i = 0; i < po.count; i += 3) {
      const x = po.getX(i),
        y = po.getY(i),
        z = po.getZ(i);
      po.setXYZ(i, po.getX(i + 1), po.getY(i + 1), po.getZ(i + 1));
      po.setXYZ(i + 1, x, y, z);
    }
    fl.computeVertexNormals();
  }
  const floor = new T.Mesh(fl, stoneMat({ floor: 1, c: 0xc9bfd6 }));
  floor.receiveShadow = true;
  floor.castShadow = false;
  scene.add(floor);
  STONE = stoneMat({ c: 0xd8cddf });
  const dark = stoneMat({ c: 0x9a90ae });
  /* 바깥 기둥과 아치, 난간 */
  const N = 20,
    tall = [],
    broke = [],
    rail = [],
    post = [],
    arch = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * 2 * PI + PI / N,
      x = Math.sin(a) * (WALL + 0.5),
      z = Math.cos(a) * (WALL + 0.5),
      br = [3, 7, 8, 13, 17].includes(i);
    (br ? broke : tall).push([x, TER, z, a, 1, br && i % 2 ? 0.05 : 0, 0, br ? 0.34 + (i % 3) * 0.13 : 1]);
    COLS.push([x, z, 0.7]);
    const b = ((i + 0.5) / N) * 2 * PI + PI / N,
      nb = [3, 7, 8, 13, 17];
    if (!nb.includes(i) && !nb.includes((i + 1) % N) && i % 5 !== 1) arch.push([Math.sin(b) * (WALL + 0.42), TER + 5.2, Math.cos(b) * (WALL + 0.42), b]);
    if (i % 6 !== 4) {
      rail.push([Math.sin(b) * (WALL + 0.3), TER + 0.92, Math.cos(b) * (WALL + 0.3), b]);
      for (let k = -4; k <= 4; k++) {
        const c = b + k * 0.0305;
        post.push([Math.sin(c) * (WALL + 0.3), TER, Math.cos(c) * (WALL + 0.3), c]);
      }
    }
  }
  const cg = columnGeo(5.2, 0.46);
  inst(cg, STONE, tall);
  inst(cg, STONE, broke);
  const W = 2 * (WALL + 0.5) * Math.sin(PI / N);
  inst(merge([box(W * 0.86, 0.2, 0.5, 0.04), box(W * 0.86, 0.12, 0.38, 0.03).translate(0, -0.78, 0)]), STONE, rail);
  inst(
    new T.LatheGeometry(
      [
        [0.07, 0.1],
        [0.1, 0.16],
        [0.06, 0.24],
        [0.125, 0.45],
        [0.06, 0.68],
        [0.1, 0.76],
        [0.08, 0.84],
      ].map((p) => new T.Vector2(...p)),
      9,
    ),
    STONE,
    post,
  );
  const sh = new T.Shape();
  sh.moveTo(-W / 2, 0);
  sh.lineTo(-W / 2, 2.5);
  sh.lineTo(W / 2, 2.5);
  sh.lineTo(W / 2, 0);
  const ho = W / 2 - 0.62;
  sh.lineTo(ho, 0);
  sh.bezierCurveTo(ho, 1.2, 0.8, 1.75, 0, 2.05);
  sh.bezierCurveTo(-0.8, 1.75, -ho, 1.2, -ho, 0);
  inst(
    merge([
      new T.ExtrudeGeometry(sh, { depth: 0.7, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1, curveSegments: 9 }).translate(0, 0, -0.35),
      box(W + 0.2, 0.28, 1.1, 0.06).translate(0, 2.6, 0),
    ]),
    STONE,
    arch,
  );
  /* 흩어진 돌 */ const rk = new T.IcosahedronGeometry(0.3, 1),
    rp = rk.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const k = 0.75 + 0.5 * Math.abs(Math.sin(rp.getX(i) * 31 + rp.getY(i) * 17 + rp.getZ(i) * 23));
    rp.setXYZ(i, rp.getX(i) * k, rp.getY(i) * k * 0.8, rp.getZ(i) * k);
  }
  rk.computeVertexNormals();
  const RK = [];
  for (let i = 0; i < 70; i++) {
    const a = R() * 6.28,
      r = rnd(15.6, 18);
    RK.push([Math.sin(a) * r, TER + 0.03, Math.cos(a) * r, R() * 6, rnd(0.3, 1.3), R(), R()]);
  }
  inst(rk, STONE, RK);
  /* 화로와 불 */ for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2,
      x = Math.sin(a) * 15.6,
      z = Math.cos(a) * 15.6;
    FLAMES.push([x, TER + 1.62, z]);
  }
  const br = new T.MeshStandardMaterial({ color: 0x2b2530, metalness: 0.85, roughness: 0.45 });
  inst(
    new T.LatheGeometry(
      [
        [0, 0],
        [0.42, 0],
        [0.36, 0.1],
        [0.11, 0.22],
        [0.09, 0.95],
        [0.2, 1.05],
        [0.52, 1.38],
        [0.56, 1.5],
        [0.5, 1.48],
        [0.3, 1.36],
        [0, 1.34],
      ].map((p) => new T.Vector2(...p)),
      16,
    ),
    br,
    FLAMES.map((f) => [f[0], TER, f[2]]),
  );
  for (const f of FLAMES) {
    const q = new T.Mesh(new T.PlaneGeometry(1.3, 2), flameMat);
    q.position.set(f[0], f[1] + 0.72, f[2]);
    q.onBeforeRender = () => {};
    q.renderOrder = 5;
    scene.add(q);
    f.m = q;
  }
  const fl2 = [0, 2].map((i) => {
    const l = new T.PointLight(0xff8a3c, 16, 11, 1.8);
    l.position.set(FLAMES[i][0], FLAMES[i][1] + 0.7, FLAMES[i][2]);
    scene.add(l);
    return l;
  });
  FLAMES.l = fl2;
  /* 깃발 */ const bn = new T.PlaneGeometry(1.25, 3.2, 6, 14).translate(0, -1.6, 0),
    bm = new T.MeshStandardMaterial({ color: 0x7c1624, side: T.DoubleSide, roughness: 0.95 });
  bm.onBeforeCompile = (s) => {
    s.uniforms.T = uT;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float T; varying vec2 vB;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nfloat ph = instanceMatrix[3][0] * 3.; float k = -position.y / 3.2; transformed.z += sin(T * 2.1 + position.y * 1.7 + ph) * .22 * k + sin(T * 3.7 + position.x * 3. + ph) * .06 * k; transformed.x += sin(T * 1.3 + ph) * .1 * k; vB = uv;',
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vB;' + NOISE)
      .replace(
        '#include <map_fragment>',
        'float tn = fb(vec2(vB.x * 9., 1.)) * .22; if (vB.y < tn) discard; vec2 e = abs(vB - .5); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72, .5, .2), step(.43, e.x) * step(e.x, .47) + step(abs(length((vB - vec2(.5, .68)) * vec2(1., 2.5)) - .2), .025) + step(abs(vB.x - .5), .02) * step(.4, vB.y) * step(vB.y, .86)); diffuseColor.rgb *= .6 + .5 * fb(vB * vec2(9., 22.));',
      );
  };
  const bl = tall.filter((_, i) => i % 3 === 0).map(([x, , z, a]) => [x - Math.sin(a) * 0.78, TER + 4.6, z - Math.cos(a) * 0.78, a + PI]);
  inst(bn, bm, bl);
  /* 먼 산과 성: 안개에 잠긴 검은 윤곽 */ const mt = (r, h, c, sd, y0) => {
    const n = 220,
      g = new T.BufferGeometry(),
      p = [],
      id = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * 2 * PI,
        k = i % n;
      let y = 0;
      for (let o = 1; o < 6; o++) y += Math.abs(Math.sin((k / n) * PI * (3 * o + (sd % 5)) * o + sd * o)) / o;
      y = y0 + h * (0.25 + y * 0.34) * (1 - 0.35 * Math.exp(-(wrap(a - PI) ** 2) * 9));
      p.push(Math.sin(a) * r, y, Math.cos(a) * r, Math.sin(a) * r, -30, Math.cos(a) * r);
      if (i < n) id.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    g.setIndex(id);
    const m = new T.Mesh(
      g,
      new T.ShaderMaterial({
        side: T.DoubleSide,
        fog: false,
        uniforms: { c: { value: new T.Color(c) }, heal: uHeal },
        vertexShader: 'varying float y; void main(){ y = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader:
          'uniform vec3 c; uniform float heal; varying float y; void main(){ vec3 f = mix(vec3(.34, .19, .30), vec3(.72, .55, .5), heal); gl_FragColor = vec4(pow(mix(f, c * (1. + heal * 1.6), smoothstep(-8., 26., y)), vec3(1.9)) * 1.25, 1.); }',
      }),
    );
    scene.add(m);
  };
  mt(230, 40, 0x35264e, 3.1, -4);
  mt(175, 26, 0x221934, 7.7, -6);
  mt(120, 13, 0x130f20, 5.2, -9);
  const cs = [];
  const tw = (x, z, r, h, c = 1) => {
    cs.push(new T.CylinderGeometry(r * 0.9, r * 1.08, h, 8).translate(x, h / 2, z));
    cs.push(new T.CylinderGeometry(r * 1.18, r * 0.95, r * 0.8, 8).translate(x, h, z));
    if (c) cs.push(new T.ConeGeometry(r * 1.15, r * 4.4, 8).translate(x, h + r * 2.5, z));
  };
  tw(0, 0, 4, 46);
  tw(-7, 3, 2.6, 33);
  tw(7.5, 2, 2.8, 36);
  tw(-13, 4, 2.2, 24);
  tw(14, 5, 2.4, 22, 0);
  tw(-19, 6, 2.6, 15, 0);
  tw(20, 7, 2.2, 17);
  tw(3, 5, 1.8, 38);
  tw(-3.6, 5, 1.4, 41);
  cs.push(new T.BoxGeometry(42, 10, 8).translate(0, 5, 4), new T.BoxGeometry(24, 19, 8).translate(0, 9, 2));
  const cm = new T.Mesh(
    merge(cs),
    new T.ShaderMaterial({
      fog: false,
      uniforms: { heal: uHeal, T: uT },
      vertexShader: 'varying vec3 p, n; void main(){ p = position; n = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float heal, T; varying vec3 p, n; ${NOISE} void main(){ vec3 c = mix(vec3(.045, .03, .085), vec3(.22, .18, .28), heal) * (1. + .9 * max(0., n.x * -.6 + n.z * .5)); c += vec3(.16, .07, .34) * max(0., n.y * .5 + .3) * (1. - heal) * .5; vec2 g = vec2((p.x + p.z) * .9, p.y * .55); vec2 f = fract(g) - .5; float w = step(abs(f.x), .13) * step(abs(f.y), .26) * step(.84, hs(floor(g))) * step(abs(n.y), .3); c += w * vec3(1.5, .8, .35); c = mix(mix(vec3(.30, .17, .29), vec3(.7, .52, .5), heal), c, smoothstep(-2., 24., p.y)); gl_FragColor = vec4(pow(c, vec3(1.9)) * 1.25, 1.); }`,
    }),
  );
  cm.position.set(0, 2, -108);
  cm.scale.setScalar(1.08);
  scene.add(cm);
  /* 발밑 안개 */ const fg = new T.Mesh(
    new T.RingGeometry(17, 60, 60, 6).rotateX(-PI / 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: { T: uT, heal: uHeal },
      vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float T, heal; varying vec2 p; ${NOISE} void main(){ float r = length(p), n = fb(p * .09 + vec2(T * .03, 0.)) + .4 * fb(p * .22 - vec2(0., T * .05)); gl_FragColor = vec4(pow(mix(vec3(.30, .19, .33), vec3(.8, .66, .62), heal), vec3(1.9)) * 1.2, smoothstep(18.8, 26., r) * smoothstep(.3, .75, n) * .95); }`,
    }),
  );
  fg.position.y = -1.4;
  scene.add(fg);
  const f2 = fg.clone();
  f2.position.y = -3.4;
  f2.rotation.y = 1;
  scene.add(f2);
  sunFit(new V3());
}
const flameMat = new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
  side: T.DoubleSide,
  uniforms: { T: uT },
  vertexShader: 'varying vec2 u; varying float s; void main(){ u = uv; s = modelMatrix[3][0]; vec4 c = modelViewMatrix * vec4(0., position.y, 0., 1.); c.x += position.x; gl_Position = projectionMatrix * c; }',
  fragmentShader: `uniform float T; varying vec2 u; varying float s; ${NOISE} void main(){ vec2 p = vec2(u.x - .5, u.y); float n = fb(vec2(p.x * 4. + s, p.y * 3. - T * 2.6)); float d = p.y * 1.05 + abs(p.x) * 2.1 - n * .75 + .06; float v = smoothstep(.55, .0, d), w = smoothstep(.2, -.2, d); gl_FragColor = vec4((vec3(1.6, .5, .12) * v + vec3(1.5, 1.2, .6) * w) * smoothstep(0., .08, p.y), 1.); }`,
});
function sunFit(p) {
  sun.target.position.copy(p);
  sun.position.copy(p).addScaledVector(SUND, 28);
  rim.position.set(p.x + 9, 9, p.z - 14);
  rim.target.position.copy(p);
}
/* ---- 부서지는 기둥 네 개와 돌덩이 ---- */
const PIL = [],
  CH = [];
let CHM, chunkGeo;
const CHN = 150,
  PR = 0.62;
function buildPillars() {
  const g = columnGeo(4.6, 0.58),
    s = new T.CylinderGeometry(0.56, 0.62, 0.7, 18, 2).translate(0, 0.35, 0),
    sp = s.attributes.position;
  for (let i = 0; i < sp.count; i++) if (sp.getY(i) > 0.6) sp.setY(i, 0.45 + 0.5 * Math.abs(Math.sin(sp.getX(i) * 9 + sp.getZ(i) * 13)));
  s.computeVertexNormals();
  const st = merge([
    new T.LatheGeometry(
      [
        [0.9, 0],
        [0.9, 0.16],
        [0.8, 0.2],
        [0.82, 0.3],
        [0.62, 0.4],
      ].map((p) => new T.Vector2(...p)),
      20,
    ),
    s,
  ]);
  for (let i = 0; i < 4; i++) {
    const a = PI / 4 + (i * PI) / 2,
      x = Math.sin(a) * 7.6,
      z = Math.cos(a) * 7.6,
      m = new T.Mesh(g, STONE),
      b = new T.Mesh(st, STONE);
    m.position.set(x, 0, z);
    b.position.set(x, 0, z);
    m.castShadow = b.castShadow = m.receiveShadow = b.receiveShadow = true;
    scene.add(m, b);
    PIL.push({ x, z, m, b, hp: 3, on: 1, sh: new Spring(0, 300, 12), dx: 0, dz: 0 });
  }
  const q = new T.IcosahedronGeometry(0.5, 1),
    p = q.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      k = 0.82 + 0.3 * Math.sin(x * 23 + y * 31 + z * 17);
    p.setXYZ(i, clamp(x * k, -0.36, 0.36), clamp(y * k, -0.33, 0.36), clamp(z * k, -0.38, 0.33));
  }
  q.computeVertexNormals();
  chunkGeo = q;
  CHM = new T.InstancedMesh(q, stoneMat({ c: 0xd8cddf, local: 1, k: 0.3 }), CHN);
  CHM.castShadow = CHM.receiveShadow = true;
  CHM.frustumCulled = false;
  scene.add(CHM);
  for (let i = 0; i < CHN; i++) CH.push({ on: 0, p: new V3(), v: new V3(), q: new Q4(), w: new V3(), s: 0.3, rest: 0 });
  resetPillars();
}
function resetPillars() {
  PIL.forEach((p) => {
    p.on = 1;
    p.hp = 3;
    p.m.visible = true;
    p.b.visible = false;
    p.m.rotation.set(0, 0, 0);
    p.sh.set(0);
  });
  CH.forEach((c) => {
    c.on = 0;
  });
  stepChunks(0);
}
let ci0 = 0;
function chunk(x, y, z, vx, vy, vz, s, big) {
  let c;
  for (let i = 0; i < CHN; i++) {
    c = CH[(ci0 = (ci0 + 1) % CHN)];
    if (!c.on || (!c.big && i > 90)) break;
  }
  c.on = 1;
  c.big = big;
  c.p.set(x, y, z);
  c.v.set(vx, vy, vz);
  c.q.set(R(), R(), R(), R()).normalize();
  c.w.set(rnd(-7, 7), rnd(-7, 7), rnd(-7, 7));
  c.s = s;
  c.rest = 0;
  c.hot = 0;
  c.life = big ? 1e9 : rnd(9, 16);
  return c;
}
const _m4 = new T.Matrix4(),
  _s3 = new V3(),
  _q1 = new Q4(),
  _hid = new T.Matrix4().makeScale(0, 0, 0),
  CHQ = [],
  CHV = [];
function stepChunks(dt) {
  for (let i = 0; i < CHN; i++) {
    const c = CH[i];
    if (!c.on) {
      CHM.setMatrixAt(i, _hid);
      continue;
    }
    if (dt) {
      c.life -= dt;
      if (c.life < 0) {
        c.s -= dt * 0.3;
        if (c.s <= 0.02) {
          c.on = 0;
          continue;
        }
      }
      if (!c.rest) {
        c.v.y -= 17 * dt;
        c.p.addScaledVector(c.v, dt);
        const g = ground(c.p.x, c.p.z) + c.s * 0.3;
        if (c.p.y < g) {
          c.p.y = g;
          if (c.v.y < -2.5) {
            c.v.y *= -0.32;
            if (c.s > 0.5) onChunkLand(c);
          } else c.v.y = 0;
          c.v.x *= 0.62;
          c.v.z *= 0.62;
          c.w.multiplyScalar(0.55);
          if (c.v.lengthSq() < 0.05) {
            c.rest = 1;
            c.hot = 0;
          }
        }
        const r = hyp(c.p.x, c.p.z);
        if (r > WALL - 0.3) {
          const nx = c.p.x / r,
            nz = c.p.z / r,
            d = c.v.x * nx + c.v.z * nz;
          if (d > 0) {
            c.v.x -= 1.5 * d * nx;
            c.v.z -= 1.5 * d * nz;
          }
          c.p.x = nx * (WALL - 0.3);
          c.p.z = nz * (WALL - 0.3);
        }
        const l = c.w.length();
        if (l > 0.01) {
          _q1.setFromAxisAngle(_s3.copy(c.w).multiplyScalar(1 / l), l * dt);
          c.q.premultiply(_q1);
        }
      }
    }
    CHM.setMatrixAt(i, _m4.compose(c.p, c.q, _s3.setScalar(c.s)));
  }
  CHM.instanceMatrix.needsUpdate = true;
  for (const p of PIL)
    if (p.on && dt) {
      p.sh.step(dt);
      p.m.rotation.set(p.dz * p.sh.x, 0, -p.dx * p.sh.x);
    }
}

/* ===== 2. 갑옷 몸 ===== 모든 조각은 뼈대에 따로 붙는다. 어깨 갑옷·망토·대검은 따로 움직인다 */
let SCR;
function scratchTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#8c8c8c';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const v = (90 + R() * 130) | 0;
    g.fillStyle = `rgba(${v},${v},${v},.13)`;
    g.fillRect(R() * 256, R() * 256, rnd(1, 22), rnd(1, 9));
  }
  for (let i = 0; i < 240; i++) {
    const v = R() < 0.5 ? 235 : 60;
    g.strokeStyle = `rgba(${v},${v},${v},${rnd(0.1, 0.4)})`;
    g.lineWidth = rnd(0.4, 1.1);
    g.beginPath();
    const x = R() * 256,
      y = R() * 256,
      a = R() * 6.3,
      l = rnd(5, 50);
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}
function armorMat(U, o) {
  SCR ||= scratchTex();
  const m = new T.MeshStandardMaterial({ color: o.c, metalness: o.m ?? 0.9, roughness: o.r ?? 0.38, side: o.side ?? T.DoubleSide, envMapIntensity: o.e ?? 1.1 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.uniforms.scr = { value: SCR };
    s.uniforms.T = uT;
    s.uniforms.vein = { value: o.vein || 0 };
    s.uniforms.wv = { value: o.weave || 0 };
    s.uniforms.vc = { value: new T.Vector3(...(o.vc || [0.42, 0.1, 1.15])) };
    s.uniforms.gl = { value: new T.Color(o.glow || 0) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 oP, oN;').replace('#include <begin_vertex>', '#include <begin_vertex>\noP = position; oN = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D scr; uniform float T, vein, wv, uFlash, uChg, uDis; uniform vec3 uChgC, uRim, gl, vc; varying vec3 oP, oN; ${NOISE}`)
      .replace(
        '#include <map_fragment>',
        `vec3 aw = abs(normalize(oN)); vec2 su = aw.x > aw.y && aw.x > aw.z ? oP.zy : aw.y > aw.z ? oP.xz : oP.xy; float sc = texture2D(scr, su * 2.3).r; float gr = fb(su * 9. + 4.); diffuseColor.rgb *= .72 + sc * .5; diffuseColor.rgb *= mix(1., .55 + gr * .8, .55); if (wv > 0.) { vec2 k = su * wv; float ch = abs(sin(k.x) * sin(k.y + step(0., sin(k.x)) * 1.57)); diffuseColor.rgb *= .35 + ch * .95; } if (uDis > 0.) { float dn = fb(su * 7. + oP.y) ; if (dn < uDis * 1.05 - .03) discard; }`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(roughness * (.6 + sc * .75) + (gr - .5) * .2, .08, 1.);')
      .replace(
        '#include <emissivemap_fragment>',
        `vec3 vn = normalize(normal); float fr = pow(1. - abs(dot(vn, normalize(vViewPosition))), 2.6); totalEmissiveRadiance += uRim * fr; totalEmissiveRadiance += gl; if (vein > 0.) { vec2 vq = oP.xy * 5.2 + oP.z * vec2(4.1, 3.3) + 17.; float c0 = abs(fb(vq) - .5), c1 = smoothstep(.016, .0, c0) * smoothstep(.45, .62, fb(vq * .43 + 3.)); totalEmissiveRadiance += vc * c1 * vein * (.75 + .5 * sin(T * 2.6 + oP.y * 9.)); } totalEmissiveRadiance += uChgC * uChg * (.02 + fr * .75); if (uDis > 0.) totalEmissiveRadiance += vec3(3., 1.6, 5.) * smoothstep(.12, 0., fb(su * 7. + oP.y) - uDis * 1.05 + .03);`,
      )
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, vec3(.98, .96, 1.) * (.62 + .38 * abs(normalize(normal).z)), uFlash * .92);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'armor';
  return m;
}
const v2 = (a) => a.map((p) => new T.Vector2(...p));
const lathe = (pr, seg = 24, a0 = 0, a = 2 * PI) => new T.LatheGeometry(v2(pr), seg, a0, a);
/* 휘어진 판 하나: 곡면 위 격자 + 두께 + 테두리 */
function plate(f, nu, nv, th = 0.012) {
  const g = new T.BufferGeometry(),
    P = [],
    id = [],
    uv = [],
    o = new V3(),
    a = new V3(),
    b = new V3(),
    n = new V3(),
    W = nu + 1;
  const pt = (u, v) => new V3(...f(u, v));
  for (const s of [1, 0])
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu,
          v = j / nv,
          p = pt(u, v);
        a.copy(pt(Math.min(1, u + 0.01), v)).sub(pt(Math.max(0, u - 0.01), v));
        b.copy(pt(u, Math.min(1, v + 0.01))).sub(pt(u, Math.max(0, v - 0.01)));
        n.crossVectors(a, b).normalize();
        p.addScaledVector(n, s ? th : 0);
        P.push(p.x, p.y, p.z);
        uv.push(u, v);
      }
  const K = W * (nv + 1);
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const k = j * W + i;
      id.push(k, k + 1, k + W, k + 1, k + W + 1, k + W);
      id.push(K + k, K + k + W, K + k + 1, K + k + 1, K + k + W, K + k + W + 1);
    }
  const ed = (p, q) => id.push(p, K + p, q, q, K + p, K + q);
  for (let i = 0; i < nu; i++) {
    ed(i, i + 1);
    ed(nv * W + i + 1, nv * W + i);
  }
  for (let j = 0; j < nv; j++) {
    ed((j + 1) * W, j * W);
    ed(j * W + nu, (j + 1) * W + nu);
  }
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(id);
  const q = g.toNonIndexed();
  q.computeVertexNormals();
  /* 앞면만 매끈하게 */ const g2 = g;
  g2.computeVertexNormals();
  return g2;
}
const edge = (f, side, r = 0.009, n = 26, c = false) => {
  const p = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    p.push(new V3(...(side === 'b' ? f(t, 0) : side === 't' ? f(t, 1) : side === 'l' ? f(0, t) : f(1, t))));
  }
  return new T.TubeGeometry(new T.CatmullRomCurve3(p, c), n, r, 6, c);
};
const ell = (rx, ry, rz, a0, a1, e0, e1) => (u, v) => {
  const a = lerp(a0, a1, u),
    e = lerp(e0, e1, v);
  return [Math.sin(a) * Math.cos(e) * rx, Math.sin(e) * ry, Math.cos(a) * Math.cos(e) * rz];
};
const tube = (p, rad, n = 18, s = 7) => {
  const c = new T.CatmullRomCurve3(p.map((q) => new V3(...q))),
    g = new T.TubeGeometry(c, n, 1, s, false),
    pos = g.attributes.position,
    nr = g.attributes.normal;
  for (let i = 0; i <= n; i++) {
    const r = rad(i / n),
      q = c.getPointAt(i / n);
    for (let j = 0; j <= s; j++) {
      const k = i * (s + 1) + j;
      pos.setXYZ(k, q.x + nr.getX(k) * r, q.y + nr.getY(k) * r, q.z + nr.getZ(k) * r);
    }
  }
  g.computeVertexNormals();
  return g;
};
const mir = (g) => {
  const q = g.clone().scale(-1, 1, 1),
    ix = q.index;
  if (ix)
    for (let i = 0; i < ix.count; i += 3) {
      const t = ix.getX(i);
      ix.setX(i, ix.getX(i + 1));
      ix.setX(i + 1, t);
    }
  else {
    const p = q.attributes;
    for (const k in p) {
      const A = p[k],
        z = A.itemSize;
      for (let i = 0; i < A.count; i += 3)
        for (let c = 0; c < z; c++) {
          const a = A.array[i * z + c];
          A.array[i * z + c] = A.array[(i + 1) * z + c];
          A.array[(i + 1) * z + c] = a;
        }
    }
  }
  return q;
};
/* 대검: 칼날 단면을 깎아 만들고, 홈에는 빛이 흐른다 */
function swordGeo(L, w, evil) {
  const sec = [];
  const n = 34,
    P = [],
    id = [],
    Pf = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      y = 0.1 + t * L;
    let hw = w * (evil ? 1 + 0.16 * Math.sin(t * 26) * (1 - t) - t * 0.12 : 1 - t * 0.22),
      th = 0.021 * (1 - t * 0.45);
    if (t < 0.06) hw *= 0.72 + t * 4.6;
    if (t > 0.86) {
      const k = (1 - t) / 0.14;
      hw *= evil ? Math.pow(k, 0.8) : Math.pow(k, 0.75);
      th *= 0.35 + k * 0.65;
    }
    hw = Math.max(hw, 0.002);
    const sh = evil ? Math.sin(t * 9) * 0.012 : 0;
    const ring = [
      [-hw + sh, 0],
      [-hw * 0.46 + sh, th],
      [-hw * 0.2 + sh, th * 0.52],
      [hw * 0.2 + sh, th * 0.52],
      [hw * 0.46 + sh, th],
      [hw + sh, 0],
      [hw * 0.46 + sh, -th],
      [hw * 0.2 + sh, -th * 0.52],
      [-hw * 0.2 + sh, -th * 0.52],
      [-hw * 0.46 + sh, -th],
    ];
    for (const [x, z] of ring) P.push(x, y, z);
  }
  const m = 10;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const a = i * m + j,
        b = i * m + ((j + 1) % m);
      id.push(a, a + m, b, b, a + m, b + m);
    }
  let g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((P.length / 3) * 2), 2));
  g.setIndex(id);
  const blade = g.toNonIndexed();
  blade.computeVertexNormals();
  const gw = w * 0.17,
    fu = [];
  for (const s of [1, -1]) fu.push(new T.PlaneGeometry(gw * 2, L * 0.72, 1, 12).rotateY(s > 0 ? 0 : PI).translate(0, 0.14 + L * 0.38, s * 0.0125));
  const core = merge(fu);
  const gd = [];
  if (evil) {
    for (const s of [1, -1])
      gd.push(
        tube(
          [
            [0, 0.06, 0],
            [s * 0.16, 0.07, 0],
            [s * 0.27, 0.16, 0],
            [s * 0.29, 0.31, 0],
          ],
          (t) => 0.036 * (1 - t * 0.92) + 0.002,
        ),
        tube(
          [
            [s * 0.1, 0.06, 0],
            [s * 0.2, 0.0, 0],
            [s * 0.24, -0.09, 0],
          ],
          (t) => 0.024 * (1 - t * 0.9) + 0.002,
        ),
      );
    gd.push(tr(new T.OctahedronGeometry(0.062), 0, 0.06, 0, 0, 0, 0, 1, 1.3, 0.8));
  } else {
    for (const s of [1, -1]) {
      gd.push(
        tube(
          [
            [0, 0.05, 0],
            [s * 0.13, 0.055, 0],
            [s * 0.23, 0.09, 0],
            [s * 0.275, 0.15, 0],
          ],
          (t) => 0.031 - 0.012 * Math.sin(t * PI) - (t > 0.85 ? (t - 0.85) * 0.15 : 0),
        ),
        tr(new T.SphereGeometry(0.026, 10, 8), s * 0.278, 0.158, 0),
      );
      gd.push(tr(new T.ConeGeometry(0.03, 0.17, 4), s * 0.062, 0.16, 0, 0, 0, s * -0.16, 1, 1, 0.55));
    }
    gd.push(tr(box(0.13, 0.1, 0.07, 0.02), 0, 0.055, 0));
  }
  const gem = tr(new T.OctahedronGeometry(0.034, 1), 0, 0.062, 0.034, 0, 0, 0, 1, 1.25, 0.6);
  const grip = new T.CylinderGeometry(0.0185, 0.021, 0.4, 10).translate(0, -0.18, 0),
    wr = [];
  for (let i = 0; i < 11; i++) wr.push(new T.TorusGeometry(0.0205, 0.0042, 5, 12).rotateX(PI / 2 + 0.25).translate(0, -0.36 + i * 0.036, 0));
  const pom = evil
    ? [tr(new T.OctahedronGeometry(0.045), 0, -0.42, 0, 0, 0, 0, 1, 1.3, 1)]
    : [tr(new T.SphereGeometry(0.037, 14, 10), 0, -0.41, 0, 0, 0, 0, 1, 1, 0.8), new T.TorusGeometry(0.03, 0.008, 6, 16).translate(0, -0.41, 0.012)];
  return { blade, core, guard: merge([...gd, ...pom]), gem, grip: merge([grip, ...wr]) };
}
const BONE = ['hips', 'spine', 'chest', 'neck', 'head', 'armR', 'foreR', 'armL', 'foreL', 'legR', 'shinR', 'footR', 'legL', 'shinL', 'footL', 'padR', 'padL', 'sword', 'fistR', 'fistL', 'off'];
const DIM = { hip: 0.96, tx: 0.098, th: 0.445, sh: 0.43, an: 0.085, sp: 0.13, ch: 0.17, sx: 0.205, sy: 0.235, ua: 0.285, fa: 0.262, nk: 0.31, hd: 0.095 };
/* 긴 자루 무기: 창과 도끼창 */
function poleArm(sh, L, w, evil, back) {
  const o = swordGeo(L, w, evil);
  for (const k of ['blade', 'core', 'gem']) o[k].translate(0, sh - 0.02, 0);
  const col = new T.LatheGeometry(
    v2([
      [0.019, 0],
      [0.034, 0.02],
      [0.027, 0.05],
      [0.036, 0.09],
      [0.022, 0.15],
      [0.03, 0.17],
    ]),
    14,
  ).translate(0, sh - 0.08, 0);
  const parts = [col, tr(new T.SphereGeometry(0.03, 12, 9), 0, -back, 0, 0, 0, 0, 1, 1.5, 1)];
  if (evil) parts.push(tube([[0, sh + 0.02, 0], [-0.11, sh + 0.02, 0], [-0.19, sh - 0.07, 0]], (t) => 0.026 * (1 - t * 0.9) + 0.002));
  else for (const q of [1, -1]) parts.push(tube([[0, sh + 0.03, 0], [q * 0.06, sh + 0.05, 0], [q * 0.085, sh + 0.13, 0]], (t) => 0.014 * (1 - t * 0.85) + 0.002));
  const wrp = [new T.CylinderGeometry(0.0175, 0.0175, sh + back, 10).translate(0, (sh - back) / 2, 0)];
  for (let i = 0; i < 9; i++) wrp.push(new T.TorusGeometry(0.0195, 0.004, 5, 12).rotateX(PI / 2 + 0.25).translate(0, -0.2 + i * 0.036, 0));
  return { blade: o.blade, core: o.core, gem: o.gem, guard: merge(parts), grip: merge(wrp) };
}
/* 방패: 앞(+z)으로 휘어진 연 모양 판 */
function shieldGeo(add) {
  const f = (u, v) => {
    const y = lerp(-0.5, 0.4, v),
      x = (u - 0.5) * 2,
      w = 0.29 * (v < 0.55 ? Math.pow(Math.sin((v / 0.55) * PI * 0.5), 0.62) : 1 - 0.1 * Math.pow((v - 0.55) / 0.45, 2)) + 0.004;
    return [x * w, y + (v > 0.55 ? 0.035 * (1 - x * x) * ((v - 0.55) / 0.45) : 0), 0.05 - 0.1 * x * x * (w / 0.29) + 0.02 * Math.exp(-(x * x) / 0.02) - 0.03 * Math.pow(Math.max(0, 0.4 - v), 2) * 4];
  };
  add('plate', plate(f, 22, 22, 0.014));
  for (const s of ['l', 'r', 't']) add('gold', edge(f, s, 0.0115, 34));
  const in_ = (u, v) => {
    const p = f(lerp(0.12, 0.88, u), lerp(0.1, 0.91, v));
    return [p[0], p[1], p[2] + 0.0165];
  };
  add('field', plate(in_, 18, 18, 0.003));
  for (const s of ['l', 'r', 't']) add('gold', edge(in_, s, 0.004, 30));
  const on = (P, r) => tube(P.map(([u, v]) => { const p = f(u, v); return [p[0], p[1], p[2] + 0.023]; }), r, 20, 6);
  add('gold', on([[0.5, 0.1], [0.5, 0.45], [0.5, 0.9]], (t) => 0.009 * Math.sin(Math.min(1, t * 1.1 + 0.06) * PI) + 0.003));
  for (const q of [1, -1]) {
    add('gold', on([[0.5, 0.3], [0.5 + q * 0.16, 0.5], [0.5 + q * 0.3, 0.8]], (t) => 0.008 * (1 - t) + 0.002));
    add('gold', on([[0.5, 0.52], [0.5 + q * 0.14, 0.66], [0.5 + q * 0.17, 0.86]], (t) => 0.007 * (1 - t) + 0.002));
  }
  add('gem', tr(new T.OctahedronGeometry(0.045, 1), 0, 0.03, 0.09, 0, 0, 0, 0.8, 1.3, 0.5));
  add('leather', tr(box(0.05, 0.2, 0.03, 0.008), 0, 0, 0.0));
}
/* 두건과 복면 */
function hoodGeo(add) {
  const h = (u, v) => {
    const a = lerp(0.62, 2 * PI - 0.62, u),
      e = lerp(-0.75, 1.5, v),
      f = Math.max(0, Math.cos(a)),
      back = Math.max(0, -Math.cos(a)) * Math.max(0, Math.sin(e));
    return [Math.sin(a) * Math.cos(e) * 0.129 * (1 + 0.1 * Math.max(0, -e)), Math.sin(e) * 0.158 + 0.095 + f * Math.max(0, Math.sin(e)) * 0.012, Math.cos(a) * Math.cos(e) * 0.14 - 0.004 + f * 0.034 * Math.max(0, Math.sin(e + 0.3)) - back * 0.06];
  };
  add('head', 'hood', plate(h, 34, 18, 0.009));
  add('head', 'gold', edge(h, 'l', 0.0048, 26), edge(h, 'r', 0.0048, 26));
  const m = (u, v) => {
    const a = lerp(-1.5, 1.5, u),
      c = Math.abs(a) / 1.5,
      y = lerp(-0.045 + 0.03 * c * c, 0.052 + 0.02 * c * c, v),
      r = 0.074 + 0.018 * Math.sin(Math.min(1, v + 0.15) * PI * 0.5);
    return [Math.sin(a) * r, y, Math.cos(a) * (r + 0.01) + 0.016 * Math.exp(-a * a * 9) * v + 0.003];
  };
  add('head', 'hood', plate(m, 28, 8, 0.004));
  add('chest', 'hood', lathe([[0.135, 0.225], [0.12, 0.27], [0.092, 0.3], [0.086, 0.325]], 24).scale(1.05, 1, 0.95));
}
/* 몸 만들기: who = sword(대검 기사) | dual(쌍검 자객) | spear(창 방패병) | guard(균열 파수병) | lord(카시안) */
function buildParts(who) {
  const E = who === 'lord' || who === 'guard',
    LD = who === 'lord',
    DU = who === 'dual',
    SP = who === 'spear',
    L = {};
  const add = (b, m, ...g) => {
    ((L[b] ||= {})[m] ||= []).push(...g);
  };
  const LR = (b, m, ...g) => {
    for (const q of g) {
      add(b + 'L', m, q);
      add(b + 'R', m, mir(q));
    }
  };
  /* 허리와 골반 */ add(
    'hips',
    'mail',
    tr(new T.SphereGeometry(0.155, 20, 14), 0, 0.0, 0, 0, 0, 0, 1.02, 0.92, 0.86),
    lathe(
      [
        [0.13, 0.1],
        [0.155, 0.02],
        [0.18, -0.09],
        [0.2, -0.2],
        [0.205, -0.23],
      ],
      28,
    ).scale(1, 1, 0.84),
  );
  add(
    'hips',
    'leather',
    lathe(
      [
        [0.146, 0.02],
        [0.158, 0.025],
        [0.16, 0.085],
        [0.147, 0.09],
      ],
      30,
    ).scale(1, 1, 0.84),
  );
  add('hips', 'gold', tr(new T.TorusGeometry(0.036, 0.011, 8, 18), 0, 0.055, 0.137), tr(box(0.03, 0.05, 0.02, 0.006), 0, 0.055, 0.14));
  const ts = (a0, a1, r, h, fl) => (u, v) => {
    const a = lerp(a0, a1, u),
      k = 1 - v,
      rr = r + k * fl;
    return [Math.sin(a) * rr, 0.055 - k * h * (1 - 0.22 * Math.pow(Math.abs(u - 0.5) * 2, 2.5)), Math.cos(a) * rr * 0.86];
  };
  for (const [a0, a1, h] of [
    [0.28, 1.0, 0.25],
    [1.06, 1.95, 0.27],
    [2.0, 2.85, 0.24],
  ]) {
    for (let k = 0; k < (DU ? 1 : 2); k++) {
      const f = ts(a0, a1, 0.163 + (1 - k) * 0.012, h * (DU ? 0.62 : k ? 0.58 : 1), DU ? 0.03 : 0.055),
        p = plate(f, 9, 6, 0.008),
        e = edge(f, 'b', 0.0065, 20);
      add('hips', 'plate', p, mir(p));
      add('hips', 'gold', e, mir(e));
    }
  }
  /* 배 */ for (let i = 0; i < 3; i++)
    add(
      'spine',
      'plate',
      lathe(
        [
          [0.139 + i * 0.006, -0.045 + i * 0.045],
          [0.147 + i * 0.006, -0.035 + i * 0.045],
          [0.144 + i * 0.006, 0.02 + i * 0.045],
        ],
        30,
      ).scale(1, 1, 0.82),
    );
  add('spine', 'mail', new T.CylinderGeometry(0.14, 0.135, 0.2, 22).scale(1, 1, 0.8));
  /* 가슴판 */ const chp = (u, v) => {
    const a = u * 2 * PI,
      y = lerp(-0.075, 0.262, v),
      t = v;
    let r = 0.148 + 0.042 * Math.sin(Math.min(1, t * 1.25) * PI * 0.62) - 0.115 * Math.pow(Math.max(0, t - 0.72) / 0.28, 2);
    const f = Math.cos(a);
    let x = Math.sin(a) * r * 1.09,
      z = f * r * (f > 0 ? 0.9 : 0.8);
    if (f > 0) {
      z += 0.024 * Math.exp(-(x * x) / 0.0022) * Math.sin(Math.min(1, t * 1.2) * PI);
      z += 0.012 * Math.exp(-((Math.abs(x) - 0.075) ** 2) / 0.0022) * Math.exp(-((t - 0.5) ** 2) / 0.04);
    }
    return [x, y, z];
  };
  add('chest', 'plate', plate(chp, 44, 16, 0.006));
  add('chest', 'gold', edge(chp, 'b', 0.009, 44, true));
  const nk = lathe(
    [
      [0.105, 0.235],
      [0.088, 0.27],
      [0.076, 0.3],
      [0.081, 0.308],
    ],
    26,
  );
  add('chest', 'plate', nk.scale(1, 1, 0.96));
  add('chest', 'gold', new T.TorusGeometry(0.083, 0.0065, 7, 26).rotateX(PI / 2).translate(0, 0.308, 0));
  const on = (L, r) =>
    tube(
      L.map(([u, v]) => {
        const p = chp((u + 1) % 1, v),
          l = hyp(p[0], p[2]);
        return [p[0] * (1 + 0.007 / l), p[1], p[2] * (1 + 0.007 / l)];
      }),
      r,
      26,
      6,
    );
  const orn = E
    ? [
        on(
          [
            [0, 0.1],
            [0, 0.4],
            [0, 0.7],
          ],
          (t) => 0.011 * Math.sin(t * PI) + 0.002,
        ),
        ...[1, -1].map((q) =>
          on(
            [
              [q * 0.02, 0.55],
              [q * 0.07, 0.66],
              [q * 0.13, 0.62],
            ],
            (t) => 0.008 * (1 - t) + 0.001,
          ),
        ),
      ]
    : [
        on(
          [
            [-0.17, 0.74],
            [-0.1, 0.66],
            [-0.04, 0.5],
            [0, 0.4],
            [0.04, 0.5],
            [0.1, 0.66],
            [0.17, 0.74],
          ],
          (t) => 0.0062,
        ),
        on(
          [
            [-0.15, 0.5],
            [-0.08, 0.4],
            [0, 0.2],
            [0.08, 0.4],
            [0.15, 0.5],
          ],
          (t) => 0.0045,
        ),
        on(
          [
            [0, 0.4],
            [0, 0.62],
            [0, 0.8],
          ],
          (t) => 0.0045,
        ),
        on(
          [
            [-0.1, 0.66],
            [-0.06, 0.74],
            [0, 0.7],
            [0.06, 0.74],
            [0.1, 0.66],
          ],
          (t) => 0.0035,
        ),
      ];
  if (!E) {
    const p = chp(0, 0.55);
    orn.push(tr(new T.OctahedronGeometry(0.02, 1), 0, p[1], p[2] + 0.008, 0, 0, 0, 1, 1.6, 0.5));
  }
  add('chest', 'gold', ...orn);
  for (const s of [1, -1]) add('chest', 'mail', tr(new T.SphereGeometry(0.078, 14, 10), s * 0.185, 0.22, -0.005));
  add('neck', 'cloth', new T.CylinderGeometry(0.052, 0.062, 0.13, 14).translate(0, 0.03, 0));
  /* 어깨 갑옷: 세 겹 */ const pad = (big) => {
    const o = [];
    for (let k = 0; k < (big ? 4 : 3); k++) {
      const f0 = ell(0.118 + k * 0.006 - (k > 1 ? 0.012 : 0), 0.11, 0.118 - (k > 1 ? 0.008 : 0), -0.45, PI + 0.45, k ? -0.62 : -0.28, k ? 0.12 : 1.45),
        f = (u, v) => {
          const p = f0(u, v);
          return [p[0] * (big ? 1.14 : 1) + 0.012 + k * 0.004, p[1] * (big ? 1.12 : 1) - k * 0.052 + 0.01, p[2] * (big ? 1.12 : 1)];
        };
      o.push(['plate', plate(f, 20, k ? 5 : 11, 0.009)], ['gold', edge(f, 'b', 0.0072, 30)]);
    }
    if (LD)
      for (const [a, l] of [
        [0.2, 0.2],
        [0.75, 0.26],
        [1.3, 0.2],
      ])
        o.push(['plate', tr(new T.ConeGeometry(0.026, l, 7), 0.03 + Math.sin(a) * 0.13, 0.06 + Math.cos(a) * 0.12, 0, 0, 0, -a)]);
    else if (big && !E && !SP) {
      const f = (u, v) => {
        const a = lerp(-1.1, 1.1, u);
        return [0.03 + 0.02 * v - 0.05 * a * a * 0.5, 0.08 + v * 0.1 * (1 - a * a * 0.5), a * 0.115];
      };
      o.push(['plate', plate(f, 14, 3, 0.008)], ['gold', edge(f, 't', 0.007, 18)]);
    }
    return o;
  };
  const ps = E ? 0.96 : DU ? 0.7 : SP ? 0.88 : 0.83;
  for (const [m, g] of pad(!DU)) add('padL', m, g.scale(ps, ps, ps));
  for (const [m, g] of pad(E || SP)) add('padR', m, mir(g.scale(ps, ps, ps)));
  /* 팔 */ LR('arm', 'mail', new T.CapsuleGeometry(0.049, 0.22, 5, 14).translate(0, -0.14, 0));
  const rb = (u, v) => {
    const a = lerp(-0.6, PI + 0.6, u),
      r = 0.062 - 0.004 * v;
    return [Math.sin(a) * r + 0.002, -0.22 + v * 0.13, Math.cos(a) * r];
  };
  LR('arm', 'plate', plate(rb, 16, 4, 0.006));
  LR('arm', 'gold', edge(rb, 'b', 0.005, 20));
  LR(
    'fore',
    'plate',
    tr(new T.SphereGeometry(0.056, 16, 12), 0, 0.0, -0.006, 0, 0, 0, 1, 1.05, 1.08),
    lathe(
      [
        [0.045, -0.045],
        [0.053, -0.06],
        [0.058, -0.1],
        [0.05, -0.19],
        [0.046, -0.225],
        [0.066, -0.262],
      ].reverse(),
      20,
    ),
    plate(
      (u, v) => {
        const a = lerp(-1.0, 1.0, u),
          r = 0.055 + 0.035 * v;
        return [0.02 + Math.cos(a) * r, Math.sin(a) * r * 1.0, -0.012 - v * 0.015];
      },
      10,
      3,
      0.006,
    ),
  );
  LR('fore', 'gold', new T.TorusGeometry(0.0655, 0.0055, 6, 22).rotateX(PI / 2).translate(0, -0.26, 0), new T.TorusGeometry(0.054, 0.0045, 6, 20).rotateX(PI / 2).translate(0, -0.062, 0));
  LR('fore', 'mail', new T.CapsuleGeometry(0.04, 0.2, 4, 12).translate(0, -0.13, 0));
  if (LD) LR('fore', 'plate', ...[0, 1, 2].map((i) => tr(new T.ConeGeometry(0.014, 0.085 - i * 0.012, 5), 0.06, -0.09 - i * 0.05, 0, 0, 0, -1.9)));
  /* 주먹: 칼자루를 감싼다 */ const fist = [];
  for (let i = 0; i < 4; i++) {
    const a = -0.045 + i * 0.027;
    fist.push(tr(new T.TorusGeometry(0.031, 0.0145, 7, 12, 4.4), 0, a, 0.0, PI / 2, 0, 0.4));
  }
  fist.push(tr(new T.SphereGeometry(0.045, 12, 9), -0.03, -0.004, -0.006, 0, 0, 0, 0.62, 1.24, 1), tr(new T.CapsuleGeometry(0.0145, 0.045, 3, 8), 0.012, 0.045, 0.03, 0, 0, 1.1));
  for (const b of ['fistR', 'fistL']) {
    add(b, 'plate', ...fist.map((g) => g.clone()));
    add(b, 'plate', tr(new T.SphereGeometry(0.05, 12, 8, 0, 2 * PI, 0, 1.5), -0.036, 0, 0, 0, 0, 1.57, 0.92, 0.5, 1));
  }
  /* 다리 */ LR('leg', 'mail', tr(new T.CapsuleGeometry(0.079, 0.3, 5, 16), 0, -0.2, 0, 0, 0, 0, 1, 1, 1.04));
  const cu = (u, v) => {
    const a = lerp(-1.95, 1.95, u),
      r = 0.078 + 0.016 * v;
    return [Math.sin(a) * r + 0.003, -0.39 + v * 0.28, Math.cos(a) * r * 1.06 + 0.012 * Math.exp(-(a * a) * 9)];
  };
  LR('leg', 'plate', plate(cu, 20, 7, 0.007));
  LR('leg', 'gold', edge(cu, 't', 0.0055, 24));
  LR(
    'shin',
    'plate',
    tr(new T.SphereGeometry(0.069, 18, 12), 0, 0.005, 0.016, 0, 0, 0, 1, 1.12, 1.02),
    plate(
      (u, v) => {
        const a = lerp(-1.25, 1.25, u),
          r = 0.064 + 0.034 * v;
        return [0.02 + Math.cos(a) * r, 0.008 + Math.sin(a) * r * 1.05, 0.012 - v * 0.02];
      },
      10,
      3,
      0.006,
    ),
    tr(new T.ConeGeometry(0.02, E ? 0.1 : 0.045, 6), 0, 0.01, 0.092 + (E ? 0.03 : 0), PI / 2),
  );
  const gv = (u, v) => {
    const a = u * 2 * PI,
      t = v,
      r = 0.05 + 0.026 * Math.sin(Math.min(1, t * 1.05) * PI * 0.72) * (Math.cos(a) < 0 ? 1.18 : 1),
      f = Math.max(0, Math.cos(a));
    return [Math.sin(a) * r, -0.395 + t * 0.35, Math.cos(a) * r * 1.05 + 0.013 * Math.pow(f, 14)];
  };
  LR('shin', 'plate', plate(gv, 28, 9, 0.005));
  LR('shin', 'gold', edge(gv, 't', 0.0055, 26, true), edge(gv, 'b', 0.005, 26, true));
  LR('shin', 'mail', new T.CapsuleGeometry(0.05, 0.34, 4, 12).translate(0, -0.2, -0.004));
  const sab = (u, v) => {
    const z = lerp(-0.075, 0.2, v),
      a = lerp(-0.3, PI + 0.3, u),
      w = (0.047 + 0.01 * Math.sin(v * PI)) * (v > 0.72 ? Math.sqrt(Math.max(0.0, 1 - ((v - 0.72) / 0.285) ** 2)) + 0.06 : 1),
      h = lerp(0.095, 0.032, Math.pow(v, 0.8)) * (v > 0.9 ? 0.8 : 1);
    return [Math.cos(a) * -w, -0.078 + Math.max(-0.004, Math.sin(a)) * h + 0.0, z];
  };
  LR('foot', 'plate', plate(sab, 14, 14, 0.006));
  for (let i = 0; i < 3; i++)
    LR(
      'foot',
      'gold',
      edge((u) => sab(u, 0.5 + i * 0.14), 'b', 0.0035, 14),
    );
  LR('foot', 'leather', tr(box(0.092, 0.024, 0.27, 0.008), 0, -0.077, 0.06));
  if (E || SP) {
    /* 투구: 카시안은 뿔, 파수병은 볏, 창 방패병은 깃털 장식 */ const he = (u, v) => {
      const a = u * 2 * PI,
        y = lerp(-0.045, 0.235, v),
        t = v,
        f = Math.cos(a),
        r = 0.104 * Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, t - 0.38) / 0.63, 2.2)), 0.5) + 0.002;
      const jaw = LD ? 1 : 0.84 + 0.16 * sstep(-0.05, 0.08, y);
      let z = f * r * 1.12 * jaw;
      if (f > 0) z += (0.035 + 0.02 * (1 - t)) * Math.pow(f, 5) * (1 - t * 0.8);
      return [Math.sin(a) * r * jaw, y, z + 0.012];
    };
    add('head', 'plate', plate(he, 40, 18, 0.006));
    if (!LD) {
      /* 눈 틈과 숨구멍: 투구 겉면을 따라가는 검은 띠, 그 안의 눈빛 */
      const on = (a0, a1, y0, y1, o) => (u, v) => {
        const p = he((lerp(a0, a1, u) / (2 * PI) + 1) % 1, (lerp(y0, y1, v) + 0.045) / 0.28),
          l = hyp(p[0], p[2]) || 1;
        return [p[0] * (1 + o / l), p[1], p[2] * (1 + o / l)];
      };
      const slit = on(-0.95, 0.95, 0.082, 0.108, 0.0075),
        nose = on(-0.05, 0.05, -0.03, 0.085, 0.0075);
      add('head', 'dark', plate(slit, 26, 2, 0.002), plate(nose, 3, 8, 0.002));
      for (const q of [0.27, -0.27]) add('head', 'eye', plate(on(q - 0.13, q + 0.13, 0.09, 0.101, 0.011), 6, 2, 0.001));
      for (const [y, r] of [[0.114, 0.006], [0.076, 0.005]]) {
        const e = on(-1.05, 1.05, y, y + 0.001, 0.009);
        add('head', 'gold', edge(e, 'b', r, 26));
      }
      for (const q of [1, -1]) for (let i = 0; i < 4; i++) add('head', 'dark', plate(on(q * (0.24 + i * 0.13) - 0.02, q * (0.24 + i * 0.13) + 0.02, 0.0, 0.05 - i * 0.006, 0.0075), 2, 3, 0.002));
      add('head', 'gold', edge((u) => he(u, 0.02), 'b', 0.0065, 34, true));
      /* 목을 덮는 사슬 */
      add('neck', 'mail', lathe([[0.135, -0.03], [0.1, 0.03], [0.08, 0.08], [0.082, 0.13]], 26));
    }
    if (LD) for (const s of [1, -1]) {
      add(
        'head',
        'plate',
        tube(
          [
            [s * 0.07, 0.15, 0.02],
            [s * 0.15, 0.19, 0.0],
            [s * 0.2, 0.29, 0.02],
            [s * 0.165, 0.42, 0.07],
          ],
          (t) => 0.031 * (1 - t) + 0.002,
          20,
          9,
        ),
        tube(
          [
            [s * 0.085, 0.1, -0.01],
            [s * 0.15, 0.11, -0.04],
            [s * 0.19, 0.17, -0.05],
          ],
          (t) => 0.018 * (1 - t) + 0.002,
          12,
        ),
      );
      add('head', 'eye', tr(new T.BoxGeometry(0.056, 0.011, 0.02), s * 0.042, 0.094, 0.119, 0, s * 0.55, s * 0.3));
      for (let i = 0; i < 4; i++) add('head', 'dark', tr(new T.BoxGeometry(0.004, 0.05, 0.01), s * (0.018 + i * 0.013), 0.015, 0.148 - i * 0.011, 0, s * 0.5, 0));
    }
    add(
      'head',
      'gold',
      tube(
        [
          [0, 0.235, -0.08],
          [0, 0.25, 0.0],
          [0, 0.215, 0.09],
          [0, 0.12, 0.148],
          [0, 0.0, 0.165],
        ],
        (t) => 0.009 * (1 - Math.abs(t - 0.5) * 0.8),
      ),
      ...(LD ? [tr(new T.ConeGeometry(0.02, 0.15, 6), 0, 0.3, 0.02, 0.3)] : []),
    );
    if (who === 'guard')
      add(
        'head',
        'plate',
        plate(
          (u, v) => {
            const a = lerp(-0.5, 2.5, u),
              r = 0.12 + v * 0.085 * Math.sin(Math.min(1, u * 1.3 + 0.12) * PI);
            return [0, 0.115 + Math.cos(a - 0.4) * r, -Math.sin(a - 0.4) * r + 0.01];
          },
          18,
          3,
          0.012,
        ),
      );
    if (SP) {
      /* 깃털 장식: 뒤로 눕는 붉은 타래 */
      for (let i = 0; i < 7; i++) {
        const k = i / 6,
          y0 = 0.225 - k * 0.05,
          z0 = 0.03 - k * 0.12;
        add(
          'head',
          'plume',
          tube(
            [
              [0, y0, z0],
              [0, y0 + 0.1 - k * 0.05, z0 - 0.05],
              [0, y0 + 0.08 - k * 0.09, z0 - 0.15],
              [0, y0 - 0.03 - k * 0.12, z0 - 0.21 + k * 0.05],
            ],
            (t) => 0.026 * Math.sin(Math.min(1, t * 1.5 + 0.25) * PI * 0.62) * (1 - t * 0.75) + 0.002,
            14,
            7,
          ),
        );
      }
    }
  }
  /* 무기 */ const put = (b, w) => {
    for (const [m, g] of [
      ['blade', w.blade],
      ['core', w.core],
      ['gold', w.guard],
      ['gem', w.gem],
      ['leather', w.grip],
    ])
      if (g) add(b, m, g);
  };
  if (DU) {
    const w = swordGeo(0.76, 0.05, false);
    w.guard.scale(0.52, 0.8, 0.9);
    w.grip.scale(1, 0.6, 1);
    w.gem.scale(0.7, 0.8, 0.8);
    put('sword', w);
    const w2 = {};
    for (const k in w) w2[k] = w[k].clone();
    put('off', w2);
    L.wl = 0.86;
  } else if (SP) {
    put('sword', poleArm(1.3, 0.46, 0.062, false, 0.72));
    L.wl = 1.84;
    shieldGeo((m, g) => add('off', m, g));
  } else if (who === 'guard') {
    put('sword', poleArm(0.72, 0.92, 0.105, true, 0.7));
    L.wl = 1.72;
  } else {
    put('sword', swordGeo(LD ? 1.52 : 1.36, LD ? 0.098 : 0.083, LD));
    L.wl = (LD ? 1.52 : 1.36) + 0.1;
  }
  if (who === 'sword') heroHead(add);
  if (DU) {
    heroHead(add, 1);
    hoodGeo(add);
  }
  return L;
}
/* 기사 얼굴과 은빛 머리 (직접 만든 모습) */
/* 얼굴: 공개(CC0) 인물 파일의 얼굴을 고쳐 쓴다. 머리카락은 직접 만든 타래 */
const b64 = (s, A) => {
  const b = atob(s),
    u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return new A(u.buffer);
};
function faceGeo(k) {
  const o = HEROA[k],
    v = b64(o.v, Int16Array),
    n = b64(o.n, Int8Array),
    c = v.length / 5,
    p = [],
    u = [],
    q = [];
  for (let i = 0; i < c; i++) {
    p.push((v[i * 5] / 25000) * 0.88, (v[i * 5 + 1] / 25000) * 0.88 + 0.012, (v[i * 5 + 2] / 25000) * 0.88 + 0.004);
    u.push(v[i * 5 + 3] / 32000, v[i * 5 + 4] / 32000);
    q.push(n[i * 3] / 126, n[i * 3 + 1] / 126, n[i * 3 + 2] / 126);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(q, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(u, 2));
  g.setIndex([...b64(o.i, Uint16Array)]);
  return g;
}
function heroHead(add, hood) {
  add('head', 'face', faceGeo('o'));
  add('head', 'facea', faceGeo('a'));
  add('neck', 'skinp', new T.CylinderGeometry(0.043, 0.05, 0.15, 16).translate(0, 0.06, -0.004));
  /* 머리카락: 끝이 뾰족한 타래를 겹친다 */ const lock = (a, e, len, w, dr, cu, out = 0, tw = 0) => {
    const n = new V3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)),
      b = new V3(n.x * 0.088, n.y * 0.117 + 0.099, n.z * 0.097 - 0.002),
      dn = new V3(n.x * (0.35 + out) + tw * n.z, dr, n.z * (0.35 + out) - tw * n.x).normalize(),
      N = 9,
      M = 6,
      P = [],
      id = [],
      uv = [];
    const c = [],
      q = new V3();
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      q.copy(b)
        .addScaledVector(n, 0.004 + 0.02 * Math.sin(Math.min(1, t * 1.15) * PI * 0.8))
        .addScaledVector(dn, len * t);
      q.y -= t * t * len * cu;
      c.push(q.clone());
    }
    for (let i = 0; i <= N; i++) {
      const t = i / N,
        d = c[Math.min(N, i + 1)]
          .clone()
          .sub(c[Math.max(0, i - 1)])
          .normalize(),
        sd = new V3().crossVectors(d, n).normalize(),
        up = new V3().crossVectors(sd, d).normalize(),
        ww = w * 1.5 * (0.6 + 0.55 * Math.sin(Math.min(1, t * 1.7) * PI * 0.5)) * Math.pow(1 - t, 0.75) + 0.0004;
      for (let j = 0; j < M; j++) {
        const g = (j / M) * 2 * PI,
          x = Math.cos(g) * ww,
          y = Math.sin(g) * ww * 0.34 + Math.cos(g) * Math.cos(g) * -ww * 0.25;
        P.push(c[i].x + sd.x * x + up.x * y, c[i].y + sd.y * x + up.y * y, c[i].z + sd.z * x + up.z * y);
        uv.push(j / M, t);
        if (i < N) {
          const k = i * M + j,
            m = i * M + ((j + 1) % M);
          id.push(k, m, k + M, m, m + M, k + M);
        }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(id);
    g.computeVertexNormals();
    return g;
  };
  const H = [];
  const cap = tr(new T.SphereGeometry(1, 30, 18, 0, 2 * PI, 0, 1.62), 0, 0.101, -0.014, -0.42, 0, 0, 0.0935, 0.12, 0.102);
  H.push(cap);
  let k = 0;
  const j = () => (k = (k * 7 + 3) % 11) / 11 - 0.5;
  /* 앞머리 */ for (let i = 0; i < 9; i++) {
    const a = -1.0 + i * 0.25;
    H.push(lock(a, 0.86 + j() * 0.12, 0.1 + Math.abs(a) * 0.022 + j() * 0.022, 0.0165, -0.72, 0.12, 0.42, 0.34 - Math.abs(a - 0.25) * 0.1));
  }
  for (let i = 0; i < 6; i++) H.push(lock(-1.25 + i * 0.5, 1.12 + j() * 0.1, 0.105 + j() * 0.03, 0.021, -0.22, 0.55, 0.75, 0.4));
  if (!hood) {
  /* 옆과 뒤: 짧게 겹쳐 뻗는다 */ for (let r = 0; r < 5; r++)
    for (let i = 0; i < 13; i++) {
      const a = 1.18 + i * 0.328 + (r % 2) * 0.16,
        e = 1.2 - r * 0.37;
      H.push(lock(a, e + j() * 0.1, 0.098 + j() * 0.03 - (r > 3 ? 0.02 : 0), 0.022, -0.5 - r * 0.12, 0.28, 0.85 - r * 0.1, j() * 0.5));
    }
  for (let i = 0; i < 9; i++) H.push(lock(i * 0.7 + 2, 1.36, 0.1 + j() * 0.03, 0.02, 0.02, 0.75, 1.0, 0.5));
  for (const s of [1, -1]) H.push(lock(s * 1.32, 0.34, 0.105, 0.0135, -1.6, 0.06, 0.06), lock(s * 1.55, 0.42, 0.085, 0.016, -1.2, 0.1, 0.2));
  }
  add('head', 'hair', ...H);
}

/* ===== 3. 움직임 ===== 칼의 길을 먼저 정하고, 손·팔·허리가 그 길을 따라간다(역운동학) */
const PK = ['hx', 'hy', 'hz', 'hw', 'hp', 'hr', 'sw', 'sp', 'sr', 'nw', 'np', 'gx', 'gy', 'gz', 'az', 'el', 'two', 'lx', 'ly', 'lz', 'rx', 'ry', 'rz', 'rw', 'fx', 'fy', 'fz', 'fw', 'la', 'le'];
/* h 골반(x왼 y위 z앞, w좌우 p숙임 r기울임), s 허리·가슴, n 고개, g 칼자루, az/el 칼끝 방향, r 오른발, f 왼발, la/le 왼손 무기(칼끝·방패 앞) 방향 */
const GUARD = {
  hx: 0,
  hy: -0.075,
  hz: 0,
  hw: -0.42,
  hp: 0.05,
  hr: 0,
  sw: -0.12,
  sp: 0.1,
  sr: 0,
  nw: 0.5,
  np: -0.04,
  gx: -0.15,
  gy: 1.0,
  gz: 0.33,
  az: 0.28,
  el: 0.82,
  two: 1,
  lx: 0.3,
  ly: 0.95,
  lz: 0.2,
  rx: -0.17,
  ry: 0,
  rz: -0.24,
  rw: -0.75,
  fx: 0.13,
  fy: 0,
  fz: 0.24,
  fw: -0.08,
  la: 0.2,
  le: 0.5,
};
const P = (o, b = GUARD) => ({ ...b, ...o });
const RUNP = P({ hw: 0, hp: 0.12, sw: 0, sp: 0.12, nw: 0, np: -0.16, gx: -0.36, gy: 0.86, gz: -0.02, az: -2.75, el: -0.1, two: 0, lx: 0.3, ly: 0.95, lz: 0.15 });
const EASE = { l: (x) => x, i: (x) => x * x * x, o: (x) => 1 - (1 - x) ** 3, io: (x) => x * x * (3 - 2 * x), s: (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2) };
/* 동작 = 시간 순서로 놓인 자세들. 빠진 값은 앞 자세를 이어 받는다 */
function clip(base, keys) {
  let p = { ...base };
  const K = [{ t: 0, p: null, e: EASE.o }];
  for (const [t, o, e = 'io'] of keys) {
    p = { ...p, ...o };
    K.push({ t, p: { ...p }, e: EASE[e] });
  }
  return K;
}
function sample(K, t, from, out) {
  let i = 1;
  while (i < K.length - 1 && t > K[i].t) i++;
  const a = K[i - 1],
    b = K[i],
    u = b.e(clamp((t - a.t) / Math.max(1e-4, b.t - a.t), 0, 1)),
    A = a.p || from;
  for (const k of PK) out[k] = A[k] + (b.p[k] - A[k]) * u;
  return out;
}
const _x = new V3(),
  _y = new V3(),
  _z = new V3(),
  _mb = new T.Matrix4(),
  _va = new V3(),
  _vb = new V3(),
  _vc = new V3(),
  _vd = new V3(),
  _e = new T.Euler(),
  _qa = new Q4(),
  _qb = new Q4(),
  ONE = new V3(1, 1, 1);
/* 뼈 하나를 두 점 사이에 놓는다 (뼈는 아래로 자란다) */
function boneTo(o, a, b, front) {
  _y.subVectors(a, b).normalize();
  _z.copy(front).addScaledVector(_y, -front.dot(_y));
  if (_z.lengthSq() < 1e-6) _z.set(0, 0, 1);
  _z.normalize();
  _x.crossVectors(_y, _z);
  o.position.copy(a);
  o.quaternion.setFromRotationMatrix(_mb.makeBasis(_x, _y, _z));
}
function limb(o1, o2, S, G, l1, l2, pole, sign, end) {
  const d = _va.subVectors(G, S);
  let L = d.length();
  const mx = (l1 + l2) * 0.9985;
  if (L > mx) {
    d.multiplyScalar(mx / L);
    L = mx;
  }
  if (L < 0.06) {
    d.set(0, -0.06, 0);
    L = 0.06;
  }
  const a = (l1 * l1 - l2 * l2 + L * L) / (2 * L),
    h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  _vb.copy(d).normalize();
  _vc.copy(pole).addScaledVector(_vb, -pole.dot(_vb)).normalize();
  const E = _vd.copy(S).addScaledVector(_vb, a).addScaledVector(_vc, h);
  end.copy(S).add(d);
  const f = _vc.clone().multiplyScalar(sign),
    Ec = E.clone();
  boneTo(o1, S, Ec, f);
  boneTo(o2, Ec, end, f);
  return Ec;
}
/* ---- 입체 천: 바람과 관성, 몸과 부딪힘 ---- */
class Cloth3 {
  constructor(nx, ny, w0, w1, len, mat) {
    this.nx = nx;
    this.ny = ny;
    this.w0 = w0;
    this.w1 = w1;
    this.dy = len / (ny - 1);
    const n = nx * ny;
    this.p = new Float32Array(n * 3);
    this.o = new Float32Array(n * 3);
    const g = (this.g = new T.BufferGeometry()),
      id = [],
      uv = [];
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        uv.push(i / (nx - 1), 1 - j / (ny - 1));
        if (i < nx - 1 && j < ny - 1) {
          const a = j * nx + i;
          id.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
        }
      }
    g.setAttribute('position', new T.BufferAttribute(this.p, 3).setUsage(T.DynamicDrawUsage));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(id);
    g.computeVertexNormals();
    this.m = new T.Mesh(g, mat);
    this.m.castShadow = true;
    this.m.receiveShadow = true;
    this.m.frustumCulled = false;
    scene.add(this.m);
    this.cn = [];
    const c = (a, b, l) => this.cn.push([a * 3, b * 3, l]);
    for (let j = 0; j < ny; j++) {
      const w = lerp(w0, w1, j / (ny - 1)) / (nx - 1);
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        if (i < nx - 1) c(k, k + 1, w);
        if (j < ny - 1) c(k, k + nx, this.dy);
        if (i < nx - 1 && j < ny - 1) {
          const d = hyp(w, this.dy);
          c(k, k + nx + 1, d);
          c(k + 1, k + nx, d);
        }
        if (j < ny - 2) c(k, k + 2 * nx, this.dy * 1.97);
      }
    }
    this.ok = 0;
  }
  /* pins: 윗줄이 붙은 자리(세계 좌표), cap: 몸을 이루는 캡슐들 */
  step(dt, pins, cap, back, wind) {
    const { p, o, nx, ny } = this,
      n = nx * ny;
    if (!this.ok || hyp(pins[0].x - p[0], pins[0].z - p[2]) > 2.5) {
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const k = (j * nx + i) * 3,
            q = pins[i];
          p[k] = o[k] = q.x + (back.x * 0.1 * j) / ny;
          p[k + 1] = o[k + 1] = q.y - j * this.dy * 0.98;
          p[k + 2] = o[k + 2] = q.z + (back.z * 0.1 * j) / ny;
        }
      this.ok = 1;
    }
    const N = dt > 0.02 ? 2 : 1,
      h = Math.min(dt, 0.04) / N;
    if (h > 0)
      for (let s = 0; s < N; s++) {
        const t = uT.value;
        for (let i = nx; i < n; i++) {
          const k = i * 3,
            j = (i / nx) | 0,
            dr = Math.pow(0.18, h);
          const vx = (p[k] - o[k]) * dr,
            vy = (p[k + 1] - o[k + 1]) * dr,
            vz = (p[k + 2] - o[k + 2]) * dr;
          o[k] = p[k];
          o[k + 1] = p[k + 1];
          o[k + 2] = p[k + 2];
          const f = Math.sin(t * 2.3 + (i % nx) * 0.8 + j * 0.55) * 0.9 + Math.sin(t * 5.1 + j * 0.9 + (i % nx) * 1.7) * 0.45;
          p[k] += vx + (wind.x + back.x * (1.1 + f) + wind.x * f * 0.4) * h * h;
          p[k + 1] += vy - 11 * h * h;
          p[k + 2] += vz + (wind.z + back.z * (1.1 + f) + wind.z * f * 0.4) * h * h;
        }
        for (let it = 0; it < 6; it++) {
          for (let i = 0; i < nx; i++) {
            const q = pins[i];
            p[i * 3] = q.x;
            p[i * 3 + 1] = q.y;
            p[i * 3 + 2] = q.z;
          }
          for (const [a, b, l] of this.cn) {
            const dx = p[b] - p[a],
              dy = p[b + 1] - p[a + 1],
              dz = p[b + 2] - p[a + 2],
              d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4,
              pa = a < nx * 3,
              pb = b < nx * 3;
            if (pa && pb) continue;
            const e = (d - l) / d,
              wa = pa ? 0 : pb ? 1 : 0.5,
              wb = pb ? 0 : pa ? 1 : 0.5;
            p[a] += dx * e * wa;
            p[a + 1] += dy * e * wa;
            p[a + 2] += dz * e * wa;
            p[b] -= dx * e * wb;
            p[b + 1] -= dy * e * wb;
            p[b + 2] -= dz * e * wb;
          }
          if (it % 2)
            for (let i = nx; i < n; i++) {
              const k = i * 3;
              for (const c of cap) {
                const ax = c.a.x,
                  ay = c.a.y,
                  az = c.a.z,
                  bx = c.b.x - ax,
                  by = c.b.y - ay,
                  bz = c.b.z - az,
                  L = bx * bx + by * by + bz * bz,
                  u = clamp(((p[k] - ax) * bx + (p[k + 1] - ay) * by + (p[k + 2] - az) * bz) / L, 0, 1),
                  dx = p[k] - ax - bx * u,
                  dy = p[k + 1] - ay - by * u,
                  dz = p[k + 2] - az - bz * u,
                  d2 = dx * dx + dy * dy + dz * dz;
                if (d2 < c.r * c.r) {
                  const d = Math.sqrt(d2) || 1e-3,
                    e = (c.r - d) / d;
                  p[k] += dx * e;
                  p[k + 1] += dy * e;
                  p[k + 2] += dz * e;
                }
              }
            }
        }
        for (let i = nx; i < n; i++) {
          const k = i * 3,
            g = ground(p[k], p[k + 2]) + 0.025;
          if (p[k + 1] < g) {
            p[k + 1] = g;
            o[k] = lerp(o[k], p[k], 0.5);
            o[k + 2] = lerp(o[k + 2], p[k + 2], 0.5);
          }
        }
      }
    this.g.attributes.position.needsUpdate = true;
    this._nc = (this._nc || 0) + 1;
    if (dens >= 0.7 || this._nc % 2 === 0) this.g.computeVertexNormals();
  }
  dispose() {
    scene.remove(this.m);
    this.g.dispose();
  }
}
const PARTG = {};
function partGeos(who) {
  if (PARTG[who]) return PARTG[who];
  const L = buildParts(who),
    O = { wl: L.wl, b: {} };
  for (const b of BONE)
    if (L[b]) {
      O.b[b] = {};
      for (const m in L[b]) O.b[b][m] = merge(L[b][m]);
    }
  return (PARTG[who] = O);
}
/* 다섯 인물의 색과 재질 */
const LOOK = {
  sword: {
    rim: 0x1c2448,
    hair: 0xb4bcd6,
    core: [0.2, 0.55, 1.15],
    cape: { c: 0x9c1622, g: 0xd9a44e, rag: 0.35 },
    tab: { c: 0x93141f, g: 0xd9a44e, rag: 0.1 },
    m: {
      plate: { c: 0x5e7bab, m: 0.9, r: 0.29, e: 1.5 },
      gold: { c: 0xd9a24e, m: 0.95, r: 0.27, e: 1.5 },
      mail: { c: 0x4a4f5e, m: 0.8, r: 0.5, weave: 260 },
      leather: { c: 0x4a2c1d, m: 0.05, r: 0.72 },
      cloth: { c: 0x22304e, m: 0, r: 0.95 },
      blade: { c: 0x93a3ba, m: 0.62, r: 0.58, e: 1.5 },
    },
  },
  dual: {
    rim: 0x123c3a,
    hair: 0x2b2430,
    core: [0.12, 0.95, 0.8],
    cw: 0.62,
    cl: 0.86,
    cape: { c: 0x17393c, g: 0x8fb8a8, rag: 0.7 },
    tab: { c: 0x14282f, g: 0x8fb8a8, rag: 0.35 },
    m: {
      plate: { c: 0x3d4552, m: 0.72, r: 0.42, e: 1.3 },
      gold: { c: 0xb9c6c8, m: 0.95, r: 0.3, e: 1.4 },
      mail: { c: 0x232830, m: 0.25, r: 0.7, weave: 180 },
      leather: { c: 0x2c2320, m: 0.05, r: 0.75 },
      cloth: { c: 0x17393c, m: 0, r: 0.95 },
      hood: { c: 0x1c4146, m: 0, r: 0.92 },
      blade: { c: 0x9fb4b8, m: 0.7, r: 0.45, e: 1.5 },
    },
  },
  spear: {
    rim: 0x3a2a12,
    core: [1.15, 0.62, 0.16],
    eye: [1.6, 1.0, 0.35],
    cw: 0.85,
    cape: { c: 0x23406e, g: 0xe2c27a, rag: 0.2 },
    tab: { c: 0x23406e, g: 0xe2c27a, rag: 0.08 },
    m: {
      plate: { c: 0x7f848c, m: 0.9, r: 0.36, e: 1.25 },
      field: { c: 0x274a80, m: 0.45, r: 0.5, e: 1.2 },
      gold: { c: 0xc98b3c, m: 0.95, r: 0.3, e: 1.5 },
      mail: { c: 0x55504a, m: 0.8, r: 0.5, weave: 260 },
      leather: { c: 0x53341f, m: 0.05, r: 0.72 },
      cloth: { c: 0x23406e, m: 0, r: 0.95 },
      plume: { c: 0xa3202a, m: 0, r: 0.85 },
      dark: { c: 0x050403, m: 0, r: 1, e: 0 },
      blade: { c: 0xaeb4bb, m: 0.7, r: 0.45, e: 1.5 },
    },
  },
  guard: {
    rim: 0x4a2410,
    core: [1.5, 0.42, 0.1],
    eye: [5, 1.7, 0.4],
    cw: 0.6,
    cl: 0.7,
    cape: { c: 0x3a2a24, g: 0x6a4a34, rag: 1 },
    tab: { c: 0x2d211d, g: 0x6a4a34, rag: 1 },
    m: {
      plate: { c: 0x6b5a4c, m: 0.82, r: 0.5, vein: 0.9, vc: [1.2, 0.34, 0.07], e: 1.6 },
      gold: { c: 0x8a5a34, m: 0.85, r: 0.45, e: 1.4 },
      mail: { c: 0x221d1b, m: 0.7, r: 0.6, weave: 260 },
      leather: { c: 0x2b1d16, m: 0.1, r: 0.78 },
      cloth: { c: 0x2a1c16, m: 0, r: 0.95 },
      blade: { c: 0x5c5450, m: 0.92, r: 0.36, vein: 1.2, vc: [1.3, 0.36, 0.07], e: 1.4 },
      dark: { c: 0x030205, m: 0, r: 1, e: 0 },
    },
  },
  lord: {
    rim: 0x4a2090,
    core: [0.75, 0.2, 1.8],
    eye: [3.2, 1.1, 6],
    cape: { c: 0x5a1a40, g: 0x7a3aa0, rag: 1, em: 1 },
    tab: { c: 0x2c0d1c, g: 0x5c2a78, rag: 1 },
    m: {
      plate: { c: 0x5b5368, m: 0.9, r: 0.36, vein: 1.5, e: 2.1 },
      gold: { c: 0xa52a3c, m: 0.9, r: 0.32, e: 1.6 },
      mail: { c: 0x1c1922, m: 0.75, r: 0.55, weave: 260 },
      leather: { c: 0x1d1418, m: 0.1, r: 0.75 },
      cloth: { c: 0x2a1016, m: 0, r: 0.95 },
      blade: { c: 0x4b4656, m: 0.95, r: 0.26, vein: 2.2, e: 1.4 },
      dark: { c: 0x030205, m: 0, r: 1, e: 0 },
    },
  },
};
class Body {
  constructor(who, S) {
    this.who = who;
    this.S = S;
    const E = who === 'lord' || who === 'guard',
      C = LOOK[who],
      G = (this.G = partGeos(who));
    this.off = who === 'dual' ? 'blade' : who === 'spear' ? 'shield' : '';
    this.U = { uFlash: { value: 0 }, uChg: { value: 0 }, uDis: { value: 0 }, uChgC: { value: new T.Color(0.4, 0.8, 2) }, uRim: { value: new T.Color(C.rim) } };
    const U = this.U,
      M = (this.M = {});
    for (const k in C.m) M[k] = armorMat(U, C.m[k]);
    if (G.b.head.face) {
      M.hair = armorMat(U, { c: C.hair, m: 0.1, r: 0.42, e: 0.8 });
      const f = { map: TEX.face, emissiveMap: TEX.face, emissive: 0xffffff, side: T.DoubleSide };
      M.face = new T.MeshStandardMaterial({ ...f, emissiveIntensity: 0.1, color: 0xf2d6c4, roughness: 0.75, envMapIntensity: 0.5 });
      M.facea = new T.MeshStandardMaterial({ ...f, emissiveIntensity: 0.25, roughness: 0.6, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      M.skinp = new T.MeshStandardMaterial({ color: 0xe0a98c, roughness: 0.75, envMapIntensity: 0.5 });
    }
    if (C.eye) M.eye = new T.MeshBasicMaterial({ color: new T.Color(...C.eye) });
    M.core = new T.MeshBasicMaterial({ color: new T.Color(...C.core), side: T.DoubleSide });
    M.gem = M.core;
    this.coreC = M.core.color.clone();
    this.g = new T.Group();
    this.tilt = new T.Group();
    this.g.add(this.tilt);
    scene.add(this.g);
    this.b = {};
    this.meshes = [];
    for (const b of BONE) {
      const o = (this.b[b] = new T.Group());
      this.tilt.add(o);
      if (G.b[b])
        for (const m in G.b[b]) {
          const q = new T.Mesh(G.b[b][m], M[m]);
          q.castShadow = !['facea', 'core', 'eye', 'gem', 'dark'].includes(m);
          q.receiveShadow = true;
          q.frustumCulled = false;
          o.add(q);
          this.meshes.push(q);
        }
    }
    this.cur = P({});
    this.tmp = P({});
    this.from = P({});
    this.K = null;
    this.kt = 0;
    this.pos = new V3();
    this.yaw = 0;
    this.q = new Q4();
    this.lean = [new Spring(0, 130, 15), new Spring(0, 130, 15)];
    this.sq = new Spring(1, 300, 15);
    this.pad = [new Spring(0, 210, 11), new Spring(0, 210, 11)];
    this.lag = [new Spring(0, 170, 17), new Spring(0, 170, 17)];
    this.vel = new V3();
    this.lp = new V3();
    this.ly = 0;
    this.yv = 0;
    this.gait = 0;
    this.run = 0;
    this.runA = 0;
    this.strafe = 0;
    this.br = R() * 9;
    this.edge = new V3(1, 0, 0);
    this.dir = new V3(0, 1, 0);
    this.lastDir = new V3(0, 1, 0);
    this.tr = [];
    this.footL = [0, 0];
    this.up = 0;
    this.acc = new V3();
    this.ov = new V3();
    const cm = (this.cm = clothMat(U, C.cape));
    const tb = clothMat(U, C.tab);
    this.cape = new Cloth3(9, 12, 0.4 * S, 0.92 * S * (C.cw || 1), 1.22 * S * (C.cl || 1), cm);
    this.tab = [new Cloth3(4, 6, 0.15 * S, 0.19 * S, 0.46 * S, tb), new Cloth3(4, 6, 0.15 * S, 0.2 * S, 0.44 * S, tb)];
    this.pins = Array.from({ length: 9 }, () => new V3());
    this.pt = [0, 1].map(() => Array.from({ length: 4 }, () => new V3()));
    this.caps = [0, 1, 2, 3, 4, 5].map(() => ({ a: new V3(), b: new V3(), r: 0.1 }));
    this.tip = new V3();
    this.tip2 = new V3();
    this.root2 = new V3();
    this.edge2 = new V3(1, 0, 0);
    this.ld2 = new V3(0, 1, 0);
    this.root = new V3();
    this.hand = new V3();
    this.headP = new V3();
    this.chestP = new V3();
  }
  play(K, blend) {
    for (const k of PK) this.from[k] = this.cur[k];
    this.K = K;
    this.kt = 0;
    this.bl = blend;
  }
  loop() {
    this.K = null;
  }
  /* 걷기·달리기: 공개(CC0) 동작 파일에서 옮긴 발·골반·어깨의 길을 속도에 맞춰 섞는다 */
  gaitAt(ph, r) {
    ph -= Math.floor(ph);
    const o = (this._gt ||= new Float32Array(21)),
      f = Math.min(31.999, ph * 32),
      i = f | 0,
      u = f - i,
      A = GAIT.w.f,
      B = GAIT.j.f;
    for (let k = 0; k < 21; k++) {
      const a = A[i][k] + (A[(i + 1) % 32][k] - A[i][k]) * u,
        b = B[i][k] + (B[(i + 1) % 32][k] - B[i][k]) * u;
      o[k] = a + (b - a) * r;
    }
    return o;
  }
  step(dt, real = dt) {
    const { cur, tmp, S } = this,
      D = DIM,
      t = uT.value + this.br;
    if (dt > 0) {
      this.kt += dt * (this.rate || 1);
      if (this.K) sample(this.K, this.kt, this.from, tmp);
      const r = this.run,
        idle = this.idle || GUARD,
        lam = this.K ? 60 : 13;
      if (!this.K) for (const k of PK) tmp[k] = lerp(idle[k], (this.runP || RUNP)[k], sstep(0.12, 0.6, r) * (1 - this.strafe * 0.8));
      for (const k of PK) cur[k] = damp(cur[k], tmp[k], lam, dt);
    }
    /* 가속과 회전에서 오는 기울기, 어깨·칼의 늦음 */ if (dt > 0) {
      _va.copy(this.pos).sub(this.lp).divideScalar(dt);
      if (_va.length() > 40) _va.set(0, 0, 0);
      this.acc.copy(_va).sub(this.ov).divideScalar(dt);
      this.ov.lerp(_va, 1 - Math.exp(-22 * dt));
      this.lp.copy(this.pos);
      const w = wrap(this.yaw - this.ly) / dt;
      this.ly = this.yaw;
      this.yv = damp(this.yv, clamp(w, -14, 14), 18, dt);
      const s = Math.sin(this.yaw),
        c = Math.cos(this.yaw),
        fz = this.ov.x * s + this.ov.z * c,
        fx = this.ov.x * c - this.ov.z * s;
      this.vf = fz;
      this.vl = fx;
      const af = clamp(this.acc.x * s + this.acc.z * c, -60, 60),
        al = clamp(this.acc.x * c - this.acc.z * s, -60, 60);
      this.lean[0].t = clamp(af * 0.0052 + fz * 0.012, -0.24, 0.36) * (this.lk ?? 1);
      this.lean[1].t = clamp(-al * 0.005 - fx * 0.012 - this.yv * Math.abs(fz) * 0.0065, -0.24, 0.24) * (this.lk ?? 1);
      this.lean[0].step(dt);
      this.lean[1].step(dt);
      this.sq.step(dt);
      this.lag[0].t = clamp(-this.yv * 0.05 - fx * 0.02, -0.6, 0.6);
      this.lag[1].t = clamp(af * 0.003 - fz * 0.02, -0.3, 0.3);
      this.lag[0].step(dt);
      this.lag[1].step(dt);
      this.pad[0].t = clamp(-this.yv * 0.028 + Math.sin(this.gait * 4 * PI) * 0.1 * this.run, -0.35, 0.35);
      this.pad[1].t = clamp(this.yv * 0.028 + Math.sin(this.gait * 4 * PI + 1) * 0.1 * this.run, -0.35, 0.35);
      this.pad[0].step(dt);
      this.pad[1].step(dt);
    }
    const idleA = (1 - this.run) * (this.calm ?? 1),
      b1 = Math.sin(t * 1.9),
      b2 = Math.sin(t * 1.9 - 0.8),
      sway = Math.sin(t * 0.7);
    let hy = cur.hy + b1 * 0.006 * idleA,
      hx = cur.hx + sway * 0.018 * idleA,
      hw = cur.hw,
      sp = cur.sp + b2 * 0.018 * idleA,
      sw = cur.sw + sway * 0.02 * idleA,
      gy = cur.gy + b2 * 0.012 * idleA,
      gx = cur.gx,
      gz = cur.gz,
      az = cur.az,
      el = cur.el + b2 * 0.02 * idleA;
    const F = [
      [cur.rx, cur.ry, cur.rz, cur.rw, 0],
      [cur.fx, cur.fy, cur.fz, cur.fw, 0],
    ];
    let lx = cur.lx,
      ly = cur.ly,
      lz = cur.lz;
    /* 걸음 */ const g = (this.gaitW = damp(this.gaitW || 0, this.K ? 0 : this.run > 0.04 ? 1 : 0, 14, dt));
    if (g > 0.01) {
      const sp0 = hyp(this.vf || 0, this.vl || 0) / S,
        r = sstep(1.6, 4.2, sp0),
        dirA = Math.atan2(this.vl || 0, this.vf || 0),
        bw = Math.abs(dirA) > 1.75,
        wd = bw ? wrap(dirA + PI) : dirA,
        k = clamp(sp0 / lerp(1.3, 4.6, r), 0.5, 1.15),
        cyc = lerp(GAIT.w.c, GAIT.j.c, r) * k;
      this.gait += (((bw ? -1 : 1) * dt * sp0) / cyc) * (this.K ? 0.3 : 1);
      const o = this.gaitAt(this.gait, r),
        cw = Math.cos(wd),
        sn = Math.sin(wd),
        nar = lerp(1.1, 0.8, this.run);
      [0, 1].forEach((i) => {
        const q = i * 4,
          z = o[q + 2] * k,
          x = o[q] * nar,
          X = x + z * sn,
          Z = z * cw + (this.strafe > 0.5 ? 0 : 0.02);
        F[i][0] = lerp(F[i][0], X, g);
        F[i][1] = lerp(F[i][1], o[q + 1] * lerp(0.8, 1, k), g);
        F[i][2] = lerp(F[i][2], Z, g);
        F[i][3] = lerp(F[i][3], (i ? 1 : -1) * 0.08 + wd * 0.5, g);
        F[i][4] = o[q + 3] * g;
        const dn = F[i][1] < 0.06 && Math.abs(o[q + 2]) < 0.5;
        if (dn && !this.footL[i] && dt) this.onStep?.(i);
        this.footL[i] = dn;
      });
      hy = lerp(hy, (o[9] - 0.885) * 0.55 + 0.012, g);
      hx += o[8] * g * 0.8;
      hw = lerp(hw, o[11] + wd * 0.45 + (this.strafe > 0.5 ? cur.hw * 0.5 : 0), g);
      sw = lerp(sw, o[13] - o[11] - wd * 0.45 + (this.strafe > 0.5 ? cur.sw : 0), g);
      sp += (o[14] - 0.1) * 0.35 * g;
      if (this.strafe < 0.5) {
        const gl = g * (this.off === 'shield' ? 0.12 : this.off ? 0.55 : 1);
        lx = lerp(lx, o[15] * 0.95, gl);
        ly = lerp(ly, o[16] - 0.12, gl);
        lz = lerp(lz, o[17] - 0.05, gl);
        gz += (o[20] - 0.1) * 0.22 * g;
        gx += -0.02 * g;
        gy += (o[9] - 0.87) * g + Math.abs(o[20]) * 0.04 * g;
        el += Math.sin(this.gait * 4 * PI + 1.2) * 0.05 * g * r;
      } else gy += (o[9] - 0.87) * 0.6 * g;
    }
    az += this.lag[0].x * (cur.two < 0.5 ? 1 : 0.5);
    el += this.lag[1].x * 0.5;
    /* 뿌리 */ const G = this.g,
      gy0 = ground(this.pos.x, this.pos.z);
    this.fy = damp(this.fy ?? gy0, gy0, dt ? 14 : 0, dt);
    G.position.set(this.pos.x, this.fy + this.up, this.pos.z);
    this.q.setFromAxisAngle(_va.set(0, 1, 0), this.yaw);
    G.quaternion.copy(this.q);
    const q = clamp(this.sq.x, 0.74, 1.2),
      w = 1 / Math.sqrt(q);
    G.scale.set(S * w, S * q, S * w);
    const B = this.b,
      lf = this.lean[0].x,
      ll = this.lean[1].x;
    const hips = B.hips;
    hips.position.set(hx + ll * -0.28, D.hip + hy - Math.abs(ll) * 0.06, cur.hz + lf * 0.2);
    hips.quaternion.setFromEuler(_e.set(cur.hp + lf * 0.5, hw, cur.hr + ll * 0.5, 'YXZ'));
    B.spine.position
      .set(0, D.sp * 0.55, 0)
      .applyQuaternion(hips.quaternion)
      .add(hips.position);
    B.spine.quaternion.copy(hips.quaternion).multiply(_qa.setFromEuler(_e.set(sp * 0.5 + lf * 0.3, sw * 0.5, cur.sr * 0.5 + ll * 0.25, 'YXZ')));
    B.chest.position.set(0, D.ch, 0).applyQuaternion(B.spine.quaternion).add(B.spine.position);
    B.chest.quaternion.copy(B.spine.quaternion).multiply(_qa.setFromEuler(_e.set(sp * 0.5 + lf * 0.15, sw * 0.5, cur.sr * 0.5 + ll * 0.15, 'YXZ')));
    const cs = 1 + b1 * 0.008 * idleA;
    B.chest.scale.set(cs, 1, cs);
    B.neck.position.set(0, D.nk, -0.005).applyQuaternion(B.chest.quaternion).add(B.chest.position);
    /* 고개는 몸이 돌아도 앞을 본다 */ _qa.setFromEuler(_e.set(cur.np + (this.lookP || 0) + b2 * 0.01, cur.nw * 0.0 + clamp(this.look || 0, -1.1, 1.1) + this.lag[0].x * -0.25, ll * -0.3, 'YXZ'));
    _qb.copy(B.chest.quaternion);
    B.neck.quaternion.copy(_qb).slerp(_qa, 0.5);
    B.head.position.set(0, D.hd, 0.012).applyQuaternion(B.neck.quaternion).add(B.neck.position);
    B.head.quaternion.copy(_qb).slerp(_qa, 0.86);
    /* 칼 */ const dir = this.dir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
    if (dt > 0) {
      _va.copy(dir).sub(this.lastDir);
      const v = _va.length() / dt;
      if (v > 2.2) {
        _va.addScaledVector(dir, -_va.dot(dir)).normalize();
        this.edge.lerp(_va, 1 - Math.exp(-v * 3 * dt));
      } else {
        _va.set(-Math.cos(az) * 0.4, Math.cos(el) * -0.9, 0.4).addScaledVector(dir, -_va.dot(dir));
        if (_va.lengthSq() > 0.01) this.edge.lerp(_va.normalize(), 1 - Math.exp(-4 * dt));
      }
      this.lastDir.copy(dir);
      this.spd = v;
    }
    _x.copy(this.edge).addScaledVector(dir, -this.edge.dot(dir));
    if (_x.lengthSq() < 1e-4) _x.set(1, 0, 0).addScaledVector(dir, -dir.x);
    _x.normalize();
    _z.crossVectors(_x, dir);
    const sd = B.sword;
    sd.position.set(gx, gy + hy * 0.5, gz);
    sd.quaternion.setFromRotationMatrix(_mb.makeBasis(_x, dir, _z));
    sd.position.x += ll * -0.3;
    sd.position.z += lf * 0.35;
    /* 팔 */ const sh = (s, o) =>
        o
          .set(s * D.sx, D.sy, 0)
          .applyQuaternion(B.chest.quaternion)
          .add(B.chest.position),
      RH = (this._rh ||= new V3()),
      LH = (this._lh ||= new V3()),
      SR = (this._sr ||= new V3()),
      SL = (this._sl ||= new V3()),
      PV = (this._pv ||= new V3()),
      EN = (this._en ||= new V3());
    sh(-1, SR);
    sh(1, SL);
    RH.copy(sd.position).addScaledVector(dir, -0.075);
    LH.set(lx, ly + hy * 0.5, lz + lf * 0.3);
    const LG = _va.copy(sd.position).addScaledVector(dir, -0.3);
    LH.lerp(LG, cur.two);
    /* 손이 닿지 않으면 칼을 몸 쪽으로 당긴다 */ const mx = (D.ua + D.fa) * 0.985,
      rd = _vb.subVectors(RH, SR),
      rl = rd.length();
    if (rl > mx) {
      rd.multiplyScalar((mx - rl) / rl);
      sd.position.add(rd);
      RH.add(rd);
      LH.addScaledVector(rd, cur.two);
    }
    const wr = (h, s, o) => o.copy(h).addScaledVector(_vb.subVectors(s, h).normalize(), 0.035);
    PV.set(-0.75, -0.65, -0.45).applyQuaternion(B.chest.quaternion);
    limb(B.armR, B.foreR, SR, wr(RH, SR, (this._w ||= new V3())), D.ua, D.fa, PV, -1, EN);
    PV.set(0.75, -0.65, -0.45).applyQuaternion(B.chest.quaternion);
    const g2 = wr(LH, SL, this._w);
    limb(B.armL, B.foreL, SL, g2, D.ua, D.fa, PV, -1, EN);
    const fst = (o, h, two) => {
      o.position.copy(h);
    };
    B.fistR.position.copy(RH);
    B.fistR.quaternion.copy(sd.quaternion);
    {
      _y.copy(dir);
      _x.subVectors(SR, RH);
      const hd = _x.dot(_y);
      _x.addScaledVector(_y, -hd).normalize().negate();
      _z.crossVectors(_x, _y);
      B.fistR.quaternion.setFromRotationMatrix(_mb.makeBasis(_x, _y, _z));
      _x.subVectors(SL, EN).addScaledVector(_y, 0);
      if (this.off) this.offHand(dt, cur, SL, LH, EN);
      else if (cur.two > 0.5) {
        _x.addScaledVector(_y, -_x.dot(_y)).normalize().negate();
        _z.crossVectors(_x, _y);
        B.fistL.position.copy(LH);
        B.fistL.quaternion.setFromRotationMatrix(_mb.makeBasis(_x, _y, _z));
      } else {
        B.fistL.position.copy(EN).addScaledVector(_y.set(0, -1, 0).applyQuaternion(B.foreL.quaternion), 0.035);
        B.fistL.quaternion.copy(B.foreL.quaternion).multiply(_qa.setFromEuler(_e.set(PI / 2, 0, 0)));
      }
    }
    /* 어깨 갑옷은 팔과 가슴 사이에서 늦게 따라온다 */ for (const [pd, ar, SH, s, i] of [
      [B.padR, B.armR, SR, -1, 0],
      [B.padL, B.armL, SL, 1, 1],
    ]) {
      _qa.copy(B.chest.quaternion);
      pd.quaternion.copy(_qa).slerp(ar.quaternion, 0.34);
      pd.quaternion.multiply(_qb.setFromEuler(_e.set(this.pad[i].x * 0.6, 0, this.pad[i].x * s)));
      pd.position.copy(SH).add(_va.set(s * 0.018, 0.022, 0).applyQuaternion(B.chest.quaternion));
    }
    /* 다리: 발은 땅의 실제 높이에 놓인다 */ const cy = Math.cos(this.yaw),
      sy = Math.sin(this.yaw);
    [
      ['R', -1],
      ['L', 1],
    ].forEach(([k, s], i) => {
      const [fx, fy, fz, fw, pt] = F[i],
        H = (this._h ||= new V3()),
        A = (this._a ||= new V3());
      H.set(s * D.tx, -0.035, 0)
        .applyQuaternion(hips.quaternion)
        .add(hips.position);
      const wx = this.pos.x + (fx * cy + fz * sy) * S,
        wz = this.pos.z + (-fx * sy + fz * cy) * S,
        gh = this.up > 0.02 ? 0 : clamp((ground(wx, wz) - this.fy) / S, -0.32, 0.34);
      const key = 'gh' + k;
      this[key] = damp(this[key] ?? gh, gh, 24, dt || 0.001);
      const hl = Math.max(0, pt) * 0.075;
      A.set(fx, D.an + fy + this[key] + hl, fz);
      PV.set(Math.sin(fw * 0.7 + hw * 0.4), 0, Math.cos(fw * 0.7 + hw * 0.4));
      limb(B['leg' + k], B['shin' + k], H, A, D.th, D.sh, PV, 1, EN);
      const ft = B['foot' + k];
      ft.position.copy(EN);
      ft.quaternion.setFromEuler(_e.set(pt, fw, 0, 'YXZ'));
    });
    G.updateMatrixWorld(true);
    this.tip.set(0, this.G.wl, 0).applyMatrix4(sd.matrixWorld);
    this.root.set(0, 0.22, 0).applyMatrix4(sd.matrixWorld);
    if (this.off === 'blade') {
      this.tip2.set(0, this.G.wl, 0).applyMatrix4(B.off.matrixWorld);
      this.root2.set(0, 0.16, 0).applyMatrix4(B.off.matrixWorld);
    }
    this.hand.setFromMatrixPosition(sd.matrixWorld);
    this.headP.set(0, 0.3, 0).applyMatrix4(B.head.matrixWorld);
    this.chestP.set(0, 0.12, 0).applyMatrix4(B.chest.matrixWorld);
    /* 천 */ for (let i = 0; i < 9; i++) {
      const a = lerp(-1.9, 1.9, i / 8);
      this.pins[i].set(Math.sin(a) * 0.185 * -1, 0.268 - 0.028 * Math.abs(Math.sin(a)), -0.055 - Math.cos(a) * 0.072).applyMatrix4(B.chest.matrixWorld);
    }
    const C = this.caps,
      set = (c, m, y0, y1, r, z = 0) => {
        c.a.set(0, y0, z).applyMatrix4(m);
        c.b.set(0, y1, z).applyMatrix4(m);
        c.r = r * S;
      };
    set(C[0], B.chest.matrixWorld, 0.2, -0.05, 0.165, 0.025);
    set(C[1], B.hips.matrixWorld, 0.1, -0.14, 0.19);
    set(C[2], B.legR.matrixWorld, 0, -0.42, 0.11);
    set(C[3], B.legL.matrixWorld, 0, -0.42, 0.11);
    set(C[4], B.shinR.matrixWorld, 0, -0.4, 0.09);
    set(C[5], B.shinL.matrixWorld, 0, -0.4, 0.09);
    const bk = (this._bk ||= new V3()).set(-sy, 0, -cy);
    WINDV.set(Math.sin(uT.value * 0.31) * 1.2 - 0.8, 0, Math.cos(uT.value * 0.23) * 1.1);
    this.cape.step(dt, this.pins, C, bk, WINDV);
    for (const [i, z] of [
      [0, 1],
      [1, -1],
    ]) {
      for (let k = 0; k < 4; k++) {
        const x = (k / 3 - 0.5) * 0.15;
        this.pt[i][k].set(x * z, 0.035, z * (0.152 - x * x * 1.6)).applyMatrix4(hips.matrixWorld);
      }
      this.tab[i].step(dt, this.pt[i], C.slice(1, 4), i ? bk : _vc.copy(bk).negate(), WINDV);
    }
  }
  /* 왼손의 두 번째 칼이나 방패 */
  offHand(dt, cur, SL, LH, EN) {
    const B = this.b,
      o = B.off,
      d = (this._od ||= new V3()).set(Math.cos(cur.le) * Math.sin(cur.la), Math.sin(cur.le), Math.cos(cur.le) * Math.cos(cur.la)),
      h = (this._oh ||= new V3()).subVectors(LH, SL).normalize().multiplyScalar(0.035).add(EN);
    o.position.copy(h);
    if (this.off === 'blade') {
      if (dt > 0) {
        _va.copy(d).sub(this.ld2);
        const v = _va.length() / dt;
        if (v > 2.2) this.edge2.lerp(_va.addScaledVector(d, -_va.dot(d)).normalize(), 1 - Math.exp(-v * 3 * dt));
        this.ld2.copy(d);
      }
      _x.copy(this.edge2).addScaledVector(d, -this.edge2.dot(d));
      if (_x.lengthSq() < 1e-4) _x.set(1, 0, 0).addScaledVector(d, -d.x);
      _x.normalize();
      _z.crossVectors(_x, d);
      o.quaternion.setFromRotationMatrix(_mb.makeBasis(_x, d, _z));
      B.fistL.position.copy(h);
      _x.subVectors(SL, h).addScaledVector(d, -_x.dot(d)).normalize().negate();
      _z.crossVectors(_x, d);
      B.fistL.quaternion.setFromRotationMatrix(_mb.makeBasis(_x, d, _z));
      o.position.addScaledVector(d, 0.075);
    } else {
      _y.set(0, 1, 0).addScaledVector(d, -d.y);
      if (_y.lengthSq() < 1e-3) _y.set(0, 0, 1);
      _y.normalize();
      _x.crossVectors(_y, d);
      o.quaternion.setFromRotationMatrix(_mb.makeBasis(_x, _y, d));
      o.position.addScaledVector(d, 0.055);
      B.fistL.position.copy(h);
      B.fistL.quaternion.copy(o.quaternion);
    }
  }
  show(v) {
    this.g.visible = v;
    this.cape.m.visible = v;
    this.tab.forEach((t) => (t.m.visible = v));
  }
  /* 다시 시작할 때 앞 판의 흔들림과 천의 속도를 모두 지운다 */ still() {
    for (const s of [...this.lean, ...this.pad, ...this.lag]) s.set(0);
    this.sq.set(1);
    this.lp.copy(this.pos);
    this.ov.set(0, 0, 0);
    this.acc.set(0, 0, 0);
    this.ly = this.yaw;
    this.yv = this.gait = this.gaitW = this.run = this.strafe = this.look = this.vf = this.vl = 0;
    this.rate = 1;
    this.fy = this.ghR = this.ghL = undefined;
    this.K = null;
    for (const k of PK) this.cur[k] = (this.idle || GUARD)[k];
    for (const c of [this.cape, ...this.tab]) c.ok = 0;
    this.U.uFlash.value = this.U.uChg.value = 0;
  }
  dispose() {
    scene.remove(this.g);
    this.cape.dispose();
    this.tab.forEach((t) => t.dispose());
    for (const k in this.M) this.M[k].dispose();
    this.cm.dispose();
    this.tab[0].m.material.dispose();
  }
}
const WINDV = new V3();
function clothMat(U, o) {
  const m = new T.MeshStandardMaterial({ color: o.c, roughness: 0.93, side: T.DoubleSide, envMapIntensity: 0.5 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uDis = U.uDis;
    s.uniforms.uFlash = U.uFlash;
    s.uniforms.gc = { value: new T.Color(o.g) };
    s.uniforms.rag = { value: o.rag };
    s.uniforms.T = uT;
    s.uniforms.em = { value: o.em || 0 };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vC;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvC = uv;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vC; uniform float uDis, uFlash, rag, T, em; uniform vec3 gc; ${NOISE}`)
      .replace(
        '#include <map_fragment>',
        `float rg = (fb(vec2(vC.x * 11., 3.)) * .36 + ns(vec2(vC.x * 34., 9.)) * .06 - .06) * rag; if (vC.y < rg) discard; if (rag > .9 && fb(vC * vec2(7., 9.) + 5.) > .70 + vC.y * .25) discard; if (uDis > 0. && fb(vC * 9.) < uDis * 1.05 - .03) discard; float fo = fb(vC * vec2(14., 5.)), wv = .9 + .1 * sin(vC.x * 420.) * sin(vC.y * 520.); diffuseColor.rgb *= (.55 + fo * .8) * wv; float bd = step(abs(abs(vC.x - .5) - .455), .012) + step(abs(abs(vC.x - .5) - .428), .004) + step(abs(vC.y - .115 - rg * .5), .011) * step(abs(vC.x - .5), .455); diffuseColor.rgb = mix(diffuseColor.rgb, gc * (.6 + fo * .7), min(1., bd) * (rag > .9 ? .5 : 1.));`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        'float cf = pow(1. - abs(dot(normalize(normal), normalize(vViewPosition))), 3.); totalEmissiveRadiance += diffuseColor.rgb * cf * .55 + diffuseColor.rgb * .05; if (em > 0.) totalEmissiveRadiance += vec3(.6, .15, 1.3) * smoothstep(.06, 0., vC.y - rg) * (.5 + .5 * sin(T * 3. + vC.x * 20.));',
      )
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, vec3(.95), uFlash * .8);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'cl';
  return m;
}

/* ===== 4. 빛·먼지·소리 ===== 모두 미리 만들어 둔 것을 돌려 쓴다 */
let dens = 1;
/* 칼이 지나간 자리: 실제 칼날의 뿌리와 끝을 이은 리본 */
class Ribbon {
  constructor(c) {
    this.n = 40;
    const g = (this.g = new T.BufferGeometry()),
      id = [];
    this.p = new Float32Array(this.n * 6);
    this.u = new Float32Array(this.n * 4);
    for (let i = 0; i < this.n - 1; i++) id.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setAttribute('position', new T.BufferAttribute(this.p, 3).setUsage(T.DynamicDrawUsage));
    g.setAttribute('uv', new T.BufferAttribute(this.u, 2).setUsage(T.DynamicDrawUsage));
    g.setIndex(id);
    this.L = [];
    this.m = new T.Mesh(
      g,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.AdditiveBlending,
        uniforms: { c: { value: new T.Color(c) }, k: { value: 1 } },
        vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `uniform vec3 c; uniform float k; varying vec2 u; ${NOISE} void main(){ float a = u.x * u.x; float e = smoothstep(.55, .97, u.y) * smoothstep(1., .985, u.y); float s = fb(vec2(u.x * 5., u.y * 26.)); float v = a * (pow(u.y, 2.4) * (.10 + s * .42) + e * .9); gl_FragColor = vec4((c * v * 1.5 + vec3(1.) * e * a * a * .8) * k, 1.); }`,
      }),
    );
    this.m.frustumCulled = false;
    this.m.renderOrder = 20;
    scene.add(this.m);
  }
  add(a, b) {
    this.L.push([a.x, a.y, a.z, b.x, b.y, b.z, 0.17]);
    if (this.L.length > this.n) this.L.shift();
  }
  step(dt, on) {
    for (const l of this.L) l[6] -= dt;
    while (this.L.length && this.L[0][6] <= 0) this.L.shift();
    const L = this.L,
      m = L.length;
    for (let i = 0; i < this.n; i++) {
      const l = L[Math.min(i, m - 1)] || [0, -99, 0, 0, -99, 0, 0];
      this.p.set(l.slice(0, 6), i * 6);
      const f = m > 1 ? (Math.min(i, m - 1) / (m - 1)) * clamp(l[6] / 0.1, 0, 1) : 0;
      this.u.set([f, 0, f, 1], i * 4);
    }
    this.g.attributes.position.needsUpdate = this.g.attributes.uv.needsUpdate = true;
  }
}
/* 참격 호·충격파·방패 번쩍임: 한 셰이더의 갈래 */
const FXA = new T.RingGeometry(0.35, 1, 48, 3, 0, PI * 1.15).rotateX(-PI / 2),
  FXQ = new T.PlaneGeometry(2, 2),
  FXP = [],
  ARC = 0,
  RING = 1,
  STAR = 2,
  LINE = 3,
  ZONE = 4,
  PIL_ = 5,
  WAVE = 6,
  GLOW = 7;
function buildFX() {
  for (let i = 0; i < 46; i++) {
    const u = { k: { value: 0 }, ty: { value: 0 }, T: uT, sd: { value: 0 }, m: { value: 1 }, c: { value: new T.Color() } };
    const m = new T.Mesh(
      FXQ,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.AdditiveBlending,
        uniforms: u,
        vertexShader: 'varying vec2 p; varying vec3 q; void main(){ p = uv * 2. - 1.; q = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `uniform float k, ty, T, sd, m; uniform vec3 c; varying vec2 p; varying vec3 q; ${NOISE}
 void main(){ float f = 1. - k, v = 0., w = 0., r = length(p); if (ty < .5) { float R0 = length(q.xz), a = atan(-q.z, q.x); if (a < -.5) a += 6.2832; float t = a / 3.613, h = 1. - pow(1. - min(1., k * 2.6), 2.); float tl = smoothstep(h - .85 + k, h, t) * step(t, h); float e = smoothstep(.80, .95, R0) * smoothstep(1., .965, R0); v = tl * (pow(R0, 5.) * (.12 + .6 * fb(vec2(a * 2.5 + sd, R0 * 22.))) + e * .7) * f * 1.5; w = e * tl * f; }
 else if (ty < 1.5) { float e = 1. - pow(1. - k, 2.4), a = atan(p.y, p.x), n = fb(vec2(a * 4. + sd, r * 5.)); v = smoothstep(.16 * f + .02, 0., abs(r - e * .94 + (n - .5) * .07)) * f * 1.5; w = smoothstep(.035, 0., abs(r - e * .94)) * f; v += smoothstep(e, 0., r) * .10 * f; }
 else if (ty < 2.5) { float a = atan(p.y, p.x); float ray = pow(ns(vec2(a * 3.4 + sd, sd)), 2.2) + .35 * pow(abs(cos(a * 2. + sd)), 30.); float e = 1. - pow(f, 3.); v = smoothstep(ray * 1.7 * (.35 + e), 0., r) * f * f * 1.7; w = smoothstep(.3, 0., r) * f * f * 1.8; v *= smoothstep(1., .7, r); }
 else if (ty < 3.5) { float al = smoothstep(0., .08, k) * smoothstep(1., .95, k); float y = p.y * .5 + .5; v = (step(.94, abs(p.x)) * .9 + .10 + .16 * step(y, k) + smoothstep(.03, 0., abs(y - k)) + .22 * step(.62, fract(y * 8. - T * 2.4 - abs(p.x) * .5))) * al * smoothstep(1., .8, y); }
 else if (ty < 4.5) { float al = smoothstep(0., .1, k) * smoothstep(1., .96, k); v = (smoothstep(.03, 0., abs(r - .96)) + step(r, .96) * (.07 + .2 * step(r, k)) + smoothstep(.05, 0., abs(r - k * .96))) * al; }
 else if (ty < 5.5) { float x = abs(p.x), n = fb(vec2(p.x * 3. + sd, p.y * 1.5 - T * 4.)); float al = smoothstep(0., .1, k) * smoothstep(1., .5, k); v = smoothstep(.75 * al, 0., x + (n - .5) * .3) * smoothstep(1., .1, p.y) * al; w = smoothstep(.22 * al, 0., x) * v; }
 else if (ty < 6.5) { float d = r - .82; float cr = smoothstep(.13, 0., abs(d + .05)) * step(-.3, p.y) ; float n = fb(vec2(atan(p.x, p.y) * 5., r * 7. - T * 5.)); v = smoothstep(.34, 0., -d) * step(d, .03) * smoothstep(-.35, .5, p.y) * (.35 + n) + cr * .4 * smoothstep(-.3, .4, p.y); w = smoothstep(.04, 0., abs(d)) * smoothstep(-.1, .6, p.y); float al = smoothstep(0., .06, k) * smoothstep(1., .85, k); v *= al; w *= al; }
 else { v = pow(max(0., 1. - r), 2.4) * smoothstep(0., .15, k) * f; }
 vec3 o = (c * v + mix(c, vec3(1.), .7) * w) * m; if (max(o.r, max(o.g, o.b)) < .004) discard; gl_FragColor = vec4(o, 1.); }`,
      }),
    );
    m.visible = false;
    m.frustumCulled = false;
    m.renderOrder = 15;
    scene.add(m);
    FXP.push({ q: m, u, on: 0 });
  }
  /* 불티와 먼지 */ const g = new T.PlaneGeometry(1, 1);
  SM = new T.InstancedMesh(g, new T.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }), SN);
  SM.material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position.xy * 2.;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vP;')
      .replace('#include <map_fragment>', 'diffuseColor.a *= pow(max(0., 1. - length(vP)), 1.2); diffuseColor.rgb *= 2.2;');
  };
  SM.frustumCulled = false;
  SM.renderOrder = 22;
  SM.instanceColor = new T.InstancedBufferAttribute(new Float32Array(SN * 3), 3);
  SM.count = 0;
  scene.add(SM);
  for (let i = 0; i < SN; i++) SP.push({ t: 0, p: new V3(), v: new V3() });
  DM = new T.InstancedMesh(g, new T.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.34 }), DN);
  DM.material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vP; varying float vS;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position.xy * 2.; vS = instanceMatrix[3][0] + instanceMatrix[3][2];');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vP; varying float vS;' + NOISE)
      .replace(
        '#include <map_fragment>',
        'float r = length(vP) + (fb(vP * 1.6 + vS * .2) - .5) * .9; diffuseColor.a *= smoothstep(1., .2, r) * vColor.r; diffuseColor.rgb = mix(vec3(.12, .09, .15), vec3(.34, .26, .28), fb(vP * 1.2 + 4.) + vP.y * .3);',
      )
      .replace('#include <color_fragment>', '');
  };
  DM.frustumCulled = false;
  DM.renderOrder = 10;
  DM.instanceColor = new T.InstancedBufferAttribute(new Float32Array(DN * 3), 3);
  DM.count = 0;
  scene.add(DM);
  for (let i = 0; i < DN; i++) DP.push({ t: 0, p: new V3(), v: new V3() });
  for (let i = 0; i < 4; i++)
    GHP.push({
      L: [],
      t: 0,
      m: new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        uniforms: { a: { value: 1 }, c: { value: new T.Color() } },
        vertexShader: 'varying vec3 n, v; void main(){ vec4 q = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; v = -q.xyz; gl_Position = projectionMatrix * q; }',
        fragmentShader: 'uniform float a; uniform vec3 c; varying vec3 n, v; void main(){ float f = pow(1. - abs(dot(normalize(n), normalize(v))), 1.6); gl_FragColor = vec4(c * (f * 1.1 + .07) * a, 1.); }',
      }),
    });
}
let fxi = 0;
function fx(ty, p, o = {}) {
  let e;
  for (let i = 0; i < FXP.length; i++) {
    e = FXP[(fxi + i) % FXP.length];
    if (!e.on) break;
  }
  fxi++;
  e.on = 1;
  e.t = 0;
  e.d = o.d || 0.4;
  e.bill = o.bill ?? (ty === STAR || ty === GLOW || ty === PIL_ ? 1 : 0);
  e.v = o.v;
  e.gen = (e.gen || 0) + 1;
  e.vr = o.vr || 0;
  const q = e.q;
  q.geometry = ty === ARC ? FXA : FXQ;
  q.position.copy(p);
  const s = o.s || 1;
  q.scale.set(o.sx || s, o.sy || s, o.sz || s);
  if (o.q) q.quaternion.copy(o.q);
  else if (ty === RING || ty === ZONE) q.rotation.set(-PI / 2, 0, 0);
  else if (ty === LINE) q.quaternion.setFromEuler(new T.Euler(-PI / 2, 0, 0)).premultiply(new Q4().setFromAxisAngle(new V3(0, 1, 0), o.yaw));
  else q.rotation.set(0, 0, 0);
  q.visible = true;
  const u = e.u;
  u.ty.value = ty;
  u.k.value = 0;
  u.sd.value = R() * 40;
  u.c.value.set(o.c ?? 0xffffff);
  u.m.value = o.m ?? 1;
  return e;
}
const fxOff = (e) => {
  e.on = 0;
  e.q.visible = false;
};
const SN = 420,
  SP = [],
  DN = 130,
  DP = [],
  GHP = [];
let SM,
  DM,
  si = 0,
  di = 0;
const _col = new T.Color(),
  _fw = new V3(),
  _rt = new V3(),
  _m5 = new T.Matrix4();
function spark(p, v, c, s, t, g = 12, dr = 1.6) {
  const q = SP[(si = (si + 1) % SN)];
  q.p.copy(p);
  q.v.copy(v);
  q.c = c;
  q.s = s;
  q.t = q.d = t;
  q.g = g;
  q.dr = dr;
}
const _sv = new V3();
function burst(p, c, n, sp, o = {}) {
  n = Math.ceil(n * dens);
  for (let i = 0; i < n; i++) {
    const a = R() * 6.283,
      u = R() * 2 - 1,
      k = Math.sqrt(1 - u * u),
      s = sp * (0.25 + R());
    _sv.set(k * Math.cos(a), u, k * Math.sin(a));
    if (o.dir) _sv.addScaledVector(o.dir, o.f ?? 1.4).normalize();
    _sv.multiplyScalar(s);
    _sv.y += o.up || 0;
    spark(p, _sv, c, (o.s || 0.05) * rnd(0.6, 1.5), (o.t || 0.45) * rnd(0.5, 1.3), o.g ?? 12, o.dr ?? 1.8);
  }
}
function dust(p, n, sp, s = 0.6, t = 0.8, up = 0.6) {
  n = Math.ceil(n * dens);
  for (let i = 0; i < n; i++) {
    const q = DP[(di = (di + 1) % DN)],
      a = R() * 6.283;
    q.p.set(p.x + Math.cos(a) * 0.15, p.y + rnd(0.05, 0.25), p.z + Math.sin(a) * 0.15);
    q.v.set(Math.cos(a) * sp * rnd(0.4, 1), rnd(0.1, up), Math.sin(a) * sp * rnd(0.4, 1));
    q.s = s * rnd(0.6, 1.3);
    q.t = q.d = t * rnd(0.7, 1.3);
  }
}
function ghost(b, c) {
  let h = GHP.find((q) => q.t <= 0) || GHP.reduce((a, q) => (q.t < a.t ? q : a));
  h.t = h.d = 0.3;
  h.m.uniforms.c.value.set(c);
  let i = 0;
  for (const k of ['chest', 'hips', 'spine', 'head', 'armR', 'armL', 'foreR', 'foreL', 'legR', 'legL', 'shinR', 'shinL', 'padR', 'padL', 'sword'])
    for (const m of b.b[k].children) {
      if (m.material === b.M.gold || m.material === b.M.facea || m.material === b.M.mail) continue;
      let q = h.L[i];
      if (!q) {
        q = h.L[i] = new T.Mesh(m.geometry, h.m);
        q.matrixAutoUpdate = false;
        q.frustumCulled = false;
        q.renderOrder = 12;
        scene.add(q);
      }
      q.geometry = m.geometry;
      q.matrix.copy(m.matrixWorld);
      q.matrixWorldNeedsUpdate = true;
      q.visible = true;
      i++;
    }
  for (; i < h.L.length; i++) h.L[i].visible = false;
}
let amb = 0;
function stepFX(dt, real, focus) {
  for (const e of FXP)
    if (e.on) {
      e.t += dt;
      if (e.t >= e.d) {
        fxOff(e);
        continue;
      }
      e.u.k.value = e.t / e.d;
      if (e.v) e.q.position.addScaledVector(e.v, dt);
      if (e.bill === 1) {
        if (e.u.ty.value === PIL_) e.q.rotation.set(0, Math.atan2(cam.matrixWorld.elements[12] - e.q.position.x, cam.matrixWorld.elements[14] - e.q.position.z), 0);
        else e.q.quaternion.setFromRotationMatrix(cam.matrixWorld);
      }
    }
  for (const h of GHP)
    if (h.t > 0) {
      h.t -= dt;
      h.m.uniforms.a.value = Math.max(0, h.t / h.d);
      if (h.t <= 0) h.L.forEach((m) => (m.visible = false));
    }
  amb += real * 12 * dens;
  while (amb > 1) {
    amb--;
    const H = uHeal.value > 0.4;
    _sv.set(rnd(-0.4, 0.4), H ? rnd(-0.3, 0) : rnd(0.2, 0.7), rnd(-0.4, 0.4));
    const p = _va.set(focus.x + rnd(-9, 9), focus.y + rnd(0, 3.5), focus.z + rnd(-9, 9));
    spark(p, _sv, R() < 0.55 ? 0x7d45e0 : 0xff8a45, rnd(0.018, 0.035), rnd(2, 4), 0, 0.1);
  }
  _fw.setFromMatrixColumn(cam.matrixWorld, 2);
  let n = 0;
  for (const p of SP)
    if (p.t > 0) {
      p.t -= dt;
      if (p.t <= 0) continue;
      const d = Math.exp(-p.dr * dt);
      p.v.multiplyScalar(d);
      p.v.y -= p.g * dt;
      p.p.addScaledVector(p.v, dt);
      if (p.g > 2) {
        const g = ground(p.p.x, p.p.z) + 0.02;
        if (p.p.y < g && p.v.y < 0) {
          p.p.y = g;
          p.v.y *= -0.4;
        }
      }
      const l = p.v.length(),
        f = p.t / p.d;
      _rt.copy(p.v);
      if (l < 0.01) _rt.set(0, 1, 0);
      _rt.normalize();
      _y.crossVectors(_fw, _rt).normalize();
      _z.crossVectors(_rt, _y);
      const w = p.s * (p.g ? 0.35 + f * 0.65 : Math.min(1, Math.min(f, 1 - f) * 5)),
        L = w * (1 + l * (p.g ? 0.55 : 0.1));
      _m5.makeBasis(_x.copy(_rt).multiplyScalar(L), _y.multiplyScalar(w), _z);
      _m5.setPosition(p.p);
      SM.setMatrixAt(n, _m5);
      _col.set(p.c).multiplyScalar(0.35 + f * 0.8);
      SM.setColorAt(n, _col);
      n++;
    }
  SM.count = n;
  SM.instanceMatrix.needsUpdate = SM.instanceColor.needsUpdate = true;
  n = 0;
  const M = cam.matrixWorld.elements;
  for (const p of DP)
    if (p.t > 0) {
      p.t -= dt;
      if (p.t <= 0) continue;
      p.v.multiplyScalar(Math.exp(-2.4 * dt));
      p.p.addScaledVector(p.v, dt);
      const f = p.t / p.d,
        s = p.s * (1.7 - f * 1.1);
      _m5.set(M[0] * s, M[4] * s, M[8] * s, p.p.x, M[1] * s, M[5] * s, M[9] * s, p.p.y, M[2] * s, M[6] * s, M[10] * s, p.p.z, 0, 0, 0, 1);
      DM.setMatrixAt(n, _m5);
      DM.setColorAt(n, _col.setRGB(f * Math.min(1, (1 - f) * 8), 0, 0));
      n++;
    }
  DM.count = n;
  DM.instanceMatrix.needsUpdate = DM.instanceColor.needsUpdate = true;
  for (const l of LP) {
    l.u.t -= real;
    l.intensity = l.u.t > 0 ? l.u.p * (l.u.t / l.u.d) ** 1.5 : 0;
  }
  FLAMES.l.forEach((l, i) => (l.intensity = 14 + 4 * Math.sin(uT.value * 9 + i * 2) + 3 * Math.sin(uT.value * 23 + i)));
}
function clearFX() {
  FXP.forEach(fxOff);
  SP.forEach((p) => (p.t = 0));
  DP.forEach((p) => (p.t = 0));
  GHP.forEach((h) => {
    h.t = 0;
    h.L.forEach((m) => (m.visible = false));
  });
  NUM.length = 0;
}
/* ---- 소리: 파일 없이 그 자리에서 만든다 ---- */
let AC, OUT, REV, REVG, REVO, REVB, UIO, BGM, NB;
/* 설정: 이 기기에만 저장한다. 값이 깨져 있으면 그 칸만 처음 값으로 되돌린다 */
const OPT_KEY = 'inv6_opt',
  OPT0 = { snd: 1, vol: 0.8, bgm: 0.7, dif: 1, sens: 1, shake: 1, q: -1, res: 1, shw: 1, part: 0.85, pad: 0, vib: 1, full: 1, dbg: 0 },
  OPTV = {
    snd: [0, 1],
    vol: (v) => v >= 0 && v <= 1,
    bgm: (v) => v >= 0 && v <= 1,
    dif: [0, 1, 2],
    sens: (v) => v >= 0.3 && v <= 2.5,
    shake: [0, 1, 2],
    q: [-1, 0, 1, 2, 3],
    res: (v) => v >= 0.5 && v <= 1,
    shw: [0, 1, 2],
    part: [0.4, 0.85, 1],
    pad: [0, 1, 2],
    vib: [0, 1],
    full: [0, 1],
    dbg: [0, 1],
  };
const OPT = (() => {
  let o = {};
  try {
    o = JSON.parse(localStorage.getItem(OPT_KEY) || '{}') || {};
  } catch (_) {}
  const r = { ...OPT0 };
  for (const k in OPT0) {
    const v = o[k],
      ok = OPTV[k];
    if (typeof v === 'number' && Number.isFinite(v) && (typeof ok === 'function' ? ok(v) : ok.includes(v))) r[k] = v;
  }
  return r;
})();
/* 휴대폰 진동 */
const buzz = (p) => {
  if (OPT.vib && touch) navigator.vibrate?.(p);
};
const saveOpt = () => {
  try {
    localStorage.setItem(OPT_KEY, JSON.stringify(OPT));
  } catch (_) {}
};
function initSound() {
  if (AC) return AC.resume();
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
  } catch (_) {
    return;
  }
  const c = AC.createDynamicsCompressor();
  c.threshold.value = -14;
  c.ratio.value = 5;
  c.connect(AC.destination);
  OUT = AC.createGain();
  OUT.connect(c);
  BGM = AC.createGain();
  BGM.connect(c);
  const n = AC.sampleRate * 2;
  NB = AC.createBuffer(1, n, AC.sampleRate);
  const d = NB.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = R() * 2 - 1;
  const ir = AC.createBuffer(2, AC.sampleRate * 1.8, AC.sampleRate);
  for (let k = 0; k < 2; k++) {
    const q = ir.getChannelData(k);
    for (let i = 0; i < q.length; i++) q[i] = (R() * 2 - 1) * Math.pow(1 - i / q.length, 3.2);
  }
  REV = AC.createConvolver();
  REV.buffer = ir;
  const rg = AC.createGain();
  rg.gain.value = 0.22;
  REVG = rg;
  REV.connect(rg).connect(c);
  /* 울림으로 가는 길에도 음량을 걸어, 끄거나 줄이면 울림까지 함께 준다 */
  REVO = AC.createGain();
  REVO.connect(REV);
  REVB = AC.createGain();
  REVB.connect(REV);
  UIO = AC.createGain();
  UIO.connect(c);
  vol();
  beat = 0;
  nextB = AC.currentTime + 0.1;
}
const vol = () => {
  if (AC) {
    const v = OPT.snd ? OPT.vol : 0,
      on = GS.state === 'PAUSED' ? 0 : v; /* 멈춤 창에서는 단추 소리만 난다 */
    UIO.gain.value = v;
    OUT.gain.value = REVO.gain.value = on;
    BGM.gain.value = on * OPT.bgm * 0.6;
    REVB.gain.value = (on * OPT.bgm) / OPT0.bgm;
    REVG.gain.value = on ? 0.26 : 0;
  }
};
function noise(t, dur, type, f0, f1, q, g, a = 0.005, out = OUT, rev = 0.4) {
  const s = AC.createBufferSource(),
    f = AC.createBiquadFilter(),
    v = AC.createGain();
  s.buffer = NB;
  s.loop = true;
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  v.gain.setValueAtTime(0.0001, t);
  v.gain.exponentialRampToValueAtTime(g, t + a);
  v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(v).connect(out);
  if (rev && OPT.snd) {
    const r = AC.createGain();
    r.gain.value = rev;
    v.connect(r).connect(out === OUT ? REVO : REVB);
  }
  s.start(t, R() * 1.5);
  s.stop(t + dur + 0.02);
}
function tone(t, dur, type, f0, f1, g, out = OUT, rev = 0.4, a = 0.003) {
  const o = AC.createOscillator(),
    v = AC.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  v.gain.setValueAtTime(0.0001, t);
  v.gain.exponentialRampToValueAtTime(g, t + a);
  v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(v).connect(out);
  if (rev && OPT.snd) {
    const r = AC.createGain();
    r.gain.value = rev;
    v.connect(r).connect(out === OUT ? REVO : REVB);
  }
  o.start(t);
  o.stop(t + dur + 0.02);
}
const SND = {
  swing: (t, k) => {
    const p = k || 1;
    noise(t, 0.24 / p, 'bandpass', 420 * p, 2600 * p, 1.4, 0.5, 0.05);
    noise(t + 0.03, 0.16, 'highpass', 3000, 5200, 0.7, 0.1, 0.04);
  },
  heavy: (t) => {
    noise(t, 0.38, 'bandpass', 240, 1900, 1.2, 0.85, 0.08);
    tone(t, 0.3, 'sine', 120, 52, 0.3);
  },
  hit: (t, k) => {
    noise(t, 0.1, 'lowpass', 3400, 500, 0.8, 0.9, 0.001);
    tone(t, 0.13, 'sine', 190, 62, 0.8);
    clang(t, 0.16, 1.0, 0.2);
  },
  crush: (t) => {
    noise(t, 0.22, 'lowpass', 2600, 160, 0.8, 1.1, 0.001);
    tone(t, 0.34, 'sine', 130, 34, 1.1);
    clang(t, 0.3, 0.72, 0.3);
  },
  parry: (t) => {
    clang(t, 1.1, 1.25, 0.62);
    clang(t + 0.012, 0.8, 1.87, 0.34);
    noise(t, 0.06, 'highpass', 5000, 2500, 0.8, 0.6, 0.001);
    tone(t, 0.25, 'sine', 220, 70, 0.5);
  },
  guard: (t) => {
    clang(t, 0.35, 0.82, 0.4);
    tone(t, 0.16, 'sine', 150, 60, 0.6);
  },
  hurt: (t) => {
    noise(t, 0.16, 'lowpass', 1500, 200, 0.8, 1, 0.001);
    tone(t, 0.22, 'triangle', 170, 55, 0.7);
  },
  dash: (t) => {
    noise(t, 0.26, 'bandpass', 900, 260, 0.9, 0.42, 0.02);
  },
  just: (t) => {
    tone(t, 0.9, 'sine', 1320, 660, 0.26, OUT, 0.9, 0.01);
    tone(t, 1.2, 'sine', 60, 38, 0.7, OUT, 0.3);
    noise(t, 0.8, 'bandpass', 5200, 700, 2, 0.2, 0.01);
  },
  step: (t, k) => {
    noise(t, 0.06, 'lowpass', 620 * (k || 1), 160, 0.7, 0.13 / (k || 1), 0.003, OUT, 0.1);
    if (R() < 0.6) noise(t + 0.012, 0.04, 'bandpass', 4200, 3600, 6, 0.035, 0.002, OUT, 0.1);
  },
  bstep: (t) => {
    tone(t, 0.16, 'sine', 74, 34, 0.42);
    noise(t, 0.09, 'lowpass', 420, 90, 0.7, 0.3, 0.003);
    noise(t + 0.02, 0.07, 'bandpass', 2600, 2100, 5, 0.05, 0.004);
  },
  ting: (t, k) => {
    tone(t, 0.35, 'triangle', 1900 * (k || 1), 1900 * (k || 1), 0.16, OUT, 0.8);
    tone(t, 0.3, 'sine', 2860 * (k || 1), 2860 * (k || 1), 0.09, OUT, 0.8);
  },
  slam: (t) => {
    tone(t, 0.7, 'sine', 95, 24, 1.3);
    noise(t, 0.6, 'lowpass', 1400, 70, 0.7, 1.2, 0.002);
    noise(t + 0.08, 0.5, 'bandpass', 900, 300, 1, 0.3, 0.02);
  },
  stone: (t) => {
    tone(t, 0.8, 'sine', 80, 26, 1.2);
    for (let i = 0; i < 7; i++) noise(t + i * 0.055 + R() * 0.04, 0.16, 'bandpass', rnd(500, 1900), 220, 1.2, 0.5 - i * 0.05, 0.002);
    noise(t, 0.9, 'lowpass', 1900, 90, 0.7, 0.9, 0.003);
  },
  groggy: (t) => {
    tone(t, 1.0, 'sine', 68, 26, 1.2);
    noise(t, 0.5, 'lowpass', 700, 60, 0.8, 1, 0.003);
    clang(t + 0.05, 0.7, 0.42, 0.4);
    clang(t + 0.3, 0.4, 0.5, 0.22);
  },
  charge: (t) => {
    tone(t, 0.5, 'sawtooth', 70, 190, 0.1, OUT, 0.5, 0.2);
    tone(t, 0.5, 'sine', 220, 660, 0.1, OUT, 0.5, 0.25);
  },
  ready: (t) => {
    tone(t, 0.3, 'triangle', 880, 1320, 0.2, OUT, 0.8);
  },
  roar: (t) => {
    tone(t, 1.3, 'sawtooth', 92, 44, 0.34, OUT, 0.9, 0.12);
    tone(t, 1.3, 'sawtooth', 96, 40, 0.3, OUT, 0.9, 0.1);
    noise(t, 1.2, 'bandpass', 360, 180, 1.2, 0.8, 0.15, OUT, 0.9);
  },
  limit: (t) => {
    tone(t, 1.2, 'sine', 110, 880, 0.3, OUT, 0.9, 0.3);
    noise(t, 1.1, 'bandpass', 300, 5200, 1.2, 0.5, 0.7, OUT, 0.9);
  },
  wave: (t) => {
    noise(t, 0.7, 'bandpass', 1400, 300, 1.1, 0.7, 0.02, OUT, 0.8);
    tone(t, 0.5, 'sawtooth', 180, 60, 0.15);
  },
  win: (t) => {
    [262, 330, 392, 523, 659].forEach((f, i) => tone(t + i * 0.13, 2.4, 'triangle', f, f, 0.15, OUT, 1, 0.04));
  },
  ui: (t) => tone(t, 0.1, 'triangle', 660, 880, 0.12, UIO, 0),
};
function clang(t, d, p, g) {
  [523, 1187, 1742, 2489, 3370, 4211].forEach((f, i) => tone(t, d * (1 - i * 0.11), i % 2 ? 'triangle' : 'sine', f * p * (1 + (R() - 0.5) * 0.02), f * p * 0.994, g / (1.6 + i * 0.8), OUT, 0.6, 0.001));
  noise(t, 0.035, 'highpass', 3800, 6000, 0.7, g * 0.8, 0.001);
}
const lastS = {};
function snd(k, a) {
  if (!AC || !OPT.snd || AC.state !== 'running') return;
  const t = AC.currentTime;
  if (t - (lastS[k] || -1) < 0.04) return;
  lastS[k] = t;
  SND[k](t + 0.001, a);
}
/* 북과 낮은 현: 싸움이 거세질수록 두꺼워진다 */
let beat = 0,
  nextB = 0,
  mood = 0;
function musicTick() {
  if (!AC || AC.state !== 'running' || !OPT.snd) return;
  if (nextB < AC.currentTime - 0.5) nextB = AC.currentTime + 0.05;
  while (nextB < AC.currentTime + 0.22) {
    const t = nextB,
      b = beat % 32,
      dr = (f, g) => {
        tone(t, 0.42, 'sine', f, f * 0.42, g, BGM, 0.5);
        noise(t, 0.09, 'lowpass', 900, 160, 0.7, g * 0.55, 0.002, BGM, 0.4);
      };
    if (mood > 0) {
      if (b % 8 === 0) dr(105, 1);
      if (b % 8 === 3 || b % 16 === 14) dr(140, 0.55);
      if (mood > 1 && (b % 4 === 2 || b % 16 === 13)) dr(185, 0.42);
      if (mood > 1 && b % 2) noise(t, 0.05, 'highpass', 6000, 7000, 0.7, 0.1, 0.002, BGM, 0.2);
    }
    const root = [55, 55, 43.65, 49][(beat >> 5) % 4];
    if (b === 0)
      for (const [m, g] of [
        [1, 0.32],
        [1.5, 0.16],
        [2, 0.14],
        [mood > 1 ? 2.4 : 2.378, 0.09],
      ])
        tone(t, 5.6, 'sawtooth', root * m, root * m, g * 0.5, stringF(), 0.5, 1.2);
    if (mood > 0 && b % 4 === 0) tone(t, 0.3, 'sawtooth', root * [1, 1, 1.189, 1, 1.5, 1, 1.189, 0.891][b / 4], root, 0.2, stringF(), 0.2, 0.01);
    beat++;
    nextB += 60 / (mood > 1 ? 104 : 92) / 2 / 1;
  }
}
let SF;
const stringF = () => {
  if (!SF) {
    SF = AC.createBiquadFilter();
    SF.type = 'lowpass';
    SF.frequency.value = 520;
    SF.Q.value = 0.6;
    SF.connect(BGM);
  }
  SF.frequency.value = mood > 1 ? 820 : 520;
  return SF;
};
/* 숫자 */ const NUM = [];
function num(p, txt, k = 0) {
  if (NUM.length > 18) NUM.shift();
  NUM.push({ x: p.x + rnd(-0.3, 0.3), y: p.y + rnd(-0.1, 0.3), z: p.z + rnd(-0.3, 0.3), vx: rnd(-0.7, 0.7), vy: k ? 3 : 2.4, t: 0, d: k ? 1.05 : 0.75, txt, k });
}

/* ===== 5. 영웅 세 명 ===== 능력치와 동작은 모두 여기에서 고친다 */
/* 공격력 = BASE × 배율(약·강) × 동작 배율(m). 시간은 초, 거리는 미터 */
const BASE = 15,
  HS = { light: 0.035, heavy: 0.095, counter: 0.13 }; /* 맞는 순간 멈춤 */
/* ---- 영웅의 동작표 ---- az: 0이 앞, 음수가 오른쪽 뒤, el: 칼끝 높이 */
const REST = {
  hw: GUARD.hw,
  sw: GUARD.sw,
  sp: GUARD.sp,
  hp: GUARD.hp,
  hy: GUARD.hy,
  hz: 0,
  hr: 0,
  sr: 0,
  np: GUARD.np,
  gx: GUARD.gx,
  gy: GUARD.gy,
  gz: GUARD.gz,
  az: GUARD.az,
  el: GUARD.el,
  two: 1,
  rx: GUARD.rx,
  rz: GUARD.rz,
  ry: 0,
  fx: GUARD.fx,
  fz: GUARD.fz,
  fy: 0,
};
const ATK_SWORD = {
  l1: {
    K: clip(P({}), [
      [0.12, { hw: -0.62, sw: -0.95, sp: 0.06, hy: -0.12, gx: -0.38, gy: 1.24, gz: -0.06, az: -2.35, el: 0.22, two: 1, rx: -0.2, rz: -0.32, fx: 0.12, fz: 0.22 }, 'o'],
      [0.17, { hz: 0.03 }],
      [0.215, { hw: -0.05, sw: 0, gx: -0.05, gy: 1.14, gz: 0.56, az: 0, el: 0.06, fz: 0.4, hz: 0.08 }, 'l'],
      [0.27, { hw: 0.38, sw: 0.8, sp: 0.14, gx: 0.34, gy: 1.06, gz: 0.3, az: 1.95, el: -0.12, hy: -0.15 }, 'o'],
      [0.4, { sw: 0.88, az: 2.2, gx: 0.36 }],
      [0.66, REST],
    ]),
    dur: 0.66,
    h0: 0.195,
    h1: 0.25,
    can: 0.33,
    rec: 0.25,
    rng: 2.75,
    ang: 2.5,
    m: 1,
    poi: 3.5,
    hs: HS.light,
    lunge: [0.13, 0.25, 5],
    roll: 0.12,
    dir: [1, 0.1, 0],
    k: 1,
  },
  l2: {
    K: clip(P({}), [
      [0.12, { hw: 0.5, sw: 0.7, sp: 0.28, hy: -0.22, gx: 0.32, gy: 0.76, gz: 0.12, az: 2.35, el: -0.55, two: 1, rx: -0.15, rz: -0.12, fx: 0.16, fz: 0.32 }, 'o'],
      [0.15, {}],
      [0.21, { hw: 0.05, sw: 0, sp: 0.05, gx: 0.02, gy: 1.08, gz: 0.54, az: 0.3, el: 0.1, hy: -0.1, rz: 0.12 }, 'l'],
      [0.28, { hw: -0.35, sw: -0.65, sp: -0.12, np: -0.12, gx: -0.28, gy: 1.62, gz: 0.22, az: -0.95, el: 1.2, hy: 0.0, rz: 0.24 }, 'o'],
      [0.42, { gy: 1.66, el: 1.35 }],
      [0.68, REST],
    ]),
    dur: 0.68,
    h0: 0.18,
    h1: 0.25,
    can: 0.34,
    rec: 0.25,
    rng: 2.75,
    ang: 2.4,
    m: 1.12,
    poi: 4,
    hs: HS.light,
    lunge: [0.12, 0.24, 5.5],
    roll: PI + 0.95,
    dir: [-0.6, 0.8, 0],
    k: 1.12,
  },
  l3: {
    K: clip(P({}), [
      [0.17, { hw: -0.12, sw: -0.15, sp: -0.16, hy: 0.03, gx: -0.04, gy: 1.86, gz: -0.1, az: 0, el: 2.35, two: 1, np: -0.1, rx: -0.14, rz: -0.18, fx: 0.12, fz: 0.28 }, 'o'],
      [0.24, { gy: 1.9 }],
      [0.29, { sp: 0.12, gy: 1.58, gz: 0.44, el: 0.95 }, 'l'],
      [0.335, { hw: 0, sw: 0, sp: 0.5, hp: 0.2, hy: -0.3, gy: 0.8, gz: 0.6, el: -0.34, fz: 0.52, rz: -0.4, np: -0.3 }, 'l'],
      [0.52, { hy: -0.32, el: -0.38 }],
      [0.88, REST],
    ]),
    dur: 0.88,
    h0: 0.295,
    h1: 0.345,
    can: 0.56,
    rec: 0.37,
    rng: 3.0,
    ang: 1.5,
    m: 1.9,
    poi: 9,
    hs: HS.heavy,
    lunge: [0.1, 0.32, 6.5],
    roll: -PI / 2,
    dir: [0, -1, 0.3],
    k: 0.8,
    hop: [0.05, 0.32, 0.3],
    slam: 1,
  },
  ds: {
    K: clip(P({}), [
      [0.08, { hw: -0.7, sw: -0.95, hy: -0.28, sp: 0.2, gx: -0.38, gy: 1.0, gz: 0.0, az: -2.2, el: 0.02, two: 1, fz: 0.35, rz: -0.3 }, 'o'],
      [0.24, { hw: 0.2, sw: 0.75, gx: 0.3, gy: 1.05, gz: 0.36, az: 1.7, el: 0.05 }, 'l'],
      [0.36, {}],
      [0.62, REST],
    ]),
    dur: 0.62,
    h0: 0.1,
    h1: 0.26,
    can: 0.32,
    rec: 0.28,
    rng: 3.0,
    ang: 6.3,
    m: 1.5,
    poi: 7,
    hs: HS.light,
    lunge: [0, 0.22, 7.5],
    roll: 0.05,
    dir: [1, 0, 0.4],
    k: 1,
    spin: [0.06, 0.26],
  },
  br: {
    K: clip(P({}), [
      [0.14, { hw: -0.8, sw: -0.75, hy: -0.2, sp: 0.1, gx: -0.34, gy: 1.36, gz: -0.18, az: -2.7, el: 0.85, two: 1, fz: 0.3 }, 'o'],
      [0.2, {}],
      [0.27, { hw: 0, sw: 0.1, gx: 0.02, gy: 1.2, gz: 0.58, az: -0.1, el: 0.1, sp: 0.3, fz: 0.5 }, 'l'],
      [0.33, { hw: 0.4, sw: 0.7, sp: 0.42, gx: 0.32, gy: 0.8, gz: 0.42, az: 1.1, el: -0.6, hy: -0.28 }, 'o'],
      [0.48, {}],
      [0.78, REST],
    ]),
    dur: 0.78,
    h0: 0.235,
    h1: 0.3,
    can: 0.5,
    rec: 0.33,
    rng: 3.0,
    ang: 2.2,
    hv: 1,
    m: 1.15,
    poi: 16,
    hs: HS.heavy,
    lunge: [0.12, 0.28, 7],
    roll: -0.75,
    dir: [0.8, -0.7, 0.2],
    k: 0.75,
    brk: 1,
  },
  th: {
    K: clip(P({}), [
      [0.05, { hw: -0.75, sw: -0.6, hy: -0.3, gx: -0.3, gy: 1.2, gz: -0.34, az: 0, el: 0.02 }, 'l'],
      [0.12, { hw: 0.25, sw: 0.45, sp: 0.34, hp: 0.2, hy: -0.24, hz: 0.1, gx: -0.02, gy: 1.2, gz: 0.8, az: 0, el: 0.02, two: 1, np: -0.3, fx: 0.1, fz: 0.55, rx: -0.16, rz: -0.55 }, 'l'],
      [0.42, {}],
      [0.8, REST],
    ]),
    dur: 0.8,
    h0: 0.07,
    h1: 0.36,
    can: 0.56,
    rec: 0.38,
    rng: 2.9,
    ang: 1.5,
    hv: 1,
    m: 1.2,
    m1: 2.3,
    poi: 26,
    hs: HS.heavy,
    dir: [0, 0.1, 1],
    k: 0.7,
    brk: 1,
    thrust: 1,
  },
  ex: {
    K: clip(P({}), [
      [0.22, { sp: -0.2, hy: 0.02, gx: -0.03, gy: 1.9, gz: -0.1, az: 0, el: 2.3, two: 1, fz: 0.2, rz: -0.2 }, 'o'],
      [0.36, { gy: 1.96 }],
      [0.43, { sp: 0.45, gy: 1.05, gz: 0.68, el: -0.16, hy: -0.24, fz: 0.55, rz: -0.4 }, 'l'],
      [0.8, {}],
      [1.15, REST],
    ]),
    dur: 1.15,
    h0: 0.4,
    h1: 0.46,
    can: 0.9,
    rec: 0.8,
    rng: 4.2,
    ang: 2.4,
    hv: 1,
    m: 4.4,
    poi: 0,
    hs: HS.counter,
    lunge: [0.05, 0.4, 6],
    roll: -PI / 2,
    dir: [0, -1, 0.6],
    k: 0.6,
    hop: [0.08, 0.42, 0.75],
    slam: 1,
    inv: 0.9,
    exec: 1,
  },
  lim: {
    K: clip(P({}), [
      [0.35, { hw: -0.3, sw: -0.4, sp: -0.14, hy: -0.1, gx: -0.12, gy: 1.72, gz: 0.06, az: 0, el: 1.5, two: 1, np: -0.2 }, 'o'],
      [0.85, { gy: 1.86, gz: -0.08, el: 2.2, hy: 0.04, sp: -0.22 }],
      [0.95, { sp: 0.5, hp: 0.2, hy: -0.32, gy: 0.82, gz: 0.62, el: -0.3, fz: 0.52, rz: -0.42 }, 'l'],
      [1.35, {}],
      [1.7, REST],
    ]),
    dur: 1.7,
    h0: 0.91,
    h1: 0.97,
    can: 1.4,
    rec: 1.25,
    rng: 0,
    ang: 0,
    m: 0,
    poi: 0,
    hs: 0,
    dir: [0, -1, 1],
    k: 0.6,
    hop: [0.5, 0.94, 0.6],
    inv: 1.3,
    limit: 1,
  },
};
const CHARGE = clip(P({}), [[0.18, { hw: -0.85, sw: -0.62, sp: 0.14, hp: 0.12, hy: -0.26, gx: -0.31, gy: 1.21, gz: -0.32, az: 0.02, el: 0.03, two: 1, np: -0.06, rx: -0.2, rz: -0.42, fx: 0.14, fz: 0.36 }, 'o']]);
const GUARDK = clip(P({}), [[0.05, { hw: -0.2, sw: -0.05, sp: 0.12, hy: -0.16, gx: -0.24, gy: 1.3, gz: 0.4, az: 1.4, el: 0.4, two: 1, np: -0.02, fz: 0.3, rz: -0.3 }, 'o']]);
const PARRYK = clip(P({}), [
  [0.05, { hw: 0.25, sw: 0.55, gx: 0.18, gy: 1.42, gz: 0.48, az: 1.3, el: 0.85, two: 1, hy: -0.1 }, 'l'],
  [0.16, { sw: 0.7, az: 1.7, el: 1.05, gx: 0.26 }],
  [0.42, REST],
]);
const DASHK = clip(P({}), [
  [0.06, { hw: 0, hp: 0.3, sw: -0.1, sp: 0.34, hy: -0.26, np: -0.5, gx: -0.36, gy: 0.84, gz: -0.16, az: -2.85, el: -0.02, two: 0, lx: 0.34, ly: 1.0, lz: 0.3, rx: -0.12, rz: -0.62, ry: 0.12, fx: 0.12, fz: 0.46 }, 'o'],
  [0.24, { rz: -0.55 }],
  [0.4, REST],
]);
const BACKK = clip(P({}), [
  [0.07, { hw: -0.3, hp: -0.12, sp: 0.3, hy: -0.2, np: -0.2, gx: -0.2, gy: 1.05, gz: 0.3, az: 0.4, el: 0.5, rx: -0.16, rz: -0.4, fx: 0.14, fz: 0.42, fy: 0.1 }, 'o'],
  [0.38, REST],
]);
const HURTK = clip(P({}), [
  [0.06, { hw: 0.3, sw: 0.5, sp: -0.35, hp: -0.1, hy: -0.12, np: 0.25, gx: -0.32, gy: 1.0, gz: 0.1, az: -0.9, el: 0.3, two: 0, lx: 0.4, ly: 1.05, lz: 0.1, rz: -0.42, fz: 0.16 }, 'o'],
  [0.24, {}],
  [0.48, REST],
]);
const FALLK = clip(P({}), [
  [0.25, { sp: 0.2, hy: -0.3, el: -0.6, gy: 0.8 }],
  [0.6, { hw: 0, sw: 0, hp: 0.2, sp: 0.45, hy: -0.45, np: 0.55, gx: -0.12, gy: 0.95, gz: 0.5, az: 0.05, el: -1.32, two: 1, rx: -0.15, ry: 0.05, rz: -0.45, fx: 0.14, fz: 0.22 }],
]);
const WINK = clip(P({}), [[0.6, { hw: -0.2, sw: 0, sp: -0.04, hy: -0.02, np: -0.12, gx: -0.3, gy: 1.35, gz: 0.2, az: 0, el: 1.42, two: 0, lx: 0.3, ly: 0.92, lz: 0.06, rx: -0.13, rz: -0.06, fx: 0.13, fz: 0.1 }]]);
/* ---- 쌍검 자객 ---- */
const G_DUAL = P({ hy: -0.13, hw: -0.22, hp: 0.12, sw: -0.05, sp: 0.16, np: -0.14, gx: -0.27, gy: 0.98, gz: 0.3, az: 0.12, el: 0.5, two: 0, lx: 0.24, ly: 1.12, lz: 0.36, la: -0.45, le: 0.55, rx: -0.2, rz: -0.28, fx: 0.16, fz: 0.27 }),
  R_DUAL = P({ hw: 0, hp: 0.22, sw: 0, sp: 0.24, np: -0.36, gx: -0.36, gy: 0.94, gz: -0.18, az: -2.85, el: 0.02, two: 0, lx: 0.36, ly: 0.94, lz: -0.14, la: 2.85, le: 0.02 }, G_DUAL);
const ATK_DUAL = {
  l1: {
    K: clip(G_DUAL, [
      [0.1, { hw: -0.5, sw: -0.8, gx: -0.42, gy: 1.3, gz: 0, az: -2.1, el: 0.35 }, 'o'],
      [0.13, {}],
      [0.18, { hw: 0, sw: 0.1, gx: -0.02, gy: 1.12, gz: 0.52, az: 0.2, el: 0, fz: 0.4 }, 'l'],
      [0.23, { hw: 0.35, sw: 0.75, gx: 0.3, gy: 1.0, gz: 0.3, az: 2.1, el: -0.2, lx: 0.4, ly: 1.2, lz: 0, la: 2.2, le: 0.3 }, 'o'],
      [0.5, G_DUAL],
    ]),
    dur: 0.5, h0: 0.145, h1: 0.21, can: 0.24, rec: 0.2, rng: 2.05, ang: 2.4, m: 1, poi: 2.6, hs: HS.light, lunge: [0.08, 0.2, 7], roll: 0.15, dir: [1, 0, 0], k: 1.25,
  },
  l2: {
    K: clip(G_DUAL, [
      [0.08, { hw: 0.45, sw: 0.7, lx: 0.42, ly: 1.3, lz: 0, la: 2.1, le: 0.35, gx: -0.1, gy: 1.0, gz: 0.3, az: 0.8, el: 0.2 }, 'o'],
      [0.11, {}],
      [0.16, { hw: 0, sw: 0, lx: 0.02, ly: 1.12, lz: 0.52, la: -0.2, le: 0, fz: 0.1, rz: 0.2 }, 'l'],
      [0.21, { hw: -0.35, sw: -0.7, lx: -0.28, ly: 1.02, lz: 0.32, la: -2.1, le: -0.2, gx: -0.4, gy: 1.25, gz: 0, az: -2.2, el: 0.3 }, 'o'],
      [0.48, G_DUAL],
    ]),
    dur: 0.48, h0: 0.125, h1: 0.19, can: 0.23, rec: 0.19, rng: 2.05, ang: 2.4, m: 1, poi: 2.6, hs: HS.light, lunge: [0.06, 0.18, 7], roll: PI - 0.15, dir: [-1, 0, 0], k: 1.35, left: 1,
  },
  l3: {
    K: clip(G_DUAL, [
      [0.09, { hw: 0.35, sw: 0.5, hy: -0.24, sp: 0.3, gx: 0.12, gy: 0.8, gz: 0.2, az: 2.2, el: -0.6, lx: 0.4, ly: 0.8, lz: 0, la: 2.4, le: -0.4 }, 'o'],
      [0.12, {}],
      [0.18, { hw: 0, sw: 0, sp: 0.02, gx: -0.1, gy: 1.15, gz: 0.52, az: 0.2, el: 0.2, lx: 0.12, ly: 1.1, lz: 0.5, la: 0.1, le: 0.1 }, 'l'],
      [0.24, { hw: -0.35, sw: -0.6, sp: -0.1, hy: 0, gx: -0.4, gy: 1.6, gz: 0.1, az: -1.4, el: 1.0, lx: -0.2, ly: 1.4, lz: 0.36, la: -1.4, le: 0.8 }, 'o'],
      [0.52, G_DUAL],
    ]),
    dur: 0.52, h0: 0.14, h1: 0.2, can: 0.26, rec: 0.21, rng: 2.05, ang: 2.4, m: 1.2, poi: 3.2, hs: HS.light, lunge: [0.07, 0.19, 7], roll: PI + 0.85, dir: [-0.6, 0.7, 0], k: 1.45, left: 1,
  },
  l4: {
    K: clip(G_DUAL, [
      [0.13, { hw: 0, sw: 0, sp: -0.2, hy: 0, gx: -0.4, gy: 1.7, gz: -0.05, az: -2.6, el: 0.9, lx: 0.4, ly: 1.7, lz: -0.05, la: 2.6, le: 0.9 }, 'o'],
      [0.19, {}],
      [0.25, { sp: 0.35, hy: -0.26, gx: 0.02, gy: 1.05, gz: 0.52, az: 0.5, el: -0.05, lx: -0.02, ly: 1.12, lz: 0.5, la: -0.5, le: -0.05, fz: 0.5, rz: -0.38 }, 'l'],
      [0.31, { sp: 0.46, gx: 0.26, gy: 0.8, gz: 0.26, az: 1.9, el: -0.5, lx: -0.24, ly: 0.86, lz: 0.28, la: -1.9, le: -0.5 }, 'o'],
      [0.42, {}],
      [0.7, G_DUAL],
    ]),
    dur: 0.7, h0: 0.21, h1: 0.28, can: 0.44, rec: 0.32, rng: 2.2, ang: 2.0, m: 2.3, poi: 7, hs: HS.heavy, lunge: [0.1, 0.26, 8], roll: -0.7, dir: [0, -0.8, 0.5], k: 1.1, left: 2, cross: 1,
  },
  ds: {
    K: clip(G_DUAL, [
      [0.06, { hy: -0.3, sp: 0.2, gx: -0.4, gy: 1.05, gz: 0, az: -1.6, el: 0, lx: 0.4, ly: 1.05, lz: 0, la: 1.6, le: 0 }, 'o'],
      [0.28, { gx: -0.44, lx: 0.44 }],
      [0.52, G_DUAL],
    ]),
    dur: 0.52, h0: 0.08, h1: 0.24, can: 0.27, rec: 0.24, rng: 2.3, ang: 6.3, m: 1.8, poi: 6, hs: HS.light, lunge: [0, 0.2, 9], roll: 0.03, dir: [1, 0, 0.4], k: 1.3, left: 2, spin: [0.04, 0.25],
  },
  br: {
    K: clip(G_DUAL, [
      [0.12, { sp: -0.15, hy: -0.05, gx: 0.2, gy: 1.45, gz: 0.1, az: 2.3, el: 0.6, lx: -0.16, ly: 1.4, lz: 0.16, la: -2.3, le: 0.6 }, 'o'],
      [0.17, {}],
      [0.23, { sp: 0.25, hy: -0.2, gx: -0.12, gy: 1.1, gz: 0.52, az: 0, el: 0, lx: 0.14, ly: 1.1, lz: 0.52, la: 0, le: 0, fz: 0.5 }, 'l'],
      [0.3, { gx: -0.46, gy: 0.95, gz: 0.1, az: -1.7, el: -0.25, lx: 0.46, ly: 0.95, lz: 0.1, la: 1.7, le: -0.25 }, 'o'],
      [0.4, {}],
      [0.66, G_DUAL],
    ]),
    dur: 0.66, h0: 0.195, h1: 0.26, can: 0.4, rec: 0.28, rng: 2.3, ang: 2.6, hv: 1, m: 1.15, poi: 11, hs: HS.heavy, lunge: [0.1, 0.24, 8], roll: 0.6, dir: [0.5, -0.4, 0.6], k: 0.95, brk: 1, left: 2, cross: 1,
  },
  th: {
    K: clip(G_DUAL, [
      [0.05, { hy: -0.32, hp: 0.3, sp: 0.3, gx: -0.36, gy: 1.0, gz: -0.2, az: -2.6, el: 0, lx: 0.36, ly: 1.0, lz: -0.2, la: 2.6, le: 0 }, 'l'],
      [0.14, { np: -0.4, hz: 0.08, gx: -0.1, gy: 1.12, gz: 0.62, az: 0.06, el: 0, lx: 0.12, ly: 1.12, lz: 0.6, la: -0.06, le: 0, fz: 0.55, rz: -0.52 }, 'l'],
      [0.36, {}],
      [0.68, G_DUAL],
    ]),
    dur: 0.68, h0: 0.08, h1: 0.36, can: 0.48, rec: 0.36, rng: 2.3, ang: 1.6, hv: 1, m: 1.2, m1: 2.2, poi: 18, hs: HS.heavy, dir: [0, 0.1, 1], k: 0.9, brk: 1, thrust: 1, left: 2,
  },
  ex: {
    K: clip(G_DUAL, [
      [0.2, { sp: -0.2, hy: 0.02, gx: -0.2, gy: 1.8, gz: 0, az: -0.3, el: 2.2, lx: 0.2, ly: 1.8, lz: 0, la: 0.3, le: 2.2 }, 'o'],
      [0.33, {}],
      [0.41, { sp: 0.5, hy: -0.28, gx: -0.1, gy: 0.95, gz: 0.58, az: 0.1, el: -0.4, lx: 0.12, ly: 0.95, lz: 0.58, la: -0.1, le: -0.4, fz: 0.52, rz: -0.4 }, 'l'],
      [0.75, {}],
      [1.05, G_DUAL],
    ]),
    dur: 1.05, h0: 0.38, h1: 0.44, can: 0.85, rec: 0.75, rng: 4.0, ang: 2.4, hv: 1, m: 5.6, poi: 0, hs: HS.counter, lunge: [0.05, 0.38, 7], roll: -PI / 2, dir: [0, -1, 0.6], k: 0.8, hop: [0.06, 0.4, 0.95], slam: 1, inv: 0.9, exec: 1, left: 2,
  },
  lim: {
    K: clip(G_DUAL, [
      [0.3, { hy: -0.34, sp: 0.35, gx: -0.4, gy: 1.0, gz: -0.1, az: -2.4, el: 0.1, lx: 0.4, ly: 1.0, lz: -0.1, la: 2.4, le: 0.1 }, 'o'],
      ...Array.from({ length: 9 }, (_, i) => [0.45 + i * 0.11, i % 2 ? { sw: -0.6, hw: -0.3, gx: -0.4, gy: 1.3, az: -2, el: 0.3, lx: -0.2, ly: 1.05, lz: 0.4, la: -1.9, le: -0.1 } : { sw: 0.6, hw: 0.3, gx: 0.26, gy: 1.05, gz: 0.4, az: 1.9, el: -0.1, lx: 0.4, ly: 1.3, lz: 0.05, la: 2, le: 0.3 }, 'l']),
      [1.5, { sw: 0, hw: 0, sp: -0.2, gx: -0.4, gy: 1.7, gz: 0, az: -2.6, el: 0.9, lx: 0.4, ly: 1.7, lz: 0, la: 2.6, le: 0.9 }, 'o'],
      [1.62, { sp: 0.45, hy: -0.28, gx: 0.2, gy: 0.9, gz: 0.4, az: 1.5, el: -0.3, lx: -0.18, ly: 0.95, lz: 0.42, la: -1.5, le: -0.3 }, 'l'],
      [1.9, {}],
      [2.2, G_DUAL],
    ]),
    dur: 2.2, h0: 0.4, h1: 0.42, can: 1.95, rec: 1.85, rng: 0, ang: 0, m: 0, poi: 0, hs: 0, dir: [0, 0, 1], k: 1, inv: 2.0, limit: 1,
  },
};
const POSE_DUAL = {
  charge: clip(G_DUAL, [[0.14, { hy: -0.36, hp: 0.3, sp: 0.32, np: -0.4, gx: -0.38, gy: 0.95, gz: -0.18, az: -2.7, el: 0.12, lx: 0.38, ly: 0.95, lz: -0.18, la: 2.7, le: 0.12, rz: -0.5, fz: 0.36 }, 'o']]),
  guard: clip(G_DUAL, [[0.04, { hw: -0.05, sw: 0, sp: 0.14, hy: -0.18, gx: -0.12, gy: 1.2, gz: 0.44, az: 0.9, el: 0.75, lx: 0.12, ly: 1.2, lz: 0.4, la: -0.9, le: 0.75, fz: 0.3, rz: -0.3 }, 'o']]),
  parry: clip(G_DUAL, [
    [0.05, { sw: 0.2, gx: -0.4, gy: 1.35, gz: 0.3, az: -1.3, el: 0.6, lx: 0.4, ly: 1.35, lz: 0.3, la: 1.3, le: 0.6 }, 'l'],
    [0.15, { gx: -0.44, lx: 0.44 }],
    [0.36, G_DUAL],
  ]),
  dash: clip(G_DUAL, [
    [0.05, { hw: 0, hp: 0.4, sw: 0, sp: 0.4, hy: -0.34, np: -0.6, gx: -0.36, gy: 0.9, gz: -0.24, az: -2.9, el: 0, lx: 0.36, ly: 0.9, lz: -0.24, la: 2.9, le: 0, rz: -0.6, ry: 0.12, fz: 0.46 }, 'o'],
    [0.18, {}],
    [0.32, G_DUAL],
  ]),
  back: clip(G_DUAL, [
    [0.06, { hw: 0, hp: -0.15, sp: 0.3, hy: -0.22, np: -0.2, rz: -0.4, fz: 0.42, fy: 0.1, gx: -0.36, az: -0.6, lx: 0.36, la: 0.6 }, 'o'],
    [0.32, G_DUAL],
  ]),
  hurt: clip(G_DUAL, [
    [0.06, { hw: 0.3, sw: 0.5, sp: -0.35, hp: -0.1, np: 0.25, gx: -0.4, gy: 1.0, gz: 0.05, az: -1, el: 0.2, lx: 0.44, ly: 1.1, lz: 0, la: 1.2, le: 0.2, rz: -0.42, fz: 0.16 }, 'o'],
    [0.22, {}],
    [0.46, G_DUAL],
  ]),
  fall: clip(G_DUAL, [
    [0.25, { sp: 0.2, hy: -0.3 }],
    [0.6, { hw: 0, sw: 0, hp: 0.2, sp: 0.5, hy: -0.45, np: 0.55, gx: -0.24, gy: 0.72, gz: 0.34, az: -0.3, el: -0.9, lx: 0.24, ly: 0.72, lz: 0.34, la: 0.3, le: -0.9, rx: -0.15, ry: 0.05, rz: -0.45, fx: 0.14, fz: 0.22 }],
  ]),
  win: clip(G_DUAL, [[0.6, { hw: -0.15, sw: 0, hp: 0, sp: -0.02, hy: -0.02, np: -0.08, gx: -0.34, gy: 0.86, gz: 0.06, az: -0.4, el: -1.0, lx: 0.34, ly: 0.86, lz: 0.06, la: 0.4, le: -1.0, rx: -0.13, rz: -0.06, fx: 0.13, fz: 0.1 }]]),
  show: P({ hw: -0.15, sw: 0.05, hp: 0.02, sp: 0.02, hy: -0.03, np: -0.05, gx: -0.36, gy: 0.9, gz: 0.1, az: -0.35, el: -0.85, two: 0, lx: 0.1, ly: 1.22, lz: 0.34, la: -1.2, le: 0.25, rx: -0.16, rz: -0.05, rw: -0.4, fx: 0.15, fz: 0.12, fw: 0.2 }),
};
/* ---- 창 방패병 ---- */
const G_SPEAR = P({ hy: -0.09, hw: -0.5, hp: 0.06, sw: -0.05, sp: 0.1, np: -0.06, gx: -0.34, gy: 1.04, gz: 0.02, az: 0.1, el: 0.3, two: 0, lx: 0.2, ly: 1.1, lz: 0.4, la: 0.12, le: -0.03, rx: -0.19, rz: -0.28, fx: 0.14, fz: 0.27 }),
  R_SPEAR = P({ hw: -0.05, hp: 0.12, sw: 0, sp: 0.14, np: -0.18, gx: -0.36, gy: 1.0, gz: 0, az: 0.05, el: 0.42, two: 0, lx: 0.27, ly: 1.08, lz: 0.32, la: 0.45, le: 0 }, G_SPEAR);
const ATK_SPEAR = {
  l1: {
    K: clip(G_SPEAR, [
      [0.15, { hw: -0.75, sw: -0.55, gx: -0.4, gy: 1.22, gz: -0.3, az: 0.03, el: 0 }, 'o'],
      [0.2, {}],
      [0.255, { hw: 0, sw: 0.5, sp: 0.24, gx: -0.12, gy: 1.2, gz: 0.68, az: 0.02, el: 0, fz: 0.48, rz: -0.4, lx: 0.32, lz: 0.2, la: 0.7 }, 'l'],
      [0.36, {}],
      [0.68, G_SPEAR],
    ]),
    dur: 0.68, h0: 0.225, h1: 0.3, can: 0.4, rec: 0.3, rng: 3.75, ang: 0.8, m: 1, poi: 3, hs: HS.light, lunge: [0.14, 0.27, 4.5], poke: 1, roll: 0, dir: [0, 0, 1], k: 0.95,
  },
  l2: {
    K: clip(G_SPEAR, [
      [0.13, { hw: -0.7, sw: -0.5, gx: -0.38, gy: 1.42, gz: -0.26, az: 0, el: -0.12 }, 'o'],
      [0.18, {}],
      [0.235, { hw: 0, sw: 0.5, sp: 0.26, gx: -0.1, gy: 1.32, gz: 0.66, az: 0, el: -0.08, fz: 0.5, rz: -0.42, lx: 0.32, lz: 0.2, la: 0.7 }, 'l'],
      [0.34, {}],
      [0.66, G_SPEAR],
    ]),
    dur: 0.66, h0: 0.205, h1: 0.28, can: 0.38, rec: 0.28, rng: 3.75, ang: 0.8, m: 1.1, poi: 3.3, hs: HS.light, lunge: [0.12, 0.25, 5], poke: 1, roll: 0, dir: [0, -0.1, 1], k: 1.02,
  },
  l3: {
    K: clip(G_SPEAR, [
      [0.2, { hw: -0.8, sw: -0.9, hy: -0.16, gx: -0.42, gy: 1.2, gz: -0.1, az: -2.1, el: 0.1 }, 'o'],
      [0.27, {}],
      [0.35, { hw: 0, sw: 0, gx: -0.1, gy: 1.1, gz: 0.5, az: 0, el: -0.02, fz: 0.45 }, 'l'],
      [0.42, { hw: 0.4, sw: 0.8, sp: 0.15, gx: 0.2, gy: 1.05, gz: 0.38, az: 1.7, el: -0.05, lx: 0.44, ly: 1.05, lz: 0, la: 1.5 }, 'o'],
      [0.56, {}],
      [0.92, G_SPEAR],
    ]),
    dur: 0.92, h0: 0.3, h1: 0.39, can: 0.6, rec: 0.43, rng: 3.6, ang: 3.0, m: 1.95, poi: 7, hs: HS.heavy, lunge: [0.18, 0.36, 4.5], roll: 0.04, dir: [1, 0, 0.2], k: 0.75,
  },
  ds: {
    K: clip(G_SPEAR, [
      [0.07, { hw: -0.6, sw: -0.4, hy: -0.2, gx: -0.4, gy: 1.1, gz: -0.25, az: 0, el: 0 }, 'o'],
      [0.14, { hw: 0.05, sw: 0.5, sp: 0.3, hy: -0.24, gx: -0.1, gy: 1.12, gz: 0.72, az: 0, el: 0, fz: 0.55, rz: -0.5, lx: 0.34, lz: 0.15, la: 0.8 }, 'l'],
      [0.3, {}],
      [0.62, G_SPEAR],
    ]),
    dur: 0.62, h0: 0.1, h1: 0.24, can: 0.34, rec: 0.28, rng: 4.0, ang: 1.0, m: 1.7, poi: 8, hs: HS.light, lunge: [0, 0.2, 9], poke: 1, roll: 0, dir: [0, 0, 1], k: 0.95,
  },
  br: {
    K: clip(G_SPEAR, [
      [0.2, { hw: -0.3, sw: -0.4, sp: -0.12, hy: 0, gx: -0.3, gy: 1.72, gz: -0.12, az: 0, el: 1.9 }, 'o'],
      [0.28, {}],
      [0.36, { hw: 0, sw: 0.25, sp: 0.42, hy: -0.26, gx: -0.14, gy: 0.98, gz: 0.6, az: 0, el: -0.2, fz: 0.5, rz: -0.4 }, 'l'],
      [0.54, {}],
      [0.9, G_SPEAR],
    ]),
    dur: 0.9, h0: 0.32, h1: 0.38, can: 0.58, rec: 0.42, rng: 3.8, ang: 1.3, hv: 1, m: 1.25, poi: 18, hs: HS.heavy, lunge: [0.18, 0.34, 5.5], roll: -PI / 2, dir: [0, -1, 0.4], k: 0.7, brk: 1, slam: 1,
  },
  th: {
    K: clip(G_SPEAR, [
      [0.05, { hw: -0.7, sw: -0.5, hy: -0.26, gx: -0.4, gy: 1.15, gz: -0.3, az: 0, el: 0 }, 'l'],
      [0.13, { hw: 0.1, sw: 0.45, hp: 0.2, sp: 0.32, hy: -0.24, np: -0.3, gx: -0.1, gy: 1.12, gz: 0.72, az: 0, el: 0, lx: 0.14, ly: 1.1, lz: 0.42, la: 0, fz: 0.55, rz: -0.55 }, 'l'],
      [0.44, {}],
      [0.84, G_SPEAR],
    ]),
    dur: 0.84, h0: 0.08, h1: 0.38, can: 0.6, rec: 0.42, rng: 3.7, ang: 1.0, hv: 1, m: 1.2, m1: 2.3, poi: 26, hs: HS.heavy, dir: [0, 0.1, 1], k: 0.65, brk: 1, thrust: 1,
  },
  ex: {
    K: clip(G_SPEAR, [
      [0.25, { sp: -0.2, hy: 0.02, gx: -0.32, gy: 1.75, gz: -0.2, az: 0, el: -0.35 }, 'o'],
      [0.38, {}],
      [0.45, { sp: 0.48, hw: 0.1, sw: 0.4, hy: -0.24, gx: -0.12, gy: 1.0, gz: 0.68, az: 0, el: -0.42, fz: 0.55, rz: -0.4 }, 'l'],
      [0.84, {}],
      [1.18, G_SPEAR],
    ]),
    dur: 1.18, h0: 0.42, h1: 0.48, can: 0.92, rec: 0.82, rng: 4.6, ang: 2.4, hv: 1, m: 5, poi: 0, hs: HS.counter, lunge: [0.05, 0.4, 5], poke: 1, roll: 0, dir: [0, -0.6, 0.8], k: 0.6, hop: [0.08, 0.44, 0.7], slam: 1, inv: 0.95, exec: 1,
  },
  lim: {
    K: clip(G_SPEAR, [
      [0.35, { hw: 0, sw: 0, sp: -0.15, hy: -0.05, gx: -0.4, gy: 1.35, gz: 0.1, az: 0, el: 1.45, lx: 0.2, ly: 1.7, lz: 0.2, la: 0, le: 0.9 }, 'o'],
      [0.85, { ly: 1.78, le: 1.2 }],
      [0.95, { sp: 0.45, hy: -0.4, gx: -0.36, gy: 1.1, gz: 0.2, el: 1.4, lx: 0.1, ly: 0.72, lz: 0.5, la: 0, le: -0.35, fz: 0.4, rz: -0.36 }, 'l'],
      [1.4, {}],
      [1.75, G_SPEAR],
    ]),
    dur: 1.75, h0: 0.93, h1: 0.97, can: 1.45, rec: 1.3, rng: 0, ang: 0, m: 0, poi: 0, hs: 0, dir: [0, -1, 1], k: 0.6, hop: [0.5, 0.94, 0.5], inv: 1.4, limit: 1,
  },
};
const POSE_SPEAR = {
  charge: clip(G_SPEAR, [[0.18, { hw: -0.8, sw: -0.55, sp: 0.16, hp: 0.12, hy: -0.26, gx: -0.4, gy: 1.12, gz: -0.32, az: 0.02, el: 0.02, lx: 0.22, ly: 1.12, lz: 0.42, la: 0.1, rz: -0.44, fz: 0.36 }, 'o']]),
  guard: clip(G_SPEAR, [[0.05, { hw: -0.35, sw: 0.1, sp: 0.16, hy: -0.2, gx: -0.38, gy: 1.12, gz: -0.05, az: 0.05, el: 0.25, lx: 0.06, ly: 1.16, lz: 0.46, la: 0, le: 0.04, fz: 0.32, rz: -0.34 }, 'o']]),
  parry: clip(G_SPEAR, [
    [0.05, { hw: 0.05, sw: -0.35, lx: 0.4, ly: 1.3, lz: 0.42, la: 0.8, le: 0.25, gx: -0.4, gz: -0.25, el: 0.05 }, 'l'],
    [0.17, { lx: 0.46, la: 1.1 }],
    [0.42, G_SPEAR],
  ]),
  dash: clip(G_SPEAR, [
    [0.06, { hw: 0, hp: 0.28, sw: 0, sp: 0.32, hy: -0.28, np: -0.45, gx: -0.38, gy: 0.92, gz: 0, az: 0, el: 0.12, lx: 0.18, ly: 1.02, lz: 0.4, la: 0.2, rz: -0.6, ry: 0.1, fz: 0.44 }, 'o'],
    [0.24, {}],
    [0.42, G_SPEAR],
  ]),
  back: clip(G_SPEAR, [
    [0.07, { hp: -0.1, sp: 0.26, hy: -0.2, np: -0.2, lx: 0.1, ly: 1.12, lz: 0.44, la: 0, rz: -0.4, fz: 0.42, fy: 0.1 }, 'o'],
    [0.4, G_SPEAR],
  ]),
  hurt: clip(G_SPEAR, [
    [0.06, { hw: 0.2, sw: 0.35, sp: -0.32, hp: -0.1, np: 0.25, gx: -0.44, gy: 1.05, gz: -0.05, el: 0.6, lx: 0.44, ly: 1.05, lz: 0.1, la: 1.0, rz: -0.42, fz: 0.16 }, 'o'],
    [0.24, {}],
    [0.48, G_SPEAR],
  ]),
  fall: clip(G_SPEAR, [
    [0.25, { sp: 0.2, hy: -0.3, el: 0.9 }],
    [0.6, { hw: 0, sw: 0, hp: 0.2, sp: 0.42, hy: -0.45, np: 0.5, gx: -0.3, gy: 1.15, gz: 0.32, az: 0, el: 1.42, lx: 0.28, ly: 0.75, lz: 0.36, la: 0.3, le: 0, rx: -0.15, ry: 0.05, rz: -0.45, fx: 0.14, fz: 0.22 }],
  ]),
  win: clip(G_SPEAR, [[0.6, { hw: -0.15, sw: 0, hp: 0, sp: -0.04, hy: -0.02, np: -0.1, gx: -0.38, gy: 1.4, gz: 0.16, az: 0, el: 1.45, lx: 0.32, ly: 0.98, lz: 0.16, la: 0.6, le: 0, rx: -0.14, rz: -0.06, fx: 0.14, fz: 0.1 }]]),
  show: P({ hw: -0.12, sw: 0.05, hp: 0, sp: -0.02, hy: -0.02, np: -0.02, gx: -0.38, gy: 1.16, gz: 0.16, az: 0, el: 1.46, two: 0, lx: 0.27, ly: 0.98, lz: 0.26, la: 0.35, le: 0, rx: -0.17, rz: -0.03, rw: -0.35, fx: 0.15, fz: 0.1, fw: 0.2 }),
};
const POSE_SWORD = { charge: CHARGE, guard: GUARDK, parry: PARRYK, dash: DASHK, back: BACKK, hurt: HURTK, fall: FALLK, win: WINK, show: P({ hw: -0.12, sw: 0.05, sp: -0.02, hy: -0.02, np: -0.03, gx: -0.15, gy: 1.12, gz: 0.33, az: 0.1, el: -1.42, two: 1, rx: -0.17, rz: -0.03, rw: -0.35, fx: 0.15, fz: 0.1, fw: 0.2 }) };
/* 영웅표. lm·hm 약·강 공격 배율, spd 공격 빠르기, dc 회피 소모, hc 강공격 소모, gc 막기 소모,
   dt 회피 길이, dv 회피 속도, iv 무적 시간, gr 막았을 때 받는 비율, pw 패링 인정 시간, ga 막는 각도 배율,
   sg 한 번 맞힐 때 쌓이는 스택, cm 반격 배율, cp 반격이 깎는 자세, near 다가가 멈추는 거리 */
const HEROES = [
  {
    id: 'sword', name: '대검 기사', hp: 120, st: 100, lm: 1.0, hm: 1.8, spd: 1.0, mv: 1, dc: 20, hc: 16, gc: 24, dt: 0.36, dv: 14.5, iv: 0.27, gr: 0.18, pw: 0.19, ga: 1, sg: 0.2, cm: 1.75, cp: 6, near: 1.75,
    A: ATK_SWORD, combo: ['l1', 'l2', 'l3'], P: POSE_SWORD, idle: GUARD, run: RUNP, trail: 0x7fc0ff, arc: 0x86c4ff,
    desc: '무거운 대검으로 보스의 자세를 무너뜨린다. 힘을 모은 강공격과 막기, 패링이 고르게 든든하다.', limit: '리미트: 땅을 가르며 뻗어 나가는 푸른 검기',
    bars: [['체력', 120, 150], ['스태미나', 100, 130], ['공격 속도', 3, 5, '보통'], ['사거리', 4, 5, '길다']],
  },
  {
    id: 'dual', name: '쌍검 자객', hp: 90, st: 130, lm: 0.75, hm: 1.4, spd: 1.15, mv: 1.1, dc: 17, hc: 14, gc: 30, dt: 0.27, dv: 15.5, iv: 0.22, gr: 0.38, pw: 0.17, ga: 0.9, sg: 0.34, cm: 1.75, cp: 5, near: 1.3,
    A: ATK_DUAL, combo: ['l1', 'l2', 'l3', 'l4'], P: POSE_DUAL, idle: G_DUAL, run: R_DUAL, trail: 0x5ff0d8, arc: 0x6ff0dc,
    desc: '네 번 이어지는 빠른 베기와 짧은 회피로 파고든다. 스택이 빨리 쌓이지만 막기는 약하다.', limit: '리미트: 적을 둘러싸고 몰아치는 연속 베기',
    bars: [['체력', 90, 150], ['스태미나', 130, 130], ['공격 속도', 5, 5, '빠름'], ['사거리', 2, 5, '짧다']],
  },
  {
    id: 'spear', name: '창 방패병', hp: 150, st: 110, lm: 0.9, hm: 1.6, spd: 0.92, mv: 0.92, dc: 25, hc: 18, gc: 18, dt: 0.38, dv: 11.5, iv: 0.25, gr: 0.1, pw: 0.22, ga: 1.2, sg: 0.2, cm: 2.4, cp: 11, near: 2.4,
    A: ATK_SPEAR, combo: ['l1', 'l2', 'l3'], P: POSE_SPEAR, idle: G_SPEAR, run: R_SPEAR, trail: 0xffc070, arc: 0xffc880,
    desc: '긴 창으로 멀리서 찌르고 방패로 거의 다 막아 낸다. 패링한 뒤의 반격이 가장 강하다.', limit: '리미트: 방패로 땅을 내리쳐 둘레를 모두 날리는 충격파',
    bars: [['체력', 150, 150], ['스태미나', 110, 130], ['공격 속도', 2, 5, '느린 편'], ['사거리', 5, 5, '매우 길다']],
  },
];

/* ===== 6. 싸움 ===== 늘 1대1. 균열 파수병을 이기면 검은 기사 카시안이 내려온다 */
const GS = { state: 'LOAD', hs: 0, ts: 1, slow: 0, time: 0, lock: 0, st: {}, over: 0 },
  /* 누르고 있는 단추: 자판·마우스·손가락이 따로 누르고, 하나라도 누르고 있으면 켜진다 */
  IN = {
    src: { light: new Set(), heavy: new Set(), guard: new Set() },
    hold(k, who, on) {
      if (this.src[k]) on ? this.src[k].add(who) : this.src[k].delete(who);
    },
    clear() {
      for (const k in this.src) this.src[k].clear();
    },
    get la() {
      return this.src.light.size > 0;
    },
    get he() {
      return this.src.heavy.size > 0;
    },
    get gu() {
      return this.src.guard.size > 0;
    },
  };
/* H 영웅, E 지금 싸우는 적, FOES 적 둘 */
let H, E, RBH, RB2, RBE;
const FOES = [];
const BUF = 0.14,
  SLOWK = 0.25,
  SLOWT = 0.6;
let LT = [];
const later = (t, f) => LT.push({ t, f });
const fwd = (y) => new V3(Math.sin(y), 0, Math.cos(y)),
  yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z),
  d2 = (a, b) => hyp(a.x - b.x, a.z - b.z),
  turn = (a, b, s, dt) => a + clamp(wrap(b - a), -s * dt, s * dt);
const DIFD = [0.5, 1.05, 1.5],
  DIFH = [0.7, 1, 1.2],
  GUA = [1.5, 1.3, 1.15] /* 막을 수 있는 각도(한쪽, 라디안) */,
  RATE = [
    [0.84, 0.82],
    [0.95, 0.92],
    [1.05, 1.05],
  ] /* 보스 공격 빠르기: [1단계, 2단계] */,
  GLT = [0.46, 0.42, 0.36]; /* 빛이 번쩍이고 맞을 때까지(초) */
/* ---- 보스의 동작표 ---- */
const LG = P({ hy: -0.07, hw: -0.28, sw: 0, sp: 0.16, np: -0.06, gx: -0.36, gy: 0.88, gz: 0.14, az: 0.45, el: -0.42, two: 0, lx: 0.36, ly: 0.98, lz: 0.14, rx: -0.2, rz: -0.2, fx: 0.17, fz: 0.2 }),
  LRUN = P({ hp: 0.1, sp: 0.16, gx: -0.38, gy: 0.86, gz: 0, az: -2.7, el: -0.12, two: 0, lx: 0.34, ly: 1, lz: 0.2, hw: 0 }, LG),
  LCH = P({ hp: 0.24, sp: 0.34, sw: -0.35, np: -0.4, gx: -0.34, gy: 1.22, gz: -0.05, az: 0.1, el: 0.12, two: 0, lx: 0.1, ly: 1.2, lz: 0.42, hw: 0 }, LG),
  LR = { ...LG };
const W1 = { hw: -0.62, sw: -0.95, hy: -0.16, sp: 0.08, gx: -0.4, gy: 1.26, gz: -0.08, az: -2.3, el: 0.2, two: 1, fz: 0.22, rz: -0.32 },
  S1 = { hw: 0.38, sw: 0.85, hy: -0.18, gx: 0.32, gy: 1.0, gz: 0.36, az: 2.0, el: -0.1, fz: 0.46 },
  W2 = { hw: 0.6, sw: 0.95, gx: 0.36, gy: 1.2, gz: 0.02, az: 2.45, el: 0.2, hy: -0.14 },
  S2 = { hw: -0.45, sw: -0.75, gx: -0.4, gy: 1.02, gz: 0.34, az: -1.8, el: -0.05, hy: -0.18, rz: 0.22, fz: 0.05 },
  W3 = { hw: -0.1, sw: -0.1, sp: -0.2, hy: 0.02, gx: -0.04, gy: 1.84, gz: -0.1, az: 0, el: 2.35, two: 1, fz: 0.24, rz: -0.2 },
  S3 = { sp: 0.52, hp: 0.2, hy: -0.32, gx: -0.02, gy: 0.78, gz: 0.6, el: -0.3, az: 0, fz: 0.52, rz: -0.42, np: -0.3 };
const BA = {
  sweep: {
    K: clip(LG, [
      [0.42, W1, 'o'],
      [0.6, {}],
      [0.76, S1, 'l'],
      [0.98, W2],
      [1.12, {}],
      [1.28, S2, 'l'],
      [1.55, {}],
      [2.0, LR],
    ]),
    dur: 2.0,
    hits: [
      { t: 0.69, par: 1, rng: 4.5, ang: 2.7, dmg: 17, roll: 0.1 },
      { t: 1.2, par: 1, rng: 4.6, ang: 2.7, dmg: 17, roll: PI + 0.1 },
    ],
    sw: [
      [0.6, 0.78],
      [1.12, 1.3],
    ],
    tr: [0, 0.58, 0.8, 1.08],
    lu: [
      [0.55, 0.75, 5],
      [1.05, 1.25, 5],
    ],
  },
  sweep3: {
    K: clip(LG, [
      [0.36, W1, 'o'],
      [0.5, {}],
      [0.65, S1, 'l'],
      [0.84, W2],
      [0.94, {}],
      [1.09, S2, 'l'],
      [1.4, W3, 'o'],
      [1.62, {}],
      [1.74, S3, 'l'],
      [2.2, {}],
      [2.6, LR],
    ]),
    dur: 2.6,
    hits: [
      { t: 0.58, par: 1, rng: 4.5, ang: 2.7, dmg: 16, roll: 0.1 },
      { t: 1.02, par: 1, rng: 4.6, ang: 2.7, dmg: 16, roll: PI + 0.1 },
      { t: 1.73, par: 0, cir: 3.7, off: 2.6, dmg: 26, slam: 1, tel: 0.62 },
    ],
    sw: [
      [0.5, 0.67],
      [0.94, 1.11],
      [1.62, 1.76],
    ],
    tr: [0, 0.48, 0.68, 0.9, 1.12, 1.45],
    lu: [
      [0.45, 0.65, 5],
      [0.88, 1.08, 5],
      [1.5, 1.72, 5],
    ],
  },
  slam: {
    K: clip(LG, [
      [0.55, W3, 'o'],
      [0.88, { gy: 1.9 }],
      [1.0, S3, 'l'],
      [1.5, {}],
      [1.95, LR],
    ]),
    dur: 1.95,
    hits: [{ t: 0.985, par: 0, cir: 3.7, off: 2.6, dmg: 27, slam: 1, tel: 0.8 }],
    sw: [[0.88, 1.02]],
    tr: [0, 0.62],
    lu: [[0.8, 0.98, 5]],
  },
  thrust: {
    K: clip(LG, [
      [0.42, { hw: -0.9, sw: -0.7, hy: -0.24, sp: 0.12, gx: -0.32, gy: 1.22, gz: -0.34, az: 0.02, el: 0.02, two: 1, rz: -0.42, fz: 0.34 }, 'o'],
      [0.74, {}],
      [0.84, { hw: 0.25, sw: 0.5, sp: 0.32, hy: -0.22, gx: -0.03, gy: 1.2, gz: 0.8, fz: 0.56, rz: -0.56 }, 'l'],
      [1.15, {}],
      [1.6, LR],
    ]),
    dur: 1.6,
    hits: [{ t: 0.82, par: 1, line: 6.4, w: 0.85, dmg: 22, tel: 0.62 }],
    sw: [[0.74, 0.9]],
    tr: [0, 0.6],
    lu: [[0.74, 0.92, 15]],
  },
  spin: {
    K: clip(LG, [
      [0.4, { ...W1, hy: -0.26, el: 0.02 }, 'o'],
      [0.55, {}],
      [0.62, { sw: -0.2, az: -1.55, gx: -0.36, gy: 1.05, gz: 0.25, el: 0 }, 'l'],
      [0.95, {}],
      [1.5, LR],
    ]),
    dur: 1.5,
    hits: [{ t: 0.74, par: 0, cir: 4.3, off: 0, dmg: 20, tel: 0.6 }],
    sw: [[0.55, 0.97]],
    spin: [0.55, 0.95],
    tr: [0, 0.3],
    lu: [],
  },
  wave: {
    K: clip(LG, [
      [0.42, { ...W2, el: 0.7, gy: 1.45 }, 'o'],
      [0.66, {}],
      [0.8, { ...S2, el: 0.1 }, 'l'],
      [1.05, {}],
      [1.5, LR],
    ]),
    dur: 1.5,
    hits: [{ t: 0.75, wave: 1, par: 1, dmg: 18 }],
    sw: [[0.66, 0.82]],
    tr: [0, 0.68],
    lu: [],
  },
  wave2: {
    K: clip(LG, [
      [0.36, { ...W2, el: 0.7, gy: 1.45 }, 'o'],
      [0.54, {}],
      [0.68, { ...S2, el: 0.1 }, 'l'],
      [0.84, W1],
      [0.98, {}],
      [1.12, { ...S1, el: 0.1 }, 'l'],
      [1.35, {}],
      [1.8, LR],
    ]),
    dur: 1.8,
    hits: [
      { t: 0.63, wave: 1, par: 1, dmg: 16 },
      { t: 1.07, wave: 1, par: 1, dmg: 16 },
    ],
    sw: [
      [0.54, 0.7],
      [0.98, 1.14],
    ],
    tr: [0, 0.56, 0.7, 1.0],
    lu: [],
  },
  leap: {
    K: clip(LG, [
      [0.45, { hy: -0.36, hp: 0.25, sp: 0.3, gx: -0.3, gy: 0.9, gz: -0.1, az: -2.5, el: -0.2, two: 1, rz: -0.35, fz: 0.3 }, 'o'],
      [0.62, {}],
      [0.85, W3, 'o'],
      [1.2, { gy: 1.92 }],
      [1.32, S3, 'l'],
      [1.85, {}],
      [2.3, LR],
    ]),
    dur: 2.3,
    hits: [{ t: 1.32, par: 0, cir: 4.4, off: 1.4, dmg: 28, slam: 1, big: 1 }],
    sw: [[1.18, 1.34]],
    tr: [0, 0.6],
    lu: [],
    leap: [0.62, 1.32],
  },
};
/* ---- 균열 파수병: 노란 빛은 막고 붉은 빛은 피하는 법을 몸으로 익히는 첫 상대 ---- */
const GA = {
  sweep: { ...BA.sweep, hits: [{ t: 0.69, par: 1, rng: 3.7, ang: 2.5, dmg: 12, roll: 0.1 }, { t: 1.2, par: 1, rng: 3.7, ang: 2.5, dmg: 12, roll: PI + 0.1 }] },
  slam: { ...BA.slam, hits: [{ t: 0.985, par: 0, cir: 2.7, off: 2.3, dmg: 18, slam: 1, tel: 0.85 }] },
  thrust: { ...BA.thrust, hits: [{ t: 0.82, par: 1, line: 5.4, w: 0.75, dmg: 15, tel: 0.64 }], lu: [[0.74, 0.92, 12]] },
  spin: { ...BA.spin, hits: [{ t: 0.74, par: 0, cir: 3.3, off: 0, dmg: 15, tel: 0.64 }] },
};
/* 적 두 종류: 이름, 몸집, 체력, 공격표, 공격을 고르는 무게 */
const KINDS = {
  guard: {
    name: '균열 파수병', who: 'guard', S: 1.28, hp: 900, atk: GA, rate: 0.94, trail: 0xff8a3a, arc: 0xff9a50, ring: 0xff8a3a, grog: 26,
    pick: (d, a) => (d < 3.9 ? [['sweep', 3], ['slam', 1.7], ['thrust', 1], ['spin', a > 1.6 ? 5 : 0.6]] : d < 6.4 ? [['thrust', 2.4], ['go', 1.4]] : [['go', 1]]),
  },
  lord: {
    name: '검은 기사 카시안', who: 'lord', S: 1.6, hp: 2900, atk: BA, rate: 1, trail: 0xa050ff, arc: 0xa860ff, ring: 0xa050ff, boss: 1, grog: 26,
    pick: (d, a, p2, pc, n) =>
      d < 4.6
        ? [['sweep', 3], ['slam', 1.7], ['thrust', 1.1], ['spin', a > 1.6 ? 6 : 0.7], ['sweep3', p2 ? 2.2 : 0], ['charge', pc ? 0.5 + n * 1.0 : 0.3]]
        : d < 8
          ? [['thrust', 1.7], ['charge', 1.4 + n * 0.8], ['wave', 1.1], ['leap', p2 ? 1.5 : 0.5], ['go', 1.6], ['wave2', p2 ? 1.1 : 0]]
          : [['charge', 3 + n], ['wave', 1.4], ['leap', p2 ? 1.8 : 1.2], ['wave2', p2 ? 1.1 : 0]],
  },
};
const CHW = clip(LG, [[0.35, { hp: 0.26, sp: 0.36, hy: -0.32, sw: -0.3, np: -0.35, gx: -0.36, gy: 1.12, gz: -0.3, az: 0.1, el: 0.1, two: 0, lx: 0.15, ly: 1.15, lz: 0.42, rx: -0.2, rz: -0.55, fx: 0.16, fz: 0.38 }, 'o']]);
const BHIT = clip(LG, [
    [0.05, { sp: -0.18, hw: -0.1, sw: 0.3, np: 0.2, gx: -0.42, gy: 0.95 }, 'o'],
    [0.32, LR],
  ]),
  BSTAG = clip(LG, [
    [0.07, { sp: -0.42, hp: -0.12, sw: -0.5, hw: -0.4, np: 0.2, gx: -0.48, gy: 1.5, gz: -0.1, az: -1.6, el: 0.9, two: 0, lx: 0.5, ly: 1.2, rz: -0.5 }, 'o'],
    [0.55, { hy: -0.14 }],
    [1.0, LR],
  ]);
const BGROG = clip(LG, [
    [0.1, { sp: -0.35, np: 0.3, gx: -0.5, gy: 1.2, az: -1.2, el: 0.4 }, 'o'],
    [0.45, { hw: 0, sw: 0.05, hp: 0.22, sp: 0.55, hy: -0.44, np: 0.5, gx: -0.14, gy: 0.98, gz: 0.52, az: 0.06, el: -1.28, two: 1, rx: -0.2, ry: 0.04, rz: -0.48, fx: 0.2, fz: 0.24 }],
    [9, { sp: 0.6 }],
  ]),
  BROAR = clip(LG, [
    [0.4, { hy: -0.2, sp: 0.45, np: 0.3, gx: -0.3, az: 0.2, el: -0.5 }],
    [0.7, { hy: -0.02, sp: -0.42, np: -0.5, gx: -0.55, gy: 1.2, gz: 0, az: -1.4, el: 0.35, lx: 0.6, ly: 1.2, lz: 0, two: 0 }, 'o'],
    [1.5, {}],
    [2.0, LR],
  ]);
/* ---- 화면 흔들림: 맞는 방향으로 민다 ---- */
const SHK = { p: new V3(), v: new V3(), tr: 0, roll: new Spring(0, 260, 16) };
function shake(dir, a, rough = 0.3) {
  a *= [0, 0.55, 1, 1.4][OPT.shake + (OPT.shake > 0 ? 1 : 0)] ?? 1;
  SHK.v.addScaledVector(dir, a * 26);
  SHK.tr = Math.min(1, SHK.tr + a * rough);
}
const hitstop = (t) => {
    GS.hs = Math.max(GS.hs, t);
  },
  slowmo = (t = SLOWT) => {
    GS.slow = t;
  };
const flash = (c, a, d = 0.25) => {
  const q = new T.Color(c);
  GS.fl = { r: q.r, g: q.g, b: q.b, a, d, t: d };
};
const topY = (p, f, L) => {
  let y = 0;
  for (let i = 0; i <= 8; i++) y = Math.max(y, ground(p.x + (f.x * L * i) / 8, p.z + (f.z * L * i) / 8));
  return Math.min(y, 0.2 + ground(p.x, p.z)) + 0.07;
};
/* ---- 기둥 ---- */
function breakPillar(p, dx, dz, pw = 1) {
  if (!p.on) return;
  p.on = 0;
  p.m.visible = false;
  p.b.visible = true;
  const n = Math.round(34 * (0.6 + 0.4 * dens));
  for (let i = 0; i < n; i++) {
    const y = rnd(0.5, 4.6),
      a = R() * 6.28,
      s = rnd(0.18, 0.5);
    chunk(p.x + Math.sin(a) * 0.35, y, p.z + Math.cos(a) * 0.35, dx * rnd(1, 6) * pw + rnd(-2.6, 2.6), rnd(0.5, 5), dz * rnd(1, 6) * pw + rnd(-2.6, 2.6), s);
  }
  for (let i = 0; i < 5; i++) chunk(p.x + rnd(-0.3, 0.3), 1 + i * 0.8, p.z + rnd(-0.3, 0.3), dx * rnd(1.5, 4) + rnd(-1.6, 1.6), rnd(1, 3), dz * rnd(1.5, 4) + rnd(-1.6, 1.6), rnd(0.95, 1.35), 1);
  const v = new V3(p.x, 0.3, p.z);
  dust(v, 26, 5, 1.6, 1.7, 2.4);
  dust(new V3(p.x, 2.4, p.z), 14, 3, 1.5, 1.4, 1.2);
  fx(RING, v, { s: 4.4, c: 0xffb878, d: 0.45, m: 0.5 });
  snd('stone');
  GS.st.pil = (GS.st.pil || 0) + 1;
}
function onChunkLand(c) {
  dust(c.p, 3, 1.5, 0.7, 0.6);
  if (c.s > 0.9) {
    snd('bstep');
    shake(new V3(0, -1, 0), 0.05);
  }
}
const CV = new V3();
function hitSolid(o, r) {
  for (const p of PIL) {
    const dx = o.x - p.x,
      dz = o.z - p.z,
      d = hyp(dx, dz),
      m = r + (p.on ? PR : 0.52);
    if (d < m) {
      const k = d || 0.01;
      o.x = p.x + (dx / k) * m;
      o.z = p.z + (dz / k) * m;
    }
  }
  const q = hyp(o.x, o.z),
    L = WALL - 0.35 - r;
  if (q > L) {
    o.x *= L / q;
    o.z *= L / q;
  }
}
/* ===== 영웅 ===== */
class Hero {
  constructor(W) {
    this.W = W;
    this.b = new Body(W.id, 1);
    this.b.runP = W.run;
    this.b.onStep = () => {
      if (this.spd > 1.2) {
        snd('step', 1);
        if (this.spd > 4) dust(CV.set(this.p.x, ground(this.p.x, this.p.z), this.p.z), 1, 0.5, 0.45, 0.5, 0.4);
      }
    };
    this.reset();
  }
  reset() {
    this.p = this.b.pos;
    this.p.set(0, 0, -6.2);
    this.b.lp.copy(this.p);
    this.b.ov.set(0, 0, 0);
    this.v = new V3();
    this.b.yaw = this.b.ly = this.yaw = 0;
    this.b.up = 0;
    this.b.loop();
    this.b.idle = this.W.idle;
    this.b.K = null;
    this.b.rate = 1;
    this.b.U.uDis.value = 0;
    this.hp = this.tr = this.W.hp;
    this.sta = this.W.st;
    this.ctr = 0;
    this.staD = 0;
    this.lim = 0;
    this.stk = 0;
    this.st = 'idle';
    this.t = 0;
    this.A = null;
    this.cmb = 0;
    this.cmbT = 0;
    this.buf = null;
    this.inv = 0;
    this.spd = 0;
    this.sk = 0;
    this.chg = 0;
    this.spin = 0;
    this.dcd = 0;
    this.kv = new V3();
  }
  press(k) {
    this.buf = { k, t: BUF };
  }
  /* 어느 쪽을 볼지: 락온이면 보스, 아니면 누른 방향. 가까운 보스는 살짝 붙잡아 준다 */
  aim(soft = 1) {
    const m = GS.mv;
    if (GS.lock && !E.dead) return yawTo(this.p, E.p);
    const y = m.lengthSq() > 0.04 ? Math.atan2(m.x, m.z) : this.yaw;
    if (soft && !E.dead && d2(this.p, E.p) < 5.2) {
      const w = yawTo(this.p, E.p);
      if (Math.abs(wrap(w - y)) < 1.25) return w;
    }
    return y;
  }
  set(s) {
    this.st = s;
    this.t = 0;
    this.b.rate = s === 'atk' ? this.W.spd : 1;
  }
  gainLim(n) {
    this.lim = clamp(this.lim + n, 0, 100);
  }
  gainStk(n) {
    const o = Math.floor(this.stk + 1e-6);
    this.stk = Math.min(3, this.stk + n);
    if (Math.floor(this.stk + 1e-6) > o) snd('ready');
  }
  atk(n) {
    const A = (this.A = this.W.A[n]);
    this.an = n;
    this.set('atk');
    this.ty = this.aim();
    this.b.play(A.K);
    /* 스택은 강공격이나, 패링·완벽한 회피 바로 뒤의 반격에 쓴다 */
    this.cnt = this.stk >= 1 - 1e-6 && !A.limit && !A.exec && (A.hv || this.ctr > 0);
    this.hitOnce = 0;
    this.sw = 0;
    this.kd = 0;
    if (A.inv) this.inv = Math.max(this.inv, A.inv);
  }
  dash() {
    const m = GS.mv,
      back = m.lengthSq() < 0.04;
    const W = this.W;
    this.sta -= W.dc;
    this.staD = 0.55;
    this.dd = back ? this.yaw + PI : Math.atan2(m.x, m.z);
    this.bk = back;
    this.set('dash');
    this.A = null;
    this.chg = 0;
    this.b.play(back ? W.P.back : W.P.dash);
    this.just = 0;
    this.v.copy(fwd(this.dd)).multiplyScalar(back ? W.dv * 0.62 : W.dv);
    snd('dash');
    dust(CV.set(this.p.x, ground(this.p.x, this.p.z), this.p.z), 6, 2.4, 0.7, 0.6);
    this.b.sq.kick(-1.6);
    this.gh = 0;
    GS.st.dash = (GS.st.dash || 0) + 1;
    shake(fwd(this.dd), 0.03, 0);
  }
  can(k) {
    const s = this.st,
      t = this.t,
      A = this.A;
    if (s === 'idle') return 1;
    if (s === 'atk') {
      if (k === 'dash') return t >= A.rec || (t < A.h0 - 0.03 && !A.limit && !A.exec);
      if (k === 'guard') return t >= A.rec + 0.03;
      return t >= A.can;
    }
    if (s === 'dash') return k === 'light' ? t > 0.08 : k === 'dash' ? t > this.W.dt * 0.85 : t > this.W.dt * 0.55;
    if (s === 'charge') return k === 'dash' || k === 'guard';
    if (s === 'guard') return t > 0.04 || k === 'dash';
    if (s === 'parry') return t > 0.06;
    if (s === 'hurt') return (k === 'dash' && t > 0.26) || t > 0.42;
    return 0;
  }
  act() {
    const B = this.buf;
    if (!B) {
      if (IN.la && this.st === 'atk' && this.A.k >= 1 && this.can('light')) this.buf = { k: 'light', t: 0.02 };
      else return;
    }
    const k = this.buf.k;
    if (!this.can(k)) return;
    const was = this.st;
    if (k === 'dash') {
      if (this.sta < 6 || this.dcd > 0) return;
      this.buf = null;
      if (was === 'atk' && this.t >= this.A.rec) GS.st.cancel = (GS.st.cancel || 0) + 1;
      this.dash();
      return;
    }
    this.buf = null;
    if (k === 'light') {
      if (was === 'dash') return this.atk('ds');
      const C = this.W.combo,
        n = this.cmbT > 0 ? this.cmb % C.length : 0;
      this.cmb = n + 1;
      this.cmbT = 1.0;
      this.atk(C[n]);
    } else if (k === 'heavy') {
      if (E.st === 'grog' && !E.dead && d2(this.p, E.p) < 4.4 && E.gt > 0.3) {
        this.ty = this.yaw = yawTo(this.p, E.p);
        return this.atk('ex');
      }
      if (this.sta < 8) return;
      this.set('charge');
      this.A = null;
      this.chg = 0;
      this.rdy = 0;
      this.b.play(this.W.P.charge);
      snd('charge');
    } else if (k === 'guard') {
      this.set('guard');
      this.A = null;
      this.b.play(this.W.P.guard);
      snd('ting', 0.55);
    } else if (k === 'limit') {
      if (this.lim < 100) return;
      this.lim = 0;
      this.atk('lim');
      snd('limit');
      GS.slow = 0.35;
      light(this.b.chestP, 0x7fc8ff, 60, 1.2);
    }
  }
  hurt(o) {
    /* 보스 공격이 닿은 순간 */ if (this.st === 'dead' || GS.over) return 0;
    if (this.st === 'dash' && this.t < this.W.iv) {
      if (!this.just) {
        this.just = 1;
        justDodge();
      }
      return 0;
    }
    if (this.inv > 0) return 0;
    const fy = o.yaw === undefined ? yawTo(this.p, o.from) : o.yaw + PI,
      facing = Math.abs(wrap(fy - this.yaw)) < (GUA[OPT.dif] ?? 1.3) * this.W.ga;
    if (this.st === 'guard' && facing) {
      if (o.par && this.t <= this.W.pw) {
        parry(o);
        return 2;
      }
      if (o.par || !o.slam) {
        this.sta -= this.W.gc;
        this.staD = 0.8;
        this.dmg(o.dmg * this.W.gr);
        this.gainLim(4);
        GS.st.block = (GS.st.block || 0) + 1;
        if (this.hp <= 0) return (die(), 1);
        this.kv.copy(fwd(fy + PI)).multiplyScalar(5);
        hitstop(0.05);
        buzz(22);
        snd('guard');
        const p = this.b.off ? this.b.b.off.getWorldPosition(new V3()) : this.b.root.clone();
        burst(p, 0xffd9a0, 14, 6, { s: 0.04 });
        fx(STAR, p, { s: 0.8, c: 0xffd9a0, d: 0.2 });
        shake(fwd(fy + PI), 0.1);
        if (this.sta <= 0) {
          this.sta = 0;
          this.stun(fy, 6);
          toast('방어가 무너졌다');
        }
        return 1;
      }
    }
    this.dmg(o.dmg);
    GS.st.hurt = (GS.st.hurt || 0) + 1;
    hitstop(0.07);
    buzz(70);
    snd('hurt');
    this.b.U.uFlash.value = 1;
    const c = this.b.chestP;
    burst(c, 0xff6a5a, 18, 6, { s: 0.05 });
    fx(STAR, c, { s: 1.1, c: 0xff5a4a, d: 0.22 });
    shake(fwd(fy + PI), 0.34, 1.1);
    SHK.roll.kick(rnd(-1, 1) > 0 ? 0.9 : -0.9);
    GS.red = 1;
    /* 맞아도 버틴 만큼 힘이 쌓인다 */
    this.gainStk(0.34);
    this.gainLim(8);
    if (this.hp <= 0) return (die(), 1);
    this.stun(fy, o.kb || 7);
    return 1;
  }
  stun(fy, k) {
    this.set('hurt');
    this.A = null;
    this.b.up = 0;
    this.yaw = fy;
    this.b.play(this.W.P.hurt);
    this.kv.copy(fwd(fy + PI)).multiplyScalar(k);
    this.inv = 1.0;
    this.b.sq.kick(-2);
  }
  dmg(d) {
    d *= DIFD[OPT.dif];
    d = Math.min(d, this.hp);
    this.hp -= d;
    GS.st.taken = (GS.st.taken || 0) + d;
    num(this.b.headP, Math.max(1, Math.round(d)), 3);
  }
  step(dt) {
    const b = this.b,
      p = this.p,
      W = this.W;
    this.t += dt * (this.st === 'atk' ? W.spd : 1);
    this.ctr -= dt;
    this.inv = Math.max(0, this.inv - dt);
    this.dcd -= dt;
    if (this.st !== 'atk') this.cmbT -= dt;
    else this.cmbT = 0.32;
    if (this.buf && (this.buf.t -= dt) < -1e-4) this.buf = null;
    this.staD -= dt;
    if (this.staD <= 0) this.sta = Math.min(W.st, this.sta + dt * (this.st === 'guard' ? 14 : 38));
    this.tr = damp(this.tr, this.hp, 3.5, dt);
    if (this.st !== 'dead' && !GS.over) this.act();
    const t = this.t,
      m = GS.mv,
      ml = Math.min(1, m.length());
    let look = 0,
      strafe = 0,
      face = this.yaw,
      ts = 13;
    if (this.st === 'idle' || this.st === 'charge' || this.st === 'guard') {
      const st = this.st,
        near = GS.lock && !E.dead && d2(p, E.p) < 9;
      strafe = st !== 'idle' || (near && ml < 0.99 && 0) || (near ? 1 : 0);
      const mx = (st === 'idle' ? (near ? 4.5 : 5.6) : st === 'charge' ? 1.3 : 1.7) * W.mv,
        vx = m.x * mx,
        vz = m.z * mx,
        sp = hyp(this.v.x, this.v.z);
      /* 뒤로 돌 때: 미끄러지며 멈추고 다시 달린다 */ if (this.sk > 0) {
        this.sk -= dt;
        this.v.multiplyScalar(Math.exp(-11 * dt));
      } else if (st === 'idle' && ml > 0.3 && sp > 3.9 && (this.v.x * m.x + this.v.z * m.z) / (sp * ml) < -0.45) {
        this.sk = 0.15;
        dust(CV.set(p.x, ground(p.x, p.z), p.z), 7, 2, 0.6, 0.6);
        snd('step', 0.7);
        b.sq.kick(-1.4);
      } else {
        const ac = ml > 0.05 ? 26 : 32,
          dx = vx - this.v.x,
          dz = vz - this.v.z,
          dl = hyp(dx, dz),
          k = Math.min(1, (ac * dt) / (dl || 1));
        this.v.x += dx * k;
        this.v.z += dz * k;
      }
      if (st === 'idle') {
        if (near) face = yawTo(p, E.p);
        else if (ml > 0.1 && this.sk <= 0) face = Math.atan2(m.x, m.z);
        ts = near ? 12 : 11;
      } else {
        face = this.aim(0);
        if (st === 'guard' && !GS.lock && ml < 0.1) face = d2(p, E.p) < 6 ? yawTo(p, E.p) : this.yaw;
        ts = 9;
      }
      if (st === 'charge') {
        this.chg = Math.min(1, t / 0.85);
        b.U.uChg.value = this.chg;
        b.M.core.color.copy(b.coreC).multiplyScalar(1 + this.chg * 2.2);
        if (R() < dt * 40 * (0.3 + this.chg)) {
          const q = b.root.clone().lerp(b.tip, R()),
            a = R() * 6.28;
          spark(q.clone().add(CV.set(Math.sin(a) * 0.5, rnd(-0.4, 0.4), Math.cos(a) * 0.5)), CV.set(-Math.sin(a) * 2, 0, -Math.cos(a) * 2), 0x7fc8ff, 0.035, 0.25, 0, 0.2);
        }
        if (this.chg >= 1 && !this.rdy) {
          this.rdy = 1;
          snd('ready');
          fx(STAR, b.tip, { s: 1, c: 0x8fd0ff, d: 0.3 });
          b.U.uFlash.value = 0.4;
        }
        if (!IN.he && t > 0.1) {
          const c = this.chg;
          if (c < 0.28) this.atk('br');
          else {
            this.atk('th');
            this.cl = c;
            this.v.copy(fwd(this.ty)).multiplyScalar(lerp(13, 21, c));
            snd('dash');
            dust(CV.set(p.x, ground(p.x, p.z), p.z), 8, 3, 0.8, 0.6);
          }
          this.sta = Math.max(0, this.sta - W.hc);
          this.staD = 0.6;
          snd('heavy');
          this.chg = 0;
        }
      }
      if (st === 'guard' && !IN.gu && t > 0.22) {
        this.set('idle');
        b.loop();
      }
    } else if (this.st === 'dash') {
      const k = t / W.dt,
        D = this.bk ? W.dv * 0.62 : W.dv;
      const sp = D * (k < 1 ? lerp(1, 0.3, k * k) : 0.3);
      this.v.copy(fwd(this.dd)).multiplyScalar(sp);
      face = this.bk ? this.yaw : this.dd;
      ts = 26;
      if (dens > 0.5 && (this.gh -= dt) <= 0 && t < W.dt * 0.72) {
        ghost(b, this.just ? 0x9fd8ff : W.trail);
        this.gh = 0.06;
      }
      if (t > W.dt + 0.01) {
        this.set('idle');
        this.dcd = 0.02;
        b.loop();
      }
    } else if (this.st === 'atk') {
      const A = this.A;
      face = this.ty;
      ts = t < A.h0 ? 18 : 4;
      let f = 0;
      if (A.lunge && t > A.lunge[0] && t < A.lunge[1]) {
        f = A.lunge[2];
        const w = yawTo(p, E.p),
          d = d2(p, E.p);
        if (!E.dead && Math.abs(wrap(w - this.ty)) < 0.8) f *= clamp((d - W.near) / 1.2, 0, 1.9);
      }
      if (A.thrust) f = t < 0.3 ? lerp(13, 21, this.cl) * (1 - t * 1.2) : 0;
      const tv = fwd(this.ty).multiplyScalar(f);
      this.v.lerp(tv, 1 - Math.exp(-(f ? 30 : 13) * dt));
      if (A.thrust && f && !E.dead && d2(p, E.p) < W.near) this.v.multiplyScalar(0.2);
      if (A.hop) {
        const u = clamp((t - A.hop[0]) / (A.hop[1] - A.hop[0]), 0, 1);
        b.up = Math.sin(u * PI) * A.hop[2];
      }
      if (A.spin) {
        const u = clamp((t - A.spin[0]) / (A.spin[1] - A.spin[0]), 0, 1);
        this.spin = u * 2 * PI;
        if (u >= 1) this.spin = 0;
      }
      const a0 = A.h0 - 0.05;
      if (t >= a0 && !this.sw) {
        this.sw = 1;
        if (!A.thrust) snd(A.hs > 0.05 ? 'heavy' : 'swing', A.k);
        if (!A.thrust && !A.limit && !A.poke) {
          arc(this, A, this.cnt ? 0xffcf70 : W.arc);
          if (A.cross) arc(this, { ...A, roll: PI - A.roll }, this.cnt ? 0xffcf70 : W.arc);
        }
        if (A.poke) {
          const q = p.clone().addScaledVector(fwd(this.ty), A.rng * 0.62);
          q.y = b.g.position.y + 1.15;
          fx(LINE, q, { sx: 0.16, sy: A.rng * 0.46, yaw: this.ty + PI, c: this.cnt ? 0xffcf70 : W.arc, d: 0.2, m: 0.75 });
          fx(STAR, q.addScaledVector(fwd(this.ty), A.rng * 0.4), { s: 0.55, c: W.arc, d: 0.16, m: 0.8 });
        }
        if (A.thrust)
          fx(
            LINE,
            p
              .clone()
              .addScaledVector(fwd(this.ty), 2)
              .setY(ground(p.x, p.z) + 0.08),
            { sx: 0.4, sy: 2.4, yaw: this.ty + PI, c: W.arc, d: 0.3, m: 0.5 },
          );
      }
      if (t >= a0 && t < A.h1 + 0.05) this.trail = 0.03;
      if (A.thrust && dens > 0.5 && t < 0.3 && (this.gh -= dt) <= 0) {
        ghost(b, W.trail);
        this.gh = 0.055;
      }
      if (t >= A.h0 && t - dt * W.spd <= A.h1) this.strike(A);
      if (A.slam && t >= A.h1 && !this.kd) {
        this.kd = 1;
        b.sq.kick(-3.6);
        const q = p.clone().addScaledVector(fwd(this.ty), 1.7);
        q.y = ground(q.x, q.z) + 0.06;
        fx(RING, q, { s: 1.9, c: 0xbfd8ff, d: 0.35 });
        dust(q, 10, 3, 0.8, 0.7);
        for (let i = 0; i < 3; i++) chunk(q.x, q.y + 0.1, q.z, rnd(-2, 2), rnd(2, 4), rnd(-2, 2), rnd(0.08, 0.16));
        shake(CV.set(0, -1, 0).clone(), 0.07);
        snd('crush');
      }
      if (A.limit) {
        const u = clamp(t / 0.85, 0, 1);
        b.M.core.color.copy(b.coreC).multiplyScalar(1 + (t < 1.1 ? u * 4 : Math.max(0, 1.6 - t) * 6));
        if (t < 0.85 && R() < dt * 90) {
          const a = R() * 6.28,
            r = rnd(1.5, 3),
            q = CV.set(p.x + Math.sin(a) * r, rnd(0, 2.5), p.z + Math.cos(a) * r).clone();
          spark(q, b.tip.clone().sub(q).multiplyScalar(1.6), 0x9fd8ff, 0.05, 0.5, 0, 0.1);
        }
        if (t >= A.h1 && !this.hitOnce) {
          this.hitOnce = 1;
          LIMIT[W.id](this);
        }
      }
      if (t >= A.dur) {
        this.set('idle');
        this.A = null;
        b.loop();
      }
    } else if (this.st === 'parry') {
      this.v.multiplyScalar(Math.exp(-12 * dt));
      if (t > 0.34) {
        this.set('idle');
        b.loop();
      }
    } else {
      this.v.multiplyScalar(Math.exp(-9 * dt));
      if (this.st === 'hurt' && t > 0.46) {
        this.set('idle');
        b.loop();
      }
    }
    if (this.st !== 'charge' && !(this.A && this.A.limit)) {
      b.U.uChg.value = damp(b.U.uChg.value, this.stk >= 1 ? 0.3 : 0, 9, dt);
      b.M.core.color.copy(b.coreC).multiplyScalar(1 + Math.floor(this.stk + 1e-6) * 0.55);
      b.U.uChgC.value.setRGB(...(this.stk >= 1 ? [2, 1.1, 0.3] : [0.4, 0.8, 2]));
    }
    if (this.st !== 'atk') {
      b.up = damp(b.up, 0, 16, dt);
      this.spin = 0;
    }
    this.kv.multiplyScalar(Math.exp(-7 * dt));
    p.x += (this.v.x + this.kv.x) * dt;
    p.z += (this.v.z + this.kv.z) * dt;
    const p0x = p.x,
      p0z = p.z;
    if (!E.dead) {
      const dx = p.x - E.p.x,
        dz = p.z - E.p.z,
        d = hyp(dx, dz) || 0.01,
        m0 = 1.12;
      if (d < m0 && !(E.b.up > 0.8)) {
        const k = (m0 - d) / d;
        p.x += dx * k * 0.75;
        p.z += dz * k * 0.75;
        if (E.st !== 'charge') {
          E.p.x -= dx * k * 0.25;
          E.p.z -= dz * k * 0.25;
        }
      }
    }
    for (const c of CH)
      if (c.on && c.big && c.rest) {
        const dx = p.x - c.p.x,
          dz = p.z - c.p.z,
          d = hyp(dx, dz),
          m1 = c.s * 0.42 + 0.3;
        if (d < m1 && d > 0.01) {
          p.x = c.p.x + (dx / d) * m1;
          p.z = c.p.z + (dz / d) * m1;
        }
      }
    hitSolid(p, 0.38);
    if (hyp(p.x - p0x, p.z - p0z) > 0.02 && this.A?.thrust && !this.hitOnce)
      for (const q of PIL)
        if (q.on && d2(p, q) < PR + 0.5) {
          this.hitOnce = 1;
          hurtPillar(q, this.v, 1);
          this.v.set(0, 0, 0);
          hitstop(HS.heavy);
        }
    this.yaw = turn(this.yaw, face, ts, dt) + 0;
    if (ts > 0 && this.st === 'idle') this.yaw = this.yaw + wrap(face - this.yaw) * (1 - Math.exp(-6 * dt));
    b.yaw = this.yaw + this.spin;
    this.spd = hyp(this.v.x, this.v.z);
    b.run = damp(b.run, this.st === 'idle' ? clamp(this.spd / 5, 0, 1) : this.st === 'charge' || this.st === 'guard' ? 0 : 0, 14, dt);
    b.strafe = damp(b.strafe, strafe, 10, dt);
    if (!E.dead && d2(p, E.p) < 11) {
      const w = wrap(yawTo(p, E.p) - b.yaw);
      look = Math.abs(w) < 1.7 ? clamp(w, -0.95, 0.95) : 0;
    }
    b.look = damp(b.look || 0, look, 7, dt);
    this.trail = (this.trail || 0) - dt;
    b.step(dt);
    const L = this.A?.left || 0;
    if (this.trail > 0 && L !== 1) RBH.add(b.root, b.tip);
    if (this.trail > 0 && L && b.off === 'blade') RB2.add(b.root2, b.tip2);
  }
  /* 칼이 지나는 순간 무엇에 닿았나 */
  strike(A) {
    const p = this.p,
      y = this.ty;
    for (const c of CH)
      if (c.on && c.big && !(c.hk > GS.time)) {
        const d = d2(p, c.p);
        if (d < A.rng && Math.abs(wrap(yawTo(p, c.p) - y)) < Math.max(0.9, A.ang / 2)) {
          c.hk = GS.time + 0.4;
          kick(c, y, A.brk || A.slam ? 19 : 14);
        }
      }
    if (this.hitOnce) return;
    if (!E.dead && E.st !== 'intro') {
      const d = d2(p, E.p),
        a = Math.abs(wrap(yawTo(p, E.p) - y));
      if (d < A.rng + 0.55 && (a < A.ang / 2 || d < 1.3) && E.b.up < 1.2) {
        this.hitOnce = 1;
        const W = this.W,
          pw = A.thrust ? this.cl : 0;
        let dm = BASE * (A.hv ? W.hm : W.lm) * lerp(A.m, A.m1 || A.m, pw),
          po = A.poi * (A.thrust ? lerp(0.65, 1.3, pw) : 1),
          k = 0,
          hs = A.hs;
        if (!this.cnt) this.gainStk(A.hv ? W.sg * 1.6 : W.sg);
        else {
          this.stk = Math.max(0, this.stk - 1);
          this.ctr = 0;
          dm *= W.cm;
          po += W.cp;
          k = 2;
          hs = HS.counter;
          GS.st.counter = (GS.st.counter || 0) + 1;
        }
        const cr = E.st === 'grog' || R() < 0.1;
        if (cr) {
          dm *= E.st === 'grog' ? 1.35 : 1.5;
          if (!k) k = 1;
        }
        E.hit(dm * rnd(0.94, 1.06), po, { k, hs, y, A });
        return;
      }
    }
    for (const q of PIL)
      if (q.on && d2(p, q) < A.rng - 0.1 && Math.abs(wrap(yawTo(p, q) - y)) < A.ang / 2 && !this.hitOnce && A.hs > 0.05) {
        this.hitOnce = 1;
        hurtPillar(q, fwd(y), A.brk ? 1 : 0.5);
        hitstop(HS.light);
      }
  }
}
function arc(o, A, c) {
  const p = o.p.clone();
  p.y = o.b.g.position.y + (A.slam ? 1.25 : 1.12);
  const q = new Q4().setFromAxisAngle(_va.set(0, 1, 0), o.ty + PI).multiply(new Q4().setFromAxisAngle(_vb.set(0, 0, 1), A.roll));
  p.addScaledVector(fwd(o.ty), 0.25);
  fx(ARC, p, { s: (A.rng - 0.1) * (o.b.S > 1 ? 1 : 1), c, q, d: A.hs > 0.05 ? 0.34 : 0.26, m: 0.85 });
}
function kick(c, y, sp) {
  const t = E.dead ? null : E.p,
    dir = t && Math.abs(wrap(yawTo(c.p, t) - y)) < 1.1 ? yawTo(c.p, t) : y;
  const d = t ? Math.max(2, d2(c.p, t)) : 6;
  c.rest = 0;
  c.hot = 1;
  c.v.copy(fwd(dir)).multiplyScalar(sp);
  c.v.y = clamp(d * 0.42 + 1.4, 2, 6);
  c.w.set(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9));
  c.p.y += 0.25;
  hitstop(HS.light);
  snd('hit');
  snd('stone');
  burst(c.p, 0xffd9a0, 14, 6);
  dust(c.p, 6, 2, 0.7, 0.6);
  GS.st.kick = (GS.st.kick || 0) + 1;
}
function hurtPillar(q, d, n) {
  const l = hyp(d.x, d.z) || 1;
  q.dx = d.x / l;
  q.dz = d.z / l;
  q.sh.kick(0.5);
  q.hp -= n;
  const v = new V3(q.x - q.dx * PR, 1.2, q.z - q.dz * PR);
  burst(v, 0xffd9a0, 14, 5);
  dust(v, 6, 1.6, 0.7, 0.7);
  snd('guard');
  shake(d.clone().normalize(), 0.1);
  for (let i = 0; i < 4; i++) chunk(v.x, rnd(0.8, 2), v.z, -q.dx * 2 + rnd(-1, 1), rnd(1, 3), -q.dz * 2 + rnd(-1, 1), rnd(0.1, 0.2));
  if (q.hp <= 0) {
    breakPillar(q, q.dx, q.dz);
    shake(d.clone().normalize(), 0.3, 0.8);
  }
}
function parry(o) {
  buzz([18, 30, 40]);
  const h = H,
    b = h.b;
  h.set('parry');
  b.play(h.W.P.parry);
  h.stk = Math.min(3, h.stk + 1);
  h.ctr = 1.3;
  h.gainLim(20);
  h.sta = Math.min(h.W.st, h.sta + 25);
  h.inv = 0.5;
  hitstop(HS.counter);
  slowmo();
  snd('parry');
  GS.st.parry = (GS.st.parry || 0) + 1;
  const p = b.off ? b.b.off.getWorldPosition(new V3()) : b.root.clone().lerp(b.tip, 0.35);
  burst(p, 0xffe2a0, 44, 11, { s: 0.06, t: 0.6 });
  fx(STAR, p, { s: 2.1, c: 0xffd890, d: 0.3, m: 0.5 });
  fx(RING, p, { s: 1.6, c: 0xffe6b0, d: 0.3, bill: 1, m: 0.5 });
  light(p, 0xffd890, 40, 0.35);
  shake(fwd(h.yaw + PI), 0.22, 0.5);
  GS.ab = 1;
  num(b.headP, '패링!', 2);
  if (o.wave) {
    o.wave.ret = 1;
    o.wave.v.multiplyScalar(-1.7);
    o.wave.v.copy(fwd(yawTo(o.wave.p, E.p))).multiplyScalar(19);
    o.wave.hit = 0;
  } else E.parried();
}
function justDodge() {
  const h = H;
  h.stk = Math.min(3, h.stk + 1);
  h.ctr = 1.2;
  h.gainLim(16);
  h.sta = Math.min(h.W.st, h.sta + 20);
  h.inv = Math.max(h.inv, 0.35);
  slowmo();
  snd('just');
  GS.ab = 0.8;
  GS.st.just = (GS.st.just || 0) + 1;
  ghost(h.b, 0xa8e0ff);
  fx(RING, h.b.chestP, { s: 2.2, c: 0x9fd8ff, d: 0.45, bill: 1 });
  num(h.b.headP, '완벽한 회피', 2);
}
/* ---- 리미트: 영웅마다 다른 마무리 ---- */
const LIMIT = {
  sword(h) {
    const y = h.ty,
      f = fwd(y);
    hitstop(HS.counter);
    flash(0xcfe6ff, 0.55, 0.3);
    shake(f, 0.5, 1);
    snd('slam');
    snd('stone');
    GS.st.lim = (GS.st.lim || 0) + 1;
    for (let i = 0; i < 9; i++)
      later(i * 0.035, () => {
        const q = h.p.clone().addScaledVector(f, 1.6 + i * 1.25);
        if (hyp(q.x, q.z) > WALL) return;
        q.y = ground(q.x, q.z);
        fx(PIL_, q.clone().setY(q.y + 2), { sx: 0.9, sy: 2.4, c: 0x5aa8ff, d: 0.5, m: 0.6 });
        fx(RING, q.clone().setY(q.y + 0.06), { s: 2.2, c: 0x7fc0ff, d: 0.4, m: 0.5 });
        burst(q, 0xa8d8ff, 10, 7, { up: 4 });
        dust(q, 4, 2.4, 0.9, 0.8);
        for (let k = 0; k < 2; k++) chunk(q.x, q.y + 0.1, q.z, rnd(-3, 3), rnd(3, 7), rnd(-3, 3), rnd(0.1, 0.3));
        for (const p of PIL) if (p.on && d2(p, q) < 1.3) breakPillar(p, f.x, f.z);
        if (!h.lh && !E.dead && d2(q, E.p) < 2.4) {
          h.lh = 1;
          E.hit(165, 55, { k: 2, hs: HS.counter, y, A: h.W.A.lim });
        }
      });
    h.lh = 0;
    light(h.b.tip, 0x8fd0ff, 120, 0.6);
  },
  /* 쌍검: 적 둘레를 옮겨 다니며 아홉 번 베고, 마지막에 크게 가른다 */
  dual(h) {
    const tg = E,
      on = !E.dead && d2(h.p, E.p) < 8,
      a0 = on ? yawTo(E.p, h.p) : 0;
    GS.st.lim = (GS.st.lim || 0) + 1;
    flash(0xbfffee, 0.4, 0.25);
    snd('just');
    GS.ab = 1;
    const go = (a, r) => {
      ghost(h.b, 0x5ff0d8);
      h.p.set(tg.p.x + Math.sin(a) * r, 0, tg.p.z + Math.cos(a) * r);
      hitSolid(h.p, 0.38);
      h.b.lp.copy(h.p);
      h.ty = h.yaw = yawTo(h.p, tg.p);
      h.v.set(0, 0, 0);
      dust(CV.set(h.p.x, ground(h.p.x, h.p.z), h.p.z), 3, 2, 0.6, 0.5);
    };
    const cut = (i, dm, po, last) => {
      if (h.st !== 'atk' || !h.A?.limit) return;
      const ok = on && E === tg && !tg.dead;
      if (ok) go(a0 + i * 2.25, last ? 1.9 : 1.6);
      snd('swing', 1.3);
      for (const r of last ? [-0.7, PI + 0.7] : [i % 2 ? 0.3 : PI - 0.3]) arc(h, { rng: last ? 4 : 2.6, roll: r, hs: last ? 0.1 : 0 }, last ? 0xe8fff8 : 0x6ff0dc);
      if (ok) tg.hit(dm, po, { k: last ? 2 : 0, hs: last ? HS.counter : 0.03, y: h.ty, A: h.W.A.lim });
      if (last) {
        shake(fwd(h.ty), 0.4, 1);
        snd('slam');
      }
    };
    for (let i = 0; i < 9; i++) later(0.05 + i * 0.12, () => cut(i, 11, 3));
    later(1.32, () => cut(9.4, 75, 24, 1));
  },
  /* 창과 방패: 둘레 전체로 퍼지는 충격파 */
  spear(h) {
    const c = h.p.clone().addScaledVector(fwd(h.ty), 0.7),
      R0 = 6.2;
    c.y = ground(c.x, c.z) + 0.08;
    GS.st.lim = (GS.st.lim || 0) + 1;
    hitstop(HS.counter);
    flash(0xffe6b8, 0.5, 0.3);
    shake(new V3(0, -1, 0), 0.55, 1.1);
    snd('slam');
    snd('parry');
    snd('stone');
    light(c.clone().setY(1.2), 0xffc070, 120, 0.6);
    fx(PIL_, c.clone().setY(c.y + 2.2), { sx: 1.6, sy: 2.8, c: 0xffb050, d: 0.6, m: 0.7 });
    for (let i = 0; i < 3; i++) later(i * 0.09, () => fx(RING, c, { s: R0 * (0.7 + i * 0.2), c: i ? 0xffb050 : 0xfff0d0, d: 0.55, m: 0.8 }));
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * 2 * PI,
        q = new V3(c.x + Math.sin(a) * 2.2, 0, c.z + Math.cos(a) * 2.2);
      if (hyp(q.x, q.z) > WALL) continue;
      q.y = ground(q.x, q.z);
      dust(q, 3, 4, 1, 0.9);
      chunk(q.x, q.y + 0.1, q.z, Math.sin(a) * 5, rnd(3, 7), Math.cos(a) * 5, rnd(0.12, 0.3));
    }
    burst(c, 0xffd090, 40, 11, { up: 3 });
    for (const p of PIL) if (p.on && d2(p, c) < R0) breakPillar(p, (p.x - c.x) / d2(p, c), (p.z - c.z) / d2(p, c));
    if (!E.dead && d2(c, E.p) < R0) {
      const y = yawTo(c, E.p);
      E.hit(135, 85, { k: 2, hs: HS.counter, y, A: h.W.A.lim });
      E.kv.addScaledVector(fwd(y), 6);
    }
    h.sta = h.W.st;
  },
};
/* ===== 적: 파수병과 카시안이 같은 뼈대를 쓰고 KINDS 표만 다르다 ===== */
class Foe {
  constructor(id) {
    this.D = KINDS[id];
    this.b = new Body(this.D.who, this.D.S);
    this.b.idle = LG;
    this.b.runP = LRUN;
    this.b.onStep = () => {
      if (this.spd > 0.6) {
        snd('bstep');
        const q = this.p;
        dust(CV.set(q.x, ground(q.x, q.z), q.z), this.st === 'charge' ? 5 : 1, 1.4, 0.8, 0.7);
        if (this.st === 'charge') shake(CV.set(0, -1, 0).clone(), 0.06);
      }
    };
    this.reset();
  }
  reset() {
    this.p = this.b.pos;
    this.p.set(0, 0, 5.4);
    this.b.lp.copy(this.p);
    this.b.ov.set(0, 0, 0);
    this.v = new V3();
    this.kv = new V3();
    this.yaw = this.b.yaw = this.b.ly = PI;
    this.b.up = 0;
    this.b.loop();
    this.max = this.hp = this.tr = this.D.hp * DIFH[OPT.dif];
    this.drop = 0;
    this.poi = 100;
    this.st = 'intro';
    this.t = 0;
    this.ph = 1;
    this.dead = 0;
    this.cd = 1;
    this.n = 0;
    this.last = '';
    this.sinceC = 0;
    this.spin = 0;
    this.spd = 0;
    this.tel = [];
    this.b.U.uDis.value = 0;
    this.b.U.uFlash.value = 0;
    this.b.U.uChg.value = 0;
    this.b.K = null;
    this.b.cape.m.visible = true;
    this.cir = 1;
  }
  set(s) {
    this.st = s;
    this.t = 0;
  }
  clearTel() {
    this.tel.forEach((e) => e.e.gen === e.g && fxOff(e.e));
    this.tel = [];
  }
  telg(e) {
    this.tel.push({ e, g: e.gen });
    return e;
  }
  start(n) {
    const A = (this.A = this.D.atk[n]);
    this.an = n;
    this.last = n;
    this.set('atk');
    this.b.play(A.K);
    this.hi = 0;
    this.gl = 0;
    this.tl = 0;
    this.sw = 0;
    this.sinceC++;
    if (n === 'leap') {
      const f = H.p.clone(),
        y = yawTo(f, this.p);
      f.addScaledVector(fwd(y), 1.4);
      const r = hyp(f.x, f.z),
        L = WALL - 2;
      if (r > L) {
        f.x *= L / r;
        f.z *= L / r;
      }
      this.l0 = null;
    }
  }
  charge() {
    this.sinceC = 0;
    this.last = 'charge';
    this.set('chw');
    this.b.play(CHW);
    this.sp1 = (this.ph > 1 ? 0.72 : 0.92) * ([1.25, 1, 0.9][OPT.dif] ?? 1);
    snd('charge');
    this.glint(0);
    this.line = this.telg(fx(LINE, this.p, { sx: 1.05, sy: 7, yaw: 0, c: 0xff4a3a, d: this.sp1 + 0.1, m: 0.9 }));
  }
  glint(par) {
    const p = this.b.root.clone().lerp(this.b.tip, 0.7);
    fx(STAR, p, { s: 1.5, c: par ? 0xffe2a0 : 0xff3a30, d: 0.32, m: 1.4 });
    light(p, par ? 0xffd890 : 0xff4030, 30, 0.3);
    snd('ting', par ? 1.1 : 0.62);
  }
  think() {
    const d = d2(this.p, H.p),
      a = Math.abs(wrap(yawTo(this.p, H.p) - this.yaw)),
      p2 = this.ph > 1,
      pc = PIL.some((p) => p.on);
    let L = this.D.pick(d, a, p2, pc, this.sinceC);
    L = L.map(([n, w]) => [n, n === this.last ? w * 0.25 : w]);
    let s = R() * L.reduce((q, l) => q + l[1], 0);
    let n = L[0][0];
    for (const [k, w] of L) {
      s -= w;
      if (s <= 0) {
        n = k;
        break;
      }
    }
    if (n === 'charge') return this.charge();
    if (n === 'go') {
      this.cd = 0.35;
      return;
    }
    this.start(n);
  }
  hit(dm, po, o) {
    if (this.dead) return;
    const b = this.b,
      y = o.y,
      f = fwd(y),
      A = o.A || ATK_SWORD.l1;
    dm = Math.round(dm);
    this.hp -= dm;
    GS.st.dmg = (GS.st.dmg || 0) + dm;
    hitstop(o.hs);
    if (!A.limit && !A.exec) H.gainLim(dm * 0.12);
    b.U.uFlash.value = o.hs > 0.05 ? 1 : 0.72;
    const p = b.chestP.clone().addScaledVector(f, -0.45);
    p.y = clamp(H.b.root.y + 0.25, 0.7, 2.3);
    p.x += rnd(-0.15, 0.15);
    num(p.clone().setY(p.y + 0.55), dm, o.k);
    const big = o.hs > 0.05,
      sv = new V3(A.dir[0] * Math.cos(y) + A.dir[2] * f.x, A.dir[1], -A.dir[0] * Math.sin(y) + A.dir[2] * f.z).normalize();
    shake(sv, big ? 0.2 : 0.085, big ? 0.6 : 0.2);
    const c = o.k === 2 ? 0xffd070 : 0xcfe4ff;
    burst(p, c, big ? 34 : 18, big ? 10 : 7, { dir: sv, f: 1.2, s: 0.055 });
    burst(p, this.D.ring, big ? 12 : 5, 4, { dir: sv, s: 0.06 });
    fx(STAR, p, { s: big ? 1.7 : 1.05, c, d: big ? 0.26 : 0.18, m: 0.42 });
    light(p, c, big ? 26 : 12, 0.2);
    snd(big ? 'crush' : 'hit');
    b.sq.kick(big ? -1.8 : -0.8);
    b.lean[0].kick(-Math.cos(wrap(y - this.yaw)) * (big ? -2.6 : -1.1) * -1);
    b.pad.forEach((s) => s.kick(rnd(-5, 5)));
    this.kv.addScaledVector(f, big ? 4.6 : 1.6);
    if (big) {
      buzz(16);
      GS.ab = Math.max(GS.ab || 0, o.k === 2 ? 0.7 : 0.4);
    }
    if (A.exec) {
      GS.st.exec = (GS.st.exec || 0) + 1;
      flash(0xffffff, 0.28, 0.16);
      fx(RING, p, { s: 4, c: 0xffe0a0, d: 0.5, bill: 1 });
      H.hp = Math.min(H.W.hp, H.hp + H.W.hp * 0.16);
      this.kv.addScaledVector(f, 7);
      this.wake();
      this.b.play(BSTAG);
      this.set('stag');
      this.stT = 1.1;
    }
    if (this.hp <= 0) return this.D.boss ? bossDie() : guardDie();
    if (this.D.boss && this.ph === 1 && this.hp < this.max * 0.5 && this.st !== 'grog') return this.phase2();
    if (this.st !== 'grog' && !A.exec) {
      this.poi -= po;
      if (this.poi <= 0) return this.groggy(3.4);
      if (this.st === 'idle' && (big || R() < 0.5)) {
        this.b.play(BHIT);
        this.b.kt = 0;
        this.hitT = 0.3;
      }
    }
  }
  parried() {
    this.clearTel();
    this.poi -= this.D.grog + (H.W.cp > 10 ? 3 : 0);
    this.kv.addScaledVector(fwd(this.yaw + PI), 5);
    if (this.poi <= 0) return this.groggy(3.4);
    this.set('stag');
    this.stT = 1.0;
    this.b.up = 0;
    this.spin = 0;
    this.b.play(BSTAG);
  }
  groggy(t, wall) {
    this.clearTel();
    this.set('grog');
    this.gt = this.gm = t;
    this.b.up = 0;
    this.spin = 0;
    this.poi = 0;
    this.b.play(BGROG);
    this.b.sq.kick(-3);
    snd('groggy');
    this.v.set(0, 0, 0);
    GS.st.grog = (GS.st.grog || 0) + 1;
    fx(RING, this.b.chestP, { s: 3, c: 0xffb050, d: 0.45, bill: 1, m: 0.5 });
    num(this.b.headP, '그로기', 1);
  }
  wake() {
    this.poi = 100;
    if (this.D.boss && this.ph === 1 && this.hp < this.max * 0.5 && this.hp > 0) return this.phase2();
    this.set('idle');
    this.cd = 0.7;
    this.b.loop();
  }
  phase2() {
    this.ph = 2;
    this.clearTel();
    this.set('roar');
    this.poi = 100;
    this.b.up = 0;
    this.spin = 0;
    this.b.play(BROAR);
    uBolt.value = 1;
    later(0.65, () => {
      if (this.dead) return;
      snd('roar');
      shake(new V3(0, 1, 0), 0.4, 1);
      fx(RING, this.p.clone().setY(0.1), { s: 9, c: 0xa050ff, d: 0.8, m: 1.4 });
      GS.ab = 0.8;
      if (d2(this.p, H.p) < 4.5) H.kv.copy(fwd(yawTo(this.p, H.p))).multiplyScalar(12);
      for (const p of PIL)
        if (!p.on) {
          p.on = 1;
          p.hp = 3;
          p.m.visible = true;
          p.b.visible = false;
          p.gr = 1;
          fx(PIL_, new V3(p.x, 2.3, p.z), { sx: 1.1, sy: 2.6, c: 0x8a4bff, d: 1.2 });
          dust(new V3(p.x, 0, p.z), 10, 2.5, 1.1, 1.2);
        }
      toast('균열의 힘이 깨어났다');
    });
  }
  step(dt) {
    const b = this.b,
      p = this.p;
    if (this.dead) {
      b.rate = 1;
      b.step(dt);
      return;
    }
    this.t += dt;
    const d = d2(p, H.p),
      y = yawTo(p, H.p),
      sp = this.ph > 1 ? [1, 1.05, 1.15][OPT.dif] : 1,
      rt = this.st === 'atk' ? RATE[OPT.dif][this.ph - 1] * this.D.rate : 1;
    if (this.st === 'atk') this.t += dt * (rt - 1);
    b.rate = rt;
    const t = this.t;
    this.tr = damp(this.tr, this.hp, 3.5, dt);
    if (this.st !== 'grog') this.poi = Math.min(100, this.poi + dt * 2.2);
    let vx = 0,
      vz = 0,
      ty = this.yaw,
      tr = 0,
      strafe = 0,
      run = 0;
    b.runP = LRUN;
    b.calm = 1;
    if (this.st === 'intro') {
      if (this.drop) {
        /* 하늘에서 내려와 땅을 울린다 */
        const u = Math.min(1, t / 0.5);
        b.up = 11 * (1 - u * u);
        if (u >= 1 && this.drop === 1) {
          this.drop = 2;
          b.sq.kick(-4);
          const q = p.clone().setY(ground(p.x, p.z) + 0.08);
          fx(RING, q, { s: 7, c: this.D.ring, d: 0.6 });
          fx(PIL_, q.clone().setY(q.y + 2.6), { sx: 1.5, sy: 3.4, c: this.D.ring, d: 0.7, m: 0.7 });
          dust(q, 24, 6, 1.2, 1.1);
          for (let i = 0; i < 10; i++) chunk(q.x, q.y, q.z, rnd(-5, 5), rnd(3, 7), rnd(-5, 5), rnd(0.1, 0.3));
          shake(new V3(0, -1, 0), 0.5, 1.1);
          snd('slam');
          snd('stone');
        }
      }
      if (t > (this.drop ? 1.1 : 0.8)) {
        this.set('roar');
        b.play(BROAR);
        later(0.65, () => {
          snd('roar');
          shake(new V3(0, 1, 0), 0.25, 0.8);
          fx(RING, p.clone().setY(0.26), { s: 7, c: this.D.ring, d: 0.7 });
          if (this.D.boss) uBolt.value = 0.8;
        });
      }
    } else if (this.st === 'roar') {
      tr = 3;
      ty = y;
      if (t > 1.7) {
        this.set('idle');
        this.cd = 0.4;
        b.loop();
      }
    } else if (this.st === 'idle') {
      tr = 5.5;
      ty = y;
      if (this.hitT > 0 && (this.hitT -= dt) <= 0) b.loop();
      this.cd -= dt * sp;
      const f = fwd(y);
      if (d > 4.4) {
        const s = d > 8 ? 4.6 : 2.9;
        vx = f.x * s;
        vz = f.z * s;
        run = s > 4 ? 0.8 : 0.35;
      } else {
        const s = d < 2.4 ? -1.2 : 0;
        if (this.cirT === undefined || (this.cirT -= dt) < 0) {
          this.cir = R() < 0.5 ? 1 : -1;
          this.cirT = rnd(1, 2.4);
        }
        vx = f.x * s + f.z * 1.5 * this.cir;
        vz = f.z * s - f.x * 1.5 * this.cir;
        strafe = 1;
        run = 0.3;
      }
      if (this.cd <= 0 && !GS.over) this.think();
    } else if (this.st === 'atk') {
      const A = this.A,
        T0 = t * 1;
      for (let i = 0; i < A.tr.length; i += 2)
        if (T0 >= A.tr[i] && T0 < A.tr[i + 1]) {
          tr = 6 * sp;
          ty = y;
        }
      for (const [a, c, s] of A.lu)
        if (T0 >= a && T0 < c) {
          const f = fwd(this.yaw),
            k = clamp((d - 1.9) / 1.4, 0, 1.3);
          vx = f.x * s * k;
          vz = f.z * s * k;
        }
      for (const [a, c] of A.sw) if (T0 >= a && T0 <= c) this.trail = 0.03;
      A.sw.forEach(([a], i) => {
        if (T0 >= a && this.sw <= i) {
          this.sw = i + 1;
          snd('heavy');
          const h = A.hits[i];
          if (h && !h.line && !h.wave) arc({ p, b, ty: this.yaw }, { rng: h.cir ? h.cir + 0.4 : h.rng, roll: h.slam ? -PI / 2 : (h.roll ?? 0.05), slam: h.slam, hs: 0.1 }, this.D.arc);
        }
      });
      if (A.leap) {
        const [a, c] = A.leap;
        if (T0 >= a && !this.l0) {
          this.l0 = p.clone();
          const q = H.p.clone().addScaledVector(H.v, 0.28);
          q.addScaledVector(fwd(yawTo(q, p)), 1.5);
          const r = hyp(q.x, q.z),
            L = WALL - 2;
          if (r > L) {
            q.x *= L / r;
            q.z *= L / r;
          }
          hitSolid(q, 0.7);
          this.l1 = q;
          ty = this.yaw = yawTo(p, q);
          const e = q.clone().addScaledVector(fwd(this.yaw), 1.4);
          e.y = Math.max(ground(e.x, e.z), hyp(e.x, e.z) < 7.8 ? 0.2 : 0) + 0.07;
          this.telg(fx(ZONE, e, { s: 4.4, c: 0xff4a3a, d: (c - a) / rt, m: 0.9 }));
          snd('dash');
          dust(p, 14, 4, 1, 0.9);
          this.glint(0);
        }
        if (this.l0 && T0 < c) {
          const u = (T0 - a) / (c - a);
          p.lerpVectors(this.l0, this.l1, sstep(0, 1, u));
          b.up = Math.sin(u * PI) * 3.1;
        } else if (T0 >= c) b.up = 0;
      }
      if (A.spin) {
        const u = clamp((T0 - A.spin[0]) / (A.spin[1] - A.spin[0]), 0, 1);
        this.spin = u < 1 ? u * 2 * PI : 0;
      }
      const h = A.hits[this.hi];
      if (h) {
        if (this.gl <= this.hi && T0 >= h.t - GLT[OPT.dif] * rt) {
          this.gl = this.hi + 1;
          if (!A.leap) this.glint(h.par);
        }
        if (h.tel && this.tl <= this.hi && T0 >= h.t - h.tel) {
          this.tl = this.hi + 1;
          const f = fwd(this.yaw);
          h._e = this.telg(h.line ? fx(LINE, p, { sx: h.w, sy: h.line / 2, yaw: 0, c: 0xffc060, d: h.tel / rt }) : fx(ZONE, p, { s: h.cir, c: 0xff4a3a, d: h.tel / rt, m: 0.9 }));
        }
        if (h._e && h.tel && this.tl > this.hi) this.place(h._e, h);
        if (T0 >= h.t) {
          this.hi++;
          this.land(h);
        }
      }
      if (T0 >= A.dur && this.st === 'atk') {
        this.set('idle');
        this.cd = ((rnd(0.25, 0.85) + (this.an === 'sweep3' || this.an === 'leap' ? 0.4 : 0)) / sp) * [1.5, 1.1, 0.75][OPT.dif];
        b.loop();
      }
    } else if (this.st === 'chw') {
      if (t < this.sp1 - 0.16) {
        tr = 7;
        ty = y;
      }
      const f = fwd(this.yaw),
        e = this.line;
      e.q.position
        .copy(p)
        .addScaledVector(f, 7.2)
        .setY(topY(p, f, 11));
      e.q.quaternion.setFromAxisAngle(_va.set(1, 0, 0), -PI / 2).premultiply(_qa.setFromAxisAngle(_va.set(0, 1, 0), this.yaw + PI));
      b.sq.t = 1;
      if (R() < dt * 30) dust(CV.set(p.x, ground(p.x, p.z), p.z), 1, 2, 0.8, 0.7);
      if (t > this.sp1) {
        this.set('charge');
        this.clearTel();
        b.loop();
        this.dir = this.yaw;
        this.ch = 0;
        this.r0 = hyp(p.x, p.z);
        snd('roar');
        snd('dash');
      }
    } else if (this.st === 'charge') {
      b.runP = LCH;
      run = 1;
      const s = Math.min(15, 6 + t * 30),
        f = fwd(this.yaw);
      this.yaw = turn(this.yaw, y, 0.5, dt);
      ty = this.yaw;
      vx = f.x * s;
      vz = f.z * s;
      if (dens > 0.5 && (this.gh = (this.gh || 0) - dt) <= 0) {
        ghost(b, 0x7a3aff);
        this.gh = 0.08;
      }
      for (const q of PIL)
        if (q.on && d2(p, q) < PR + 1.0 && Math.abs(wrap(yawTo(p, q) - this.yaw)) < 1.3) {
          breakPillar(q, f.x, f.z, 1.4);
          hitstop(HS.heavy);
          shake(f, 0.55, 1.2);
          GS.ab = 1;
          GS.st.lure = (GS.st.lure || 0) + 1;
          this.kv.copy(f).multiplyScalar(-6);
          this.groggy(4.6);
          break;
        }
      if (this.st === 'charge') {
        if (!this.ch && d2(p, H.p) < 1.75) {
          const r = H.hurt({ dmg: 27, par: 0, slam: 1, from: p, kb: 13 });
          if (r) {
            this.ch = 1;
          } else if (H.just) this.ch = 1;
        }
        const r = hyp(p.x, p.z),
          o = p.x * f.x + p.z * f.z > 0;
        if (o && r > (this.r0 < AR - 1.2 ? AR - 0.5 : WALL - 1.3)) {
          shake(f, 0.32, 0.9);
          snd('slam');
          const q = p.clone().addScaledVector(f, 0.9);
          dust(q, 14, 3.5, 1, 1);
          for (let i = 0; i < 8; i++) chunk(q.x, 0.4, q.z, -f.x * 3 + rnd(-2, 2), rnd(2, 5), -f.z * 3 + rnd(-2, 2), rnd(0.12, 0.3));
          this.kv.copy(f).multiplyScalar(-5);
          this.set('stag');
          this.stT = 1.5;
          b.play(BSTAG);
        } else if (t > 1.25) {
          this.set('stag');
          this.stT = 0.7;
          b.play(BSTAG);
          b.kt = 0.3;
        }
      }
    } else if (this.st === 'stag') {
      if (t > this.stT) {
        this.set('idle');
        this.cd = rnd(0.2, 0.6);
        b.loop();
      }
    } else if (this.st === 'grog') {
      this.gt -= dt;
      b.calm = 2.5;
      if (R() < dt * 9) spark(b.headP.clone().add(CV.set(rnd(-0.4, 0.4), 0.3, rnd(-0.4, 0.4))), CV.set(0, 0.6, 0), 0xffc060, 0.05, 0.6, 0, 0.3);
      if (this.gt <= 0) this.wake();
    }
    const L = dt * 14;
    this.v.x += (vx - this.v.x) * Math.min(1, L);
    this.v.z += (vz - this.v.z) * Math.min(1, L);
    this.kv.multiplyScalar(Math.exp(-6 * dt));
    {
      const r = hyp(p.x, p.z),
        o = r > AR - 1.4 ? (this.kv.x * p.x + this.kv.z * p.z) / r : 0;
      if (o > 0) {
        this.kv.x -= (o * p.x) / r;
        this.kv.z -= (o * p.z) / r;
      }
    }
    if (!(this.A?.leap && this.l0 && this.st === 'atk' && b.up > 0)) {
      p.x += (this.v.x + this.kv.x) * dt;
      p.z += (this.v.z + this.kv.z) * dt;
      hitSolid(p, 0.72);
    }
    for (const c of CH)
      if (c.on && c.big && c.rest && d2(c.p, p) < 1 + c.s * 0.4) {
        c.rest = 0;
        const f = fwd(yawTo(p, c.p));
        c.v.set(f.x * (2 + this.spd), 2, f.z * (2 + this.spd));
      }
    if (tr) this.yaw = turn(this.yaw, ty, tr, dt);
    this.spd = hyp(this.v.x, this.v.z);
    b.yaw = this.yaw + this.spin;
    b.run = damp(b.run, this.st === 'idle' || this.st === 'charge' ? run : 0, 9, dt);
    b.strafe = damp(b.strafe, strafe, 8, dt);
    b.look = damp(b.look || 0, this.st === 'grog' ? 0 : clamp(wrap(y - b.yaw), -0.8, 0.8), 6, dt);
    this.trail = (this.trail || 0) - dt;
    b.U.uChg.value = damp(b.U.uChg.value, this.ph > 1 ? 0.28 : 0, 3, dt);
    b.step(dt);
    if (this.trail > 0) RBE.add(b.root, b.tip);
  }
  place(e, h) {
    const f = fwd(this.yaw),
      g = topY(this.p, f, h.line || h.cir + h.off);
    if (h.line) {
      e.q.position
        .copy(this.p)
        .addScaledVector(f, h.line / 2 + 0.3)
        .setY(g);
      e.q.quaternion.setFromAxisAngle(_va.set(1, 0, 0), -PI / 2).premultiply(_qa.setFromAxisAngle(_va.set(0, 1, 0), this.yaw + PI));
    } else e.q.position.copy(this.p).addScaledVector(f, h.off).setY(g);
  }
  land(h) {
    const p = this.p,
      f = fwd(this.yaw),
      o = { dmg: h.dmg, par: h.par, slam: h.slam || !h.par, from: p, kb: h.slam ? 11 : 7 };
    if (h.wave) {
      const q = p.clone().addScaledVector(f, 1.8);
      q.y = ground(q.x, q.z) + 0.95;
      const e = fx(WAVE, q, { s: 1.75, c: 0x9a50ff, d: 1.7, q: new Q4().setFromAxisAngle(_va.set(0, 1, 0), this.yaw + PI).multiply(new Q4().setFromAxisAngle(_vb.set(1, 0, 0), -PI / 2)), m: 1.5 });
      WV.push({ p: q, v: f.clone().multiplyScalar(this.ph > 1 ? 15 : 12.5), e, g: e.gen, dmg: h.dmg, t: 1.65 });
      snd('wave');
      shake(f, 0.08);
      return;
    }
    let hit = 0;
    if (h.cir) {
      const c = p.clone().addScaledVector(f, h.off);
      c.y = ground(c.x, c.z) + 0.08;
      hit = d2(c, H.p) < h.cir + 0.15;
      o.from = c;
      if (h.slam) {
        snd('slam');
        fx(RING, c, { s: h.cir * 1.3, c: this.D.ring, d: 0.5, m: 0.8 });
        fx(PIL_, c.clone().setY(c.y + 1.7), { sx: 1.3, sy: 2, c: this.D.ring, d: 0.4, m: 0.6 });
        dust(c, h.big ? 22 : 14, 5, 1.1, 1);
        burst(c, this.D.ring, 20, 8, { up: 3 });
        for (let i = 0; i < 9; i++) chunk(c.x + rnd(-0.6, 0.6), c.y, c.z + rnd(-0.6, 0.6), rnd(-4, 4), rnd(3, 7), rnd(-4, 4), rnd(0.1, 0.3));
        shake(new V3(0, -1, 0), h.big ? 0.4 : 0.28, 0.9);
        this.b.sq.kick(-2.6);
        light(c.clone().setY(1), this.D.ring, 60, 0.35);
        for (const q of PIL) if (q.on && d2(q, c) < h.cir) hurtPillar(q, CV.set(q.x - c.x, 0, q.z - c.z).clone(), 1);
      }
    } else if (h.line) {
      const dx = H.p.x - p.x,
        dz = H.p.z - p.z,
        a = dx * f.x + dz * f.z,
        s = Math.abs(dx * f.z - dz * f.x);
      hit = a > -0.3 && a < h.line && s < h.w + 0.3;
      shake(f, 0.08);
    } else {
      const d = d2(p, H.p);
      hit = d < h.rng && (Math.abs(wrap(yawTo(p, H.p) - this.yaw)) < h.ang / 2 || d < 1.4);
      shake(CV.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).clone(), 0.05);
    }
    /* 기둥 뒤에 숨으면 칼이 기둥에 막힌다 */ if (hit && !h.cir)
      for (const q of PIL)
        if (q.on && cross2(p, H.p, q, PR * 0.8)) {
          hit = 0;
          hurtPillar(q, f, 1.5);
          hitstop(0.05);
          break;
        }
    if (hit) H.hurt(o);
  }
}
const cross2 = (a, b, c, r) => {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    L = dx * dx + dz * dz || 1,
    u = clamp(((c.x - a.x) * dx + (c.z - a.z) * dz) / L, 0, 1);
  return hyp(a.x + dx * u - c.x, a.z + dz * u - c.z) < r;
};
/* ---- 초승달 검기: 피하거나, 기둥·돌로 막거나, 패링해서 돌려보낸다 ---- */
let WV = [];
function stepWaves(dt) {
  for (const w of WV) {
    w.t -= dt;
    w.p.addScaledVector(w.v, dt);
    w.p.y = damp(w.p.y, ground(w.p.x, w.p.z) + 0.95, 12, dt);
    if (w.e.gen === w.g) {
      w.e.q.position.copy(w.p);
      if (w.ret) {
        w.e.u.c.value.set(0xffd070);
        w.e.q.quaternion.setFromAxisAngle(_va.set(0, 1, 0), Math.atan2(w.v.x, w.v.z) + PI).multiply(_qa.setFromAxisAngle(_vb.set(1, 0, 0), -PI / 2));
      }
    }
    let end = w.t <= 0;
    if (R() < dt * 40) spark(w.p.clone().add(CV.set(rnd(-1, 1), rnd(-0.4, 0.4), rnd(-1, 1))), CV.set(0, 0.5, 0), w.ret ? 0xffd070 : 0xa060ff, 0.05, 0.4, 0, 1);
    if (!end)
      for (const q of PIL)
        if (q.on && d2(q, w.p) < PR + 0.45) {
          end = 1;
          hurtPillar(q, w.v, 1);
          break;
        }
    if (!end)
      for (const c of CH)
        if (c.on && c.big && c.p.y < 1.6 && d2(c.p, w.p) < c.s * 0.5 + 0.5) {
          end = 1;
          c.on = 0;
          for (let i = 0; i < 7; i++) chunk(c.p.x, c.p.y, c.p.z, w.v.x * 0.3 + rnd(-3, 3), rnd(1, 5), w.v.z * 0.3 + rnd(-3, 3), rnd(0.15, 0.35));
          snd('stone');
          dust(c.p, 8, 2.5, 0.8, 0.8);
          break;
        }
    if (hyp(w.p.x, w.p.z) > WALL) end = 1;
    if (!end && !w.ret && !w.hit) {
      const dx = H.p.x - w.p.x,
        dz = H.p.z - w.p.z,
        l = w.v.length(),
        a = (dx * w.v.x + dz * w.v.z) / l,
        s = Math.abs(dx * w.v.z - dz * w.v.x) / l;
      if (Math.abs(a - 0.7) < 0.65 + l * dt && s < 1.45) {
        w.hit = 1;
        const r = H.hurt({ dmg: w.dmg, par: 1, yaw: Math.atan2(w.v.x, w.v.z), from: w.p, wave: w });
        if (r === 1) end = 1;
      }
    }
    if (!end && w.ret && !E.dead && d2(w.p, E.p) < 1.6) {
      end = 1;
      E.hit(70, 30, { k: 2, hs: HS.heavy, y: Math.atan2(w.v.x, w.v.z), A: ATK_SWORD.br });
    }
    if (end) {
      w.dead = 1;
      if (w.e.gen === w.g) fxOff(w.e);
      fx(RING, w.p, { s: 1.6, c: 0x9a50ff, d: 0.3, bill: 1 });
      burst(w.p, 0xa060ff, 14, 5);
    }
  }
  WV = WV.filter((w) => !w.dead);
  /* 날아가는 큰 돌이 보스에 맞으면 */ for (const c of CH)
    if (c.on && c.hot && !E.dead && d2(c.p, E.p) < 1.1 + c.s * 0.4 && c.p.y < 3) {
      c.hot = 0;
      const y = Math.atan2(c.v.x, c.v.z);
      c.on = 0;
      for (let i = 0; i < 7; i++) chunk(c.p.x, c.p.y, c.p.z, -c.v.x * 0.2 + rnd(-3, 3), rnd(1, 5), -c.v.z * 0.2 + rnd(-3, 3), rnd(0.12, 0.32));
      dust(c.p, 8, 2.5, 0.8, 0.8);
      snd('stone');
      E.hit(46, 22, { k: 1, hs: HS.heavy, y, A: ATK_SWORD.br });
      GS.st.rock = (GS.st.rock || 0) + 1;
    }
}
/* ---- 카메라 ---- */
const CAM = { y: 0, p: 0.17, d: 5.6, D: 5.6, t: new V3(), fov: 52, pos: new V3(), mdx: 0, sy: 0.42 };
function camHit(a, b) {
  /* a에서 b까지 가는 길에 기둥이 있으면 그 앞까지만 */ let k = 1;
  const dx = b.x - a.x,
    dz = b.z - a.z,
    A = dx * dx + dz * dz;
  if (A < 1e-4) return 1;
  const cyl = (x, z, r, h) => {
    const ox = a.x - x,
      oz = a.z - z,
      B = ox * dx + oz * dz,
      C = ox * ox + oz * oz - r * r;
    if (C < 0) return;
    const D = B * B - A * C;
    if (D < 0) return;
    const t = (-B - Math.sqrt(D)) / A;
    if (t > 0 && t < k && lerp(a.y, b.y, t) < h) k = t;
  };
  for (const p of PIL) if (p.on) cyl(p.x, p.z, PR + 0.32, 4.9);
  for (const c of COLS) cyl(c[0], c[1], c[2] + 0.25, 7);
  const W = WALL + 0.1,
    C = a.x * a.x + a.z * a.z - W * W,
    B = a.x * dx + a.z * dz;
  if (C < 0) {
    const t = (-B + Math.sqrt(B * B - A * C)) / A;
    if (t < k) k = t;
  }
  return k;
}
function camera(dt, real) {
  const por = cam.aspect < 0.8,
    low = innerHeight < 480;
  if (GS.state === 'TITLE' || GS.state === 'SELECT') {
    const s = GS.state === 'SELECT',
      a = s ? CAM.sy + CAM.mdx - 2.7 : -2.72 + Math.sin(uT.value * 0.12) * 0.18;
    if (s) CAM.sy = damp(CAM.sy ?? 0.4, 0.42 + Math.sin(uT.value * 0.3) * 0.14, 2, real);
    const q = s ? 3.7 : 5.4,
      h = s ? 1.35 : 0.62,
      c = H.p;
    const w = new V3(c.x + Math.sin(a) * q * (por ? 1.25 : 1), ground(c.x, c.z) + h, c.z + Math.cos(a) * q * (por ? 1.25 : 1)),
      rt = new V3(-Math.cos(a), 0, Math.sin(a)),
      l = new V3(c.x, ground(c.x, c.z) + (s ? (por ? 0.55 : 1.0) : por ? 1.5 : 1.75), c.z).addScaledVector(rt, por ? 0 : s ? 0.75 : 0);
    CAM.pos.lerp(w, CAM.snap ? 1 : 1 - Math.exp(-3.2 * real));
    CAM.t.lerp(l, CAM.snap ? 1 : 1 - Math.exp(-3.2 * real));
    CAM.snap = 0;
    cam.position.copy(CAM.pos);
    cam.up.set(0, 1, 0);
    cam.lookAt(CAM.t);
    cam.fov = damp(cam.fov, por ? 50 : 44, 4, real);
    cam.updateProjectionMatrix();
    return;
  }
  const h = H,
    lk = GS.lock && !E.dead;
  if (lk) {
    const d = d2(h.p, E.p),
      w = yawTo(h.p, E.p) + (por ? 0.05 : 0.13);
    if (d > 0.9) CAM.y += wrap(w - CAM.y) * (1 - Math.exp(-(CAM.free > 0 ? 0.4 : 5) * real));
    CAM.p = damp(CAM.p, clamp(0.34 - d * 0.02, 0.16, 0.3), CAM.free > 0 ? 0 : 2.5, real);
  } else if (!(CAM.free > 0) && h.spd > 2 && h.st === 'idle') {
    /* 달리는 쪽으로 천천히 따라 돈다 */ const w = wrap(Math.atan2(h.v.x, h.v.z) - CAM.y);
    if (Math.abs(w) < 2.3) CAM.y += w * (1 - Math.exp(-0.55 * real));
  }
  CAM.free = (CAM.free || 0) - real;
  CAM.p = clamp(CAM.p, -0.12, 1.05);
  const f = fwd(CAM.y),
    rt = new V3(-f.z, 0, f.x),
    sd = por ? 0.25 : lk ? 0.95 : 0.6;
  let D = (por ? 6.6 : low ? 4.6 : 4.8) + (lk ? 0.35 : 0) - (h.st === 'charge' ? h.chg * 0.9 : 0) + (GS.over === 2 ? -1 : 0);
  const tg = _vc
    .copy(h.p)
    .setY(h.b.g.position.y - h.b.up * 0.5 + 1.42)
    .clone();
  tg.addScaledVector(rt, sd);
  if (lk) {
    const m = E.b.chestP;
    tg.lerp(_vd.set(m.x, tg.y + 0.25, m.z), clamp(0.2 - d2(h.p, E.p) * 0.008, 0.06, 0.2));
  }
  tg.addScaledVector(h.v, 0.045);
  CAM.t.lerp(tg, CAM.snap ? 1 : 1 - Math.exp(-(GS.hs > 0 ? 4 : 13) * real));
  const cp = Math.cos(CAM.p),
    dir = new V3(-f.x * cp, Math.sin(CAM.p), -f.z * cp),
    want = CAM.t.clone().addScaledVector(dir, D);
  const k = camHit(CAM.t, want),
    kd = Math.max(0.9, D * k - (k < 1 ? 0.15 : 0));
  CAM.d = CAM.snap ? kd : damp(CAM.d, kd, kd < CAM.d ? 26 : 6, real);
  CAM.pull = kd < D - 0.3;
  CAM.snap = 0;
  const ps = CAM.pos.copy(CAM.t).addScaledVector(dir, CAM.d),
    g = ground(ps.x, ps.z) + 0.35;
  if (ps.y < g) ps.y = g;
  const S = SHK;
  S.v.addScaledVector(S.p, -620 * real);
  S.v.multiplyScalar(Math.exp(-17 * real));
  S.p.addScaledVector(S.v, real);
  S.tr = Math.max(0, S.tr - real * 2.4);
  S.roll.step(real);
  const n = S.tr * S.tr * 0.16,
    tt = performance.now() * 0.001;
  cam.position.copy(ps).add(S.p);
  cam.position.x += Math.sin(tt * 71) * n;
  cam.position.y += Math.sin(tt * 83 + 1) * n;
  cam.up.set(Math.sin(S.roll.x * 0.16 + Math.sin(tt * 47) * n * 0.18) * rt.x, 1, Math.sin(S.roll.x * 0.16) * rt.z).normalize();
  cam.lookAt(_vd.copy(CAM.t).addScaledVector(S.p, 0.35));
  const slow = GS.slow > 0;
  cam.fov = damp(cam.fov, (por ? 64 : 54) + clamp(h.spd / 5.6, 0, 1) * 3 + (h.st === 'dash' || (h.A?.thrust && h.t < 0.35) ? 9 : 0) - (slow ? 6 : 0) - (h.st === 'charge' ? h.chg * 5 : 0), h.st === 'dash' ? 14 : 6, real);
  cam.updateProjectionMatrix();
}
/* ---- 처음, 끝 ---- */
function setFoe(i) {
  E = FOES[i];
  GS.foe = i;
  FOES.forEach((f, k) => f.b.show(k === i));
  RBE.m.material.uniforms.c.value.set(E.D.trail);
}
function reset() {
  LT = [];
  WV.forEach((w) => 0);
  WV = [];
  clearFX();
  resetPillars();
  PIL.forEach((p) => {
    p.gr = 0;
    p.m.position.y = 0;
  });
  H.reset();
  for (const f of FOES) f.reset();
  setFoe(0);
  RBH.L.length = RB2.L.length = RBE.L.length = 0;
  SHK.p.set(0, 0, 0);
  SHK.v.set(0, 0, 0);
  SHK.tr = 0;
  Object.assign(GS, { hs: 0, slow: 0, ts: 1, time: 0, lock: 0, st: {}, over: 0, ab: 0, red: 0, fl: null, heal: 0, gone: null, mv: new V3() });
  TIP.q.length = 0;
  hideTip();
  uHeal.value = 0;
  uBolt.value = 0;
  H.b.still();
  for (const f of FOES) f.b.still();
}
GS.mv = new V3();
function fight() {
  reset();
  GS.lock = 1;
  CAM.y = 0;
  CAM.p = 0.17;
  CAM.d = 5.6;
  CAM.snap = 1;
  mood = 1;
  onFight();
}
function die() {
  GS.over = 1;
  H.set('dead');
  H.b.play(H.W.P.fall);
  GS.slow = 1.2;
  snd('groggy');
  mood = 0;
  H.A = null;
  later(1.7, () => showEnd(0));
}
/* 파수병이 쓰러지면 숨을 고르고, 카시안이 내려온다 */
function guardDie() {
  E.dead = 1;
  E.hp = 0;
  E.clearTel();
  E.b.up = 0;
  E.spin = 0;
  E.b.play(BGROG);
  GS.slow = 0.7;
  hitstop(HS.counter);
  flash(0xffe0c0, 0.35, 0.25);
  snd('groggy');
  fx(RING, E.b.chestP, { s: 4.5, c: 0xffc080, d: 0.6, bill: 1 });
  GS.gone = E.b;
  H.hp = Math.min(H.W.hp, H.hp + H.W.hp * 0.35);
  num(H.b.headP, '숨을 고른다', 2);
  later(1.5, () => toast('하늘이 갈라집니다. 검은 기사 카시안이 내려옵니다', 3));
  later(2.9, () => {
    GS.gone = null;
    setFoe(1);
    const r = hyp(H.p.x, H.p.z) || 1,
      k = r > 1 ? -4.6 / r : 1;
    E.p.set(r > 1 ? H.p.x * k : 0, 0, r > 1 ? H.p.z * k : 5);
    hitSolid(E.p, 0.9);
    E.b.lp.copy(E.p);
    E.yaw = E.b.yaw = E.b.ly = yawTo(E.p, H.p);
    E.b.up = 11;
    E.drop = 1;
    E.b.still();
    E.set('intro');
    mood = 2;
    GS.lock = 1;
  });
}
function bossDie() {
  clearTips();
  E.dead = 1;
  E.hp = 0;
  E.clearTel();
  GS.over = 2;
  GS.slow = 1.6;
  hitstop(0.18);
  flash(0xffffff, 0.7, 0.4);
  snd('groggy');
  snd('roar');
  E.b.up = 0;
  E.b.play(BGROG);
  WV.forEach((w) => (w.t = 0));
  mood = 0;
  H.inv = 99;
  H.stk = 0;
  shake(new V3(0, 1, 0), 0.4, 1);
  fx(RING, E.b.chestP, { s: 7, c: 0xffe0a0, d: 0.9, bill: 1 });
  later(1.1, () => {
    GS.heal = 1;
    snd('win');
    fx(PIL_, new V3(E.p.x, 3.4, E.p.z), { sx: 1.6, sy: 4, c: 0xffd890, d: 3, m: 1.2 });
    H.set('win');
    H.b.play(H.W.P.win);
  });
  later(4.6, () => showEnd(1));
}
/* ---- 한 걸음 ---- */
function sim(dt) {
  GS.time += dt;
  for (let i = 0; i < LT.length; i++)
    if ((LT[i].t -= dt) <= 0) {
      const f = LT[i].f;
      LT.splice(i--, 1);
      f();
    }
  H.step(dt);
  E.step(dt);
  stepWaves(dt);
  stepChunks(dt);
  for (const p of PIL)
    if (p.gr > 0) {
      p.gr = Math.max(0, p.gr - dt * 1.4);
      p.m.position.y = -4.7 * p.gr * p.gr;
    }
  RBH.step(dt);
  RB2.step(dt);
  RBE.step(dt);
}
function frame(real) {
  uT.value += real * (GS.hs > 0 ? 0.1 : GS.ts);
  uBolt.value = Math.max(0, uBolt.value - real * 2.2);
  if (uBolt.value === 0 && GS.state !== 'PAUSED' && !GS.over && R() < real * 0.05) uBolt.value = 0.8;
  if (GS.state === 'PLAYING') {
    let dt = real;
    if (GS.hs > 0) {
      const u = Math.min(GS.hs, dt);
      GS.hs -= u;
      dt -= u;
      if (GS.hs < 1e-5) GS.hs = 0;
    }
    if (GS.slow > 0) {
      GS.slow -= real;
      GS.ts = SLOWK;
      if (GS.slow <= 0) GS.slow = 0;
    } else GS.ts = Math.min(1, GS.ts + real * 5);
    dt *= GS.ts;
    if (dt > 0) {
      const n = Math.max(1, Math.ceil(dt / 0.024));
      for (let i = 0; i < n; i++) {
        if (GS.state !== 'PLAYING') break;
        sim(dt / n);
      }
    }
    stepFX(dt, real, H.p);
    for (const b of [H.b, E.b]) b.U.uFlash.value = Math.min(0.85, Math.max(0, b.U.uFlash.value - real * (GS.hs > 0 ? 3 : 11)));
    if (GS.gone) {
      const U = GS.gone.U.uDis;
      U.value = Math.min(1.05, U.value + real * 0.42);
      if (R() < real * 50 && U.value < 0.9) spark(GS.gone.chestP.clone().add(CV.set(rnd(-0.5, 0.5), rnd(-1, 0.6), rnd(-0.5, 0.5))), CV.set(rnd(-0.3, 0.3), rnd(0.8, 2), rnd(-0.3, 0.3)), 0xffa050, 0.06, 1.2, 0, 0.2);
      if (U.value > 1) GS.gone.show(false);
    }
    if (GS.heal) {
      uHeal.value = Math.min(1, uHeal.value + real * 0.4);
      E.b.U.uDis.value = Math.min(1.05, E.b.U.uDis.value + real * 0.33);
      if (R() < real * 60 && E.b.U.uDis.value < 0.9)
        spark(E.b.chestP.clone().add(CV.set(rnd(-0.6, 0.6), rnd(-1.2, 0.8), rnd(-0.6, 0.6))), CV.set(rnd(-0.3, 0.3), rnd(0.8, 2), rnd(-0.3, 0.3)), 0xffd890, 0.06, 1.4, 0, 0.2);
      if (E.b.U.uDis.value > 1) E.b.cape.m.visible = false;
    }
  } else if (GS.state === 'TITLE' || GS.state === 'SELECT' || GS.state === 'END') {
    if (GS.state !== 'END') H.b.step(real);
    stepFX(real, real, H.p);
  }
  camera(0, real);
  sunFit(
    _va
      .copy(H.p)
      .lerp(E.p, GS.state === 'PLAYING' ? 0.35 : 0)
      .setY(0)
      .clone(),
  );
  const F = finalP.uniforms;
  F.t.value = uT.value;
  GS.ab = Math.max(0, (GS.ab || 0) - real * 3);
  GS.red = Math.max(0, (GS.red || 0) - real * 2.2);
  F.ab.value = GS.ab;
  F.dr.value.set(0.3, 0);
  F.vig.value = damp(F.vig.value, GS.slow > 0 && !GS.over ? 1 : 0, 9, real);
  const fl = GS.fl;
  if (fl && fl.t > 0) {
    fl.t -= real;
    F.fl.value.set(fl.r, fl.g, fl.b, fl.a * Math.max(0, fl.t / fl.d));
  } else F.fl.value.set(0.75, 0.04, 0.05, GS.red * 0.28);
  if (!renderer.shadowMap.autoUpdate) renderer.shadowMap.needsUpdate = (GS.fr = (GS.fr || 0) + 1) % 2 === 0;
  composer.render();
}

/* ===== 7. 상태 흐름 ===== TITLE → SELECT → PLAYING ⇄ PAUSED → END, 그리고 어디서든 LOST */
const FLOW = {
  LOAD: ['TITLE'],
  TITLE: ['SELECT'],
  SELECT: ['TITLE', 'PLAYING'],
  PLAYING: ['PAUSED', 'END'],
  PAUSED: ['PLAYING', 'TITLE'],
  END: ['PLAYING', 'SELECT', 'TITLE'],
};
const show = (id, v) => $(id).classList.toggle('on', !!v);
let panel = 0; /* 처음 화면에서 연 설정 창 */
function go(next) {
  if (!FLOW[GS.state]?.includes(next) || (lost && next === 'PLAYING')) return false; /* 그래픽이 끊긴 동안에는 싸움을 시작하거나 잇지 않는다 */
  GS.state = next;
  if (next === 'PAUSED') {
    cancelAnimationFrame(raf);
    raf = 0;
  }
  awake(next === 'PLAYING');
  vol(); /* 멈추면 울리던 소리도 함께 멈춘다 */
  panel = 0;
  drop();
  show('#title', next === 'TITLE');
  show('#select', next === 'SELECT');
  show('#hud', next === 'PLAYING' || next === 'PAUSED');
  show('#menu', next === 'PAUSED');
  show('#end', next === 'END');
  if (next === 'PAUSED') openPanel('잠시 멈춤', 1);
  wake();
  return true;
}

/* ---- 휴대폰: 싸우는 동안 화면이 꺼지지 않게 하고, 전체 화면으로 연다 ---- */
let wakeL = null;
async function awake(on) {
  try {
    if (on && !wakeL && navigator.wakeLock) {
      wakeL = await navigator.wakeLock.request('screen');
      wakeL.addEventListener('release', () => (wakeL = null));
    } else if (!on && wakeL) await wakeL.release();
  } catch (_) {
    wakeL = null;
  }
}
function fullOn() {
  const d = document.documentElement;
  if (!OPT.full || !touch || document.fullscreenElement) return;
  try {
    d.requestFullscreen?.({ navigationUI: 'hide' })?.catch(() => {});
  } catch (_) {}
}
document.addEventListener('fullscreenchange', () => {
  /* 뒤로 밀어 전체 화면이 풀리면 싸움을 멈춰 둔다 */
  if (!document.fullscreenElement && playing()) pause();
});
for (const n of ['gesturestart', 'dblclick']) document.addEventListener(n, (e) => e.preventDefault(), { passive: false });

/* ---- 안내 글: 싸움이 흐를 때만 시간이 간다 ---- */
const TIP = { t: 0, q: [] };
const hideTip = () => {
    TIP.t = 0;
    $('#tip').classList.remove('on');
  },
  clearTips = () => {
    TIP.q.length = 0;
    hideTip();
  };
function toast(t, s = 2.2) {
  const e = $('#tip');
  e.textContent = t;
  e.classList.add('on');
  TIP.t = s;
}
function stepTips(real) {
  if (TIP.t > 0 && (TIP.t -= real) <= 0) hideTip();
  for (let i = TIP.q.length; i--; ) if ((TIP.q[i].t -= real) <= 0) toast(TIP.q.splice(i, 1)[0].s, 4);
}

/* ===== 8. 입력 ===== 자판, 마우스, 손가락이 같은 곳(IN, H.press)으로 모인다. 동시에 써도 된다 */
const keys = {},
  stick = { id: null, x: 0, y: 0 },
  MS = { L: null, R: null, look: null },
  V = $('#view');
let touch = matchMedia('(pointer:coarse)').matches;
/* 터치 단추: 자동이면 손가락을 한 번이라도 쓰면 나타나고, 그 뒤로 사라지지 않는다 */
const padOn = () => (OPT.pad === 1 ? true : OPT.pad === 2 ? false : touch),
  showPad = () => document.body.classList.toggle('touch', padOn());
const playing = () => GS.state === 'PLAYING' && !GS.over && !lost;
const act = (k, who, on) => {
  IN.hold(k, who, on);
  if (on && playing()) H.press(k);
};
/* 손을 떼면 막대가 제자리로 돌아간다 */
const restStick = () => {
  const s = $('#stick');
  s.classList.remove('on');
  s.style.left = s.style.top = s.style.bottom = s.firstElementChild.style.transform = '';
};
const drop = () => {
  for (const k in keys) keys[k] = 0;
  IN.clear();
  stick.id = null;
  stick.x = stick.y = 0;
  restStick();
  MS.L = MS.R = MS.look = null;
  document.querySelectorAll('#btns .dn').forEach((b) => b.classList.remove('dn'));
};
function lockon() {
  GS.lock = GS.lock ? 0 : 1;
  snd('ui');
  if (!GS.lock) CAM.p = Math.max(CAM.p, 0.15);
}
/* ---- 자판 ---- */
const MOVE = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r' },
  ACTK = { KeyJ: 'light', KeyK: 'heavy', Space: 'dash', ShiftLeft: 'guard', ShiftRight: 'guard', KeyE: 'guard', KeyR: 'limit' };
addEventListener('keydown', (e) => {
  const inPanel = e.target instanceof HTMLInputElement;
  if (!inPanel && (e.code === 'Tab' ? GS.state === 'PLAYING' : e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (panel) closePanel();
    else if (GS.state === 'PLAYING') pause();
    else if (GS.state === 'PAUSED') resume();
    else if (GS.state === 'SELECT') go('TITLE');
    return;
  }
  if (GS.state === 'SELECT' && (MOVE[e.code] === 'u' || MOVE[e.code] === 'd')) return pickHero((HSEL + (MOVE[e.code] === 'd' ? 1 : HEROES.length - 1)) % HEROES.length);
  if (!playing()) {
    const f = document.activeElement;
    if (e.code === 'Space' && f?.tagName === 'BUTTON') return f.click();
    if ((e.code === 'Enter' && f?.tagName !== 'BUTTON') || e.code === 'Space') {
      if (GS.state === 'TITLE' && !panel) openSelect();
      else if (GS.state === 'SELECT') begin();
    }
    return;
  }
  if (MOVE[e.code]) keys[e.code] = 1;
  else if (ACTK[e.code]) act(ACTK[e.code], e.code, 1);
  else if (e.code === 'Tab') lockon();
});
addEventListener('keyup', (e) => {
  if (MOVE[e.code]) keys[e.code] = 0;
  if (ACTK[e.code]) IN.hold(ACTK[e.code], e.code, 0);
});
addEventListener('blur', () => {
  drop();
  if (playing()) pause();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    drop();
    if (playing()) pause();
    if (AC && AC.state === 'running') AC.suspend().catch(() => {});
  } else {
    prev = performance.now();
    if (AC && AC.state !== 'running') AC.resume().catch(() => {});
  }
});
addEventListener('contextmenu', (e) => e.preventDefault());
/* ---- 마우스와 손가락 ---- 짧게 누르면 공격, 끌면 시점 */
const lookBy = (dx, dy, k) => {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
  CAM.y -= dx * k * OPT.sens;
  CAM.p += dy * k * 0.62 * OPT.sens;
  CAM.free = 1.1;
};
function onFoe(x, y) {
  if (E.dead) return false;
  const q = E.b.chestP.clone().project(cam);
  if (q.z > 1) return false;
  const px = (q.x * 0.5 + 0.5) * innerWidth,
    py = (-q.y * 0.5 + 0.5) * innerHeight,
    r = (innerHeight * 0.9) / Math.max(2, cam.position.distanceTo(E.b.chestP));
  return hyp(x - px, (y - py) * 0.6) < r;
}
const clickL = (l) => {
  l.f = 1;
  if (!GS.lock && onFoe(l.sx, l.sy)) lockon();
  act('light', 'mouse', 1);
};
/* 마우스 단추 하나하나. 두 단추를 함께 쓰면 브라우저는 둘째 단추를 pointerdown이 아니라 pointermove로 알려 준다 */
const mDown = (e) => {
    if (e.button === 0) MS.L = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), m: 0, f: 0 };
    else if (e.button === 2) {
      MS.R = 1;
      act('heavy', 'mouse', 1);
    } else if (e.button === 1) lockon();
  },
  mUp = (n) => {
    if (n === 0 && MS.L) {
      const l = MS.L;
      MS.L = null;
      if (!l.m && !l.f && playing()) clickL(l);
      IN.hold('light', 'mouse', 0);
    }
    if (n === 2) {
      IN.hold('heavy', 'mouse', 0);
      MS.R = null;
    }
  };
V.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  document.activeElement?.blur?.();
  if (e.pointerType !== 'mouse' && !touch) {
    touch = true;
    showPad();
  }
  if (GS.state === 'SELECT') {
    MS.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
    return;
  }
  if (!playing()) return;
  if (e.pointerType !== 'mouse') {
    if (e.clientX < innerWidth * 0.46 && stick.id === null) {
      stick.id = e.pointerId;
      stick.ox = e.clientX;
      stick.oy = e.clientY;
      const s = $('#stick');
      s.style.left = e.clientX + 'px';
      s.style.top = e.clientY + 'px';
      s.style.bottom = 'auto';
      s.classList.add('on');
      s.firstElementChild.style.transform = '';
    } else MS.look = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() };
    return;
  }
  mDown(e);
});
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse' && e.button >= 0) {
    if (!(e.buttons & [1, 4, 2][e.button])) mUp(e.button);
    else if (e.target === V && playing()) mDown(e);
    return;
  }
  /* 창 밖에서 단추를 뗀 경우 */
  if (e.pointerType === 'mouse' && !e.buttons && (MS.L || MS.R)) {
    MS.L = MS.R = null;
    IN.hold('heavy', 'mouse', 0);
    IN.hold('light', 'mouse', 0);
  }
  if (e.pointerId === stick.id) {
    const dx = e.clientX - stick.ox,
      dy = e.clientY - stick.oy,
      l = hyp(dx, dy) || 1,
      k = Math.min(1, l / 46);
    stick.x = l < 7 ? 0 : (dx / l) * k;
    stick.y = l < 7 ? 0 : (-dy / l) * k;
    $('#stick').firstElementChild.style.transform = `translate(${(dx / l) * Math.min(l, 42)}px,${(dy / l) * Math.min(l, 42)}px)`;
    return;
  }
  const q = MS.look;
  if (q && q.id === e.pointerId) {
    if (GS.state === 'SELECT') CAM.mdx -= (e.clientX - q.x) * 0.008;
    else lookBy(e.clientX - q.x, e.clientY - q.y, 0.0062);
    q.x = e.clientX;
    q.y = e.clientY;
    return;
  }
  if (e.pointerType !== 'mouse' || !playing()) return;
  const l = MS.L;
  if (l) {
    if (!l.m && !l.f && hyp(e.clientX - l.sx, e.clientY - l.sy) > 7) l.m = 1;
    if (l.m || l.f) lookBy(e.clientX - l.x, e.clientY - l.y, 0.0046);
    l.x = e.clientX;
    l.y = e.clientY;
  } else if (MS.R) lookBy(e.movementX, e.movementY, 0.0032);
});
const up = (e) => {
  if (e.pointerId === stick.id) {
    stick.id = null;
    stick.x = stick.y = 0;
    restStick();
    return;
  }
  const q = MS.look;
  if (q && q.id === e.pointerId) {
    if (playing() && q.t && performance.now() - q.t < 260 && hyp(e.clientX - q.sx, e.clientY - q.sy) < 10 && onFoe(e.clientX, e.clientY)) lockon();
    MS.look = null;
    return;
  }
  if (e.pointerType !== 'mouse') return;
  mUp(e.button);
};
addEventListener('pointerup', up);
addEventListener('pointercancel', up);
V.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
/* ---- 화면 단추 ---- */
for (const [id, k] of [
  ['#bA', 'light'],
  ['#bK', 'heavy'],
  ['#bD', 'dash'],
  ['#bG', 'guard'],
  ['#bR', 'limit'],
  ['#bL', null],
]) {
  const b = $(id),
    off = () => {
      b.classList.remove('dn');
      b._p = null;
      if (k) IN.hold(k, id, 0);
    };
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      b.setPointerCapture(e.pointerId);
    } catch (_) {}
    if (!playing()) return;
    b.classList.add('dn');
    b._p = { id: e.pointerId, x: e.clientX, y: e.clientY, m: 0 };
    k ? act(k, id, 1) : lockon();
  });
  /* 단추를 누른 채 밀면 시점이 돈다. 오른손을 떼지 않아도 된다 */
  b.addEventListener('pointermove', (e) => {
    const q = b._p;
    if (!q || q.id !== e.pointerId || !playing()) return;
    if (!q.m && hyp(e.clientX - q.x, e.clientY - q.y) < 16) return;
    if (q.m) lookBy(e.clientX - q.x, e.clientY - q.y, 0.0062);
    q.m = 1;
    q.x = e.clientX;
    q.y = e.clientY;
  });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'])
    b.addEventListener(n, (e) => {
      e.stopPropagation();
      off();
    });
}
/* 매 장면마다: 세 입력을 더해 하나의 움직임으로 만든다 */
function pollInput() {
  if (MS.L && !MS.L.m && !MS.L.f && performance.now() - MS.L.t > 110 && playing()) clickL(MS.L);
  const on = (d) => Object.keys(MOVE).some((c) => MOVE[c] === d && keys[c]);
  let x = (on('r') ? 1 : 0) - (on('l') ? 1 : 0) + stick.x,
    y = (on('u') ? 1 : 0) - (on('d') ? 1 : 0) + stick.y;
  const l = hyp(x, y);
  if (l > 1) {
    x /= l;
    y /= l;
  }
  if (GS.over) x = y = 0;
  const f = fwd(CAM.y);
  GS.mv.set(f.x * y - f.z * x, 0, f.z * y + f.x * x);
}

/* ===== 9. 화면 표시 ===== */
const cls = (e, c, v) => {
    const k = '$' + c;
    if (e[k] !== !!v) {
      e[k] = !!v;
      e.classList.toggle(c, !!v);
    }
  },
  scx = (e, v) => {
    v = Math.round(clamp(v, 0, 1) * 1000) / 1000;
    if (e._s !== v) {
      e._s = v;
      e.style.transform = `scaleX(${v})`;
    }
  };
const OV = $('#over'),
  oc = OV.getContext('2d'),
  pj = new V3();
let oW = 0,
  oH = 0,
  oR = 1;
const VT = { hp: $('#hp i'), tr: $('#hp u'), st: $('#st i'), sb: $('#st'), li: $('#li i'), lb: $('#li'), k: [...$('#stk').children], bR: $('#bR'), bL: $('#bL') };
const NCOL = [
  ['#ffffff', 25],
  ['#ffd45e', 38],
  ['#8fe0ff', 40],
  ['#ff7a6a', 27],
];
const proj = (p) => {
  pj.copy(p).project(cam);
  return pj.z < 1 ? [(pj.x * 0.5 + 0.5) * oW, (-pj.y * 0.5 + 0.5) * oH] : null;
};
const label = (t, x, y, px, col, sm) => {
  oc.font = `800 ${px * sm}px "Malgun Gothic",sans-serif`;
  oc.textAlign = 'center';
  oc.lineJoin = 'round';
  oc.lineWidth = 4;
  oc.strokeStyle = 'rgba(10,6,20,.8)';
  oc.strokeText(t, x, y);
  oc.fillStyle = col;
  oc.fillText(t, x, y);
};
/* 적 표시: 안쪽 고리는 체력, 바깥 고리는 자세(그로기면 남은 시간), 가운데 흰 마름모는 락온 */
function overlay(dt) {
  oc.setTransform(oR, 0, 0, oR, 0, 0);
  oc.clearRect(0, 0, oW, oH);
  if (GS.state !== 'PLAYING' && GS.state !== 'PAUSED') return;
  const sm = clamp(Math.min(oH / 760, oW / 560), 0.66, 1.1);
  if (!E.dead && E.st !== 'intro') {
    const q = proj(CV.copy(E.b.chestP));
    if (q) {
      const x = clamp(q[0], 40, oW - 40),
        y = clamp(q[1], 60, oH - 60),
        r = 19 * sm,
        L = GS.lock,
        ar = (k, r, w, c) => {
          oc.beginPath();
          oc.arc(x, y, r, -PI / 2, -PI / 2 + 2 * PI * clamp(k, 0, 1));
          oc.lineWidth = w;
          oc.strokeStyle = c;
          oc.stroke();
        };
      oc.lineCap = 'butt';
      oc.globalAlpha = L ? 1 : 0.5;
      ar(1, r, 5 * sm, 'rgba(10,6,20,.6)');
      ar(E.tr / E.max, r, 4 * sm, '#ffe2bd');
      ar(E.hp / E.max, r, 4 * sm, E.ph > 1 ? '#c063ff' : '#ff4f5e');
      if (E.st === 'grog') ar(E.gt / E.gm, r + 6 * sm, 2.5 * sm, '#ffc94f');
      else ar(E.poi / 100, r + 6 * sm, 2 * sm, 'rgba(255,226,160,.8)');
      if (L) {
        oc.save();
        oc.translate(x, y);
        oc.rotate(PI / 4);
        const k = 4.2 * sm;
        oc.fillStyle = '#fff';
        oc.fillRect(-k, -k, k * 2, k * 2);
        oc.restore();
      }
      oc.globalAlpha = 1;
      if (E.st === 'grog' && E.gt > 0.3 && d2(H.p, E.p) < 4.4 && H.st !== 'atk') label(padOn() ? '강공격으로 처형' : 'K 처형', x, y + 48 * sm, 17, '#ffdf8a', sm);
    }
  }
  if (H.ctr > 0 && H.stk >= 1 && H.st !== 'dead') {
    const q = proj(CV.copy(H.b.headP).setY(H.b.headP.y + 0.35));
    if (q) label('반격', q[0], q[1], 16, '#ffd98a', sm);
  }
  if (H.st === 'charge') {
    const q = proj(CV.copy(H.p).setY(H.b.g.position.y + 0.9));
    if (q) {
      oc.lineWidth = 4;
      oc.beginPath();
      oc.arc(q[0], q[1], 60 * sm, -PI / 2, -PI / 2 + 2 * PI * H.chg);
      oc.strokeStyle = H.chg >= 1 ? '#dff3ff' : 'rgba(130,200,255,.75)';
      oc.stroke();
    }
  }
  for (const n of NUM) {
    n.t += dt;
    n.vy -= 5.2 * dt;
    n.x += n.vx * dt;
    n.y += n.vy * dt * 0.5;
    const u = n.t / n.d;
    if (u >= 1) continue;
    const q = proj(CV.set(n.x, n.y, n.z));
    if (!q) continue;
    const [c, s] = NCOL[n.k],
      word = typeof n.txt === 'string',
      k = (u < 0.1 ? 1.9 - u * 9 : 1) * sm * (word ? 0.62 : 1);
    oc.globalAlpha = Math.min(1, (1 - u) * 3);
    oc.font = `italic 900 ${s * k}px "Arial Black","Malgun Gothic",sans-serif`;
    oc.textAlign = 'center';
    oc.lineJoin = 'round';
    oc.lineWidth = 5 * sm;
    oc.strokeStyle = n.k === 1 ? '#5a1408' : n.k === 2 ? '#0c2c5a' : 'rgba(14,8,26,.85)';
    const hw = Math.min(oW / 2, oc.measureText(n.txt).width / 2 + 8),
      x = clamp(q[0], hw, oW - hw),
      y = clamp(q[1], 40, oH - 20);
    oc.strokeText(n.txt, x, y);
    oc.fillStyle = c;
    oc.fillText(n.txt, x, y);
  }
  oc.globalAlpha = 1;
  for (let i = NUM.length; i--; ) if (NUM[i].t >= NUM[i].d) NUM.splice(i, 1);
}
let fpsA = 0,
  fpsN = 0,
  dbgT = 0,
  fps = 60;
function hud(real) {
  fpsA += real;
  fpsN++;
  if (fpsA > 0.5) {
    fps = fpsN / fpsA;
    fpsA = fpsN = 0;
    auto(fps);
  }
  const d = $('#dbg');
  cls(d, 'on', OPT.dbg && GS.state === 'PLAYING');
  if (GS.state !== 'PLAYING') return;
  scx(VT.hp, H.hp / H.W.hp);
  scx(VT.tr, H.tr / H.W.hp);
  scx(VT.st, H.sta / H.W.st);
  cls(VT.sb, 'lo', H.sta < H.W.dc);
  scx(VT.li, H.lim / 100);
  cls(VT.lb, 'full', H.lim >= 100);
  cls(VT.bR, 'full', H.lim >= 100);
  cls(VT.bL, 'lk', GS.lock);
  VT.k.forEach((e, i) => {
    cls(e, 'on', i < Math.floor(H.stk + 1e-6));
    const g = Math.round(clamp(H.stk - i, 0, 1) * 10) / 10;
    if (e._g !== g) e.style.setProperty('--g', (e._g = g));
  });
  if (OPT.dbg && (dbgT -= real) < 0) {
    dbgT = 0.1;
    d.textContent = `FPS ${Math.round(fps)}\n영웅 ${H.st} (${H.p.x.toFixed(1)}, ${H.p.z.toFixed(1)})\n적 ${E.st} (${E.p.x.toFixed(1)}, ${E.p.z.toFixed(1)})`;
  }
}

/* ===== 10. 그래픽 품질 ===== */
const PRE = [
  { res: 0.8, shw: 1, part: 0.4, cap: 1.25, ms: 0, blm: 0.5, lite: 1 },
  { res: 1, shw: 1, part: 0.85, cap: 1.35, ms: 0, blm: 1, lite: 0 },
  { res: 1, shw: 2, part: 1, cap: 2, ms: 2, blm: 1, lite: 0 },
];
/* 자동이 끝까지 내려갔을 때와, 휴대폰의 '보통'·'높게' */
const PMIN = { res: 0.7, shw: 0, part: 0.4, cap: 1, ms: 0, blm: 0, lite: 1 },
  PHONE = [PRE[0], { res: 1, shw: 1, part: 0.85, cap: 1.5, ms: 0, blm: 0.5, lite: 1 }, { res: 1, shw: 2, part: 1, cap: 2, ms: 0, blm: 0.5, lite: 0 }];
let lowN = 0,
  qNow = 1;
const gfx = () => {
  if (OPT.q === 3) return { res: OPT.res, shw: OPT.shw, part: OPT.part, cap: 1.5, ms: !touch && OPT.res >= 1 && OPT.shw === 2 ? 2 : 0, blm: touch ? 0.5 : 1, lite: touch ? 1 : 0 };
  const q = OPT.q < 0 ? qNow : OPT.q;
  return q < 0 ? PMIN : (touch ? PHONE : PRE)[q];
};
/* 자동일 때, 느린 기계에서는 스스로 가볍게 */
function auto(f) {
  if (OPT.q >= 0 || GS.state !== 'PLAYING' || document.hidden) return;
  lowN = f < 42 ? lowN + 1 : Math.max(0, lowN - 0.5);
  if (lowN >= (touch ? 3 : 4) && qNow > -1) {
    qNow--;
    lowN = 0;
    GS.reQ = 1;
  }
}
function applyQ() {
  const g = gfx();
  dens = g.part;
  setQuality(g);
  oW = innerWidth;
  oH = innerHeight;
  oR = Math.min(2, devicePixelRatio || 1);
  OV.width = oW * oR;
  OV.height = oH * oR;
}
/* 멈춰 있을 때 한 장만 다시 그린다 */
function redraw() {
  if (lost || !composer) return;
  frame(1e-6);
  overlay(0);
}
addEventListener('resize', () => {
  if (!composer || lost) return;
  applyQ();
  CAM.snap = 1;
  if (GS.state === 'PAUSED') redraw();
});

/* ===== 11. 멈춤과 설정 ===== */
const HOW = () => {
  const T1 = [
      ['왼쪽 밀기', '움직이기'],
      ['오른쪽 끌기', '시점 돌리기. 적을 톡 치면 락온'],
      ['공격', '이어 누르면 연속 공격'],
      ['강공격', '누르고 있으면 힘을 모아 돌진'],
      ['회피', '공격한 뒤에도 바로 피할 수 있다'],
      ['막기', '맞기 직전에 누르면 패링'],
    ],
    K1 = [
      ['WASD·방향키', '움직이기'],
      ['마우스 끌기', '시점 돌리기'],
      ['Tab·적 누르기', '락온'],
      ['왼쪽 단추·J', '이어 누르면 연속 공격'],
      ['오른쪽 단추·K', '누르고 있으면 힘을 모아 돌진'],
      ['Space', '회피. 공격한 뒤에도 바로 나간다'],
      ['Shift·E', '막기. 맞기 직전에 누르면 패링'],
      ['R', '파란 막대가 다 차면 리미트'],
      ['Esc·P', '멈춤'],
    ];
  return (
    (padOn() ? T1 : K1).map(([a, b]) => `<div><b>${a}</b> ${b}</div>`).join('') +
    '<div class="wide">노란 빛은 패링할 수 있고, 붉은 빛은 피해야 합니다. 마름모 스택은 강공격이나, 패링·완벽한 회피 바로 뒤의 반격에 쓰여 크게 들어갑니다. 카시안이 돌진할 때 기둥 뒤로 빠지면 부딪혀 쓰러집니다.</div>'
  );
};
/* [이름, 값 이름, 단추 목록] 또는 [이름, 값 이름, {막대 범위}] */
const ROWS = [
  ['소리', 'snd', [['켜기', 1], ['끄기', 0]]],
  ['전체 음량', 'vol', { min: 0, max: 1, step: 0.05, txt: (v) => Math.round(v * 100) + '%' }],
  ['배경 음악', 'bgm', { min: 0, max: 1, step: 0.05, txt: (v) => Math.round(v * 100) + '%' }],
  ['시점 감도', 'sens', { min: 0.3, max: 2.5, step: 0.1, txt: (v) => v.toFixed(1) }],
  ['난이도', 'dif', [['쉬움', 0], ['보통', 1], ['어려움', 2]]],
  ['화면 흔들림', 'shake', [['없음', 0], ['보통', 1], ['강하게', 2]]],
  ['그래픽', 'q', [['자동', -1], ['가볍게', 0], ['보통', 1], ['높게', 2]]],
  ['해상도', 'res', { min: 0.5, max: 1, step: 0.05, txt: (v) => Math.round(v * 100) + '%' }],
  ['그림자', 'shw', [['끄기', 0], ['보통', 1], ['곱게', 2]]],
  ['불꽃과 먼지', 'part', [['적게', 0.4], ['보통', 0.85], ['많이', 1]]],
  ['화면 단추', 'pad', [['자동', 0], ['보이기', 1], ['숨기기', 2]]],
  ['진동', 'vib', [['켜기', 1], ['끄기', 0]], 1],
  ['전체 화면', 'full', [['자동', 1], ['끄기', 0]], 1],
  ['점검 글(FPS)', 'dbg', [['끄기', 0], ['켜기', 1]]],
];
const GK = ['res', 'shw', 'part'];
function setOpt(k, v) {
  if (GK.includes(k)) {
    /* 하나를 직접 고르면 나머지는 지금 값을 이어받는다 */
    const g = gfx();
    for (const j of GK) OPT[j] = g[j];
    OPT.q = 3;
  }
  OPT[k] = v;
  if (k === 'q') qNow = touch ? 0 : 1;
  saveOpt();
  if (k === 'q' || GK.includes(k)) {
    applyQ();
    if (GS.state === 'PAUSED') redraw();
  }
  if (k === 'pad') showPad();
  vol();
}
function rows() {
  const e = $('.rows'),
    g = gfx();
  e.innerHTML = '';
  for (const [n, k, L, phone] of ROWS) {
    if (phone && !touch) continue;
    const cur = GK.includes(k) ? g[k] : OPT[k],
      d = document.createElement('div'),
      s = document.createElement('span'),
      t = document.createElement('label');
    t.textContent = n;
    d.append(t, s);
    if (Array.isArray(L))
      for (const [txt, v] of L) {
        const b = document.createElement('button');
        b.textContent = txt;
        b.className = cur === v ? 'on' : '';
        b.setAttribute('aria-pressed', cur === v);
        b.onclick = () => {
          setOpt(k, v);
          snd('ui');
          rows();
        };
        s.append(b);
      }
    else {
      const r = document.createElement('input'),
        o = document.createElement('output');
      Object.assign(r, { type: 'range', min: L.min, max: L.max, step: L.step, value: cur });
      r.setAttribute('aria-label', n);
      o.textContent = L.txt(+cur);
      r.oninput = () => {
        o.textContent = L.txt(+r.value);
        if (k !== 'res') setOpt(k, +r.value);
      };
      r.onchange = () => {
        setOpt(k, +r.value);
        snd('ui');
        if (k === 'res') rows();
      };
      s.append(r, o);
    }
    e.append(d);
  }
  $('.how').innerHTML = HOW();
}
function openPanel(title, inGame) {
  rows();
  $('#menu h2').textContent = title;
  $('#retry').style.display = $('#home').style.display = inGame ? '' : 'none';
  $('#res').textContent = inGame ? '계속하기' : '닫기';
  $('#menu .card').scrollTop = 0;
  show('#menu', true);
}
function closePanel() {
  panel = 0;
  show('#menu', false);
}
const pause = () => go('PAUSED');
function resume() {
  if (panel) return closePanel();
  initSound();
  fullOn();
  if (go('PLAYING')) prev = performance.now();
}
function settings() {
  initSound();
  panel = 1;
  openPanel('설정', 0);
}
function onLost(v) {
  if (v && GS.state === 'PLAYING') go('PAUSED');
  show('#lost', v);
  if (!v) {
    wake();
    if (GS.state === 'PAUSED') redraw();
  }
}

/* ===== 12. 영웅 고르기와 결과 ===== */
let HSEL = 0;
const SQUAD = [];
function pickHero(i, quiet) {
  HSEL = i;
  const W = HEROES[i];
  H = SQUAD[i];
  SQUAD.forEach((h, k) => h.b.show(k === i));
  H.reset();
  H.p.set(0, 0, 0);
  H.b.lp.copy(H.p);
  H.b.idle = W.P.show;
  H.b.yaw = H.yaw = -2.4;
  H.b.still();
  RBH.m.material.uniforms.c.value.set(W.trail);
  RB2.m.material.uniforms.c.value.set(W.trail);
  [...$('#roster').children].forEach((b, k) => {
    b.classList.toggle('on', k === i);
    b.setAttribute('aria-pressed', k === i);
  });
  $('#info').innerHTML = `<p>${W.desc}</p>` + W.bars.map(([n, v, m, w]) => `<div class="sb"><span>${n}</span><i style="--v:${v / m}"></i><em>${w || v}</em></div>`).join('') + `<p class="lt">${W.limit}</p>`;
  if (!quiet) snd('ui');
}
function backdrop() {
  mood = 0;
  reset();
  FOES.forEach((f) => f.b.show(false));
  pickHero(HSEL, 1);
  CAM.snap = 1;
}
function home() {
  if (go('TITLE')) backdrop();
}
function openSelect() {
  initSound();
  fullOn();
  snd('ui');
  const f = GS.state;
  if (!go('SELECT')) return;
  if (f === 'END') backdrop();
  CAM.mdx = 0;
}
function begin() {
  if (lost) return;
  initSound();
  snd('ui');
  if (GS.state === 'PAUSED') GS.state = 'SELECT';
  if (!go('PLAYING')) return;
  SQUAD.forEach((h, k) => h.b.show(k === HSEL));
  fight();
  prev = performance.now();
}
function onFight() {
  clearTips();
  if (GS.seen) return;
  GS.seen = 1;
  const t = padOn()
    ? ['노란 빛이 번쩍일 때 막기를 누르면 패링입니다', '붉은 원은 막을 수 없습니다. 회피로 빠져나오세요', '스택이 차면 강공격이 훨씬 세집니다']
    : ['노란 빛이 번쩍일 때 Shift를 누르면 패링입니다', '붉은 원은 막을 수 없습니다. Space로 빠져나오세요', '스택이 차면 강공격(K)이 훨씬 세집니다'];
  TIP.q = t.map((s, i) => ({ s, t: 2.5 + i * 6.5 }));
}
function showEnd(win) {
  clearTips();
  if (!go('END')) return;
  const s = GS.st,
    e = $('#end'),
    boss = GS.foe === 1;
  e.querySelector('small').textContent = `${H.W.name} · ${['쉬움', '보통', '어려움'][OPT.dif]}`;
  e.querySelector('h2').textContent = win ? ((s.hurt || 0) <= 2 ? '꺾이지 않는 자' : '승리') : '쓰러졌다';
  e.querySelector('p').textContent = win
    ? '카시안이 쓰러지고, 무너진 하늘에 새벽빛이 돌아왔습니다.'
    : `${E.D.name}의 남은 체력은 ${Math.ceil((E.hp / E.max) * 100)}%입니다. ` + (boss ? '돌진할 때 기둥 뒤로 빠지면 큰 빈틈이 생깁니다.' : '노란 빛은 막기로, 붉은 빛은 회피로 받아 보세요.');
  e.querySelector('.stat').innerHTML = [
    ['걸린 시간', `${Math.floor(GS.time / 60)}분 ${Math.floor(GS.time % 60)}초`],
    ['받은 피해', Math.round(s.taken || 0)],
    ['맞은 횟수', s.hurt || 0],
    ['패링', s.parry || 0],
    ['회피', s.dash || 0],
    ['완벽한 회피', s.just || 0],
    ['반격', s.counter || 0],
    ['처형', s.exec || 0],
    ['기둥 유도', s.lure || 0],
  ]
    .map(([k, v]) => `<div><b>${v}</b>${k}</div>`)
    .join('');
}
$('#go').onclick = openSelect;
$('#opt').onclick = settings;
$('#fight').onclick = begin;
$('#back').onclick = () => {
  snd('ui');
  go('TITLE');
};
$('#res').onclick = resume;
$('#retry').onclick = begin;
$('#again').onclick = begin;
$('#swap').onclick = openSelect;
$('#home').onclick = home;
$('#home2').onclick = home;
$('#reload').onclick = () => location.reload();
$('#bPause').onclick = () => playing() && pause();
HEROES.forEach((W, i) => {
  const b = document.createElement('button');
  b.textContent = W.name;
  b.onclick = () => pickHero(i);
  $('#roster').append(b);
});

/* ===== 13. 반복과 시작 ===== */
let raf = 0,
  prev = 0;
/* 멈춤 상태에서는 반복 자체를 세운다. 시간도 타이머도 흐르지 않는다 */
function wake() {
  if (!raf && GS.state !== 'PAUSED' && GS.state !== 'LOAD' && !lost) {
    prev = performance.now();
    raf = requestAnimationFrame(loop);
  }
}
function loop(t) {
  raf = 0;
  if (lost || GS.state === 'PAUSED') return;
  raf = requestAnimationFrame(loop);
  /* 120Hz 휴대폰에서는 60장만 그려 뜨거워지지 않게 한다 */
  if (touch && t - prev < 10) return;
  const real = Math.min(0.05, (t - prev) / 1000 || 0);
  if (real <= 0) return;
  prev = t;
  if (GS.reQ) {
    GS.reQ = 0;
    applyQ();
  }
  pollInput();
  if (GS.state === 'PLAYING') {
    musicTick();
    stepTips(real);
  }
  frame(real);
  hud(real);
  overlay(GS.state === 'PLAYING' ? real * (GS.hs > 0 ? 0.2 : Math.max(0.5, GS.ts)) : 0);
}
async function loadTex() {
  const L = { g_stone: ART.g_stone, face: HEROA.tex };
  await Promise.all(
    Object.keys(L).map(
      (k) =>
        new Promise((r, no) => {
          const i = new Image();
          i.onerror = no;
          i.onload = () => {
            const t = new T.Texture(i);
            t.colorSpace = T.SRGBColorSpace;
            t.wrapS = t.wrapT = k === 'face' ? T.ClampToEdgeWrapping : T.MirroredRepeatWrapping;
            t.anisotropy = 8;
            t.needsUpdate = true;
            TEX[k] = t;
            r();
          };
          i.src = L[k];
        }),
    ),
  );
}
async function start() {
  $('#logo').src = ART.logo;
  showPad();
  show('#title', true);
  try {
    initGL();
  } catch (_) {
    $('#load').textContent = '이 기기에서는 입체 화면(WebGL)을 열 수 없습니다. 크롬이나 엣지 최신판으로 열어 주세요.';
    return;
  }
  await loadTex();
  await new Promise((r) => setTimeout(r, 30));
  qNow = touch && ((navigator.hardwareConcurrency || 4) < 8 || (navigator.deviceMemory || 4) < 4) ? 0 : 1;
  applyQ();
  buildWorld();
  applyQ();
  buildPillars();
  buildFX();
  RBH = new Ribbon(0x7fc0ff);
  RB2 = new Ribbon(0x5ff0d8);
  RBE = new Ribbon(0xa050ff);
  for (const W of HEROES) SQUAD.push(new Hero(W));
  H = SQUAD[0];
  FOES.push(new Foe('guard'), new Foe('lord'));
  E = FOES[0];
  for (const o of [...SQUAD, ...FOES]) for (let i = 0; i < 12; i++) o.b.step(1 / 60);
  fx(RING, new V3(0, 0.3, 0), { d: 0.1 });
  FXP.forEach((e) => (e.q.visible = true));
  renderer.compile(scene, cam);
  FXP.forEach((e) => (e.q.visible = false));
  backdrop();
  go('TITLE');
  $('#title').classList.add('rd');
}

/* ===== 14. 그림 자료 ===== 바닥 무늬·제목·얼굴·걸음 자료를 글자로 담은 것. 고칠 일이 없다 */
const ART = {"g_stone": "data:image/webp;base64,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", "logo": "data:image/webp;base64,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"};
const HEROA = {"tex": "data:image/webp;base64,UklGRkyNAABXRUJQVlA4WAoAAAAQAAAA/wMA/wMAQUxQSIIjAAABxlHcto0j7T92rvf7RcQE+OnJNztsuir97dbXEekbrLOSVdocG61tz6TEep73+7pBMoggkpSgRInNEbRBMGMcRmXEQRExIIhhMCOK4hxdyzEihmPCsDyMgywwjSAwIgbMBEmCWRCanLu/932fH1Vd3XR9X51D9Q/vJyImwE1s267yUv1T+32gBZ206EEHAm71wsz6ExET8Od//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//ud//p826f99+Y//+I//+I//+I//+I//+I//+I//+I//+I//+I//+I//+I//+I//+I//+I//+I//+I//+I//+I//+I//+I//+I//+I//+I//+I//+I//+I//+I8N+J//+Z//+Z//qZKB3IuBahYMkxqkIr2qAlCACWCTqmkBgNPnApzeANC0SGUC2EABqCrSaypSGdUEGDBQVYApa9loxgAbThs/nNawgWYMpqxlA1UFGMivYwAGUFWAQZlyo5ZtunQtGjB4yCXjJk7Wu+679647Jky8c9LkCY889eKs2fOmT33i/sl/v+m6MUPPG1DUo+joZk0aaT0NqPLZQBWM7GMYVYCp8rWeNtImzY4u6lE04LyhY6676e+T739i6vR5s2e9+NQjEyZPunPihDvuuve+uybrxHGXDBk8oKhrlzYtGzFlyjAIVAEwgLw1NqoKpooWNmrfY8AZwyc+NvPDVb+s37J1dyRVUXfvwMYf1q3RFUs+mP38vXeMHfWXc848a7CePGBg71bNjmxer4ApQxMoOFvYqIIy5IJ6zY9s1qr3wAEnD9azzjznL6PG3nHv87M/WLJija77YePuHYikKururVvW/7Lqw5mPTRx+xoAe7RsVUkXZBKrgPDAGDABNDypXw0Naduxz2rDRE6Y8P2PRkjW/77RSQe8qrgooVJHeS6X7smjXLz/8+tO3X3784cIZUyaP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", "o": {"v": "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yf6j/9wG9XUQYdL+i/8uCPV1XFuD/uf/CQgsc1xbb/4ZAOUGLHMQYWX/aP/gBrR5EGFr/03/cQi0eVxbAABK/9sGdXwQYQAANv95CHV8XFss/8P/YAkUdmtW+f7I/1UJkXRrVtL+i/8uCPV1XFtm/77/awnVd2tWoP+5/3QJl3lrVmb/vv9rCdV3a1Zr/03/cQi0eVxbAACz/3gJfnxrVtL/tf93CRt7a1YAADb/eQh5fFxba/9N/3EIt3lcW6D/uf90CZd5a1YAAFQAmwYXe4JoAAC4/44GdXzEZJv/w/+IBrR5xGSb/8P/iAa0ecRkAAC4/44GdXzEZAAASv/bBnV8EGFl/2j/4Aa0eRBhHf/q/3wG9XXEZAAAVACbBvF3gmjJ/qP/3Ab1dRBhyv4xAIQGLHPEZAAAVACbBnx0gmhv/hkA5QYscxBhW/6VAO8GknIQYa/+jwCIBpJyxGQAAFQAmwaZcoJoAABUAJsGk3KCaK/+jwCIBpJyxGTQ/uMAnwbiccRkcAEHASIJzltWfFgBWgDYCLxbTHrBANEAmAkQWVZ8owAbAFUJF1lMegAAtwDBCahWVnwAAAgAZAmnVkx6vQGmAEcIPl5MeuABbgFiCLReVnwKAv0AoQffYEx6RgKzAY8HsGFWfHsA3f8HCbFYbnieANj//ghCWW54AAC9/yEJsFZuePIA5P/GCL1abng1AQcAaghdXG54cgFTAAgIRl5ueKcBiABZByBhbnjGAdkANAdLYm54RgKzAY8HsGFWfP8B3QETB5JjVnyJAFcA3AgrWfN19ACVAHgIvlvzdS8BQgHRCJ5bqnOlABQBOgkOWapzAAACAVsJslaqcwAAQwD9CLhW83V0AYgBJQiCXqpzNgHlAPAHdF7zdVcBSQFPBwxh83WDAcwBUwehYapzewDd/wcJsVhueJ4A2P/+CEJZbngAAL3/IQmwVm548gDk/8YIvVpuePQAlQB4CL5b83WeANj//ghCWW54/wHdARMHp2Oqc4MBzAFTB6FhqnNXAUkBTwcMYfN1xgHZADQHS2JueKcBiABZByBhbng2AeUA8Ad0XvN1cgFTAAgIRl5uePQAlQB4CL5b83U1AQcAaghdXG549ACVAHgIvlvzdfIA5P/GCL1abngMAQEAowifW254DAEBAKMIn1tuePIA5P/GCL1abnhYAVoA2Ai8W0x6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", "n": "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", "i": "AgABAAAAAQADAAAABAAAAAMAAwAFAAQABgAEAAUABAAGAAcACAAHAAYACAAGAAkACAAJAAoABgALAAkABgAFAAsABQAMAAsABQANAAwADQAFAAMAAwAOAA0AAwABAA4ADwAIAAoADwAKABAAEQAHAAgACAAPABEACwAMABIACwASABMAEwAJAAsAEwASABQAEwAUABUAFgAQAAoAFgAXABAACgAYABYACgAJABgAEwAYAAkAGAATABUAGAAVABkAGQAWABgAGgANAA4AGgAOABsADQAcAAwADQAaABwAEgAdABQAEgAeAB0ADAAeABIADAAcAB4AHQAfABQAIAAUAB8AFQAUACAAIQAaABsAGwAiACEAIwAhACIAIgAkACMAJQAaACEAJQAcABoAJgAcACUAJgAeABwAJQAnACYAJQAoACcAIQAoACUAIQAjACgAKAApACcAKAAqACkAJwApACsAKwAsACcAJgAnACwALQArACkAKQAuAC0ALgApACoAKgAvAC4ALwAqADAAMAAxAC8AIwAyACgAMgAwACoAKgAoADIAMwAsACsAKwA0ADMANQA0ACsANAA2ADMANgA3ADMAMwA3ADgAMwA4ACwANwA5ADgAOQA6ADgAOAA6ADsAPAA7ADoAPQAtAC4APQAuAD4APgA/AD0AQAA9AD8APQBAAEEAQgBBAEAAQQBCAEMAQQBDAEQARQBDAEIARQBCAEYARwBGAEIASABGAEcARABJAEEALQBBAEkAQQAtAD0ASgBJAEQARABLAEoAQwBLAEQATABDAEUAQwBMAEsARQBNAEwARgBNAEUATgBGAEgARgBOAE0ASABPAE4AUABIAEcATwBIAFAAUABHAFEAUABRAFIAUwBQAFIAUABTAE8AUgBUAFMAUQBHAFUAVgBVAEcAVwBVAFYAVgBYAFcAWABWAFkAVgBAAFkAQABWAEIARwBCAFYAPwBZAEAAWgBXAFgAWABbAFoAWwBYAFkAWgBbAFwAXABbAF0AXgBcAF0AXABeAF8AXwBgAFwAWgBcAGAAYABfAGEAYQBiAGAAXQBjAF4AYwBdAGQAZABlAGMAZgBlAGQAZQBmAGcAZwBoAGUAaQBoAGcAaQBnAGoAawBpAGoAagBsAGsAbQBkAF0AbgBmAGQAZABtAG4AZwBmAG4AbgBvAGcAagBnAG8AYgBwAGAAcABiAHEAbwByAGoAbABqAHIAcgBzAGwAWQBuAG0AWQBtAFsAXQBbAG0AWQA/AG4AbwBuAD8APwA+AG8AcgBvAD4APgB0AHIAcwByAHQALwB0AD4APgAuAC8AdQB0AC8AdAB1AHMALwAxAHUAdgBwAHEAdwBwAHYAeAB3AHYAdgB5AHgAegB5AHYAewB5AHoAfAB5AHsAewB9AHwAfgB8AH0AfQB/AH4AgAB+AH8AfwCBAIAAVwB3AHgAeABVAFcAeABRAFUAcQB6AHYAeAB5AIIAggBRAHgAggB5AHwAUQCCAIMAUQCDAFIAhACDAIIAggCFAIQAhQCCAIYAfACGAIIAhQCGAIcAhgCIAIcAiQCIAIYAiACJAIoAiQCGAHwAfAB+AIkAiwCJAH4AfgCAAIsAjACLAIAAiwCMAI0AjACOAI0AjgCPAI0AjQCPAJAAkQCOAIwAkgCNAJAAjQCSAIsAiQCLAJIAkACTAJIAkwCQAB8AHwCUAJMAkwCUADsAOwCUADgAlACVADgAOACVACwAJgAsAJUAlQAeACYAlQAdAB4AHQCVAJQAlAAfAB0AlgCPAI4AjgCXAJYAlwCOAJEAkQCYAJcAmQCTADsAkgCTAJkAmQA7AJoAmQCaAIoAiQCZAIoAPACaADsAkgCZAIkAmACbAJcAnACbAJgAnQCcAJgAngCcAJ0AnACeAJ8AnACfAKAAoACfAKEAoQCiAKAAnwCeAKMAnQCYAKQApAClAJ0ApQCkAKYApwCmAKQApwCkAJgApgCnAKgAqQCmAKgApgCpAKUAqACqAKkAqwCqAKgArACrAKgAqACnAKwAgQCrAKwArACAAIEAgACsAK0ArQCsAKcArQCnAJEAmACRAKcAjACtAJEAgACtAIwAqwCBAK4ArwCuAIEArwCBAH8AsACvAH8AsAB/AH0AsQCwAH0AsQB9AHsAewCyALEAsgB7AHoAegCzALIAsgCzALQAswC1ALQAtgC0ALUAtgC3ALQAuAC3ALYAuAC5ALcAuQC4ALoAuQC6ALsAuQC7ALwAvQC7ALoAvQC6AL4AvwC+ALoAwAC+AL8AwAC/AMEAwgDBAL8AvgDAAMMAwwDEAL4AvQC+AMQAuwC9AMUAxADFAL0AxQDGALsAvAC7AMYAxwC5ALwAvADIAMcAxgDIALwAyADJAMcAygC/ALoAwgC/AMsAvwDKAMsAzADLAMoAygDNAMwAzQDKALgAugC4AMoAuADOAM0AzgC4ALYAzgC2AM8A0ADOAM8AzQDOANAA0ADPANEA0QDSANAA0gDRANMA0wDRANQA0QDVANQA1QDRAM8A1QBhANQA1QBiAGEA1gDSANMA1wDSANYA1wDWANgA2QDXANgA2gDZANgA2ADbANoA2gDbANwA3ADdANoA3ADeAN0A3gDfAN0A0gDXAOAA4ADQANIA1wDZAOEA4QDgANcA2gDhANkA2gDiAOEA3QDiANoA3QDjAOIA3wDjAN0A3wDkAOMA4ADNANAAzQDgAOEA4QDMAM0A4gDMAOEA4gDlAMwA5QDiAOMA5QDLAMwA5gDLAOUAywDmAMIA5gDnAMIAwgDnAOgA6ADnAOkA6gDpAOcA6gDnAOsA5gDrAOcA6QDsAOgA7QDrAOYA7QDmAOUA7QDuAOsA7wDuAO0A6wDwAOoA7gDwAOsA8QDqAPAA8gDoAOwA6ADyAPMA6ADzAPQA9QD0APMA8wD2APUA8wDyAPcA9gDzAPcA8gD4APcA8gD5APgA8gDsAPkA+AD5APoA+QD7APoA+QD8APsA/QD7APwA/AD5AP4A/wD+APkA+QDsAP8AAAH/AOwAAAHsAOkAAQEAAekAAQHpAOoA/gACAfwAAAEBAQMBAQEEAQMBBQEDAQQBBgEFAQQBBwEFAQYBBwEIAQUBCAEJAQUBBQEJAQMBCAEKAQkBCwEKAQgBCwEMAQoBDQEMAQsBDgENAQsBCwEPAQ4BCAEHAQ8BDwELAQgBDQEQAQwBEQEQAQ0BEQESARABEwENAQ4BEwERAQ0BCgEUAQkBCgEVARQBFQEKAQwBFQEWARQBFQEXARYBGAEQARIBGAESARkBEAEaAQwBEAEYARoBFQEMARoBGgEXARUBGgEbARcBGwEaARgBEwEOARwBHAEOAR0BDgEPAR0BHQEPAR4BHgEPAQcBBwEfAR4BIAEeAR8BIQEeASABHQEeASEBHQEhARwBFAEWASIBFAEiASMBCQEUASMBCQEjAQMBAAEDASMB/wAjASIB/wAAASMBIgH+AP8AJAH+ACIBJAEiARYBFgElASQB/gAkAQIBJgECASQBJgEkASUBAgEmAScBKAEnASYBKAEmASkBJQEpASYBKQEqASgBKwEoASoBKgEsASsBJwEoAS0BKwEtASgBKgEpAS4BLgEvASoBLAEqAS8BLwEwASwBMQErASwBLAEyATEBMgEsATABrwAtASsBKwExAa8ALQGvALAAsAAzAS0BJwEtATMBMwGwALEAsQA0ATMBNAE1ATMBMwE1ATYBNQE0ATcBNAE4ATcBOQE4ATQBOQE0AbEAOgE4ATkBOgE5ATsBPAE7ATkBPQE7ATwBPAHHAD0BuQDHADwBtwC5ADwBPAG0ALcAtAA8ATkBtAA5AbIAsQCyADkBNgE1AT4BPgE/ATYBPgFAAT8BQAFBAT8BQgE/AUEBPwFCAUMB/QBDAUIB/QD8AEMBRAFDAfwANgFDAUQBNgE/AUMBMwE2AUQBRAEnATMBRAH8AAIBAgEnAUQBQgFFAf0AQgFGAUUBQQFGAUIBRgFHAUUB/QBFAUgBSAH7AP0A+wBIAUkBSgFJAUgBSAFLAUoBRQFLAUgBRwFLAUUBSQFKAUwBSQFMAU0BTQFMAU4BTgFPAU0BTwH4AE0BTwH3APgA+gBJAU0BTQH4APoA+wBJAfoA9wBPAfYAUAFPAU4BTwFQAfYA9gBQAVEBUQH1APYAUgH1AFEB9QBSAVMB9AD1AFMBUwFUAfQAVAFTAVUBVAFVAVYBwQBWAVUBVgHBAFcBWAHBAFUBwgBUAVYBwgDoAFQB9ABUAegAWAFVAVkBWQFVAVMBWQFaAVgBwwBYAVoBWwHDAFoBwADBAFgBWAHDAMAAxADDAFsBWwFcAcQAxABcAcUAXQHFAFwBxgDFAF0BXQFeAcYAxgBeAcgAXgFfAcgAyQDIAF8BXwFgAckAYQHJAGABYAFiAWEByQBhAT0BPQHHAMkAPQFhATsBYwE7AWEBYwFhAWIBOgE7AWMBYwFkAToBZAFjAWUBYgFlAWMBZgFkAWUBOgFkAWcBZwE4AToBaAFnAWQBOAFqAWkBawFpAWoBPgFpAWsBaQE+ATUBNQE3AWkBaQE3ATgBawFAAT4BbgFtAWwBbQFvAWwBcAFsAW8BbwFxAXABbgFsAXIBcgFzAW4BmwBzAXIBmwCcAHMBoABzAZwAcgF0AZsAdAFsAXABcgFsAXQBmwB0AXUBlwCbAHUBlwB1AZYAdgF1AXQBdgF0AXABdwF1AXYBdwF4AXUBlgB1AXgBeQF4AXcBeQF3AXoBewF6AXcBewF3AXYBeQF8AXgBfAF5AXoBfQF4AXwBfQF8AX4BfgF/AX0BfQF/AYABgAF/AYEBgQGCAYABgAGCAYMBggGEAYMBhQGDAYQBhgGDAYUBhgGFAYcBfgGIAX8BfwGIAYkBgQF/AYkBgAGKAX0BigGAAYMBiwF9AYoBGQB9AYsBGQB4AX0BFQB4ARkAFQCMAXgBIACMARUAjAEgAI8AkACPACAAIAAfAJAAjwCWAIwBeAGMAZYAGQCLARYAiwEXABYAiwGKARcAjQEXAIoBFwCNAY4BjwGOAY0BFwCOARAAkAGOAY8BjwGRAZABjwGSAZEBkAGTAY4BkwEQAI4BkAGUAZMBkwEPABAAkwGUAQ8AlAERAA8AEQCUAZUBBwARAJUBlQGWAQcABAAHAJYBlgEAAAQAAACWAZcBlgGVAZcBlwECAAAAmAGVAZQBlAGZAZgBkAGRAZkBmQGUAZABlQGYAZoBmgGXAZUBmwGRAZIBmQGcAZgBHAGYAZwBmgGYARwBEwEcAZwBEQETAZwBnAGdAREBngGdAZwBngGcAZkBmwGeAZEBmQGRAZ4BngGfAZ0BngGbAZ8BmwGgAZ8BGQGfAaABGQESAZ8BnQESAREBnQGfARIBmwGhAaABmwGSAaEBjwGhAZIBjwGNAaEBogGhAY0BogGjAaEBhgGjAaIBogGDAYYBgwGiAYoBjQGKAaIBpAGjAYYBoQGkAaABoQGjAaQBhgGlAaQBpQGGAaYBpQGmAacBhwGmAYYBqAGlAacBqQGlAagBqQGoAaoBqgGrAakBrAGpAasBrAGrAa0BrgGrAaoBqgGvAa4BrQGwAawBrAGwAbEBsgGxAbABrAGxARsBsQEXARsBsQGzARcBFwGzASUBswEpASUBLgEpAbMBsQEuAbMBJQEWARcBrAEbAbQBrAG0AbUBtQGpAawBGwEYAbQBtAEZAbUBtAEYARkBpQGpAbUBtQGkAaUBtQGgAaQBtQEZAaABLwEuAbYBtgG3AS8BMAEvAbcBtwG4ATABnQAwAbgBuAGeAJ0AuAG5AZ4AugG5AbgBuQGjAJ4AuwEwAZ0AnQC8AbsBvQG7AbwBMgG7Ab0BMAG7ATIBvQG+ATIBvQG/Ab4BvAG/Ab0BvgG/AcABvgHAAasAqwCuAL4BMgG+Aa4ArgAxATIBrwAxAa4AwQGjALkBwQGfAKMAwQGhAJ8AoQDBAcIBwgHDAaEAoQDDAaIAwwHEAaIAbgGiAMQBogBuAXMBogBzAaAAxAFtAW4BwgHBAcUBxQHGAcIBxwHGAcUByAHGAccByAHHAckByQHKAcgBugHHAcUBxQG5AboBuQHFAcEBxwG6AcsBywHJAccBuAHLAboBtwHLAbgBzAHLAbcByQHLAcwBtwHNAcwBzgHMAc0BzAHOAckBzgHKAckBzwHOAc0BtwG2Ac0B0AHNAbYBzwHNAdABtgHRAdABtgGxAdEB0QGxAbIBtgEuAbEB0AHSAc8BzwHSAdMB0wHUAc8B1QHOAc8BzwHUAdUB1QHKAc4B0gHWAdMB0gHXAdYB1wHSAdAB0AHRAdcB1wHYAdYB2AHXAdkB0QHZAdcBsgHZAdEBsAHZAbIBsAHbAdoB3AHaAdsB2wGwAa0BrQHdAdsBrQGrAd0BrgHdAasB3gGuAa8BrwHfAd4B3wGvAeAB4AHhAd8B4QHgAeIB4gHjAeEB4wHiAeQB5AHiAeUB5QHiAeAB5QGmAeQB5AGmAeYBpgHnAeYB5wGFAeYB5gGFAegB5gHoAekB6gHpAegB6AHrAeoB5gHpAewB7QHrAegB6AGFAe0B7gHrAe0B7QHvAe4B7gHvAfABgQHwAe8B7gHwAfEB8QHyAe4B6wHyAeoB6wHuAfIB8AHzAfEB8AGJAfMBiQHwAYEB9AHzAYkBiQH1AfQB9QH2AfQB+AH3AfUB5gHsAfkB+QHkAeYB5AH5AeMB+wFJAPoBSQD8AfoB/AFJAEoA/QH8AUoA/gH8Af0BSgD/Af0B/wFKAEsASwAAAv8BAAJLAEwATAABAgACTQABAkwAAgIBAk0AAgJNAE4ATgADAgICTwADAk4AAwJPAAQCBAJPAFMAUwAFAgQCBQJTAFQAVAAGAgUCBgJUAAcCBwIIAgYCVACDAAcCgwBUAFIABwKDAIQAhAAJAgcCCAIHAgkCCgIJAoQACQIKAgsChACFAAoCCQIMAggChwANAoUADQKHAIgAiAAOAg0CDwINAg4CDgIQAg8CDgKIAIoAigARAg4CEQIQAg4CmgARAooAmgASAhECEwIRAhICEAIRAhMCEgIUAhMCEgKaADwAPAAVAhICFQIUAhICFgIVAjwAFgIXAhUCGAIVAhcCFAIVAhgCPAA6ABYCGQIWAjoAOgA5ABkCGgIZAjkAGgIbAhkCHAIZAhsCFgIZAhwCHAIXAhYCOQA3ABoCGgI3AB0CNgAdAjcAHgIbAhoCGgIdAh4CHwIeAh0CIAIfAh0CIAIdAjYAIQIfAiACIAIiAiECIQIiAiMC/gEjAiIC/gEiAjUANQAkAv4BKwAkAjUALQAkAisA+gEkAi0AJAL6AfwB/AH+ASQCNgA0ACACNQAiAjQAIgIgAjQAJwImAiUCKgIpAigCYABwAFoAWgBwAHcAdwBXAFoAYQBfACsCKwIsAmEAXwBeACsCKwJeAC0CXgBjAC0CLQJjAC4CLAIrAi8CLAIvAjACKwIxAi8CKwItAjECMAIvAjICMAIyAjMCMgI0AjMCNQI0AjICNgI1AjICMgIvAjYCLwIxAjYCNwI1AjYCOAI3AjYCNgIxAjgCOQI3AjgCYwBlAC4CLgJlAGgAaAA6Ai4COAIxAjoCOgJoAGkAaQA4AjoCOQI4AmkAOQJpAGsAMQItAjoCLQIuAjoCOwIzAjQCNAI8AjsCPQI7AjwCPAI+Aj0CPwI9Aj4CPgJAAj8CQQI7Aj0COwJBAjACLAIwAkECQQJCAiwCQgJhACwC1ABhAEIC0wDUAEICQgJDAtMA1gDTAEMCQwJEAtYAQgJBAkUCRQJDAkICPQJFAkECRQI9Aj8C1gBEAtgA2ABEAtsARgLbAEQCQwJFAkYCRgJEAkMCPwJGAkUC2wBGAtwAPwLcAEYC3AA/AkACQALeANwARwIOAAEAGwAOAEcCRwJIAhsAIgAbAEgCSAJJAiIASgJJAkgCSgJIAkcCSwJJAkoCSQJLAiQAJAAiAEkCSgJHAkwCRwIBAEwCAgBMAgEATwJOAk0CUgJRAlACYgDVAFMCUwJxAGIAzwBTAtUAUwKzAHEAtQCzAFMCzwC1AFMCswB6AHEAtgC1AM8A5QBUAu0A7QBUAlUCVQLvAO0A4wBUAuUA4wDkAFQC5ABVAlQCMAIzAjsCBAFWAgYBBAFXAlYCWAJWAlcCWAJXAvEA8QBZAlgCAQFXAgQBVwLqAPEAVwIBAeoAVgJYAloCWgJYAlsCWwJYAlkCXAJaAlsCXQJcAlsCWwJZAl0CVgJeAgYBXgJWAloCXgJaAlwCBgFeAh8BHwEHAQYBXAJfAl4CXgJfAh8BIAEfAV8CHAEhAZoBYQJgAnABcAFxAWECcAFgAnYBdgFgAnsBYQJiAmACYgJ7AWACYgJjAnsBegF7AWMCegFkAnwBfgF8AWQCZAKIAX4BZAJ6AWUCDQJmAoUAZgINAg8CaQJoAmcCbAJrAmoCrwFtAuABqgFtAq8B4AFtAuUBcAJvAm4CcwJyAnECrgHeAXQCdAJ1Aq4BdAJ2AnUCdQJ4AncCewJ6AnkCegJ7AnwCfAJ9AnoCegJ9An4CfgJ/AnoCgAJ/An4CgQJ/AoACfwKBAoICggKDAn8CgwJ6An8CegKDAnkChAKDAoIChAJ5AoMChQJ7AnkCfAJ7AoUCeQKGAoUChAKGAnkChQKHAnwChQKGAogCiAKJAoUChwKFAokCiAKKAokCiwKKAogCigKLAowCigKMAo0CjQKOAooCjwKNAowCjAKQAo8CkQKPApACkgKRApACkQKTAo8ClAKTApECkQKVApQClAKVApYClgKXApQClQKRApgCkQKSApgClQKYApYCmAKSApkCmgKSApACjAKaApACiwKaAowClgKYApsCmAKcApsCmQKcApgCmwKcAp0CngKdApwCnwKeApwCnwKcApkCoAKfApkCkgKgApkCmgKgApICngKfAqECngKhAp0CnwKiAqECnwKgAqICoQKiAqMCnQKhAqMCogKgAqQCpAKgApoCpAKaAosCnQKjAqUCpAKLAqYCpAKmAqICpgKLAogCpgKIAoYChgKEAqYCogKmAqcCpwKmAoQCowKiAqcChAKCAqcCpwKCAqMCowKoAqUCqAKjAoICqQKlAqgCqAKqAqkCgQKqAqgCggKBAqgCgQKAAqoCrQKsAqsCqwKuAq0CrwKuAqsCqwKwAq8CrwKwArECsQKwArICsgKwArMCqwKzArACsQK0Aq8CsgKzArUCtgK1ArMCswKrArcCtwKrAqwCswK3ArYCuAKsAq0CtwKsArgCrQK5ArgCtgK3AroCtwK4AroCuAK5ArsCuwK6ArgCtAKxArwCvAK9ArQCvAK+Ar0CvwK+ArwCvgK/AsACwALBAr4CwgLBAsACwQLCAsMCwwLCAsQCxALFAsMCxgLAAr8CvwLHAsYCxwK/ArwCyALCAsACwALGAsgCxALCAsgCxQLEAskCyALJAsQCyQLKAsUCvALLAscCywK8ArECsQKyAssCsgK1AscCxgLMAsgCtQLMAscCzALGAscCzQLMArUCzgLJAsgCyALMAs4CzwLMAs0CzALPAs4C0ALOAs8C0ALKAskCyQLOAtACzwLRAtAC1ALTAtIC1QLUAtIC0gLWAtUC0gLXAtYC0gLYAtcC2QLXAtgC2ALaAtkC2wLaAtgC2ALcAtsC0gLTAtwC3ALYAtIC3QLbAtwC3QLcAtMC1ALeAtMC3gLUAtUC3gLfAtMC0wLfAt0C1QLgAt4C4QLfAt4C3gLiAuEC3gLgAuIC4QLiAuMC4wLkAuEC5ALjAuUC5gLlAuMC4wLnAuYC6ALlAuYC6ALpAuUC6gLpAugC6wLpAuoC6ALsAuoC7QLqAuwC7gLqAu0C7wLuAu0C7QLwAu8C6gLuAvEC8QLrAuoC8QLuAu8C8QLyAusC6QLrAvMC8wLlAukC5QLzAuQC7wL0AvEC9QLxAvQC8gLxAvUC9AL2AvUC9wL1AvYC+AL1AvcC9QL4AvIC+QLyAvgC+QLzAusC6wLyAvkC+AL3AvoC9wL2AvoC+gL7AvgC+QL4AvsC+gL8AvsC/AL6AvYC+wL9AvkC8wL5Av0C/QLkAvMC9gL+AvwC5AL9Av8C/wL9AvsC/wLhAuQC3wLhAv8C3wL/At0C+wIAA/8C3QL/AgADAAP7AvwCAAPbAt0C/ALbAgAD/gIBA/wC2wL8AgEDAQP+AgIDAgMDAwEDAwPaAgEDAQPaAtsC2QLaAgMDBgMFAwQDBQMHAwQDBAMHAwgDCAMJAwQDCgMJAwgDCQMKAwsDCwMMAwkDBAMJAwwDCAMNAwoDDAMLAw4DDgMPAwwDDAMQAwQDBgMEAxADDAMPAxADBQMGAxEDEAMRAwYDEQMSAwUDEAMPAxMDEwMRAxADFAMSAxEDEQMTAxQDFQMKAw0DDQMWAxUDFQMWAxcDFwMYAxUDGQMYAxcDFwMaAxkDGwMZAxoDGgMcAxsDHQMbAxwDHAMeAx0DGQMfAxgDGAMfAyADFQMYAyADGQMhAx8DGwMhAxkDHQMhAxsDHQMeAyIDIgMhAx0DIwMiAx4DIAMkAxUDCgMVAyQDJAMLAwoDDgMLAyADIQMlAx8DJQMOAyADIAMfAyUDJgMOAyUDJwMlAyEDIQMiAycDJgMlAygDJwMoAyUDKAMnAykDIgMjAykDKQMnAyIDKQMqAygDKwOJAooCigKOAisDiQIrA4cCLgMtAywDLwPiAuAC4gIvA+MC5wLjAi8DMgMxAzADNQM0AzMDMwM2AzUDNwM2AzMDOAM3AzMDOQM3AzgDOgM5AzgDOQM6AzsDPAM7AzoDNQM2Az0DPQM+AzUDNAM1Az4DPgM9Az8DPwNAAz4DQQM/Az0DPQNCA0EDQgM9AzYDNgM3A0IDQAM/A0MDQwNEA0ADRANDA0UDRQNGA0QDRwNFA0MDQwNIA0cDSANDAz8DPwNBA0gDSQM+A0ADQANKA0kDSgNAA0sDSwNMA0oDTANLA00DPgNJAzQDTgNBA0IDQgNPA04DTwNCAzcDNwM5A08DUANOA08DTwNRA1ADUQNPAzkDOQM7A1EDTgNQA1IDUgNTA04DQQNOA1MDUwNIA0EDSANTA1QDVANHA0gDVQNUA1MDUwNSA1UDWANXA1YDVgNZA1gDVwNYA1oDWANbA1oDXANZA1YDXQNcA1YDXANdA14DXwNeA10DYANaA1sDYQNgA1sDYgNgA2EDYwNiA2EDZANiA2MDZQNkA2MDZgNkA2UDZwNmA2UDaANkA2YDaANpA2QDaQNiA2QDaQNqA2IDYgNqA2ADawNqA2kDawNsA2oDbQNpA2gDbQNrA2kDbgNgA2oDbANuA2oDbgNaA2ADVwNaA24DbwNXA24DbwNuA2wDVgNXA28DcANrA20DcANxA2sDcQNsA2sDcQNyA2wDbANyA28DcwNyA3EDcwN0A3IDdQNxA3ADdQNzA3EDcgN2A28DdgNWA28DcgN0A3YDXQNWA3YDdwNdA3YDdAN3A3YDdwNfA10DcANtA3gDeQN4A20DeAN5A3oDewN6A3kDeQN8A3sDfQN7A3wDfAN+A30DfgN8A2YDZgN/A34DewN9A4ADgAOBA3sDegN7A4EDgQOAA4IDggODA4EDgwOCA4QDhAOFA4MDhQOEA4YDhAOHA4YDhgOHA4gDiAOJA4YDiQOIA4oDigOLA4kDgwOFA4wDjAOBA4MDgQOMA3oDjQOMA4UDhQOGA40DjgN6A4wDjAONA44DegOOA3gDjwN4A44DeAOPA3ADjgOQA48DkAOOA40DkQOPA5ADkAOSA5EDdQNwA48DjwORA3UDjQOTA5ADkgOQA5MDkwONA4YDhgOJA5MDlAOTA4kDkwOUA5IDiQOLA5QDlwOWA5UDmgOZA5gDmQObA5gDmAObA5wDnAOdA5gDnQOcA54DngOfA50DnwOeA6ADoAOhA58DogObA5kDogOZA6MDmQOaA6MDpAOiA6MDpAOjA6UDpgOiA6QDpgOnA6IDpwObA6IDpwOcA5sDqAOkA6UDqAOlA6kDRQOoA6kDRQOpA0YDqgOoA0UDqgOrA6gDqwOkA6gDqwOmA6QDrAOlA6MDrAOtA6UDrQOuA6UDrQOvA64DrwNNA64DmgOsA6MDsAOnA6YDsAOxA6cDsQOcA6cDsQOeA5wDsgOxA7ADsgOzA7EDswOeA7EDswOgA54DtAOrA6oDtAO1A6sDtQOmA6sDtQOwA6YDtgO1A7QDtgO3A7UDtwOwA7UDtwOyA7ADugO5A7gDaANmA3wDfAN5A2gDbQNoA3kDvQO8A7sDuwO+A70DvQO/A7wDwAO/A70DwQO8A78DwgO9A74DvgPDA8IDwgPEA70DwAO9A8QDxQPEA8IDxgPCA8MDwwPHA8YDwgPIA8UDxgPJA8IDxgPHA8oDygPLA8YDywPMA8YDywPKA80DzQPOA8sDzwPLA84D0APHA8MD0APRA8cD0APSA9EDwwPTA9AD0wPDA74DvgPUA9MD1APVA9MD1AO+A7sDuwPWA9QD1gPXA9QD0wPYA9AD2QPWA7sD1gPZA9oD2wPZA7sD3APbA7sDuwO8A9wD3AO8A90D3APdA94DwQPdA7wD2wPcA98D3wPgA9sD4QPcA94D3APhA98D3wPhA+ID4APfA+MD5APgA+MD5QPfA+ID3wPmA+MD5wPkA+MD4wPoA+cD6QPoA+MD6gPnA+gD6APrA+oD7APrA+gD7QPgA+QD7QPkA+4D7gPvA+0D8APgA+0D8APtA/ED8wPlA/ID9APzA/ID6wP2A/UD9QP4A/cD2QPwA/kD2QPbA/AD8APbA+AD+wPIA/oD+gP8A/sD/wP+A/0DAgQBBAAEAQQDBAAEBgQFBAQECQQIBAcEBwQKBAkECAQJBAsECwQMBAgEDAQLBA0EDQQOBAwEEQQQBA8EEAQSBA8EFAQTBM4DFgQVBBQEFQQWBBcEFgQYBBcEGQQYBBYEGAQZBBoEHQQcBBsEIAQfBB4EIQQeBB8EIgQeBCEEIgQjBB4EIgQhBCQEJAQlBCIEJQQmBCIEJwQlBCQEJQQnBCgEKAQpBCUEKQQqBCUELQQsBCsEMAQvBC4EMwQyBDEEMQQ0BDMENwQ2BDUEOgQ5BDgEOAQ7BDoEPAQ4BDkEOQQ9BDwEPgQ8BD0EPQQ/BD4EQgRBBEAEQARDBEIERgRFBEQESQRIBEcESgRIBEkESwRIBEoETgRNBEwEUQRQBE8ETwRSBFEEUgRPBFMEUwRPBFQEUwRVBFIEVQRTBFYEVgRTBFcEVgRYBFUEWARWBFkEVgRaBFkEWgRWBFsEXgRdBFwEYQRgBF8EYgRgBGEEYwRiBGEEZARiBGMEXwRgBGUEZQRmBF8EZgRlBGcEZwRoBGYEaQRiBGQEYgRpBGoEZARrBGkEbARgBGIEZQRgBG0EbQRuBGUEZQRuBGcEbwRnBG4EZwRvBHAEcQRnBHAEcARyBHEEdQR0BHMEcwR2BHUEdwR2BHMEcwR4BHcEdAR1BHkEeQR6BHQEegR5BHsEfAR7BHkEeARzBH0EfgR9BHMEfQR/BHgEcwSBBIAEgASCBHMEhQSEBIMEgwSGBIUEhgSHBIUEiASFBIcEhwSJBIgEiASJBIoEigSJBIsEjgSNBIwEkQSQBI8ElASTBJIElwSWBJUEmgSZBJgEnQScBJsEmwSeBJ0EnwSbBJwEnASgBJ8EoQSdBJ4EngSiBKEEowShBKIEowSiBKQEoAScBKUEnASmBKUEpQSnBKAEnASdBKgEnQSpBKgEnQShBKoEqgShBKMEqgSrBJ0EowSsBKoEowStBKwEowSuBK0ErQSuBK8EsgSxBLAEsASzBLIEtASyBLMEswS1BLQEtgSwBLEEsQS3BLYEtgS3BLgEuAS5BLYEtAS6BLIEuwSyBLoEugS0BLwEsgS+BL0EvwS9BL4EsgTABL4EwwTCBMEEwQTEBMMEwgTDBMUExQTDBMYExgTHBMUExwTGBMgEyATJBMcEzATLBMoEzwTOBM0E0gTRBNAE1QTUBNME0wTWBNUE1wTVBNYE1gTYBNcE2QTTBNQE1ATaBNkE2QTaBNsE3ATbBNoE1gTdBNgE1gTeBN0E3QTfBNgE0wTgBNYE4QTTBNkE2QTiBOEE4gTZBNsE2wTjBOIE2wTkBOME5ATbBOUE5QTmBOQE6QToBOcE5wTqBOkE5wToBOsE6wTsBOcE7QTpBOoE6gTuBO0E7QTuBO8E7wTwBO0E5wTsBPEE8gTnBPEE8QTsBPME9QTnBPQE5wT2BPQE+QT4BPcE+QT6BPgE9wT4BPsE+AT8BPsE+wT8BP0E/QT8BP4E/gT/BP0EAgUBBQAFBQUEBQMFCAUHBQYFCwUKBQkFDgUNBQwFEQUQBQ8FDwUSBREFEAURBRMFEwUUBRAFDwUVBRIFEgUVBRYFFgUVBRcFFwUYBRYFGQUQBRQFEAUZBRoFFAUbBRkFHAUPBRAFDwUcBR0FHgUVBQ8FFwUVBR4FDwUfBR4FHgUgBRcFFwUgBSEFIgUXBSEFIQUjBSIFJgUlBSQFJwUlBSYFJQUoBSQFJAUoBSkFKgUnBSYFKwUnBSoFLAUrBSoFLQUsBSoFKAUlBS4FLwUuBSUFLgUwBSgFJQUyBTEFMwUxBTIFMQU0BSUFNwU2BTUFNQU4BTcFOAU5BTcFOgU3BTkFOQU7BToFOwU8BToFOwU9BTwFQAU/BT4FQwVCBUEFRgVFBUQFSQVIBUcFSQVKBUgFSwVKBUkFRwVIBUwFTAVIBU0FTAVNBU4FTQVPBU4FUAVPBU0FUQVPBVAFUAVSBVEFUwVSBVAFVAVKBUsFVAVVBUoFWAVXBVYFVgVZBVgFWAVZBVoFWgVZBVsFWwVcBVoFWgVcBV0FXQVcBV4FXwVdBV4FYAVdBV8FYAVfBWEFYgVgBWEFYgVjBWAFZgVlBWQFaQVoBWcFbAVrBWoFbwVuBW0FbgVwBW0FcwVyBXEFdgV1BXQFeQV4BXcFdwV4BXoFegV4BXsFfAV7BXgFfQV8BXgFfQV4BX4FfgV4BX8FgAV/BXgFgAV4BYEFggWBBXgFggV4BYMFeQWDBXgFhgWFBYQFhwWEBYUFigWJBYgFjQWMBYsFkAWPBY4FkQWPBZAFkgWPBZEFjgWTBZAFkAWTBZQFlAWTBZUFlgWUBZUFlAWWBZcFlwWWBZgFmQWXBZgFmQWaBZcFkQWbBZIFnAWbBZEFnwWeBZ0FoAWdBZ4FoAWhBZ0FoQWgBaIFoAWjBaIFowWgBaQFowWkBaUFpAWmBaUFpwWmBaQFpwWoBaYFpwWpBagFqQWnBaoFrQWsBasFsAWvBa4FswWyBbEFtgW1BbQFtwW2BbQFugW5BbgFvQW8BbsFwAW/Bb4FvwXBBb4FwQXCBb4FwwW+BcIFxAW+BcMFxAXFBb4FxQXGBb4FxwW+BcYFxwXIBb4FyQW+BcgFwAW+BcoFyQXKBb4FzQXMBcsFzgXNBcsF0QXQBc8F1AXTBdIF"}, "a": {"v": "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", "n": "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", "i": "AgABAAAAAAADAAIAAwAAAAQABAAFAAMAAwAGAAIABwAGAAMABwADAAUACAAGAAcABwAJAAgAAgAGAAoACgALAAIAAQACAAsACwAMAAEADAALAA0ADQAOAAwADgANAA8ADgAPABAAEAAPABEAEQASABAADQALABMACgATAAsAFAATAAoACgAVABQAFQAKAAYABgAIABUADQATABYAFgAPAA0AEQAPABcADwAWABcAGAAXABYAFgAZABgAEwAZABYAEwAUABkAEQAXABoAGgAbABEAGwASABEAHAAbABoAGgAdABwAHgASABsAHwAYABkAGQAgAB8AIAAZABQAGAAfACEAIQAiABgAIgAXABgAGgAXACIAHQAaACIAFQAjABQAFAAjACAAFQAkACMAJAAVAAgACAAlACQAJgAlAAgACAAJACYAJwAmAAkAKAAnAAkAKQAnACgAKgApACgAKAArACoAKwAoAAkAKQAsACcALAApAC0ALgAtACkALgApACoACQAHACsAKgAvAC4AMAAuAC8AMAAtAC4ALwAxADAAMgAtADAAKwAzACoAKwAFADMABQArAAcANAAzAAUAMwA0ADUANgAzADUAMQAvADYAKgAzADYANgAvACoABQAEADQANwA2ADUANgA3ADEANQA4ADcAOwA6ADkAOQA8ADsAPAA5AD0APQA+ADwAPgA/ADwAPwA+AEAAQQA7ADwAPAA/AEEAQQBCADsAOwBCAEMAOgA7AEMAQgBEAEMARQBEAEIAQwBEAEYARgBHAEMAQwBHADoAQAA+AEgASABJAEAASgBJAEgASABLAEoAPgA9AEwATABIAD4ASwBIAEwATABNAEsATgBLAE0ATQBPAE4AUABOAE8ATwBRAFAAUgBQAFEAUQBTAFIATgBQAFQAVABVAE4AVQBLAE4ASgBLAFUASgBVAFYAVgBXAEoAVgBYAFcAWQBXAFgAVQBUAFoAWgBWAFUAVgBaAFsAWwBYAFYAXABXAFkAXABdAFcAXQBcAF4AXwBeAFwASQBdAF4AXgBAAEkAXQBJAEoASgBXAF0AQABeAGAAYABeAF8AYAA/AEAAPwBgAGEAYABiAGEAXwBiAGAAYgBjAGEAYQBBAD8AQQBhAGQAZABCAEEARQBCAGQAZABlAEUAZABmAGUAZgBhAGMAYQBmAGQAZwBlAGYAagBpAGgAaABrAGoAagBrAFoAawBbAFoAagBaAFQAVABsAGoAaQBqAGwAaQBsAG0AbQBsAFIAUgBuAG0AbgBSAFMAbgBTAG8AUgBsAFAAbABUAFAAcgBxAHAAcABzAHIAcwBwAHQAdAB1AHMAdQB0AHYAdgB3AHUAcwB1AHgAdQB5AHgAeQB1AHcAegB4AHkAeQB7AHoAeQB8AHsAdwB8AHkAfAB9AHsAcwB4AH4AfgByAHMAdABwAH8AfwBwAIAAgQB/AIAAgACCAIEAfwCBAIMAgwCEAH8AgABwAHEAcQCFAIAAggCAAIUAhQCGAIIAggCHAIEAhwCCAIgAiACCAIYAiQCHAIgAiQCKAIcAiwCHAIoAgQCHAIsAiwCDAIEAiACMAIkAiACNAIwAhgCNAIgAjgCMAI0AiwCKAI8AjwCQAIsAgwCLAJAAkQCDAJAAhACDAJEAkQCSAIQAhACSAHYAkwB2AJIAhAB2AHQAdAB/AIQAdwB2AJMAkwCUAHcAdwCUAJUAlQB8AHcAlgB8AJUAfACWAH0AfQCWAJcAlgCYAJcAfQCXAJkAmQB7AH0AmQCXAJoAmgCbAJkAmQCbAJwAnACdAJkAewCZAJ0AmwCaAJ4AmgCfAJ4AlwCfAJoAlwCYAJ8AnwCgAJ4AmwCeAKEAnACbAKEAnQB6AHsAegCdAKIAogCjAHoAeAB6AKMAfgB4AKMAoQCkAJwApQCcAKQApQCdAJwAogCdAKUApQCkAKYAqQCoAKcApwCqAKkApwCoAKsAqACsAKsApwCrAK0ArQCuAKcAqgCnAK4ArwCqAK4AsACqAK8ArwCxALAAsACxALIAsgCzALAAsACzALQAsAC0AKoAqQCqALQAtQC0ALMArQCrALYAqwC3ALYAtwCrAKwAtgC3ALgAtgC4ALkArAC6ALcAtwC6ALsAuwC4ALcAuAC7ALwAvQC4ALwAuQC4AL0AvQC8AL4AvgC/AL0AvgDAAL8AvwDAAMEAwgC9AL8AvQDCALkAwgC/AMMAwwC/AMEAvADEAL4AvADFAMQAxQC8ALsAxgDEAMUAxQDHAMYAuwDIAMUAyADHAMUAyADJAMcAygDJAMgAyADLAMoAywDIALsAuwC6AMsAzADLALoAzADKAMsArADMALoAzQDKAMwAzQDMAM4AzgDMAKwAzgDPAM0ArACoAM4A0ADOAKgA0ADPAM4AqQDQAKgAzwDQANEA0gDRANAA0wDSANAA0wDQAKkAqQC0ANMA0wC0ALUAtQDUANMA1ADSANMA1QDSANQA1wDWAMAAwADYANcA2ADAAL4AvgDEANgAxADZANgA2QDEAMYA2gDXANgA2ADZANoAwQDAANYA1gDbAMEA3ADBANsA2wDdANwAwQDcAMMA4ADfAN4A3gDhAOAA4ADhAB0AHQDhABwAHADhAOIA4gDjABwAGwAcAOMAGwDjAB4A3gDfAOQA3wDlAOQA3gDkAOYA5gDnAN4A4QDnAOIA4QDeAOcA4AAdAOgA6ADpAOAA6QDfAOAA6ADqAOkAIgDoAB0A6AAiAOsA7QDpAOwA7ADuAO0A7QDuAO8A7QDvAOUA7gDwAO8A5QDfAO0A6QDtAN8A8wDyAPEA9gD1APQA9wD1APYA9AD1APgA+AD5APQA+AD6APkA+wD5APoA/AD0APkA+QD9APwA/QD5APsA9AD8AP4A/gD2APQA+wD6AIkAiQCMAPsA/wD7AIwA+wD/AP0A/wCMAI4AAAH4APUA9QABAQABAQH1APcAAgEAAQEBAQEDAQIBBAEDAQEBAwEEAQUB9wAEAQEB+gCKAIkA+gAGAYoAAAEHAQYBCAGKAAYBBgH6APgA+AAAAQYBCwEKAQkBDgENAQwBEQEQAQ8BFAETARIBEgEVARQBFgESARMBEwEXARYBGAEWARcBFwEZARgBEgEWARoBGgEbARIBGwEVARIBHAEVARsBHQEYARkBGQEeAR0BGAEdAR8BHwEgARgBIAEWARgBGgEWASABIAEfASEBIQEiASABGgEgASIBFwETASMBIwEkARcBFwEkARkBJQEkASMBJgEkASUBHgEZASYBJgEZASQBJQEnASYBIwEoASUBIwEpASgBIwETASkBKQEqASgBFAEpARMBKwEmAScBJgErAR4BJwEsASsBKAEtASUBKAEuAS0BLgEoASoBLwEtAS4BLQEvATABMAExAS0BJQEtATEBMQEnASUBLgEyAS8BMwEyAS4BLgE0ATMBKgE0AS4BMQEwATUBNQE2ATEBJwE2ASwBJwExATYBOQE4ATcBNwE6ATkBOAE5ASIBIgEhATgBOQE7ASIBPAE7ATkBPAE5AToBIgE7ARoBOgE3AT0BPQE+AToBPgE/AToBOgE/ATwBQAE/AT4BQQE8AT8BPwFCAUEBQgE/AUABQwFBAUIBQwFEAUEBQQFEAUUBRQE7ATwBPAFBAUUBQgFGAUMBRwFGAUIBQAFHAUIBSAFGAUcBRQFEARwBHAEbAUUBGwEaATsBOwFFARsBSwFKAUkBSgFMAUkBSwFJAU0BTQFOAUsBTgFNAU8BUAFOAU8BUQFPAU0BTQFSAVEBSQFSAU0BUwFLAU4BTgFUAVMBVAFOAVABVQFKAUsBSwFTAVUBVgFVAVMBVgFTAVcBVwFTAVQBUAFPAVgBWAFZAVABWgFQAVkBUAFaAVQBWwFUAVoBVAFbAVcBWwFaAVwBWgFZAV0BXAFaAV0BVwFbAV4BXgFbAVwBXgFfAVcBXwFWAVcBYAFWAV8BYAFfAWEBYQFiAWABXQFjAVwBZAFcAWMBXAFkAV4BXgFkAWUBZQFmAV4BXwFeAWYBZgFhAV8BYwFnAWQBYQFmAWgBaAFpAWEBYQFpAWoBagFiAWEBawFlAWQBZAFnAWsBZQFrAWwBbAFtAWUBaAFmAW0BZgFlAW0BcAFvAW4BbgFxAXABUgFwAXEBcAFSAXIBcgFzAXABcwFvAXABUQFSAXEBUQFxAXQBdAF1AVEBTwFRAXUBTwF1AVgBbgFvAXYBbwF3AXYBdwFvAXgBcwF4AW8BeAF5AXcBbgF2AXoBegF7AW4BcQF7AXQBcQFuAXsBeAFzAXwBfAF9AXgBeAF9AXkBfQF+AXkBfwF8AXMBTAF/AXIBcgFJAUwBSQFyAVIBcgF/AXMBggGBAYABggGDAYEBhAGDAYIBgwGFAYEBhgGCAYABhwGCAYYBhwGEAYIBhwGGAYgBiQGGAYABhgGKAYgBiQGKAYYBiwGKAYkBjAGJAYABiQGNAYsBjAGNAYkBjgGNAYwBjwGMAYABjAGQAY4BjwGQAYwBkQGQAY8BjwGSAZEBkwGSAY8BkwGPAYABlAGSAZMBlQGTAYABlgGTAZUBlgGUAZMBlgGVAZcBmAGVAYABmQGVAZgBmQGXAZUBmQGYAZoBmwGYAYABmAGcAZoBmwGcAZgBnQGcAZsBngGbAYABmwGfAZ0BngGfAZsBoAGfAZ4BoQGeAYABgQGhAYABogGhAYEBogGBAYUBogGjAaEBpAGhAaMBpAGeAaEBpAGgAZ4BpQGgAaQBpQGmAaABpgGfAaABpwGiAYUBhQGoAacBnQGfAakBqQGfAaYBqQGqAZ0BqwGlAaQBpAGjAasBogGnAasBqwGjAaIBqAGFAawBhQGDAawBgwGtAawBrQGDAYQBrgGtAYQBhAGHAa4BrgGHAa8BrwGHAYgBrwGIAYoBigGwAa8BsAGKAYsBiwGxAbABsQGLAY0BjQGyAbEBsgGNAY4BjgGzAbIBswGOAZABkAG0AbMBtAGQAZEBkQG1AbQBtgG1AZEBkQGSAbYBtgGSAbcBtwGSAZQBuAG3AZQBuAGUAZYBuQG4AZYBlgGXAbkBuQGXAZkBmQG6AbkBugGZAZoBmgG7AboBuwGaAZwBnAG8AbsBvAGcAZ0BnQGqAbwBvwG+Ab0BvgG/AcABvgHAAcEBwgHAAb8BvgHDAb0BvgHEAcMBwQHEAb4BwwHEAcUBwwHGAb0BxwHDAcUBxwHGAcMBxwHIAcYBxgHJAb0BygHGAcgBygHJAcYBygHLAckByQHMAb0BzQHJAcsBzQHMAckBzQHOAcwBzwHMAc4BzwHQAcwBzAHQAb0BzwHRAdAB0AHSAb0B0AHTAdIB0QHTAdAB0gHTAdQB0gHVAb0B0gHWAdUB1AHWAdIB1QHWAdcB1QHYAb0B2QHVAdcB2QHYAdUB2QHaAdgB2AHbAb0B3AHYAdoB3AHbAdgB3AHdAdsB2wHeAb0B3gG/Ab0B3gHfAb8BvwHfAcIB4AHfAd4B3gHhAeAB2wHhAd4B3QHhAdsB4gHgAeEB4gHfAeAB4QHjAeIB4wHhAd0B3wHiAeQBwgHfAeQB5QHdAdwB3QHlAeMB3AHmAeUB5gHcAdoB2QHnAdoB6AHCAeQBwgHoAekB6QHAAcIBwAHpAeoB6gHBAcABwQHqAesB6wHEAcEB7AHnAdkB2QHXAewB7AHXAe0B1wHWAe0BxAHrAe4B7gHFAcQB7gHHAcUB7wHHAe4B1gHwAe0B8AHWAdQB8AHUAdMB0wHxAfAByAHHAe8B7wHyAcgB8gHKAcgBygHyAfMB8QHTAdEB0QH0AfEB9AHRAc8BzwH1AfQBywHKAfMB9gHLAfMBzQHLAfYB9gH3Ac0B9QHPAc4BzQH3Ac4BzgH4AfUBzgH3AfgB2gHnAfkB2gH5AeYB/AH7AfoB/QH7AfwB/QH8Af4B/QH/AfsBAAL8AfoBAQL8AQACAQL+AfwBAQIAAgICAwIAAvoBAAIEAgICAwIEAgACBQIEAgMCBgIDAvoBAwIHAgUCBgIHAgMCCAIHAgYCCQIGAvoBBgIKAggCCQIKAgYCCwIKAgkCDAILAgkCDAIJAg0CDQIJAvoBDAINAg4CDwINAvoBEAINAg8CEAIOAg0CEAIPAhECEgIPAvoBEwIPAhICEwIRAg8CEwISAhQCFQISAvoBFgISAhUCFgIUAhICFgIVAhcCGAIVAvoBGQIVAhgCGQIXAhUCGQIYAhoCGwIYAvoB+wEbAvoB+wEcAhsCGwIcAh0C/wEcAvsBGAIeAhoCGwIeAhgCHQIeAhsCHwIdAhwCHgIdAh8CHAIgAh8CIAIcAv8BHgIhAhoCHwIhAh4CGgIhAiICIwIXAhkCGQIkAiMCJAIZAhoCGgIiAiQC/wElAiACJgIlAv8B/wH9ASYCJgL9AScCJwL9Af4BKAInAv4BKAL+AQECKQIoAgECAQICAikCAgIqAikCBAIqAgICKgIEAgUCBQIrAioCKwIFAgcCBwIsAisCLAIHAggCCAItAiwCLQIIAgoCCgIuAi0CLgIKAi8CLwIKAgsCMAIvAgsCMAILAgwCMQIwAgwCDAIOAjECMQIOAhACEAIyAjECMgIQAhECEQIzAjICMwIRAjQCEQITAjQCEwI1AjQCNQITAhQCNgI1AhQCFAIWAjYCNgIWAhcCFwIjAjYCOQI4AjcCOQI6AjgCOAI6AjsCPAI6AjkCOAI9AjcCOAI+Aj0COwI+AjgCPQI+Aj8CPQJAAjcCQQI9Aj8CQQJAAj0CQQJCAkACQAJDAjcCRAJAAkICRAJDAkACRAJFAkMCQwJGAjcCRwJDAkUCRwJGAkMCRwJIAkYCSQJGAkgCSQJKAkYCRgJKAjcCSQJLAkoCSgJMAjcCSgJNAkwCSwJNAkoCTAJNAk4CTAJPAjcCTAJQAk8CTgJQAkwCTwJQAlECTwJSAjcCTwJTAlICUQJTAk8CUgJTAlQCUgJVAjcCVgJSAlQCVgJVAlICVgJXAlUCVQJYAjcCWAI5AjcCWQI5AlgCWQJYAloCWQI8AjkCWwJVAlcCWwJYAlUCWwJaAlgCWQJcAjwCPAJcAl0CXgJaAlsCXgJcAlkCWQJaAl4CWwJfAl4CXwJbAlcCVwJWAmACYAJhAlcCVwJhAl8CPAJdAmICYgI6AjwCOgJiAmMCYwI7AjoCOwJjAmQCZAI+AjsCPgJkAmUCZQI/Aj4CPwJlAmYCZgJBAj8CQgJBAmYCZwJCAmYCRAJCAmcCZwJoAkQCRAJoAkUCRQJoAmkCRwJFAmkCaQJqAkcCRwJqAmsCawJIAkcCSAJrAmwCbAJJAkgCSQJsAm0CbQJLAkkCbQJNAksCTQJtAm4CTgJNAm4CbwJOAm4CTgJvAnACcAJQAk4CUAJwAnECcQJRAlACUQJxAnICcgJTAlECcgJUAlMCcgJzAlQCcwJWAlQCYAJWAnMC"}};
const GAIT = {"w":{"c":1.235,"f":[[-0.096,0.041,-0.354,0.289,0.089,0.0,0.267,-0.457,-0.019,0.871,-0.05,0.035,-0.042,0.153,0.19,0.254,0.883,-0.095,-0.309,0.971,0.244],[-0.095,0.048,-0.354,0.362,0.089,0.0,0.226,-0.381,-0.013,0.866,-0.05,0.034,-0.041,0.165,0.193,0.259,0.879,-0.103,-0.3,0.973,0.258],[-0.094,0.066,-0.356,0.527,0.089,0.0,0.185,-0.228,-0.006,0.866,-0.05,0.033,-0.038,0.166,0.197,0.266,0.88,-0.106,-0.293,0.971,0.257],[-0.092,0.096,-0.36,0.744,0.089,0.0,0.144,-0.076,0.0,0.87,-0.05,0.03,-0.034,0.156,0.202,0.276,0.886,-0.103,-0.287,0.966,0.241],[-0.09,0.134,-0.365,0.967,0.089,0.0,0.104,0.0,0.007,0.876,-0.05,0.026,-0.029,0.137,0.208,0.288,0.895,-0.093,-0.282,0.959,0.211],[-0.089,0.174,-0.346,0.911,0.089,0.0,0.063,-0.0,0.013,0.886,-0.05,0.022,-0.022,0.112,0.213,0.301,0.906,-0.075,-0.277,0.952,0.17],[-0.089,0.208,-0.296,0.752,0.089,0.0,0.022,-0.0,0.02,0.895,-0.05,0.017,-0.015,0.084,0.216,0.314,0.918,-0.051,-0.271,0.949,0.126],[-0.089,0.232,-0.225,0.646,0.089,0.001,-0.018,0.007,0.025,0.905,-0.05,0.012,-0.007,0.054,0.216,0.325,0.931,-0.023,-0.265,0.948,0.085],[-0.089,0.242,-0.145,0.607,0.089,0.005,-0.057,0.033,0.03,0.912,-0.05,0.007,0.001,0.023,0.215,0.336,0.943,0.009,-0.258,0.948,0.047],[-0.089,0.232,-0.063,0.738,0.09,0.012,-0.093,0.08,0.035,0.917,-0.05,0.001,0.009,-0.008,0.211,0.343,0.954,0.043,-0.252,0.947,0.015],[-0.089,0.209,0.016,1.034,0.09,0.021,-0.127,0.14,0.038,0.917,-0.05,-0.005,0.017,-0.039,0.206,0.348,0.963,0.079,-0.246,0.943,-0.013],[-0.089,0.175,0.089,0.65,0.091,0.03,-0.161,0.207,0.039,0.913,-0.05,-0.01,0.024,-0.069,0.201,0.349,0.969,0.115,-0.241,0.935,-0.037],[-0.089,0.134,0.153,0.261,0.093,0.039,-0.193,0.275,0.039,0.906,-0.05,-0.015,0.03,-0.097,0.196,0.347,0.973,0.149,-0.237,0.925,-0.057],[-0.089,0.087,0.202,-0.048,0.094,0.046,-0.226,0.338,0.038,0.897,-0.05,-0.02,0.036,-0.123,0.191,0.343,0.976,0.18,-0.235,0.914,-0.074],[-0.089,0.044,0.237,-0.27,0.095,0.052,-0.26,0.39,0.035,0.888,-0.05,-0.025,0.04,-0.146,0.189,0.336,0.978,0.208,-0.234,0.902,-0.088],[-0.089,0.013,0.259,-0.407,0.096,0.056,-0.295,0.426,0.031,0.878,-0.05,-0.029,0.043,-0.165,0.188,0.328,0.978,0.23,-0.235,0.892,-0.1],[-0.089,0.0,0.267,-0.457,0.096,0.058,-0.334,0.44,0.026,0.871,-0.05,-0.032,0.044,-0.179,0.19,0.32,0.978,0.247,-0.238,0.885,-0.11],[-0.089,0.0,0.226,-0.377,0.095,0.059,-0.34,0.466,0.021,0.866,-0.05,-0.034,0.043,-0.187,0.193,0.311,0.977,0.256,-0.242,0.881,-0.118],[-0.089,0.002,0.186,-0.215,0.092,0.068,-0.353,0.544,0.014,0.866,-0.05,-0.035,0.04,-0.189,0.198,0.304,0.974,0.256,-0.249,0.883,-0.122],[-0.089,0.004,0.147,-0.049,0.09,0.093,-0.37,0.688,0.008,0.87,-0.05,-0.034,0.036,-0.184,0.203,0.296,0.969,0.243,-0.259,0.888,-0.12],[-0.09,0.007,0.108,0.045,0.089,0.133,-0.375,0.91,0.001,0.876,-0.05,-0.032,0.03,-0.171,0.208,0.289,0.962,0.217,-0.271,0.897,-0.112],[-0.09,0.01,0.069,0.068,0.089,0.175,-0.349,0.923,-0.006,0.886,-0.05,-0.028,0.024,-0.151,0.213,0.283,0.956,0.18,-0.285,0.908,-0.098],[-0.091,0.014,0.031,0.092,0.089,0.208,-0.296,0.752,-0.012,0.895,-0.05,-0.023,0.017,-0.128,0.215,0.276,0.951,0.14,-0.298,0.919,-0.078],[-0.091,0.018,-0.007,0.118,0.089,0.232,-0.225,0.646,-0.018,0.905,-0.05,-0.016,0.009,-0.101,0.216,0.27,0.95,0.1,-0.311,0.931,-0.052],[-0.092,0.022,-0.045,0.145,0.089,0.242,-0.145,0.607,-0.023,0.912,-0.05,-0.009,0.001,-0.072,0.215,0.264,0.949,0.064,-0.323,0.941,-0.023],[-0.093,0.025,-0.083,0.172,0.089,0.232,-0.062,0.738,-0.027,0.917,-0.05,-0.002,-0.007,-0.041,0.211,0.26,0.947,0.033,-0.332,0.95,0.011],[-0.093,0.029,-0.121,0.198,0.089,0.209,0.018,1.034,-0.03,0.917,-0.05,0.006,-0.015,-0.01,0.207,0.256,0.943,0.005,-0.338,0.956,0.046],[-0.094,0.032,-0.159,0.223,0.089,0.175,0.091,0.65,-0.031,0.913,-0.05,0.014,-0.022,0.022,0.202,0.253,0.935,-0.019,-0.34,0.96,0.083],[-0.095,0.035,-0.197,0.245,0.089,0.134,0.153,0.261,-0.031,0.906,-0.05,0.02,-0.029,0.053,0.198,0.25,0.924,-0.039,-0.338,0.963,0.12],[-0.095,0.038,-0.235,0.263,0.089,0.087,0.199,-0.048,-0.03,0.897,-0.05,0.026,-0.034,0.082,0.194,0.25,0.913,-0.056,-0.334,0.964,0.156],[-0.096,0.039,-0.274,0.277,0.089,0.044,0.233,-0.27,-0.027,0.888,-0.05,0.031,-0.038,0.109,0.191,0.25,0.901,-0.071,-0.327,0.966,0.189],[-0.096,0.04,-0.314,0.286,0.089,0.013,0.257,-0.407,-0.023,0.878,-0.05,0.034,-0.041,0.132,0.19,0.251,0.891,-0.084,-0.318,0.968,0.218]]},"j":{"c":4.89,"f":[[-0.089,0.396,-0.688,0.357,0.089,0.083,0.475,-0.593,0.019,0.869,-0.057,-0.01,0.095,0.684,0.458,0.352,1.202,-0.22,-0.172,1.027,0.494],[-0.089,0.403,-0.694,0.334,0.089,0.039,0.472,-0.595,0.019,0.829,-0.057,-0.01,0.096,0.685,0.458,0.352,1.163,-0.22,-0.172,0.99,0.497],[-0.089,0.375,-0.651,0.334,0.088,0.0,0.311,-0.008,0.018,0.779,-0.057,-0.009,0.091,0.629,0.449,0.368,1.096,-0.195,-0.201,0.952,0.484],[-0.089,0.32,-0.547,0.334,0.088,0.006,0.15,0.201,0.015,0.735,-0.057,-0.008,0.078,0.499,0.43,0.399,1.016,-0.132,-0.263,0.932,0.447],[-0.088,0.268,-0.391,0.334,0.089,0.019,-0.001,0.372,0.012,0.709,-0.057,-0.006,0.06,0.322,0.412,0.42,0.945,-0.041,-0.337,0.935,0.38],[-0.089,0.237,-0.206,0.491,0.089,0.032,-0.144,0.534,0.008,0.714,-0.057,-0.004,0.038,0.126,0.41,0.416,0.906,0.061,-0.399,0.966,0.287],[-0.089,0.236,-0.026,0.831,0.089,0.036,-0.299,0.647,0.003,0.749,-0.057,-0.002,0.016,-0.064,0.424,0.388,0.902,0.154,-0.437,1.02,0.181],[-0.089,0.244,0.143,0.633,0.089,0.083,-0.446,0.819,-0.001,0.799,-0.057,0.001,-0.006,-0.227,0.449,0.349,0.925,0.226,-0.446,1.084,0.08],[-0.089,0.253,0.265,0.266,0.089,0.195,-0.536,0.832,-0.005,0.851,-0.057,0.003,-0.025,-0.357,0.475,0.309,0.958,0.28,-0.436,1.144,-0.001],[-0.089,0.265,0.342,-0.007,0.089,0.241,-0.582,0.56,-0.008,0.896,-0.057,0.004,-0.042,-0.461,0.495,0.271,0.991,0.324,-0.416,1.196,-0.065],[-0.089,0.276,0.385,-0.189,0.089,0.275,-0.613,0.59,-0.011,0.927,-0.057,0.006,-0.056,-0.539,0.502,0.237,1.019,0.363,-0.398,1.233,-0.113],[-0.089,0.282,0.412,-0.316,0.089,0.292,-0.626,0.637,-0.013,0.942,-0.057,0.007,-0.067,-0.598,0.498,0.208,1.039,0.398,-0.381,1.251,-0.15],[-0.089,0.272,0.431,-0.411,0.089,0.308,-0.634,0.614,-0.015,0.943,-0.057,0.007,-0.075,-0.642,0.489,0.185,1.052,0.428,-0.369,1.255,-0.179],[-0.089,0.244,0.446,-0.482,0.089,0.327,-0.644,0.55,-0.016,0.936,-0.057,0.008,-0.081,-0.672,0.478,0.168,1.061,0.453,-0.36,1.249,-0.2],[-0.089,0.199,0.458,-0.534,0.089,0.35,-0.66,0.478,-0.017,0.922,-0.057,0.008,-0.084,-0.692,0.465,0.158,1.066,0.473,-0.355,1.234,-0.215],[-0.089,0.145,0.468,-0.569,0.089,0.373,-0.676,0.409,-0.017,0.9,-0.057,0.009,-0.086,-0.703,0.451,0.154,1.063,0.487,-0.353,1.21,-0.224],[-0.089,0.091,0.473,-0.588,0.089,0.39,-0.688,0.357,-0.017,0.869,-0.057,0.009,-0.087,-0.708,0.438,0.154,1.049,0.496,-0.353,1.178,-0.228],[-0.089,0.044,0.472,-0.595,0.089,0.398,-0.694,0.334,-0.017,0.829,-0.057,0.009,-0.087,-0.709,0.427,0.156,1.021,0.5,-0.354,1.135,-0.227],[-0.089,0.0,0.311,-0.008,0.089,0.337,-0.583,0.334,-0.015,0.779,-0.057,0.008,-0.079,-0.637,0.414,0.193,0.989,0.485,-0.373,1.064,-0.195],[-0.089,0.006,0.15,0.201,0.089,0.26,-0.38,0.334,-0.012,0.735,-0.057,0.006,-0.063,-0.476,0.402,0.269,0.973,0.439,-0.403,0.976,-0.121],[-0.089,0.023,-0.001,0.372,0.089,0.237,-0.193,0.425,-0.009,0.709,-0.057,0.004,-0.045,-0.274,0.399,0.349,0.977,0.36,-0.416,0.901,-0.021],[-0.089,0.038,-0.144,0.534,0.089,0.238,-0.061,0.643,-0.005,0.714,-0.057,0.003,-0.028,-0.074,0.404,0.406,1.006,0.26,-0.404,0.865,0.08],[-0.089,0.042,-0.299,0.647,0.089,0.238,0.042,0.849,-0.002,0.748,-0.057,0.001,-0.012,0.098,0.412,0.433,1.056,0.162,-0.375,0.874,0.167],[-0.089,0.089,-0.446,0.819,0.089,0.24,0.132,0.654,0.001,0.799,-0.057,-0.0,0.005,0.236,0.42,0.436,1.115,0.078,-0.341,0.912,0.237],[-0.089,0.201,-0.536,0.832,0.089,0.247,0.217,0.363,0.004,0.851,-0.057,-0.002,0.02,0.352,0.427,0.426,1.173,0.01,-0.305,0.957,0.295],[-0.089,0.246,-0.582,0.56,0.089,0.26,0.296,0.093,0.007,0.896,-0.057,-0.004,0.036,0.446,0.434,0.411,1.223,-0.042,-0.27,1.001,0.343],[-0.089,0.28,-0.613,0.59,0.089,0.27,0.36,-0.132,0.01,0.927,-0.057,-0.005,0.05,0.519,0.44,0.397,1.257,-0.086,-0.241,1.036,0.381],[-0.089,0.298,-0.626,0.637,0.089,0.276,0.406,-0.303,0.012,0.942,-0.057,-0.006,0.062,0.576,0.445,0.385,1.274,-0.123,-0.217,1.058,0.413],[-0.089,0.313,-0.634,0.614,0.089,0.266,0.436,-0.425,0.014,0.943,-0.057,-0.007,0.073,0.618,0.449,0.375,1.276,-0.153,-0.199,1.068,0.439],[-0.089,0.333,-0.644,0.55,0.089,0.236,0.455,-0.506,0.016,0.936,-0.057,-0.008,0.081,0.648,0.452,0.366,1.27,-0.178,-0.186,1.07,0.46],[-0.089,0.356,-0.66,0.478,0.089,0.19,0.467,-0.556,0.017,0.922,-0.057,-0.009,0.088,0.667,0.455,0.36,1.256,-0.197,-0.178,1.066,0.476],[-0.089,0.378,-0.676,0.409,0.089,0.134,0.474,-0.582,0.018,0.9,-0.057,-0.009,0.092,0.679,0.457,0.355,1.234,-0.211,-0.174,1.052,0.488]]}};
start();
})();
