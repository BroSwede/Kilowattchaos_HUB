// Learn > Play: drive the full StarterBot on the real BIOBUZZ field and score in your alliance's HIVE.
// The robot is the same full-detail model as the 3D Explorer (all 418 parts, nothing simplified), shared
// through viewer.js loadRobot(), so it downloads and unpacks once per visit.
//
// The field (HIVES in the middle, four FLOWERS on the walls, GARDENS, LOADING ZONES) and the match rules come
// from Eric's BioBuzzXR project: field/ is the BIOBUZZ Digital Twin field builder, and the rules below are a
// port of its Unity MatchSim (pollen and nectar, the up CELL, HIVE TIP at 195 g, GARDEN and PARK points).
// Physics runs in this file's frame: our (red) alliance wall is at +z, where the Driver camera stands.
//
// What it teaches while you play:
//   Wheels    the four mecanum wheel powers, live, from the same mixing math FTC code uses
//   Launcher  ball speed is about half the flywheel's rim speed; each shot slows the wheel down
//   Intake    balls only come in at the front, and the robot can hold three
//   Parts     pause, click any part, open the explainer chapter for it
//
// Controls: keyboard (WASD + Q/E or arrows, Space to launch), a gamepad (FTC layout), or the on-screen sticks.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadRobot } from '../viewer.js';
import { chapterFor, DIVES, LEVELS } from '../dive/index.js';
import { buildField } from './field/buildField.js';
import { createFx } from './fx.js';
import { playIntro } from './intro.js';
import { cellFrames, hivePivot } from './field/hive.js';
import { FLOWER, BALL as BALLS_SPEC, HIVE as HIVE_SPEC } from './field/fieldSpec.js';
import { readFtcPads, PAD_KEYS } from './code/pads.js';
import { buildVenue } from './venue.js';

// ---------------------------------------------------------------- Field and robot numbers (metres, seconds)
const IN = 0.0254;
const F = 72 * IN;           // half of the 12 ft (144 in) field
const WALL = 70.5 * IN;      // where the inside face of the field wall really is (measured on the field CAD)
const POLLEN_R = 1.4 * IN, NECTAR_R = 1.8 * IN;
const POLLEN_M = 0.0249, NECTAR_M = 0.0413, TIP_MASS = 0.195; // kg; a HIVE tips once its up side holds 195 g
const HALF = 0.226;          // half the robot's footprint (45.2 cm square)
const GUARD_BACK = 0.242;    // our robot's rear dash guard sticks out a little further than the kit frame
// A FLOWER is a cluster of tubes bolted to the wall, 23.4 in along from the middle (field CAD). It is solid to a
// robot. The intake reaches a little way into the opening at its foot, so the solid part is slightly shallower.
const FLOWER_AT = 0.5945, FLOWER_HALF_W = 0.076, FLOWER_DEEP = 0.105;
const HOLD = 3;              // balls the robot can carry
const VMAX = 1.6;            // top speed: 312 rpm drive motors on 104 mm wheels
const WMAX = 2.6;            // top turn rate, rad/s
// Code runs use the drive's real geometry, measured on the CAD wheels: centres 414 mm apart side to side and
// 264 mm front to back, so a mecanum turn is wheel speed / (0.207 + 0.132 m). The wheels' centre sits 12 mm
// ahead of the middle of the footprint. Strafing loses about 15% to roller slip, as real mecanum wheels do.
const DRIVE_LX = 0.207, DRIVE_LY = 0.132, DRIVE_OFF = 0.012, STRAFE_EFF = 0.85;
const FLY_D = 0.096;         // flywheel diameter
const LAUNCH_ANG = THREE.MathUtils.degToRad(58);
const LAUNCH_AT = new THREE.Vector3(0, 0.3, -0.11); // where a ball leaves, robot frame (+z is the intake side)
const MAX_BALLS = 64;
const START = { x: 40 * IN, z: 60.5 * IN, th: Math.PI }; // by our alliance wall, clear of the FLOWER, facing the field
const MATCH_S = 150;
const RAIL_Z = 24.7 * IN, RAIL_X = 19.5 * IN; // the HIVE frame's two foot rails: along x at z = +-24.7 in
const ZONE = { x0: -48 * IN, x1: -25 * IN, z0: 61 * IN, z1: 72 * IN }; // our LOADING ZONE (PARK here at the end)
const NECTAR_DROP = { x: -36.5 * IN, z: 66.5 * IN };                     // where the human player puts new NECTAR
const POINTS = { tip: 20, cell: 2, garden: 1, park: 5, leave: 3 };
const AUTO_S = 30, TRANS_S = 8; // a match: 30 s autonomous, 8 s to pick up the controllers, 2:00 of driving
// Skill levels for the computer-driven robots, after the BioBuzz XR twin (sim/aiTiers): a level changes how well
// a robot drives and shoots, never what it can see. "auto" is the routine our own robot runs in autonomous.
//   speed m/s, react s, hesitate chance per decision, volley = balls before it goes to shoot, stand = how far from
//   the CELL it shoots (m) and how far off straight-on (deg), yaw deg and spd fraction = aim error, fire = s between shots
const TIERS = {
  easy: { name: 'Easy', speed: 0.45, react: 1.0, hesitate: 0.4, volley: 2, stand: [0.85, 1.14], standAng: 35, yaw: 9, spd: 0.12, fire: 2.0, patience: 15, noise: 3, tipSense: false, parksEnd: false, parksAuto: false, defends: false },
  medium: { name: 'Medium', speed: 0.8, react: 0.3, hesitate: 0.18, volley: 3, stand: [0.95, 1.14], standAng: 20, yaw: 3, spd: 0.05, fire: 1.1, patience: 9, noise: 1.2, tipSense: true, parksEnd: true, parksAuto: false, defends: false },
  hard: { name: 'Hard', speed: 1.3, react: 0, hesitate: 0, volley: 3, stand: [1.05, 1.14], standAng: 6, yaw: 1, spd: 0.015, fire: 0.6, patience: 6, noise: 0, tipSense: true, parksEnd: true, parksAuto: true, defends: true },
  auto: { name: 'Auto', speed: 1.0, react: 0, hesitate: 0, volley: 3, stand: [1.05, 1.12], standAng: 4, yaw: 0.6, spd: 0.01, fire: 0.55, patience: 6, noise: 0, tipSense: true, parksEnd: false, parksAuto: true, defends: false },
};
const TIER_ORDER = ['solo', 'easy', 'medium', 'hard'];
const TIER_KEY = 'kwc-play-tier';
// A match is two against two: a partner on our red alliance and two robots on blue. Their number signs carry made-up team numbers.
const BOT_STARTS = [
  { id: 'partner', alliance: 'red', label: 'ALLY', number: '52110', x: -30 * IN, z: 61 * IN, th: Math.PI },
  { id: 'opp1', alliance: 'blue', label: 'CPU 1', number: '58342', x: -40 * IN, z: -61 * IN, th: 0 },
  { id: 'opp2', alliance: 'blue', label: 'CPU 2', number: '61007', x: 30 * IN, z: -61 * IN, th: 0 },
];
const gauss = () => { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); };
const G = 9.81;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ic = (id, cls = 'i sm') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const BEST_KEY = 'kwc-play-best2';
// The field builder works in the Digital Twin's frame (red at -x, audience at +z). Turning it a quarter turn
// puts our red alliance wall at +z, in front of the Driver camera: game (x, y, z) = twin (z, y, -x).
const T = (v) => new THREE.Vector3(v.z, v.y, -v.x);

