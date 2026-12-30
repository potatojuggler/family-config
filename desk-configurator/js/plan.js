// desk-configurator/js/plan.js
// Turns a layout into advice: warnings, measurements, shopping list, install steps.
import { KINDS, TYPES, label } from './state.js';
import * as K from './kin.js';
import { routeOne, portUse, port, active, spineEnds, clipping, recommend } from './cables.js';
const { add, sub, mul, dot, dist, lerp, clamp } = K;

export const fmt = (s, v, dp = 1) => s.units === 'cm' ? `${(v * 2.54).toFixed(dp)} cm` : `${+v.toFixed(dp)} in`;
export const ft = (s, v) => s.units === 'cm' ? `${(v * .0254).toFixed(1)} m` : `${+(v / 12).toFixed(1)} ft`;
const cap = t => t[0].toUpperCase() + t.slice(1);

const nearest = (b, p) => { const d = sub(p, b.c); return b.u.reduce((q, u, i) => add(q, mul(u, clamp(dot(d, u), -b.h[i], b.h[i]))), b.c); };
/** Closest approach of two devices (sampled along box edges and faces), with the two points. */
export function gapBetween(s, a, b) {
  const A = K.boxes(s, a), B = K.boxes(s, b); let best = { d: 1e9 }; const g = [-1, -.75, -.5, -.25, 0, .25, .5, .75, 1];
  const scan = (P, Q, flip) => { for (const p of P) for (const i of g) for (const j of g) for (const k of g) { if (Math.abs(i) < 1 && Math.abs(j) < 1 && Math.abs(k) < 1) continue; const x = add(p.c, add(add(mul(p.u[0], p.h[0] * i), mul(p.u[1], p.h[1] * j)), mul(p.u[2], p.h[2] * k))); for (const q of Q) { const y = nearest(q, x), d = dist(x, y); if (d < best.d) best = { d, a: flip ? y : x, b: flip ? x : y }; } } };
  scan(A, B, false); scan(B, A, true); return best;
}
const rayHit = (b, o, e) => { let t0 = 0, t1 = 1; const d = sub(e, o), r = sub(b.c, o); for (let i = 0; i < 3; i++) { const x = dot(b.u[i], r), f = dot(b.u[i], d); if (Math.abs(f) < 1e-9) { if (Math.abs(x) > b.h[i]) return false; continue; } const p = (x - b.h[i]) / f, q = (x + b.h[i]) / f; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); } return t0 < t1; };
/** Share of a screen hidden from the seated eye by a device (0–1). */
export function hides(s, dev, screen) {
  const P = K.pose(s, screen), { w, h } = s.dev[screen].dims, B = K.boxes(s, dev), e = K.eye(s); let n = 0, c = 0;
  for (let i = 0; i < 24; i++) for (let j = 0; j < 14; j++) { c++; const p = K.toWorld(P, [(i + .5) / 24 * w - w / 2, (j + .5) / 14 * h - h / 2, .1]); if (B.some(b => rayHit(b, e, p))) n++; } return n / c;
}
export function barReport(s) {
  const b = s.dev.lightbar; if (b.hide) return null; const y = K.pose(s, 'lightbar').p[1], e = K.eye(s), light = (18 / Math.max(4, y)) ** 2;
  const other = b.on === 'oled' ? 'nitro' : 'oled', block = s.dev[other].hide ? 0 : hides(s, 'lightbar', other);
  return { y, light, glare: y > e[1] + 1.5, block, needGap: 1.4 };
}
export const load = s => Object.entries(s.dev).reduce((t, [k, v]) => t + (v.hide ? 0 : v.watts ?? KINDS[v.kind].watts ?? 0), 0);

