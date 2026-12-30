// desk-configurator/js/state.js
// Everything the app knows, as plain data. Units: inches. Desk space: x right, y up from the desktop surface, z toward the user.
// Dimension sources: you = measured by the owner, pub = published spec, est = estimated from photos.
const D = (w, h, d, s = 'est', more = {}) => ({ dims: { w, h, d }, src: { w: s, h: s, d: s }, ...more });

export const KINDS = {
  oled: { label: '27" OLED (Predator X27U W1)', group: 'Displays', at: 'monitor', ...D(24.04, 13.9, 2.0, 'pub'), lb: 7.9, watts: 60, rx: [-45, 45] },
  nitro: { label: '27" Acer Nitro (XV271U M3)', group: 'Displays', at: 'monitor', ...D(24.17, 14.45, 2.6, 'pub'), lb: 9, watts: 62, rx: [-45, 45] },
  arm: { label: 'Monitor arm', group: 'Displays', at: 'arm' },
  lightbar: { label: 'Monitor light bar', group: 'Displays', at: 'bar', ...D(17.5, 1.0, 1.1), watts: 5 },
  pc: { label: 'Gaming PC', group: 'Desktop', at: 'desk', ...D(11.3, 18.2, 17.6), watts: 650 },
  keyboard: { label: 'Keyboard', group: 'Desktop', at: 'desk', ...D(12.4, 0.95, 5.0), dup: true },
  pad: { label: 'Mouse pad 20 × 20', group: 'Desktop', at: 'desk', dims: { w: 20, h: 0.16, d: 20 }, src: { w: 'you', h: 'est', d: 'you' }, dup: true },
  mouse: { label: 'Mouse (Viper Ultimate style)', group: 'Desktop', at: 'desk', ...D(2.6, 1.49, 5.0, 'pub'), dup: true },
  dock: { label: 'Mouse charging dock', group: 'Desktop', at: 'desk', ...D(2.5, 1.7, 2.3), watts: 3 },
  speaker: { label: 'Speaker', group: 'Desktop', at: 'desk', ...D(4.6, 4.6, 4.6), watts: 5, dup: true },
  controller: { label: 'Controller', group: 'Desktop', at: 'desk', ...D(6.0, 2.4, 4.1), dup: true },
  mesh: { label: 'Google mesh Wi-Fi', group: 'Desktop', at: 'desk', ...D(4.18, 2.7, 4.18), watts: 15 },
  micarm: { label: 'Microphone and boom arm', group: 'Desktop', at: 'mic' },
  tray: { label: 'Cable tray', group: 'Under the desk', at: 'under', ...D(24, 3, 5) },
  hub: { label: 'USB hub (existing)', group: 'Under the desk', at: 'under', ...D(4.6, 0.95, 2.1), watts: 20 },
  strip: { label: 'Power strip', group: 'Under the desk', at: 'under', ...D(12, 1.5, 2.0) },
  brick: { label: 'Monitor power adapter', group: 'Under the desk', at: 'under', ...D(5.0, 1.25, 2.1) },
  ctrlbox: { label: 'Desk motor controller', group: 'Under the desk', at: 'under', ...D(8.6, 1.7, 3.6), watts: 180 },
  handset: { label: 'Desk height controller', group: 'Under the desk', at: 'under', ...D(4.4, 0.95, 2.4) },
  clip: { label: 'Controller cable parking clip', group: 'Under the desk', at: 'under', ...D(1.1, 0.6, 0.9) },
};

const dev = (kind, x, z, o = {}) => ({ kind, x, z, y: 0, ry: 0, rx: 0, rz: 0, dims: KINDS[kind].dims && { ...KINDS[kind].dims }, ...o });