// ---------------------------------------------------------------- Light robots
// Phones and the AI robots use a light copy of the same StarterBot, built from the full-detail model
// (scripts: weld, simplify within 0.35 mm, rebuild normals), so it looks right but draws 80 times faster.
//   bot.glb   baked into a body and four wheels, about 50 draw calls: for driving
//   lite.glb  every part still separate and clickable: for the tour on a phone
const glbCache = new Map();
function loadGlbGz(url) {
  if (!glbCache.has(url)) glbCache.set(url, (async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} returned HTTP ${res.status}`);
    const buf = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    return new GLTFLoader().parseAsync(buf, '');
  })());
  return glbCache.get(url);
}
// Parts the kit's STEP file paints in the wrong material. The launcher wheel is goBILDA's Hogback Traction Wheel
// (3626-0014-0096): a black plastic core with a black silicone tread, not bare metal. The hopper and ramp sheets
// are goBILDA's Clear Polycarbonate Grid Plates (1117 series): see-through, not white.
const RUBBER_PARTS = new Set(['Intake Roller', '48mm Gecko Wheel', '72mm Gecko Wheel', 'Flywheel']);
const CLEAR_PARTS = new Set(['Hopper Panel', 'Ramp Panel']);
const rubberMat = new THREE.MeshStandardMaterial({ color: '#0b0b0c', roughness: 0.92, metalness: 0 });
const clearMat = new THREE.MeshStandardMaterial({ name: 'clear', color: '#dce4e8', roughness: 0.12, metalness: 0, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
// Put a wheel on a pivot at its own centre so it can roll about the axle (the robot's x axis).
function pivotWheel(root, w) {
  const box = new THREE.Box3().setFromObject(w), c = box.getCenter(new THREE.Vector3());
  root.worldToLocal(c);
  const piv = new THREE.Group();
  piv.position.copy(c);
  root.add(piv); piv.attach(w);
  return piv;
}
// Order four wheel pivots as the mecanum math does: front left, front right, back left, back right.
// In the robot's frame the intake (front) is +z and left is +x.
function orderWheels(pivs, root) {
  const at = pivs.map((pv) => ({ pv, p: pv.position.clone().add(root.position) }));
  const pick = (front, left) => (at.find((a) => (a.p.z > 0) === front && (a.p.x > 0) === left) || {}).pv;
  return [pick(true, true), pick(true, false), pick(false, true), pick(false, false)];
}
function makeBot(gltf) {
  const root = gltf.scene.clone(true);
  root.traverse((o) => { if (o.isMesh && o.material && o.material.name === 'clear') o.material = clearMat; });
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root), ctr = box.getCenter(new THREE.Vector3());
  root.position.set(-ctr.x, -box.min.y, -ctr.z);
  root.updateMatrixWorld(true);
  const pivs = root.children.filter((c) => /^wheel/.test(c.name)).map((w) => pivotWheel(root, w));
  return { root, wheels: orderWheels(pivs, root) };
}
// What the team added to the kit robot, straight from the team's Fusion assembly ("Kilowatt Chaos full robot"):
// the wrap-around dash guards, the sign cradles with their slotted protectors, the 37690 number signs, the REV
// Control Hub and Expansion Hub standing inside the cradles, and the wiring. Nothing here is drawn by hand:
// scripts bake the exported bodies into the robot's frame, within 0.03 mm for laptops and 0.3 mm for phones
// for phones. Only our robot wears them. The computer-driven robots are plain kit robots with a number sign on
// each side, the way most teams run a StarterBot.
function addAddons(parent, { full = false } = {}) {
  loadGlbGz(`/hub/play/model/${full ? 'addons-full' : 'addons'}.glb.gz.bin`).then((gl) => { parent.add(gl.scene.clone(true)); }).catch((err) => console.error(err));
}
// A team number sign for the other robots: a thin plate in the alliance colour standing on each side rail, white
// digits, the size the rules ask for (at least 6.5 by 2.5 inches).
function numberSigns(number, alliance) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 192;
  const g = c.getContext('2d');
  g.fillStyle = alliance === 'red' ? '#8f2418' : '#1d3a8c'; g.fillRect(0, 0, 512, 192);
  g.fillStyle = '#f1f0ea'; g.font = '800 150px Inter, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(number, 256, 104, 470);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62 }), edge = new THREE.MeshStandardMaterial({ color: alliance === 'red' ? '#8f2418' : '#1d3a8c', roughness: 0.62 });
  const geo = new THREE.BoxGeometry(0.19, 0.072, 0.004);
  const out = new THREE.Group();
  for (const side of [-1, 1]) {
    const m = new THREE.Mesh(geo, [edge, edge, edge, edge, face, edge]);
    m.position.set(side * 0.186, 0.142 + 0.036, 0); m.rotation.y = side * Math.PI / 2;
    out.add(m);
  }
  return out;
}

// Mecanum mixing, the same lines that sit in most FTC TeleOp code.
export function mecanum(y, x, r) {
  const fl = y + x + r, fr = y - x - r, bl = y - x + r, br = y + x - r;
  const m = Math.max(1, Math.abs(fl), Math.abs(fr), Math.abs(bl), Math.abs(br));
  return [fl / m, fr / m, bl / m, br / m];
}

// The tour: one stop per explainer, in the same order as Explore. Each stop lights up the parts it is
// about (by part name in parts.json), points the camera at them and can run a short demo on the robot.
// view = the direction the camera looks from, in the robot's frame (+z is the intake side).
const STOP_INFO = {
  launcher: { parts: ['Flywheel', 'Launcher Motor', 'Launcher Mount', 'Ramp Panel'], view: [0.7, 0.75, -1], act: 'shoot', say: 'The wheel at the back spins fast and throws each ball up over the robot. Watch it turn its back to the raised end of the HIVE and launch.' },
  intake: { parts: ['Intake Roller', '48mm Gecko Wheel', '72mm Gecko Wheel', 'Intake Motor', 'Hopper Panel', 'Hopper Servo', 'Speed Servo', 'Compact ServoBlock'], view: [0.8, 0.6, 1], say: 'Soft wheels and rollers at the front squash a ball and pull it in, then the hopper lines the balls up for the launcher.' },
  wheels: { parts: ['Mecanum Wheel'], view: [1, 0.45, 0.6], act: 'strafe', say: 'Watch it slide sideways. Each wheel has rollers at 45 degrees, so spinning them in different directions pushes the robot left or right.' },
  motor: { parts: ['Drive Motor', 'Intake Motor', 'Launcher Motor'], view: [0.9, 0.8, 0.5], say: 'Six motors: four drive the wheels, one runs the intake, one spins the launcher. Each has a gearbox on the end.' },
  gears: { parts: ['100-Tooth Gear', '20-Tooth Gear'], view: [1, 0.5, 0.8], say: 'A big gear drives a small one, so the intake shaft spins five times for every turn of the motor gear.' },
  battery: { parts: ['12V Battery', 'Battery Mount'], view: [1, 0.9, 0.2], say: 'One 12 volt pack powers every motor and servo. If it comes loose, the whole robot stops.' },
  power: { parts: ['12V Battery', 'Drive Motor', 'Launcher Motor', 'Intake Motor'], view: [0.8, 1, 0.4], say: 'Every motor pulls current from that one battery. Push everything at once and the voltage sags.' },
  frame: { parts: ['15-Hole U-Channel', 'U-Channel'], view: [0.9, 0.9, 0.9], say: 'Aluminium channel with holes every 8 mm. Everything else bolts to it.' },
  hubs: { parts: [], view: [0.5, 1.3, 0.6], say: 'The Control Hub, the robot\'s brain, is not in this 3D model. On the real robot it is bolted on top, and a wire runs from it to every motor and sensor.' },
  sensors: { parts: ['Drive Motor'], view: [0.9, 0.7, 0.9], act: 'spin', say: 'Sensors tell the robot what is happening. Each motor counts its own turns (an encoder), and a gyro in the Control Hub feels the robot turn.' },
  fix: { parts: ['Hardware'], view: [0.9, 0.8, 0.9], say: 'There are 269 screws, nuts and washers on this robot. Most problems are something simple: a loose screw, a plug or a setting.' },
  code: { cam: 'driver', act: 'auto', say: 'From the wall, drivers run TeleOp. Before that, the robot drives itself for 30 seconds of autonomous. Watch it drive a short autonomous path.' },
  math: { parts: [], view: [0.2, 2.2, 0.3], act: 'turn', say: 'Watch it turn exactly 90 degrees. The code compares where it is pointing to where it should point and slows down as the gap shrinks.' },
};
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function mountGame(host, opts = {}) {
  const onDive = opts.onDive || ((id) => document.dispatchEvent(new CustomEvent('hub:dive', { detail: id })));
  const coarse = matchMedia('(pointer: coarse)').matches || /[?&]touch/.test(location.search);
  host.innerHTML = `
  <div class="play-stage" tabindex="0" aria-label="Practice field. Drive with W A S D, turn with Q and E or the arrow keys, launch with Space.">
    <canvas class="play-canvas"></canvas>
    <div class="play-hud play-tl">
      <div class="play-score glass"><span class="cap" data-o="scoreCap">Score</span><b data-o="score">0</b></div>
      <div class="play-score glass" data-o="clockBox" hidden><span class="cap" data-o="clockCap">Time</span><b data-o="clock">2:30</b></div>
      <div class="play-score glass"><span class="cap">Holding</span><b data-o="held">0/${HOLD}</b></div>
    </div>
    <div class="play-auto glass" data-o="autoBar" hidden role="status">
      <span class="pa-dot" aria-hidden="true"></span>
      <div class="pa-text"><b data-o="autoTitle">Autonomous</b><span data-o="autoSub">The robot is driving itself. Hands off.</span></div>
      <b class="pa-clock" data-o="autoClock">30 s</b>
      <button class="btn soft pill sm" type="button" data-act="skipAuto">Skip to driving</button>
      <i class="pa-bar" aria-hidden="true"><i data-o="autoFill"></i></i>
    </div>
    <div class="play-count" data-o="count" hidden aria-live="assertive"></div>
    <div class="play-hud play-tr">
      <div class="seg glass" role="radiogroup" aria-label="Camera">
        <button type="button" role="radio" data-cam="driver" aria-checked="true">Driver</button>
        <button type="button" role="radio" data-cam="follow" aria-checked="false">Follow</button>
        <button type="button" role="radio" data-cam="top" aria-checked="false">Top</button>
      </div>
      <button class="btn soft pill sm" type="button" data-act="flip" hidden>Launcher view</button>
      <button class="btn soft pill sm" type="button" data-act="parts" aria-pressed="false">${ic('focus')}Tour the robot</button>
      <button class="icon-btn" type="button" data-act="info" aria-pressed="false" aria-label="Show what the robot is doing" title="Robot info">${ic('sliders', 'i')}</button>
      <button class="icon-btn" type="button" data-act="full" aria-label="Full screen">${ic('max', 'i')}</button>
    </div>
    <div class="play-load glass" role="status" aria-live="polite"><div class="bar"><span data-o="loadBar"></span></div><div class="lbl" data-o="loadLbl">Loading the real robot, 0%</div></div>
    <div class="play-msg" data-o="msg" aria-live="polite"></div>
    <nav class="tour-rail glass" data-o="rail" hidden aria-label="Tour stops"></nav>
    <aside class="tour-card glass" data-o="tour" hidden aria-live="polite">
      <div class="tour-kick"><span data-o="tKick"></span><span data-o="tStep"></span></div>
      <h4 data-o="tTitle"></h4>
      <p class="tour-say" data-o="tSay"></p>
      <p class="tour-live" data-o="tLive" hidden></p>
      <p class="cap tour-part" data-o="tPart" hidden></p>
      <button class="btn primary pill sm" type="button" data-act="deeper">${ic('play')}<span data-o="tDeep">Go deeper</span></button>
      <div class="tour-nav">
        <button class="btn ghost pill sm" type="button" data-act="prev">Back</button>
        <button class="tour-next" type="button" data-act="next"><b>Next</b><small data-o="tNext"></small></button>
      </div>
      <p class="cap tour-help">${coarse ? 'Tap a dot at the top or any part to jump there.' : 'Click a dot or any part to jump there. <b>Arrow keys</b> or <b>LB RB</b> move, <b>Enter</b> or <b>A</b> goes deeper, <b>Esc</b> or <b>B</b> drives again.'}</p>
    </aside>
    <div class="play-goto" data-o="gotoHint" hidden></div>
    <div class="play-end play-pre glass" data-o="pre" hidden role="dialog" aria-label="Match ready">
      <div class="cap" data-o="preKick">Match</div>
      <h3>Ready to start?</h3>
      <ol class="pp-steps">
        <li><b>Autonomous, 30 seconds.</b> <span data-o="preAuto">The robot drives itself. Hands off.</span></li>
        <li><b>TeleOp, 2 minutes.</b> Tap a FLOWER tower or drive the front rollers to its base to collect. Launch into the raised end of the red HIVE.</li>
      </ol>
      <div class="pe-btns"><button class="btn primary pill sm" type="button" data-act="go">Start match</button><button class="btn ghost pill sm" type="button" data-act="goTele">Skip autonomous</button><button class="btn ghost pill sm" type="button" data-act="freeDrive">Free drive</button></div>
    </div>
    <div class="play-end glass" data-o="end" hidden role="dialog" aria-label="Match result">
      <div class="cap" data-o="endKick">Final score</div>
      <h3 data-o="endTitle"></h3>
      <div class="pe-table" data-o="endTable"></div>
      <div class="pe-btns"><button class="btn primary pill sm" type="button" data-act="again">Play again</button><button class="btn ghost pill sm" type="button" data-act="closeEnd">Close</button></div>
    </div>
    <div class="play-extras" role="group" aria-label="Game options">
      <button class="btn soft pill sm" type="button" data-act="unlimited" aria-pressed="false">Unlimited balls</button>
      <button class="btn soft pill sm" type="button" data-act="flipEmote" aria-label="Flip emote" title="Flip the robot (4)">Flip</button>
    </div>
    <div class="play-keys cap" data-o="keys"${coarse ? ' hidden' : ''}>${coarse ? '' : '<b>W A S D</b> drive &middot; <b>Q E</b> turn &middot; <b>hold F</b> aim at the HIVE &middot; <b>Space</b> launch &middot; <b>tap a tower</b> to collect &middot; <b>I</b> rollers &middot; <b>1 2 3 4</b> emotes &middot; <b>C</b> camera &middot; <b>click the floor</b> to drive there'}</div>
    <div class="play-info glass" data-o="info" hidden aria-label="What the robot is doing">
      <div class="pi-wheels">${['FL', 'FR', 'BL', 'BR'].map((k, i) => `<div class="pi-w"><span>${k}</span><div class="pi-bar"><i data-pw="${i}"></i></div></div>`).join('')}</div>
      <div class="pi-row"><span>Flywheel</span><b data-o="piRpm">0</b></div>
      <div class="pi-row"><span>Ball speed</span><b data-o="piV">0</b></div>
      <div class="pi-row"><span>Up CELL</span><b data-o="piHive">0 / 195 g</b></div>
    </div>
    <div class="play-touch" data-o="touch"${coarse ? '' : ' hidden'}>
      <div class="play-zone" data-stick="move" aria-label="Drive: touch and drag anywhere on the left"><div class="play-stick"><i></i></div><span class="play-zlbl">Drive</span></div>
      <div class="play-zone right" data-stick="turn" aria-label="Turn: touch and drag left or right"><div class="play-stick turn"><i></i></div><span class="play-zlbl">Turn</span></div>
      <div class="play-tbtns">
        <button class="play-tbtn big" type="button" data-act="shoot" aria-label="Launch">${ic('zap', 'i')}<span>Launch</span></button>
        <button class="play-tbtn" type="button" data-act="aim" aria-label="Hold to aim at the hive">Aim</button>
        <button class="play-tbtn" type="button" data-act="intake" aria-pressed="true" title="Tap a FLOWER tower or drive the front rollers to its base">Rollers on</button>
        <button class="play-tbtn" type="button" data-act="emote" aria-label="Emote">Emote</button>
      </div>
    </div>
  </div>
  <div class="play-bar">
    <div class="seg" role="radiogroup" aria-label="Game mode">
      <button type="button" role="radio" data-mode="free" aria-checked="true">Free drive</button>
      <button type="button" role="radio" data-mode="match" aria-checked="false">Match</button>
    </div>
    <button class="btn ghost pill sm" type="button" data-act="tier" title="Who else is on the field in a match">Robots: Easy</button>
    <button class="btn ghost pill sm" type="button" data-act="reset">${ic('reset')}Start over</button>
    <button class="btn ghost pill sm" type="button" data-act="code" aria-pressed="false" title="Run your own FTC Java on this robot">${ic('code')}Your code</button>
    <span class="cap" data-o="best"></span>
    <span class="play-spacer"></span>
    <button class="btn ghost pill sm" type="button" data-act="intake2" aria-pressed="true">${ic('zap')}Rollers on</button>
  </div>`;

  const $o = (k) => host.querySelector(`[data-o="${k}"]`);
  const $a = (k) => host.querySelector(`[data-act="${k}"]`);
  const stage = host.querySelector('.play-stage');
  const canvas = host.querySelector('.play-canvas');

  // ---------------------------------------------------------------- Renderer, scene, lights
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (e) {
    host.querySelector('.play-load').innerHTML = '<div class="lbl">3D could not start on this device, so the game cannot run here. Try a laptop or another browser.</div>';
    return { destroy() {}, state: null };
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.95;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();
  const sun = new THREE.DirectionalLight(0xffffff, 1.9);
  sun.position.set(2, 4, 3);
  const rimL = new THREE.DirectionalLight(0xffffff, 0.5);
  rimL.position.set(-3, 2, -2);
  scene.add(sun, rimL);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.02, 40);
  const fx = createFx(stage, camera);

  // ---------------------------------------------------------------- Field (the real BIOBUZZ field)
  const field = new THREE.Group();
  scene.add(field);
  const fo = buildField({ red: 'audience', blue: 'scoring' });
  // This file simulates every ball itself, so the field's own placeholder POLLEN comes out.
  for (const stack of fo.flowerPollen) for (const m of stack) m.removeFromParent();
  for (const m of fo.gardenPollen) m.removeFromParent();
  fo.flowerPollen.forEach((s) => (s.length = 0));
  const twin = new THREE.Group();
  twin.rotation.y = Math.PI / 2;
  twin.add(fo.group);
  field.add(twin);
  // The official field: FIRST's own CAD for this season (the STEP file teams download), baked by scripts into
  // one mesh for everything that stands still and one mesh per HIVE arm, so each arm swings on its real axle.
  // The builder above stays for its measurements, the AprilTags and the staged NECTAR; once the CAD has
  // loaded, everything else it drew is hidden.
  const cadHive = {};
  const CAD_POSE = { red: 30, blue: -30 };   // how each arm is posed in the CAD file, degrees
  function setTilt(alliance, deg) {
    fo.setHiveTilt(alliance, THREE.MathUtils.degToRad(deg));
    if (cadHive[alliance]) cadHive[alliance].rotation.x = -THREE.MathUtils.degToRad(deg - CAD_POSE[alliance]);
  }
  loadGlbGz('/hub/play/model/field.glb.gz.bin').then((gl) => {
    if (destroyed) return;
    const src = gl.scene;
    src.traverse((o) => { if (o.isMesh && o.material.transparent) { o.material.depthWrite = false; o.material.envMapIntensity = 1.8; o.renderOrder = 2; } });
    const still = src.getObjectByName('static');
    for (const a of ['red', 'blue']) {
      const arm = src.getObjectByName('hive_' + a), at = hivePivot(a), piv = new THREE.Group();
      piv.position.set(at.x, at.y, at.z);
      arm.position.set(-at.x, -at.y, -at.z);
      piv.add(arm); twin.add(piv);
      cadHive[a] = piv;
    }
    twin.add(still);
    const keep = new Set(fo.tagMeshes);
    fo.group.traverse((o) => { if (o.isMesh && !keep.has(o) && !o.userData.alliance) o.visible = false; });
    for (const h of Object.values(hives)) setTilt(h.alliance, h.tilt);
  }).catch((err) => console.error(err));
  // ---------------------------------------------------------------- Around the field
  // A league meet hall in the hub's own muted colours (venue.js): sealed concrete with taped alliance stations,
  // pipe and drape, a lighting truss, belt barriers, the scoring table and a score screen. No crowd, no light show.
  const venue = buildVenue(stage, { F });
  field.add(venue.group);
  scene.fog = new THREE.Fog(venue.haze, 11, 40);
  function paintArena() { venue.paint(); scene.fog.color.set(venue.haze); }
  const themeWatch = new MutationObserver(paintArena);
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
  const themeMq = matchMedia('(prefers-color-scheme: dark)');
  themeMq.addEventListener('change', paintArena);
  const FLOWERS = FLOWER.positions.map((_, i) => T(fo.flowerAxis(i)));
  const FLOWER_TOP = FLOWER.topHeightIn * IN, FLOWER_OPEN = FLOWER.retrievalHeightIn * IN;

  // ---------------------------------------------------------------- Robot (a stand-in box until the real one arrives)
  const robot = new THREE.Group();
  scene.add(robot);
  const ghost = new THREE.Mesh(new THREE.BoxGeometry(2 * HALF, 0.3, 2 * HALF), new THREE.MeshStandardMaterial({ color: '#E8F542', transparent: true, opacity: 0.35, roughness: 0.6 }));
  ghost.position.y = 0.15;
  const bodyMotion = new THREE.Group();
  bodyMotion.name = 'Robot emotes';
  // Rotate the robot about its center while its ground shadow and tracking ring stay on the field.
  const centerHeight = 0.14;
  const bodyContents = new THREE.Group();
  bodyContents.position.y = -centerHeight;
  bodyMotion.position.y = centerHeight;
  bodyMotion.add(bodyContents);
  robot.add(bodyMotion);
  bodyContents.add(ghost);
  const shadow = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'); const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(0,0,0,.55)'); grd.addColorStop(0.6, 'rgba(0,0,0,.2)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.75), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.002;
    return m;
  })();
  robot.add(shadow);
  // Intake glow at the front, so new players see where balls go in.
  const mouth = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.08), new THREE.MeshBasicMaterial({ color: '#E8F542', transparent: true, opacity: 0.5, depthWrite: false }));
  mouth.rotation.x = -Math.PI / 2; mouth.position.set(0, 0.004, HALF + 0.03);
  robot.add(mouth);

  let model = null, partsData = null;
  const meshes = [];
  // A copy of the shared robot: same geometry and materials (nothing duplicated or simplified), placed from
  // each part's original position so it does not matter what the 3D Explorer has done to its copy.
  function copyRobot({ gltf, base }) {
    const root = new THREE.Group();
    const copy = (src, top, swap) => {
      let o;
      if (src.isMesh) {
        o = new THREE.Mesh(src.geometry, swap || src.userData.orig || src.material);
        meshes.push(o);
      } else o = new THREE.Group();
      const b = top && base ? base.get(src) : null;
      if (b) { o.position.copy(b.p); o.quaternion.copy(b.q); o.scale.copy(b.s); }
      else { o.position.copy(src.position); o.quaternion.copy(src.quaternion); o.scale.copy(src.scale); }
      for (const c of src.children) o.add(copy(c, false, swap));
      return o;
    };
    const wheelNodes = [];
    for (const n of gltf.scene.children) {
      const name = partsData && partsData.parts[n.name] ? partsData.parts[n.name][2] : '';
      const c = copy(n, true, RUBBER_PARTS.has(name) ? rubberMat : CLEAR_PARTS.has(name) ? clearMat : null);
      c.userData.partId = n.name;
      c.traverse((m) => { if (m.isMesh) { m.userData.partId = n.name; m.userData.mat = m.material; } });
      root.add(c);
      if (name === 'Mecanum Wheel') wheelNodes.push(c);
    }
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const ctr = box.getCenter(new THREE.Vector3());
    root.position.set(-ctr.x, -box.min.y, -ctr.z);
    root.updateMatrixWorld(true);
    wheelPivots = orderWheels(wheelNodes.map((w) => pivotWheel(root, w)), root);
    return root;
  }
  let wheelPivots = [], tourWheels = [], driveModel = null;
  const lite = coarse || /[?&]lite/.test(location.search) || !!opts.lite;
  addAddons(robot, { full: !lite });

  // ---------------------------------------------------------------- The other robots in a match
  // A partner on our alliance and two blue robots. Each is the same light StarterBot with its own sign, a ring
  // on the floor in its alliance colour, and a brain (further down) that drives it through the same drive code.
  const ringOf = (color) => { const m = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.35, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.004; return m; };
  const youGlow = ringOf('#E8F542');
  youGlow.visible = false;
  robot.add(youGlow);
  const bots = BOT_STARTS.map((d) => {
    const g = new THREE.Group();
    g.visible = false;
    scene.add(g);
    const box = new THREE.Mesh(new THREE.BoxGeometry(2 * HALF, 0.3, 2 * HALF), new THREE.MeshStandardMaterial({ color: d.alliance === 'red' ? '#c2352b' : '#24408f', transparent: true, opacity: 0.5, roughness: 0.6 }));
    box.position.y = 0.15;
    g.add(box, shadow.clone(), ringOf(d.alliance === 'red' ? '#C2391F' : '#2F55C4'));
    g.add(numberSigns(d.number, d.alliance));
    return { ...d, def: d, g, box, piv: [], on: false, vx: 0, vy: 0, w: 0, wheels: [0, 0, 0, 0], wheelV: [0, 0, 0, 0], speed: 1, held: 0, load: [], intake: true, bonk: 0, leave: false, autoPark: false, telePark: false, ai: null };
  });
  const live = [];   // the robots on the field right now, ours first
  let botsLoading = false;
  function loadBots() {
    if (botsLoading) return;
    botsLoading = true;
    loadGlbGz('/hub/play/model/bot.glb.gz.bin').then((gl) => {
      if (destroyed) return;
      for (const b of bots) { const m = makeBot(gl); b.g.add(m.root); b.piv = m.wheels; b.box.visible = false; }
    }).catch((err) => { console.error(err); botsLoading = false; });
  }

  const loadBar = $o('loadBar'), loadLbl = $o('loadLbl');
  let destroyed = false;
  function startLoad() {
    if (lite) {
      // Phones: the baked light robot for driving. The tour loads the clickable light robot when it opens.
      loadLbl.textContent = 'Loading the robot';
      Promise.all([fetch('/hub/data/parts.json').then((r) => r.json()), loadGlbGz('/hub/play/model/bot.glb.gz.bin')]).then(([data, gl]) => {
        if (destroyed) return;
        partsData = data;
        const b = makeBot(gl);
        driveModel = b.root; wheelPivots = b.wheels;
        bodyContents.add(driveModel);
        ghost.visible = false;
        loadBar.style.transform = 'scaleX(1)'; loadLbl.textContent = 'Robot ready';
        host.querySelector('.play-load').classList.add('is-done');
      }).catch((err) => { console.error(err); if (!destroyed) loadLbl.textContent = 'The robot could not load here. You can still drive the stand-in box.'; });
      return;
    }
    loadLbl.textContent = 'Loading the real robot, 0%';
    Promise.all([
      fetch('/hub/data/parts.json').then((r) => r.json()),
      loadRobot((phase, f) => {
        if (destroyed) return;
        if (phase === 'download') { loadBar.style.transform = `scaleX(${f})`; loadLbl.textContent = `Loading the real robot, ${Math.round(f * 100)}%`; }
        else if (phase === 'build') loadLbl.textContent = 'Building 418 parts';
      }),
    ]).then(([data, shared]) => {
      if (destroyed) return;
      partsData = data;
      model = copyRobot(shared);
      bodyContents.add(model);
      ghost.visible = false;
      loadBar.style.transform = 'scaleX(1)';
      loadLbl.textContent = 'Robot ready';
      host.querySelector('.play-load').classList.add('is-done');
      warmBoxes();
      buildBvh();
    }).catch((err) => {
      console.error(err);
      if (!destroyed) loadLbl.textContent = 'The full robot could not load here. You can still drive the stand-in box.';
    });
  }
  const conn = navigator.connection;
  if (conn && conn.saveData && !lite) {
    loadLbl.innerHTML = 'Data Saver is on. You are driving a stand-in box. <button class="btn soft pill sm" type="button" data-act="loadNow">Load the real robot (143 MB)</button>';
    host.querySelector('[data-act="loadNow"]').addEventListener('click', startLoad, { once: true });
  } else startLoad();

  const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 300 }) : setTimeout(fn, 16));
  // The tour frames the parts of each stop, which needs every part's bounding box. Measuring a part means a pass
  // over all its points, far too slow to do inside a click on the full-detail robot (it made the tour's buttons
  // freeze for a moment), so the boxes are measured ahead of time, a few milliseconds at a time while idle.
  function warmBoxes() {
    const geos = [...new Set(meshes.map((m) => m.geometry))].filter((g) => !g.boundingBox);
    let i = 0;
    const step = () => {
      if (destroyed) return;
      const t0 = performance.now();
      while (i < geos.length && performance.now() - t0 < 6) { const g = geos[i++]; if (!g.boundingBox) g.computeBoundingBox(); }
      if (i < geos.length) idle(step);
    };
    idle(step);
  }
  // Faster part picking: one BVH per geometry, built in idle time (shared with the 3D Explorer if it ran first).
  function buildBvh() {
    import('three-mesh-bvh').then(({ computeBoundsTree, acceleratedRaycast }) => {
      THREE.Mesh.prototype.raycast = acceleratedRaycast;
      const geos = [...new Set(meshes.map((m) => m.geometry))].filter((g) => !g.boundsTree);
      let i = 0;
      const step = () => {
        if (destroyed) return;
        const t0 = performance.now();
        while (i < geos.length && performance.now() - t0 < 10) { const g = geos[i++]; g.boundsTree = computeBoundsTree.call(g); }
        if (i < geos.length) idle(step);
      };
      idle(step);
    }).catch(() => { /* plain raycasting still works */ });
  }

  // ---------------------------------------------------------------- Balls: POLLEN (yellow) and NECTAR (alliance colour)
  const ballGeo = new THREE.SphereGeometry(1, 20, 14);
  const ballMat = new THREE.MeshStandardMaterial({ roughness: 0.5 });
  const ballMesh = new THREE.InstancedMesh(ballGeo, ballMat, MAX_BALLS);
  ballMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  ballMesh.frustumCulled = false;
  scene.add(ballMesh);
  // The path a program drove, drawn on the floor: a thin line, nothing over the robot.
  const trace = (() => {
    const MAX = 4000, pos = new Float32Array(MAX * 3), geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setDrawRange(0, 0);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xd8e45a, transparent: true, opacity: 0.85, depthWrite: false }));
    line.frustumCulled = false; line.renderOrder = 2;
    scene.add(line);
    let n = 0;
    return {
      clear() { n = 0; geo.setDrawRange(0, 0); },
      add(x, z) {
        if (n >= MAX) return;
        if (n && Math.hypot(pos[(n - 1) * 3] - x, pos[(n - 1) * 3 + 2] - z) < 0.01) return;
        pos.set([x, 0.012, z], n * 3); n++;
        geo.attributes.position.needsUpdate = true; geo.setDrawRange(0, n);
      },
    };
  })();
  const COL = { pollen: new THREE.Color(BALLS_SPEC.pollen.color), red: new THREE.Color(BALLS_SPEC.nectarRed.color), blue: new THREE.Color(BALLS_SPEC.nectarBlue.color) };
  // st: floor (loose, on the ground or rolling), air, flower (stacked in a FLOWER), cell (in a HIVE cell), held, off (unused)
  const balls = Array.from({ length: MAX_BALLS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: POLLEN_R, m: POLLEN_M, kind: 'pollen', st: 'off', fl: -1, slot: 0, cell: null, moved: false, by: null }));
  let bonusSerial = 0;
  function addBall(kind, x, y, z, st = 'floor', bonus = false) {
    // Reuse the oldest loose practice ball once the fixed mobile rendering pool fills up.
    let b = balls.find((q) => q.st === 'off');
    if (!b) {
      for (const q of balls) {
        if (q.bonus && q.st === 'floor' && (!b || q.bonus < b.bonus)) b = q;
      }
    }
    if (!b) return null;
    b.kind = kind; b.r = kind === 'pollen' ? POLLEN_R : NECTAR_R; b.m = kind === 'pollen' ? POLLEN_M : NECTAR_M;
    b.p.set(x, y, z); b.v.set(0, 0, 0); b.st = st; b.fl = -1; b.slot = 0; b.cell = null; b.moved = false; b.by = null; b.shot = null; b.bonus = bonus ? ++bonusSerial : 0; b.feeder = null;
    colorDirty = true;
    return b;
  }
  let colorDirty = true;
  const slotY = (i) => FLOWER.bottomRingThickIn * IN + POLLEN_R * 2 * (0.5 + i * 0.92);
  function stockFlower(fi) {
    const ax = FLOWERS[fi];
    for (let i = 0; i < 4; i++) { const b = addBall('pollen', ax.x + (i % 2 ? 0.008 : -0.008), slotY(i), ax.z, 'flower'); if (b) { b.fl = fi; b.slot = i; } }
  }

  // ---------------------------------------------------------------- HIVES (Unity MatchSim, ported)
  // Each alliance has a see-saw arm with a CELL at each end. The raised end is the "up" CELL you score in.
  // It starts holding 3 staged NECTAR (124 g). Once POLLEN and NECTAR bring it to 195 g, the arm tips:
  // everything falls out, the other end goes up, and the alliance scores a HIVE TIP.
  const HIVE_STOP = 30;                 // the arm rests on a stop 30 degrees either side of level
  const HIVE_I = 0.32;                  // kg m2: the arm and its two CELLS turning about the axle
  const ARM_HALF = HIVE_SPEC.armLengthIn / 2 * IN, CELL_BACK = ARM_HALF - HIVE_SPEC.cellDepthIn * IN;
  const rad = THREE.MathUtils.degToRad;
  const hives = {
    red: { alliance: 'red', up: 'audience', tilt: 30, w: 0, t: 0, staged: 3, tips: 0, tipping: false, mass: 0, cellBalls: 0, supply: 5, riders: [] },
    blue: { alliance: 'blue', up: 'scoring', tilt: -30, w: 0, t: 0, staged: 3, tips: 0, tipping: false, mass: 0, cellBalls: 0, supply: 5, riders: [] },
  };
  for (const h of Object.values(hives)) h.pivot = T(hivePivot(h.alliance));
  // The up CELL's opening in this file's frame: centre, outward normal, the cell's "up", and across.
  function upCell(h) {
    const f = cellFrames({ alliance: h.alliance, upCell: h.up }).find((c) => c.isUp);
    return { c: T(f.openingCenter), n: T(f.normal), up: T(f.up), right: T(f.right) };
  }
  function resetHives() {
    for (const h of Object.values(hives)) {
      Object.assign(h, { up: h.alliance === 'red' ? 'audience' : 'scoring', staged: 3, tips: 0, tipping: false, mass: 0, cellBalls: 0, supply: 5, t: 0, w: 0, riders: [] });
      h.tilt = h.up === 'audience' ? HIVE_STOP : -HIVE_STOP;
      fo.setHiveState({ alliance: h.alliance, upCell: h.up });
      fo.setStagedNectar(h.alliance, true);
      setTilt(h.alliance, h.tilt);
      h.cellAt = upCell(h);
    }
  }
  // The arm is a real see-saw. It is weighted to fall to one side or the other and rest on a stop. Balls in the
  // raised CELL push that end down; at 195 g they win. The arm starts slowly, swings through level faster and
  // faster, the balls roll out of the CELL once its floor slopes down, and a soft-close damper (the real field
  // has a cabinet damper at each axle) catches the arm over the last few degrees, so it settles with no bounce.
  // In this file's frame the arm lies along x and turns about z: tilt is how far the +x (audience) end is up.
  function stepHive(h, dt) {
    const kind = h.alliance === 'red' ? 'red' : 'blue';
    if (!h.tipping) {
      if (h.mass + h.staged * NECTAR_M < TIP_MASS - 1e-5) return;
      h.tipping = true; h.t = 0; h.tips++; h.dir = h.up === 'audience' ? 1 : -1;
      // the staged NECTAR become loose balls that ride in the CELL with everything else
      if (h.staged) for (const p of fo.stagedNectar(h.alliance)) { const q = T(p), nb = addBall(kind, q.x, q.y, q.z, 'cell'); if (nb) { nb.cell = h.alliance; nb.moved = true; } }
      h.staged = 0; fo.setStagedNectar(h.alliance, false);
      const ex = Math.cos(rad(h.tilt)), ey = Math.sin(rad(h.tilt));
      h.riders = balls.filter((b) => b.st === 'cell' && b.cell === h.alliance);
      let load = 0;
      for (const b of h.riders) {
        const dx = b.p.x - h.pivot.x, dy = b.p.y - h.pivot.y;
        b.s = dx * ex + dy * ey; b.q = -dx * ey + dy * ex; b.vo = 0;   // along the arm, above it, speed out of the CELL
        load += b.m * G * Math.abs(dx);
      }
      h.K = 0.85 * load / Math.sin(rad(HIVE_STOP));   // the arm's own weight holds it down until just before this load
      h.w = -h.dir * 0.3;                             // the last ball's knock
      h.mass = 0; h.cellBalls = 0;
      hud();
    }
    h.t += dt;
    const ph = rad(h.tilt), ex = Math.cos(ph), ey = Math.sin(ph), psi = h.dir * h.tilt;   // psi: how high the loaded end is
    let torque = h.K * Math.sin(ph);
    const roll = -(5 / 7) * G * Math.sin(rad(psi));   // a ball rolling on the CELL floor, outward positive
    for (let i = h.riders.length - 1; i >= 0; i--) {
      const b = h.riders[i];
      let o = h.dir * b.s;
      if (psi < -2 || b.vo > 0) { b.vo += roll * dt; o += b.vo * dt; }
      if (o < CELL_BACK + b.r) { o = CELL_BACK + b.r; b.vo = Math.max(0, b.vo); }
      b.s = h.dir * o;
      b.p.x = h.pivot.x + b.s * ex - b.q * ey; b.p.y = h.pivot.y + b.s * ey + b.q * ex;
      if (o > ARM_HALF + b.r * 0.3 || h.t > 5) {
        b.st = 'air'; b.cell = null;
        b.v.set(h.dir * b.vo * ex + h.w * (-b.s * ey - b.q * ex), h.dir * b.vo * ey + h.w * (b.s * ex - b.q * ey), (Math.random() - 0.5) * 0.3);
        h.riders.splice(i, 1);
      } else torque -= b.m * G * (b.s * ex - b.q * ey);
    }
    const left = psi + HIVE_STOP;                                                 // degrees to the far stop
    torque -= (0.04 + (h.dir * h.w < 0 ? 4 * clamp((10 - left) / 2, 0, 1) : 0)) * h.w;   // axle friction, then the damper
    h.w += torque / HIVE_I * dt;
    h.tilt += THREE.MathUtils.radToDeg(h.w) * dt;
    const p2 = h.dir * h.tilt;
    if (p2 > HIVE_STOP) { h.tilt = h.dir * HIVE_STOP; if (h.dir * h.w > 0) h.w = 0; }
    if (p2 <= -HIVE_STOP) { h.tilt = -h.dir * HIVE_STOP; h.w = 0; }
    setTilt(h.alliance, h.tilt);
    if (p2 <= -HIVE_STOP && !h.riders.length) {
      h.tipping = false;
      h.up = h.up === 'audience' ? 'scoring' : 'audience';
      fo.setHiveState({ alliance: h.alliance, upCell: h.up });
      setTilt(h.alliance, h.tilt);
      h.cellAt = upCell(h);
      // The human player brings a new NECTAR into the LOADING ZONE.
      if (h.supply > 0) {
        h.supply--;
        const d = h.alliance === 'red' ? NECTAR_DROP : { x: -NECTAR_DROP.x, z: -NECTAR_DROP.z };
        addBall(kind, d.x, 0.4, d.z, 'air');
      }
    }
  }

  // ---------------------------------------------------------------- State
  const S = {
    x: START.x, z: START.z, th: START.th, vx: 0, vy: 0, w: 0,   // vx = right, vy = forward (robot frame)
    wheels: [0, 0, 0, 0], wheelV: [0, 0, 0, 0], flip: true, unlimited: false, held: 0, load: [], intake: true, score: 0, shots: 0,
    rpmTarget: 3000, rpm: 0, flyOn: true, cooldown: 0, assist: true,
    pts: { tips: 0, cell: 0, garden: 0, park: 0 },
    fieldCentric: true, speed: 1, arc: true, auto: null, stop: 0,
    mode: 'free', clock: MATCH_S, running: true, cam: 'driver', parts: false, selected: null,
    id: 'you', alliance: 'red', ai: null, leave: false, autoPark: false, telePark: false, bonk: 0,
    phase: 'idle', trans: 0, garden: { red: 0, blue: 0 }, blue: 0, tier: 'easy', t: 0,
  };
  try { const tv = localStorage.getItem(TIER_KEY); if (TIER_ORDER.includes(tv)) S.tier = tv; } catch (e) { /* fine */ }
  const ballSpeed = () => 0.5 * (S.rpm / 60) * Math.PI * FLY_D; // the ball rolls along the hood at half the rim speed
  function resetGame() {
    if (lab) lab.reset();
    autoHold = false;
    S.x = START.x; S.z = START.z; S.th = START.th; S.vx = S.vy = S.w = 0;
    S.score = 0; S.shots = 0; S.cooldown = 0; S.clock = MATCH_S; S.running = true;
    S.garden = { red: 0, blue: 0 }; S.leave = S.autoPark = S.telePark = false; S.t = 0; S.auto = null; S.emote = null;
    S.lastSec = -1;
    const match = S.mode === 'match', vs = match && S.tier !== 'solo';
    S.phase = match ? 'pre' : 'idle';
    S.ai = match ? makeAi('auto') : null;
    live.length = 0; live.push(S);
    for (const b of bots) {
      Object.assign(b, { on: vs, x: b.def.x, z: b.def.z, th: b.def.th, vx: 0, vy: 0, w: 0, bonk: 0, held: vs ? 3 : 0, load: vs ? ['pollen', 'pollen', 'pollen'] : [], leave: false, autoPark: false, telePark: false });
      b.wheels = [0, 0, 0, 0]; b.wheelV = [0, 0, 0, 0];
      b.ai = vs ? makeAi(S.tier) : null;
      b.g.visible = vs;
      if (vs) live.push(b);
    }
    if (vs) loadBots();
    youGlow.visible = vs;
    $o('end').hidden = true;
    for (const b of balls) b.st = 'off';
    resetHives();
    FLOWERS.forEach((_, i) => stockFlower(i));
    // POLLEN scattered over the floor, so there is always something to chase.
    for (let i = 0, tries = 0; i < 16 && tries < 400 && !opts.tester; tries++) {
      const x = (Math.random() * 2 - 1) * (WALL - 0.2), z = (Math.random() * 2 - 1) * (WALL - 0.2);
      if (Math.abs(x) < RAIL_X + 0.25 && Math.abs(z) < RAIL_Z + 0.25) continue;          // not under the HIVE
      if (Math.hypot(Math.abs(x) - START.x, Math.abs(z) - START.z) < 0.5) continue;                 // not on a robot's start square
      if (FLOWERS.some((a) => Math.hypot(x - a.x, z - a.z) < 0.25)) continue;
      if (balls.some((b) => b.st === 'floor' && Math.hypot(b.p.x - x, b.p.z - z) < 0.2)) continue;
      addBall('pollen', x, POLLEN_R, z); i++;
    }
    // Free drive leaves room to try the rollers immediately. A match uses all three preloads.
    S.load = Array(match ? HOLD : 1).fill('pollen'); S.held = S.load.length;
    hud();
  }
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // ---------------------------------------------------------------- Input
  const keys = new Set();
  const stick = { move: { x: 0, y: 0 }, turn: { x: 0, y: 0 } };
  let wantShot = false, padPrev = [];
  const typing = () => { const a = document.activeElement; return a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
  const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyF']);
  let stageActive = false; // keys drive the robot once the player has clicked or tapped the game
  // ---- Your code: while an OpMode from the code panel runs, it owns the robot. `coder.step(dt)` runs one slice of
  // the program each physics step and leaves four wheel speeds in coderWheels; the keyboard, the touch sticks and
  // real controllers become gamepad1 and gamepad2 for the program instead of driving the robot directly.
  let coder = null, coderWheels = null, coderBrake = null, autoHold = false, lab = null, labLoading = null, codePads = { g1: {}, g2: {} }, padOverride = null, touchA = false;
  function onKeyDown(e) {
    if (typing() || !stageActive || !visible) return;
    if (coder) { if (PAD_KEYS.has(e.code)) { keys.add(e.code); e.preventDefault(); } return; }
    if (S.parts) {
      const k = { ArrowRight: 1, ArrowDown: 1, KeyD: 1, ArrowLeft: -1, ArrowUp: -1, KeyA: -1 }[e.code];
      if (k) { goStop(S.stop + k); e.preventDefault(); return; }
      if (e.code === 'Enter' || e.code === 'Space') { deeper(); e.preventDefault(); return; }
      if (e.code === 'Escape' || e.code === 'KeyT') { setParts(false); return; }
      return;
    }
    if (e.code === 'KeyT') { setParts(true); return; }
    if (e.code === 'Space') { wantShot = true; e.preventDefault(); return; }
    if (e.code === 'KeyI') { setIntake(!S.intake); return; }
    if (e.code === 'KeyV') { if (S.cam !== 'follow') setCam('follow'); else setFlip(!S.flip); return; }
    if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'Digit4') { emote(EMOTES[+e.code.slice(5) - 1]); return; }
    if (e.code === 'KeyC') { setCam({ driver: 'follow', follow: 'top', top: 'driver' }[S.cam]); return; }
    if (GAME_KEYS.has(e.code)) { keys.add(e.code); e.preventDefault(); }
  }
  function onKeyUp(e) { keys.delete(e.code); }
  const activate = () => { stageActive = true; };
  const deactivate = (e) => { if (!host.contains(e.target)) { stageActive = false; keys.clear(); } };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => keys.clear());
  stage.addEventListener('pointerdown', activate);
  stage.addEventListener('focus', activate);
  document.addEventListener('pointerdown', deactivate);

  // Touch: floating sticks like a phone game. Put a thumb down anywhere in the left half and the drive stick
  // appears under it; the right half is the turn stick (left and right only). Buttons sit above on the right.
  host.querySelectorAll('[data-stick]').forEach((zone) => {
    const s = stick[zone.dataset.stick], base = zone.querySelector('.play-stick'), knob = base.querySelector('i'), turn = zone.dataset.stick === 'turn';
    let id = null, cx = 0, cy = 0;
    const R = () => base.offsetWidth / 2;
    const move = (e) => {
      const r = R();
      let dx = (e.clientX - cx) / r, dy = turn ? 0 : (e.clientY - cy) / r;
      const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
      // a small dead zone, then a squared curve so small thumb moves stay gentle
      const c = (v) => { const a = Math.max(0, Math.abs(v) - 0.08) / 0.92; return Math.sign(v) * a * a; };
      s.x = c(dx); s.y = -c(dy);
      knob.style.transform = `translate(${dx * r * 0.6}px, ${dy * r * 0.6}px)`;
    };
    zone.addEventListener('pointerdown', (e) => {
      if (id !== null) return;
      id = e.pointerId; zone.setPointerCapture(id); stageActive = true;
      const zr = zone.getBoundingClientRect(), r = R();
      cx = clamp(e.clientX, zr.left + r, zr.right - r); cy = clamp(e.clientY, zr.top + r, zr.bottom - r);
      base.style.left = `${cx - zr.left - r}px`; base.style.top = `${cy - zr.top - r}px`;
      zone.classList.add('on');
      move(e); e.preventDefault();
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    const up = (e) => { if (e.pointerId !== id) return; id = null; s.x = s.y = 0; knob.style.transform = ''; base.style.left = base.style.top = ''; zone.classList.remove('on'); };
    zone.addEventListener('pointerup', up); zone.addEventListener('pointercancel', up);
  });
  {
    const aimBtn = $a('aim');
    const on = (e) => { touchAim = true; aimBtn.classList.add('on'); e.preventDefault(); };
    const off = () => { touchAim = false; aimBtn.classList.remove('on'); };
    aimBtn.addEventListener('pointerdown', on); aimBtn.addEventListener('pointerup', off); aimBtn.addEventListener('pointercancel', off); aimBtn.addEventListener('pointerleave', off);
  }

  {
    const b = $a('shoot'), off = () => { touchA = false; };
    b.addEventListener('pointerdown', () => { touchA = true; }); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
  }
  let touchAim = false;
  function readPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const p = [...pads].find((q) => q && q.connected);
    if (!p) return null;
    const dz = (v) => (Math.abs(v) < 0.08 ? 0 : v);
    const b = (i) => !!(p.buttons[i] && p.buttons[i].pressed);
    const edge = (i) => b(i) && !padPrev[i];
    // Sticks get a squared curve, like most FTC TeleOp code: small pushes stay gentle, a full push is full power.
    const curve = (v) => Math.sign(v) * v * v;
    const out = { x: curve(dz(p.axes[0] || 0)), y: -curve(dz(p.axes[1] || 0)), r: curve(dz(p.axes[2] || 0)), slow: b(4), aim: b(6) || b(2) };
    if (S.mode === 'match' && S.phase === 'pre') { if (edge(0) || edge(9)) beginMatch(false); }
    else if (edge(3)) setParts(!S.parts);
    else if (S.parts) {
      if (edge(5) || edge(15) || edge(7)) goStop(S.stop + 1);
      if (edge(4) || edge(14) || edge(6)) goStop(S.stop - 1);
      if (edge(0)) deeper();
      if (edge(1)) setParts(false);
    } else {
      if (edge(0) || edge(7) || edge(5)) wantShot = true;
      if (edge(1)) setIntake(!S.intake);
      if (edge(12)) setCam({ driver: 'follow', follow: 'top', top: 'driver' }[S.cam]);
      if (edge(14)) emote('spin'); if (edge(15)) emote('wiggle'); if (edge(13)) emote('hop');
    }
    padPrev = p.buttons.map((q) => q.pressed);
    return out;
  }

  // ---------------------------------------------------------------- Physics
  // Every helper takes a robot: ours (S) unless told otherwise. The computer-driven robots use the same drive code.
  const fwd = (o = S) => [Math.sin(o.th), Math.cos(o.th)];
  const right = (o = S) => [-Math.cos(o.th), Math.sin(o.th)];
  function toLocal(x, z, o = S) { const dx = x - o.x, dz = z - o.z, [fx, fz] = fwd(o), [rx, rz] = right(o); return [dx * rx + dz * rz, dx * fx + dz * fz]; }
  const backOf = (o) => (o === S ? GUARD_BACK : HALF);   // how far the robot reaches behind its middle
  function corners(o = S) {
    const [fx, fz] = fwd(o), [rx, rz] = right(o), back = backOf(o);
    return [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => { const l = b > 0 ? HALF : -back; return [o.x + a * rx * HALF + l * fx, o.z + a * rz * HALF + l * fz]; });
  }
  // The four FLOWERS as boxes standing against the walls: [x0, x1, z0, z1].
  const FLOWER_BOX = FLOWERS.map((ax) => {
    const onZ = Math.abs(ax.z) > Math.abs(ax.x), sw = Math.sign(onZ ? ax.z : ax.x), al = Math.sign(onZ ? ax.x : ax.z) * FLOWER_AT;
    const a0 = al - FLOWER_HALF_W, a1 = al + FLOWER_HALF_W, d0 = Math.min(sw * (WALL - FLOWER_DEEP), sw * (WALL + 0.05)), d1 = Math.max(sw * (WALL - FLOWER_DEEP), sw * (WALL + 0.05));
    return onZ ? [a0, a1, d0, d1] : [d0, d1, a0, a1];
  });
  // Push a robot out of a FLOWER along the shortest way (box against turned box: four axes to try).
  function pushOffFlowers(o) {
    const [fx, fz] = fwd(o), [rx, rz] = right(o), back = backOf(o), hl = (HALF + back) / 2, off = (HALF - back) / 2;
    for (const [x0, x1, z0, z1] of FLOWER_BOX) {
      const bx = (x0 + x1) / 2, bz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
      const dx = o.x + fx * off - bx, dz = o.z + fz * off - bz;
      if (Math.abs(dx) > hx + 0.36 || Math.abs(dz) > hz + 0.36) continue;
      let best = 1e9, nx = 0, nz = 0;
      for (const [ux, uz] of [[1, 0], [0, 1], [fx, fz], [rx, rz]]) {
        const ra = HALF * Math.abs(rx * ux + rz * uz) + hl * Math.abs(fx * ux + fz * uz), rb = hx * Math.abs(ux) + hz * Math.abs(uz);
        const d = dx * ux + dz * uz, pen = ra + rb - Math.abs(d);
        if (pen <= 0) { best = -1; break; }
        if (pen < best) { best = pen; const sg = d < 0 ? -1 : 1; nx = ux * sg; nz = uz * sg; }
      }
      if (best <= 0) continue;
      o.x += nx * best; o.z += nz * best;
      const [vx, vz] = [fx * o.vy + rx * o.vx, fz * o.vy + rz * o.vx], into = vx * nx + vz * nz;
      if (into < 0) { o.bonk = Math.max(o.bonk || 0, -into); o.vx *= 0.7; o.vy *= 0.7; }
    }
  }

  function stepDrive(dt, inp, o = S) {
    let { x, y, r } = inp;
    if (S.cam === 'follow' && S.flip && !inp.robot) { x = -x; y = -y; }   // riding backwards: up on the stick still means "away from me"
    if (S.fieldCentric && S.cam !== 'follow' && !inp.robot) {
      // Field-centric: "up" on the stick always means "away from the drivers", whichever way the robot faces.
      const a = S.th - Math.PI; // robot heading relative to facing away from the driver wall
      const fx = x * Math.cos(a) + y * Math.sin(a), fy = -x * Math.sin(a) + y * Math.cos(a);
      x = fx; y = fy;
    }
    const k = (inp.k !== undefined ? inp.k : o.speed) * (inp.slow ? 0.45 : 1);
    o.wheels = inp.wheels ? inp.wheels.map((v) => clamp(v || 0, -1, 1)) : mecanum(y * k, x * k, r * k);
    if (inp.exact && o === S) { stepExact(dt, inp, o); return; }
    const [fl, fr, bl, br] = o.wheels;
    const tvy = ((fl + fr + bl + br) / 4) * VMAX, tvx = ((fl - fr - bl + br) / 4) * VMAX * 0.85, tw = ((fl - fr + bl - br) / 4) * WMAX * (inp.boost || 1);
    const a = 1 - Math.exp(-dt / 0.12);
    for (let i = 0; i < 4; i++) o.wheelV[i] += (o.wheels[i] * (inp.boost || 1) - o.wheelV[i]) * a;
    o.vx += (tvx - o.vx) * a; o.vy += (tvy - o.vy) * a; o.w += (tw - o.w) * a;
    const [fx2, fz2] = fwd(o), [rx, rz] = right(o);
    o.x += (fx2 * o.vy + rx * o.vx) * dt;
    o.z += (fz2 * o.vy + rz * o.vx) * dt;
    o.th -= o.w * dt;
    // Walls: push the footprint back inside.
    let ox = 0, oz = 0;
    for (const [cx, cz] of corners(o)) {
      if (cx > WALL) ox = Math.min(ox, WALL - cx); if (cx < -WALL) ox = Math.max(ox, -WALL - cx);
      if (cz > WALL) oz = Math.min(oz, WALL - cz); if (cz < -WALL) oz = Math.max(oz, -WALL - cz);
    }
    o.x += ox; o.z += oz;
    if (ox || oz) { o.bonk = Math.max(o.bonk || 0, Math.hypot(o.vx, o.vy)); o.vx *= 0.7; o.vy *= 0.7; }
    pushOffFlowers(o);
    // The HIVE frame's two foot rails are solid: slide along them instead of driving through.
    pushOffRails(o, HALF * 1.12);
  }
  // A program drives the robot: each wheel follows its command with the motor's lag (BRAKE stops it in about
  // 0.1 s, FLOAT lets it coast), and the body moves by the mecanum equations from those four wheel speeds, so
  // encoder ticks, distance and heading agree the way they do on the real robot.
  function stepExact(dt, inp, o) {
    codeHitWait -= dt;
    for (let i = 0; i < 4; i++) {
      const coast = o.wheels[i] === 0 && !(inp.brake && inp.brake[i]);
      o.wheelV[i] += (o.wheels[i] - o.wheelV[i]) * (1 - Math.exp(-dt / (coast ? 0.35 : 0.1)));
    }
    const [fl, fr, bl, br] = o.wheelV;
    o.vy = ((fl + fr + bl + br) / 4) * VMAX;
    o.vx = ((fl - fr - bl + br) / 4) * VMAX * STRAFE_EFF;
    o.w = (((fl - fr + bl - br) / 4) * VMAX) / (DRIVE_LX + DRIVE_LY);
    // the wheels' centre moves with (vx, vy); the footprint's middle swings around it when turning
    const [fx0, fz0] = fwd(o);
    const px = o.x + fx0 * DRIVE_OFF, pz = o.z + fz0 * DRIVE_OFF, [rx, rz] = right(o);
    const nx = px + (fx0 * o.vy + rx * o.vx) * dt, nz = pz + (fz0 * o.vy + rz * o.vx) * dt;
    o.th -= o.w * dt;
    const [fx1, fz1] = fwd(o);
    o.x = nx - fx1 * DRIVE_OFF; o.z = nz - fz1 * DRIVE_OFF;
    let ox = 0, oz = 0;
    for (const [cx, cz] of corners(o)) {
      if (cx > WALL) ox = Math.min(ox, WALL - cx); if (cx < -WALL) ox = Math.max(ox, -WALL - cx);
      if (cz > WALL) oz = Math.min(oz, WALL - cz); if (cz < -WALL) oz = Math.max(oz, -WALL - cz);
    }
    o.x += ox; o.z += oz;
    if (ox || oz) { o.bonk = Math.max(o.bonk || 0, Math.hypot(o.vx, o.vy)); o.vx *= 0.7; o.vy *= 0.7; codeHit('wall'); }
    const bx = o.x, bz = o.z;
    pushOffFlowers(o);
    pushOffRails(o, HALF * 1.12);
    if (Math.hypot(o.x - bx, o.z - bz) > 1e-4) codeHit('field');
  }
  let codeHitWait = 0;
  function codeHit(what) { if (coder && coder.hit && codeHitWait <= 0) { codeHitWait = 1; coder.hit(what); } }
  // Robots are solid to each other: two that overlap are pushed apart and lose speed, so shoving is slow work.
  function collideRobots() {
    const min = HALF * 2.1;
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d >= min || d < 1e-6) continue;
      const nx = dx / d, nz = dz / d, push = (min - d) / 2;
      if (a === S) S.bonk = Math.max(S.bonk || 0, Math.hypot(S.vx, S.vy) * 0.9);
      a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
      a.vx *= 0.92; a.vy *= 0.92; b.vx *= 0.92; b.vy *= 0.92;
    }
  }
  function pushOffRails(o, rad) {
    for (const sz of [-1, 1]) {
      const cx = clamp(o.x, -RAIL_X, RAIL_X), dx = o.x - cx, dz = o.z - sz * RAIL_Z, d = Math.hypot(dx, dz);
      if (d < rad) {
        if (d < 1e-6) { o.z = sz * RAIL_Z + Math.sign(o.z - sz * RAIL_Z || 1) * rad; continue; }
        o.x = cx + (dx / d) * rad; o.z = sz * RAIL_Z + (dz / d) * rad;
        if (o.vx !== undefined) { o.vx *= 0.8; o.vy *= 0.8; }
      }
    }
  }

  // Aim help, like the Unity game: if the back of the robot points roughly at our raised CELL, the launcher
  // corrects the direction and picks the speed that lands it. Off, the flywheel speed slider decides.
  function shotFor(x, z, th, hive = hives.red, assist = S.assist && !coder) {
    const fx = Math.sin(th), fz = Math.cos(th), rx = -Math.cos(th), rz = Math.sin(th), L = LAUNCH_AT;
    const ex = new THREE.Vector3(x + rx * L.x + fx * L.z, L.y, z + rz * L.x + fz * L.z);
    let v = ballSpeed(), dx = -fx, dz = -fz, assisted = false;
    if (assist) {
      const { c, n } = hive.cellAt;
      const tx = c.x - n.x * 0.12 - ex.x, ty = c.y - n.y * 0.12 - ex.y, tz = c.z - n.z * 0.12 - ex.z, d = Math.hypot(tx, tz);
      const cos = (-fx * tx - fz * tz) / Math.max(d, 1e-6);
      if (cos > Math.cos(THREE.MathUtils.degToRad(28)) && !hive.tipping) {
        const denom = 2 * Math.cos(LAUNCH_ANG) ** 2 * (d * Math.tan(LAUNCH_ANG) - ty);
        if (denom > 0) { v = clamp(Math.sqrt((G * d * d) / denom), 2, 9); dx = tx / d; dz = tz / d; assisted = true; }
      }
    }
    return { ex, v, dx, dz, assisted };
  }
  function launch(auto, raw) {
    // raw: fed by the player's own code, so no aim help. The ball leaves at whatever speed the wheel has.
    if (!S.unlimited && S.held <= 0) { if (!auto && !raw) say('Drive the front rollers into the foot of a FLOWER tower or over a loose ball.'); return; }
    if (S.cooldown > 0) return;
    const kind = S.unlimited ? 'pollen' : S.load[0];
    const [fx, fz] = fwd(), [rx, rz] = right();
    const sh = shotFor(S.x, S.z, S.th, hives.red, raw ? false : S.assist || !!auto);
    if (sh.assisted) S.rpm = (sh.v / (0.5 * Math.PI * FLY_D)) * 60;
    const b = addBall(kind, sh.ex.x, sh.ex.y, sh.ex.z, 'air', S.unlimited);
    if (!b) return;
    const hzv = sh.v * Math.cos(LAUNCH_ANG);
    // The StarterBot throws over its back, away from the intake.
    b.v.set(sh.dx * hzv + (fx * S.vy + rx * S.vx), sh.v * Math.sin(LAUNCH_ANG), sh.dz * hzv + (fz * S.vy + rz * S.vx));
    b.v.x += (Math.random() - 0.5) * 0.1; b.v.z += (Math.random() - 0.5) * 0.1;
    b.moved = true; b.by = 'you'; b.shot = 'red';
    if (!S.unlimited) { S.load.shift(); S.held = S.load.length; }
    S.shots++;
    S.rpm *= 0.86; // the ball takes energy out of the wheel
    S.cooldown = 0.3;
    hud();
    return true;
  }

  function take(b, o = S) {
    const fromTower = b.st === 'flower';
    if (fromTower) {
      // The rest of the stack drops down one slot.
      for (const q2 of balls) if (q2.st === 'flower' && q2.fl === b.fl && q2.slot > b.slot) q2.slot--;
    }
    b.st = fromTower ? 'feeding' : 'off'; b.feeder = fromTower ? o : null; b.feedTime = 0;
    colorDirty = true;
    o.load.push(b.kind); o.held++;
    if (o !== S) return;
    hud();
  }

  function stepBalls(dt) {
    for (const o of live) { const sn = Math.sin(o.th), cs = Math.cos(o.th); o.fx = sn; o.fz = cs; o.rx = -cs; o.rz = sn; o.rvx = sn * o.vy - cs * o.vx; o.rvz = cs * o.vy + sn * o.vx; }
    for (const b of balls) {
      if (b.st === 'off' || b.st === 'cell') continue;
      if (b.st === 'feeding') {
        const o = b.feeder;
        b.feedTime += dt;
        const t = Math.min(1, dt / Math.max(dt, 0.18 - b.feedTime));
        b.p.x += (o.x + o.fx * (HALF - 0.065) - b.p.x) * t;
        b.p.z += (o.z + o.fz * (HALF - 0.065) - b.p.z) * t;
        b.p.y += (0.055 - b.p.y) * t;
        if (b.feedTime >= 0.18) { b.st = 'off'; b.feeder = null; }
        continue;
      }
      if (b.st === 'flower') {
        const y = slotY(b.slot);
        if (b.p.y > y) b.p.y = Math.max(y, b.p.y - dt * 1.2);
        // the bottom one can be picked up through the opening at the foot of the FLOWER
        if (b.slot === 0 && b.p.y <= y + 0.004 && !balls.some(q => q.st === 'feeding' && q.fl === b.fl)) for (const o of live) {
          if (!o.intake || o.held >= HOLD || (o === S && S.parts)) continue;
          const ax = FLOWERS[b.fl], onZ = Math.abs(ax.z) > Math.abs(ax.x);
          const nx = onZ ? 0 : Math.sign(ax.x), nz = onZ ? Math.sign(ax.z) : 0;
          if (o.fx * nx + o.fz * nz < 0.32) continue;
          // Check the full width of the rollers against the field-facing opening, including angled approaches.
          const dx = ax.x - nx * FLOWER.retrievalDepthIn * IN * 0.5 - o.x;
          const dz = ax.z - nz * FLOWER.retrievalDepthIn * IN * 0.5 - o.z;
          const across = dx * o.rx + dz * o.rz, forward = dx * o.fx + dz * o.fz;
          if (Math.abs(across) <= 0.19 + b.r && forward > HALF - 0.11 && forward <= HALF + 0.13) { take(b, o); break; }
        }
        continue;
      }
      b.v.y -= G * dt;
      b.p.addScaledVector(b.v, dt);
      if (b.p.y < b.r) {
        b.p.y = b.r;
        if (b.v.y < -0.6) { b.v.y *= -0.45; b.v.x *= 0.8; b.v.z *= 0.8; } else b.v.y = 0;
        const roll = Math.exp(-dt * 1.6);
        b.v.x *= roll; b.v.z *= roll;
        if (b.st === 'air' && Math.abs(b.v.y) < 0.05) b.st = 'floor';
      }
      // perimeter walls (balls that clear the wall bounce back in, so none are lost)
      if (b.p.x > WALL - b.r) { b.p.x = WALL - b.r; b.v.x = -Math.abs(b.v.x) * 0.45; }
      if (b.p.x < -WALL + b.r) { b.p.x = -WALL + b.r; b.v.x = Math.abs(b.v.x) * 0.45; }
      if (b.p.z > WALL - b.r) { b.p.z = WALL - b.r; b.v.z = -Math.abs(b.v.z) * 0.45; }
      if (b.p.z < -WALL + b.r) { b.p.z = -WALL + b.r; b.v.z = Math.abs(b.v.z) * 0.45; }
      // FLOWER tubes: loose balls bounce off the outside above the opening at the foot
      for (const ax of FLOWERS) {
        const dx = b.p.x - ax.x, dz = b.p.z - ax.z, d = Math.hypot(dx, dz), need = 0.058 + b.r;
        if (d < need && d > 1e-6 && b.p.y > FLOWER_OPEN && b.p.y < FLOWER_TOP) {
          b.p.x = ax.x + (dx / d) * need; b.p.z = ax.z + (dz / d) * need;
          const rel = (b.v.x * dx + b.v.z * dz) / d;
          if (rel < 0) { b.v.x -= (dx / d) * rel * 1.4; b.v.z -= (dz / d) * rel * 1.4; }
        }
      }
      // a raised HIVE CELL: a ball coming down into the opening stays in (MatchSim rule)
      for (const h of Object.values(hives)) {
        if (h.tipping) continue;
        const { c, n, up, right: rt } = h.cellAt;
        const qx = b.p.x - c.x, qy = b.p.y - c.y, qz = b.p.z - c.z;
        const across = Math.abs(qx * rt.x + qy * rt.y + qz * rt.z), along = qx * n.x + qy * n.y + qz * n.z, height = qx * up.x + qy * up.y + qz * up.z;
        if (b.v.dot(n) < 0 && across < 10 * IN - b.r * 0.5 && Math.abs(height) < 7 * IN && along < 0.02 && along > -12 * IN) {
          b.st = 'cell'; b.cell = h.alliance; b.v.set(0, 0, 0);
          const dd = 0.1 + Math.random() * 0.16, ss = (Math.random() - 0.5) * 0.36;
          b.p.set(c.x - n.x * dd - up.x * 0.1 + rt.x * ss, c.y - n.y * dd - up.y * 0.1 + rt.y * ss, c.z - n.z * dd - up.z * 0.1 + rt.z * ss);
          h.mass += b.m; h.cellBalls++;
          hud();
          break;
        }
      }
      if (b.st === 'cell') continue;
      // robot
      if (b.p.y < 0.34) for (const o of live) {
        const qx = b.p.x - o.x, qz = b.p.z - o.z, lx = qx * o.rx + qz * o.rz, lz = qx * o.fx + qz * o.fz, lim = HALF + b.r;
        if (Math.abs(lx) >= lim || Math.abs(lz) >= lim) continue;
        // The computer-driven robots only collect what their alliance can use: POLLEN and their own colour of NECTAR.
        if (o.intake && o.held < HOLD && !(o === S && S.parts) && lz > HALF - 0.06 && Math.abs(lx) < 0.16 && b.p.y < 0.2 && (o === S || b.kind === 'pollen' || b.kind === o.alliance)) { take(b, o); break; }
        const px = lim - Math.abs(lx), pz = lim - Math.abs(lz);
        let nx, nz, d;
        if (px < pz) { nx = o.rx * Math.sign(lx); nz = o.rz * Math.sign(lx); d = px; } else { nx = o.fx * Math.sign(lz); nz = o.fz * Math.sign(lz); d = pz; }
        b.p.x += nx * d; b.p.z += nz * d;
        const rel = (b.v.x - o.rvx) * nx + (b.v.z - o.rvz) * nz;
        if (rel < 0) { b.v.x -= rel * nx * 1.3; b.v.z -= rel * nz * 1.3; }
        b.moved = true; if (b.st === 'floor' && b.p.y > b.r + 0.002) b.st = 'air';
      }
    }
    // ball to ball
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i]; if (a.st !== 'floor' && a.st !== 'air') continue;
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j]; if (b.st !== 'floor' && b.st !== 'air') continue;
        const dx = b.p.x - a.p.x, dy = b.p.y - a.p.y, dz = b.p.z - a.p.z, d2 = dx * dx + dy * dy + dz * dz, rr = a.r + b.r;
        if (d2 >= rr * rr || d2 < 1e-10) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, push = (rr - d) / 2;
        a.p.x -= nx * push; a.p.y -= ny * push; a.p.z -= nz * push;
        b.p.x += nx * push; b.p.y += ny * push; b.p.z += nz * push;
        const rel = (b.v.x - a.v.x) * nx + (b.v.y - a.v.y) * ny + (b.v.z - a.v.z) * nz;
        if (rel < 0) { const k = -rel * 0.8, ka = k * b.m / (a.m + b.m) * 2, kb = k * a.m / (a.m + b.m) * 2; a.v.x -= nx * ka; a.v.y -= ny * ka; a.v.z -= nz * ka; b.v.x += nx * kb; b.v.y += ny * kb; b.v.z += nz * kb; a.moved = b.moved = true; }
      }
    }
    for (const h of Object.values(hives)) stepHive(h, dt);
  }
  // GARDEN: POLLEN that has been moved and now sits in our corner strip, 1 point each.
  // The blue alliance's side of the field is ours turned half a turn, so its tests flip the sign of x and z.
  const side = (a) => (a === 'red' ? 1 : -1);
  const inGarden = (b, a) => b.kind === 'pollen' && b.st === 'floor' && b.moved && b.p.x * side(a) > 70 * IN - 0.01 && b.p.z * side(a) > 49 * IN;
  function countGarden(a = 'red') {
    let n = 0;
    for (const b of balls) if (inGarden(b, a)) n++;
    return n;
  }
  const inZone = (o = S) => { const k = side(o.alliance), x = o.x * k, z = o.z * k; return x + HALF > ZONE.x0 && x - HALF < ZONE.x1 && z + HALF > ZONE.z0; };
  const touchingWall = (o) => Math.abs(o.x) > WALL - HALF - 0.03 || Math.abs(o.z) > WALL - backOf(o) - 0.03;
  // An alliance's score, the way the Unity match counts it: HIVE TIPS, balls in the raised CELL right now, POLLEN
  // in the GARDEN, and for each of its robots LEAVE and PARK in autonomous and PARK at the end.
  function breakdown(a) {
    const h = hives[a], r = { tips: h.tips, cell: h.cellBalls, garden: S.garden[a], leave: 0, apark: 0, park: 0 };
    for (const o of live) if (o.alliance === a) { if (o.leave) r.leave++; if (o.autoPark) r.apark++; if (o.telePark) r.park++; }
    r.total = r.tips * POINTS.tip + r.cell * POINTS.cell + r.garden * POINTS.garden + r.leave * POINTS.leave + (r.apark + r.park) * POINTS.park;
    return r;
  }
  const total = () => breakdown('red').total;

  function stepFly(dt) {
    const target = S.flyOn ? S.rpmTarget : 0;
    if (coder) {
      // A program's launcher: the motor's velocity control asks for full power until it is close, so the wheel
      // climbs as fast as the bare 6000 rpm motor can push it (about 0.8 s from rest to 1,100 ticks/s, an
      // estimate for the StarterBot flywheel), then holds speed.
      const up = ((5700 - S.rpm) / 1.5) * dt, down = ((S.rpm + 5700) / 1.5) * dt, want = (target - S.rpm) * (1 - Math.exp(-dt / 0.06));
      S.rpm += clamp(want, -down, up);
    } else S.rpm += (target - S.rpm) * (1 - Math.exp(-dt / 0.4)); // about 0.4 s to get back to speed
    S.cooldown = Math.max(0, S.cooldown - dt);
  }

  // ---------------------------------------------------------------- Arc preview
  const ARC_N = 60;
  const arcGeo = new THREE.BufferGeometry();
  arcGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC_N * 3), 3));
  const arcLine = new THREE.Line(arcGeo, new THREE.LineDashedMaterial({ color: '#E8F542', dashSize: 0.05, gapSize: 0.04, transparent: true, opacity: 0.9, depthTest: false }));
  arcLine.renderOrder = 5;
  arcLine.frustumCulled = false;
  scene.add(arcLine);
  function updateArc() {
    arcLine.visible = S.arc && !S.parts;
    if (!arcLine.visible) return;
    const pos = arcGeo.attributes.position.array;
    const sh = shotFor(S.x, S.z, S.th);
    const x = sh.ex.x, y = sh.ex.y, z = sh.ex.z, v = sh.assisted ? sh.v : ballSpeed(), h = v * Math.cos(LAUNCH_ANG);
    const vx = sh.dx * h, vy0 = v * Math.sin(LAUNCH_ANG), vz = sh.dz * h;
    const T = Math.max(0.2, (vy0 + Math.sqrt(vy0 * vy0 + 2 * G * y)) / G);
    arcLine.material.color.set(sh.assisted ? '#E8F542' : '#ffffff');
    let n = 0;
    for (let i = 0; i < ARC_N; i++) {
      const t = (i / (ARC_N - 1)) * T;
      pos[n++] = x + vx * t; pos[n++] = Math.max(0, y + vy0 * t - 0.5 * G * t * t); pos[n++] = z + vz * t;
    }
    arcGeo.attributes.position.needsUpdate = true;
    arcLine.computeLineDistances();
  }

  // ---------------------------------------------------------------- Camera
  // Driver and Top never move, so "up on the stick" always means the same direction on screen.
  // Follow sits behind the robot and turns with it, a little softened so it does not swing.
  const orbit = new OrbitControls(camera, canvas);
  orbit.enabled = false;
  orbit.enableDamping = true;
  orbit.minDistance = 0.25; orbit.maxDistance = 4;
  orbit.maxPolarAngle = Math.PI * 0.49;
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tmp = new THREE.Vector3();
  let camInit = false, camHead = 0;
  let dbgCam = null;   // tests: a camera fixed to the robot, to look at its parts up close
  function camGoal(out, look, dt) {
    if (S.cam === 'driver') { if (coarse) { out.set(0, 2.9, F + 1.9); look.set(0, 0, 0.25); } else { out.set(0, 2.6, F + 1.85); look.set(0, 0.1, 0.2); } }
    else if (S.cam === 'top') { out.set(0, 6.3, 0.35); look.set(0, 0, 0); }
    else {
      const want = S.th + (S.flip ? Math.PI : 0);
      camHead += wrap(want - camHead) * (1 - Math.exp(-dt / 0.22));
      const fx = Math.sin(camHead), fz = Math.cos(camHead);
      out.set(S.x - fx * 1.35, 1.0, S.z - fz * 1.35); look.set(S.x + fx * 0.7, 0.35, S.z + fz * 0.7);
    }
  }
  let fly = null; // camera move between tour stops
  const tourTarget = new THREE.Vector3(), tourLocal = new THREE.Vector3(0, 0.15, 0);
  function updateCam(dt, now) {
    if (dbgCam) { const mw = (dbgCam.who ? bots[dbgCam.who - 1].g : robot).matrixWorld; camera.position.copy(dbgCam.p).applyMatrix4(mw); camera.lookAt(tmp.copy(dbgCam.t).applyMatrix4(mw)); return; }
    if (S.parts) {
      tourTarget.copy(tourLocal).applyMatrix4(robot.matrixWorld);
      if (fly) {
        const k = clamp((now - fly.start) / fly.ms, 0, 1), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        const toPos = fly.cam === 'driver' ? fly.p1 : tmp.copy(tourTarget).add(fly.off);
        camera.position.lerpVectors(fly.p0, toPos, e);
        orbit.target.lerpVectors(fly.t0, fly.cam === 'driver' ? fly.t1 : tourTarget, e);
        camera.lookAt(orbit.target);
        if (k >= 1) { fly = null; orbit.enabled = true; }
        return;
      }
      if (STOPS[S.stop].cam === 'driver') { orbit.update(); return; }
      // Keep looking at the stop while a demo moves the robot.
      camera.position.add(tmp.copy(tourTarget).sub(orbit.target));
      orbit.target.copy(tourTarget);
      orbit.update();
      return;
    }
    if (!camInit) { camHead = S.th + (S.flip ? Math.PI : 0); }
    camGoal(tmp, camLook, dt);
    if (!camInit) { camPos.copy(tmp); camInit = true; }
    camPos.lerp(tmp, 1 - Math.exp(-dt / (S.cam === 'follow' ? 0.12 : 0.3)));
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  }

  // ---------------------------------------------------------------- Tour the robot
  // Like a guided walk through a museum: a rail of sections at the top, one stop per explainer, and the
  // camera flies to the parts each stop is about. Click a dot or a part to jump; Back and Next walk in order.
  const STOPS = DIVES.map((d) => ({ key: d.key, name: d.name, level: d.level, chapters: d.tabs.length || d.chapters, ...(STOP_INFO[d.key] || {}) }));
  const levelName = Object.fromEntries(LEVELS.map(([id, n]) => [id, n]));
  $o('rail').innerHTML = LEVELS.map(([id, n], li) => {
    const idx = STOPS.map((st, i) => (st.level === id ? i : -1)).filter((i) => i >= 0);
    return `<div class="tour-sec" data-sec="${id}"><button type="button" class="tour-sec-name" data-stop="${idx[0]}"><span class="n">${li + 1}</span>${esc(n)}</button>
      <div class="tour-dots">${idx.map((i) => `<button type="button" data-stop="${i}" aria-label="${esc(STOPS[i].name)}" title="${esc(STOPS[i].name)}"></button>`).join('')}</div></div>`;
  }).join('');
  const raycaster = new THREE.Raycaster();
  raycaster.firstHitOnly = true;
  const ndc = new THREE.Vector2();
  const selMat = new THREE.MeshStandardMaterial({ color: '#E8F542', emissive: '#E8F542', emissiveIntensity: 0.3, roughness: 0.42 });
  const partName = (m) => (partsData && partsData.parts[m.userData.partId] ? partsData.parts[m.userData.partId][2] : '');
  let picked = null;
  function light(names, id) {
    const set = new Set(names);
    for (const m of meshes) m.material = (id ? m.userData.partId === id : set.has(partName(m))) ? selMat : m.userData.mat;
  }
  function goStop(i, pickedId = null) {
    if (!S.parts) return;
    i = (i + STOPS.length) % STOPS.length;
    S.stop = i;
    const st = STOPS[i];
    picked = pickedId;
    // Light up the parts and find their middle, in the robot's own frame, so the camera can follow a demo.
    robot.updateMatrixWorld(true);
    const box = new THREE.Box3();
    if (model) {
      light(st.parts || [], pickedId);
      for (const m of meshes) if (m.material === selMat) box.expandByObject(m);
    }
    const inv = new THREE.Matrix4().copy(robot.matrixWorld).invert();
    let rad = 0.42;
    if (!box.isEmpty()) { const sph = box.getBoundingSphere(new THREE.Sphere()); tourLocal.copy(sph.center).applyMatrix4(inv); rad = clamp(sph.radius, 0.08, 0.45); }
    else tourLocal.set(0, 0.15, 0.03);
    // Where the camera sits: along the stop's view direction, turned with the robot, far enough to fit.
    const v = new THREE.Vector3(...(st.view || [0.8, 0.7, 0.9])).normalize();
    const dist = clamp(rad / Math.sin(THREE.MathUtils.degToRad(camera.fov) / 2) * 1.25, 0.45, 2.6);
    const off = v.multiplyScalar(dist).applyAxisAngle(new THREE.Vector3(0, 1, 0), S.th);
    orbit.enabled = false;
    fly = { start: performance.now(), ms: 1100, p0: camera.position.clone(), t0: orbit.target.clone(), off, cam: st.cam,
      p1: new THREE.Vector3(0, 1.7, F + 1.05), t1: new THREE.Vector3(S.x * 0.5, 0, S.z * 0.5) };
    // The card
    $o('tKick').textContent = levelName[st.level] || '';
    $o('tStep').textContent = `${i + 1} / ${STOPS.length}`;
    $o('tTitle').textContent = st.name;
    $o('tSay').textContent = st.say || '';
    const next = STOPS[(i + 1) % STOPS.length];
    $o('tNext').textContent = next.name;
    const ch = pickedId && partsData ? chapterFor({ name: partsData.parts[pickedId][2] }) : null;
    $o('tDeep').textContent = ch ? `How the ${partsData.parts[pickedId][2].toLowerCase()} works` : `Go deeper: ${st.chapters} chapters`;
    $a('deeper').dataset.ch = ch ? ch.join(':') : st.key;
    const tp = $o('tPart');
    if (pickedId && partsData) {
      const [sku, , n] = partsData.parts[pickedId];
      const same = Object.values(partsData.parts).filter((q) => q[0] === sku).length;
      tp.innerHTML = `<b>${esc(n)}</b> &middot; goBILDA ${esc(sku)}${same > 1 ? ` &middot; ${same} on this robot` : ''}<br>${esc(partsData.notes[n] || '')}`;
      tp.hidden = false;
    } else tp.hidden = true;
    host.querySelectorAll('[data-stop]').forEach((b) => b.toggleAttribute('aria-current', +b.dataset.stop === i && !b.classList.contains('tour-sec-name')));
    host.querySelectorAll('.tour-sec').forEach((sec) => sec.classList.toggle('is-on', sec.dataset.sec === st.level));
    // A short demo on the robot for some stops.
    S.auto = null; $o('tLive').hidden = true;
    if (st.act) setTimeout(() => { if (S.parts && S.stop === i) startAuto(st.act); }, 900);
  }
  function deeper() { const id = $a('deeper').dataset.ch; if (id) onDive(id); }
  function setParts(on) {
    if (on === S.parts) return;
    S.parts = on;
    $a('parts').setAttribute('aria-pressed', String(on));
    $a('parts').lastChild.textContent = on ? 'Back to driving' : 'Tour the robot';
    $o('rail').hidden = !on; $o('tour').hidden = !on;
    keys.clear(); S.auto = null; hideGoto();
    if (on && lite && !model && driveModel) {
      loadGlbGz('/hub/play/model/lite.glb.gz.bin').then((gl) => {
        if (destroyed || model) return;
        const keep = wheelPivots;
        model = copyRobot({ gltf: gl, base: null });
        tourWheels = wheelPivots; wheelPivots = keep;
        model.visible = S.parts; driveModel.visible = !S.parts;
        bodyContents.add(model);
        warmBoxes();
        if (S.parts) goStop(S.stop);
      }).catch(() => {});
    }
    if (lite && model && driveModel) { model.visible = on; driveModel.visible = !on; }
    if (on) {
      orbit.target.copy(camLook);
      goStop(S.stop);
    } else {
      fly = null; orbit.enabled = false;
      for (const m of meshes) m.material = m.userData.mat;
      camInit = false;
      say('');
    }
    mouth.visible = !on && S.intake;
    stage.classList.toggle('is-parts', on);
  }

  // ---------------------------------------------------------------- Demos and click-to-drive
  // Small autonomous routines: the same kind of code a team writes for the first 30 seconds of a match.
  function startAuto(type) {
    const a = { type, t: 0 };
    if (type === 'turn') a.target = S.th - Math.PI / 2;
    if (type === 'spin') a.target = S.th + Math.PI;
    if (type === 'auto') a.path = [[S.x, S.z - 0.9], [S.x + 0.7, S.z - 0.9], [S.x, S.z]];
    S.auto = a;
  }
  function autoInput(dt) {
    const a = S.auto;
    if (!a) return null;
    a.t += dt;
    const live = (t) => { const el = $o('tLive'); if (S.parts) { el.hidden = false; el.innerHTML = t; } };
    const turnTo = (target, kp, max) => { const err = wrap(target - S.th); return { err, r: clamp(-err * kp, -max, max) }; };
    if (a.type === 'strafe') {
      if (a.t > 4) { S.auto = null; return null; }
      const x = Math.sin(a.t * Math.PI / 2) * 0.55;
      const w = mecanum(0, x, 0);
      live(`Front left ${Math.round(w[0] * 100)}% &middot; front right ${Math.round(w[1] * 100)}%<br>Back left ${Math.round(w[2] * 100)}% &middot; back right ${Math.round(w[3] * 100)}%`);
      return { x, y: 0, r: 0 };
    }
    if (a.type === 'turn' || a.type === 'spin') {
      const { err, r } = turnTo(a.target, 1.8, 0.75);
      live(a.type === 'turn'
        ? `Gap to 90&deg;: <b>${Math.abs(Math.round(THREE.MathUtils.radToDeg(err)))}&deg;</b> &middot; turn power: <b>${Math.round(Math.abs(r) * 100)}%</b>`
        : `Heading from the gyro: <b>${Math.round(((THREE.MathUtils.radToDeg(-S.th) % 360) + 360) % 360)}&deg;</b> &middot; wheel turns counted: <b>${(Math.abs(S.th - a.target + Math.PI) * 0.226 / (Math.PI * 0.104)).toFixed(1)}</b>`);
      if ((Math.abs(err) < 0.008 && Math.abs(S.w) < 0.05) || a.t > 7) { S.auto = null; }
      return { x: 0, y: 0, r };
    }
    if (a.type === 'shoot') {
      if (S.held === 0) { S.load.push('pollen'); S.held = 1; hud(); }
      const c = hives.red.cellAt.c;
      const target = Math.atan2(S.x - c.x, S.z - c.z); // face away from the HIVE: the launcher throws over the back
      const { err, r } = turnTo(target, 2.2, 0.8);
      live(`Wheel speed: <b>${Math.round(S.rpm).toLocaleString()} rpm</b> &middot; ball leaves at <b>${ballSpeed().toFixed(1)} m/s</b>`);
      if (Math.abs(err) < 0.03 || a.t > 4) { launch(); S.auto = null; }
      return { x: 0, y: 0, r };
    }
    if (a.type === 'tower') {
      const axis = FLOWERS[a.fi], lane = flowerLane(a.fi);
      const nx = lane.onZ ? 0 : Math.sign(axis.x), nz = lane.onZ ? Math.sign(axis.z) : 0;
      if (S.held >= HOLD || !S.intake || a.t > 14 || !balls.some(b => b.st === 'flower' && b.fl === a.fi)) {
        S.auto = null; hideGoto(); return null;
      }
      const turn = turnTo(Math.atan2(nx, nz), 2.2, 1);
      if (Math.hypot(S.x-lane.x,S.z-lane.z) < 0.11 && Math.abs(turn.err) < 0.18) a.lined = true;
      if (a.t >= a.replan) {
        const target = a.lined ? [axis.x - nx * HALF, axis.z - nz * HALF] : route(S,lane.x,lane.z);
        a.wx = target[0]; a.wz = target[1]; a.replan = a.t + 0.2;
      }
      const [x,z] = toLocal(a.wx,a.wz);
      return { x: clamp(x*2.2,-0.75,0.75), y: clamp(z*2.2,-0.75,0.75), r: turn.r };
    }
    if (a.type === 'goto' || a.type === 'auto') {
      const pt = a.type === 'goto' ? [a.x, a.z] : a.path[0];
      const [lx, lz] = toLocal(pt[0], pt[1]), d = Math.hypot(lx, lz);
      if (a.type === 'auto') live(`Step ${4 - a.path.length} of 3: drive to (${pt[0].toFixed(1)}, ${pt[1].toFixed(1)}) m &middot; <b>${d.toFixed(2)} m</b> to go`);
      if (d < 0.04 || a.t > 8) {
        if (a.type === 'auto' && a.path.length > 1 && a.t <= 8) { a.path.shift(); a.t = 0; return { x: 0, y: 0, r: 0 }; }
        S.auto = null; hideGoto(); return null;
      }
      const k = Math.min(1, d * 2.2) / Math.max(d, 1e-6) * 0.85;
      return { x: lx * k, y: lz * k, r: 0 };
    }
    return null;
  }
  // A ring on the floor where a click sent the robot.
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.16, 40), new THREE.MeshBasicMaterial({ color: '#E8F542', transparent: true, opacity: 0.9, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.visible = false;
  scene.add(ring);
  function hideGoto() { ring.visible = false; }
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hitPt = new THREE.Vector3();
  const towerTargets = FLOWERS.map(ax => [
    new THREE.Vector3(ax.x, 0, ax.z), new THREE.Vector3(ax.x, FLOWER_TOP, ax.z),
  ]);
  let downAt = null;
  canvas.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!downAt) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y), quick = performance.now() - downAt.t < 500;
    downAt = null;
    if (moved > 6 || !quick) return;
    const rc = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    if (model) {
      const hit = raycaster.intersectObject(model, true)[0];
      if (hit) {
        // Clicking a part, in the tour or while driving, jumps to the stop that explains it.
        const id = hit.object.userData.partId, info = partsData && partsData.parts[id];
        const ch = info ? chapterFor({ name: info[2] }) : null;
        const at = ch ? STOPS.findIndex((st) => st.key === ch[0]) : -1;
        if (!S.parts) setParts(true);
        goStop(at >= 0 ? at : S.stop, id);
        return;
      }
    }
    if (S.parts || !S.running || !hands() || coder) return;
    const tower = towerTargets.findIndex(([base,top]) => raycaster.ray.distanceSqToSegment(base,top) < 0.105 ** 2);
    if (tower !== -1) {
      if (S.held >= HOLD || !balls.some(b => b.st === 'flower' && b.fl === tower)) return;
      setIntake(true);
      S.auto = { type: 'tower', fi: tower, t: 0, replan: 0, lined: false };
      const lane = flowerLane(tower);
      ring.position.set(lane.x, 0.005, lane.z); ring.visible = true;
      return;
    }
    if (raycaster.ray.intersectPlane(floorPlane, hitPt) && Math.abs(hitPt.x) < WALL - HALF && Math.abs(hitPt.z) < WALL - HALF) {
      S.auto = { type: 'goto', x: hitPt.x, z: hitPt.z, t: 0 };
      ring.position.set(hitPt.x, 0.005, hitPt.z); ring.visible = true;
    }
  });

  // ---------------------------------------------------------------- HUD and messages
  let msgTimer = 0;
  function say(t, ms = 3200) {
    const m = $o('msg');
    m.textContent = t; m.classList.toggle('on', !!t);
    clearTimeout(msgTimer);
    if (t && ms) msgTimer = setTimeout(() => m.classList.remove('on'), ms);
  }
  const best = () => { try { return +localStorage.getItem(BEST_KEY) || 0; } catch (e) { return 0; } };
  function hud() {
    S.score = total();
    const match = S.mode === 'match', vs = match && S.tier !== 'solo';
    if (vs) { S.blue = breakdown('blue').total; $o('score').innerHTML = `<i class="pl-red">${S.score}</i><i class="pl-blue">${S.blue}</i>`; } else $o('score').textContent = S.score;
    $o('scoreCap').textContent = vs ? 'Red \u00b7 Blue' : 'Score';
    $o('held').textContent = S.unlimited ? '\u221e' : `${S.held}/${HOLD}`;
    $o('held').title = S.unlimited ? 'Unlimited balls' : S.held === HOLD ? 'Hopper full' : 'Balls in the hopper';
    $o('clockBox').hidden = !match;
    $o('clockCap').textContent = { pre: 'Match', count: 'Starting', auto: 'Autonomous', ready: 'Get ready', teleop: 'TeleOp', over: 'Final' }[S.phase] || 'Time';
    const c = Math.max(0, Math.ceil(S.phase === 'ready' || S.phase === 'count' ? S.trans : S.clock));
    // Before a match: a card that waits for Start. During autonomous: a bar that says so, counts down and offers a skip.
    $o('pre').hidden = !(match && S.phase === 'pre');
    const cnt = $o('count');
    cnt.hidden = !(match && S.phase === 'count');
    if (!cnt.hidden) cnt.textContent = String(Math.max(1, Math.ceil(S.trans)));
    const bar = match && S.running && (S.phase === 'auto' || S.phase === 'ready'), isAuto = S.phase === 'auto';
    $o('autoBar').hidden = !bar;
    stage.classList.toggle('is-auto', bar);
    if (bar) {
      const left = isAuto ? S.clock - (MATCH_S - AUTO_S) : S.trans;
      $o('autoBar').classList.toggle('is-ready', !isAuto);
      $o('autoTitle').textContent = isAuto ? 'Autonomous' : 'Get ready';
      $o('autoSub').textContent = isAuto ? (coder ? 'Your code is driving the robot. Hands off.' : 'The robot is driving itself. Hands off.') : 'Pick up your controller. You drive next.';
      $o('autoClock').textContent = `${Math.max(0, Math.ceil(left))} s`;
      $a('skipAuto').hidden = !isAuto;
      $o('autoFill').style.transform = `scaleX(${clamp((left - 1) / ((isAuto ? AUTO_S : TRANS_S) - 1), 0, 1)})`;
    }
    $o('clock').textContent = `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`;
    $a('tier').textContent = `Robots: ${S.tier === 'solo' ? 'none' : TIERS[S.tier].name}`;
    const b = best();
    $o('best').textContent = b ? `Best match on this device: ${b}` : '';
    venue.board({ mode: match ? 'match' : 'free', red: S.score, blue: vs ? S.blue : null, clock: $o('clock').textContent, phase: { pre: 'MATCH READY', count: 'STARTING', auto: 'AUTONOMOUS', ready: 'GET READY', teleop: 'TELEOP', over: 'FINAL' }[S.phase] || '' });
    opts.onHud && opts.onHud(S);
  }
  // A small live panel over the game: wheel powers, flywheel and how full our up CELL is.
  function setInfo(on) {
    S.info = on;
    $o('info').hidden = !on;
    $a('info').setAttribute('aria-pressed', String(on));
  }
  const pw = [...host.querySelectorAll('[data-pw]')];
  function updInfo() {
    if (!S.info) return;
    S.wheels.forEach((v, i) => { pw[i].style.width = `${Math.abs(v) * 50}%`; pw[i].style.left = v < 0 ? `${50 - Math.abs(v) * 50}%` : '50%'; pw[i].classList.toggle('neg', v < 0); });
    $o('piRpm').textContent = `${Math.round(S.rpm).toLocaleString()} rpm`;
    $o('piV').textContent = `${ballSpeed().toFixed(1)} m/s`;
    const h = hives.red;
    $o('piHive').textContent = h.tipping ? 'tipping!' : `${Math.round((h.mass + h.staged * NECTAR_M) * 1000)} / 195 g`;
  }

  // ---------------------------------------------------------------- Robot brains
  // One policy for every computer-driven robot, and for our own robot during autonomous: collect a volley,
  // drive to a spot in front of the raised CELL, turn the launcher to it, fire, repeat; park when it is time.
  // Ten decisions a second pick the job and the route; every physics step turns that into stick values.
  function makeAi(tier) {
    return { k: TIERS[tier] || TIERS.medium, mode: '', target: null, avoid: null, think: Math.random() * 0.1, wait: 0, retarget: 0, fireT: 0.5, frozen: false,
      checkT: 1.5, cx: 0, cz: 0, cth: 0, backout: 0, spin: 0.9, since: 0, standA: 0, standD: 1, pickStand: true, standUp: '', gx: 0, gz: 0, wx: 0, wz: 0,
      seed: Math.floor(Math.random() * 1e6), bx: 0, bz: 0, inp: { x: 0, y: 0, r: 0, robot: true, k: 1 } };
  }
  // Finding a way: the HIVE's two foot rails are the only solid things on the floor, and a robot can drive
  // between them, under the arm. A straight line is used when it is clear; otherwise a small grid search
  // (every 16 cm) finds the way round or through, and the robot heads for the furthest point it can see.
  const KEEP = HALF * 1.12;
  const railDist = (x, z) => { const cx = clamp(x, -RAIL_X, RAIL_X); return Math.min(Math.hypot(x - cx, z - RAIL_Z), Math.hypot(x - cx, z + RAIL_Z)); };
  // Which FLOWER a robot's middle would be too close to at this spot (-1 for none).
  function nearFlower(x, z, m = KEEP + 0.02) {
    for (let i = 0; i < FLOWER_BOX.length; i++) { const b = FLOWER_BOX[i]; if (x > b[0] - m && x < b[1] + m && z > b[2] - m && z < b[3] + m) return i; }
    return -1;
  }
  function clear(x0, z0, x1, z1) {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.06));
    const from = nearFlower(x0, z0), to = nearFlower(x1, z1);   // leaving one or heading into one is allowed
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      if (railDist(x, z) < KEEP + 0.02) return false;
      const f = nearFlower(x, z);
      if (f >= 0 && f !== from && f !== to) return false;
    }
    return true;
  }
  // Where to line up before driving the intake into a FLOWER: straight in front of it, a robot's length out.
  const flowerLane = (fi) => {
    const b = FLOWER_BOX[fi], onZ = Math.abs(FLOWERS[fi].z) > Math.abs(FLOWERS[fi].x), sw = Math.sign(onZ ? FLOWERS[fi].z : FLOWERS[fi].x);
    const al = onZ ? (b[0] + b[1]) / 2 : (b[2] + b[3]) / 2, out = sw * (WALL - FLOWER_DEEP - HALF - 0.24);
    return onZ ? { x: al, z: out, onZ } : { x: out, z: al, onZ };
  };
  const GN = 21, GS = 0.16, G0 = -1.6;
  const gFree = new Uint8Array(GN * GN), gCost = new Float32Array(GN * GN), gFrom = new Int16Array(GN * GN);
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) gFree[j * GN + i] = railDist(G0 + i * GS, G0 + j * GS) > KEEP + 0.05 && nearFlower(G0 + i * GS, G0 + j * GS, KEEP + 0.03) < 0 ? 1 : 0;
  function nearNode(x, z) {
    const ci = clamp(Math.round((x - G0) / GS), 0, GN - 1), cj = clamp(Math.round((z - G0) / GS), 0, GN - 1);
    let at = -1, bd = 1e9;
    for (let j = Math.max(0, cj - 3); j <= Math.min(GN - 1, cj + 3); j++) for (let i = Math.max(0, ci - 3); i <= Math.min(GN - 1, ci + 3); i++) {
      if (!gFree[j * GN + i]) continue;
      const d = Math.hypot(G0 + i * GS - x, G0 + j * GS - z);
      if (d < bd) { bd = d; at = j * GN + i; }
    }
    return at;
  }
  const way = [0, 0], queue = [];
  function route(o, gx, gz) {
    way[0] = gx; way[1] = gz;
    if (Math.hypot(gx - o.x, gz - o.z) < 0.45 || clear(o.x, o.z, gx, gz)) return way;
    const from = nearNode(o.x, o.z), to = nearNode(gx, gz);
    if (from < 0 || to < 0 || from === to) return way;
    // Costs spread out from the goal, so stepping to the cheaper neighbour from anywhere walks toward it.
    gCost.fill(1e9); gFrom.fill(-1); gCost[to] = 0; queue.length = 0; queue.push(to);
    for (let q2 = 0; q2 < queue.length; q2++) {
      const c = queue[q2], ci = c % GN, cj = (c - ci) / GN;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= GN || j >= GN || !gFree[j * GN + i]) continue;
        if (di && dj && (!gFree[cj * GN + i] || !gFree[j * GN + ci])) continue;   // no cutting a corner of a rail
        const nc = gCost[c] + (di && dj ? 1.414 : 1);
        if (nc < gCost[j * GN + i] - 1e-4) { gCost[j * GN + i] = nc; gFrom[j * GN + i] = c; queue.push(j * GN + i); }
      }
    }
    if (gFrom[from] < 0) return way;
    way[0] = G0 + (from % GN) * GS; way[1] = G0 + Math.floor(from / GN) * GS;
    for (let c = gFrom[from], n = 0; c >= 0 && n < 80; c = gFrom[c], n++) {
      const x = G0 + (c % GN) * GS, z = G0 + Math.floor(c / GN) * GS;
      if (clear(o.x, o.z, x, z)) { way[0] = x; way[1] = z; }
    }
    return way;
  }
  // A steady random number for one spot during a 3 s stretch, so a weaker robot picks a worse ball instead of dithering.
  function choiceNoise(x, z, seed) {
    let h = (Math.round(x * 20) * 73856093) ^ (Math.round(z * 20) * 19349663) ^ (Math.floor(S.t / 3) * 83492791) ^ (seed * 2654435761);
    h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function pickTarget(o) {
    const ai = o.ai, k = ai.k;
    const mate = live.find((r) => r !== o && r.alliance === o.alliance && r.ai && r.ai.mode === 'seek' && (r !== S || S.phase === 'auto'));
    let best = null, bc = 1e9;
    for (const b of balls) {
      const flower = b.st === 'flower' && b.slot === 0;
      if (!flower && b.st !== 'floor') continue;
      if (!flower) {
        if (b.kind !== 'pollen' && b.kind !== o.alliance) continue;
        if (inGarden(b, o.alliance)) continue;                                           // already scoring for us
      }
      // Time to get there, more if the way is round a rail or the ball lies right against one, plus this robot's own misjudgement.
      let c = (Math.hypot(b.p.x - o.x, b.p.z - o.z) + (clear(o.x, o.z, b.p.x, b.p.z) ? 0 : 0.9) + (railDist(b.p.x, b.p.z) < KEEP ? 0.8 : 0)) / k.speed + choiceNoise(b.p.x, b.p.z, ai.seed) * k.noise + (flower ? 0.4 : 0);
      if (b === ai.avoid) c += 8;
      if (mate && mate.ai.target === b) c += 3;
      if (c < bc) { bc = c; best = b; }
    }
    return best;
  }
  function standSpot(o) {
    const ai = o.ai, h = hives[o.alliance], { c, n } = h.cellAt;
    if (ai.pickStand || ai.standUp !== h.up) {
      ai.pickStand = false; ai.standUp = h.up;
      ai.standA = THREE.MathUtils.degToRad((Math.random() * 2 - 1) * ai.k.standAng);
      ai.standD = ai.k.stand[0] + Math.random() * (ai.k.stand[1] - ai.k.stand[0]);
    }
    const a = Math.atan2(n.x, n.z) + ai.standA, lim = WALL - HALF - 0.06;
    return [clamp(c.x + Math.sin(a) * ai.standD, -lim, lim), clamp(c.z + Math.cos(a) * ai.standD, -lim, lim)];
  }
  // Half in the LOADING ZONE but a hand's width off the wall, so autonomous earns both PARK and LEAVE.
  // Two robots share the zone: whoever is further along the wall takes the far end, so neither has to squeeze past.
  const parkSpot = (o) => {
    const k = side(o.alliance), mate = live.find((r) => r !== o && r.alliance === o.alliance);
    return [k * (mate && o.x * k < mate.x * k ? -47 : -27) * IN, k * 59.5 * IN];
  };
  function decide(o) {
    const ai = o.ai, k = ai.k;
    ai.frozen = k.hesitate > 0 && Math.random() < k.hesitate;
    const park = S.phase === 'auto' ? k.parksAuto && S.clock - (MATCH_S - AUTO_S) < 6.5 : k.parksEnd && S.clock < 9;
    let mode = ai.mode || 'seek';
    if (park) mode = 'park';
    else if (o.held === 0 || mode === 'park' || mode === 'idle') mode = 'seek';
    if (!park && o.held >= Math.min(k.volley, HOLD)) mode = 'shoot';
    if (mode === 'seek') {
      const t = ai.target, ok = t && (t.st === 'floor' || (t.st === 'flower' && t.slot === 0));
      if (ok && ai.since >= k.patience) { ai.avoid = t; ai.retarget = 0; }
      if (!ok || ai.retarget <= 0) {
        const nt = pickTarget(o);
        if (nt !== t) ai.since = 0;
        ai.target = nt; ai.retarget = 0.6;
      }
      if (!ai.target) mode = o.held > 0 ? 'shoot' : 'idle';
    }
    if (mode !== ai.mode) {
      ai.mode = mode; ai.wait = k.react; ai.pickStand = true;
    }
    let g = [o.x, o.z];
    if (mode === 'seek') {
      const t = ai.target, lim = WALL - HALF - 0.02;
      if (t.st === 'flower') {
        // Line up in front of the FLOWER first, then drive the intake straight into the opening at its foot.
        const lane = flowerLane(t.fl), off = lane.onZ ? Math.abs(o.x - lane.x) : Math.abs(o.z - lane.z);
        g = off > 0.09 ? [lane.x, lane.z] : [t.p.x, t.p.z];
      } else g = [clamp(t.p.x, -lim, lim), clamp(t.p.z, -lim, lim)];   // a ball on the wall is reached without ramming the wall
    } else if (mode === 'shoot') g = standSpot(o);
    else if (mode === 'park') g = parkSpot(o);
    else if (k.defends) { const { c, n } = hives[o.alliance === 'red' ? 'blue' : 'red'].cellAt; g = [clamp(c.x + Math.sign(n.x) * 1.0, -1.5, 1.5), c.z]; }   // nothing to collect: stand where the other alliance shoots from
    else g = [(o.id === 'opp1' ? -0.45 : 0.45) * side(o.alliance), 1.3 * side(o.alliance)];                                                                // or wait near its own wall, out of the way
    ai.gx = g[0]; ai.gz = g[1];
    const w = route(o, g[0], g[1]);
    ai.wx = w[0]; ai.wz = w[1];
  }
  function tryFire(o) {
    const ai = o.ai, k = ai.k, h = hives[o.alliance];
    if (k.tipSense) {
      // Count what is already on its way: once the CELL will tip, hold the rest for the other end.
      if (h.tipping) return;
      let fly = 0;
      for (const b of balls) if (b.st === 'air' && b.shot === o.alliance) fly += b.m;
      if (h.mass + h.staged * NECTAR_M + fly >= TIP_MASS) return;
    }
    ai.fireT = k.fire;
    if (o === S) { launch(true); return; }
    const sh = shotFor(o.x, o.z, o.th, h, true);
    if (!sh.assisted) return;
    const b = addBall(o.load[0] || 'pollen', sh.ex.x, sh.ex.y, sh.ex.z, 'air');
    if (!b) return;
    o.load.shift();
    o.held--;
    const yaw = THREE.MathUtils.degToRad(gauss() * k.yaw), v = sh.v * (1 + gauss() * k.spd), cs = Math.cos(yaw), sn = Math.sin(yaw), hz = v * Math.cos(LAUNCH_ANG);
    b.v.set((sh.dx * cs - sh.dz * sn) * hz, v * Math.sin(LAUNCH_ANG), (sh.dx * sn + sh.dz * cs) * hz);
    b.moved = true; b.by = o.id; b.shot = o.alliance;
  }
  function brain(o, dt) {
    const ai = o.ai, k = ai.k, inp = ai.inp;
    inp.x = inp.y = inp.r = 0; inp.k = k.speed / VMAX;
    ai.fireT -= dt; ai.checkT -= dt; ai.think -= dt; ai.wait -= dt;
    if (ai.backout > 0) {   // getting unstuck: slide off to one side for a moment (a mecanum robot can)
      ai.backout -= dt; inp.k = Math.max(inp.k, 0.5);
      inp.x = -ai.bx * Math.cos(o.th) + ai.bz * Math.sin(o.th); inp.y = ai.bx * Math.sin(o.th) + ai.bz * Math.cos(o.th);
      return inp;
    }
    if (ai.think <= 0) { ai.think = 0.1; ai.retarget -= 0.1; decide(o); }
    if (ai.mode === 'seek') ai.since += dt;
    if (ai.frozen || ai.wait > 0) return inp;
    const dg = Math.hypot(ai.gx - o.x, ai.gz - o.z);
    // Stuck watchdog: wanting to be somewhere else and not getting there. Back out, turn, and pick something else.
    if (ai.checkT <= 0) {
      const moved = Math.hypot(o.x - ai.cx, o.z - ai.cz) > 0.06 || Math.abs(wrap(o.th - ai.cth)) > 0.3;
      ai.checkT = 1.5; ai.cx = o.x; ai.cz = o.z; ai.cth = o.th;
      if (!moved && dg > 0.25) {
        const ux = (ai.gx - o.x) / dg, uz = (ai.gz - o.z) / dg, sg = Math.random() < 0.5 ? -1 : 1;
        ai.bx = -uz * sg * 0.85 - ux * 0.5; ai.bz = ux * sg * 0.85 - uz * 0.5; ai.backout = 0.9;
        if (ai.mode === 'seek') { ai.avoid = ai.target; ai.retarget = 0; }
        return inp;
      }
    }
    const wx = ai.wx - o.x, wz = ai.wz - o.z, dw = Math.hypot(wx, wz);
    if (dw < 0.15 && (ai.wx !== ai.gx || ai.wz !== ai.gz)) ai.think = 0;   // reached a corner of the route: plan the next leg now
    let ax = dw > 1e-6 ? wx / dw : 0, az = dw > 1e-6 ? wz / dw : 0;
    // Keep clear of the other robots: lean away, and a little sideways so two robots do not mirror each other.
    for (const r of live) {
      if (r === o) continue;
      const ex = o.x - r.x, ez = o.z - r.z, e = Math.hypot(ex, ez);
      if (e < 0.85 && e > 1e-6) { const q2 = ((0.85 - e) / 0.85) * 1.4; ax += (ex / e) * q2 - (ez / e) * q2 * 0.5; az += (ez / e) * q2 + (ex / e) * q2 * 0.5; }
    }
    const al = Math.hypot(ax, az) || 1;
    ax /= al; az /= al;
    let face = o.th, speed = 1;
    if (ai.mode === 'shoot') {
      const c = hives[o.alliance].cellAt.c;
      face = Math.atan2(o.x - c.x, o.z - c.z);            // the launcher is on the back
      speed = dg < 0.06 ? 0 : Math.min(1, dg * 2.5 + 0.12);
    } else if (ai.mode === 'seek') {
      if (dw > 0.05) face = Math.atan2(wx, wz);            // the intake is on the front
    } else {
      if (dg > 0.3) face = Math.atan2(wx, wz);
      speed = dg < 0.05 ? 0 : Math.min(1, dg * 2.5 + 0.12);
    }
    const err = wrap(face - o.th);
    inp.r = clamp(-err * 2.6, -1, 1);
    if (ai.mode === 'seek' && Math.abs(err) > 0.5) speed *= dw < 0.7 ? 0.1 : 0.5;   // line the intake up before closing in
    inp.x = (-ax * Math.cos(o.th) + az * Math.sin(o.th)) * speed;
    inp.y = (ax * Math.sin(o.th) + az * Math.cos(o.th)) * speed;
    if (ai.mode === 'shoot' && dg < 0.2 && Math.abs(err) < 0.06 && Math.hypot(o.vx, o.vy) < 0.3 && ai.fireT <= 0 && o.held > 0) tryFire(o);
    return inp;
  }

  // ---------------------------------------------------------------- The match
  // 30 s of autonomous (hands off: our robot runs its own routine), 8 s to pick up the controllers, 2:00 of TeleOp.
  const hands = () => S.mode !== 'match' || S.phase === 'teleop';   // does the driver have the robot right now?
  function setPhase(p) {
    S.phase = p; autoHold = false;
    if (lab) lab.phase(p);
    if (p === 'pre') {
      say('');
      requestAnimationFrame(() => { if (S.phase === 'pre' && !destroyed) $a('go').focus({ preventScroll: true }); });
    } else if (p === 'count') {
      S.trans = 3; S.lastSec = -1;
      stage.focus({ preventScroll: true }); stageActive = true;
    } else if (p === 'ready') {
      S.trans = TRANS_S; S.clock = MATCH_S - AUTO_S; S.auto = null;
      for (const o of live) { o.leave = !touchingWall(o); o.autoPark = inZone(o); }
    } else if (p === 'teleop') {
      fx.add('shout', { text: 'GO!' });
      stage.focus({ preventScroll: true }); stageActive = true;
    } else if (p === 'over') {
      for (const o of live) o.telePark = inZone(o);
      endMatch();
    }
    hud();
  }
  function stepMatch(dt) {
    S.t += dt;
    if (S.mode !== 'match' || !S.running || S.phase === 'over' || S.phase === 'idle' || S.phase === 'pre') return;
    if (S.phase === 'count') { S.trans -= dt; if (S.trans <= 0) setPhase('auto'); }
    else if (S.phase === 'ready') { S.trans -= dt; if (S.trans <= 0) setPhase('teleop'); }
    else {
      S.clock = Math.max(0, S.clock - dt);
      if (S.phase === 'auto') { if (S.clock <= MATCH_S - AUTO_S) setPhase('ready'); }
      else if (S.clock <= 0) setPhase('over');
    }
    const sec = Math.ceil(S.phase === 'ready' || S.phase === 'count' ? S.trans : S.clock);
    if (sec !== S.lastSec) { S.lastSec = sec; hud(); }
  }
  function endMatch() {
    S.garden.red = countGarden('red'); S.garden.blue = countGarden('blue');
    const r = breakdown('red'), b = breakdown('blue'), vs = S.tier !== 'solo';
    try { if (r.total > best()) localStorage.setItem(BEST_KEY, String(r.total)); } catch (e) { /* fine */ }
    const won = vs && r.total > b.total;
    $o('endKick').textContent = vs ? `Final score \u00b7 ${TIERS[S.tier].name} robots` : 'Final score';
    $o('endTitle').textContent = !vs ? `You scored ${r.total}` : won ? `Red wins, ${r.total} to ${b.total}` : r.total === b.total ? `A tie, ${r.total} each` : `Blue wins, ${b.total} to ${r.total}`;
    const rows = [['HIVE TIPS', 'tips', POINTS.tip], ['Balls in the raised CELL', 'cell', POINTS.cell], ['POLLEN in the GARDEN', 'garden', POINTS.garden], ['LEAVE in autonomous', 'leave', POINTS.leave], ['PARK in autonomous', 'apark', POINTS.park], ['PARK at the end', 'park', POINTS.park]];
    $o('endTable').innerHTML = `<div class="pe-row pe-head"><span></span><b class="pl-red">Red</b>${vs ? '<b class="pl-blue">Blue</b>' : ''}</div>`
      + rows.map(([name, key, pts]) => `<div class="pe-row"><span>${name} <small>${pts} each</small></span><b>${r[key] * pts}</b>${vs ? `<b>${b[key] * pts}</b>` : ''}</div>`).join('')
      + `<div class="pe-row pe-total"><span>Total</span><b class="pl-red">${r.total}</b>${vs ? `<b class="pl-blue">${b.total}</b>` : ''}</div>`;
    $o('end').hidden = false;
    say('');
    if (won || !vs) { fx.add('tip', { at: V(0, 1.2, 0) }); }
    hud();
  }
  // Pressing Match sets the field and waits: nothing moves until the player presses Start (or skips autonomous).
  function startMatch() {
    resetGame();
    setPhase('pre');
  }
  function beginMatch(skipAuto) {
    if (S.mode !== 'match' || S.phase !== 'pre') return;
    if (!skipAuto) { setPhase('count'); return; }
    setPhase('ready'); S.trans = 3;
    say('Autonomous skipped. Get ready to drive.', 3000);
    hud();
  }
  function setTier(t) {
    S.tier = TIER_ORDER.includes(t) ? t : 'easy';
    try { localStorage.setItem(TIER_KEY, S.tier); } catch (e) { /* fine */ }
    if (S.mode === 'match') startMatch(); else { hud(); say(S.tier === 'solo' ? 'Matches are now just you against the clock.' : `Matches now have ${TIERS[S.tier].name.toLowerCase()} robots: a partner with you and two against you.`); }
  }
  function setIntake(on) {
    S.intake = on;
    for (const k of ['intake', 'intake2']) { const b = $a(k); b.setAttribute('aria-pressed', String(on)); }
    $a('intake2').lastChild.textContent = on ? 'Rollers on' : 'Rollers off';
    $a('intake').textContent = on ? 'Rollers on' : 'Rollers off';
    mouth.visible = on;
  }
  function setFlip(on) {
    S.flip = on;
    $a('flip').textContent = on ? 'Launcher view' : 'Intake view';
    say(on ? 'Follow: looking the way the launcher shoots. Stick up backs the robot toward the HIVE.' : 'Follow: looking the way the intake faces.');
  }
  function setCam(c) {
    $a('flip').hidden = c !== 'follow';
    S.cam = c; camInit = S.cam === 'top' ? false : camInit;
    host.querySelectorAll('[data-cam]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.cam === c)));
    if (c === 'driver') say('Driver view: this is what you see standing at the field wall in a real match.');
  }
  // ---------------------------------------------------------------- Your code
  // What a program from the code panel can do to the robot: read where it is and how its wheels turn, set four
  // wheel speeds, spin the launcher, run the intake and feed a ball. Everything else stays the game's physics.
  const tagP = new THREE.Vector3(), tagN = new THREE.Vector3();
  let codeSaved = null;
  const codeBot = {
    pose: () => S, vel: () => S, wheelV: () => S.wheelV,
    vmax: VMAX,
    setWheels(a, brake) { coderWheels = a; coderBrake = brake || null; },
    setFlywheel(rpm) { S.rpmTarget = rpm; S.flyOn = rpm > 1; },
    rpm: () => S.rpm,
    setIntake(on) { if (on !== S.intake) setIntake(on); },
    feed() { return S.running && !S.parts ? !!launch(false, true) : false; },
    held: () => S.held,
    tags() {
      const out = [];
      for (const m of fo.tagMeshes) {
        m.getWorldPosition(tagP); m.getWorldDirection(tagN);
        out.push({ id: m.userData.tagId, x: tagP.x, y: tagP.y, z: tagP.z, nx: tagN.x, ny: tagN.y, nz: tagN.z });
      }
      return out;
    },
    telemetry(lines) { if (lab) lab.telemetry(lines); },
  };
  const codeApi = {
    bot: codeBot, start: START,
    pads: () => codePads,
    pose: () => ({ x: S.x, z: S.z, th: S.th }),
    mode: () => S.mode, phase: () => S.phase,
    say,
    /** A program takes the robot. step(dt) is called every physics step until end(). */
    begin(step, toStart, hit) {
      if (!codeSaved) codeSaved = { rpmTarget: S.rpmTarget, flyOn: S.flyOn, intake: S.intake };
      if (toStart && S.mode !== 'match') { S.x = START.x; S.z = START.z; S.th = START.th; S.vx = S.vy = S.w = 0; camInit = false; }
      S.auto = null; S.emote = null; hideGoto(); keys.clear();
      if (S.parts) setParts(false);
      S.rpmTarget = 0; S.flyOn = false; S.rpm = 0;
      coderWheels = null; coderBrake = null; coder = { step, hit };
      stage.classList.add('is-coding');
    },
    /** The auto tester: a clean field (staged FLOWERS, no loose balls), the robot standing still at a start pose
     * (x, z in metres, th in radians, game frame) holding `preload` balls, rollers off, and a fresh path line. */
    prepare({ x, z, th, preload = HOLD }) {
      resetGame();
      for (const b of balls) if (b.st === 'floor') b.st = 'off';
      colorDirty = true;
      S.x = x; S.z = z; S.th = th; S.vx = S.vy = S.w = 0; S.wheels = [0, 0, 0, 0]; S.wheelV = [0, 0, 0, 0];
      S.rpm = 0; S.rpmTarget = 0; S.flyOn = false; S.cooldown = 0;
      S.load = Array(Math.max(0, Math.min(HOLD, preload))).fill('pollen'); S.held = S.load.length;
      setIntake(false); camInit = false;
      trace.clear(); hud();
    },
    trace: { clear: () => trace.clear(), add: () => trace.add(S.x, S.z) },
    get held() { return S.held; },
    /** hold: the player's own autonomous ran in this match, so the robot waits where it stopped until TeleOp. */
    end(hold) {
      coder = null; coderWheels = null; keys.clear();
      autoHold = !!hold && S.mode === 'match' && S.phase === 'auto';
      if (codeSaved) { S.rpmTarget = codeSaved.rpmTarget; S.flyOn = codeSaved.flyOn; if (codeSaved.intake !== S.intake) setIntake(codeSaved.intake); codeSaved = null; }
      stage.classList.remove('is-coding');
    },
    focus() { stage.focus({ preventScroll: true }); stageActive = true; },
  };
  function openLab() {
    if (lab) { lab.toggle(); return; }
    if (labLoading) return;
    $a('code').classList.add('is-busy');
    labLoading = (opts.tester ? import('./code/tester.js').then((m) => { lab = m.mountTester(host, codeApi); lab.toggle(true); })
      : import('./code/lab.js').then((m) => { lab = m.mountLab(host, codeApi); lab.toggle(true); }))
      .catch((err) => { console.error(err); say('The code panel could not load. Check your connection and try again.'); labLoading = null; })
      .finally(() => $a('code').classList.remove('is-busy'));
  }
  function setMode(m) {
    S.mode = m;
    host.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === m)));
    if (m === 'match') startMatch(); else resetGame();
  }

  host.addEventListener('click', (e) => {
    const cam = e.target.closest('[data-cam]'); if (cam) { setCam(cam.dataset.cam); return; }
    const mode = e.target.closest('[data-mode]'); if (mode) { setMode(mode.dataset.mode); return; }
    const stopBtn = e.target.closest('[data-stop]'); if (stopBtn) { goStop(+stopBtn.dataset.stop); return; }
    const a = e.target.closest('[data-act]'); if (!a) return;
    const k = a.dataset.act;
    if (k === 'parts') setParts(!S.parts);
    else if (k === 'reset' || k === 'again') { if (S.mode === 'match') startMatch(); else resetGame(); }
    else if (k === 'go') beginMatch(false);
    else if (k === 'goTele') beginMatch(true);
    else if (k === 'freeDrive') setMode('free');
    else if (k === 'closeEnd') $o('end').hidden = true;
    else if (k === 'code') openLab();
    else if (k === 'tier') setTier(TIER_ORDER[(TIER_ORDER.indexOf(S.tier) + 1) % TIER_ORDER.length]);
    else if (k === 'skipAuto') { if (S.phase === 'auto') { setPhase('ready'); S.trans = 3; hud(); } }
    else if (k === 'shoot') { wantShot = true; }
    else if (k === 'emote') emote();
    else if (k === 'flipEmote') emote('flip');
    else if (k === 'unlimited') { S.unlimited = !S.unlimited; a.setAttribute('aria-pressed', String(S.unlimited)); hud(); }
    else if (k === 'flip') setFlip(!S.flip);
    else if (k === 'info') setInfo(!S.info);
    else if (k === 'intake' || k === 'intake2') setIntake(!S.intake);
    else if (k === 'deeper') deeper();
    else if (k === 'next') goStop(S.stop + 1);
    else if (k === 'prev') goStop(S.stop - 1);
    else if (k === 'full') {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (stage.requestFullscreen) stage.requestFullscreen().catch(() => stage.classList.toggle('is-max'));
      else stage.classList.toggle('is-max');
    }
  });

  // ---------------------------------------------------------------- Loop
  let raf = 0, last = 0, acc = 0, visible = true, onScreen = true, covered = false, slowFrames = 0, frames = 0, dprStep = 0;
  let gardenTick = 0, speedT = 0, bonkT = 0;
  const ZERO = { x: 0, y: 0, r: 0, slow: false, robot: true };
  const EXACT_STOP = { x: 0, y: 0, r: 0, robot: true, exact: true, wheels: [0, 0, 0, 0], brake: [true, true, true, true] };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), hidePos = new THREE.Vector3(0, -5, 0);
  // Emotes: 1 spin, 2 wiggle, 3 hop (d-pad left, right, down on a gamepad; the Emote button on a phone).
  const EMOTES = ['spin', 'wiggle', 'hop', 'flip'];
  let emoteNext = 0;
  function emote(type) {
    if (S.parts || !S.running || S.emote || !hands() || coder) return;
    type = type || EMOTES[emoteNext++ % EMOTES.length];
    S.emote = { type, t: 0, th0: S.th };
    if (type !== 'flip') { S.auto = null; hideGoto(); }
  }
  function emoteInput(dt) {
    const e = S.emote;
    if (!e) return null;
    e.t += dt;
    const dur = { spin: 1.25, wiggle: 1.0, hop: 0.9, flip: 1.0 }[e.type];
    if (e.t > dur) { S.emote = null; return null; }
    if (e.type === 'flip') return null; // the driver keeps control underneath the visual jump
    if (e.type === 'spin') return { x: 0, y: 0, r: 1, robot: true, boost: 4.2 };
    if (e.type === 'wiggle') return { x: Math.sin(e.t * 22) * 0.9, y: 0, r: Math.sin(e.t * 22 + 1) * 0.5, robot: true };
    return { x: 0, y: 0, r: 0, robot: true };
  }
  function input(pad) {
    let y = 0, x = 0, r = 0, slow = false;
    if (keys.has('KeyW') || keys.has('ArrowUp')) y += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) y -= 1;
    if (keys.has('KeyD')) x += 1;
    if (keys.has('KeyA')) x -= 1;
    if (keys.has('KeyE') || keys.has('ArrowRight')) r += 1;
    if (keys.has('KeyQ') || keys.has('ArrowLeft')) r -= 1;
    if (keys.has('ShiftLeft') || keys.has('ShiftRight')) slow = true;
    x += stick.move.x; y += stick.move.y; r += Math.sign(stick.turn.x) * stick.turn.x * stick.turn.x;
    let aim = keys.has('KeyF') || touchAim;
    if (pad) { x += pad.x; y += pad.y; r += pad.r; slow = slow || pad.slow; aim = aim || pad.aim; }
    // Aim: hold F, LT/X on a gamepad or the Aim button, and the robot turns its back (the launcher) to the
    // raised CELL of our HIVE while you keep driving. Turning by hand still wins.
    if (aim && Math.abs(r) < 0.1) {
      const c = hives.red.cellAt.c, err = wrap(Math.atan2(S.x - c.x, S.z - c.z) - S.th);
      r = clamp(-err * 2.4, -1, 1);
    }
    return { x: clamp(x, -1, 1), y: clamp(y, -1, 1), r: clamp(r, -1, 1), slow };
  }
  // One slice of game time: the match clock, then fixed 120 Hz steps of every robot and ball.
  function advance(dt, inp) {
    stepMatch(dt);
    const go = S.running && S.phase !== 'ready' && S.phase !== 'over' && S.phase !== 'pre' && S.phase !== 'count';   // robots may move
    acc += dt;
    while (acc >= 1 / 120) {
      if (coder) {
        // The program runs even while the robot may not move (the Driver Station's Init), but its wheels only turn when it may.
        coder.step(1 / 120);
        stepDrive(1 / 120, go && !S.parts && coder ? { x: 0, y: 0, r: 0, robot: true, exact: true, brake: coderBrake, wheels: coderWheels || [0, 0, 0, 0] } : EXACT_STOP);
      } else if (S.phase === 'auto' && S.mode === 'match') stepDrive(1 / 120, go && !S.parts && !autoHold ? brain(S, 1 / 120) : ZERO);
      else if (opts.tester) stepDrive(1 / 120, EXACT_STOP);   // the auto tester: only a program moves the robot
      else {
        const ei = emoteInput(1 / 120), ai = ei ? null : autoInput(1 / 120);
        if (ai) ai.robot = true;
        stepDrive(1 / 120, go ? ei || ai || inp : ZERO);
      }
      if (live.length > 1) {
        for (let i = 1; i < live.length; i++) stepDrive(1 / 120, go ? brain(live[i], 1 / 120) : ZERO, live[i]);
        collideRobots();
      }
      stepBalls(1 / 120); stepFly(1 / 120); acc -= 1 / 120;
    }
  }
  function frame(now) {
    raf = 0;
    if (!visible) return;
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    const pad = coder ? null : readPad();
    if (coder) codePads = padOverride || readFtcPads(keys, typing() || !stageActive ? null : { move: stick.move, turn: stick.turn, a: touchA, aim: touchAim });
    const mine = hands();
    let inp = S.parts || !S.running || !mine || coder ? ZERO : input(pad);
    // Touching the controls takes over from a click-to-drive move.
    if (S.auto && !S.parts && Math.abs(inp.x) + Math.abs(inp.y) + Math.abs(inp.r) > 0.1) { S.auto = null; hideGoto(); }
    if (wantShot && !S.parts && S.running && mine && !coder && !opts.tester) launch();
    wantShot = false;
    advance(dt, inp);
    // Driving effects, kept quiet: a few speed lines trailing behind the robot when it is really moving, and a
    // small bonk where it hits a wall. Nothing is drawn over the robot.
    speedT -= dt; bonkT -= dt;
    if (!S.parts) {
      const [fx2, fz2] = fwd(), [rx2, rz2] = right(), vx = fx2 * S.vy + rx2 * S.vx, vz = fz2 * S.vy + rz2 * S.vx, sp = Math.hypot(vx, vz), ux = vx / (sp || 1), uz = vz / (sp || 1);
      if (speedT <= 0 && sp > 1.1) {
        speedT = 0.09;
        fx.add('speed', { at: V(S.x - ux * 0.32, 0.1, S.z - uz * 0.32), to: V(S.x - ux * 0.8, 0.1, S.z - uz * 0.8) });
      }
      if (S.bonk > 0.8 && bonkT <= 0 && (hands() || coder)) { bonkT = 1.1; fx.add('bonk', { at: V(S.x + ux * 0.3, 0.16, S.z + uz * 0.3), to: V(S.x + ux * 0.8, 0.16, S.z + uz * 0.8) }); }
      S.bonk = 0;
    }
    const hop = S.emote && S.emote.type === 'hop' ? Math.abs(Math.sin((S.emote.t / 0.45) * Math.PI)) * 0.16 : 0;
    const flipT = S.emote?.type === 'flip' ? Math.min(S.emote.t, 1) : 0;
    const arc = Math.sin(Math.PI * flipT);
    bodyMotion.position.y = centerHeight + hop + 0.43 * arc * arc;
    bodyMotion.rotation.x = flipT ? -Math.PI * 2 * flipT * flipT * (3 - 2 * flipT)
      : hop ? Math.sin((S.emote.t / 0.45) * Math.PI * 2) * 0.08 : 0;
    robot.position.set(S.x, 0, S.z);
    robot.rotation.y = S.th;
    // Each wheel turns at its own speed, from the same four powers the mecanum math gives.
    for (let i = 0; i < 4; i++) { const w = wheelPivots[i]; if (w) w.rotation.x += (S.wheelV[i] * VMAX / 0.052) * dt; }
    for (let j = 1; j < live.length; j++) {
      const b = live[j];
      b.g.position.set(b.x, 0, b.z); b.g.rotation.y = b.th;
      for (let i = 0; i < 4; i++) { const w = b.piv[i]; if (w) w.rotation.x += (b.wheelV[i] * VMAX / 0.052) * dt; }
    }
    mouth.material.opacity = S.intake && S.held < HOLD ? 0.35 + 0.25 * Math.sin(now / 160) : 0.12;
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      sc.setScalar(b.r);
      m4.compose(b.st === 'off' ? hidePos : b.p, q, sc);
      ballMesh.setMatrixAt(i, m4);
      if (colorDirty) ballMesh.setColorAt(i, COL[b.kind]);
    }
    ballMesh.instanceMatrix.needsUpdate = true;
    if (colorDirty) { ballMesh.instanceColor.needsUpdate = true; colorDirty = false; }
    if (++gardenTick % 15 === 0 && S.phase !== 'over') { const g = countGarden('red'), g2 = live.length > 1 ? countGarden('blue') : 0; if (g !== S.garden.red || g2 !== S.garden.blue) { S.garden.red = g; S.garden.blue = g2; hud(); } }
    updateArc();
    updateCam(dt, now);
    renderer.render(scene, camera);
    fx.frame(dt);
    if (frames % 4 === 0) updInfo();
    if (lab && frames % 6 === 0) lab.frame();
    opts.onFrame && opts.onFrame(S);
    // Older laptops: drop the drawing resolution if frames are slow, keep the full robot.
    frames++; if (dt > 0.045) slowFrames++;
    if (frames >= 90) {
      if (slowFrames > 50 && dprStep < 2) { dprStep++; renderer.setPixelRatio([Math.min(devicePixelRatio || 1, 2), 1, 0.75][dprStep]); resize(); }
      frames = 0; slowFrames = 0;
    }
    raf = requestAnimationFrame(frame);
  }
  function setVisible() {
    const v = onScreen && !document.hidden && !covered && !destroyed;
    if (v === visible) { if (v && !raf) raf = requestAnimationFrame(frame); return; }
    visible = v; last = 0; keys.clear();
    if (v && !raf) raf = requestAnimationFrame(frame);
  }
  const onVis = () => setVisible();
  const onDiveOpen = () => { covered = true; setVisible(); };
  const onDiveClose = () => { covered = false; setVisible(); };
  document.addEventListener('visibilitychange', onVis);
  document.addEventListener('dive:open', onDiveOpen);
  document.addEventListener('dive:close', onDiveClose);
  const io = new IntersectionObserver((e) => { onScreen = e[e.length - 1].isIntersecting; setVisible(); });
  io.observe(stage);
  function resize() {
    const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = camera.aspect < 1 ? 70 : 48;
    camera.updateProjectionMatrix();
    fx.resize();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(stage);
  resize();
  resetGame();
  setIntake(true);
  setInfo(!!opts.info);
  if (opts.standalone) stage.classList.add('is-standalone');
  if (opts.tester) { host.classList.add('is-tester'); setCam(opts.cam || 'driver'); openLab(); }
  // The team intro, once per visit (and a quick one before each timed match).
  let introSeen = false;
  try { introSeen = sessionStorage.getItem('kwc-play-intro') === '1'; sessionStorage.setItem('kwc-play-intro', '1'); } catch (e) { /* fine */ }
  if (!introSeen && !opts.noIntro && !/[?&]nointro/.test(location.search)) { S.running = false; playIntro(stage).then(() => { S.running = true; stage.focus({ preventScroll: true }); stageActive = true; }); }
  raf = requestAnimationFrame(frame);

  return {
    state: S,
    mecanum,
    ballSpeed,
    setRpm(v) { S.rpmTarget = v; },
    setSpeed(v) { S.speed = v; },
    setFieldCentric(on) { S.fieldCentric = on; },
    setArc(on) { S.arc = on; },
    setAssist(on) { S.assist = on; },
    setMode, setTier,
    // For tests: run game time forward without drawing.
    openCode: openLab,
    get lab() { return lab; },
    debug: { bots, live, hives, balls, setPhase, breakdown, shotFor, fx, look(p, t, who = 0) { dbgCam = p ? { p: new THREE.Vector3(...p), t: new THREE.Vector3(...t), who } : null; }, setPad(g1) { padOverride = g1 ? { g1, g2: {} } : null; if (padOverride) codePads = padOverride; }, run(sec, inp = ZERO) { for (let t = 0; t < sec; t += 1 / 60) advance(1 / 60, inp); hud(); } },
    destroy() {
      destroyed = true;
      themeWatch.disconnect(); themeMq.removeEventListener('change', paintArena);
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('pointerdown', deactivate);
      document.removeEventListener('visibilitychange', onVis);
      document.removeEventListener('dive:open', onDiveOpen);
      document.removeEventListener('dive:close', onDiveClose);
      io.disconnect(); ro.disconnect(); orbit.dispose(); fx.destroy(); venue.dispose();
      if (lab) lab.destroy();
      // Free this page's copy on the graphics card; the shared robot stays loaded for the 3D Explorer.
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