export function checks(s, R) {
  const out = [], push = (sev, title, text, o = {}) => out.push({ sev, title, text, ...o }), f = v => fmt(s, v), L = id => label(s, id);
  for (const [a, b, d] of K.collisions(s)) {
    const w = { frame: 'the desk frame', wall: 'the wall', edge: 'the desk edge', desktop: 'the desktop' }[b];
    push('bad', b === 'edge' ? `${L(a)} hangs off the desk` : `${L(a)} hits ${w ?? L(b)}`, `Overlap of ${f(d)}. Move one of them apart.`, { dev: a });
  }
  for (const [c, b] of clipping(s, R)) push('bad', `${s.cables[c].label} cable runs through ${b === 'frame' ? 'the desk frame' : b === 'desktop' ? 'the desktop' : L(b)}`, 'Add a routing point or change where it drops over the edge.', { cable: c });
  for (const id in s.dev) {
    const v = s.dev[id]; if (v.kind !== 'arm' || v.hide) continue; const a = K.solveArm(s, id), m = L(v.mon);
    if (a.need > .05) push('bad', `${cap(L(id).replace(/^Arm/, 'arm'))} is ${f(a.need)} too short`, `The mount point needs to sit ${f(a.want[1])} above the desk. This arm tops out at ${f(v.hMax + v.riser)}. The red section of post is the extra height you would have to add. The arm model is not confirmed, so check its spec first.`, { dev: id, fix: ['Try portrait instead', 'preset:portrait'] });
    if (a.low > .05) push('warn', `${m} sits lower than its arm can go`, `Raise it ${f(a.low)}, or lower the arm's minimum height if yours goes lower.`, { dev: id });
    if (a.far > .05) push('bad', `${m} is out of its arm's reach`, `${f(a.far)} too far from the clamp.`, { dev: id });
    if (a.near > .05) push('warn', `${m} is too close to its arm post`, 'The arm cannot fold that tightly. Move the clamp sideways.', { dev: id });
    if (a.wallHit > .05) push('warn', `The ${m} arm's elbow touches the wall`, `Needs ${f(a.wallHit)} more room behind the desk, or move the clamp sideways.`, { dev: id });
    const lb = v.kg ?? s.dev[v.mon].lb ?? KINDS[s.dev[v.mon].kind].lb; if (lb > v.load) push('bad', `${m} is too heavy for its arm`, `${lb} lb on an arm rated ${v.load} lb.`, { dev: id }); else if (lb > v.load * .85) push('warn', `${m} is close to its arm's weight limit`, `${lb} lb (estimate) on an arm rated ${v.load} lb. Weigh it or check the label.`, { dev: id });
  }
  for (const id of ['oled', 'nitro']) { const v = s.dev[id], [a, b] = KINDS[id].rx; if (!v.hide && (v.rx < a || v.rx > b)) push('warn', `${L(id)} tilt is beyond a typical arm head`, `${v.rx}° is outside ${a}° to ${b}° (estimate).`, { dev: id }); }
  for (const id in R) {
    if (id === '$') continue; const r = R[id], c = s.cables[id], t = c.label;
    if (r.status === 'short') push('bad', `${t} cable is ${f(-r.slack)} too short`, `The route is ${f(r.L0)} and the cable is ${f(r.len)}. It is drawn unplugged.`, { cable: id });
    else if (r.status === 'tight') push('warn', `${t} cable is under tension`, `Only ${f(r.slack)} spare. The plugs will take the strain when anything moves.`, { cable: id });
    else if (r.status === 'low' && !r.parked) push('info', `${t} cable has less spare than you wanted`, `${f(r.slack)} spare, target ${f(c.target)}.`, { cable: id });
    if (r.over) push('warn', `No room in the tray for the ${t} loop`, 'Make the tray longer or deeper, or use a shorter cable.', { cable: id });
    else if (r.bulky) push('warn', `${t} cable is far too long`, 'Its loop will not fit neatly. A shorter one would.', { cable: id });
    if (c.type === 'display' && r.len > 121) push('warn', `${t} is over 10 ft`, 'Long passive display cables often fail at 1440p high refresh. Look for one certified for your refresh rate at this length.', { cable: id });
    for (const [e, q] of [['a', r.A], ['b', r.B]]) {
      const [d, nm] = c[e].split('.'); if (r.parked && e === 'a' || !q || d === 'wall') continue; const reach = { ac: 1.9, gpu1: 1.9, gpu2: 1.9 }[nm] ?? 1.1, tip = add(q.p, mul(q.n, reach));
      if (tip[2] < -s.desk.d / 2 - s.desk.wallGap) { push('warn', `${t} plug is pushed against the wall`, `It needs about ${f(reach)} behind the port.`, { cable: id }); continue; }
      if (nm === 'cord' || nm === 'motor' || s.dev[d]?.kind === 'ctrlbox') continue;
      const own = [d, s.dev[d]?.on, K.armOf(s, d)]; for (const o in s.dev) if (!own.includes(o) && s.dev[o].kind !== 'tray' && !s.dev[o].hide && K.boxes(s, o).some(b => { const x = sub(tip, b.c); return b.u.every((u, i) => Math.abs(dot(x, u)) < b.h[i]); })) { push('warn', `${t} plug is squeezed by ${L(o)}`, `It needs about ${f(reach)} of clear space at the port.`, { cable: id }); break; }
    }
  }
  const pu = portUse(s), W = load(s), lim = s.stripAmps * s.volts * .8;
  if (pu.hub > s.hubPorts) push('bad', `USB hub is ${pu.hub - s.hubPorts} port${pu.hub - s.hubPorts > 1 ? 's' : ''} short`, `${pu.hub} devices, ${s.hubPorts} ports. Plug one straight into the PC, or correct the port count.`, { dev: 'hub' });
  if (pu.strip > s.stripOutlets) push('bad', 'Not enough outlets on the power strip', `${pu.strip} plugs, ${s.stripOutlets} outlets. Do not add a second strip onto this one.`, { dev: 'strip' });
  if (W > lim) push('bad', 'Power strip would be overloaded', `${W} W against a safe ${lim.toFixed(0)} W.`, { dev: 'strip' }); else if (W > lim * .85) push('warn', 'Power strip is close to its safe limit', `${W} W of ${lim.toFixed(0)} W.`, { dev: 'strip' });
  if (active(s, 'main')) {
    if (s.spine.on) { const e = spineEnds({ ...s, desk: { ...s.desk, height: s.desk.max } }), d = dist(e.top, e.bot); if (s.spine.len < d + .5) push('bad', 'Cable spine is too short at full height', `It needs at least ${f(d + 1)} for a ${f(s.desk.max)} desk. It is ${f(s.spine.len)}.`, { cable: 'main' }); }
    else for (const h of [s.desk.min, s.desk.max]) { const r = routeOne({ ...s, desk: { ...s.desk, height: h } }, R.$, 'main'); if (r.slack < 2) push('bad', `Main power cable pulls tight at ${f(h)}`, `${r.slack < 0 ? f(-r.slack) + ' short' : 'Only ' + f(r.slack) + ' spare'} at that height.`, { cable: 'main' }); }
  }
  if (active(s, 'spkMon') && active(s, 'spkAux')) push('warn', 'Speakers have two audio inputs connected', 'You only need one: PC or monitor. Turn the other off.', { cable: 'spkMon' });
  const m = s.dev.micarm; if (!m.hide) {
    const r = K.solveMic(s); if (r.short > .1) push('warn', 'Microphone is out of reach', `The boom is ${f(r.short)} short of that spot.`, { dev: 'micarm' });
    if (!s.dev.oled.hide) { const h = hides(s, 'micarm', 'oled'); if (h > .01) push(h > .06 ? 'warn' : 'info', `Microphone covers ${Math.ceil(h * 100)}% of the OLED`, 'Lower it, or swing it further to the side.', { dev: 'micarm' }); }
    if (r.mic[1] < 4 && Math.abs(r.mic[0] - s.dev.keyboard.x) < 9) push('warn', 'Microphone is low over the keyboard', 'Your hands will hit it.', { dev: 'micarm' });
  }
  const b = barReport(s); if (b) {
    if (b.glare) push('warn', 'Light bar shines into your eyes', `At ${f(b.y)} it is above eye level and gives about ${Math.round(b.light * 100)}% of the light it would at a normal 18 in.`, { dev: 'lightbar' });
    if (b.block > .02) push('info', `Light bar covers ${Math.round(b.block * 100)}% of the other screen`, 'It sits just in front of the lower edge.', { dev: 'lightbar' });
  }
  if (!s.dev.oled.hide) { const e = K.eye(s), P = K.pose(s, 'oled'), top = P.p[1] + s.dev.oled.dims.h / 2 - e[1]; if (top > 2) push('warn', 'OLED is above comfortable eye level', `Its top edge is ${f(top)} above your eyes. Aim for level or below.`, { dev: 'oled' }); if (s.seat.dist < 20) push('info', 'You are sitting very close to the OLED', `${f(s.seat.dist)}. 24 to 32 in suits a 27" screen.`, { dev: 'oled' }); }
  const pc = s.dev.pc; if (!pc.hide) { const back = pc.z - pc.dims.d / 2 + s.desk.d / 2 + s.desk.wallGap; if (back < 4) push('warn', 'PC exhaust is close to the wall', `${f(back)} behind it. Leave 4 in or more.`, { dev: 'pc' }); }
  for (const id in s.dev) { const v = s.dev[id]; if (!K.isUnder(v) || v.hide || v.kind === 'clip' || v.kind === 'handset' || v.kind === 'ctrlbox') continue; for (const q of K.boxes(s, id)) if (q.c[2] + q.h[2] > 4.5 && Math.abs(q.c[0] - s.seat.x) < 11 + q.h[0]) { push('warn', `${L(id)} is where your knees go`, 'Move it toward the rear of the desk.', { dev: id }); break; } }
  const mesh = s.dev.mesh; if (mesh && !mesh.hide) for (const o of ['pc', 'spkL', 'spkR', 'nitro', 'oled']) if (s.dev[o] && !s.dev[o].hide && gapBetween(s, 'mesh', o).d < 1) { push('info', `Mesh Wi-Fi is tight against ${L(o)}`, 'Give it an inch or more for airflow and signal.', { dev: 'mesh' }); break; }
  const rank = { bad: 0, warn: 1, info: 2 }; return out.sort((a, b) => rank[a.sev] - rank[b.sev]);
}

