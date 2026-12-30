// desk-configurator/js/main.js
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { baseState, keepMeasured, KINDS, TYPES, label } from './state.js';
import * as K from './kin.js';
import { planLengths, active, routeAll } from './cables.js';
import * as P from './plan.js';
import { Scene3D, QUALITY } from './scene.js';
import { UI } from './ui.js';

const $ = i => document.getElementById(i), V3 = THREE.Vector3, clone = o => JSON.parse(JSON.stringify(o)), calm = matchMedia('(prefers-reduced-motion:reduce)').matches, params = new URLSearchParams(location.search);
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window or full */ } } };
function fresh() { const s = baseState(); planLengths(s); return s; }
/** Load a save. Older ones held setups that are gone, so they open as the default with everything the owner measured. */
const upgrade = s => {
  const b = fresh(), fill = (t, d) => { for (const k in d) if (!(k in t)) t[k] = clone(d[k]); else if (d[k] && typeof d[k] === 'object' && !Array.isArray(d[k]) && t[k]) fill(t[k], d[k]); return t; };
  if (s.v !== 2 && s.name !== 'Side by side, angled') { keepMeasured(s, b); planLengths(b); return b; }
  return Object.assign(fill(clone(s), b), { v: 2 });
};

const H = () => app.s.desk.height;
const CAMS = {
  seated: { name: 'Seated', fov: 60, at: s => { const e = K.eye(s); return [[e[0], e[1] + H(), e[2] + 3], [s.dev.oled.x, H() + 8, s.dev.oled.z]]; } },
  front: { name: 'Front', fov: 32, at: () => [[0, H() + 13, 134], [0, H() + 6, 0]] }, left: { name: 'Left', fov: 34, at: () => [[-82, H() + 38, 92], [-1, H() + 6, 0]] }, right: { name: 'Right', fov: 34, at: () => [[86, H() + 36, 88], [2, H() + 6, 0]] },
  top: { name: 'Top', fov: 34, at: () => [[0, H() + 124, 6], [0, H(), 0]] }, rear: { name: 'Rear', fov: 36, at: () => [[34, H() + 26, -112], [2, H() + 5, 0]] }, under: { name: 'Underside', fov: 50, at: s => [[-3, Math.max(2.5, H() - 26), 30], [4, H() - 2, -5]] },
  cables: { name: 'Cable close-up', fov: 40, at: s => { const c = app.selCable && app.R[app.selCable]?.coil, x = c?.x ?? s.dev.trayData.x, y = H() - 5; return [[x - 9, y - 11, 19], [x, y + 1, -7]]; } }, free: { name: 'Free', fov: 0 },
};