// Pixio PS1S Wave. Published: height 215–495 mm, segments 230 and 280 mm, 19.8 lb, tilt ±45°, head swivel ±90°, 180° stop.
// 215 + 280 = 495, so the sprung arm hinges 8.46 in above the desk and only its pitch changes the height. hMin is an estimate.
// VIVO STAND-V001TW, white. Published: 31 in two-piece pole, 22 lb, 15.5 in reach, tilt ±45°, swivel 180°. The arm slides on the pole and locks.
// VIVO gives no top mount height: hMax and the split of the reach into two links are estimates.
export const ARMS = {
  ps1s: { name: 'Pixio PS1S Wave (sprung arm)', short: 'Pixio arm', hinge: 8.46, hMin: 2, hMax: 19.49, l1: 9.06, l2: 11.02, load: 19.8, clampW: 4.2, clampD: 2.4 },
  v001t: { name: 'VIVO STAND-V001TW (31 in pole)', short: 'VIVO pole mount', pole: 31, hinge: 0, hMin: 4, hMax: 30, l1: 6.6, l2: 6.6, load: 22, clampW: 4.4, clampD: 2.6 },
};
export const armSpecs = model => { const { name, short, ...q } = ARMS[model]; return { model, ...q }; };
const arm = (mon, x, model, o = {}) => ({ kind: 'arm', mon, x, z: 0, ...armSpecs(model), riser: 0, elbow: 'auto', ...o });

const cable = (label, type, a, b, zone, dia, target, o = {}) => ({
  label, type, a, b, zone, dia, target, color: '#17171a', on: true, len: null, own: null, via: [], exitX: null, iface: '', captive: false, ...o,
});

export const TYPES = {
  power: { label: 'Power', color: '#e8781e', sizes: [3, 6, 10, 15] },
  display: { label: 'Display', color: '#2f7df0', sizes: [3.3, 6.6, 10, 15] },
  usb: { label: 'USB', color: '#2fa84f', sizes: [3, 6, 10, 15] },
  audio: { label: 'Audio', color: '#9a4fd8', sizes: [4, 6, 10, 15] },
  desk: { label: 'Standing desk', color: '#e5bd1a', sizes: [3, 5, 6.5, 8] },
};

// Delamu metal 2-pack: each about 17 × 3.5 in and 4.1 in tall overall, open front, screwed through its top flange. h is the basket below the 1.35 in opening.
export const TRAY = { w: 16.5, h: 2.75, d: 3.5 };