export function freeArea(s) {
  const F = Object.keys(s.dev).map(k => K.footprint(s, k)).filter(Boolean), W = s.desk.w, D = s.desk.d, q = .5; let n = 0, t = 0;
  for (let x = -W / 2 + q / 2; x < W / 2; x += q) for (let z = -D / 2 + q / 2; z < D / 2; z += q) { t++; if (!F.some(f => { const r = f.ry * Math.PI / 180, dx = x - f.x, dz = z - f.z; return Math.abs(dx * Math.cos(r) - dz * Math.sin(r)) < f.hx && Math.abs(dx * Math.sin(r) + dz * Math.cos(r)) < f.hz; })) n++; } return n / t;
}
/** Rows: label, value in inches (or text), the two points to draw, and how far to trust it. */
export function measures(s, R) {
  const o = [], v = s.dev, W = s.desk.w / 2, Z = s.desk.d / 2, wall = -Z - s.desk.wallGap, r = (g, label, val, src, a, b) => o.push({ g, label, val, src, a, b });
  const O = K.pose(s, 'oled'), top = K.toWorld(O, [0, v.oled.dims.h / 2, 0]), bot = K.toWorld(O, [0, -v.oled.dims.h / 2, 0]), e = K.eye(s), side = [v.oled.dims.w * .3, 0, 0];
  r('Desk', 'Width', s.desk.w, 'you', [-W, .1, Z], [W, .1, Z]); r('Desk', 'Depth', s.desk.d, 'you', [-W, .1, -Z], [-W, .1, Z]); r('Desk', 'Thickness', s.desk.t, 'you', [-W, 0, Z], [-W, -s.desk.t, Z]);
  r('Desk', 'Desk to wall', s.desk.wallGap, 'est', [0, 0, -Z], [0, 0, wall]); r('Desk', 'Free desktop', `${Math.round(freeArea(s) * 100)}%`, 'est');
  if (!v.oled.hide) { r('Screens', 'OLED bottom edge above desk', bot[1], 'pub', add(bot, side), [bot[0] + side[0], 0, bot[2]]); r('Screens', 'OLED centre above desk', O.p[1], 'pub', O.p, [O.p[0], 0, O.p[2]]); r('Screens', 'Eyes to OLED', dist(e, O.p), 'est', e, O.p); }
  if (!v.nitro.hide) { const N = K.pose(s, 'nitro'); r('Screens', 'Nitro centre above desk', N.p[1], 'est', N.p, [N.p[0], 0, N.p[2]]); if (!v.oled.hide) { const g = gapBetween(s, 'oled', 'nitro'); r('Screens', 'Gap between screens', g.d, 'est', g.a, g.b); } }
  for (const a of ['armOled', 'armNitro']) if (v[a] && !v[a].hide) { const q = K.solveArm(s, a); r('Screens', `${label(s, a).replace('Arm for the ', '')} arm: height needed`, q.want[1], v[a].mon === 'oled' ? 'pub' : 'est', q.want, [q.want[0], 0, q.want[2]]); }
  const pad = v.pad; if (!pad.hide) { const z0 = pad.z - pad.dims.d / 2, z1 = pad.z + pad.dims.d / 2, x = pad.x + pad.dims.w / 2; r('Mouse', 'Mouse pad depth', pad.dims.d, 'you', [x, .3, z0], [x, .3, z1]); r('Mouse', 'Desk depth left behind pad', z0 + Z, 'you', [pad.x, .3, -Z], [pad.x, .3, z0]); r('Mouse', 'Desk depth left in front', Z - z1, 'you', [pad.x, .3, z1], [pad.x, .3, Z]);
    if (!v.keyboard.hide) { const g = gapBetween(s, 'keyboard', 'pad'); r('Mouse', 'Keyboard to pad', g.d, 'est', g.a, g.b); } if (!v.pc.hide) { const g = gapBetween(s, 'pad', 'pc'); r('Mouse', 'Pad to PC', g.d, 'est', g.a, g.b); } }
  if (!v.pc.hide) r('Clearance', 'PC to wall', v.pc.z - v.pc.dims.d / 2 - wall, 'est', [v.pc.x, 9, v.pc.z - v.pc.dims.d / 2], [v.pc.x, 9, wall]);
  for (const a of ['armOled', 'armNitro']) if (v[a] && !v[a].hide) { let g = { d: 1e9 }, w; for (const k in v) { if (k === a || v[k].hide || ['oled', 'nitro', 'lightbar', 'arm'].includes(v[k].kind)) continue; const q = gapBetween(s, a, k); if (q.d < g.d) { g = q; w = k; } } r('Clearance', `${label(s, a).replace('Arm for the ', '')} clamp to ${label(s, w).toLowerCase()}`, g.d, 'est', g.a, g.b); }
  const low = Object.keys(v).filter(k => K.isUnder(v[k]) && !v[k].hide).flatMap(k => K.boxes(s, k)).filter(b => Math.abs(b.c[0] - s.seat.x) < 11 + b.h[0] && b.c[2] + b.h[2] > -2).reduce((m, b) => Math.min(m, b.c[1] - b.h[1]), -s.desk.t);
  r('Clearance', 'Knee height at your seat', s.desk.height + low, 'est', [s.seat.x, low, 6], [s.seat.x, -s.desk.height, 6]);
  for (const t of ['trayData', 'trayPower']) if (v[t] && !v[t].hide) { const q = v[t].dims, P = K.pose(s, t).p; r('Trays', `${label(s, t)} (${fmt(s, q.w)} × ${fmt(s, q.d)} × ${fmt(s, q.h)})`, q.w, 'est', [P[0] - q.w / 2, P[1] - q.h, P[2] + q.d / 2], [P[0] + q.w / 2, P[1] - q.h, P[2] + q.d / 2]); }
  let sum = 0; for (const id in R) if (id !== '$') sum += R[id].L0; r('Trays', 'All cable routes added up', sum, 'est'); return o;
}

