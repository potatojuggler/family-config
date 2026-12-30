// desk-configurator/js/kit.js
// Modelling helpers and shared materials.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export { THREE };

const std = (color, roughness, metalness = 0, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
const phys = (color, roughness, metalness, o) => new THREE.MeshPhysicalMaterial({ color, roughness, metalness, ...o });

/** Fine moulded-plastic grain, used as a bump map so matte plastic does not look like CG. */
function speckle(n, lo, hi, blur = 0) {
  const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), d = x.createImageData(n, n);
  for (let i = 0; i < n * n; i++) { const v = lo + Math.random() * (hi - lo); d.data.set([v, v, v, 255], i * 4); } x.putImageData(d, 0, 0);
  if (blur) { const o = document.createElement('canvas'); o.width = o.height = n; o.getContext('2d').drawImage(c, 0, 0); x.filter = `blur(${blur}px)`; for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) x.drawImage(o, i * n, j * n); x.filter = 'none'; }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const grain = speckle(256, 90, 165, .6), paint = speckle(512, 0, 255, 5), weave = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#666'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 32; i++) for (let j = 0; j < 32; j++) { const v = (i + j) % 2 ? 150 + Math.random() * 40 : 60 + Math.random() * 40; x.fillStyle = `rgb(${v},${v},${v})`; x.beginPath(); x.ellipse(i * 4 + 2, j * 4 + 2, (i + j) % 2 ? 2.1 : 1.3, (i + j) % 2 ? 1.3 : 2.1, 0, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
})();
export const TEX = { grain, paint, weave };

export const M = {
  black: std('#131314', .58, 0, { bumpMap: grain, bumpScale: .25 }), blackSoft: std('#1b1b1d', .78, 0, { bumpMap: grain, bumpScale: .4 }), blackGloss: phys('#070708', .22, 0, { clearcoat: .6, clearcoatRoughness: .15 }),
  powder: std('#1d1d1f', .55, .25, { bumpMap: grain, bumpScale: .5 }), steel: std('#8d9094', .34, 1), silver: std('#c9ccd0', .22, 1), dark: std('#26272a', .5, .55),
  white: std('#dcdad4', .5, 0, { bumpMap: grain, bumpScale: .12 }), whiteSoft: std('#d3d1cb', .66, 0, { bumpMap: grain, bumpScale: .25 }), whiteMetal: std('#dedcd7', .36, .08), grey: std('#97968f', .8), greyGrip: std('#b1afa8', .85, 0, { bumpMap: weave, bumpScale: .5 }),
  rubber: std('#0c0c0d', .92), gold: std('#c08a3e', .3, 1), goldDark: std('#8a5f28', .42, 1), foam: std('#54565a', 1, 0, { bumpMap: grain, bumpScale: 2 }),
  pcb: std('#0d0f11', .55, .1), chip: std('#101114', .35, .1), port: std('#050506', .5), portMetal: std('#7e8084', .35, 1), radFin: std('#0c0c0d', .7, .5),
  label: std('#d9d8d2', .6), under: std('#a07a58', .7), felt: std('#1a1a1c', 1),
  tint: new THREE.MeshBasicMaterial({ color: '#030405', transparent: true, opacity: .2, depthWrite: false }),
  glare: phys('#000000', .035, 0, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, envMapIntensity: 1.15 }),
  riser: std('#c8432c', .5, 0, { emissive: '#c8432c', emissiveIntensity: .12 }),
};
export const glow = (color, k = 1) => new THREE.MeshStandardMaterial({ color: '#0a0a0a', emissive: color, emissiveIntensity: k, roughness: .6 });
export const LED = { ram: glow('#2fc8f5', 2.2), fan: glow('#1c8fc4', .35), pump: glow('#8fdcff', .5), dock: glow('#7e7bff', 1.4), kb: glow('#5a86ff', 1.5), hub: glow('#3a5cff', 2.2), green: glow('#39e06a', 2), bar: glow('#ffe2b8', 6), wifi: glow('#eaf4ff', .5), logo: glow('#4fd0a0', .7), white: glow('#e8edf5', .8) };

export const group = (...k) => { const g = new THREE.Group(); if (k.length) g.add(...k); return g; };
export const box = (w, h, d, r = .04, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
export const cyl = (r, h, n = 40, r2 = r) => new THREE.CylinderGeometry(r2, r, h, n);
export const lathe = (p, n = 72) => new THREE.LatheGeometry(p.map(q => new THREE.Vector2(q[0], q[1])), n);
export const tube = (p, r, seg = 40, n = 10) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map(q => new THREE.Vector3(...q))), seg, r, n);
/** Bevelled cylinder standing on y = 0. */
export const puck = (r, h, b = .06, n = 48) => lathe([[0, 0], [r - b, 0], [r - b * .3, b * .3], [r, b], [r, h - b], [r - b * .3, h - b * .3], [r - b, h], [0, h]], n);
export function put(g, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; }
export function rrect(w, h, r, S = THREE.Shape) { const s = new S(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); return s; }
export const extrude = (shape, depth, bevel = 0, seg = 3, curve = 12) => new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: seg, curveSegments: curve }).translate(0, 0, bevel);