export function baseState() {
  const c = -4;
  return {
    v: 1, name: 'Portrait secondary', units: 'in',
    desk: { w: 74, d: 25.625, t: 1.125, height: 29.5, min: 24, max: 50, wallGap: 3, legX: 27, outletX: 33, outletY: 14 },
    seat: { x: c, eye: 48, dist: 27 },
    holdArms: false, snap: 0.5, block: true, controllerPlugged: false,
    spine: { on: false, len: 50, opt: 1 },
    hubPorts: 7, stripOutlets: 8, stripAmps: 15, volts: 120,
    padStyle: { color: '#0c0c0d', material: 'cloth' },
    dev: {
      oled: dev('oled', c, -4.3, { y: 12.1 }),
      nitro: dev('nitro', -23.6, -1.4, { y: 13.4, rz: 90, ry: 10 }),
      armOled: arm('oled', c + 3.6, 'ps1s', { label: 'Arm for the 27" OLED' }),
      armNitro: arm('nitro', c - 18, 'ps1s', { elbow: 'right', label: 'Arm for the 27" Nitro' }),
      lightbar: dev('lightbar', 0, 0, { on: 'oled', off: 0 }),
      pc: dev('pc', 30.6, -0.2),
      keyboard: dev('keyboard', c, 6.6),
      pad: dev('pad', 13.2, 2.4),
      mouse: dev('mouse', 11.5, 4.5, { y: 0.16 }),
      dock: dev('dock', 21.8, -10.2),
      spkL: dev('speaker', -13, -1.2, { ry: 14, label: 'Left speaker' }),
      spkR: dev('speaker', c + 20.6, -10.2, { ry: -10, label: 'Right speaker' }),
      controller: dev('controller', -21, 8.4, { ry: 12 }),
      mesh: dev('mesh', -31.5, -9.4),
      micarm: { kind: 'micarm', mount: 'left', pos: 6, la: 16, lb: 16, use: 1, inUse: { x: -13.5, y: 10.5, z: 15 }, park: { x: -33.4, y: 9, z: 8.5 } },
      trayData: dev('tray', -10, -7, { label: 'Data tray', dims: { ...TRAY } }),
      trayPower: dev('tray', 22, -7, { label: 'Power tray', dims: { ...TRAY } }),
      hub: dev('hub', -15.7, -7.6),
      strip: dev('strip', 6, -7.9),
      brickOled: dev('brick', -20.5, -5.2, { hide: true, label: 'OLED power adapter' }),
      brickNitro: dev('brick', -20.5, -7.9, { hide: true, label: 'Nitro power adapter' }),
      ctrlbox: dev('ctrlbox', 2, 0),
      handset: dev('handset', 31.5, 11.4),
      clip: dev('clip', -20, 11.6),
    },
    cables: {
      pcPower: cable('PC power', 'power', 'pc.ac', 'strip.out', 'trayPower', .32, 12),
      nitroVideo: cable('Nitro display cable', 'display', 'nitro.video', 'pc.gpu2', 'trayPower', .26, 18, { iface: 'DisplayPort' }),
      oledVideo: cable('OLED display cable', 'display', 'oled.video', 'pc.gpu1', 'trayData', .26, 18, { iface: 'DisplayPort' }),
      hubUp: cable('Hub to PC (upstream)', 'usb', 'pc.usb1', 'hub.up', 'trayData', .2, 12, { iface: 'USB-A' }),
      spkAux: cable('Speakers to PC (3.5 mm)', 'audio', 'spkR.in', 'pc.audio', 'trayData', .13, 12, { captive: true, color: '#e9e7e2' }),
      spkLink: cable('Speaker to speaker', 'audio', 'spkL.link', 'spkR.link', 'trayData', .13, 12, { captive: true, color: '#e9e7e2' }),
      spkUsb: cable('Speaker USB power', 'usb', 'spkR.usb', 'hub.port', 'trayData', .14, 12, { captive: true, color: '#e9e7e2' }),
      spkMon: cable('Speakers to monitor (3.5 mm)', 'audio', 'spkR.in2', 'nitro.audio', 'trayData', .13, 12, { on: false }),
      nitroPower: cable('Nitro power', 'power', 'nitro.pwr', 'strip.out', 'trayPower', .28, 18, { adapter: false }),
      nitroAC: cable('Nitro adapter to strip', 'power', 'brickNitro.ac', 'strip.out', 'trayPower', .28, 6, { on: false }),
      oledPower: cable('OLED power', 'power', 'oled.pwr', 'strip.out', 'trayPower', .28, 18, { adapter: false }),
      oledAC: cable('OLED adapter to strip', 'power', 'brickOled.ac', 'strip.out', 'trayPower', .28, 6, { on: false }),
      kb: cable('Keyboard', 'usb', 'keyboard.usb', 'hub.port', 'trayData', .16, 12),
      mic: cable('Microphone', 'usb', 'micarm.usb', 'hub.port', 'trayData', .18, 18),
      dock: cable('Mouse dock', 'usb', 'dock.usb', 'hub.port', 'trayData', .15, 12, { color: '#e9e7e2' }),
      bar: cable('Monitor light bar', 'usb', 'lightbar.usb', 'hub.port', 'trayData', .13, 12),
      pad: cable('Controller', 'usb', 'controller.usb', 'hub.port', 'trayData', .15, 24),
      hubPsu: cable('Hub power supply', 'power', 'hub.dc', 'strip.out', 'trayPower', .15, 6, { on: false }),
      mesh: cable('Google mesh power', 'power', 'mesh.pwr', 'strip.out', 'trayPower', .15, 12, { color: '#e9e7e2' }),
      deskPower: cable('Standing desk power', 'desk', 'ctrlbox.ac', 'strip.out', 'trayPower', .28, 6),
      motorL: cable('Left motor', 'desk', 'legL.motor', 'ctrlbox.m1', 'cavity', .22, 4),
      motorR: cable('Right motor', 'desk', 'legR.motor', 'ctrlbox.m2', 'cavity', .22, 4),
      handset: cable('Height controller', 'desk', 'handset.data', 'ctrlbox.hs', 'cavity', .18, 6),
      main: cable('Main power (strip to wall)', 'power', 'strip.cord', 'wall.outlet', 'trayPower', .36, 8, { captive: true, replace: true, color: '#e9e7e2' }),
    },
    light: { preset: 'day', bar: true, barLevel: 1, bias: true, rgb: true },
  };
}