const app = window.desk = {
  CAMS, s: null, sel: null, selCable: null, hist: [], fut: [], R: {}, C: [], M: [], layouts: [], lines: [], tags: [], step: 0, trace: null, pair: ['oled', 'nitro'], tape: null, shotSize: '3840x2160', db: null,

  // ---- state
  setPath(path, v, done) {
    if (path.startsWith('joint.')) { const [, id, j] = path.split('.'); return this.change(s => { K.setJoint(s, id, j, v); }, { commit: done }); }
    this.change(s => {
      const k = path.split('.'), last = k.pop(), o = k.reduce((q, x) => q[x], s); o[last] = v; const [r, id, f] = path.split('.');
      if (r === 'dev' && f === 'dims') (s.dev[id].src ??= {})[last] = 'you'; if (r === 'dev' && /^(hinge|hMin|hMax|l1|l2|load)$/.test(f)) (s.dev[id].src ??= {})[f] = 'you';
      if (r === 'dev' && f === 'x' && s.dev[id].kind === 'tray') this.carry(s, id, this.prev);
      if (r === 'cables' && f === 'adapter') { const b = id === 'oledPower' ? 'brickOled' : 'brickNitro', ac = id === 'oledPower' ? 'oledAC' : 'nitroAC'; s.dev[b].hide = !v; s.cables[ac].on = v; s.cables[id].b = v ? b + '.dc' : 'strip.out'; s.cables[id].len = s.cables[ac].len = null; this.fillLengths(s); }
      if (r === 'cables' && f === 'on' && v) this.fillLengths(s); if (path.endsWith('.mount')) this.remount(s); if (path === 'desk.min') s.desk.height = Math.max(v, s.desk.height); if (path === 'desk.max') s.desk.height = Math.min(v, s.desk.height);
    }, { commit: done });
  },
  /** Things lying in a tray travel with it. */
  carry(s, id, from) { const t = s.dev[id], dx = t.x - from.dev[id].x, dz = t.z - from.dev[id].z; for (const k in s.dev) { const v = s.dev[k], p = from.dev[k]; if (k === id || !p || !K.isUnder(v) || v.kind === 'tray') continue; if (Math.abs(p.x - from.dev[id].x) < t.dims.w / 2 && Math.abs(p.z - from.dev[id].z) < t.dims.d / 2 && v.x === p.x && v.z === p.z) { v.x += dx; v.z += dz; } } },
  fillLengths(s) { const t = clone(s); planLengths(t); for (const k in s.cables) s.cables[k].len ??= t.cables[k].len; },
  remount(s) { const m = s.dev.micarm, x = s.seat.x; Object.assign(m, { left: fresh().dev.micarm, right: { pos: 11, inUse: { x: x + 12, y: 11, z: 16 }, park: { x: 31, y: 24, z: 6 } }, rear: { pos: 19.2, inUse: { x: x + 14, y: 10.5, z: 14 }, park: { x: 20.3, y: 14, z: -4 } } }[m.mount]); planLengths(s); },
  /** Run an edit. commit:false is a live drag; the undo step is recorded once at the end. */
  change(fn, { commit = true, only = null } = {}) { this.prev ??= clone(this.s); fn(this.s); for (const m of ['nitro', 'oled']) K.clampToArm(this.s, m); if (commit) this.commit(); else this.live(only); },
  live(only) { this.scene.view.layer = this.ui.tab === 'steps' ? this.layer() : null; this.scene.sync(this.s, only); this.R = this.scene.routes; this.marks(); this.dirty = true; },
  commit() { const a = JSON.stringify(this.prev), b = JSON.stringify(this.s); if (this.prev && a !== b) { this.hist.push(a); if (this.hist.length > 120) this.hist.shift(); this.fut = []; } this.prev = null; this.refresh(); },
  refresh() { this.live(); this.retag(); this.C = P.checks(this.s, this.R); store.set('desk-current', this.s); const bad = this.C.filter(c => c.sev === 'bad').length, w = this.C.filter(c => c.sev === 'warn').length, b = $('status'); b.textContent = bad ? `${bad} to fix${w ? `, ${w} warning${w > 1 ? 's' : ''}` : ''}` : w ? `${w} warning${w > 1 ? 's' : ''}` : 'All clear'; b.className = bad ? 'bad' : w ? 'warn' : ''; $('undo').disabled = !this.hist.length; $('redo').disabled = !this.fut.length; $('name').textContent = this.s.name; const h = $('height'); h.min = this.s.desk.min; h.max = this.s.desk.max; h.value = this.s.desk.height; $('heightOut').textContent = P.fmt(this.s, this.s.desk.height); this.ui.draw(); },
  swap(from, to) { if (!from.length) return; to.push(JSON.stringify(this.s)); this.s = JSON.parse(from.pop()); if (!this.s.dev[this.sel]) this.sel = null; this.relight(); this.refresh(); this.outline(); },
  undo() { this.swap(this.hist, this.fut); }, redo() { this.swap(this.fut, this.hist); },
  relight() { this.scene.state = this.s; const k = this.s.light.preset; if (this.lit !== k) { this.lit = k; this.scene.setLight(this.s.light); } this.scene.lightState = this.s.light; },

  // ---- selection
  cablesOf(id) { return Object.keys(this.s.cables).filter(k => { const c = this.s.cables[k]; return active(this.s, k) && [c.a, c.b].some(r => r.split('.')[0] === id); }); },
  select(id) { this.sel = id; this.selCable = null; const v = this.scene.view; v.cables = id ? this.cablesOf(id) : null; if (v.mode === 'isolate' && !v.cables?.length) v.mode = 'real'; if (v.mode === 'real') v.cables = null; this.scene.paint(); this.outline(); this.handles(); this.legend(); if (this.ui.tab) this.ui.draw(); },
  pickCable(id) { this.selCable = id; this.sel = null; const v = this.scene.view; v.cables = id ? [id] : null; if (!id && v.mode === 'isolate') v.mode = 'real'; this.scene.paint(); this.outline(); this.handles(); this.legend(); if (id && v.xray < .3 && this.cam.position.y > H()) this.setXray(.75); },
  outline() { this.sbox?.removeFromParent(); this.sbox = null; const o = this.sel && this.scene.dev[this.sel]; if (o?.g.visible) { const b = this.sbox = new THREE.BoxHelper(o.g, 0xe08a4a); b.material.transparent = true; b.material.opacity = .75; b.material.toneMapped = false; b.userData.noAO = true; this.scene.scene.add(b); } this.scene.reset(); },
  handles() { this.hs?.forEach(h => h.removeFromParent()); this.hs = []; const c = this.s.cables[this.selCable]; if (c) c.via.forEach((p, i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(.62, 24, 16), new THREE.MeshStandardMaterial({ color: '#e8781e', emissive: '#e8781e', emissiveIntensity: .5 })); m.position.set(p[0], -this.s.desk.t - .9, p[1]); m.userData.via = i; this.scene.desk.add(m); this.hs.push(m); }); this.scene.reset(); },
  legend() { const l = $('legend'), on = this.scene.view.mode === 'coded'; l.hidden = !on; if (on) l.innerHTML = Object.values(TYPES).map(t => `<div><i class="dot" style="background:${t.color}"></i>${t.label}</div>`).join(''); },
  setXray(x) { $('xray').value = x; this.scene.setXray(x); },

  // ---- build guide: everything up to the current step is shown, what the step adds is labelled and lit
  layer() { const L = P.steps(this.s, this.R), q = L[this.step = K.clamp(this.step, 0, L.length - 1)], done = P.layers(this.s).slice(0, q.n + 1); if (!q.cables.includes(this.trace)) this.trace = null; return { q, dev: new Set(done.flatMap(l => l.dev)), cables: new Set(done.flatMap(l => l.cables)), hot: new Set(this.trace ? [this.trace] : q.cables) }; },
  retag() { this.tags.forEach(t => t.el.remove()); this.tags = (this.scene.view.layer?.q.dev ?? []).filter(id => this.scene.dev[id].g.visible).map(id => { const b = new THREE.Box3().setFromObject(this.scene.dev[id].g), mid = b.getCenter(new V3()); const k = this.s.dev[id].kind; mid.y = (k === 'oled' || k === 'nitro' ? mid.y : K.isUnder(this.s.dev[id]) ? b.min.y : b.max.y) - H(); if (k === 'pad') mid.z = b.max.z; const el = document.createElement('span'); el.textContent = label(this.s, id).replace(/ \(.*\)/, ''); $('marks').append(el); return { el, mid }; }); this.marks(); },
  showStep(i) { this.step = i; this.trace = null; this.sel = this.selCable = null; this.scene.view.cables = null; this.scene.view.mode = 'real'; this.clearLines(); this.live(); this.outline(); this.handles(); this.legend(); this.retag(); const { q } = this.scene.view.layer; this.setXray(q.n > 5 && q.n < 9 ? .6 : 0); this.goto(q.cam); this.ui.draw(); },
  endSteps() { this.trace = null; this.live(); this.retag(); this.setXray(0); },

  // ---- measuring
  line(a, b, text) {   // desk-space points
    const g = new THREE.Group(), A = new V3(...a), B = new V3(...b), m = new THREE.MeshBasicMaterial({ color: '#ff7a33', depthTest: false, transparent: true, toneMapped: false }), c = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, Math.max(.01, A.distanceTo(B)), 8), m); c.position.copy(A).lerp(B, .5); c.quaternion.setFromUnitVectors(new V3(0, 1, 0), B.clone().sub(A).normalize()); g.add(c); for (const p of [A, B]) { const s = new THREE.Mesh(new THREE.SphereGeometry(.2, 16, 12), m); s.position.copy(p); g.add(s); } g.traverse(o => { o.renderOrder = 20; o.userData.noAO = true; }); this.scene.over.add(g);
    const el = document.createElement('span'); el.textContent = text; $('marks').append(el); this.lines.push({ g, el, mid: A.clone().lerp(B, .5) }); this.scene.reset(); this.marks();
  },
  clearLines() { for (const l of this.lines) { l.g.removeFromParent(); l.el.remove(); } this.lines = []; this.scene.reset(); },
  marks() { const [w, h] = this.scene.sizes, v = new V3(); for (const l of [...this.lines, ...this.tags]) { v.copy(l.mid); v.y += H(); v.project(this.cam); l.el.style.display = v.z > 1 ? 'none' : ''; l.el.style.transform = `translate(${(v.x * .5 + .5) * w}px,${(-v.y * .5 + .5) * h}px) translate(-50%,-150%)`; } },
  showMeasure(i) { const m = this.M[i]; if (!m?.a) return; this.clearLines(); this.line(m.a, m.b, P.fmt(this.s, m.val, 2)); this.ui.draw(); },

  // ---- camera
  goto(k) { const c = CAMS[k]; this.ctl.enabled = true; if (!c.at) { this.fly = null; return; } const [p, t] = c.at(this.s); this.flyTo(p, t, c.fov); if (k === 'cables') { this.ui.open('cables'); } },
  flyTo(p, t, fov = this.scene.baseFov) { const P1 = new V3(...p), T1 = new V3(...t); const f = { t0: performance.now(), d: calm ? 1 : 1300, p0: this.cam.position.clone().sub(this.ctl.target), T0: this.ctl.target.clone(), p1: P1.clone().sub(T1), T1, f0: this.scene.baseFov, f1: fov }; f.s0 = new THREE.Spherical().setFromVector3(f.p0); f.s1 = new THREE.Spherical().setFromVector3(f.p1); let d = f.s1.theta - f.s0.theta; if (d > Math.PI) f.s1.theta -= 2 * Math.PI; if (d < -Math.PI) f.s1.theta += 2 * Math.PI; this.fly = f; },
  look(id) { const b = new THREE.Box3().setFromObject(this.scene.dev[id].g), c = b.getCenter(new V3()), r = b.getSize(new V3()).length(), under = K.isUnder(this.s.dev[id]); this.flyTo([c.x - r * .5, c.y + (under ? -r * .7 - 3 : r * .5), c.z + r * 1.35 + 9], c.toArray(), 38); },
  follow(id) { const r = this.R[id]; if (!r) return; const b = new THREE.Box3().setFromPoints(r.pts.map(p => new V3(...p))), c = b.getCenter(new V3()), z = Math.max(28, b.getSize(new V3()).length() * 1.15); c.y = Math.max(c.y, -9) + H(); this.setXray(.8); this.flyTo([c.x - z * .35, c.y - 3, c.z + z], c.toArray(), 40); },
  onPanel() { const [w, h] = [innerWidth, innerHeight], open = !$('panel').hidden && !document.body.classList.contains('clean'); this.shiftTo = !open ? [0, 0] : w > 620 ? [Math.min(.16, $('panel').offsetWidth / 2 / w), 0] : [0, -.2]; this.wake(); },
  wake() { this.scene.reset(); },

  // ---- layouts
  get(key) { return key === 'default' ? fresh() : upgrade(this.layouts.find(l => 'saved:' + l.id === key)?.state ?? this.s); },
  summaryOf(key) { const s = this.get(key); s.units = this.s.units; const R = routeAll(s), l = this.layouts.find(q => 'saved:' + q.id === key), o = { rows: P.summary(s, R, P.checks(s, R)), thumb: l?.thumb }; return o; },
  load(key, fromScratch) { const s = this.get(key); if (key === 'default' && !fromScratch) planLengths(keepMeasured(this.s, s)); s.units = this.s.units; s.light = clone(this.s.light); this.hist.push(JSON.stringify(this.s)); this.fut = []; this.s = s; this.sel = this.selCable = null; this.scene.view.cables = null; if (this.scene.view.mode === 'isolate') this.scene.view.mode = 'real'; this.clearLines(); this.handles(); this.relight(); this.refresh(); this.outline(); this.toast(`Showing ${s.name}`); },
  thumb() { const c = document.createElement('canvas'), v = $('view'); c.width = 360; c.height = 225; const k = Math.max(360 / v.width, 225 / v.height); c.getContext('2d').drawImage(v, (360 - v.width * k) / 2, (225 - v.height * k) / 2, v.width * k, v.height * k); return c.toDataURL('image/jpeg', .72); },
  async save() { const name = ($('lname')?.value || this.s.name).trim() || 'My layout'; this.s.name = name; const old = this.layouts.find(l => l.name === name), l = { id: old?.id ?? 'l' + Date.now().toString(36), name, at: Date.now(), state: clone(this.s), thumb: this.thumb() }; this.layouts = [l, ...this.layouts.filter(q => q !== old)]; store.set('desk-layouts', this.layouts); $('name').textContent = name; let where = ''; if (this.db) try { await this.db.doc('layouts/' + l.id).set({ name, at: l.at, thumb: l.thumb, json: JSON.stringify(l.state) }); } catch { where = ' in this browser only'; } this.toast(`Saved ${name}${where}`); this.ui.draw(); },
  async forget(id) { const l = this.layouts.find(q => q.id === id); this.layouts = this.layouts.filter(q => q.id !== id); store.set('desk-layouts', this.layouts); this.ui.draw(); if (this.db) try { await this.db.doc('layouts/' + id).delete(); } catch { this.toast('Could not delete the online copy'); return; } this.toast(`Deleted ${l?.name ?? 'layout'}`); },
  async online() {   // account storage, when this page is served from claude.ai
    const db = await window.claude?.use?.('db').catch(() => null); if (!db) return; this.db = db; try { db.collection('layouts').onSnapshot(q => { const live = new Set(q.docs.map(d => d.id)), seen = new Map(this.layouts.filter(l => !l.on || live.has(l.id) || q.metadata?.fromCache).map(l => [l.id, l])); for (const d of q.docs) { const v = d.data(); let st; try { st = JSON.parse(v.json); } catch { continue; } seen.set(d.id, { id: d.id, name: String(v.name), at: +v.at || 0, on: true, thumb: /^data:image\/jpeg;base64,[\w+/=]+$/.test(v.thumb) ? v.thumb : '', state: st }); } this.layouts = [...seen.values()].sort((a, b) => b.at - a.at); store.set('desk-layouts', this.layouts); if (this.ui.tab === 'saved') this.ui.draw(); }, () => { this.db = null; }); } catch { this.db = null; }
  },

  // ---- buttons
  act(a, v, id) {
    const S = this.s, F = {
      portrait: () => this.change(s => { const m = s.dev[id]; m.rz = Math.abs(m.rz % 180) > 45 ? 0 : 90; const low = Math.min(...K.boxes(s, id).flatMap(K.corners).map(c => c[1])); if (low < 1) m.y += 1 - low; }), mic: () => this.swing(+v),
      isolate: () => { const q = this.scene.view; q.mode = 'isolate'; q.cables = this.cablesOf(id); this.scene.paint(); this.legend(); this.setXray(.8); }, step: () => this.showStep(+v), trace: () => { this.trace = this.trace === id ? null : id; this.live(); this.ui.draw(); if (this.trace) this.follow(id); else this.goto(this.scene.view.layer.q.cam); }, mode: () => { const q = this.scene.view; q.mode = v; if (v === 'isolate' && !q.cables) { q.cables = this.sel ? this.cablesOf(this.sel) : null; if (!q.cables?.length) { this.toast('Select a cable or device first'); q.mode = 'real'; } } this.scene.paint(); this.legend(); this.ui.draw(); }, follow: () => this.follow(id),
      dup: () => this.change(s => { let n = 2; const k = id.split('#')[0]; while (s.dev[`${k}#${n}`]) n++; const q = `${k}#${n}`, o = s.dev[id]; s.dev[q] = { ...clone(o), label: `${label(s, k)} ${n}` }; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [3, 0], [-3, 0], [-4, 0], [-5, 0], [-6, 0]]) { s.dev[q].x = o.x + dx * (o.dims.w + .5); s.dev[q].z = o.z + dz * (o.dims.d + .5); if (!K.collisions(s, q).length) break; } this.sel = q; }), del: () => { this.sel = null; this.change(s => { delete s.dev[id]; }); },
      home: () => this.change(s => { const d = fresh().dev[id]; if (d) s.dev[id] = d; }), reset: () => this.load('default', true), via: () => { this.change(s => { const r = this.R[id], U = r.U, i = Math.floor(U.length / 2), p = K.lerp(U[Math.max(0, i - 1)].slice(0, 3), U[i], .5); s.cables[id].via.push([p[0], Math.min(9, p[2] + 2)]); }); this.handles(); this.goto('under'); }, unvia: () => { this.change(s => { s.cables[id].via.pop(); }); this.handles(); },
      plan: () => { this.change(s => planLengths(s)); this.toast('Lengths planned for this layout'); }, tape: () => { this.tape = this.tape ? null : []; this.ui.draw(); }, clear: () => { this.clearLines(); this.ui.draw(); }, pair: () => { const [p, q] = this.pair; if (p === q) return; const g = P.gapBetween(S, p, q); this.clearLines(); this.line(g.a, g.b, P.fmt(S, g.d, 2)); this.ui.draw(); }, light: () => { this.change(s => { s.light.preset = v; }); this.relight(); this.live(); this.ui.draw(); },
      clean: () => { const on = document.body.classList.toggle('clean'); $('show').hidden = !on; this.onPanel(); }, save: () => this.save(), load: () => this.load(v), forget: () => this.forget(v), shot: () => this.shot(), copylist: () => this.copyList(),
    }; F[a]?.();
  },
  swing(to) { if (calm) return this.change(s => { s.dev.micarm.use = to; }); const m = this.s.dev.micarm, a = m.use, t0 = performance.now(), go = () => { const t = Math.min(1, (performance.now() - t0) / 1100), e = t * t * (3 - 2 * t); this.change(s => { s.dev.micarm.use = a + (to - a) * e; }, { commit: t === 1, only: k => k === 'mic' }); if (t < 1) requestAnimationFrame(go); }; go(); },
  async copyList() { const L = P.shopping(this.s, this.R), t = `${this.s.name}\n\nBuy\n${L.buy.map(b => `- ${b.n > 1 ? b.n + ' x ' : ''}${b.t}`).join('\n')}\n\nKeep\n${L.reuse.map(r => `- ${r.t}: ${r.note}`).join('\n')}\n\nSteps\n${P.steps(this.s, this.R).map((q, i) => `${i + 1}. ${q.title}\n${[...q.todo, ...q.cables.map(id => `${this.s.cables[id].label} cable: ${P.cableHow(this.s, this.R, id)}`)].map(t => `   - ${t}`).join('\n')}`).join('\n')}`; try { await navigator.clipboard.writeText(t); this.toast('List copied'); } catch { this.toast('The browser blocked copying'); } },
  async shot() {
    if (this.scene.busy) return; const [w, h] = this.shotSize.split('x').map(Number), max = this.scene.r.capabilities.maxTextureSize; if (Math.max(w, h) > max) return this.toast('This graphics card cannot make an image that large'); const b = this.sbox; if (b) b.visible = false; let blob; try { blob = await this.scene.still(w, h, params.has('n') ? +params.get('n') : 64, p => this.toast(`Rendering ${Math.round(p * 100)}%`, true)); } finally { if (b) b.visible = true; this.scene.reset(); } if (!blob) return this.toast('The image could not be made. Try a smaller size.');
    const name = `desk-${this.s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`; this.lastShot = blob; const dl = await Promise.race([window.claude?.use?.('downloads').catch(() => null), new Promise(r => setTimeout(r, 4000, null))]); if (dl) try { await dl.save({ filename: name, data: blob }); return this.toast('Image saved'); } catch { return this.toast('Saving was cancelled'); } const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); this.toast('Image ready');
  },
  setQuality(q, auto) { this.scene.setQuality(q); if (!auto) { this.manualQ = true; store.set('desk-quality', q); } },
  toast(t, stay) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(this.tt); if (!stay) this.tt = setTimeout(() => e.classList.remove('on'), 2600); },
};

