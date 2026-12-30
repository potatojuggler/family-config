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
const arm = (mon, x, o = {}) => ({ kind: 'arm', mon, x, z: 0, hinge: 8.46, hMin: 2, hMax: 19.49, l1: 9.06, l2: 11.02, riser: 0, load: 19.8, elbow: 'auto', clampW: 4.2, clampD: 2.4, ...o });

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

// Two 27 in screens on the Pixio arms: bottom edges level, 0.3 in apart, the Nitro turned 12° about the edge next to the OLED.
export function baseState() {
  return {
    v: 2, name: 'Side by side', units: 'in',
    desk: { w: 74, d: 25.625, t: 1.125, height: 29.5, min: 24, max: 50, wallGap: 3, legX: 27, outletX: 33, outletY: 14 },
    seat: { x: 0, eye: 48, dist: 27 },
    holdArms: false, snap: 0.5, block: true, controllerPlugged: false,
    spine: { on: false, len: 50, opt: 1 },
    hubPorts: 7, stripOutlets: 8, stripAmps: 15, volts: 120,
    padStyle: { color: '#0c0c0d', material: 'cloth' },
    dev: {
      oled: dev('oled', 0, -3.4, { y: 12.1 }),
      nitro: dev('nitro', -24.141, -.887, { y: 12.375, ry: 12 }),
      armOled: arm('oled', 3.8, { label: 'Arm for the 27" OLED' }),
      armNitro: arm('nitro', -22.6, { elbow: 'right', label: 'Arm for the 27" Nitro' }),
      lightbar: dev('lightbar', 0, 0, { on: 'oled', off: 0 }),
      pc: dev('pc', 30.6, -0.2),
      keyboard: dev('keyboard', -3.2, 6.6),
      pad: dev('pad', 13.2, 2.4),
      mouse: dev('mouse', 11.5, 4.5, { y: 0.16 }),
      dock: dev('dock', 22.3, -10.2),
      spkL: dev('speaker', -15.8, -4, { ry: 8, label: 'Left speaker' }),
      spkR: dev('speaker', 15.8, -10, { ry: -8, label: 'Right speaker' }),
      controller: dev('controller', -27.5, 6.5, { ry: 12 }),
      mesh: dev('mesh', -34, -9.9),
      micarm: { kind: 'micarm', mount: 'left', pos: 9.5, la: 16, lb: 16, use: 1, inUse: { x: -10, y: 10.5, z: 15 }, park: { x: -31.5, y: 9, z: 11.2 } },
      trayData: dev('tray', -10, -7, { label: 'Data tray', dims: { ...TRAY } }),
      trayPower: dev('tray', 22, -7, { label: 'Power tray', dims: { ...TRAY } }),
      hub: dev('hub', -15.7, -7.6),
      strip: dev('strip', 6, -7.9),
      brickOled: dev('brick', -20.5, -5.2, { hide: true, label: 'OLED power adapter' }),
      brickNitro: dev('brick', -20.5, -7.9, { hide: true, label: 'Nitro power adapter' }),
      ctrlbox: dev('ctrlbox', 2, 0),
      handset: dev('handset', 31.5, 11.4),
      clip: dev('clip', -25, 11.6),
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

/** Carry what the owner measured from one layout to another: sizes, cable lengths, desk, chair, hub and strip. */
export function keepMeasured(from, to) {
  for (const id in from.cables) if (to.cables[id]) for (const f of ['own', 'target', 'iface', 'dia', 'captive', 'color']) to.cables[id][f] = from.cables[id][f];
  for (const id in from.dev) { const a = from.dev[id], b = to.dev[id]; if (!b) continue; if (a.watts != null) b.watts = a.watts; for (const f in a.src) if (a.src[f] === 'you') { if (a.dims && f in a.dims) b.dims[f] = a.dims[f]; else if (f in b) b[f] = a[f]; else continue; (b.src ??= {})[f] = 'you'; } }
  for (const f of ['units', 'desk', 'hubPorts', 'stripOutlets', 'stripAmps', 'padStyle', 'snap', 'block', 'light']) if (from[f] !== undefined) to[f] = structuredClone(from[f]); to.seat.eye = from.seat.eye; to.seat.dist = from.seat.dist; return to;
}