export function shopping(s, R) {
  const buy = [], reuse = [], v = s.dev, f = x => fmt(s, x), ids = Object.keys(R).filter(k => k !== '$');
  if (!v.pad.hide) buy.push({ n: 1, t: `Cloth mouse pad, ${f(v.pad.dims.w)} × ${f(v.pad.dims.d)}`, why: 'You have not bought this yet.' });
  for (const id in v) if (v[id].kind === 'tray' && !v[id].hide) buy.push({ n: 1, t: `Open cable tray, inside at least ${f(v[id].dims.w)} × ${f(v[id].dims.d)} × ${f(v[id].dims.h)}`, why: `${label(s, id)}. Clamp-on or screw-in with removable basket.` });
  const loops = ids.filter(k => R[k].coil).length, clips = ids.reduce((n, k) => n + R[k].clips.length, 0);
  buy.push({ n: loops + 6, t: 'Reusable hook-and-loop straps, 6 in', why: `One per loop (${loops}) and a few for the arms.` }, { n: clips + 2, t: 'Removable adhesive cable clips that open', why: `${clips} on the underside, plus spares.` });
  const arms = Object.values(v).filter(a => a.kind === 'arm' && !a.hide).length; if (arms) buy.push({ n: arms, t: `Split sleeve, about ${f(18)} long, ${f(.75)} wide`, why: 'Keeps power and display cable together along each monitor arm.' });
  if (s.spine.on) { const e = spineEnds({ ...s, desk: { ...s.desk, height: s.desk.max } }), n = dist(e.top, e.bot) + 1; buy.push({ n: 1, t: `Standing-desk cable spine, at least ${f(Math.ceil(Math.max(n, 1)))}`, why: `Covers your ${f(s.desk.max)} maximum height (estimate). Goes behind the right leg.` }); }
  for (const id in v) if (v[id].kind === 'arm' && !v[id].hide) { const a = K.solveArm(s, id); if (a.need > .05) buy.push({ n: 1, t: `Taller post or different arm for ${label(s, v[id].mon)}`, why: `Must hold the mount ${f(a.want[1])} above the desk. No known part fits your arm; ask Pixio before buying.`, big: true }); }
  for (const id of ids) {
    const c = s.cables[id], need = R[id].L0 + c.target, own = c.own; if (c.type === 'desk' && own == null) { reuse.push({ t: c.label, note: 'Came with the desk. Keep it.' }); continue; }
    const rec = recommend(c.type, need), kind = [c.iface, TYPES[c.type].label.toLowerCase()].filter(Boolean).join(' ');
    if (own != null && own >= need) reuse.push({ t: c.label, note: `Your ${ft(s, own)} cable covers the ${ft(s, need)} needed.` });
    else if (own != null) buy.push({ n: 1, t: c.captive ? `${kind} extension for ${c.label}` : `${ft(s, rec)} ${kind} cable for ${c.label}`, why: `Yours is ${ft(s, own)}. It needs ${ft(s, need)}${own >= R[id].L0 ? ' with the spare you want' : ''}.${c.captive ? ' The cable looks attached to the device, so extend it.' : ''}`, cable: id });
    else reuse.push({ t: c.label, note: `Measure it. Needs ${ft(s, need)}; buy ${ft(s, rec)} only if yours is shorter.`, measure: true, cable: id });
  }
  reuse.unshift({ t: 'USB hub and power strip', note: 'Both stay.' }); return { buy, reuse };
}