// ---- pointer: click selects, drag moves, background orbits
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), plane = new THREE.Plane(); let drag = null;
function cast(e) { const r = $('view').getBoundingClientRect(), v = app.cam.view; app.cam.clearViewOffset(); if (v) { const [w, h] = app.scene.sizes; app.cam.setViewOffset(w, h, -app.scene.shift[0] * w, -app.scene.shift[1] * h, w, h); } ptr.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ptr, app.cam); }
function pick(e, any) {
  cast(e); const hs = app.hs?.length ? ray.intersectObjects(app.hs) : []; if (hs.length) return { via: hs[0].object.userData.via, point: hs[0].point }; const L = []; for (const id in app.scene.dev) if (app.scene.dev[id].g.visible) L.push(app.scene.dev[id].g); for (const id in app.scene.cab) if (app.scene.cab[id].g.visible) L.push(app.scene.cab[id].g); if (app.scene.view.xray < .3 || any) L.push(app.scene.top); if (any) L.push(app.scene.room, app.scene.fr.up, app.scene.fr.fl);
  const iso = app.scene.view.mode === 'isolate' && app.scene.view.cables; for (const h of ray.intersectObjects(L, true)) { if (!h.object.visible) continue; const c = h.object.userData.cable ?? h.object.parent?.userData.cable; if (c && iso && !iso.includes(c)) continue; return { dev: h.object.userData.dev, cable: c, point: h.point }; } return null;
}
function begin(id, via, point) {
  const s = app.s, v = s.dev[id], h = s.desk.height; drag = { id, via, moved: false, start: point.clone(), base: clone(s), had: id ? new Set(K.collisions(s, id).map(c => c.slice(0, 2).join())) : null };
  if (via != null) plane.setFromNormalAndCoplanarPoint(new V3(0, 1, 0), point); else if (v.kind === 'oled' || v.kind === 'nitro' || v.kind === 'arm' || v.kind === 'lightbar') { drag.v = plane.clone().setFromNormalAndCoplanarPoint(new V3(0, 0, 1), point); drag.h = plane.clone().setFromNormalAndCoplanarPoint(new V3(0, 1, 0), point); } else if (v.kind === 'micarm') { drag.h = plane.clone().setFromNormalAndCoplanarPoint(new V3(0, 1, 0), point); const d = app.cam.getWorldDirection(new V3()).setY(0).normalize(); drag.v = plane.clone().setFromNormalAndCoplanarPoint(d, point); } else plane.setFromNormalAndCoplanarPoint(new V3(0, 1, 0), point);
}
const snap = v => app.s.snap ? Math.round(v / app.s.snap) * app.s.snap : v;
function onPad(s, id) { const v = s.dev[id], p = Object.values(s.dev).find(q => q.kind === 'pad' && !q.hide && Math.abs(v.x - q.x) < q.dims.w / 2 - .5 && Math.abs(v.z - q.z) < q.dims.d / 2 - .5); if (v.kind === 'mouse' || v.kind === 'controller') v.y = p ? p.dims.h : 0; }
function fits(s, id) { const own = K.armOf(s, id), n = K.collisions(s, id).filter(c => !drag?.had?.has(c.slice(0, 2).join()) && c[1] !== 'wall' + own); return !n.length; }
function moveBy(id, dx, dy, dz, base = app.s) {
  const only = new Set([...app.cablesOf(id), ...(['oled', 'nitro'].includes(id) ? ['bar', ...app.cablesOf('nitro')] : []), ...(app.s.dev[id].kind === 'arm' ? app.cablesOf(app.s.dev[id].mon) : [])]);
  app.change(s => {
    const v = s.dev[id], b = base.dev[id], k = v.kind, W = s.desk.w / 2, put = (x, y, z) => { if (k === 'arm') v.x = K.clamp(x ?? v.x, -W + 1.6, W - 1.6); else if (k === 'lightbar') v.off = K.clamp(b.off + dx, -6, 6); else if (k === 'micarm') { const t = v.use > .5 ? 'inUse' : 'park'; v[t] = { x: b[t].x + dx, y: Math.max(2, b[t].y + dy), z: b[t].z + dz }; } else { v.x = x; if (k === 'oled' || k === 'nitro') v.y = y; v.z = k === 'clip' || k === 'handset' ? b.z : z; } };
    if (k === 'arm') return put(snap(b.x + dx)); if (k === 'lightbar' || k === 'micarm') return put();
    const x1 = dx ? snap(b.x + dx) : b.x, y1 = dy ? snap(b.y + dy) : b.y, z1 = dz ? snap(b.z + dz) : b.z, was = { x: v.x, y: v.y, z: v.z }; const clampDesk = () => { if (k === 'oled' || k === 'nitro' || !s.block) return; const cs = K.boxes(s, id).flatMap(K.corners), Z = s.desk.d / 2, over = i => [Math.max(...cs.map(c => c[i])), Math.min(...cs.map(c => c[i]))]; const [a, b2] = over(0), [c, d] = over(2); if (a > W) v.x -= a - W; if (b2 < -W) v.x -= b2 + W; if (c > Z) v.z -= c - Z; if (d < -Z) v.z -= d + Z; };
    const tryAt = (x, y, z) => { put(x, y, z); onPad(s, id); clampDesk(); if (k === 'oled' || k === 'nitro') K.clampToArm(s, id); if (k === 'tray') app.carry(s, id, base); return !s.block || fits(s, id); };
    if (!(tryAt(x1, y1, z1) || tryAt(x1, was.y, was.z) || tryAt(was.x, was.y, z1) || (dy && tryAt(was.x, y1, was.z)))) { put(was.x, was.y, was.z); onPad(s, id); }
  }, { commit: false, only: k => only.has(k) });
}
function pointer() {
  const c = $('view'); let down = null, busy = 0;
  c.addEventListener('pointerdown', e => { app.fly = null; down = [e.clientX, e.clientY]; if (e.button || !e.isPrimary) return; if (app.tape) { const h = pick(e, true); if (h) { const p = h.point.clone().sub(app.scene.desk.position).toArray(); app.tape.push(p); if (app.tape.length === 2) { const [a, b] = app.tape; app.clearLines(); app.line(a, b, P.fmt(app.s, K.dist(a, b), 2)); app.tape = null; app.ui.draw(); } else app.toast('Now click the second point'); } app.ctl.enabled = false; return; }
    const h = pick(e); if (h && (h.dev || h.via != null)) { begin(h.dev, h.via, h.point); app.ctl.enabled = false; c.setPointerCapture(e.pointerId); } }, true);
  c.addEventListener('pointermove', e => { if (!drag) return; if (!drag.moved && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) return; if (!drag.moved) { drag.moved = true; if (drag.id && app.sel !== drag.id) app.select(drag.id); } if (busy) return; busy = requestAnimationFrame(() => { busy = 0; if (!drag) return; cast(e); const p = new V3(), v = app.s.dev[drag.id]; if (drag.via != null) { if (!ray.ray.intersectPlane(plane, p)) return; app.change(s => { const D = s.desk.d / 2 - 1; s.cables[app.selCable].via[drag.via] = [K.clamp(p.x, -36, 36), K.clamp(p.z, -D, D)]; }, { commit: false, only: k => k === app.selCable }); const q = app.s.cables[app.selCable].via[drag.via]; app.hs[drag.via].position.set(q[0], app.hs[drag.via].position.y, q[1]); return; }
      const mon = v.kind === 'oled' || v.kind === 'nitro', pl = !drag.v ? plane : (mon || v.kind === 'arm' || v.kind === 'lightbar') !== e.shiftKey ? drag.v : drag.h; if (!ray.ray.intersectPlane(pl, p)) return; const d = p.sub(drag.start), vert = pl === drag.v; if (Math.abs(d.x) > 90 || Math.abs(d.z) > 90) return; moveBy(drag.id, d.x, vert ? d.y : 0, vert && mon ? 0 : d.z, drag.base); app.outline(); }); });
  const end = e => { if (!app.ctl.enabled) app.ctl.enabled = true; if (!drag) { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5 && !app.tape && e.type === 'pointerup' && !e.button) { const h = pick(e); if (h?.cable) { if (app.ui.tab === 'steps') { if (app.scene.view.layer.q.cables.includes(h.cable)) app.act('trace', null, h.cable); } else { app.pickCable(h.cable); app.ui.open('cables'); } } else if (app.sel || app.selCable) { app.select(null); } } return; } const d = drag; drag = null; cancelAnimationFrame(busy); busy = 0; if (d.moved) { app.commit(); app.outline(); app.handles(); } else if (d.id) { app.select(d.id); if (app.ui.tab !== 'steps' && (app.ui.tab || innerWidth > 620)) app.ui.open('position'); } }; c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  c.addEventListener('dblclick', e => { const h = pick(e); if (h?.dev) app.look(h.dev); });
  addEventListener('keydown', e => { if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'range') return; const k = e.key.toLowerCase(), m = e.ctrlKey || e.metaKey; if (m && k === 'z') { e.preventDefault(); return e.shiftKey ? app.redo() : app.undo(); } if (m && k === 'y') { e.preventDefault(); return app.redo(); } if (m) return; if (k === 'h') return app.act('clean'); if (k === 'escape') { if (document.body.classList.contains('clean')) return app.act('clean'); app.tape = null; return app.select(null); } const id = app.sel; if (!id || e.target.type === 'range') return;
    const q = app.s.snap || .1, v = app.s.dev[id], mon = v.kind === 'oled' || v.kind === 'nitro', D = { arrowleft: [-q, 0, 0], arrowright: [q, 0, 0], arrowup: mon && !e.shiftKey ? [0, q, 0] : [0, 0, -q], arrowdown: mon && !e.shiftKey ? [0, -q, 0] : [0, 0, q] }[k]; if (D) { e.preventDefault(); drag = { had: new Set(K.collisions(app.s, id).map(c => c.slice(0, 2).join())) }; app.prev ??= clone(app.s); const sn = app.s.snap; app.s.snap = 0; moveBy(id, ...D, clone(app.s)); app.s.snap = sn; drag = null; app.commit(); app.outline(); } if ((k === 'q' || k === 'e') && 'ry' in v) { app.change(s => { const o = s.dev[id], r = o.ry; o.ry = ((o.ry + (k === 'q' ? 5 : -5) + 540) % 360) - 180; if (s.block && K.collisions(s, id).length) { o.ry = r; app.toast('No room to turn'); } }); app.outline(); } });
}

