// desk-configurator/js/cables.js
// Cable routing: port → surface path around obstacles → desk edge → under-desk lanes → service loop in a tray → far port.
// A cable is always drawn at its own fixed length: moving a device eats the loop; when the loop is gone the plug comes out.
import { add, sub, mul, dist, norm, dot, lerp, clamp, axes, toWorld, dirWorld, pose, isUnder, solveArm, armOf, solveMic, boxes, frameBoxes, footprint, TRAY_GAP, ARM } from './kin.js';
import { TYPES } from './state.js';

const PLUG = { ac: 1.5, out: 1.5, pwr: 1.4, video: 1.5, gpu1: 1.6, gpu2: 1.6, outlet: 1.3 };   // stiff connector + strain relief, inches

// ---- ports: local position and exit direction ----
function localPort(s, id, name, slot) {
  const v = s.dev[id], { w, h, d } = v.dims ?? {}, k = v.kind;
  if (k === 'pc') { const y = h / 18.2; return { p: { ac: [w / 2 - 1.6, 3.6 * y, -d / 2], gpu1: [-1.9, 7 * y, -d / 2], gpu2: [-.5, 7 * y, -d / 2], usb1: [w / 2 - 4.1, 13.6 * y, -d / 2], audio: [w / 2 - 4.1, 11.3 * y, -d / 2] }[name], n: [0, 0, -1] }; }
  if (k === 'oled' || k === 'nitro') return { p: [{ pwr: -.13, video: .04, audio: .14 }[name] * w, -h * .3 + .1, -d * .62], n: [0, -1, 0] };
  if (k === 'lightbar') return { p: [0, -1.4, -1.7], n: [0, -1, 0] };
  if (k === 'speaker') return { p: [{ link: -.8, in: .8, usb: 0, in2: .4 }[name], name === 'in2' ? 1.5 : .85, -d * .37], n: [0, 0, -1] };
  if (k === 'keyboard') return { p: [-w * .22, h * .42, -d / 2], n: [0, 0, -1] };
  if (k === 'mesh') return { p: [0, .35, -d / 2 + .05], n: [0, 0, -1] };
  if (k === 'dock') return { p: [0, .28, -d / 2], n: [0, 0, -1] };
  if (k === 'controller') return { p: [0, h * .62, -d * .42], n: [0, 0, -1] };
  if (k === 'hub') return name === 'port' ? { p: [-w / 2 + .45 + slot * (w - .9) / Math.max(1, s.hubPorts - 1), -h / 2, d / 2], n: [0, 0, 1] } : { p: [name === 'up' ? -w / 2 : w / 2, -h / 2, 0], n: [name === 'up' ? -1 : 1, 0, 0] };
  if (k === 'strip') return name === 'out' ? { p: [-w / 2 + .9 + slot * (w - 1.8) / Math.max(1, s.stripOutlets - 1), -h / 2, d / 2], n: [0, 0, 1] } : { p: [w / 2, -h / 2, 0], n: [1, 0, 0] };
  if (k === 'brick') return { p: [name === 'ac' ? w / 2 : -w / 2, -h / 2, 0], n: [name === 'ac' ? 1 : -1, 0, 0] };
  if (k === 'ctrlbox') return { p: [name === 'm1' ? -w / 2 : w / 2, -h / 2, { m1: 0, m2: .9, ac: -.9, hs: 0 }[name]], n: [name === 'm1' ? -1 : 1, 0, 0] };
  if (k === 'handset') return { p: [0, -h * .4, -d / 2], n: [0, 0, -1] };
}
export function port(s, ref, slot = 0) {
  const [id, name] = ref.split('.');
  if (id === 'legL' || id === 'legR') { const q = id === 'legL' ? 1 : -1; return { p: [-q * s.desk.legX + q * 1.9, -s.desk.t - 1.2, q * .9 * -.0 + (q < 0 ? .9 : 0)], n: [q, 0, 0] }; }
  if (id === 'wall') return { p: [s.desk.outletX, s.desk.outletY - s.desk.height, -s.desk.d / 2 - s.desk.wallGap], n: [0, 0, 1] };
  if (id === 'micarm') { const m = solveMic(s); return { p: add(m.mic, mul(m.f, -3.3)), n: mul(m.f, -1) }; }
  const P = pose(s, id), l = localPort(s, id, name, slot); return { p: toWorld(P, l.p), n: dirWorld(P, l.n) };
}

