// desk-configurator/js/scene.js
// Renderer, room, lights, and turning a state into meshes.
import { THREE, M, LED, TEX, group, put, box, cyl, rrect, extrude, bake, keep, tube } from './kit.js';
import * as Models from './models.js';
import * as K from './kin.js';
import { routeAll, port, spineEnds, plen, active, portUse } from './cables.js';
import { TYPES } from './state.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';

const V3 = THREE.Vector3, v3 = a => new V3(a[0], a[1], a[2]);
export const QUALITY = {
  low: { label: 'Fast', pr: 1, shadow: 1024, ao: false, n: 16, msaa: 2 }, medium: { label: 'Balanced', pr: 1.25, shadow: 2048, ao: true, n: 40, msaa: 4 },
  high: { label: 'High', pr: 2, shadow: 2048, ao: true, n: 110, msaa: 4 }, ultra: { label: 'Ultra', pr: 2, shadow: 4096, ao: true, n: 300, msaa: 8 },
};
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export class Scene3D {
  constructor(canvas, texBase) {
    RectAreaLightUniformsLib.init();
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace; r.info.autoReset = true;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(35, 1.6, 1, 900); this.desk = group(); this.room = group(); this.over = group(); this.scene.add(this.room, this.desk); this.desk.add(this.over);
    this.dev = {}; this.cab = {}; this.view = { mode: 'real', cables: null, xray: 0 }; this.n = 0; this.cost = []; this.shift = [0, 0];
    this.pm = new THREE.PMREMGenerator(r); this.lights(); this.texBase = texBase; this.sizes = [1, 1];
    const vs = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', flat = { depthTest: false, depthWrite: false, toneMapped: false };
    // weight comes only from k: additive glass leaves alpha above 1 in the frame, which would flip the blend
    this.accMat = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, k: { value: 1 } }, vertexShader: vs, fragmentShader: 'uniform sampler2D t;uniform float k;varying vec2 u;void main(){gl_FragColor=vec4(texture2D(t,u).rgb,k);}', transparent: true, ...flat }); this.fsq = new FullScreenQuad(this.accMat);
    this.outMat = new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, vertexShader: vs, fragmentShader: 'uniform sampler2D t;varying vec2 u;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}void main(){vec3 c=texture2D(t,u).rgb;gl_FragColor=vec4(c+(h(gl_FragCoord.xy)-.5)/255.,1.);}', ...flat });
  }
  async load(onStep) {
    const L = new THREE.TextureLoader(), get = async (n, srgb) => { const t = await L.loadAsync(`${this.texBase}${n}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(16, this.r.capabilities.getMaxAnisotropy()); if (srgb) t.colorSpace = THREE.SRGBColorSpace; onStep?.(); return t; };
    const [walnut, walnutR, oak, oakR] = await Promise.all([get('walnut', 1), get('walnut_r'), get('oak', 1), get('oak_r')]); this.tex = { walnut, walnutR, oak, oakR };
  }

  // ---- quality and render targets
  setQuality(q) { this.q = q; const Q = QUALITY[q]; for (const l of [this.key, this.dome]) { l.shadow.mapSize.setScalar(Q.shadow); l.shadow.map?.dispose(); l.shadow.map = null; } this.barL.shadow.mapSize.setScalar(Math.min(1024, Q.shadow)); this.barL.shadow.map?.dispose(); this.barL.shadow.map = null; this.resize(...this.sizes, true); }
  resize(w, h, force) { if (!w || !h || (!force && w === this.sizes[0] && h === this.sizes[1])) return; this.sizes = [w, h]; if (this.q) this.targets(w, h, Math.min(devicePixelRatio || 1, QUALITY[this.q].pr)); }
  targets(w, h, pr, msaa = QUALITY[this.q].msaa) {
    this.r.setPixelRatio(pr); this.r.setSize(w, h, false); const W = Math.round(w * pr), Hh = Math.round(h * pr), o = { type: THREE.HalfFloatType };
    this.comp?.dispose(); this.gtao?.dispose(); this.acc?.dispose(); this.acc = new THREE.WebGLRenderTarget(W, Hh, { ...o, depthBuffer: false });
    const c = this.comp = new EffectComposer(this.r, new THREE.WebGLRenderTarget(W, Hh, { ...o, samples: msaa })); c.setPixelRatio(1); c.setSize(W, Hh); c.renderToScreen = false; c.addPass(new RenderPass(this.scene, this.cam));
    if (QUALITY[this.q].ao) { const g = this.gtao = new GTAOPass(this.scene, this.cam, W, Hh); g.blendIntensity = .9; g.updateGtaoMaterial({ radius: 3.2, distanceExponent: 1.6, thickness: 2.5, scale: 1.15, samples: 16, screenSpaceRadius: false }); g.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, radiusExponent: 1.4, rings: 2, samples: 16 });
      const base = g.overrideVisibility.bind(g); g.overrideVisibility = () => { base(); this.scene.traverse(x => { if (x.userData.noAO) x.visible = false; }); }; c.addPass(g); } else this.gtao = null;
    c.addPass(new OutputPass()); this.cam.aspect = w / h; this.px = [W, Hh]; this.reset();
  }
  reset() { this.n = 0; }

  // ---- lights
  lights() {
    const S = this.scene, dl = (c) => { const l = new THREE.DirectionalLight(c, 1); l.castShadow = true; const q = l.shadow.camera; q.left = q.bottom = -66; q.right = q.top = 66; q.near = 10; q.far = 330; l.shadow.normalBias = .09; l.shadow.bias = -.0006; l.shadow.radius = 2.5; S.add(l, l.target); return l; };
    this.key = dl('#fff'); this.dome = dl('#fff'); const b = this.barL = new THREE.SpotLight('#ffe2bf', 1, 80, 1.12, .9, 2); b.castShadow = true; b.shadow.camera.near = 1; b.shadow.camera.far = 80; b.shadow.bias = -.002; b.shadow.normalBias = .05; b.shadow.radius = 4; this.desk.add(b, b.target);
    this.scrL = {}; for (const k of ['oled', 'nitro']) { const l = this.scrL[k] = new THREE.RectAreaLight('#cfe0ff', 0, 23, 13); this.desk.add(l); } this.bias = new THREE.RectAreaLight('#ffcf9f', 0, 24, 14); this.desk.add(this.bias);
    this.work = new THREE.DirectionalLight('#fff4e6', 0); S.add(this.work, this.work.target); this.pcL = new THREE.PointLight('#37bdf0', 0, 30, 2); this.desk.add(this.pcL); this.kbL = new THREE.PointLight('#5a86ff', 0, 5, 2); this.desk.add(this.kbL);
  }
  setLight(L) {
    const day = L.preset === 'day', eve = L.preset === 'evening'; this.lightState = L; const s = this.lp = day ? { key: 2.3, kc: '#fff3e2', kp: [-120, 95, 85], kj: 26, dome: 2.5, dc: '#eef3fa', env: .36, exp: .92 } : eve ? { key: .66, kc: '#ffe3c4', kp: [40, 100, 95], kj: 16, dome: .8, dc: '#fdeedd', env: .15, exp: 1.1 } : { key: .2, kc: '#ffd0a0', kp: [55, 100, 90], kj: 16, dome: .2, dc: '#b9c4d8', env: .1, exp: 1.45 };
    this.key.intensity = s.key; this.key.color.set(s.kc); this.dome.intensity = s.dome; this.dome.color.set(s.dc); this.r.toneMappingExposure = s.exp;
    this.env?.dispose(); const E = new THREE.Scene(), em = (c, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }), pl = (w, h, m, x, y, z, rx = 0, ry = 0) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); q.position.set(x, y, z); q.rotation.set(rx, ry, 0); E.add(q); };
    const t = day ? '#fdf6ec' : '#ffdfba'; pl(220, 100, em('#a89e90', .55), 0, 20, -60); pl(220, 100, em('#b5ab9c', .5), 0, 20, 110); pl(170, 100, em('#aaa193', .5), 110, 20, 25, 0, H); pl(170, 100, em('#aaa193', .5), -110, 20, 25, 0, H); pl(220, 170, em('#e6e2da', .75), 0, 70, 25, H); pl(220, 170, em('#7a5c40', .4), 0, -30, 25, H);
    if (day) { pl(62, 58, em('#f3f8ff', 9), -109, 26, 40, 0, H); for (const z of [40]) { pl(2, 58, em('#554c42', .4), -108, 26, z, 0, H); } pl(62, 2, em('#554c42', .4), -107.8, 26, 40, 0, H); pl(46, 22, em(t, 2.0), 40, 69, 60, H); } else { pl(34, 34, em(t, 7), 40, 69, 70, H); pl(16, 26, em('#ffc489', 4), 100, 10, 70, 0, H); }
    this.env = this.pm.fromScene(E, .012, 1, 400).texture; this.scene.environment = this.env; this.scene.environmentIntensity = s.env; this.envFix(); this.night = !day; this.place(); this.reset();
  }
  /** Surfaces that need more reflected room than the rest: glass, and walls the window does not reach. */
  envFix() { for (const [m, k] of [[M.glare, 1.9], [this.plainM, 2.6], [this.ceilM, 2.6]]) if (m) { m.envMap = this.env; m.envMapIntensity = this.lp.env * k; m.needsUpdate = true; } }
  /** Hidden by the owner, or not reached yet in the build guide. */
  off(id) { const q = this.view.layer; return !!this.state.dev[id].hide || !!q && !q.dev.has(id); }
  /** Lights that follow the equipment. */
  place() {
    const s = this.state, L = this.lightState; if (!s || !L) return; const dim = L.preset === 'day' ? 1 : L.preset === 'evening' ? 1 : .8;
    for (const k of ['oled', 'nitro']) { const v = s.dev[k], l = this.scrL[k], P = K.pose(s, k); l.width = v.dims.w; l.height = v.dims.h; l.position.copy(v3(K.toWorld(P, [0, 0, .06]))); l.lookAt(v3(K.toWorld(P, [0, 0, 20])).add(this.desk.position)); l.intensity = this.off(k) ? 0 : (k === 'oled' ? .11 : .42) * dim; l.color.set(k === 'oled' ? '#7fd0c0' : '#d9dde6'); }
    const b = s.dev.lightbar, P = K.pose(s, 'lightbar'); this.barP = P; this.barL.intensity = this.off('lightbar') || !L.bar || this.off(b.on) ? 0 : 2100 * L.barLevel; this.barAim(0); LED.bar.emissiveIntensity = L.bar ? 5 * L.barLevel : 0;
    const on = s.dev.oled.hide ? s.dev.nitro : s.dev.oled, O = K.pose(s, s.dev.oled.hide ? 'nitro' : 'oled'), dn = O.p; this.bias.width = on.dims.w * .8; this.bias.height = on.dims.h * .7; this.bias.position.set(dn[0], dn[1], dn[2] - on.dims.d - .8); this.bias.lookAt(new V3(dn[0], dn[1], -300).add(this.desk.position)); this.bias.intensity = L.bias && !(this.off('oled') && this.off('nitro')) ? ({ day: 1.8, evening: 1.7, night: 1.0 })[L.preset] : 0;
    const p = s.dev.pc, q = K.pose(s, 'pc'); this.pcL.position.copy(v3(K.toWorld(q, [-p.dims.w * .22, p.dims.h * .62, 1]))); this.pcL.intensity = this.off('pc') || !L.rgb ? 0 : 42; LED.ram.emissiveIntensity = L.rgb ? 2.2 : 0; LED.fan.emissiveIntensity = L.rgb ? .35 : 0; LED.pump.emissiveIntensity = L.rgb ? .5 : 0; LED.dock.emissiveIntensity = L.rgb ? 1.2 : 0; LED.kb.emissiveIntensity = L.rgb ? 1.4 : 0; LED.logo.emissiveIntensity = L.rgb ? .6 : 0;
    const kb = K.pose(s, 'keyboard'); this.kbL.position.copy(v3(K.toWorld(kb, [-s.dev.keyboard.dims.w / 2 - .5, .3, 1.6]))); this.kbL.intensity = this.off('keyboard') || !L.rgb ? 0 : 1.1;
  }
  barAim(u) { const P = this.barP, s = this.state; if (!P) return; const w = s.dev.lightbar.dims.w * .42; this.barL.position.copy(v3(K.toWorld(P, [u * w, .12, .42]))); this.barL.target.position.copy(v3(K.add(K.toWorld(P, [u * w, 0, .4]), [0, -20, 9]))); }

  // ---- room
  buildRoom(s) {
    this.room.clear(); const w = -s.desk.d / 2 - s.desk.wallGap, g = this.room, wallM = this.wallM ??= new THREE.MeshStandardMaterial({ color: '#b3a899', roughness: .93, bumpMap: TEX.paint, bumpScale: 1.1 }), W = 230, Hh = 102, D = 190; TEX.paint.repeat.set(22, 10);
    const pl = (a, b, m, x, y, z, rx, ry) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(a, b), m); q.position.set(x, y, z); q.rotation.set(rx, ry, 0); q.receiveShadow = true; g.add(q); return q; };
    this.backWall = group(); g.add(this.backWall); const bw = pl(W, Hh, wallM, 0, Hh / 2, w, 0, 0); this.backWall.add(bw); const f = pl(W, D + 130, this.floorM ??= (() => { const { oak, oakR } = this.tex; for (const t of [oak, oakR]) t.repeat.set(W / 52, (D + 130) / 52); return new THREE.MeshStandardMaterial({ map: oak, roughnessMap: oakR, roughness: .95, bumpMap: oakR, bumpScale: -.8 }); })(), 0, 0, w + D / 2 - 65, -H, 0);
    const plain = this.plainM ??= new THREE.MeshStandardMaterial({ color: '#b3a899', roughness: .95 }), ceil = this.ceilM ??= new THREE.MeshStandardMaterial({ color: '#e9e6e0', roughness: 1 }); pl(D, Hh, plain, -W / 2, Hh / 2, w + D / 2, 0, H); pl(D, Hh, plain, W / 2, Hh / 2, w + D / 2, 0, -H); pl(W, Hh, plain, 0, Hh / 2, w + D, 0, Math.PI); pl(W, D, ceil, 0, Hh, w + D / 2, H, 0);
    const bs = new THREE.Shape(); bs.moveTo(0, 0); bs.lineTo(.62, 0); bs.lineTo(.62, 4.3); bs.quadraticCurveTo(.6, 4.75, .32, 4.95); bs.lineTo(.2, 5.2); bs.lineTo(0, 5.2); const bm = this.baseM ??= new THREE.MeshStandardMaterial({ color: '#e8e5df', roughness: .42 }), bg = new THREE.ExtrudeGeometry(bs, { depth: W, bevelEnabled: false }), bb = put(this.backWall, bg, bm, W / 2, 0, w, 0, -H); bb.receiveShadow = bb.castShadow = true; for (const q of [-1, 1]) { const m = put(g, box(.6, 5.2, D, .1), bm, q * (W / 2 - .3), 2.6, w + D / 2); m.receiveShadow = true; } put(g, box(W, 5.2, .6, .1), bm, 0, 2.6, w + D - .3);
    const o = group(); put(o, box(2.75, 4.5, .2, .08), M.white, 0, 0, .08); for (const y of [-.8, .8]) { put(o, box(1.35, 1.12, .06, .3), M.whiteSoft, 0, y, .19); for (const x of [-.19, .19]) put(o, box(.07, .3, .03, .01, 1), M.port, x, y + .16, .22); put(o, cyl(.09, .03, 14), M.port, 0, y - .25, .22, H); } put(o, cyl(.09, .04, 14), M.steel, 0, 0, .19, H); bake(o); o.position.set(s.desk.outletX, s.desk.outletY - .8, w); this.backWall.add(o); this.wallZ = w; if (this.env) this.envFix();
  }

  // ---- state → meshes
  place3(g, P) { g.position.copy(v3(P.p)); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(v3(P.u[0]), v3(P.u[1]), v3(P.u[2]))); }
  sync(s, only) {
    this.state = s; const dk = JSON.stringify([s.desk.w, s.desk.d, s.desk.t, s.desk.min, s.desk.legX]), rk = JSON.stringify([s.desk.d, s.desk.wallGap, s.desk.outletX, s.desk.outletY]);
    if (rk !== this.rk) { this.rk = rk; this.buildRoom(s); }
    if (dk !== this.dk) { this.dk = dk; for (const o of [this.top, this.fr?.up, this.fr?.fl, this.fr?.mid]) o?.removeFromParent(); this.top = Models.desktop(s.desk, this.tex); this.fr = Models.frame(s.desk); this.desk.add(this.top, this.fr.up); this.scene.add(this.fr.fl, this.fr.mid); }
    const h = s.desk.height; this.desk.position.y = h; this.fr.mid.position.y = (1.4 + this.fr.S + h - s.desk.t - .2 - this.fr.S) / 2; this.setXray(this.view.xray);
    for (const id in this.dev) if (!s.dev[id]) { this.dev[id].g.removeFromParent(); delete this.dev[id]; }
    for (const id in s.dev) this.syncDev(s, id); const HS = this.dev.handset?.g.userData.show; HS?.(h.toFixed(1)); this.place(); this.cables(s, only); this.reset();
  }
  syncDev(s, id) {
    const v = s.dev[id], k = v.kind, mon = k === 'oled' || k === 'nitro', portrait = mon && Math.abs((((v.rz % 180) + 180) % 180) - 90) < 45, t = s.desk.t;
    const key = JSON.stringify([k, v.dims, portrait, k === 'pad' && s.padStyle, k === 'arm' && [v.model, v.pole, v.l1, v.l2, v.hinge, v.clampW, v.clampD, t], k === 'micarm' && [v.la, v.lb, t], k === 'hub' && s.hubPorts, k === 'strip' && s.stripOutlets]); let o = this.dev[id];
    if (o?.key !== key) {
      if (o) { o.g.removeFromParent(); o.g.traverse(m => { if (m.geometry && !m.isInstancedMesh) m.geometry.dispose(); }); } let g, P;
      if (mon) g = Models.monitor(k, v.dims, portrait); else if (k === 'arm') ({ g, P } = (v.pole ? Models.poleMount : Models.monitorArm)(v, t)); else if (k === 'micarm') ({ g, P } = Models.micBoom(v, t));
      else g = { pc: () => Models.pc(v.dims), keyboard: () => Models.keyboard(v.dims), pad: () => Models.mousePad(v.dims, s.padStyle), mouse: () => Models.mouse(v.dims), dock: () => Models.dock(v.dims), speaker: () => Models.speaker(v.dims, id !== 'spkL'), controller: () => Models.gamepad(v.dims), mesh: () => Models.wifi(v.dims), lightbar: () => Models.lightBar(v.dims), tray: () => Models.tray(v.dims, K.TRAY_GAP), hub: () => Models.hub(v.dims, s.hubPorts), strip: () => Models.strip(v.dims, s.stripOutlets), brick: () => Models.brick(v.dims), ctrlbox: () => Models.controlBox(v.dims), handset: () => Models.handset(v.dims), clip: () => Models.parkClip(v.dims) }[k]();
      g.traverse(m => { m.userData.dev = id; }); this.desk.add(g); o = this.dev[id] = { g, P, key };
    }
    o.g.visible = !this.off(id) && !(k === 'lightbar' && s.dev[v.on].hide) && !(k === 'arm' && s.dev[v.mon].hide); if (!o.g.visible) return; const at = (q, p, ry = 0, rz = 0) => { q.position.copy(v3(p)); q.rotation.set(0, ry, rz, 'YXZ'); }, yaw = (a, b) => Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
    if (k === 'arm') {
      const a = K.solveArm(s, id), P = o.P, A = K.ARM, B = a.B, up = [0, 1, 0], y = q => [B[0], q, B[2]], fwd = f => ({ u: [f, up, K.cross(f, up)] }), put3 = (n, p, f) => this.place3(P[n], { p, ...fwd(f) });
      at(P.clamp, y(0)); P.riser.visible = a.need > .02; at(P.riser, y(A.plate)); P.riser.scale.y = Math.max(.01, a.need); at(P.post, y(A.plate + a.need));
      if (a.pole) { const h = a.hy - A.drop; put3('collar', y(h), a.f); put3('l1', y(h), a.f); put3('joint', a.E, a.e); put3('l2', a.E, a.e); put3('knuckle', a.J, a.e); }
      else { P.post.scale.y = A.link + a.rise - A.plate - a.need; put3('l1', y(A.link + a.rise), a.f); put3('elbow', [a.E[0], A.block + a.rise, a.E[2]], a.e); const c = Math.cos(a.q.pitch * H / 90), n = Math.sin(a.q.pitch * H / 90), d = K.add(K.mul(a.e, c), [0, n, 0]); this.place3(P.l2, { p: a.H, u: [d, K.add(K.mul(a.e, -n), [0, c, 0]), K.cross(a.e, up)] }); put3('knuckle', a.J, a.e); }
      const m = s.dev[v.mon]; this.place3(P.neck, { p: a.T, u: K.axes(m.ry) }); this.place3(P.tilt, { p: a.T, u: K.axes(m.ry, m.rx) }); this.place3(P.plate, { p: a.T, u: a.M.u }); o.solve = a; return;
    }
    if (k === 'micarm') { const m = K.solveMic(s), P = o.P, dr = p => Math.hypot(p[0] - m.B[0], p[2] - m.B[2]), S = [m.B[0], m.y0, m.B[2]], an = (a, b) => Math.atan2(b[1] - a[1], dr(b) - dr(a)); at(P.clamp, m.B, { left: 0, right: Math.PI, rear: -H }[v.mount]); at(P.base, m.B); at(P.l1, S, -m.az, an(S, m.E)); at(P.l2, m.E, -m.az, an(m.E, m.J)); at(P.drop, m.J, -m.az); const z = m.f, x = K.norm(K.cross([0, 1, 0], z)); this.place3(P.mic, { p: m.mic, u: [x, K.cross(z, x), z] }); return; }
    this.place3(o.g, K.pose(s, id));
  }

  // ---- cables
  cables(s, only) {
    const R = routeAll(s, only); if (!only) for (const id in this.cab) if (!R[id]) { this.cab[id].g.removeFromParent(); delete this.cab[id]; }
    this.routes = only ? { ...this.routes, ...R } : R; for (const id in R) if (id !== '$') this.cable(s, id, R[id]); this.clips(); this.spine(s); this.paint();
  }
  cable(s, id, r) {
    const c = s.cables[id]; let o = this.cab[id]; if (!o) { const g = group(); this.desk.add(g); o = this.cab[id] = { g, mat: new THREE.MeshStandardMaterial({ roughness: .55 }) }; }
    o.g.clear(); o.tube?.dispose(); o.tube = tubeGeo(r.pts, r.r); const m = put(o.g, o.tube, o.mat); m.castShadow = m.receiveShadow = true;
    const white = new THREE.Color(c.color).getHSL({}).l > .5, kind = ref => { const [d, n] = ref.split('.'); return { ac: d === 'ctrlbox' ? 'barrel' : 'c13', out: 'plug', outlet: 'plug', pwr: d === 'mesh' ? 'usbc' : c.adapter ? 'barrel' : 'c13', video: 'dp', gpu1: 'dp', gpu2: 'dp', usb1: 'usb', port: 'usb', up: 'usb', audio: 'jack', link: 'jack', in: 'jack', in2: 'jack', usb: 'usbc' }[n] ?? 'barrel'; };
    const plug = (p, n, k) => { const q = Models.connector(k, white).clone(); q.position.copy(v3(p)); q.quaternion.setFromUnitVectors(new V3(0, 0, 1), v3(n).normalize()); o.g.add(q); }, e = r.gap ? { p: r.pts[0], n: K.sub(r.pts[Math.min(3, r.pts.length - 1)], r.pts[0]) } : r.A; plug(e.p, e.n, r.parked ? 'usbc' : kind(c.a)); plug(r.B.p, r.B.n, kind(c.b));
    if (r.coil) put(o.g, box(.55, r.coil.h + .1, .34, .06), M.felt, r.coil.x, r.coil.y - r.coil.h / 2, r.coil.z).castShadow = true; o.g.traverse(x => { x.userData.cable = id; });
  }
  has(cable) { const q = this.view.layer; return !q || q.cables.has(cable); }
  clips() { const P = Object.entries(this.routes).filter(([k]) => k !== '$' && this.has(k)).flatMap(([, r]) => r.clips.map(p => [...p, r.r])); this.clipM?.removeFromParent(); const g = this.clipG ??= box(.62, .5, .34, .07), m = this.clipM = new THREE.InstancedMesh(g, M.black, P.length), q = new THREE.Matrix4(), t = this.state.desk.t; P.forEach((p, i) => { const h = -t - p[1] + p[3] + .1; q.makeScale(1, h / .5, 1).setPosition(p[0], -t - h / 2, p[2]); m.setMatrixAt(i, q); }); m.castShadow = true; m.frustumCulled = false; this.desk.add(m); }
  spine(s) {
    const r = this.routes.main, p = r?.spine?.pts; if (!p || !this.has('main')) { if (this.spineM) this.spineM.visible = false; return; } const n = Math.max(8, Math.round(s.spine.len / .72)); if (!this.spineM || this.spineM.count !== n) { this.spineM?.removeFromParent(); this.spineM = Models.spineLinks(n); this.desk.add(this.spineM); } this.spineM.visible = true;
    const L = plen(p), m = new THREE.Matrix4(), up = new V3(0, 1, 0), q = new THREE.Quaternion(); let k = 1, acc = 0; for (let i = 0; i < n; i++) { const d = (i + .5) / n * L; while (k < p.length - 1 && acc + K.dist(p[k - 1], p[k]) < d) { acc += K.dist(p[k - 1], p[k]); k++; } const a = v3(p[k - 1]), b = v3(p[k]), e = b.clone().sub(a), l = e.length(); q.setFromUnitVectors(up, e.normalize()); m.compose(a.addScaledVector(e, Math.min(l, d - acc)), q, new V3(1, 1, 1)); this.spineM.setMatrixAt(i, m); } this.spineM.instanceMatrix.needsUpdate = true; this.spineM.userData.dev = null;
  }
  /** Colours and ghosting for the current cable view. */
  paint() {
    const { mode, cables, layer } = this.view, s = this.state, focus = cables ? new Set(cables) : layer?.hot; for (const id in this.cab) { const o = this.cab[id], c = s.cables[id], r = this.routes[id], hot = focus?.has(id), dimmed = mode === 'isolate' && focus && !hot, m = o.mat; const coded = mode !== 'real' || layer && hot; o.g.visible = this.has(id);
      m.color.set(coded ? TYPES[c.type].color : c.color); m.emissive.set(r?.status === 'short' ? '#ff2a1a' : hot ? TYPES[c.type].color : coded ? TYPES[c.type].color : '#000'); m.emissiveIntensity = r?.status === 'short' ? .7 : hot ? .55 : coded ? .16 : 0; m.transparent = dimmed; m.opacity = dimmed ? .07 : 1; m.depthWrite = !dimmed; m.needsUpdate = true; o.g.children.forEach((x, i) => { if (i) x.visible = !dimmed; else { x.castShadow = !dimmed; x.userData.noAO = dimmed; } }); }
    this.reset();
  }
  setXray(x) { this.view.xray = x; for (const m of this.top?.userData.mats ?? []) { const t = x > .01; if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; } m.opacity = 1 - x * .84; m.depthWrite = !t; } if (this.top) this.top.traverse(o => { if (o.isMesh) { o.castShadow = x < .5 && o.geometry.type !== 'PlaneGeometry'; o.userData.noAO = x > .01; } }); this.reset(); }

  // ---- frame
  sample(still) {
    const i = this.n, lp = this.lp, c = this.cam, j = still && i ? [halton(i, 2) - .5, halton(i, 3) - .5] : [0, 0], u = still && i ? [halton(i, 5), halton(i, 7), halton(i, 11), halton(i, 13)] : [.5, .5, .0, .5], [W, Hh] = this.px, mid = new V3(0, this.state.desk.height * .7, 0);
    c.setViewOffset(W, Hh, j[0] - this.shift[0] * W, j[1] - this.shift[1] * Hh, W, Hh); this.key.position.set(lp.kp[0] + (u[0] - .5) * lp.kj * .4, lp.kp[1] + (u[1] - .5) * lp.kj * 1.8, lp.kp[2] + (u[0] - .5) * lp.kj * 2).add(mid.clone().setY(0)); this.key.target.position.copy(mid);
    const a = u[2] * 2 * Math.PI, rr = Math.sqrt(u[3]) * .96, d = still && i ? new V3(Math.cos(a) * rr, Math.sqrt(1 - rr * rr) + .12, Math.sin(a) * rr) : new V3(-.18, 1, .42); if (d.z < -.25) d.z *= -1; d.normalize(); this.dome.position.copy(mid).addScaledVector(d, 170); this.dome.target.position.copy(mid);
    const below = Math.min(1, Math.max(0, (this.state.desk.height - c.position.y) / 6 + .2)), back = c.position.z < this.wallZ ? .8 : 0; this.work.intensity = Math.max(below, back, this.view.xray * .5) * (this.night ? 1.1 : 1.9); this.work.position.copy(c.position).add(new V3(10, 0, 0)); this.work.target.position.set(0, this.state.desk.height + 4, -4);
    this.barAim(still && i ? (halton(i, 17) - .5) * 2 : 0); this.backWall.visible = c.position.z > this.wallZ; this.comp.render(0);
  }
  render(moving) {
    const N = QUALITY[this.q].n; if (moving) this.n = 0; if (this.n >= N) return false; const t = performance.now(), r = this.r; this.sample(!moving); const tex = this.comp.readBuffer.texture; r.autoClear = false;
    this.accMat.uniforms.t.value = tex; this.accMat.uniforms.k.value = 1 / (this.n + 1); r.setRenderTarget(this.acc); this.fsq.material = this.accMat; this.fsq.render(r); r.setRenderTarget(null); this.outMat.uniforms.t.value = this.acc.texture; this.fsq.material = this.outMat; this.fsq.render(r); r.autoClear = true; this.n++; this.ms = performance.now() - t; return true;
  }
  /** High-resolution still. Yields to the page between samples. */
  async still(w, h, n, onStep) {
    const keepN = this.sizes, sh = this.shift, fov = this.cam.fov; this.busy = true; this.shift = [0, 0]; this.targets(w, h, 1, 4); this.fit(w / h); this.cam.updateProjectionMatrix();
    const Q = QUALITY[this.q], was = Q.n; Q.n = n; try { for (let i = 0; i < n; i++) { this.render(false); if (i % 4 === 3) { onStep?.((i + 1) / n); await new Promise(r => setTimeout(r)); } } return await new Promise(r => this.r.domElement.toBlob(r, 'image/png')); } finally { Q.n = was; this.shift = sh; this.cam.fov = fov; this.targets(...keepN, Math.min(devicePixelRatio || 1, Q.pr)); this.fit(); this.busy = false; }
  }
  /** Widen the lens on narrow screens so a preset always frames the desk. */
  fit(aspect = this.sizes[0] / this.sizes[1]) { const f = this.baseFov ?? 35, k = Math.max(1, 1.55 / aspect); this.cam.fov = Math.min(95, 2 * Math.atan(Math.tan(f * Math.PI / 360) * k) * 180 / Math.PI); this.cam.aspect = aspect; this.cam.updateProjectionMatrix(); this.reset(); }
}
const H = Math.PI / 2;

/** Tube along dense points with minimal-twist frames. */
export function tubeGeo(P, r, n = 9) {
  const N = P.length, pos = new Float32Array(N * n * 3), nor = new Float32Array(N * n * 3), I = new Uint32Array((N - 1) * n * 6); let t0 = K.norm(K.sub(P[1], P[0])), u = K.norm(K.cross(t0, Math.abs(t0[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), q = 0;
  for (let i = 0; i < N; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(N - 1, i + 1)], t = K.norm(K.sub(b, a)); u = K.sub(u, K.mul(t, K.dot(u, t))); u = K.len(u) < 1e-4 ? K.norm(K.cross(t, [.3, .8, .5])) : K.norm(u); const w = K.cross(t, u);
    for (let j = 0; j < n; j++) { const A = j / n * 2 * Math.PI, c = Math.cos(A), s = Math.sin(A), k = (i * n + j) * 3; for (let m = 0; m < 3; m++) { const d = u[m] * c + w[m] * s; nor[k + m] = d; pos[k + m] = P[i][m] + d * r; } if (i < N - 1) { const x = i * n + j, y = i * n + (j + 1) % n; I.set([x, y, x + n, y, y + n, x + n], q); q += 6; } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); return g;
}
