// desk-configurator/test/logic.mjs
// node test/logic.mjs — checks the default and preset layouts, cable lengths and height travel.
import assert from 'node:assert/strict';
import { baseState, upgradeArms, fixNitro, fixParts, keepMeasured, unstack, armSpecs, PRESETS } from '../js/state.js';
import * as K from '../js/kin.js';
import * as C from '../js/cables.js';
const show = process.argv.includes('-v');
for (const [k, p] of Object.entries(PRESETS)) {
  const s = baseState(); p.apply(s); C.planLengths(s);
  for (const plugged of [false, true]) for (const use of [0, .5, 1]) {
    s.controllerPlugged = plugged; s.dev.micarm.use = use;
    const col = K.collisions(s), R = C.routeAll(s), clip = C.clipping(s, R);
    if (show && use === 1 && !plugged) {
      console.log('==', k); for (const a of ['armOled', 'armNitro']) { const r = K.solveArm(s, a); console.log(a, 'J', r.want.map(v => +v.toFixed(1)), 'E', r.E.map(v => +v.toFixed(1)), 'need', r.need.toFixed(2), 'far', r.far.toFixed(2), 'wall', r.wallHit.toFixed(2), 'th', r.q.pitch.toFixed(0)); }
      for (const id in R) if (id !== '$') { const r = R[id]; console.log(id.padEnd(11), 'route', r.L0.toFixed(1).padStart(6), 'len', r.len.toFixed(0).padStart(4), 'slack', r.slack.toFixed(1).padStart(6), 'drawn', C.plen(r.pts).toFixed(1).padStart(6), r.status, r.over ? 'OVER' : '', r.bulky ? 'BULKY' : '', (r.turns ?? 0).toFixed(1)); }
    }
    if (col.length || clip.length) console.log(k, { plugged, use }, 'collisions', col.map(c => c.slice(0, 2).join('×') + ' ' + c[2].toFixed(2)), 'clips', clip.map(c => c[0] + '×' + c[1] + '@' + c[2].map(v => v.toFixed(1))));
    if (!show) { assert.deepEqual(col, []); assert.deepEqual(clip, []); }
  }
}
import * as P from '../js/plan.js';
{ // moving a device spends slack without changing cable length; too far unplugs it
  const s = baseState(); C.planLengths(s); const a = C.routeAll(s).kb; s.dev.keyboard.z -= 3; const b = C.routeAll(s).kb;
  assert.equal(a.len, b.len); assert.ok(b.slack > a.slack + 2); assert.ok(Math.abs(C.plen(b.pts) - b.len) < 1);
  s.cables.kb.own = 24; const t = C.routeAll(s).kb; assert.equal(t.status, 'short'); assert.ok(Math.abs(C.plen(t.pts) - 24) < 1);
}
for (const on of [true, false]) { // the main cable survives the full height range, with or without a spine; a short spine is flagged
  const s = baseState(); s.spine.on = on; C.planLengths(s); const L = [24, 36, 50].map(h => { s.desk.height = h; const r = C.routeAll(s); assert.deepEqual(C.clipping(s, r), []); return r.main.slack; });
  assert.ok(Math.max(...L) - Math.min(...L) < 1.5, L.join()); assert.ok(L[0] > 2); if (!on) { assert.deepEqual(P.checks(s, C.routeAll(s)).filter(c => c.cable === 'main'), []); assert.ok(!P.shopping(s, C.routeAll(s)).buy.some(b => /spine/.test(b.t))); continue; } s.spine.len = 40; assert.ok(P.checks(s, C.routeAll(s)).some(c => /spine/.test(c.title)));
}
{ // the arms reach every layout, and a screen lifted too high is flagged
  const mk = k => { const s = baseState(); PRESETS[k].apply(s); C.planLengths(s); return s; };
  for (const k in PRESETS) for (const a of ['armOled', 'armNitro']) { const r = K.solveArm(mk(k), a); assert.ok(r.far + r.near + r.wallHit < .01 && r.stop < 1 && Math.abs(r.q.swivel) <= 91, `${k} ${a} joints ${JSON.stringify(r.q)}`); assert.ok(K.dist(r.J, [r.want[0], r.J[1], r.want[2]]) < .01); }
  { // each joint moves only what it should: swinging keeps the height, raising changes it, and the solver lands on the angle asked for
    const s = mk('portrait'); s.block = false; const y = s.dev.oled.y; K.setJoint(s, 'armOled', 'elbow', -120); assert.ok(Math.abs(s.dev.oled.y - y) < .01); assert.ok(Math.abs(K.solveArm(s, 'armOled').q.elbow + 120) < .5); K.setJoint(s, 'armOled', 'base', 40); assert.ok(Math.abs(K.solveArm(s, 'armOled').q.base - 40) < .5); K.setJoint(s, 'armOled', 'pitch', 50); assert.ok(Math.abs(s.dev.oled.y - (8.46 + 11.02 * Math.sin(50 * Math.PI / 180))) < .01); }
  { // a layout saved with the old arm model loads with the new one and still reaches
    for (const k of ['portrait', 'side']) { const s = mk(k); for (const a of ['armOled', 'armNitro']) { delete s.dev[a].hinge; Object.assign(s.dev[a], { hMin: 8.5, l1: 8.8, l2: 9.4, x: 12, clampW: 2.6 }); } upgradeArms(s, mk); assert.deepEqual(K.collisions(s), []); assert.equal(s.dev.armOled.l2, 11.02); } }
  for (const k of ['portrait', 'side']) { // a save made when the Nitro was modelled as 32 in
    const s = mk(k); s.dev.nitro.dims = { w: 28.2, h: 16.8, d: 2.2 }; Object.assign(s.dev.nitro, { x: -24.2, y: 15.4 }); s.dev.armNitro.x = -6; fixNitro(s, mk); assert.equal(s.dev.nitro.dims.w, 24.17); assert.deepEqual(K.collisions(s), []); }
  { // the stack needs the pole mount: the Pixio cannot reach it, and the collar goes where it is told
    const s = mk('stacked'); assert.deepEqual(P.checks(s, C.routeAll(s)).filter(c => c.sev !== 'info'), []); assert.ok(P.shopping(s, C.routeAll(s)).buy.some(b => /VIVO/.test(b.t))); assert.ok(!P.shopping(mk('portrait'), C.routeAll(mk('portrait'))).buy.some(b => /VIVO/.test(b.t)));
    { const o = mk('stacked'); Object.assign(o.dev.armNitro, { model: 'hncm9', pole: 39 }); Object.assign(o.dev.trayData, { x: -2, z: -6.7, dims: { w: 24, h: 3, d: 5 } }); Object.assign(o.dev.trayPower, { x: 22.8, z: -6.7, dims: { w: 23, h: 3, d: 5 } }); o.dev.hub.x = -11.3; o.dev.strip.x = 27.4; fixParts(o, mk); C.planLengths(o); assert.equal(o.dev.armNitro.pole, 31); assert.deepEqual(P.checks(o, C.routeAll(o)).filter(c => c.sev !== 'info'), []); }
    K.setJoint(s, 'armNitro', 'height', 20); assert.ok(Math.abs(K.solveArm(s, 'armNitro').want[1] - 20) < .01); const q = mk('stacked'); delete q.dev.armNitro.pole; Object.assign(q.dev.armNitro, armSpecs('ps1s')); assert.ok(K.solveArm(q, 'armNitro').need > 5); }
  for (const k in PRESETS) { const s = mk(k), R = C.routeAll(s); for (const i in R) if (i !== '$') { assert.ok(!R[i].over, k + ' ' + i + ' has no place for its loop'); assert.ok(R[i].len <= 121, `${k} ${i} needs ${R[i].len}`); } assert.ok(Object.values(R).some(r => r.flat)); }
  for (const k of ['side', 'flat']) { // two matching screens: level along the bottom, nearly touching, one mount type, no warnings
    const s = mk(k), lo = id => Math.min(...K.boxes(s, id).flatMap(K.corners).map(c => c[1])); assert.ok(Math.abs(lo('oled') - lo('nitro')) < .01); const g = P.gapBetween(s, 'oled', 'nitro').d; assert.ok(g > .1 && g < .5, k + ' gap ' + g); assert.deepEqual(P.checks(s, C.routeAll(s)).filter(c => c.sev !== 'info'), []); assert.equal(s.dev.armNitro.pole, undefined); }
  { // switching layouts keeps what was measured, but not one arm's sizes on another
    const a = mk('portrait'); a.cables.kb.own = 60; a.dev.pc.dims.w = 10; a.dev.pc.src = { w: 'you' }; a.dev.armNitro.l1 = 9.5; a.dev.armNitro.src = { l1: 'you' }; a.dev.armOled.l1 = 9.2; a.dev.armOled.src = { l1: 'you' }; a.desk.wallGap = 4; const b = keepMeasured(a, mk('stacked'));
    assert.deepEqual([b.cables.kb.own, b.dev.pc.dims.w, b.dev.armNitro.l1, b.dev.armOled.l1, b.desk.wallGap], [60, 10, 6.6, 9.2, 4]); }
  { // a saved stacked desk becomes portrait but keeps what the owner measured
    const s = mk('portrait'); s.stack = { on: true, gap: 1.5, tilt: 8 }; Object.assign(s.dev.nitro, { x: -4, y: 27, z: -4, rz: 0, ry: 0, rx: 8 }); s.cables.kb.own = 60; s.dev.pc.dims.w = 10; unstack(s, mk('portrait')); assert.deepEqual(K.collisions(s), []); assert.equal(s.dev.nitro.rz, 90); assert.equal(s.cables.kb.own, 60); assert.equal(s.dev.pc.dims.w, 10); }
  for (const k in PRESETS) for (const a of ['armOled', 'armNitro']) assert.equal(K.solveArm(mk(k), a).need, 0);
  const s = mk('portrait'); s.dev.nitro.y = 27; assert.ok(K.solveArm(s, 'armNitro').need > 5); s.holdArms = true; K.clampToArm(s, 'nitro'); assert.ok(K.solveArm(s, 'armNitro').need < .01);
}
if (show) for (const k in PRESETS) { const s = baseState(); PRESETS[k].apply(s); C.planLengths(s); const R = C.routeAll(s); console.log('\n##', k); for (const c of P.checks(s, R)) console.log(c.sev, '|', c.title, '|', c.text); if (k === 'portrait') { for (const m of P.measures(s, R)) console.log(m.g, '|', m.label, '|', m.val?.toFixed?.(2) ?? m.val, m.src); console.log(P.shopping(s, R).buy.map(b => `${b.n}× ${b.t} — ${b.why}`).join('\n')); for (const q of P.steps(s, R)) console.log(`${q.n + 1}. ${q.title}`, q.dev.join(), '\n  ', [...q.todo, ...q.cables.map(id => id + ': ' + P.cableHow(s, R, id))].join('\n   ')); console.log(P.barReport(s)); } }
{ // the build guide covers every visible device and used cable exactly once, in every layout
  for (const k in PRESETS) { const s = baseState(); PRESETS[k].apply(s); C.planLengths(s); const R = C.routeAll(s), L = P.steps(s, R), dup = a => a.length !== new Set(a).size, d = L.flatMap(q => q.dev), c = L.flatMap(q => q.cables);
    assert.ok(!dup(d) && !dup(c)); assert.deepEqual(d.sort(), Object.keys(s.dev).filter(id => !s.dev[id].hide).sort()); assert.deepEqual(c.sort(), Object.keys(R).filter(id => id !== '$').sort()); }
}
console.log('logic ok');