// ---- 2D shortest path round rectangles ----
function blockHit(a, b, q) {
  const r = q.ry * Math.PI / 180, c = Math.cos(r), n = Math.sin(r), f = p => { const x = p[0] - q.x, z = p[1] - q.z; return [x * c - z * n, x * n + z * c]; };
  const A = f(a), B = f(b); let t0 = 0, t1 = 1;
  for (let i = 0; i < 2; i++) { const h = (i ? q.hz : q.hx) - .015, d = B[i] - A[i]; if (Math.abs(d) < 1e-9) { if (Math.abs(A[i]) >= h) return false; continue; } const u = (-h - A[i]) / d, v = (h - A[i]) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); }
  return t1 - t0 > 1e-4;
}
const grow = (q, m) => ({ ...q, hx: q.hx + m, hz: q.hz + m });
export function path2(a, b, obs, m, bound) {
  const clear = q => !blockHit(a, a.map(v => v + 1e-3), q) && !blockHit(b, b.map(v => v + 1e-3), q);
  // keep the full margin where there is room; squeeze past things an end is already close to
  const Q = obs.map(q => [m, .2, .1].map(k => grow(q, k)).find(clear)).filter(Boolean), free = (p, q) => !Q.some(o => blockHit(p, q, o));
  if (free(a, b)) return [a, b];
  const N = [a, b]; for (const q of Q) { const r = q.ry * Math.PI / 180, c = Math.cos(r), n = Math.sin(r); for (const i of [-1, 1]) for (const j of [-1, 1]) { const x = q.hx * i, z = q.hz * j, p = [q.x + x * c + z * n, q.z - x * n + z * c]; if (bound(p) && !Q.some(o => o !== q && blockHit(p, p.map(v => v + 1e-3), o))) N.push(p); } }
  const D = N.map(() => 1e9), prev = [], done = [], h = i => Math.hypot(N[i][0] - b[0], N[i][1] - b[1]); D[0] = 0;
  for (; ;) { let i = -1, best = 1e9; D.forEach((v, k) => { if (!done[k] && v < 1e9 && v + h(k) < best) { best = v + h(k); i = k; } }); if (i < 0) return [a, b]; if (i === 1) break; done[i] = 1;
    N.forEach((p, k) => { if (done[k]) return; const e = D[i] + Math.hypot(p[0] - N[i][0], p[1] - N[i][1]); if (e < D[k] && free(N[i], p)) { D[k] = e; prev[k] = i; } }); }
  const out = [b]; for (let i = prev[1]; i !== undefined; i = prev[i]) out.unshift(N[i]); return out;
}

// ---- smoothing: rounded corners that stay inside the corner, so a clear polyline stays a clear cable ----
export function smooth(P, r0 = 1) {
  const p = P.filter((q, i) => !i || dist(q, P[i - 1]) > .02), out = [p[0].slice(0, 3)];
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1], b = p[i], c = p[i + 1], la = dist(a, b), lc = dist(b, c), r = Math.min(b[3] ?? r0, la / 2, lc / 2), s = lerp(b.slice(0, 3), a, r / la), e = lerp(b.slice(0, 3), c, r / lc);
    const bend = 1 - dot(norm(sub(b, a)), norm(sub(c, b))), n = bend < .003 ? 1 : clamp(Math.ceil(3 + bend * 5), 3, 9);
    for (let k = 0; k <= n; k++) { const t = k / n; out.push(lerp(lerp(s, b, t), lerp(b, e, t), t)); }
  }
  out.push(p.at(-1).slice(0, 3)); return out.filter((q, i) => !i || dist(q, out[i - 1]) > .005);
}
export const plen = p => { let l = 0; for (let i = 1; i < p.length; i++) l += dist(p[i], p[i - 1]); return l; };

// ---- plan shared by all cables ----
const REAR = s => -s.desk.d / 2;
function endpoints(s) {
  const slots = {}; let h = 0, o = 0;
  for (const [id, c] of Object.entries(s.cables)) { if (!active(s, id)) continue; for (const e of ['a', 'b']) { if (c[e] === 'hub.port') slots[id + e] = h++; if (c[e] === 'strip.out') slots[id + e] = o++; } }
  return { slots, hub: h, strip: o };
}
export function active(s, id) {
  const c = s.cables[id]; if (!c.on) return false;
  return [c.a, c.b].every(r => { const d = s.dev[r.split('.')[0]]; return !d || !d.hide; });
}
export const portUse = s => endpoints(s);

