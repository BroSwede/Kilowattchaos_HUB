// Learn > Play: drive the full StarterBot on a practice field, pick up balls and launch them into a goal.
// The robot is the same full-detail model as the 3D Explorer (all 418 parts, nothing simplified), shared
// through viewer.js loadRobot(), so it downloads and unpacks once per visit.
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
import { chapterFor } from '../dive/index.js';

// ---------------------------------------------------------------- Field and robot numbers (metres, seconds)
const F = 1.83;              // half of a 12 ft (3.66 m) FTC field
const TILE = 0.61;           // one 2 ft foam tile
const WALL_H = 0.3;
const BALL_R = 0.0635;       // a 5 inch ball
const HALF = 0.226;          // half the robot's footprint (45.2 cm square)
const HOLD = 3;              // balls the robot can carry
const VMAX = 1.6;            // top speed: 312 rpm drive motors on 104 mm wheels
const WMAX = 3.6;            // top turn rate, rad/s
const FLY_D = 0.096;         // flywheel diameter
const LAUNCH_ANG = THREE.MathUtils.degToRad(58);
const LAUNCH_AT = new THREE.Vector3(0, 0.3, -0.11); // where a ball leaves, robot frame (+z is the intake side)
const GOAL = { x: -F + 0.36, z: -F + 0.36, half: 0.25, rim: 0.98, floor: 0.62 };
const BALLS = 14;
const START = { x: 0, z: F - 0.55, th: Math.PI };
const G = 9.81;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ic = (id, cls = 'i sm') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const BEST_KEY = 'kwc-play-best';

// Mecanum mixing, the same lines that sit in most FTC TeleOp code.
export function mecanum(y, x, r) {
  const fl = y + x + r, fr = y - x - r, bl = y - x + r, br = y + x - r;
  const m = Math.max(1, Math.abs(fl), Math.abs(fr), Math.abs(bl), Math.abs(br));
  return [fl / m, fr / m, bl / m, br / m];
}