/** Bake a model down to one mesh per material. Anything flagged keep (or not a plain mesh) is left alone. */
export function bake(g) {
  g.updateMatrixWorld(true); const inv = g.matrixWorld.clone().invert(), by = new Map(), gone = [];
  g.traverse(o => { if (!o.isMesh || o.userData.keep || o.isInstancedMesh) return; let p = o.parent; while (p && p !== g) { if (p.userData.keep) return; p = p.parent; }
    let q = o.geometry; q = q.index ? q.toNonIndexed() : q.clone(); for (const k in q.attributes) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); q.morphAttributes = {};
    if (!q.attributes.uv) q.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2)); q.clearGroups();
    const m = inv.clone().multiply(o.matrixWorld); q.applyMatrix4(m);
    if (m.determinant() < 0) for (const a of Object.values(q.attributes)) { const n = a.itemSize, v = a.array; for (let i = 0; i < a.count; i += 3) for (let c = 0; c < n; c++) { const t = v[(i + 1) * n + c]; v[(i + 1) * n + c] = v[(i + 2) * n + c]; v[(i + 2) * n + c] = t; } }
    (by.get(o.material) ?? by.set(o.material, []).get(o.material)).push(q); gone.push(o); });
  gone.forEach(o => o.removeFromParent()); for (const [mat, list] of by) { const m = new THREE.Mesh(mergeGeometries(list), mat); list.forEach(l => l.dispose()); g.add(m); }
  g.traverse(o => { if (o.isMesh) { const t = o.material.transparent; o.castShadow = !t && !o.userData.noShadow; o.receiveShadow = !t; if (t) o.userData.noAO = true; } }); return g;
}
export const keep = o => (o.userData.keep = true, o);

/** Smooth organic shape from a distance function: surface nets, then each vertex pulled onto the surface. */
export function sdf(f, lo, hi, step) {
  const n = lo.map((v, i) => Math.ceil((hi[i] - v) / step) + 1), [nx, ny, nz] = n, V = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k), at = (i, j, k) => [lo[0] + i * step, lo[1] + j * step, lo[2] + k * step];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) V[id(i, j, k)] = f(...at(i, j, k));
  const grad = p => { const e = step * .2, g = [f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)], l = Math.hypot(...g) || 1; return [g.map(v => v / l), l / (2 * e)]; };
  const cell = new Int32Array(nx * ny * nz).fill(-1), P = [], N = [], I = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let c = 0, s = [0, 0, 0]; const C = []; for (let q = 0; q < 8; q++) C.push([i + (q & 1), j + (q >> 1 & 1), k + (q >> 2)]);
    for (const [a, b] of EDGES) { const A = V[id(...C[a])], B = V[id(...C[b])]; if ((A < 0) === (B < 0)) continue; const t = A / (A - B), pa = at(...C[a]), pb = at(...C[b]); c++; s = s.map((v, m) => v + pa[m] + (pb[m] - pa[m]) * t); }
    if (!c) continue; let p = s.map(v => v / c); for (let q = 0; q < 2; q++) { const [g, l] = grad(p), d = f(...p) / Math.max(l, .3); p = p.map((v, m) => v - g[m] * d); }
    cell[id(i, j, k)] = P.length / 3; P.push(...p); N.push(...grad(p)[0]);
  }
  const quad = (a, b, c, d, fl) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; fl ? I.push(a, b, c, a, c, d) : I.push(a, c, b, a, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = V[id(i, j, k)] < 0; if (a !== V[id(i + 1, j, k)] < 0) quad(cell[id(i, j - 1, k - 1)], cell[id(i, j, k - 1)], cell[id(i, j, k)], cell[id(i, j - 1, k)], a);
    if (a !== V[id(i, j + 1, k)] < 0) quad(cell[id(i - 1, j, k - 1)], cell[id(i - 1, j, k)], cell[id(i, j, k)], cell[id(i, j, k - 1)], a);
    if (a !== V[id(i, j, k + 1)] < 0) quad(cell[id(i - 1, j - 1, k)], cell[id(i, j - 1, k)], cell[id(i, j, k)], cell[id(i - 1, j, k)], a);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return g;
}
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };

export function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
export const text = (s, w, h, { size = 64, color = '#fff', weight = 600, font = 'Arial, sans-serif', px = 128, align = 'center', emissive } = {}) => {
  const t = canvasTex(Math.round(px * w / h), px, (x, W, H) => { x.fillStyle = color; x.font = `${weight} ${size}px ${font}`; x.textAlign = align; x.textBaseline = 'middle'; s.split('\n').forEach((l, i, a) => x.fillText(l, align === 'left' ? 4 : W / 2, H / 2 + (i - (a.length - 1) / 2) * size * 1.05)); });
  const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: .5, depthWrite: false, ...(emissive ? { emissive: '#fff', emissiveMap: t, emissiveIntensity: emissive } : {}) }); return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
};