/** Which edge spot each cable drops over: nearest free position to the device, clear of clamps and of other cables. */
function exits(s) {
  const used = [], out = {}, blocked = Object.values(s.dev).filter(v => v.kind === 'arm' && !v.hide).map(v => [v.x - v.clampW / 2 - .25, v.x + v.clampW / 2 + .25]);
  const m = s.dev.micarm; if (m && !m.hide && m.mount === 'rear') blocked.push([m.pos - 1.35, m.pos + 1.35]);
  const lim = s.desk.w / 2 - .8, ok = x => Math.abs(x) <= lim && !blocked.some(b => x > b[0] && x < b[1]) && !used.some(u => Math.abs(u - x) < .42);
  const jobs = []; for (const [id, c] of Object.entries(s.cables)) if (active(s, id)) for (const e of ['a', 'b']) {
    const [d] = c[e].split('.'), v = s.dev[d]; if (!v || isUnder(v)) continue; if (d === 'micarm' && m.mount !== 'rear') continue; if (v.kind === 'controller') continue;
    const arm = v.kind === 'lightbar' ? armOf(s, v.on) : armOf(s, d); const x = arm ? s.dev[arm].x + (solveArm(s, arm).f[0] < 0 ? -1 : 1) * (s.dev[arm].clampW / 2 + .6) : d === 'micarm' ? m.pos + (m.pos > 0 ? -1.7 : 1.7) : port(s, c[e]).p[0];
    jobs.push({ k: id + e, x: c.exitX != null && e === 'a' ? c.exitX : x });
  }
  for (const j of jobs) { let x = clamp(j.x, -lim, lim); for (let i = 1; !ok(x) && i < 700; i++) x = j.x + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .11; used.push(x); out[j.k] = x; }
  return out;
}

const flat = q => ({ x: q.c[0], z: q.c[2], hx: q.h[0], hz: q.h[2], ry: Math.atan2(-q.u[0][2], q.u[0][0]) * 180 / Math.PI });
function context(s) {
  const T = s.desk.t, top = [], under = [];
  for (const id in s.dev) {
    const f = footprint(s, id), v = s.dev[id]; if (f) top.push({ id, ...f });
    if (v.hide) continue;
    for (const b of boxes(s, id)) if (b.tag === 'under' || (isUnder(v) && v.kind !== 'clip' && !(pose(s, id).tray))) under.push({ id, ...flat(b), tray: v.kind === 'tray' });
  }
  for (const b of frameBoxes(s)) if (b.tag === 'leg') under.push({ id: 'frame', ...flat(b) });
  const ends = endpoints(s), slots = {};
  for (const id in s.dev) if (s.dev[id].kind === 'tray' && !s.dev[id].hide) slots[id] = traySlots(s, id);
  const c = s.dev.ctrlbox; slots.cavity = c && !c.hide ? [1, -1, 1, -1, 1, -1].map((q, i) => { const k = Math.floor(i / 2); return { x: c.x + q * (c.dims.w / 2 + 4.6 + k * 4.7), z: c.z, y: -T - .5, rc: .85 }; }) : [];
  const E = exits(s), lanes = {}; let n = 0; for (const id in s.cables) lanes[id] = n++;
  const coil = {}; const cap = { trayData: 0, trayPower: 0, cavity: 0 };
  // loops that do not fit in a tray are strapped flat to the underside: first along the back, then between the frame rails
  const L = s.desk.legX, spare = [], clash = (x, z) => under.some(o => Math.abs(x - o.x) < 2.2 + o.hx + .1 && Math.abs(z - o.z) < 1.02 + o.hz + (s.dev[o.id]?.kind === 'strip' ? 1.6 : .05)); for (let x = -s.desk.w / 2 + 2.6; x < s.desk.w / 2 - 2.5; x += 4.5) for (const z of [-8, -5.8]) if (!clash(x, z)) spare.push({ x, z, y: -T - .42, rc: .95, flat: true });
  if (c && !c.hide) for (const k of [3, 4]) for (const q of [1, -1]) { const x = c.x + q * (c.dims.w / 2 + 4.6 + k * 4.7); if (Math.abs(x) < L - 4.5) spare.push({ x, z: c.z, y: -T - .5, rc: .85, flat: true }); }
  // loops go to the free slot that adds the least detour; the stiffest cables choose first
  const ex = (id, e) => E[id + e] ?? (s.cables[id][e] === 'wall.outlet' ? s.desk.legX + 2.1 : port(s, s.cables[id][e], ends.slots[id + e] ?? 0).p[0]), ORDER = ['display', 'power', 'desk', 'usb', 'audio'];
  for (const [id, k] of Object.entries(s.cables).filter(([id]) => active(s, id)).sort((a, b) => ORDER.indexOf(a[1].type) - ORDER.indexOf(b[1].type))) {
    const z = slots[k.zone] ?? [], a = ex(id, 'a'), b = ex(id, 'b'); cap[k.zone]++; let best = null, bc = 1e9;
    for (const q of [...z, ...(z.some(w => !w.taken) ? [] : spare)]) { if (q.taken) continue; const c = Math.abs(q.x - a) + Math.abs(q.x - b) - q.y * .3 - q.z * .05; if (c < bc) { bc = c; best = q; } }
    if (best) { best.taken = id; coil[id] = best; if (best.flat) under.push({ id: 'coil:' + id, x: best.x, z: best.z, hx: 2.1, hz: .95, ry: 0 }); } else coil[id] = { ...(z[0] ?? { x: (a + b) / 2, z: -6.5, y: -T - 1.2, rc: .9 }), over: true };
  }
  return { T, top, under, ends, E, lanes, coil, slots, used: cap };
}
const COLW = 4.5, ROWD = 2.25, LAYH = 1.02;
function traySlots(s, id) {
  const t = s.dev[id], { w, h, d } = t.dims, P = pose(s, id), out = [], bodies = Object.keys(s.dev).filter(k => !s.dev[k].hide && isUnder(s.dev[k]) && s.dev[k].kind !== 'tray' && pose(s, k).tray === t).map(k => { const v = s.dev[k], pl = v.kind === 'brick' ? 0 : 2; return { x0: v.x - v.dims.w / 2 - (v.kind === 'hub' ? 1.4 : .4), x1: v.x + v.dims.w / 2 + (v.kind === 'strip' ? 1.2 : .4), z0: v.z - v.dims.d / 2 - .2, z1: v.z + v.dims.d / 2 + pl }; });
  const cols = Math.floor((w - .3) / COLW), rows = Math.max(1, Math.floor((d - .2) / ROWD)), lay = Math.max(1, Math.floor((h - .1) / LAYH));
  // free column runs: pack loops into whatever length is not taken by the hub or strip
  const xs = []; for (let x = t.x - w / 2 + COLW / 2 + .1; x <= t.x + w / 2 - COLW / 2 + .001;) { const b = bodies.find(q => x + COLW / 2 > q.x0 && x - COLW / 2 < q.x1); if (b) x = Math.max(x + .05, b.x1 + COLW / 2 + .02); else { xs.push(x); x += COLW; } }
  for (let l = 0; l < lay; l++) for (const x of xs) for (let r = 0; r < rows; r++) out.push({ x, z: t.z + (r - (rows - 1) / 2) * ROWD, y: P.p[1] - .12 - l * LAYH, rc: Math.min(.98, d / 2 - .1) });
  return out.length ? out : [{ x: t.x, z: t.z, y: P.p[1] - h - .2, rc: .9, over: true }];
}