export const label = (s, id) => s.dev[id]?.label ?? KINDS[s.dev[id]?.kind]?.label ?? ({ legL: 'Left leg motor', legR: 'Right leg motor', wall: 'Wall outlet' })[id] ?? id;

/** Layouts saved before the arms were modelled on the real PS1S: swap in its geometry and move the clamps to where it can reach. `fresh(name)` builds a preset. */
export function upgradeArms(s, fresh) {
  const arms = Object.keys(s.dev).filter(k => s.dev[k].kind === 'arm' && s.dev[k].hinge == null); if (!arms.length) return s;
  const n = s.dev.nitro, stacked = s.stack?.on && { armOled: -8.2, armNitro: 6 }, d = fresh(stacked || Math.abs(n.rz % 180) > 45 ? 'portrait' : 'side');
  for (const k of arms) { const v = s.dev[k], q = d.dev[k] ?? d.dev.armOled; for (const f of ['hinge', 'hMin', 'hMax', 'l1', 'l2', 'load', 'clampW', 'clampD']) if (v.src?.[f] !== 'you') v[f] = q[f]; v.x = stacked?.[k] ?? q.x; v.elbow = stacked ? 'auto' : q.elbow; }
  if (!stacked) Object.assign(n, { x: d.dev.nitro.x, z: d.dev.nitro.z, ry: d.dev.nitro.ry }); return s;
}

/** Older saves: swap the HUANUO for the VIVO, and untouched planning trays for the Delamu pair with the strip mounted between them. */
export function fixParts(s, fresh) {
  const a = s.dev.armNitro, d = fresh('portrait').dev, was = { trayData: [24, 5], trayPower: [23, 5] }; if (a?.model === 'hncm9') { const y = s.dev.nitro.y; Object.assign(a, armSpecs('v001t'), { src: {} }); s.dev.nitro.y = Math.min(y, 29); if (s.name === 'Stacked (HUANUO pole)') s.name = 'Stacked (VIVO pole)'; }
  if (Object.entries(was).every(([k, [w, z]]) => s.dev[k]?.dims.w === w && s.dev[k].dims.d === z)) for (const k of ['trayData', 'trayPower', 'hub', 'strip']) if (s.dev[k] && d[k]) { Object.assign(s.dev[k], { x: d[k].x, z: d[k].z, ry: 0 }); if (k in was) { s.dev[k].dims = { ...TRAY }; s.cables.nitroVideo.zone = 'trayPower'; for (const c of Object.values(s.cables)) c.len = null; } } return s;
}
/** The Nitro was first modelled as a 32 in screen; it is a 27 in XV271U M3. Older saves get its real size and a spot its arm can reach. */
export function fixNitro(s, fresh) {
  const n = s.dev.nitro, a = s.dev.armNitro; if (n.dims.w !== 28.2 || n.dims.h !== 16.8) return s; n.dims = { ...KINDS.nitro.dims }; n.src = {};
  const up = Math.abs(n.rz % 180) > 45, d = fresh(up ? 'portrait' : 'side').dev; if (a) a.label = d.armNitro.label;
  if (up || Math.abs(n.x - s.dev.oled.x) > 12) { for (const f of ['x', 'y', 'z', 'ry']) n[f] = d.nitro[f]; if (a) Object.assign(a, { x: d.armNitro.x, elbow: d.armNitro.elbow }); } return s;
}
/** Carry what the owner measured from one layout to another: sizes, cable lengths, desk, chair, hub and strip. */
export function keepMeasured(from, to) {
  for (const id in from.cables) if (to.cables[id]) for (const f of ['own', 'target', 'iface', 'dia', 'captive', 'color']) to.cables[id][f] = from.cables[id][f];
  for (const id in from.dev) { const a = from.dev[id], b = to.dev[id]; if (!b) continue; if (a.watts != null) b.watts = a.watts; for (const f in a.src) if (a.src[f] === 'you') { if (a.dims && f in a.dims) b.dims[f] = a.dims[f]; else if (a.model === b.model) b[f] = a[f]; else continue; (b.src ??= {})[f] = 'you'; } }
  for (const f of ['units', 'desk', 'hubPorts', 'stripOutlets', 'stripAmps', 'padStyle', 'spine', 'snap', 'block', 'light']) to[f] = structuredClone(from[f]); to.seat.eye = from.seat.eye; to.seat.dist = from.seat.dist; return to;
}
/** Desks saved with the first, unreachable stack: move the pieces it placed to the portrait layout, keeping sizes, cable lengths and everything else. */
export function unstack(s, d) {
  for (const id of ['oled', 'nitro', 'armOled', 'armNitro', 'spkL', 'controller', 'clip', 'micarm', 'lightbar']) for (const f of ['x', 'y', 'z', 'ry', 'rx', 'rz', 'elbow', 'mount', 'pos', 'inUse', 'park', 'on']) if (s.dev[id] && f in d.dev[id]) s.dev[id][f] = d.dev[id][f];
  s.seat.x = d.seat.x; s.name = d.name; return s;
}

