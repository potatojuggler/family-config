// desk-configurator/js/kin.js
// Poses, arm kinematics and collision. Pure functions of the state; no rendering.
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = a => Math.hypot(...a), dist = (a, b) => len(sub(a, b)), lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
export const norm = a => mul(a, 1 / (len(a) || 1)), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const R = Math.PI / 180;

/** Column axes for yaw·pitch·roll (three.js order YXZ), degrees. */
export function axes(ry = 0, rx = 0, rz = 0) {
  const [a, b, c] = [ry * R, rx * R, rz * R], [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
  return [[ca * cc + sa * sb * sc, cb * sc, -sa * cc + ca * sb * sc], [-ca * sc + sa * sb * cc, cb * cc, sa * sc + ca * sb * cc], [sa * cb, -sb, ca * cb]];
}
export const toWorld = (P, p) => add(P.p, add(add(mul(P.u[0], p[0]), mul(P.u[1], p[1])), mul(P.u[2], p[2])));
export const dirWorld = (P, n) => add(add(mul(P.u[0], n[0]), mul(P.u[1], n[1])), mul(P.u[2], n[2]));

const inTray = (s, v) => Object.values(s.dev).find(t => t.kind === 'tray' && !t.hide && t !== v && Math.abs(v.x - t.x) < t.dims.w / 2 && Math.abs(v.z - t.z) < t.dims.d / 2);
export const TRAY_GAP = 1.35;   // open space between underside and tray rim, so cables can be lifted in and out

/** Pose (origin + axes) of any device. Desk items: origin at bottom centre. Under-desk: top centre. Monitors: centre of the screen face. */
export function pose(s, id) {
  const v = s.dev[id], T = s.desk.t;
  if (v.kind === 'lightbar') {
    const M = pose(s, v.on), m = s.dev[v.on], port = Math.abs(((m.rz % 180) + 180) % 180 - 90) < 45, h = (port ? m.dims.w : m.dims.h) / 2;
    const up = axes(m.ry, m.rx, 0); return { p: toWorld({ p: M.p, u: up }, [v.off, h, 0]), u: up };
  }
  if (KIND_UNDER.has(v.kind)) {
    let y = -T; const t = v.kind === 'tray' ? null : inTray(s, v);
    if (v.kind === 'tray') y = -T - TRAY_GAP; else if (t) y = -T - TRAY_GAP - t.dims.h + .12 + v.dims.h;
    return { p: [v.x, y, v.z], u: axes(v.ry), tray: t };
  }
  return { p: [v.x, v.y || 0, v.z], u: axes(v.ry, v.rx, v.rz) };
}
const KIND_UNDER = new Set(['tray', 'hub', 'strip', 'brick', 'ctrlbox', 'handset', 'clip']);
export const isUnder = v => KIND_UNDER.has(v.kind);

/** Fixed parts of the arm, inches: plate, short post, cable-channel link, riser tube, elbow block; plan offsets of the hinge and the head swivel. */
export const ARM = { plate: .3, link: 2.2, linkH: 1.7, block: 6.3, hinge: 1.5, head: .8, neck: 1.2, tilt: 1.1, back: 1.9, drop: 1.25 };   // drop: how far the pole mount's inner link sits below its outer one
const yaw = d => Math.atan2(d[0], d[2]) / R, wrap = d => ((d + 540) % 360) - 180;
/**
 * Six joints: base swivel, elbow swivel, sprung-arm pitch (the only one that changes height), head swivel, tilt, screen rotation.
 * The sprung arm is a parallelogram, so the head stays upright at any pitch. Solves them for the monitor's pose and reports what is out of range.
 */
export function solveArm(s, id) {
  const pole = !!s.dev[id].pole;   // pole mount: two level links on a collar, so the collar's height is the mount height
  const a = s.dev[id], M = pose(s, a.mon), m = s.dev[a.mon], back = mul(M.u[2], -1), hb = norm([back[0], 0, back[2]]);
  const V = add(M.p, mul(back, m.dims.d)), T = add(V, mul(back, ARM.tilt)), J = add(T, mul(hb, ARM.neck)), B = [a.x, 0, -s.desk.d / 2 + ARM.back];
  const need = Math.max(0, J[1] - a.hMax - a.riser), low = Math.max(0, a.hMin - J[1]), rise = a.riser + need, hy = pole ? clamp(J[1], a.hMin, a.hMax + rise) : a.hinge + rise;
  const lim = h => Math.asin(clamp((h - a.hinge) / a.l2, -1, 1)), th = pole ? 0 : clamp(Math.asin(clamp((J[1] - hy) / a.l2, -1, 1)), lim(a.hMin), lim(a.hMax)), l2h = pole ? a.l2 : ARM.hinge + a.l2 * Math.cos(th) + ARM.head;
  let dx = J[0] - B[0], dz = J[2] - B[2], d = Math.hypot(dx, dz); if (d < .01) { dx = d = .01; dz = 0; }
  const max = a.l1 + l2h, min = Math.abs(a.l1 - l2h), dc = clamp(d, min + 1e-3, max - 1e-3), ux = dx / d, uz = dz / d;
  const k = (dc * dc + a.l1 * a.l1 - l2h * l2h) / (2 * dc), hgt = Math.sqrt(Math.max(0, a.l1 * a.l1 - k * k));
  const el = sgn => [B[0] + ux * k - uz * hgt * sgn, hy, B[2] + uz * k + ux * hgt * sgn], wall = -s.desk.d / 2 - s.desk.wallGap;
  // the 180° stop keeps the lower link in front of its base; the head turns ±90°, so the arm must not point away from the user
  const cost = e => Math.max(0, wall + 1 - e[2]) * 3 + (pole ? 0 : Math.max(0, B[2] - e[2]) * 2) + Math.max(0, e[2] - J[2]) * 2 + Math.abs(e[2] - (B[2] + J[2]) / 2) * .01;
  const c1 = el(1), c2 = el(-1), E = a.elbow === 'left' ? (c1[0] < c2[0] ? c1 : c2) : a.elbow === 'right' ? (c1[0] < c2[0] ? c2 : c1) : cost(c1) <= cost(c2) ? c1 : c2;
  const e = norm([J[0] - E[0], 0, J[2] - E[2]]), f = norm([E[0] - B[0], 0, E[2] - B[2]]), H = pole ? E : add(E, mul(e, ARM.hinge)), pin = add(H, add(mul(e, a.l2 * Math.cos(th)), [0, a.l2 * Math.sin(th), 0])), Jd = pole ? pin : add(pin, mul(e, ARM.head));
  const q = { base: yaw(f), elbow: wrap(yaw(e) - yaw(f)), pitch: th / R, height: hy, swivel: wrap(m.ry - yaw(e)), tilt: m.rx, turn: m.rz };
  return { pole, B, hy, rise, need, low, E, H, pin, e, f, J: Jd, want: J, T, V, back, hb, q, far: Math.max(0, d - max), near: Math.max(0, min - d), wallHit: Math.max(0, wall + .8 - E[2]), stop: pole ? 0 : Math.max(0, Math.abs(q.base) - 90), M };
}
/** Turn one joint and carry the monitor along with it. */
export function setJoint(s, id, name, deg) {
  const a = s.dev[id], m = s.dev[a.mon], r = solveArm(s, id), q = { ...r.q, [name]: deg }, dir = y => [Math.sin(y * R), 0, Math.cos(y * R)], f = dir(q.base), e = dir(q.base + q.elbow), l2h = r.pole ? a.l2 : ARM.hinge + a.l2 * Math.cos(q.pitch * R) + ARM.head;
  const E = add(r.B, mul(f, a.l1)), J = add(E, mul(e, l2h)), J1 = [J[0], r.pole ? q.height : r.hy + a.l2 * Math.sin(q.pitch * R), J[2]], d = sub(J1, r.want); m.x += d[0]; m.y += d[1]; m.z += d[2];
  a.elbow = 'left'; const g = solveArm(s, id).E; if (dist(g, [E[0], g[1], E[2]]) > .05) a.elbow = 'right';   // stay on the same side of the fold
}
export const armOf = (s, mon) => Object.keys(s.dev).find(k => s.dev[k].kind === 'arm' && s.dev[k].mon === mon);

/** Keep a monitor inside what its arm can physically do. Horizontal reach always; height only when "hold to arm limits" is on. */
export function clampToArm(s, mon) {
  const id = armOf(s, mon); if (!id) return;
  const v = s.dev[mon], a = s.dev[id];
  if (s.holdArms) {
    const j = solveArm(s, id).want[1]; v.y += clamp(j, a.hMin + a.riser, a.hMax + a.riser) - j;
  }
  for (let i = 0; i < 2; i++) {
    const r = solveArm(s, id), d = Math.hypot(r.want[0] - r.B[0], r.want[2] - r.B[2]) || 1, e = r.far ? r.far + .01 : r.near ? -r.near - .01 : 0;
    if (!e) break; v.x -= (r.want[0] - r.B[0]) / d * e; v.z -= (r.want[2] - r.B[2]) / d * e;
  }
}

export const eye = s => [s.seat.x, s.seat.eye - s.desk.height + 0, s.dev.oled.z + s.seat.dist];
/** Boom arm: swivel base plus two links, elbow up. `use` sweeps from parked (0) to in front of the mouth (1). */
export function solveMic(s) {
  const a = s.dev.micarm, W = s.desk.w / 2, Dz = s.desk.d / 2;
  const B = a.mount === 'left' ? [-W + 1, 0, a.pos] : a.mount === 'right' ? [W - 1, 0, a.pos] : [a.pos, 0, -Dz + 1], y0 = 3.2;
  const cyl = t => [Math.atan2(t.z - B[2], t.x - B[0]), Math.hypot(t.x - B[0], t.z - B[2]), t.y];
  const p = cyl(a.park), q = cyl(a.inUse); let da = q[0] - p[0]; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
  const u = a.use, az = p[0] + da * u, rr = p[1] + (q[1] - p[1]) * u, yy = p[2] + (q[2] - p[2]) * u + Math.sin(u * Math.PI) * 3;
  const want = [B[0] + Math.cos(az) * rr, yy, B[2] + Math.sin(az) * rr], drop = 2.6;
  const hx = rr, hy = yy + drop - y0, d0 = Math.hypot(hx, hy) || .01, d = clamp(d0, Math.abs(a.la - a.lb) + .5, a.la + a.lb - .02), k = d / d0;
  const base = Math.atan2(hy, hx), al = Math.acos(clamp((a.la * a.la + d * d - a.lb * a.lb) / (2 * a.la * d), -1, 1)), t1 = Math.min(base + al, 1.62);
  const at = (r, y) => [B[0] + Math.cos(az) * r, y, B[2] + Math.sin(az) * r];
  const E = at(a.la * Math.cos(t1), y0 + a.la * Math.sin(t1)), J = at(hx * k, y0 + hy * k), mic = add(J, [0, -drop, 0]);
  const e = eye(s), mouth = [e[0], e[1] - 3, e[2] - 1], toM = sub(mouth, mic), parkDir = [Math.cos(az), 0, Math.sin(az)];
  let f = norm(lerp(parkDir, norm([toM[0], toM[1] * .6, toM[2]]), clamp(u * 1.4 - .4, 0, 1))); if (len(f) < .5) f = parkDir;
  return { B, y0, E, J, mic, f, mouth, short: Math.max(0, d0 - (a.la + a.lb)), az, want };
}

// ---- collision: oriented boxes, separating axis test ----
const box = (P, c, h, tag) => ({ c: toWorld(P, c), u: P.u, h, tag });
/** A box around the segment p–q with cross-section w × w2. */
export function segBox(p, q, w, w2 = w, tag) {
  const x = norm(sub(q, p)), up = Math.abs(x[1]) > .95 ? [0, 0, 1] : [0, 1, 0], z = norm(cross(x, up)), y = cross(z, x);
  return { c: lerp(p, q, .5), u: [x, y, z], h: [dist(p, q) / 2, w / 2, w2 / 2], tag };
}
const I = { p: [0, 0, 0], u: axes() };

export function boxes(s, id) {
  const v = s.dev[id]; if (!v || v.hide) return [];
  if (v.kind === 'arm') {
    const r = solveArm(s, id), yl = ARM.link + r.rise + ARM.linkH / 2, z0 = -s.desk.d / 2, t = s.desk.t, at = (p, y) => [p[0], y, p[2]];
    const clampB = [box(I, [v.x, -t - .55, z0 + v.clampD / 2], [1.5, .55, v.clampD / 2], 'under'), box(I, [v.x, -t / 2, z0 - .16], [1.5, t / 2 + .3, .14], 'spine')], y1 = r.hy - ARM.drop;
    if (r.pole) return [box(I, [v.x, .16, z0 + 2.1], [v.clampW / 2, .15, 2.1], 'clamp'), box(I, [v.x, (v.pole + r.rise) / 2 + .2, r.B[2]], [.68, (v.pole + r.rise) / 2, .68], 'post'), box(I, [v.x, y1, r.B[2]], [.95, .7, .95], 'collar'),
      segBox(at(r.B, y1), at(r.E, y1), .95, 1.25, 'link1'), box(I, [r.E[0], r.hy - ARM.drop / 2, r.E[2]], [.66, ARM.drop / 2 + .5, .66], 'joint'), segBox(r.E, r.pin, .95, 1.25, 'link2'), segBox(r.J, r.T, 1.4, 1.3, 'head'), segBox(r.T, r.V, 1.2, 1.6, 'head'), ...clampB];
    return [box(I, [r.B[0], .16, z0 + 2.4], [v.clampW / 2, .15, 2.4], 'clamp'), box(I, [r.B[0], yl / 2 + .2, r.B[2]], [.72, yl / 2 - .1, .72], 'post'),
      segBox(at(r.B, yl), add(at(r.E, yl), mul(r.f, .75)), ARM.linkH, 1.55, 'link1'), box(I, [r.E[0], (yl + r.hy) / 2, r.E[2]], [.76, (r.hy - yl) / 2, .76], 'riser'), segBox(add(at(r.E, r.hy - .8), mul(r.e, -.7)), at(r.H, r.hy - .8), 2.6, 1.5, 'elbow'), segBox(r.H, r.pin, 1.9, 1.55, 'link2'), segBox(r.J, r.T, 1.4, 1.4, 'head'), segBox(r.T, r.V, 1.2, 1.6, 'head'),
      ...clampB];
  }
  if (v.kind === 'micarm') {
    const r = solveMic(s), t = s.desk.t, out = v.mount === 'rear' ? [0, 0, -1] : [v.mount === 'left' ? -1 : 1, 0, 0], u = [Math.abs(out[0]) ? 1.1 : .9, 0, Math.abs(out[2]) ? 1.1 : .9];
    return [box(I, [r.B[0], .3, r.B[2]], [u[0], .3, u[2]], 'clamp'), segBox([r.B[0], .5, r.B[2]], [r.B[0], r.y0, r.B[2]], 1, 1, 'post'), segBox([r.B[0], r.y0, r.B[2]], r.E, 1.05, 1.05, 'link1'), segBox(r.E, r.J, 1.05, 1.05, 'link2'),
      segBox(add(r.mic, mul(r.f, -3.4)), add(r.mic, mul(r.f, 3.6)), 2.6, 2.6, 'mic'), box(I, [r.B[0], -t - .8, r.B[2]], [.9, .8, .9], 'under')];
  }
  const P = pose(s, id), { w, h, d } = v.dims;
  if (KINDS_MON.has(v.kind)) return [box(P, [0, 0, -.28], [w / 2, h / 2, .28], 'panel'), box(P, [0, 0, -d / 2 - .1], [w * .3, h * .3, d / 2 - .1], 'back')];
  if (v.kind === 'lightbar') return [box(P, [0, .55, .25], [w / 2, .5, .55], 'bar'), box(P, [0, -.35, -1.5], [1.5, 1.2, .6], 'weight')];
  if (isUnder(v)) return [box(P, [0, -h / 2, 0], [w / 2, h / 2, d / 2], v.kind)];
  const round = v.kind === 'speaker' || v.kind === 'mesh', k = round ? .94 : 1; if (round) P.u = axes();   // turning a round thing takes no extra room
  return [box(P, [0, h / 2 + .005, 0], [w / 2 * k, h / 2 - .005, d / 2 * k], v.kind)];
}
const KINDS_MON = new Set(['oled', 'nitro']);

export function frameBoxes(s) {
  const t = s.desk.t, L = s.desk.legX, b = (c, h, tag) => ({ ...box(I, c, h, tag) });
  return [b([0, -t - .95, 3], [L, .75, .8], 'rail'), b([0, -t - .95, -3], [L, .75, .8], 'rail'), b([-L, -t - 1.4, 0], [1.9, 1.3, 3.9], 'leg'), b([L, -t - 1.4, 0], [1.9, 1.3, 3.9], 'leg'),
    b([-L, -t - 14, 0], [1.6, 13, 1.1], 'leg'), b([L, -t - 14, 0], [1.6, 13, 1.1], 'leg'), b([-L, -t - .1, 0], [1.4, .1, 11], 'bracket'), b([L, -t - .1, 0], [1.4, .1, 11], 'bracket')];
}

export function hit(a, b, eps = .02) {
  const d = sub(b.c, a.c), ax = [...a.u, ...b.u]; for (const i of a.u) for (const j of b.u) { const c = cross(i, j); if (len(c) > .05) ax.push(norm(c)); }
  let best = 1e9;
  for (const n of ax) {
    const ra = a.h[0] * Math.abs(dot(a.u[0], n)) + a.h[1] * Math.abs(dot(a.u[1], n)) + a.h[2] * Math.abs(dot(a.u[2], n)), rb = b.h[0] * Math.abs(dot(b.u[0], n)) + b.h[1] * Math.abs(dot(b.u[1], n)) + b.h[2] * Math.abs(dot(b.u[2], n));
    const o = ra + rb - Math.abs(dot(d, n)); if (o <= eps) return 0; best = Math.min(best, o);
  }
  return best;
}
export const corners = b => [-1, 1].flatMap(i => [-1, 1].flatMap(j => [-1, 1].map(k => add(b.c, add(add(mul(b.u[0], b.h[0] * i), mul(b.u[1], b.h[1] * j)), mul(b.u[2], b.h[2] * k))))));

const attached = (s, a, b) => {
  const x = s.dev[a], y = s.dev[b], one = (p, q, pi, qi) => (p.kind === 'arm' && p.mon === qi) || (p.kind === 'lightbar' && p.on === qi) || (p.kind === 'tray' && isUnder(q) && inTray(s, q) === p);
  return one(x, y, a, b) || one(y, x, b, a);
};
/** Every overlapping pair, as [idA, idB, depth]. idB may be 'frame', 'wall' or 'edge'. */
export function collisions(s, only) {
  const ids = Object.keys(s.dev).filter(k => !s.dev[k].hide), B = Object.fromEntries(ids.map(k => [k, boxes(s, k)])), out = [], F = frameBoxes(s);
  const W = s.desk.w / 2, Z = s.desk.d / 2, wall = -Z - s.desk.wallGap;
  ids.forEach((a, i) => {
    for (const b of ids.slice(i + 1)) {
      if (only && a !== only && b !== only) continue; if (attached(s, a, b)) continue;
      let m = 0; for (const p of B[a]) for (const q of B[b]) m = Math.max(m, hit(p, q)); if (m) out.push([a, b, m]);
    }
    if (only && a !== only) return;
    const v = s.dev[a], cs = B[a].flatMap(corners), under = isUnder(v);
    if (under || v.kind === 'arm' || v.kind === 'micarm') { let m = 0; for (const p of B[a]) if (under || p.tag === 'under') for (const q of F) if (!(v.kind === 'ctrlbox' && q.tag === 'rail')) m = Math.max(m, hit(p, q)); if (m) out.push([a, 'frame', m]); }
    const back = Math.min(...cs.map(c => c[2])); if (back < wall - .01) out.push([a, 'wall', wall - back]);
    if (v.kind !== 'arm' && v.kind !== 'micarm' && v.kind !== 'lightbar') {
      if (KINDS_MON.has(v.kind)) { const lo = Math.min(...cs.map(c => c[1])); if (lo < .05) out.push([a, 'desktop', .05 - lo]); }
      else { const o = Math.max(...cs.map(c => Math.max(Math.abs(c[0]) - W, Math.abs(c[2]) - Z))); if (o > .02) out.push([a, 'edge', o]); }
    } else if (v.kind === 'micarm') { const lo = Math.min(...B[a].filter(b => /link|mic/.test(b.tag)).flatMap(corners).map(c => c[1])); if (lo < 0) out.push([a, 'desktop', -lo]); }
  });
  return out;
}
/** Desktop footprint of a device as a rotated rectangle (or none if it floats). */
export function footprint(s, id) {
  const v = s.dev[id]; if (!v || v.hide) return null;
  if (v.kind === 'arm') return { x: v.x, z: -s.desk.d / 2 + 2.4, hx: v.clampW / 2, hz: 2.4, ry: 0 };
  if (v.kind === 'micarm') { const r = solveMic(s); return { x: r.B[0], z: r.B[2], hx: 1.1, hz: 1.1, ry: 0 }; }
  if (isUnder(v) || KINDS_MON.has(v.kind) || v.kind === 'lightbar') return null;
  return { x: v.x, z: v.z, hx: v.dims.w / 2, hz: v.dims.d / 2, ry: v.ry };
}