/** From a port down to where the cable first runs under the desktop. */
function leg(s, X, id, e, r, lane) {
  const c = s.cables[id], ref = c[e], [d, name] = ref.split('.'), v = s.dev[d], slot = X.ends.slots[id + e] ?? 0, q = port(s, ref, slot), T = X.T, zr = REAR(s), W = s.desk.w / 2, off = .3 + r;
  const yu = -T - .34 - (lane % 4) * .24 - r, st = PLUG[name] ?? .9, P0 = q.p, P1 = [...add(q.p, mul(q.n, st)), .5], res = { port: q, under: null, pts: null };
  const wrapRear = x => [[x, r + .02, zr + .9, .5], [x, r + .02, zr - off, .35], [x, -T - .12, zr - off, .35], [x, yu, zr + .35, .3], [x, yu, zr + 1.2]];
  const onTop = (from, to, self, m) => path2(from, to, X.top.filter(o => !self.includes(o.id)), m, p => Math.abs(p[0]) < W - .2 && p[1] > zr + .15 && p[1] < -zr - .2);
  if (!v || isUnder(v) || d === 'wall') {
    if (d === 'wall') { res.pts = [P0, P1]; res.under = P1; return res; }
    const u = [P1[0], Math.min(yu, d.startsWith('leg') || v?.kind === 'ctrlbox' ? P1[1] : yu), P1[2] + q.n[2] * .15]; res.pts = [P0, P1, u]; res.under = u;
    if (pose_tray(s, d)) res.pts = [P0, P1, [P1[0] + q.n[0] * .2, -T - TRAY_GAP + .3, P1[2] + q.n[2] * .2, .4], res.under = [P1[0] + q.n[0] * .2, yu, P1[2] + q.n[2] * .2]];
    return res;
  }
  if (v.kind === 'pc') { const x = X.E[id + e]; const zz = Math.max(P1[2], zr - s.desk.wallGap + r + .3); res.pts = [P0, [P1[0], P1[1], zz, .6], [P1[0], Math.max(1.4, P1[1] - 2.2), zz, .8], [x, 1.1, Math.min(zz, zr + .5), .6], ...wrapRear(x).slice(1)]; res.under = res.pts.at(-1); return res; }
  const mon = v.kind === 'lightbar' ? v.on : armOf(s, d) ? d : null, aid = mon && armOf(s, mon);
  if (aid && !s.dev[aid].hide) {
    const A = solveArm(s, aid), x = X.E[id + e], k = { power: -.24, display: .24, usb: 0, audio: 0 }[c.type], side = [A.e[2] * k, 0, -A.e[0] * k], s1 = [A.f[2] * k, 0, -A.f[0] * k], th = A.q.pitch * Math.PI / 180;
    if (A.pole) {   // cables clip along the outside of the fold, then down the pole
      const perp = v => [v[2], 0, -v[0]], tip = sub(A.f, A.e), bent = Math.hypot(...tip) > .3, q = bent && dot(tip, perp(A.e)) < 0 ? -1 : 1, Rj = .98 + r, dy = { power: -.3, display: .08, usb: .4, audio: .4 }[c.type], se = mul(perp(A.e), q * Rj), sf = mul(perp(A.f), q * Rj), y1 = A.hy - ARM.drop;
      const pt = (p, v, y) => { const o = add(p, v); return [o[0], y, o[2], .9]; }, m1 = s.dev[aid].l1, z = zr + .9, w = A.M.u[0], sd = mul(w, dot(w, A.e) < 0 ? -3.1 : 3.1), past = y => [...add(add([A.V[0], A.J[1] + y, A.V[2]], sd), mul(A.hb, .5 + r)), 1.2], down = add(mul(perp(A.f), q * (.98 + r)), mul(A.f, k * 1.6));
      res.pts = [P0, P1, ...(d === 'lightbar' ? [past(2.6), past(-1.9)] : [[...add(P1, add([0, -.8, 0], mul(A.hb, .9))), 1.5]]), pt(A.J, add(mul(se, 1.35), mul(A.e, -.4)), A.hy - 1.9), pt(lerp(A.J, A.E, .3), se, A.hy + dy), pt(A.E, add(se, mul(A.e, .9)), A.hy + dy), ...(bent ? [pt(A.E, mul(norm(tip), Rj * 1.25), A.hy + dy - .6)] : []), pt(A.E, add(sf, mul(A.f, -.9)), y1 + dy), pt(A.B, add(sf, mul(A.f, Math.min(1.7, m1 * .4))), y1 + dy), pt(A.B, mul(down, 1.45), y1 - 1.3), pt(A.B, down, y1 - 2.4), pt(A.B, down, 1.7), [x, .75, z + .6 + k * .6, 1], ...wrapRear(x)];
      res.arm = aid; res.under = res.pts.at(-1); return res;
    }
    const below = add(mul(A.e, Math.sin(th)), [0, -Math.cos(th), 0]), run = (t, dn) => add(add(lerp(A.pin, A.H, t), mul(below, dn + r)), side), yl = ARM.link + A.rise, chan = (d, y) => add([A.B[0] + A.f[0] * d, y, A.B[2] + A.f[2] * d], s1), L = s.dev[aid].l1;
    // slack loop: round the riser on the short side between the sprung arm above and the slot in the lower link
    const bi = sub(A.e, A.f), out = Math.hypot(...bi) > .35 ? norm(bi) : [A.f[2], 0, -A.f[0]], around = (v, d, y) => add(add([A.E[0], y, A.E[2]], mul(v, d + r)), side), z = zr + .9;
    // the light bar's lead comes from above, so it passes the mounting plate on the side away from the arm
    const w = A.M.u[0], sd = mul(w, dot(w, A.e) < 0 ? -3.1 : 3.1), past = y => add(add([A.V[0], A.J[1] + y, A.V[2]], sd), mul(A.hb, .5 + r));
    res.pts = [P0, P1, ...(d === 'lightbar' ? [[...past(2.6), 1.2], [...past(-1.6), 1.2]] : [[...add(P1, add([0, -.8, 0], mul(A.hb, .9))), 1.5]]), [...add(add(A.J, add(mul(below, 1.9), [0, -2.2 * Math.max(0, Math.sin(th)), 0])), side), 2], [...run(.2, 1.15), 1.5], [...run(.8, 1.15), 1.5], [...around(A.e, Math.max(2.5, 1.5 + 1.4 * Math.sin(th)), yl + 3.8), 1], [...around(out, 1.75, yl + 3), 1], [...chan(L - 1.9, yl + 2.6), 1], [...chan(L - 2.2, yl + .8), .6], [...chan(1.5, yl + .8), .6], [...chan(1.3, yl - .5), .8],
      [...chan(1.3, 1.1), .8], [x, .75, z + .6 + k * .6, 1], ...wrapRear(x)];
    res.arm = aid; res.under = res.pts.at(-1); return res;
  }
  if (v.kind === 'micarm') {
    const m = solveMic(s), k = .72 + r, S = [m.B[0], m.y0, m.B[2]], h = [Math.cos(m.az), 0, Math.sin(m.az)], up = u => { const y = [-h[0] * u[1], Math.hypot(u[0], u[2]), -h[2] * u[1]]; return norm(y); };
    const u2 = up(norm(sub(m.E, m.J))), u1 = up(norm(sub(m.E, S))), o2 = mul(u2, k * (u2[1] > 0 ? -1 : 1)), o1 = mul(u1, -k), rear = v.mount === 'rear';
    res.pts = [P0, P1, [...add(P1, [-m.f[0] * .8, .4, -m.f[2] * .8]), 1.5], [...add(m.J, add([0, .4, 0], mul(h, -1.7))), 1.5], [...add(lerp(m.J, m.E, .22), o2), 1.2], [...add(lerp(m.J, m.E, .84), o2), 1.5], [...add(m.E, [h[0] * 0 - h[0] * .2, -2.6, -h[2] * .2]), 2.5], [...add(lerp(m.E, S, .2), o1), 1.5], [...add(lerp(m.E, S, .88), o1), 1.2]];
    if (rear) { const x = X.E[id + e]; res.pts.push([x, 1.4, zr + 1.6, 1], ...wrapRear(x)); }
    else { const q = v.mount === 'left' ? -1 : 1, z = m.B[2] - 1.6, X0 = q * W; res.pts.push([X0 - q * 1.2, 1.5, z, 1], [X0 - q * .6, r + .05, z, .5], [X0 + q * off, r + .02, z, .35], [X0 + q * off, -T - .12, z, .35], [X0 - q * .35, yu, z, .3], [X0 - q * 1.4, yu, z]); }
    res.under = res.pts.at(-1); return res;
  }
  if (v.kind === 'controller') {
    const cl = s.dev.clip, zf = -zr, x = cl ? cl.x : v.x, U = [x, yu, (cl ? cl.z : zf - 1.2) - 1.1];
    if (!s.controllerPlugged) { const z = cl ? cl.z : zf - 1.2; res.parked = true; res.port = { p: [x, -T - .55, z + .95], n: [0, 0, 1] }; res.pts = [[x, -T - .55, z + .95], [x, -T - .55, z - .6, .4], U]; res.under = U; return res; }
    const xe = clamp(x, -W + 1, W - 1), a = [P1[0], P1[2]], mid = onTop(a, [xe, zf - 1], ['pad'], .35 + r);
    res.pts = [P0, P1, ...mid.map((p, i) => [p[0], r + .02 + (i ? 0 : .25), p[1], 1.1]), [xe, r + .02, zf + off, .35], [xe, -T - .12, zf + off, .35], [xe, yu, zf - .4, .3], U]; res.under = U; return res;
  }
  // plain desktop device: straight out the back, along the surface, over the rear edge
  const x = X.E[id + e], start = [P1[0], P1[2]], tz = zr + .9, room = P1[2] > tz + .3;
  const mid = room ? onTop(start, [x, tz], [d], .3 + r + (lane % 3) * .12) : [];
  res.pts = room ? [P0, P1, ...mid.map((p, i) => [p[0], i || P1[1] < .5 ? r + .02 : r + .1, p[1], 1.2]), ...wrapRear(x).slice(1)] : [P0, [P1[0], Math.max(P1[1] * .7, r + .3), Math.max(P0[2] - .7, zr + .2), .5], ...wrapRear(x).slice(1)];
  res.under = res.pts.at(-1); return res;
}
const pose_tray = (s, d) => s.dev[d] && !['tray'].includes(s.dev[d].kind) && isUnder(s.dev[d]) && pose(s, d).tray;