/** Two 27 in screens at one height, bottom edges level, 0.3 in apart; the Nitro turns `ry` degrees about the edge next to the OLED. */
function sideBySide(s, ry, clamp) {
  const v = s.dev, a = ry * Math.PI / 180, h = v.nitro.dims.w / 2; s.seat.x = 0; Object.assign(v.oled, { x: 0, y: 12.1, z: -3.4 });
  Object.assign(v.nitro, { x: -v.oled.dims.w / 2 - .3 - h * Math.cos(a), z: -3.4 + h * Math.sin(a), y: 12.1 - v.oled.dims.h / 2 + v.nitro.dims.h / 2, ry, rx: 0, rz: 0 });
  v.armOled.x = 3.8; Object.assign(v.armNitro, { x: clamp, elbow: 'right' }); v.keyboard.x = -3.2;
  Object.assign(v.spkL, { x: -15.8, z: ry ? -4 : -5.5, ry: 8 }); Object.assign(v.spkR, { x: 15.8, z: -10, ry: -8 }); v.dock.x = 21.6; v.mesh.x = -34; v.mesh.z = -9.9; Object.assign(v.controller, { x: -27.5, z: 6.5 }); v.clip.x = -25;
  Object.assign(v.micarm, { pos: 9.5, inUse: { x: -10, y: 10.5, z: 15 }, park: { x: -31.5, y: 9, z: 11.2 } });
}

// Presets start from the default and only move things.
export const PRESETS = {
  portrait: { name: 'Portrait secondary', apply() {} },
  stacked: {
    name: 'Stacked (VIVO pole)', apply(s) {
      const v = s.dev, c = s.seat.x, tilt = 14, h = v.nitro.dims.h / 2, r = tilt * Math.PI / 180; Object.assign(v.oled, { x: c, z: -4.3, y: 10.2 });   // 1.5 in gap leaves room for the light bar
      Object.assign(v.nitro, { x: c, y: 10.2 + v.oled.dims.h / 2 + 1.5 + h * Math.cos(r), z: -4.3 + h * Math.sin(r), rx: tilt, ry: 0, rz: 0 });
      v.armOled.x = c - 4.2; Object.assign(v.armNitro, armSpecs('v001t'), { x: c + 11, elbow: 'left', label: 'Pole mount for the 27" Nitro' });
      Object.assign(v.spkL, { x: c - 20.2, z: -9.6 }); Object.assign(v.controller, { x: -27.5, z: 6.5 }); v.clip.x = -25;
      Object.assign(v.micarm, { pos: -1, inUse: { x: -13.5, y: 10.5, z: 14 }, park: { x: -29.5, y: 9, z: -7 } });
    },
  },
  side: { name: 'Side by side, angled', apply: s => sideBySide(s, 12, -22.6) },
  flat: { name: 'Side by side, straight', apply: s => sideBySide(s, 0, -20.8) },
};