// ---- start
async function start() {
  const bar = $('loadBar'); let n = 0; const step = () => { bar.style.width = `${Math.min(96, 8 + ++n * 14)}%`; }; step();
  const scene = app.scene = new Scene3D($('view'), 'tex/'); app.cam = scene.cam; await scene.load(step); $('loadText').textContent = 'Placing your equipment'; await new Promise(r => setTimeout(r, 30));
  const cur = store.get('desk-current'); app.s = cur?.dev && !params.has('fresh') ? upgrade(cur) : fresh(); app.layouts = store.get('desk-layouts') ?? []; scene.state = app.s; scene.q = params.get('q') ?? store.get('desk-quality') ?? 'high'; if (!QUALITY[scene.q]) scene.q = 'high'; app.manualQ = params.has('q') || !!store.get('desk-quality');
  scene.sizes = [innerWidth, innerHeight]; app.lit = app.s.light.preset; scene.setLight(app.s.light); scene.setQuality(scene.q); app.ctl = new OrbitControls(scene.cam, $('view')); Object.assign(app.ctl, { enableDamping: true, dampingFactor: .09, minDistance: 6, maxDistance: 190, zoomToCursor: true }); scene.baseFov = 34; scene.fit(); { const [p, t] = CAMS.left.at(app.s); scene.cam.position.set(...p); app.ctl.target.set(...t); app.ctl.update(); } step();
  app.ui = new UI(app); app.shiftTo = [0, 0]; app.refresh(); pointer(); step(); $('height').addEventListener('input', e => { app.change(s => { s.desk.height = +e.target.value; }, { commit: false, only: k => k === 'main' }); $('heightOut').textContent = P.fmt(app.s, app.s.desk.height); app.outline(); }); $('height').addEventListener('change', () => app.commit()); $('xray').addEventListener('input', e => app.setXray(+e.target.value));
  addEventListener('resize', () => { scene.resize(innerWidth, innerHeight); scene.fit(); app.onPanel(); }); if (innerWidth > 1180) app.ui.open('equipment'); app.online();
  const pos = new V3(), quat = new THREE.Quaternion(); let slow = 0; app.frame = () => {
    if (scene.busy) return; const f = app.fly; if (f) { const t = Math.min(1, (performance.now() - f.t0) / f.d), e = t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2, a = f.s0, b = f.s1, L = (x, y) => x + (y - x) * e; app.ctl.target.lerpVectors(f.T0, f.T1, e); scene.cam.position.setFromSpherical(new THREE.Spherical(L(a.radius, b.radius), L(a.phi, b.phi), L(a.theta, b.theta))).add(app.ctl.target); if (f.f1) { scene.baseFov = L(f.f0, f.f1); scene.fit(); } if (t === 1) app.fly = null; }
    const S = scene.shift, T = app.shiftTo; if (Math.abs(S[0] - T[0]) + Math.abs(S[1] - T[1]) > .0005) { const k = calm ? 1 : .2; S[0] += (T[0] - S[0]) * k; S[1] += (T[1] - S[1]) * k; scene.reset(); }
    app.ctl.update(); if (scene.cam.position.y < 1.2) scene.cam.position.y = 1.2; scene.cam.lookAt(app.ctl.target); const moving = pos.distanceToSquared(scene.cam.position) > 1e-6 || quat.angleTo(scene.cam.quaternion) > 1e-5; pos.copy(scene.cam.position); quat.copy(scene.cam.quaternion); const t0 = performance.now(), did = scene.render(moving || !!f || !!drag?.moved); if (moving && (app.lines.length || app.tags.length)) app.marks();
    if (did && moving && !app.manualQ) { const dt = t0 - (app.lastT ?? t0); app.lastT = t0; slow = dt > 55 && dt < 900 ? slow + 1 : Math.max(0, slow - 2); if (slow > 25) { slow = 0; const o = Object.keys(QUALITY), i = o.indexOf(scene.q); if (i > 0) { app.setQuality(o[i - 1], true); app.toast('Lowered picture quality to keep things smooth'); } } } else app.lastT = null;
  };
  const loop = () => { requestAnimationFrame(loop); app.frame(); }; if (!params.has('manual')) loop(); $('load').classList.add('off'); setTimeout(() => $('load').remove(), 700); app.ready = true;
}
start().catch(e => { console.error(e); $('loadText').textContent = /WebGL/i.test(e.message) ? 'This browser has 3D graphics turned off. Turn on hardware acceleration and reload.' : 'The planner could not start. Reload the page to try again.'; });