/** Dip under the two frame rails wherever an under-desk run crosses them. */
function dip(s, P, r) {
  const L = s.desk.legX, yb = -s.desk.t - 1.85 - r, out = [P[0]];
  const inside = p => Math.abs(p[0]) < L && Math.abs(Math.abs(p[2]) - 3) < .95 + r;
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], n = Math.ceil(dist(a, b) / .25); let was = inside(a);
    for (let k = 1; k <= n; k++) { const p = lerp(a.slice(0, 3), b.slice(0, 3), k / n), now = inside(p); if (now !== was) { const o = lerp(a.slice(0, 3), b.slice(0, 3), (k - 1) / n), base = now ? o : p, low = now ? p : o; const A = [base[0], base[1], base[2], .5], B = [low[0], Math.min(yb, low[1]), low[2], .5]; now ? out.push(A, B) : out.push(B, A); } was = now; }
    out.push(inside(b) ? [b[0], Math.min(yb, b[1]), b[2], b[3] ?? .5] : b);
  }
  return out;
}

function loop(c, turns, r) {   // racetrack helix, returns points
  const hs = 1.12, rc = c.rc - r, per = 4 * hs + 2 * Math.PI * rc, pitch = Math.min(r * 2.15, .95 / Math.max(1, turns)), out = [], N = Math.ceil(turns * 22);
  for (let i = 0; i <= N; i++) {
    const t = turns * i / Math.max(1, N); let q = (t % 1) * per, x, z;
    if (q < 2 * hs) { x = -hs + q; z = -rc; } else if ((q -= 2 * hs) < Math.PI * rc) { const a = q / rc; x = hs + Math.sin(a) * rc; z = -Math.cos(a) * rc; } else if ((q -= Math.PI * rc) < 2 * hs) { x = hs - q; z = rc; } else { const a = (q - 2 * hs) / rc; x = -hs - Math.sin(a) * rc; z = Math.cos(a) * rc; }
    out.push([c.x + x, c.y - r - t * pitch, c.z + z, .25]);
  }
  return out;
}
/** Free-hanging run of fixed length, folded front-to-back behind the leg; more folds rather than wider ones. */
const FOLD = 4.2;
export function hang(a, b, L) {
  const f = (A, n) => Array.from({ length: 65 }, (_, i) => { const t = i / 64, p = lerp(a, b, t); return [p[0], p[1], p[2] - Math.sin(t * n * Math.PI) * A * Math.min(1, t * 6, (1 - t) * 6), 1]; });
  if (dist(a, b) >= L) return f(0, 1);
  for (let n = 3; ; n += 2) { if (plen(f(FOLD, n)) < L && n < 11) continue; let lo = 0, hi = n < 11 ? FOLD : 12; for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; plen(f(m, n)) < L ? lo = m : hi = m; } return f(lo, n); }
}
/** Starts in the open lane behind the trays, ends on the floor beside the foot. */
export function spineEnds(s) { const x = s.desk.legX + 2.1, z = -s.desk.d / 2 + 1.6; return { top: [x, -s.desk.t - 1.2, z], bot: [x, .55 - s.desk.height, z + 2.6] }; }