export function mountGame(host, opts = {}) {
  const onDive = opts.onDive || ((id) => document.dispatchEvent(new CustomEvent('hub:dive', { detail: id })));
  const coarse = matchMedia('(pointer: coarse)').matches;
  host.innerHTML = `
  <div class="play-stage" tabindex="0" aria-label="Practice field. Drive with W A S D, turn with Q and E or the arrow keys, launch with Space.">
    <canvas class="play-canvas"></canvas>
    <div class="play-hud play-tl">
      <div class="play-score glass"><span class="cap">Score</span><b data-o="score">0</b></div>
      <div class="play-score glass" data-o="clockBox" hidden><span class="cap">Time</span><b data-o="clock">2:00</b></div>
      <div class="play-score glass"><span class="cap">Holding</span><b data-o="held">0/${HOLD}</b></div>
    </div>
    <div class="play-hud play-tr">
      <div class="seg glass" role="radiogroup" aria-label="Camera">
        <button type="button" role="radio" data-cam="driver" aria-checked="true">Driver</button>
        <button type="button" role="radio" data-cam="follow" aria-checked="false">Follow</button>
        <button type="button" role="radio" data-cam="top" aria-checked="false">Top</button>
      </div>
      <button class="btn soft pill sm" type="button" data-act="parts" aria-pressed="false">${ic('focus')}Explore parts</button>
      <button class="icon-btn" type="button" data-act="full" aria-label="Full screen">${ic('max', 'i')}</button>
    </div>
    <div class="play-load glass" role="status" aria-live="polite"><div class="bar"><span data-o="loadBar"></span></div><div class="lbl" data-o="loadLbl">Loading the real robot, 0%</div></div>
    <div class="play-msg" data-o="msg" aria-live="polite"></div>
    <aside class="play-part glass" data-o="part" hidden>
      <div class="play-part-head"><span class="tag" data-o="partSys"></span><button class="icon-btn sm" type="button" data-act="partClose" aria-label="Close">${ic('x', 'i')}</button></div>
      <h4 data-o="partName"></h4>
      <p class="cap" data-o="partNote"></p>
      <p class="cap mono" data-o="partSku"></p>
      <button class="btn primary pill sm" type="button" data-act="partLearn">${ic('play')}How it works</button>
    </aside>
    <div class="play-keys cap" data-o="keys"${coarse ? ' hidden' : ''}>${coarse ? '' : '<b>W A S D</b> drive and slide &middot; <b>Q E</b> or <b>arrows</b> turn &middot; <b>Space</b> launch &middot; <b>I</b> intake &middot; <b>C</b> camera &middot; gamepads work too'}</div>
    <div class="play-touch" data-o="touch"${coarse ? '' : ' hidden'}>
      <div class="play-stick" data-stick="move"><i></i></div>
      <div class="play-tbtns">
        <button class="play-tbtn" type="button" data-act="shoot">Launch</button>
        <button class="play-tbtn soft" type="button" data-act="intake" aria-pressed="true">Intake</button>
      </div>
      <div class="play-stick" data-stick="turn"><i></i></div>
    </div>
  </div>
  <div class="play-bar">
    <div class="seg" role="radiogroup" aria-label="Game mode">
      <button type="button" role="radio" data-mode="free" aria-checked="true">Free drive</button>
      <button type="button" role="radio" data-mode="match" aria-checked="false">2-minute match</button>
    </div>
    <button class="btn ghost pill sm" type="button" data-act="reset">${ic('reset')}Start over</button>
    <span class="cap" data-o="best"></span>
    <span class="play-spacer"></span>
    <button class="btn ghost pill sm" type="button" data-act="intake2" aria-pressed="true">${ic('zap')}Intake on</button>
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

  // ---------------------------------------------------------------- Field
  const field = new THREE.Group();
  scene.add(field);
  {
    // Foam tiles: a 6 x 6 grid with soft seams, drawn once into a texture.
    const c = document.createElement('canvas');
    c.width = c.height = 1024;
    const g = c.getContext('2d');
    g.fillStyle = '#5c605d'; g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
      g.fillStyle = (i + j) % 2 ? '#626663' : '#5a5e5b';
      g.fillRect(i * 1024 / 6 + 2, j * 1024 / 6 + 2, 1024 / 6 - 4, 1024 / 6 - 4);
    }
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 4;
    for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(i * 1024 / 6, 0); g.lineTo(i * 1024 / 6, 1024); g.moveTo(0, i * 1024 / 6); g.lineTo(1024, i * 1024 / 6); g.stroke(); }
    // A strip of tape marks the start box in front of the drivers.
    g.strokeStyle = '#E8F542'; g.lineWidth = 8;
    g.strokeRect(512 - 90, 1024 - 190, 180, 160);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(2 * F, 2 * F), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2;
    field.add(floor);
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshStandardMaterial({ color: '#d9d9d1', roughness: 1 }));
    apron.rotation.x = -Math.PI / 2; apron.position.y = -0.002;
    field.add(apron);
    // Walls: clear panels with an aluminium rail on top.
    const pane = new THREE.MeshStandardMaterial({ color: '#cfe3ee', transparent: true, opacity: 0.22, roughness: 0.1, depthWrite: false });
    const rail = new THREE.MeshStandardMaterial({ color: '#b9bcb8', metalness: 0.6, roughness: 0.35 });
    for (const [x, z, ry] of [[0, -F, 0], [0, F, 0], [-F, 0, Math.PI / 2], [F, 0, Math.PI / 2]]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(2 * F + 0.04, WALL_H, 0.01), pane);
      w.position.set(x, WALL_H / 2, z); w.rotation.y = ry; w.renderOrder = 3;
      const r = new THREE.Mesh(new THREE.BoxGeometry(2 * F + 0.06, 0.03, 0.03), rail);
      r.position.set(x, WALL_H, z); r.rotation.y = ry;
      const b = new THREE.Mesh(new THREE.BoxGeometry(2 * F + 0.06, 0.025, 0.03), rail);
      b.position.set(x, 0.0125, z); b.rotation.y = ry;
      field.add(w, r, b);
    }
    // The goal: an open basket on four legs in the far corner, with a lime rim.
    const gm = new THREE.MeshStandardMaterial({ color: '#2f3737', roughness: 0.6 });
    const net = new THREE.MeshStandardMaterial({ color: '#2f3737', transparent: true, opacity: 0.55, roughness: 0.8, side: THREE.DoubleSide });
    const lime = new THREE.MeshStandardMaterial({ color: '#E8F542', emissive: '#E8F542', emissiveIntensity: 0.15, roughness: 0.5 });
    const goal = new THREE.Group();
    const h = GOAL.half, dep = GOAL.rim - GOAL.floor;
    for (const [x, z, ry] of [[0, -h, 0], [0, h, 0], [-h, 0, Math.PI / 2], [h, 0, Math.PI / 2]]) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(2 * h, dep), net);
      s.position.set(x, GOAL.floor + dep / 2, z); s.rotation.y = ry;
      const r = new THREE.Mesh(new THREE.BoxGeometry(2 * h + 0.03, 0.035, 0.035), lime);
      r.position.set(x, GOAL.rim, z); r.rotation.y = ry;
      goal.add(s, r);
    }
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(2 * h, 0.02, 2 * h), gm);
    bottom.position.y = GOAL.floor;
    goal.add(bottom);
    for (const [x, z] of [[-h, -h], [h, -h], [-h, h], [h, h]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, GOAL.floor, 0.04), gm);
      leg.position.set(x * 0.9, GOAL.floor / 2, z * 0.9);
      goal.add(leg);
    }
    goal.position.set(GOAL.x, 0, GOAL.z);
    field.add(goal);
  }

  // ---------------------------------------------------------------- Robot (a stand-in box until the real one arrives)
  const robot = new THREE.Group();
  scene.add(robot);
  const ghost = new THREE.Mesh(new THREE.BoxGeometry(2 * HALF, 0.3, 2 * HALF), new THREE.MeshStandardMaterial({ color: '#E8F542', transparent: true, opacity: 0.35, roughness: 0.6 }));
  ghost.position.y = 0.15;
  robot.add(ghost);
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
    const copy = (src, top) => {
      let o;
      if (src.isMesh) {
        o = new THREE.Mesh(src.geometry, src.userData.orig || src.material);
        meshes.push(o);
      } else o = new THREE.Group();
      const b = top ? base.get(src) : null;
      if (b) { o.position.copy(b.p); o.quaternion.copy(b.q); o.scale.copy(b.s); }
      else { o.position.copy(src.position); o.quaternion.copy(src.quaternion); o.scale.copy(src.scale); }
      for (const c of src.children) o.add(copy(c, false));
      return o;
    };
    for (const n of gltf.scene.children) {
      const c = copy(n, true);
      c.userData.partId = n.name;
      c.traverse((m) => { if (m.isMesh) { m.userData.partId = n.name; m.userData.mat = m.material; } });
      root.add(c);
    }
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const ctr = box.getCenter(new THREE.Vector3());
    root.position.set(-ctr.x, -box.min.y, -ctr.z);
    return root;
  }

  const loadBar = $o('loadBar'), loadLbl = $o('loadLbl');
  let destroyed = false;
  function startLoad() {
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
      robot.add(model);
      ghost.visible = false;
      loadBar.style.transform = 'scaleX(1)';
      loadLbl.textContent = 'Robot ready';
      host.querySelector('.play-load').classList.add('is-done');
      buildBvh();
    }).catch((err) => {
      console.error(err);
      if (!destroyed) loadLbl.textContent = 'The full robot could not load here. You can still drive the stand-in box.';
    });
  }
  const conn = navigator.connection;
  if (conn && conn.saveData) {
    loadLbl.innerHTML = 'Data Saver is on. You are driving a stand-in box. <button class="btn soft pill sm" type="button" data-act="loadNow">Load the real robot (143 MB)</button>';
    host.querySelector('[data-act="loadNow"]').addEventListener('click', startLoad, { once: true });
  } else startLoad();

  // Faster part picking: one BVH per geometry, built in idle time (shared with the 3D Explorer if it ran first).
  function buildBvh() {
    const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 300 }) : setTimeout(fn, 16));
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

  // ---------------------------------------------------------------- Balls
  const ballGeo = new THREE.SphereGeometry(BALL_R, 24, 16);
  const ballMat = new THREE.MeshStandardMaterial({ color: '#E8F542', roughness: 0.55 });
  const ballMesh = new THREE.InstancedMesh(ballGeo, ballMat, BALLS);
  ballMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(ballMesh);
  const balls = Array.from({ length: BALLS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), st: 'floor', t: 0, spin: new THREE.Quaternion() }));
  function dropBall(b, anywhere = true) {
    for (let k = 0; k < 40; k++) {
      const x = (Math.random() * 2 - 1) * (F - 0.25), z = (Math.random() * 2 - 1) * (F - 0.25);
      if (Math.hypot(x - GOAL.x, z - GOAL.z) < 0.7) continue;
      if (Math.hypot(x - S.x, z - S.z) < 0.55) continue;
      if (!anywhere && z > F - 0.9) continue;
      if (balls.some((o) => o !== b && o.st === 'floor' && Math.hypot(o.p.x - x, o.p.z - z) < 3 * BALL_R)) continue;
      b.p.set(x, anywhere ? BALL_R : 0.6, z);
      break;
    }
    b.v.set(0, 0, 0); b.st = 'floor'; b.t = 0;
  }

  // ---------------------------------------------------------------- State
  const S = {
    x: START.x, z: START.z, th: START.th, vx: 0, vy: 0, w: 0,   // vx = right, vy = forward (robot frame)
    wheels: [0, 0, 0, 0], held: 0, intake: true, score: 0, shots: 0,
    rpmTarget: 2200, rpm: 0, flyOn: true, cooldown: 0,
    fieldCentric: false, speed: 1, arc: true,
    mode: 'free', clock: 120, running: true, cam: 'driver', parts: false, selected: null,
  };
  const ballSpeed = () => 0.5 * (S.rpm / 60) * Math.PI * FLY_D; // the ball rolls along the hood at half the rim speed
  function resetGame() {
    S.x = START.x; S.z = START.z; S.th = START.th; S.vx = S.vy = S.w = 0;
    S.score = 0; S.shots = 0; S.cooldown = 0; S.clock = 120; S.running = true;
    balls.forEach((b) => dropBall(b));
    // Like a real match, the robot starts with one ball already loaded.
    balls[0].st = 'held'; S.held = 1;
    say(S.mode === 'match' ? 'Match on. Two minutes: score as many as you can.' : 'Drive into a ball with the front of the robot to pick it up.');
    hud();
  }

  // ---------------------------------------------------------------- Input
  const keys = new Set();
  const stick = { move: { x: 0, y: 0 }, turn: { x: 0, y: 0 } };
  let wantShot = false, padPrev = [];
  const typing = () => { const a = document.activeElement; return a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
  const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight']);
  let stageActive = false; // keys drive the robot once the player has clicked or tapped the game
  function onKeyDown(e) {
    if (typing() || !stageActive || !visible) return;
    if (e.code === 'Space') { wantShot = true; e.preventDefault(); return; }
    if (e.code === 'KeyI') { setIntake(!S.intake); return; }
    if (e.code === 'KeyC') { setCam({ driver: 'follow', follow: 'top', top: 'driver' }[S.cam]); return; }
    if (e.code === 'Escape' && S.parts) { setParts(false); return; }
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

  // Touch sticks
  host.querySelectorAll('[data-stick]').forEach((el) => {
    const s = stick[el.dataset.stick], knob = el.querySelector('i');
    let id = null;
    const move = (e) => {
      const r = el.getBoundingClientRect(), R = r.width / 2;
      let dx = (e.clientX - r.left - R) / R, dy = (e.clientY - r.top - R) / R;
      const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
      s.x = dx; s.y = -dy;
      knob.style.transform = `translate(${dx * R * 0.55}px, ${dy * R * 0.55}px)`;
    };
    el.addEventListener('pointerdown', (e) => { id = e.pointerId; el.setPointerCapture(id); stageActive = true; move(e); e.preventDefault(); });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    const up = (e) => { if (e.pointerId !== id) return; id = null; s.x = s.y = 0; knob.style.transform = ''; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });

  function readPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const p = [...pads].find((q) => q && q.connected);
    if (!p) return null;
    const dz = (v) => (Math.abs(v) < 0.08 ? 0 : v);
    const b = (i) => !!(p.buttons[i] && p.buttons[i].pressed);
    const edge = (i) => b(i) && !padPrev[i];
    const out = { x: dz(p.axes[0] || 0), y: -dz(p.axes[1] || 0), r: dz(p.axes[2] || 0), slow: b(4) };
    if (edge(0) || edge(7) || edge(5)) wantShot = true;
    if (edge(1)) setIntake(!S.intake);
    if (edge(3)) setCam({ driver: 'follow', follow: 'top', top: 'driver' }[S.cam]);
    padPrev = p.buttons.map((q) => q.pressed);
    return out;
  }

  // ---------------------------------------------------------------- Physics
  const fwd = () => [Math.sin(S.th), Math.cos(S.th)];
  const right = () => [-Math.cos(S.th), Math.sin(S.th)];
  function toLocal(x, z) { const dx = x - S.x, dz = z - S.z, [fx, fz] = fwd(), [rx, rz] = right(); return [dx * rx + dz * rz, dx * fx + dz * fz]; }
  function corners() {
    const [fx, fz] = fwd(), [rx, rz] = right();
    return [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => [S.x + (a * rx + b * fx) * HALF, S.z + (a * rz + b * fz) * HALF]);
  }

  function stepDrive(dt, inp) {
    let { x, y, r } = inp;
    if (S.fieldCentric) {
      // Field-centric: "up" on the stick always means "away from the drivers", whichever way the robot faces.
      const a = S.th - Math.PI; // robot heading relative to facing away from the driver wall
      const fx = x * Math.cos(a) + y * Math.sin(a), fy = -x * Math.sin(a) + y * Math.cos(a);
      x = fx; y = fy;
    }
    const k = S.speed * (inp.slow ? 0.45 : 1);
    S.wheels = mecanum(y * k, x * k, r * k);
    const [fl, fr, bl, br] = S.wheels;
    const tvy = ((fl + fr + bl + br) / 4) * VMAX, tvx = ((fl - fr - bl + br) / 4) * VMAX * 0.85, tw = ((fl - fr + bl - br) / 4) * WMAX;
    const a = 1 - Math.exp(-dt / 0.12);
    S.vx += (tvx - S.vx) * a; S.vy += (tvy - S.vy) * a; S.w += (tw - S.w) * a;
    const [fx2, fz2] = fwd(), [rx, rz] = right();
    S.x += (fx2 * S.vy + rx * S.vx) * dt;
    S.z += (fz2 * S.vy + rz * S.vx) * dt;
    S.th -= S.w * dt;
    // Walls: push the footprint back inside.
    let ox = 0, oz = 0;
    for (const [cx, cz] of corners()) {
      if (cx > F) ox = Math.min(ox, F - cx); if (cx < -F) ox = Math.max(ox, -F - cx);
      if (cz > F) oz = Math.min(oz, F - cz); if (cz < -F) oz = Math.max(oz, -F - cz);
    }
    S.x += ox; S.z += oz;
    // Goal legs: keep the robot out of the space under the basket.
    const gx = S.x - GOAL.x, gz = S.z - GOAL.z, gd = Math.hypot(gx, gz), need = GOAL.half + HALF * 1.05;
    if (gd < need && gd > 1e-6) { S.x = GOAL.x + (gx / gd) * need; S.z = GOAL.z + (gz / gd) * need; }
  }

  function launch() {
    if (S.held <= 0) { say('Nothing to launch. Drive the front of the robot into a ball first.'); return; }
    if (S.cooldown > 0) return;
    const b = balls.find((q) => q.st === 'held');
    if (!b) { S.held = 0; return; }
    const [fx, fz] = fwd(), [rx, rz] = right();
    const L = LAUNCH_AT;
    b.p.set(S.x + rx * L.x + fx * L.z, L.y, S.z + rz * L.x + fz * L.z);
    const v = ballSpeed(), hzv = v * Math.cos(LAUNCH_ANG);
    // The StarterBot throws over its back, away from the intake.
    b.v.set(-fx * hzv + (fx * S.vy + rx * S.vx), v * Math.sin(LAUNCH_ANG), -fz * hzv + (fz * S.vy + rz * S.vx));
    b.st = 'air'; b.t = 0;
    S.held--; S.shots++;
    S.rpm *= 0.86; // the ball takes energy out of the wheel
    S.cooldown = 0.25;
    hud();
  }

  function stepBalls(dt) {
    for (const b of balls) {
      if (b.st === 'held') continue;
      if (b.st === 'scored') { b.t += dt; if (b.t > 1.2) dropBall(b, false); continue; }
      b.v.y -= G * dt;
      b.p.addScaledVector(b.v, dt);
      // floor
      if (b.p.y < BALL_R) {
        b.p.y = BALL_R;
        if (b.v.y < -0.4) b.v.y *= -0.45; else b.v.y = 0;
        const roll = Math.exp(-dt * 1.6);
        b.v.x *= roll; b.v.z *= roll;
        if (b.st === 'air' && Math.abs(b.v.y) < 0.05) b.st = 'floor';
      }
      // walls (up to their height)
      if (b.p.y < WALL_H + BALL_R) {
        if (b.p.x > F - BALL_R) { b.p.x = F - BALL_R; b.v.x = -Math.abs(b.v.x) * 0.5; }
        if (b.p.x < -F + BALL_R) { b.p.x = -F + BALL_R; b.v.x = Math.abs(b.v.x) * 0.5; }
        if (b.p.z > F - BALL_R) { b.p.z = F - BALL_R; b.v.z = -Math.abs(b.v.z) * 0.5; }
        if (b.p.z < -F + BALL_R) { b.p.z = -F + BALL_R; b.v.z = Math.abs(b.v.z) * 0.5; }
      } else if (Math.abs(b.p.x) > F + 0.6 || Math.abs(b.p.z) > F + 0.6) { dropBall(b, false); continue; }
      // goal basket
      const gx = b.p.x - GOAL.x, gz = b.p.z - GOAL.z, inside = Math.abs(gx) < GOAL.half - BALL_R && Math.abs(gz) < GOAL.half - BALL_R;
      if (inside && b.p.y < GOAL.rim && b.p.y > GOAL.floor && b.v.y < 0 && b.prevY >= GOAL.rim) {
        b.st = 'scored'; b.t = 0; b.p.y = GOAL.floor + BALL_R;
        if (S.running) { S.score += 1; say(['In!', 'Scored.', 'Nice shot.', 'Another one.'][S.score % 4]); hud(); }
        continue;
      }
      if (!inside && Math.abs(gx) < GOAL.half + BALL_R && Math.abs(gz) < GOAL.half + BALL_R && b.p.y < GOAL.rim + BALL_R && b.p.y > GOAL.floor - BALL_R) {
        // Hit the outside of the basket: bounce off the nearest side.
        if (GOAL.half + BALL_R - Math.abs(gx) < GOAL.half + BALL_R - Math.abs(gz)) { b.p.x = GOAL.x + Math.sign(gx) * (GOAL.half + BALL_R); b.v.x = Math.sign(gx) * Math.abs(b.v.x) * 0.4; }
        else { b.p.z = GOAL.z + Math.sign(gz) * (GOAL.half + BALL_R); b.v.z = Math.sign(gz) * Math.abs(b.v.z) * 0.4; }
      }
      b.prevY = b.p.y;
      // robot
      if (b.p.y < 0.34) {
        const [lx, lz] = toLocal(b.p.x, b.p.z), lim = HALF + BALL_R;
        if (Math.abs(lx) < lim && Math.abs(lz) < lim) {
          if (S.intake && S.held < HOLD && lz > HALF - 0.06 && Math.abs(lx) < 0.15 && b.p.y < 0.2) {
            b.st = 'held'; S.held++; hud();
            if (S.held === HOLD) say(`Full: ${HOLD} balls. Turn the back of the robot to the goal and launch.`);
            continue;
          }
          const px = lim - Math.abs(lx), pz = lim - Math.abs(lz);
          const [fx, fz] = fwd(), [rx, rz] = right();
          let nx, nz, d;
          if (px < pz) { nx = rx * Math.sign(lx); nz = rz * Math.sign(lx); d = px; } else { nx = fx * Math.sign(lz); nz = fz * Math.sign(lz); d = pz; }
          b.p.x += nx * d; b.p.z += nz * d;
          const rvx = fx * S.vy + rx * S.vx, rvz = fz * S.vy + rz * S.vx;
          const rel = (b.v.x - rvx) * nx + (b.v.z - rvz) * nz;
          if (rel < 0) { b.v.x -= rel * nx * 1.3; b.v.z -= rel * nz * 1.3; }
        }
      }
    }
    // ball to ball
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i]; if (a.st === 'held' || a.st === 'scored') continue;
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j]; if (b.st === 'held' || b.st === 'scored') continue;
        const dx = b.p.x - a.p.x, dy = b.p.y - a.p.y, dz = b.p.z - a.p.z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= 4 * BALL_R * BALL_R || d2 < 1e-10) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, push = (2 * BALL_R - d) / 2;
        a.p.x -= nx * push; a.p.y -= ny * push; a.p.z -= nz * push;
        b.p.x += nx * push; b.p.y += ny * push; b.p.z += nz * push;
        const rel = (b.v.x - a.v.x) * nx + (b.v.y - a.v.y) * ny + (b.v.z - a.v.z) * nz;
        if (rel < 0) { const k = -rel * 0.8; a.v.x -= nx * k; a.v.y -= ny * k; a.v.z -= nz * k; b.v.x += nx * k; b.v.y += ny * k; b.v.z += nz * k; }
      }
    }
  }

  function stepFly(dt) {
    const target = S.flyOn ? S.rpmTarget : 0;
    S.rpm += (target - S.rpm) * (1 - Math.exp(-dt / 0.4)); // about 0.4 s to get back to speed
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
    const [fx, fz] = fwd(), [rx, rz] = right();
    let x = S.x + rx * LAUNCH_AT.x + fx * LAUNCH_AT.z, y = LAUNCH_AT.y, z = S.z + rz * LAUNCH_AT.x + fz * LAUNCH_AT.z;
    const v = ballSpeed(), h = v * Math.cos(LAUNCH_ANG);
    const vx = -fx * h, vy0 = v * Math.sin(LAUNCH_ANG), vz = -fz * h;
    const T = Math.max(0.2, (vy0 + Math.sqrt(vy0 * vy0 + 2 * G * y)) / G);
    let n = 0;
    for (let i = 0; i < ARC_N; i++) {
      const t = (i / (ARC_N - 1)) * T;
      pos[n++] = x + vx * t; pos[n++] = Math.max(0, y + vy0 * t - 0.5 * G * t * t); pos[n++] = z + vz * t;
    }
    arcGeo.attributes.position.needsUpdate = true;
    arcLine.computeLineDistances();
  }

  // ---------------------------------------------------------------- Camera
  const orbit = new OrbitControls(camera, canvas);
  orbit.enabled = false;
  orbit.enableDamping = true;
  orbit.minDistance = 0.25; orbit.maxDistance = 3;
  orbit.maxPolarAngle = Math.PI * 0.49;
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tmp = new THREE.Vector3();
  let camInit = false;
  function camGoal(out, look) {
    const [fx, fz] = fwd();
    if (S.cam === 'driver') { out.set(0, 1.65, F + 1.0); look.set(S.x * 0.35, 0, S.z * 0.35 - 0.2); }
    else if (S.cam === 'top') { out.set(0, 6.3, 0.35); look.set(0, 0, 0); }
    else { out.set(S.x - fx * 1.25, 0.95, S.z - fz * 1.25); look.set(S.x + fx * 0.5, 0.1, S.z + fz * 0.5); }
  }
  function updateCam(dt) {
    if (S.parts) { orbit.target.set(S.x, 0.15, S.z); orbit.update(); return; }
    camGoal(tmp, camLook);
    if (!camInit) { camPos.copy(tmp); camInit = true; }
    camPos.lerp(tmp, 1 - Math.exp(-dt / (S.cam === 'follow' ? 0.18 : 0.3)));
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  }

  // ---------------------------------------------------------------- Explore parts
  const raycaster = new THREE.Raycaster();
  raycaster.firstHitOnly = true;
  const ndc = new THREE.Vector2();
  const selMat = new THREE.MeshStandardMaterial({ color: '#E8F542', emissive: '#E8F542', emissiveIntensity: 0.3, roughness: 0.42 });
  let downAt = null;
  canvas.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!S.parts || !model || !downAt) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y), quick = performance.now() - downAt.t < 500;
    downAt = null;
    if (moved > 6 || !quick) return;
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObject(model, true)[0];
    selectPart(hit ? hit.object.userData.partId : null);
  });
  function selectPart(id) {
    S.selected = id;
    for (const m of meshes) m.material = id && m.userData.partId === id ? selMat : m.userData.mat;
    const card = $o('part');
    const info = id && partsData ? partsData.parts[id] : null;
    if (!info) { card.hidden = true; return; }
    const [sku, sys, name] = info;
    const sysName = (partsData.systems.find((s) => s.id === sys) || {}).name || sys;
    const same = Object.values(partsData.parts).filter((v) => v[0] === sku).length;
    $o('partSys').textContent = sysName;
    $o('partName').textContent = name;
    $o('partNote').textContent = partsData.notes[name] || '';
    $o('partSku').textContent = `goBILDA ${sku}${same > 1 ? ` · ${same} on this robot` : ''}`;
    const ch = chapterFor({ name });
    const learn = $a('partLearn');
    learn.hidden = !ch;
    learn.dataset.ch = ch ? ch.join(':') : '';
    card.hidden = false;
  }
  function setParts(on) {
    S.parts = on;
    $a('parts').setAttribute('aria-pressed', String(on));
    $a('parts').lastChild.textContent = on ? 'Back to driving' : 'Explore parts';
    orbit.enabled = on;
    if (on) {
      keys.clear();
      const [fx, fz] = fwd();
      camera.position.set(S.x + fx * 0.75 + 0.35, 0.55, S.z + fz * 0.75 + 0.2);
      orbit.target.set(S.x, 0.15, S.z);
      orbit.update();
      say(model ? 'Driving is paused. Drag to look around, click any part to learn what it does.' : 'The real robot is still loading. Parts can be clicked once it arrives.');
    } else {
      selectPart(null);
      camInit = false;
      say('');
    }
    mouth.visible = !on && S.intake;
    stage.classList.toggle('is-parts', on);
  }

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
    $o('score').textContent = S.score;
    $o('held').textContent = `${S.held}/${HOLD}`;
    $o('clockBox').hidden = S.mode !== 'match';
    const c = Math.max(0, Math.ceil(S.clock));
    $o('clock').textContent = `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`;
    const b = best();
    $o('best').textContent = b ? `Best 2-minute match on this device: ${b}` : '';
    opts.onHud && opts.onHud(S);
  }
  function setIntake(on) {
    S.intake = on;
    for (const k of ['intake', 'intake2']) { const b = $a(k); b.setAttribute('aria-pressed', String(on)); }
    $a('intake2').lastChild.textContent = on ? 'Intake on' : 'Intake off';
    mouth.visible = on;
  }
  function setCam(c) {
    S.cam = c; camInit = S.cam === 'top' ? false : camInit;
    host.querySelectorAll('[data-cam]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.cam === c)));
    if (c === 'driver') say('Driver view: this is what you see standing at the field wall in a real match.');
  }
  function setMode(m) {
    S.mode = m;
    host.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === m)));
    resetGame();
  }

  host.addEventListener('click', (e) => {
    const cam = e.target.closest('[data-cam]'); if (cam) { setCam(cam.dataset.cam); return; }
    const mode = e.target.closest('[data-mode]'); if (mode) { setMode(mode.dataset.mode); return; }
    const a = e.target.closest('[data-act]'); if (!a) return;
    const k = a.dataset.act;
    if (k === 'parts') setParts(!S.parts);
    else if (k === 'reset') resetGame();
    else if (k === 'shoot') { wantShot = true; }
    else if (k === 'intake' || k === 'intake2') setIntake(!S.intake);
    else if (k === 'partClose') selectPart(null);
    else if (k === 'partLearn' && a.dataset.ch) onDive(a.dataset.ch);
    else if (k === 'full') {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (stage.requestFullscreen) stage.requestFullscreen().catch(() => stage.classList.toggle('is-max'));
      else stage.classList.toggle('is-max');
    }
  });

  // ---------------------------------------------------------------- Loop
  let raf = 0, last = 0, acc = 0, visible = true, onScreen = true, covered = false, slowFrames = 0, frames = 0, dprStep = 0;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), hidePos = new THREE.Vector3(0, -5, 0);
  function input() {
    const pad = readPad();
    let y = 0, x = 0, r = 0, slow = false;
    if (keys.has('KeyW') || keys.has('ArrowUp')) y += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) y -= 1;
    if (keys.has('KeyD')) x += 1;
    if (keys.has('KeyA')) x -= 1;
    if (keys.has('KeyE') || keys.has('ArrowRight')) r += 1;
    if (keys.has('KeyQ') || keys.has('ArrowLeft')) r -= 1;
    if (keys.has('ShiftLeft') || keys.has('ShiftRight')) slow = true;
    x += stick.move.x; y += stick.move.y; r += stick.turn.x;
    if (pad) { x += pad.x; y += pad.y; r += pad.r; slow = slow || pad.slow; }
    return { x: clamp(x, -1, 1), y: clamp(y, -1, 1), r: clamp(r, -1, 1), slow };
  }
  function frame(now) {
    raf = 0;
    if (!visible) return;
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    const inp = S.parts || !S.running ? { x: 0, y: 0, r: 0, slow: false } : input();
    if (wantShot && !S.parts && S.running) launch();
    wantShot = false;
    acc += dt;
    while (acc >= 1 / 120) { stepDrive(1 / 120, inp); stepBalls(1 / 120); stepFly(1 / 120); acc -= 1 / 120; }
    if (S.mode === 'match' && S.running) {
      S.clock -= dt;
      if (S.clock <= 0) {
        S.clock = 0; S.running = false;
        const b = best();
        if (S.score > b) { try { localStorage.setItem(BEST_KEY, String(S.score)); } catch (e) { /* fine */ } }
        say(S.score > b ? `Time. ${S.score} scored, a new best on this device.` : `Time. ${S.score} scored. Press Start over to go again.`, 0);
      }
      if (Math.ceil(S.clock) !== Math.ceil(S.clock + dt)) hud();
    }
    robot.position.set(S.x, 0, S.z);
    robot.rotation.y = S.th;
    mouth.material.opacity = S.intake && S.held < HOLD ? 0.35 + 0.25 * Math.sin(now / 160) : 0.12;
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      m4.compose(b.st === 'held' ? hidePos : b.p, q, one);
      ballMesh.setMatrixAt(i, m4);
    }
    ballMesh.instanceMatrix.needsUpdate = true;
    updateArc();
    updateCam(dt);
    renderer.render(scene, camera);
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
  }
  const ro = new ResizeObserver(resize);
  ro.observe(stage);
  resize();
  resetGame();
  setIntake(true);
  raf = requestAnimationFrame(frame);

  return {
    state: S,
    mecanum,
    ballSpeed,
    setRpm(v) { S.rpmTarget = v; },
    setSpeed(v) { S.speed = v; },
    setFieldCentric(on) { S.fieldCentric = on; },
    setArc(on) { S.arc = on; },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('pointerdown', deactivate);
      document.removeEventListener('visibilitychange', onVis);
      document.removeEventListener('dive:open', onDiveOpen);
      document.removeEventListener('dive:close', onDiveClose);
      io.disconnect(); ro.disconnect(); orbit.dispose();
      // Free this page's copy on the graphics card; the shared robot stays loaded for the 3D Explorer.
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