export function steps(s, R) {
  const v = s.dev, W = s.desk.w / 2, Z = s.desk.d / 2, f = x => fmt(s, x), at = id => `${f(v[id].x - v[id].dims.w / 2 + W)} from the left edge, ${f(v[id].z - v[id].dims.d / 2 + Z)} from the rear edge`, arm = id => `${f(v[id].x + W)} from the left edge`;
  const m = v.micarm, o = ['Unplug everything at the wall. Photograph the current wiring, then remove it.', 'Measure every cable you keep and type the lengths into Cables.'];
  for (const id of ['trayData', 'trayPower']) if (v[id] && !v[id].hide) o.push(`Mount the ${label(s, id).toLowerCase()}: ${at(id)}.`);
  o.push(`Clamp the arms on the rear edge: ${['armOled', 'armNitro'].filter(a => !v[a].hide).map(a => `${v[a].mon === 'oled' ? 'OLED' : 'Nitro'} ${arm(a)}`).join(', ')}.`);
  if (!m.hide) o.push(`Clamp the mic boom on the ${m.mount} edge, ${m.mount === 'rear' ? f(m.pos + W) + ' from the left' : f(m.pos + Z) + ' from the rear'}.`);
  o.push('Set the hub and power strip in their trays. Use one strip only, straight to the wall.', 'Run power first, then display, then USB and audio. Strap each spare loop on its own.', s.spine.on ? 'Feed the main power cable through the spine behind the right leg.' : 'Run the main power cable down behind the right leg.', `Move the desk slowly from ${f(s.desk.min)} to ${f(s.desk.max)} and watch the main cable.`, 'Swing each arm through its full range. Nothing should pull tight.');
  return o;
}
/** Headline numbers used to compare saved setups. */
export function summary(s, R, C) {
  const n = K.solveArm(s, 'armNitro'), g = s.dev.nitro.hide || s.dev.oled.hide ? null : gapBetween(s, 'oled', 'nitro').d, ids = Object.keys(R).filter(k => k !== '$');
  return [['Must fix', C.filter(c => c.sev === 'bad').length, 0], ['Warnings', C.filter(c => c.sev === 'warn').length, 0], ['Nitro arm shortfall', s.dev.nitro.hide ? '–' : fmt(s, n.need)], ['Gap between screens', g == null ? '–' : fmt(s, g)], ['Free desktop', `${Math.round(freeArea(s) * 100)}%`], ['OLED covered by mic', `${Math.round(hides(s, 'micarm', 'oled') * 100)}%`], ['Cable route total', ft(s, ids.reduce((t, k) => t + R[k].L0, 0))], ['Power draw', `${load(s)} W`]];
}