/** No spine: strapped to the upper leg, then a loose loop to the outlet, cut to still have slack with the desk at full height. */
function drape(s, a, b, floor) {
  const L = dist([a[0], a[1] + s.desk.max - s.desk.height, a[2]], b) + 4, f = (sag, out) => Array.from({ length: 49 }, (_, i) => { const t = i / 48, p = lerp(a, b, t); return [p[0] + Math.sin(t * Math.PI) * out, Math.max(floor, p[1] - sag * 4 * t * (1 - t)), p[2], 1]; });
  const fit = (g, hi) => { let lo = 0; for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; plen(g(m)) < L ? lo = m : hi = m; } return lo; }, low = Math.max(0, Math.min(a[1], b[1]) - floor), sag = fit(q => f(q, 0), low); return f(sag, fit(q => f(sag, q), 14));   // whatever cannot hang above the floor lies to the side
}
export function routeOne(s, X, id) {
  const c = s.cables[id], r = c.dia / 2, lane = X.lanes[id], T = X.T, zr = REAR(s), W = s.desk.w / 2, A = leg(s, X, id, 'a', r, lane), coil = X.coil[id], yu = -T - .34 - (lane % 4) * .24 - r;
  const isMain = id === 'main', B = isMain ? null : leg(s, X, id, 'b', r, lane), mine = [c.a, c.b].map(q => q.split('.')[0]);
  const obs = X.under.filter(o => o.id !== c.zone && o.id !== 'coil:' + id && !(o.id === 'frame' && mine.some(m => m.startsWith('leg'))) && !(mine.includes(o.id))), m = .22 + r + (lane % 3) * .1;
  const bound = p => Math.abs(p[0]) < W - .3 && p[1] > zr + .3 && p[1] < -zr - .3;
  const run = (a, b) => path2([a[0], a[2]], [b[0], b[2]], obs, m, bound).map(p => [p[0], yu, p[1], 1]);
  const vias = c.via.map(v => [v[0], yu, v[1]]), rc = coil.rc - r, inn = [coil.x - 1.12 - .7, yu, coil.z - rc];
  const chain = (pts) => { const o = []; for (let i = 1; i < pts.length; i++) o.push(...run(pts[i - 1], pts[i]).slice(i > 1 ? 1 : 0)); return o; };
  const U1 = dip(s, chain([A.under, ...vias, inn]), r);
  let tail, sp = null, outPt = [coil.x + 1.12, yu, coil.z + .15];
  if (isMain) {
    sp = spineEnds(s); const O = port(s, 'wall.outlet'), h = s.desk.height, wz = zr - s.desk.wallGap;
    const down = s.spine.on ? hang(sp.top, sp.bot, s.spine.len) : null, tie = [s.desk.legX + 2.4, -T - 8, -1.6], fl = r + .02 - h;
    const wallRun = [[sp.bot[0], fl + .3, sp.bot[2] - .5, .6], [sp.bot[0] + .4, fl, sp.bot[2] - 1.6, 1], [O.p[0], fl, wz + 1.2, 1], [O.p[0], O.p[1] - 1.2, wz + 1.3, 1], [O.p[0], O.p[1], wz + 1.35, .4], O.p];
    const loose = [[tie[0], tie[1] + 5, tie[2], .8], ...drape(s, tie, [O.p[0], O.p[1] - 1.5, wz + 1.4], fl), [O.p[0], O.p[1], wz + 1.35, .4], O.p], over = down ? sp.top : tie;
    tail = [...dip(s, chain([outPt, [over[0], yu, over[2]]]), r), ...(down ? [...down, ...wallRun] : loose)]; sp.pts = down;
  } else tail = [...dip(s, chain([outPt, B.under]), r), ...B.pts.slice().reverse()];
  const build = t => smooth([...A.pts, ...U1.slice(1), ...(t > 0 ? loop(coil, t, r) : []), ...tail]);
  const L0 = plen(build(0)), out = { id, L0, len: c.own ?? c.len, over: !!coil.over, flat: !!coil.flat, exit: X.E[id + 'a'], parked: A.parked, spine: sp, coil: null, A: A.port, B: isMain ? port(s, 'wall.outlet') : B.port, U: U1, clips: [] };
  const L = out.len ?? L0 + c.target; out.slack = L - L0; out.len = L;
  let pts;
  if (out.slack > 4.2) { let lo = .12, hi = 11; for (let i = 0; i < 13; i++) { const k = (lo + hi) / 2; plen(build(k)) < L ? lo = k : hi = k; } pts = build(lo); out.turns = lo; out.coil = { x: coil.x, y: coil.y, z: coil.z - rc, h: Math.min(.95, lo * r * 2.15) + r * 2 }; if (hi > 10.9) out.bulky = true; }
  else pts = build(0);
  if (out.slack < 0) { let cut = -out.slack; while (pts.length > 2 && cut > 0) { const d = dist(pts[0], pts[1]); if (d > cut) { pts[0] = lerp(pts[0], pts[1], cut / d); cut = 0; } else { pts.shift(); cut -= d; } } out.gap = [A.port.p, pts[0]]; }
  // releasable clips where the run turns or every ~9 in, only on the underside
  let acc = 6; for (const P of [U1, isMain ? [] : tail.slice(0, -B.pts.length)]) for (let i = 1; i < P.length; i++) { const n = dist(P[i - 1], P[i]); acc += n; if (acc > 9 && n > 1.2 && Math.abs(P[i - 1][1] - yu) < .01 && Math.abs(P[i][1] - yu) < .01) { out.clips.push([...lerp(P[i - 1].slice(0, 3), P[i], .5)]); acc = 0; } }
  out.pts = pts; out.r = r;
  const k = out.slack / Math.max(1, c.target); out.status = out.slack < 0 ? 'short' : out.slack < 2.5 || k < .3 ? 'tight' : k < .98 ? 'low' : 'ok';
  return out;
}
export function routeAll(s, only) {
  const X = context(s), out = {}; for (const id in s.cables) if (active(s, id) && (!only || only(id))) out[id] = routeOne(s, X, id); out.$ = X; return out;
}
/** Smallest stock length that covers the route plus the wanted service loop. */
export const recommend = (type, need) => { const z = TYPES[type].sizes.find(f => f * 12 >= need); return z ? z * 12 : Math.ceil(need / 12) * 12; };
export function planLengths(s) {
  const plugged = s.controllerPlugged; s.controllerPlugged = true;
  const R = routeAll(s); for (const id in R) if (id !== '$') s.cables[id].len = recommend(s.cables[id].type, R[id].L0 + s.cables[id].target);
  s.controllerPlugged = plugged;
}
/** Does any cable pass through something solid? Returns [cable, thing, point]. */
export function clipping(s, R) {
  const IN = /link1|post|clamp|under|spine/;   // parts of its own arm a cable may run inside or along
  const out = [], T = s.desk.t, W = s.desk.w / 2, Z = s.desk.d / 2, all = Object.keys(s.dev).filter(k => s.dev[k].kind !== 'tray' && s.dev[k].kind !== 'clip').flatMap(k => boxes(s, k).map(b => ({ id: k, ...b }))), F = frameBoxes(s).map(b => ({ id: 'frame', ...b }));
  for (const id in R) {
    if (id === '$') continue; const c = s.cables[id], own = [c.a, c.b].map(q => q.split('.')[0]), mon = own.map(o => s.dev[o]?.on ?? o), arms = mon.map(o => armOf(s, o)); const P = R[id].pts;
    const seen = new Set(), solid = [...all.filter(b => !own.includes(b.id) && !(arms.includes(b.id) && IN.test(b.tag)) && !mon.includes(b.id)), ...(own.some(o => o.startsWith('leg')) ? [] : F)];
    for (let i = 1; i < P.length; i++) for (let k = 0, n = Math.ceil(dist(P[i], P[i - 1]) / .4); k < n; k++) {
      const p = lerp(P[i - 1], P[i], k / n); if (Math.abs(p[0]) < W - .02 && Math.abs(p[2]) < Z - .02 && p[1] < -.02 && p[1] > -T + .02 && !seen.has('desktop')) { seen.add('desktop'); out.push([id, 'desktop', p]); }
      for (const b of solid) { if (seen.has(b.id)) continue; const d = sub(p, b.c); if (b.u.every((u, j) => Math.abs(dot(d, u)) < b.h[j] - .03)) { seen.add(b.id); out.push([id, b.id, p]); } }
    }
  }
  return out;
}
