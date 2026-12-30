// desk-configurator/test/logic.mjs
// node test/logic.mjs — checks the default and preset layouts, cable lengths and height travel.
import assert from 'node:assert/strict';
import { baseState, keepMeasured } from '../js/state.js';
import * as K from '../js/kin.js';
import * as C from '../js/cables.js';
const show = process.argv.includes('-v');
{
  const s = baseState(); C.planLengths(s);
  for (const plugged of [false, true]) for (const use of [0, .5, 1]) {
    s.controllerPlugged = plugged; s.dev.micarm.use = use;
    const col = K.collisions(s), R = C.routeAll(s), clip = C.clipping(s, R);
    if (show && use === 1 && !plugged) {
      for (const a of ['armOled', 'armNitro']) { const r = K.solveArm(s, a); console.log(a, 'J', r.want.map(v => +v.toFixed(1)), 'E', r.E.map(v => +v.toFixed(1)), 'need', r.need.toFixed(2), 'far', r.far.toFixed(2), 'wall', r.wallHit.toFixed(2), 'th', r.q.pitch.toFixed(0)); }
      for (const id in R) if (id !== '$') { const r = R[id]; console.log(id.padEnd(11), 'route', r.L0.toFixed(1).padStart(6), 'len', r.len.toFixed(0).padStart(4), 'slack', r.slack.toFixed(1).padStart(6), 'drawn', C.plen(r.pts).toFixed(1).padStart(6), r.status, r.over ? 'OVER' : '', r.bulky ? 'BULKY' : '', (r.turns ?? 0).toFixed(1)); }
    }
    if (col.length || clip.length) console.log({ plugged, use }, 'collisions', col.map(c => c.slice(0, 2).join('×') + ' ' + c[2].toFixed(2)), 'clips', clip.map(c => c[0] + '×' + c[1] + '@' + c[2].map(v => v.toFixed(1))));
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
const mk = () => { const s = baseState(); C.planLengths(s); return s; };
{ // the arms reach, the joints stay inside their limits, and a screen lifted too high is flagged
  for (const a of ['armOled', 'armNitro']) { const r = K.solveArm(mk(), a); assert.ok(r.need + r.far + r.near + r.wallHit < .01 && r.stop < 1 && Math.abs(r.q.swivel) <= 90, `${a} joints ${JSON.stringify(r.q)}`); assert.ok(K.dist(r.J, [r.want[0], r.J[1], r.want[2]]) < .01); }
  const s = mk(), y = s.dev.oled.y; K.setJoint(s, 'armOled', 'elbow', -120); assert.ok(Math.abs(s.dev.oled.y - y) < .01); assert.ok(Math.abs(K.solveArm(s, 'armOled').q.elbow + 120) < .5); K.setJoint(s, 'armOled', 'base', 40); assert.ok(Math.abs(K.solveArm(s, 'armOled').q.base - 40) < .5); K.setJoint(s, 'armOled', 'pitch', 50); assert.ok(Math.abs(s.dev.oled.y - (8.46 + 11.02 * Math.sin(50 * Math.PI / 180))) < .01);
  const h = mk(); h.dev.nitro.y = 27; assert.ok(K.solveArm(h, 'armNitro').need > 5); assert.ok(P.checks(h, C.routeAll(h)).some(c => /too short/.test(c.title))); h.holdArms = true; K.clampToArm(h, 'nitro'); assert.ok(K.solveArm(h, 'armNitro').need < .01);
}
{ // the two screens line up along the bottom and nearly touch; nothing is flagged; every loop has a place and every cable is a stock length
  const s = mk(), R = C.routeAll(s), lo = id => Math.min(...K.boxes(s, id).flatMap(K.corners).map(c => c[1])), g = P.gapBetween(s, 'oled', 'nitro').d; assert.ok(Math.abs(lo('oled') - lo('nitro')) < .01); assert.ok(g > .1 && g < .5, 'gap ' + g); assert.deepEqual(P.checks(s, R).filter(c => c.sev !== 'info'), []);
  for (const i in R) if (i !== '$') { assert.ok(!R[i].over, i + ' has no place for its loop'); assert.ok(R[i].len <= 121, `${i} needs ${R[i].len}`); } assert.ok(!P.shopping(s, R).buy.some(b => /mount|post/i.test(b.t)));
}
{ // swinging the mic never moves another cable's loop
  const s = mk(), at = u => { s.dev.micarm.use = u; const R = C.routeAll(s); return Object.keys(R).filter(k => k !== '$' && R[k].coil).map(k => `${k} ${R[k].coil.x.toFixed(1)} ${R[k].coil.z.toFixed(1)}`).join(); }; for (const mount of ['left', 'right']) { s.dev.micarm.mount = mount; assert.equal(at(0), at(1)); assert.equal(at(.5), at(1)); }
}
{ // measurements carry over from an older save, even one with a mount that is gone
  const a = mk(); a.cables.kb.own = 60; Object.assign(a.dev.pc, { src: { w: 'you' } }).dims.w = 10; Object.assign(a.dev.armOled, { l1: 9.2, src: { l1: 'you' } }); Object.assign(a.dev.armNitro, { pole: 31, src: { pole: 'you' } }); a.desk.wallGap = 4; delete a.stripAmps; const b = keepMeasured(a, mk());
  assert.deepEqual([b.cables.kb.own, b.dev.pc.dims.w, b.dev.armOled.l1, b.dev.armNitro.pole, b.desk.wallGap, b.stripAmps], [60, 10, 9.2, undefined, 4, 15]);
}
{ // the build guide covers every visible device and used cable exactly once
  const s = mk(), R = C.routeAll(s), L = P.steps(s, R), dup = a => a.length !== new Set(a).size, d = L.flatMap(q => q.dev), c = L.flatMap(q => q.cables);
  assert.ok(!dup(d) && !dup(c)); assert.deepEqual(d.sort(), Object.keys(s.dev).filter(id => !s.dev[id].hide).sort()); assert.deepEqual(c.sort(), Object.keys(R).filter(id => id !== '$').sort());
  if (show) { for (const m of P.measures(s, R)) console.log(m.g, '|', m.label, '|', m.val?.toFixed?.(2) ?? m.val, m.src); console.log(P.shopping(s, R).buy.map(b => `${b.n}× ${b.t} — ${b.why}`).join('\n')); for (const q of L) console.log(`${q.n + 1}. ${q.title}`, '\n  ', [...q.todo, ...q.cables.map(id => id + ': ' + P.cableHow(s, R, id))].join('\n   ')); }
}
console.log('logic ok');
