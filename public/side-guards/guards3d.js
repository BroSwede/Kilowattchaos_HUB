// Side guards on the hub's own robot.
// The robot is the hub's full StarterBot model (every part from goBILDA's STEP, nothing decimated) plus the team's add-ons
// from its Fusion assembly, loaded from the same files the hub uses. Only the old guards, sign cradles, posts and signs are
// taken out; Eric's new guards go in their place. Phones get the hub's own light copy, as the hub does.
//
// How it works for the viewer:
//   one scrubber at the foot builds the guard; dragging it moves every part and glides the camera with it, both ways
//   hotspots on the finished guard fly the camera to that spot and open a card with what it is and something to do there
//   any guard part can be clicked to name it
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';

const $ = (s, r = document) => r.querySelector(s);
const stage = $('#stage'), canvas = $('#c');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;

const FULL = [0, 1, 2, 3].map((i) => `/hub/model/starterbot-full.glb.gz.part${i}.bin`);
const LITE = ['/hub/play/model/lite.glb.gz.bin'];
const ADDONS = PHONE ? '/hub/play/model/addons.glb.gz.bin' : '/hub/play/model/addons-full.glb.gz.bin';
const GUARDS = new URL('./assets/guards.glb', import.meta.url).href;

// ---------------------------------------------------------------- download
const bar = $('#load i b'), loadTxt = $('#load span');
const got = { n: 0, total: (PHONE ? 3427011 : 107308093) + (PHONE ? 1944475 : 7076467) + 1382892 };
function tickLoad(n) { got.n += n; const p = Math.min(got.n / got.total, 0.999); bar.style.transform = `scaleX(${p})`; loadTxt.textContent = `Loading the full robot, ${(got.n / 1e6).toFixed(0)} of ${(got.total / 1e6).toFixed(0)} MB`; }
async function fetchBytes(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url} returned ${r.status}`);
  const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; tickLoad(value.length); }
  const u = new Uint8Array(n); let o = 0; for (const p of parts) { u.set(p, o); o += p.length; } return u;
}
async function gunzipParts(urls) {
  const ds = new DecompressionStream('gzip'); const w = ds.writable.getWriter();
  const out = new Response(ds.readable).arrayBuffer();
  for (const u of urls) { const b = await fetchBytes(u); await w.ready; await w.write(b); }
  await w.close(); return out;
}
const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
const parse = (buf) => loader.parseAsync(buf, '');

// ---------------------------------------------------------------- renderer and scene
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.setClearColor(0x000000, 0);
renderer.localClippingEnabled = true;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.95;
const scene = new THREE.Scene();
{ const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); }
scene.environmentIntensity = 0.6;
const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(1.4, 2.6, 1.1);
const rim = new THREE.DirectionalLight(0xffffff, 0.6); rim.position.set(-1.8, 1.1, -1.5);
scene.add(key, rim);
const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 30);

const world = new THREE.Group(); scene.add(world);
const cadM = new THREE.Group(); world.add(cadM);                   // CAD frame in metres (x right, y up, z = -CAD y), in the hub frame
const cadMM = new THREE.Group(); cadMM.rotation.x = -Math.PI / 2; cadMM.scale.setScalar(0.001); cadM.add(cadMM);   // CAD millimetres, z up
const cad = (x, y, z) => new THREE.Vector3(x / 1000, z / 1000, -y / 1000).add(cadM.position);

// ---------------------------------------------------------------- section plane, ghost look
const clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 10);
function cappable(m, cap) {
  m.clippingPlanes = [clip]; m.side = THREE.DoubleSide;
  const c = new THREE.Color(cap);
  m.onBeforeCompile = (sh) => { sh.uniforms.capColor = { value: c }; sh.fragmentShader = 'uniform vec3 capColor;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif(!gl_FrontFacing){ gl_FragColor = vec4(capColor, 1.0); }'); };
  m.customProgramCacheKey = () => 'cap1';
  return m;
}
const ghostMat = new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(0x24272c) }, amount: { value: 1 } },
  vertexShader: 'varying vec3 vN; varying vec3 vV;\n#include <clipping_planes_pars_vertex>\nvoid main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv;\n vec4 mvPosition = mv;\n#include <clipping_planes_vertex>\n}',
  fragmentShader: 'uniform vec3 color; uniform float amount; varying vec3 vN; varying vec3 vV;\n#include <clipping_planes_pars_fragment>\nvoid main(){\n#include <clipping_planes_fragment>\n float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); float a = clamp((0.03 + 0.34 * pow(f, 2.4)) * amount, 0.0, 1.0); gl_FragColor = vec4(color, a);\n#include <colorspace_fragment>\n}',
  transparent: true, depthWrite: false, clipping: true, clippingPlanes: [clip], side: THREE.DoubleSide,
});

const guardGhost = ghostMat.clone(); guardGhost.uniforms = { color: { value: new THREE.Color(0xc4501a) }, amount: { value: 2.2 } };
// ---------------------------------------------------------------- materials
const phys = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.5, metalness: 0, clearcoat: 0.2, clearcoatRoughness: 0.5, ...o });
const MAT = {
  body: cappable(phys(0x2a2d31, { roughness: 0.58 }), 0x8b9197),
  plate: cappable(phys(0xd9601c, { roughness: 0.46, clearcoat: 0.3 }), 0xf0b08a),
  worn: cappable(phys(0xa9592a, { roughness: 0.86, clearcoat: 0 }), 0xd9a07a),
  wear: cappable(phys(0xeee0cc, { roughness: 0.95, clearcoat: 0 }), 0xeee0cc),
  lt_black: cappable(phys(0x111214, { roughness: 0.42, clearcoat: 0.35 }), 0x5b6066),
  lt_white: cappable(phys(0xf2f2ee, { roughness: 0.4 }), 0xf2f2ee),
  lt_yellow: cappable(phys(0xe6ef2c, { roughness: 0.38 }), 0xe6ef2c),
  lt_blue: cappable(phys(0x1f7be8, { roughness: 0.36 }), 0x1f7be8),
  post: cappable(phys(0x2a2d31, { roughness: 0.58 }), 0x8b9197),
  holder: cappable(phys(0x1b1c1e, { roughness: 0.6 }), 0x5a5e63),
  sign: cappable(phys(0xa3191a, { roughness: 0.5 }), 0xd06a5a),
  digits: cappable(phys(0xf2f2ee, { roughness: 0.5 }), 0xf2f2ee),
  steel: cappable(new THREE.MeshStandardMaterial({ color: 0xb9bcc1, roughness: 0.28, metalness: 1 }), 0x777b80),
  nut: cappable(new THREE.MeshStandardMaterial({ color: 0xc4c7cc, roughness: 0.32, metalness: 1 }), 0x7a7e84),
  nylon: cappable(new THREE.MeshStandardMaterial({ color: 0xf1efe8, roughness: 0.55, metalness: 0 }), 0xd8d4c8),
  sock: new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.6, metalness: 0.6, side: THREE.BackSide, clippingPlanes: [clip] }),
  dark: new THREE.MeshBasicMaterial({ color: 0x141516, clippingPlanes: [clip] }),
  hot: cappable(new THREE.MeshStandardMaterial({ color: 0xe2231a, emissive: 0xe2231a, emissiveIntensity: 0.35, roughness: 0.4, metalness: 0.3 }), 0xe2231a),
};

// ---------------------------------------------------------------- parts: home, where they come from, where they go when pulled apart
const items = [];
function item(obj, away, apart, info = {}) {
  const it = { obj, home: obj.position.clone(), away0: away.clone(), away: obj.position.clone().add(away), apart: info.side === 'L' ? new THREE.Vector3() : apart.clone(), t: 0, from: 0, to: 0, start: 0, dur: 900, q0: obj.quaternion.clone(), spin: null, ...info };
  obj.visible = false; items.push(it); return it;
}
const P = {};
let expl = 0, explGoal = 0, now = 0;
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
function place(it) {
  const e = ease(it.t);
  it.obj.position.lerpVectors(it.away, it.home, e).addScaledVector(it.apart, expl);
  if (it.spin) it.obj.quaternion.copy(it.q0).multiply(new THREE.Quaternion().setFromAxisAngle(it.spin, (1 - e) * 24));
  it.obj.visible = it.t > 0.001 && it.shown !== false;
}
function go(list, to, delay = 0, stagger = 0, dur) {
  [].concat(list).filter(Boolean).forEach((it, i) => { it.from = it.t; it.to = to; it.start = now + delay + i * stagger; if (dur) it.dur = dur; });
}
function setT(list, t) { [].concat(list).filter(Boolean).forEach((it) => { it.t = it.from = it.to = t; place(it); }); }
function stepItems() {
  let busy = false;
  for (const it of items) {
    if (it.t !== it.to) { busy = true; if (now >= it.start) { const k = Math.min(1, (now - it.start) / (reduce ? 1 : it.dur)); it.t = it.from + (it.to - it.from) * k; if (k >= 1) it.t = it.to; } }
    place(it);
  }
  return busy;
}

// ---------------------------------------------------------------- screws (CAD mm)
// M4 hardware to size: ISO 4762 socket head cap screw (7 mm head, 4 mm tall, 3 mm hex key, 0.7 mm pitch)
// and ISO 10511 nylon-insert lock nut (7 mm across flats, 5 mm tall, white nylon ring).
// Lathe profiles run along +y; rotateZ(-90 deg) turns them onto the local +x axis the screws are aimed by.
const lathe = (pts, seg = 40) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg).rotateZ(-Math.PI / 2);
const SG = {
  // head from the underside (x = 0) back to the top face (x = -4), with the rounded top edge and the 3 mm hex socket wall
  head: lathe([[2.0, 0], [3.5, 0], [3.5, -3.4], [3.42, -3.7], [3.2, -3.92], [2.9, -4], [1.85, -4], [1.73, -3.95]], 48),
  // the socket: a dark 3 mm hex recess 2 mm deep with a cone at the bottom
  sock: new THREE.CylinderGeometry(1.73, 1.73, 2, 6, 1, true).rotateZ(-Math.PI / 2).translate(-3, 0, 0),
  sockEnd: new THREE.ConeGeometry(1.73, 0.9, 6).rotateZ(-Math.PI / 2).translate(-1.55, 0, 0),
  // 7 mm hex with chamfered corners and the 4 mm threaded bore, 3.2 mm of steel along local +x
  nutHex: (() => {
    const sh = new THREE.Shape(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3, r = 3.75; i ? sh.lineTo(r * Math.cos(a), r * Math.sin(a)) : sh.moveTo(r * Math.cos(a), r * Math.sin(a)); }
    const hole = new THREE.Path(); hole.absarc(0, 0, 1.7, 0, Math.PI * 2, true); sh.holes.push(hole);
    return new THREE.ExtrudeGeometry(sh, { depth: 2.6, bevelEnabled: true, bevelThickness: 0.3, bevelSize: 0.29, bevelSegments: 1, curveSegments: 24 }).translate(0, 0, 0.3).rotateY(Math.PI / 2);
  })(),
  nutCollar: lathe([[2.1, 3.2], [3.5, 3.2], [3.5, 4.4], [3.1, 5.0], [2.1, 5.0], [2.1, 3.2]], 32),
};
// threaded shank: 0.7 mm pitch, 4.0 major / 3.24 minor diameter, chamfered tip
const shafts = {}; const shaft = (L) => shafts[L] || (shafts[L] = (() => {
  const pts = [[1.0, 0], [2.0, 0.01]];
  for (let y = 0.3; y < L - 0.6; y += 0.7) pts.push([1.99, y], [1.62, y + 0.35]);
  pts.push([1.7, L - 0.2], [1.3, L], [0, L]);
  return new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 20).rotateZ(-Math.PI / 2);
})());
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function screw(pos, dir, L) {
  const g = new THREE.Group(); g.add(new THREE.Mesh(SG.head, MAT.steel), new THREE.Mesh(shaft(L), MAT.steel), new THREE.Mesh(SG.sock, MAT.sock), new THREE.Mesh(SG.sockEnd, MAT.dark));
  g.quaternion.setFromUnitVectors(V(1, 0, 0), dir); g.position.copy(pos); cadMM.add(g); return g;
}
const HIDDEN = [[-168, 13.7], [-168, -13.7], [144, 13.7], [144, -13.7]];
const FRAME = [[-64, -16], [8, 16], [40, -16], [40, 16]];
const COLS = { front: [-205, -83, -35.7], rear: [11.7, 59, 181] };
const ROWS = [50, -12];
const POSTS = [[195, -32.9], [195, 36]];
const XO = 228.56;
const APART = { body: 40, frame: 70, hidden: -40, plate: 120, screw: 175, nut: 40, post: [70, 60], sign: [70, 120] };
const G = { hidden: [], frame: [], screws: [], nuts: [], postScrews: [] };
function buildScrews() {
  for (const s of [1, -1]) {
    const S = s > 0 ? 'R' : 'L';
    for (const [y, z] of HIDDEN) G.hidden.push(item(screw(V(s * 177.6, y, z), V(s, 0, 0), 12), V(-s * 45, 0, 0), V(s * APART.hidden, 0, 0), { side: S, half: y < 20 ? 'front' : 'rear', spin: V(1, 0, 0), kind: 'hidden' }));
    for (const [y, z] of FRAME) G.frame.push(item(screw(V(s * 188.2, y, z), V(-s, 0, 0), 16), V(s * 45, 0, 0), V(s * APART.frame, 0, 0), { side: S, spin: V(1, 0, 0), kind: 'frame' }));
    for (const half of ['front', 'rear']) for (const y of COLS[half]) for (const z of ROWS) {
      G.screws.push(item(screw(V(s * (XO - 4.6), y, z), V(-s, 0, 0), 16), V(s * 55, 0, 0), V(s * APART.screw, 0, 0), { side: S, half, spin: V(1, 0, 0), kind: 'screw' }));
      // nylon ring faces the screw tip (inward, towards the robot)
      const n = new THREE.Group(); n.add(new THREE.Mesh(SG.nutHex, MAT.nut), new THREE.Mesh(SG.nutCollar, MAT.nylon));
      n.children[0].position.x = -2.5; n.children[1].position.x = -2.5; n.rotation.z = s > 0 ? Math.PI : 0; n.position.set(s * 212.2, y, z); cadMM.add(n);
      G.nuts.push(item(n, V(0, 0, z > 0 ? 40 : -40), V(s * APART.nut, 0, 0), { side: S, half, kind: 'nut' }));
    }
    for (const [kx, ky] of POSTS) G.postScrews.push(item(screw(V(s * kx, ky, 57), V(0, 0, -1), 16), V(0, 0, 80), V(s * APART.post[0], 0, APART.post[1] + 40), { side: S, spin: V(1, 0, 0), kind: 'postScrew' }));
  }
}

// ---------------------------------------------------------------- contact shadow
const CS = { size: 1.6, res: PHONE ? 256 : 512, far: 0.4, blur: 2.6, darkness: 1.25, opacity: 0.55 };
const csGroup = new THREE.Group(); csGroup.position.y = 0.0006; scene.add(csGroup);
const rtA = new THREE.WebGLRenderTarget(CS.res, CS.res), rtB = new THREE.WebGLRenderTarget(CS.res, CS.res);
const csPlane = new THREE.Mesh(new THREE.PlaneGeometry(CS.size, CS.size).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ map: rtA.texture, opacity: CS.opacity, transparent: true, depthWrite: false }));
csPlane.renderOrder = 1; csPlane.scale.y = -1; csGroup.add(csPlane);
const blurPlane = new THREE.Mesh(new THREE.PlaneGeometry(CS.size, CS.size).rotateX(Math.PI / 2)); blurPlane.visible = false; csGroup.add(blurPlane);
const csCam = new THREE.OrthographicCamera(-CS.size / 2, CS.size / 2, CS.size / 2, -CS.size / 2, 0, CS.far); csCam.rotation.x = Math.PI / 2; csGroup.add(csCam);
const depthMat = new THREE.MeshDepthMaterial(); depthMat.userData.darkness = { value: CS.darkness };
depthMat.onBeforeCompile = (sh) => { sh.uniforms.darkness = depthMat.userData.darkness; sh.fragmentShader = 'uniform float darkness;\n' + sh.fragmentShader.replace('gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );', 'gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) * darkness );'); };
depthMat.depthTest = false; depthMat.depthWrite = false;
const hBlur = new THREE.ShaderMaterial(HorizontalBlurShader), vBlur = new THREE.ShaderMaterial(VerticalBlurShader); hBlur.depthTest = vBlur.depthTest = false;
function blur(a) { blurPlane.visible = true; blurPlane.material = hBlur; hBlur.uniforms.tDiffuse.value = rtA.texture; hBlur.uniforms.h.value = a / 256; renderer.setRenderTarget(rtB); renderer.render(blurPlane, csCam); blurPlane.material = vBlur; vBlur.uniforms.tDiffuse.value = rtB.texture; vBlur.uniforms.v.value = a / 256; renderer.setRenderTarget(rtA); renderer.render(blurPlane, csCam); blurPlane.visible = false; }
let csDirty = true;
function drawShadow() {
  csPlane.visible = false; const lc = renderer.localClippingEnabled; renderer.localClippingEnabled = false;
  scene.overrideMaterial = depthMat; renderer.setRenderTarget(rtA); renderer.clear(); renderer.render(scene, csCam); scene.overrideMaterial = null;
  blur(CS.blur); blur(CS.blur * 0.4); renderer.setRenderTarget(null); renderer.localClippingEnabled = lc; csPlane.visible = true; csDirty = false;
}

// ---------------------------------------------------------------- camera: orbit of our own, flights between views
const view = { theta: 0.95, phi: 1.2, radius: 1.1, target: new THREE.Vector3(0, 0.09, 0) };
const goal = { theta: 0.95, phi: 1.2, radius: 1.1, target: new THREE.Vector3(0, 0.09, 0) };
const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
const wrap = (from, to) => from + ((((to - from) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
function fitK() { const a = camera.aspect; return a < 0.8 ? 1.55 : a < 1.15 ? 1.5 : a < 1.5 ? 1.2 : 1.05; }
// views: [theta, phi, radius, target in CAD mm]
const VIEWS = {
  hero: [1.2, 1.2, 1.2, [90, 0, 60]],
  rightLow: [1.15, 1.4, 0.74, [200, -40, 10]],
  right: [1.45, 1.33, 0.8, [205, -10, 15]],
  top: [1.02, 0.98, 0.78, [195, 0, 70]],
  plate: [1.42, 1.38, 0.66, [215, -80, 20]],
  wheel: [1.62, 1.42, 0.5, [215, 120, 5]],
  joint: [1.05, 0.9, 0.42, [205, 20, 55]],
  sign: [1.2, 1.1, 0.75, [200, 0, 105]],
  hidden: [0.55, 1.25, 0.55, [185, -168, 10]],
  apart: [1.18, 1.16, 1.15, [260, -10, 60]],
  left: [-1.45, 1.33, 0.8, [-205, -10, 15]],
};
function viewParams(v) { const [th, ph, r, t] = VIEWS[v]; return { theta: th, phi: ph, radius: r * fitK(), target: cad(...t) }; }
function aim(v) { const p = typeof v === 'string' ? viewParams(v) : v; goal.theta = wrap(view.theta, p.theta); goal.phi = p.phi; goal.radius = p.radius; goal.target.copy(p.target); wake(); }

let drag = null, spinHold = 0, downAt = null;
const ptrs = new Map(); let pinch = 0;
const zoomTo = (r) => { goal.radius = Math.min(2.6, Math.max(0.2, r)); spinHold = performance.now() + 8000; wake(); };
const spread = () => { const [a, b] = [...ptrs.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
canvas.addEventListener('pointerdown', (e) => {
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); canvas.setPointerCapture(e.pointerId); spinHold = Infinity;
  if (ptrs.size === 2) { drag = null; pinch = spread(); downAt = null; } else if (ptrs.size === 1) { followCam = false; drag = { x: e.clientX, y: e.clientY }; downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; }
});
canvas.addEventListener('pointermove', (e) => {
  if (!ptrs.has(e.pointerId)) { hover(e); return; }
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 2) { if (e.pointerType !== 'touch') { const d = spread(); if (pinch > 0 && d > 0) zoomTo(goal.radius * (pinch / d)); pinch = d; } return; }
  if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
  if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 5) { downAt = null; canvas.classList.add('grabbing'); }
  goal.theta -= dx * 0.008; goal.phi = Math.min(1.62, Math.max(0.2, goal.phi - dy * 0.006)); wake();
});
const endDrag = (e) => {
  ptrs.delete(e.pointerId); pinch = 0;
  if (e.type === 'pointerup' && downAt && performance.now() - downAt.t < 450) clickAt(e);
  downAt = null; canvas.classList.remove('grabbing');
  if (ptrs.size === 1) { const [p] = ptrs.values(); drag = { x: p.x, y: p.y }; } else { drag = null; spinHold = performance.now() + 8000; }
};
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('pointerleave', () => setHover(null));
let tpinch = 0; const tspread = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
canvas.addEventListener('touchstart', (e) => { if (e.touches.length === 2) { tpinch = tspread(e.touches); drag = null; downAt = null; e.preventDefault(); } }, { passive: false });
canvas.addEventListener('touchmove', (e) => { if (e.touches.length === 2) { e.preventDefault(); const d = tspread(e.touches); if (tpinch > 0 && d > 0) zoomTo(goal.radius * (tpinch / d)); tpinch = d; } }, { passive: false });
canvas.addEventListener('touchend', (e) => { if (e.touches.length < 2) tpinch = 0; });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); followCam = false; const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1; zoomTo(goal.radius * Math.exp(e.deltaY * k * (e.ctrlKey ? 0.01 : 0.0015))); }, { passive: false });
canvas.addEventListener('keydown', (e) => { const k = { ArrowLeft: [0.2, 0], ArrowRight: [-0.2, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] }[e.key]; if (k) { goal.theta += k[0]; goal.phi = Math.min(1.62, Math.max(0.2, goal.phi + k[1])); e.preventDefault(); wake(); } });
$('#zin').addEventListener('click', () => zoomTo(goal.radius * 0.8));
$('#zout').addEventListener('click', () => zoomTo(goal.radius * 1.25));

// ---------------------------------------------------------------- callouts with leader lines
const labels = $('#labels'), lsvg = $('#labels svg'); const NSV = 'http://www.w3.org/2000/svg';
let tags = [];
function setTags(list) {
  for (const t of tags) { t.p.remove(); t.l.remove(); t.c.remove(); } tags = [];
  for (const [title, line, at, mine] of list) {
    const p = document.createElement('p'); p.innerHTML = '<b></b><span></span>'; p.firstChild.textContent = title; p.lastChild.textContent = line; if (mine) p.className = 'mine'; labels.append(p);
    const l = document.createElementNS(NSV, 'line'), c = document.createElementNS(NSV, 'circle'); c.setAttribute('r', '2.6'); lsvg.append(l, c);
    tags.push({ p, l, c, at });
  }
}
const tv = new THREE.Vector3();
function placeTags(W, H) {
  if (!tags.length) return;
  const narrow = W < 640;
  const x0 = W - (narrow ? 128 : 230), gap = narrow ? 30 : 44, top = 90, bot = narrow && cardOpen ? card.offsetTop - 16 : H - (narrow ? 190 : 150);
  const ys = tags.map((t) => { tv.copy(typeof t.at === 'function' ? t.at() : t.at); tv.project(camera); t.x = (tv.x * 0.5 + 0.5) * W; t.y = (-tv.y * 0.5 + 0.5) * H; return t.y; });
  const order = tags.map((_, i) => i).sort((a, b) => ys[a] - ys[b]);
  const ly = order.map((i) => Math.max(top, ys[i]));
  for (let k = 1; k < ly.length; k++) ly[k] = Math.max(ly[k], ly[k - 1] + gap);
  const over = ly[ly.length - 1] - bot; if (over > 0) { ly[ly.length - 1] -= over; for (let k = ly.length - 2; k >= 0; k--) ly[k] = Math.min(ly[k], ly[k + 1] - gap); }
  order.forEach((i, k) => {
    const t = tags[i];
    t.p.style.transform = `translate(${x0.toFixed(1)}px,${(ly[k] - 16).toFixed(1)}px)`;
    t.l.setAttribute('x1', t.x); t.l.setAttribute('y1', t.y); t.l.setAttribute('x2', x0 - 7); t.l.setAttribute('y2', ly[k] - 7);
    t.c.setAttribute('cx', t.x); t.c.setAttribute('cy', t.y);
  });
}
const boxPoint = (obj, fx, fy, fz) => () => { const b = new THREE.Box3().setFromObject(obj); return new THREE.Vector3(b.min.x + (b.max.x - b.min.x) * fx, b.min.y + (b.max.y - b.min.y) * fy, b.min.z + (b.max.z - b.min.z) * fz); };
const wpos = (obj) => () => obj.getWorldPosition(new THREE.Vector3());

// ---------------------------------------------------------------- robot look
let robotMeshes = [];
function setGhost(on) { for (const m of robotMeshes) m.material = on ? ghostMat : m.userData.real; csDirty = true; wake(); }

// ---------------------------------------------------------------- lookups
const it = (n) => items.find((x) => x.obj.name === n);
const S2 = ['R', 'L'];
const lts = (h, s) => ['black', 'white', 'yellow', 'blue'].map((c) => it(`lt_${h}_${s}_${c}`)).filter(Boolean);
const dmg = () => [];   // the cracked plate is not shown
const posts = () => items.filter((x) => /^post\d/.test(x.obj.name));
const signs = () => items.filter((x) => /^sign_/.test(x.obj.name));
let style = 'plate';
function plateSet(h, s) { return style === 'lt' ? lts(h, s) : [it(`plate_${h}_${s}`)]; }

// ---------------------------------------------------------------- the build scrubber: one number from 0 (bare robot) to 7 (finished)
const STEPS = [
  { name: 'Bare robot', line: 'Our robot without guards. The wheels sit right at the edge, so they get hit first.', view: 'hero' },
  { name: 'Front body', line: 'Goes on the side of the frame and wraps around the wheels without touching them.', view: 'rightLow', tag: () => ['Front body half', '241 mm, 4 walls of PETG', boxPoint(P.body_front_R, 1, 0.8, 0.7), 1] },
  { name: 'Rear body', line: 'Slides into the front half. Two halves so each one fits on the printer.', view: 'right', tag: () => ['Rear body half', 'Dovetails into the front half', boxPoint(P.body_rear_R, 1, 0.8, 0.35), 1] },
  { name: 'Frame bolts', line: 'Four bolts hold the body to the frame. The plates cover them.', view: 'right', tag: () => ['Frame bolts', '4 × M4 × 16 per side', wpos(G.frame[0].obj), 1] },
  { name: 'Outer plates', line: 'The plates take the hits. If one breaks, just print a new one.', view: 'right', tag: () => ['Outer plates', 'Replaceable, 12 screws a side', boxPoint(P[style === 'lt' ? 'lt_rear_R_black' : 'plate_rear_R'], 1, 0.7, 0.4), 1] },
  { name: 'Plate screws', line: 'Twelve screws per side hold the plates. These are the only screws you undo to swap a plate.', view: 'right', tag: () => ['Plate screws', '12 × M4 × 16, flush', wpos(G.screws[0].obj), 1] },
  { name: 'Posts', line: 'Two posts per side drop into the top of the body, one screw each.', view: 'top', tag: () => ['Number plate posts', '16 mm square, 16.4 mm sockets', boxPoint(P.post2_R, 0.5, 1, 0.5), 1] },
  { name: 'Number plate', line: 'The number plate and its holder go on top. Same spot as before, a little higher.', view: 'hero', tag: () => ['Number plate', 'Same spot, 6 mm higher', boxPoint(P.sign_plate_R, 0.6, 0.9, 0.5), 0] },
];
function stepOf(x) {
  const n = x.obj.name, k = x.kind;
  if (n && n.startsWith('body_front')) return 1; if (n && n.startsWith('body_rear')) return 2;
  if (k === 'hidden') return x.half === 'front' ? 1 : 2; if (k === 'frame') return 3;
  if (n && /^(plate|lt)_/.test(n)) return 4; if (k === 'screw' || k === 'nut') return 5;
  if ((n && n.startsWith('post')) || k === 'postScrew') return 6; if (n && n.startsWith('sign')) return 7;
  return 0;
}
let scrub = 7, scrubGoal = 7, playing = false;
function partT(x, s) {
  const k = x.step; if (!k) return 0;
  let u = clamp01(s - (k - 1));
  if (x.order != null && x.count > 1) { const st = 0.55 / x.count; u = clamp01((u - x.order * st) / (1 - 0.55)); }
  else if (x.lag) u = clamp01((u - x.lag) / (1 - x.lag));
  return u;
}
function applyScrub(s) {
  for (const x of items) {
    if (!x.step) continue;
    if (/^(plate|lt)_/.test(x.obj.name)) { const [, h, sd] = x.obj.name.match(/_(front|rear)_(R|L)/); if (!plateSet(h, sd).includes(x)) { x.t = x.to = 0; place(x); continue; } }
    x.t = x.to = x.from = partT(x, s); place(x);
  }
  for (const x of dmg()) { x.t = x.to = 0; place(x); }
  csDirty = true;
}
function camAt(s) {
  const i = Math.min(STEPS.length - 2, Math.floor(s)), f = ease(clamp01(s - i));
  const a = viewParams(STEPS[i].view), b = viewParams(STEPS[i + 1].view);
  return { theta: a.theta + (wrap(a.theta, b.theta) - a.theta) * f, phi: a.phi + (b.phi - a.phi) * f, radius: a.radius + (b.radius - a.radius) * f, target: a.target.clone().lerp(b.target, f) };
}
const range = $('#scrub'), stepName = $('#stepname'), stepLine = $('#stepline'), playBtn = $('#play');
const ticks = $('#ticks');
ticks.innerHTML = STEPS.map((st, i) => `<button type="button" data-i="${i}"><i></i><span>${st.name}</span></button>`).join('');
ticks.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { closeCard(); stopPlay(); scrubGoal = +b.dataset.i; followCam = true; wake(); }));
let followCam = true, lastStep = -1;
range.addEventListener('input', () => { closeCard(); stopPlay(); scrub = scrubGoal = +range.value; followCam = true; wake(); });
function showStep(s) {
  const i = Math.round(s);
  range.value = s.toFixed(3); stage.style.setProperty('--prog', (s / 7 * 100).toFixed(2) + '%');
  ticks.querySelectorAll('button').forEach((b, k) => { b.classList.toggle('done', k <= s + 0.001); b.setAttribute('aria-current', String(k === i)); });
  if (i !== lastStep) {
    lastStep = i; const fin = i === 7 && !playing;
    stepName.textContent = fin ? 'Side guards' : STEPS[i].name;
    stepLine.textContent = fin ? 'Bolt-on guards that wrap the wheels, with the number plate on top. Drag the bar to build them, or tap a red dot to fly to a detail.' : STEPS[i].line;
    if (!cardOpen) setTags(!fin && STEPS[i].tag && Math.abs(s - i) < 0.5 ? [STEPS[i].tag()] : []);
  }
  pinsEl.classList.toggle('on', s > 6.98 && !cardOpen && !playing);
}
function stopPlay() { if (playing) lastStep = -1; playing = false; playBtn.textContent = 'Play'; playBtn.setAttribute('aria-label', 'Play the build'); }
playBtn.addEventListener('click', () => {
  if (playing) { stopPlay(); scrubGoal = scrub; return; }
  closeCard(); followCam = true;
  if (scrub > 6.98) { scrub = 0; applyScrub(0); }
  playing = true; playBtn.textContent = 'Pause'; scrubGoal = 7; wake();
});

// ---------------------------------------------------------------- hotspots and the card
const pinsEl = $('#pins'), card = $('#card'), cardTitle = $('#cardtitle'), cardText = $('#cardtext'), cardActs = $('#cardacts'), cardExtra = $('#cardextra');
let cardOpen = null;
const PINS = [
  { id: 'plate', label: 'Outer plates', at: () => cad(229, -110, 32) },
  { id: 'wheel', label: 'Wheel cover', at: () => cad(229, 120, 0) },
  { id: 'joint', label: 'Dovetail joint', at: () => cad(208, 20, 62) },
  { id: 'sign', label: 'Number plate', at: () => cad(215, 0, 140) },
  { id: 'hidden', label: 'Hidden screws', at: () => cad(229, -168, -10) },
];
pinsEl.innerHTML = PINS.map((p) => `<button type="button" data-pin="${p.id}"><i></i><span>${p.label}</span></button>`).join('');
pinsEl.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => openCard(b.dataset.pin)));
function placePins(W, H) {
  if (!pinsEl.classList.contains('on')) return;
  pinsEl.querySelectorAll('button').forEach((b, i) => {
    tv.copy(PINS[i].at()).project(camera); const x = (tv.x * 0.5 + 0.5) * W, y = (-tv.y * 0.5 + 0.5) * H;
    b.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; b.style.visibility = tv.z < 1 && x > 10 && x < W - 10 && y > 60 && y < H - 120 ? '' : 'hidden';
  });
}
// what each hotspot says, and what you can do there
const CARDS = {
  plate: { title: 'Outer plates', text: 'Thin plates that take the hits so the body does not have to. Six screws hold each one.', view: 'plate',
    acts: [['Lightning version', () => setStyle(style === 'lt' ? 'plate' : 'lt')]] },
  section: { title: 'Section', text: 'Slide the cut along the robot to see inside the guard and the space around each wheel.', view: 'right',
    acts: [['Front wheel', () => cutAt(-144)], ['Middle', () => cutAt(-12)], ['Rear wheel', () => cutAt(120)]], open: () => cutAt(-144) },
  wheel: { title: 'Wheel cover', text: 'Over each wheel the plate gets thin so the robot stays inside the 18 inch size limit.', view: 'wheel',
    acts: [['Cut through the wheel', () => toggleCut()]] },
  joint: { title: 'Dovetail joint', text: 'The two body halves slide together like puzzle pieces. Pull the guard apart to see every piece.', view: 'joint',
    acts: [['Pull the guard apart', () => toggleApart()]] },
  sign: { title: 'Number plate', text: 'The number plate sits in its holder on two posts per side. Same spot as before, a little higher.', view: 'sign',
    acts: [['Lift it off', () => toggleLift()]] },
  hidden: { title: 'Hidden screws', text: 'Some screws go in from inside the frame, behind the wheels. From outside you never see them.', view: 'hidden',
    acts: [['See through the robot', () => toggleSee()]] },
};
const PART_INFO = {
  body_front: ['Front body half', 'Wraps both wheel bays and carries the posts. 241 × 42 × 86 mm.'],
  body_rear: ['Rear body half', 'Dovetails into the front half. 172 × 41 × 86 mm.'],
  plate_front: ['Front outer plate', 'Covers the front wheel and wraps the front end. 203 mm long, six screws.'],
  plate_rear: ['Rear outer plate', 'Covers the rear wheel and wraps the rear end. 208 mm long, six screws.'],
  lt_front: ['Front lightning plate', 'Black plate with white, yellow and blue art set 0.6 mm into the face.'],
  lt_rear: ['Rear lightning plate', 'Black plate with white, yellow and blue art set 0.6 mm into the face.'],
  post: ['Number plate post', '16 × 16 × 34 mm, drops into a 16.4 mm socket, one M4 screw from the top.'],
  sign: ['Number plate', 'The team’s 37690 plate, 6 mm higher than before.'],
  holder: ['Number plate holder', 'The robot’s own printed holder that the number plate sits in, from the team’s CAD, raised with the plate.'],
  screw: ['Plate screw', 'M4 × 16 cap screw, flush in a 7.9 mm counterbore. Twelve per side.'],
  frame: ['Frame bolt', 'M4 × 16 into the side channel’s own holes. Four per side.'],
  hidden: ['Hidden screw', 'M4 × 12 from inside the channel, behind the wheel. Four per side.'],
  nut: ['Lock nut', 'Trapped in the body, so it never falls into the robot.'],
  postScrew: ['Post screw', 'M4 × 16 from the top of the post into the body.'],
};
function settle() { stopPlay(); if (scrub !== 7 || applied !== 7) { scrub = scrubGoal = 7; applyScrub(7); applied = 7; } }
function openCard(id, extra) {
  const c = CARDS[id]; settle(); resetSub(); cardOpen = id;
  cardTitle.textContent = c.title; cardText.textContent = c.text; cardExtra.textContent = ''; cardExtra.hidden = true;
  cardActs.innerHTML = ''; c.acts.forEach(([label, fn], i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (i === 0) b.className = 'run'; b.addEventListener('click', () => { fn(); markActs(); }); cardActs.append(b); });
  card.hidden = false; stage.classList.add('carded'); setTags([]); followCam = false; aim(c.view); showStep(scrub); if (c.open) c.open(); markActs();
}
function openPart(x) {
  const n = x.obj.name || '';
  const key = !n ? x.kind : /^post/.test(n) ? 'post' : /^sign_holder/.test(n) ? 'holder' : /^sign/.test(n) ? 'sign' : n.replace(/^dmg(wear)?_/, 'plate_').split('_').slice(0, 2).join('_');
  const info = PART_INFO[key] || ['Guard part', ''];
  stopPlay(); scrubGoal = scrub; resetSub(); cardOpen = 'part';
  cardTitle.textContent = info[0]; cardText.textContent = info[1]; cardExtra.hidden = true; cardActs.innerHTML = '';
  card.hidden = false; stage.classList.add('carded'); setTags([]); followCam = false; select(x);
  const b = new THREE.Box3().setFromObject(x.obj), c = b.getCenter(new THREE.Vector3());
  aim({ theta: view.theta, phi: view.phi, radius: Math.max(0.36, Math.min(goal.radius, 0.7)) * fitK(), target: c }); showStep(scrub);
}
function closeCard() { if (!cardOpen) return; resetSub(); cardOpen = null; card.hidden = true; stage.classList.remove('carded'); select(null); lastStep = -1; showStep(scrub); }
$('#cardclose').addEventListener('click', () => { closeCard(); aim('hero'); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && cardOpen) { closeCard(); aim('hero'); } });

// sub-actions, each a toggle that resetSub() undoes
const sub = { swap: false, cut: false, apart: false, lift: false, see: false };
function markActs() {
  const on = { 'Cut through the wheel': sub.cut, 'Pull the guard apart': sub.apart, 'Lift it off': sub.lift, 'See through the robot': sub.see, 'Lightning version': style === 'lt' };
  cardActs.querySelectorAll('button').forEach((b) => { if (b.textContent in on || b.dataset.k) b.setAttribute('aria-pressed', String(!!on[b.textContent])); });
}
function resetSub() {
  if (sub.cut) { clip.constant = 10; $('#cutbox').hidden = true; }
  if (sub.apart) { explGoal = 0; setGhost(false); }
  if (sub.lift) go(signs().concat(posts(), G.postScrews), 1, 0, 0, 700);
  if (sub.see) { setGhost(false); for (const x of items) if (x.obj.name) x.obj.traverse((m) => { if (m.isMesh && m.userData.base) m.material = m.userData.base; }); for (const x of G.hidden.concat(G.frame)) x.obj.children[0].material = x.obj.children[1].material = MAT.steel; }
  if (sub.swap) { clearTimeout(swapTimer); applyScrub(7); }
  for (const k in sub) sub[k] = false; setTags([]);
}
function toggleCut() {
  if (sub.cut) { resetSub(); aim('wheel'); return; }
  CUT.wide = false; sub.cut = true; $('#cutbox').hidden = false; $('#cut').value = 120; setCut(120);
}
const CUT = { y: 120, wide: false };
function cutAt(y) { CUT.wide = true; sub.cut = true; $('#cutbox').hidden = false; $('#cut').value = y; setCut(y); }
function setCut(y) {
  CUT.y = y; clip.constant = cadM.position.z - y / 1000; $('#cutv').textContent = `${Math.round(y)} mm`;
  const near = (c) => Math.abs(y - c) < 14;
  if (near(-144) || near(120)) setTags([
    ['3.2 mm', 'Around the tyre', cad(205, y, 56), 0], ['About 1.2 to 1.5 mm', 'Wheel to the 1.2 mm cover', cad(227.5, y, -6), 0],
    ['4 mm', 'Behind the wheel', cad(184, y, -30), 0], ['0.3 mm', 'Plate seat on the body', cad(221.5, y, 61.5), 0]]);
  else setTags([['Outer plate', 'Takes the hits', cad(226, y, 30), 1], ['Body half', 'Carries everything', cad(200, y, 20), 1], ['Side channel', 'goBILDA frame', cad(170, y, 10), 0]]);
  if (CUT.wide) aim({ theta: 0.3, phi: 1.3, radius: 0.72 * fitK(), target: cad(120, y, 30) });
  else aim({ theta: 0.22, phi: 1.36, radius: 0.4 * fitK(), target: cad(200, y, 15) });
}
$('#cut').addEventListener('input', (e) => setCut(+e.target.value));
function toggleApart() {
  if (sub.apart) { resetSub(); aim('joint'); return; }
  sub.apart = true; explGoal = 1; setGhost(true); aim('apart');
  setTags([
    ['Outer plates', 'Take the hits, swap in minutes', boxPoint(P[style === 'lt' ? 'lt_rear_R_black' : 'plate_rear_R'], 1, 0.75, 0.3), 1],
    ['Plate screws', '12 × M4 × 16, flush', wpos(G.screws.find((x) => x.side === 'R' && x.half === 'front').obj), 1],
    ['Number plate', 'Same spot, 6 mm higher', boxPoint(P.sign_plate_R, 0.5, 0.9, 0.5), 0],
    ['Posts', 'Drop into 16.4 mm sockets', boxPoint(P.post2_R, 0.5, 0.5, 0.5), 1],
    ['Body halves', 'Dovetailed, one per print bed', boxPoint(P.body_front_R, 1, 0.85, 0.35), 1],
    ['Frame bolts', '4 × M4 × 16 into the channel', wpos(G.frame.find((x) => x.side === 'R').obj), 1],
    ['Hidden screws', '4 × M4 × 12 from inside the channel', wpos(G.hidden.find((x) => x.side === 'R').obj), 1],
  ]);
}
function toggleLift() {
  if (sub.lift) { resetSub(); return; }
  sub.lift = true; go(signs(), 0.25, 0, 0, 800); go(posts(), 0.35, 250, 60, 800); go(G.postScrews, 0.2, 0, 60, 600);
  setTags([['Posts', 'Drop into 16.4 mm sockets', boxPoint(P.post2_R, 0.5, 0.3, 0.5), 1], ['Number plate', 'Rides on the posts', boxPoint(P.sign_plate_R, 0.6, 0.9, 0.5), 0]]);
}
function toggleSee() {
  if (sub.see) { resetSub(); return; }
  sub.see = true; setGhost(true);
  for (const x of items) if (x.obj.name) x.obj.traverse((m) => { if (m.isMesh) m.material = guardGhost; });
  for (const x of G.hidden.concat(G.frame)) x.obj.children[0].material = x.obj.children[1].material = MAT.hot;
  setTags([['Hidden screws', 'From inside the channel, behind the wheel', wpos(G.hidden.find((x) => x.side === 'R' && x.half === 'front').obj), 1], ['Frame bolts', 'Under the plates', wpos(G.frame.find((x) => x.side === 'R').obj), 1]]);
  aim({ theta: 0.75, phi: 1.2, radius: 0.85 * fitK(), target: cad(190, -40, 15) });
}
// the cracked plate swap, played as a short sequence in the card
let swapTimer = 0;
const SWAP = [
  ['After a hard match', 'Scuffs, a crack running out from a screw hole, a cracked edge over the rear wheel and a chipped front corner. The body underneath is untouched.'],
  ['Twelve screws out', 'The lock nuts stay trapped in the body, so nothing falls into the robot.'],
  ['Old plates off', 'They lift straight off. Wheels, bodies, posts and the number plate stay put.'],
  ['Fresh plates on', 'New plates seat on the body and the same twelve screws go back in. A spare set in the pit turns a cracked guard into a few minutes of work.'],
];
function runSwap() {
  resetSub(); sub.swap = true; if (style !== 'plate') setStyle('plate');
  const fresh = [it('plate_front_R'), it('plate_rear_R')], scr = G.screws.filter((x) => x.side === 'R'), d = dmg();
  const say = (i) => { cardExtra.hidden = false; cardExtra.innerHTML = '<b></b><span></span>'; cardExtra.firstChild.textContent = SWAP[i][0]; cardExtra.lastChild.textContent = SWAP[i][1]; };
  setT(fresh, 0); d.forEach((x) => x.away.copy(x.home).add(new THREE.Vector3(0.075, 0, 0))); setT(d, 1); setT(scr, 1); say(0); aim('rightLow');
  setTags([['Cracks and scuffs', 'From other robots, all match', boxPoint(P.dmg_front_R, 1, 0.6, 0.55), 0]]);
  const seq = [
    [2600, () => { setTags([]); say(1); aim('right'); go(scr, 0, 0, 45, 700); }],
    [2200, () => { say(2); d.forEach((x) => x.away.copy(x.home).add(new THREE.Vector3(0.2, 0.09, 0.04))); go(d, 0, 0, 0, 1100); }],
    [1700, () => { say(3); go(fresh, 1, 0, 200, 1000); go(scr, 1, 1200, 40, 650); }],
  ];
  let i = 0; const next = () => { if (i >= seq.length || !sub.swap) return; const [wait, fn] = seq[i++]; swapTimer = setTimeout(() => { fn(); wake(); next(); }, wait); };
  next(); wake();
}
function setStyle(s) {
  style = s; document.querySelectorAll('[data-s]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.s === s)));
  applyScrub(scrub); lastStep = -1; showStep(scrub);
  if (s === 'lt' && !cardOpen) aim('right');
  csDirty = true; wake();
}
document.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => { setStyle(b.dataset.s); markActs(); }));
$('#leftbtn').addEventListener('click', () => { closeCard(); followCam = false; spinHold = performance.now() + 10000; aim('left'); });
$('#cutbtn').addEventListener('click', () => openCard('section'));

// ---------------------------------------------------------------- picking: hover lights a guard part, a click names it
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let pickables = [], hovered = null, selected = null;
function pickAt(e) {
  const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera); const hit = ray.intersectObjects(pickables.filter((m) => m.visible && m.parent.visible && (!m.parent.parent || m.parent.parent.visible)), false).find((h) => clip.constant > 5 || clip.distanceToPoint(h.point) >= 0);
  if (!hit) return null; let o = hit.object; while (o && !o.userData.item) o = o.parent; return o ? o.userData.item : null;
}
const litCache = new Map();
function lit(m) { let c = litCache.get(m); if (!c) { c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; c.emissive = new THREE.Color(0xe2231a); c.emissiveIntensity = 0.22; litCache.set(m, c); } return c; }
function paint(x, on) { if (!x) return; x.obj.traverse((m) => { if (m.isMesh && m.userData.base) m.material = on ? lit(m.userData.base) : m.userData.base; }); }
function setHover(x) { if (x === hovered) return; if (hovered && hovered !== selected) paint(hovered, false); hovered = x; if (x) paint(x, true); canvas.style.cursor = x ? 'pointer' : ''; wake(); }
function select(x) { if (selected && selected !== x) paint(selected, false); selected = x; if (x) paint(x, true); wake(); }
let hoverRaf = 0;
function hover(e) { if (PHONE || drag) return; if (hoverRaf) return; hoverRaf = requestAnimationFrame(() => { hoverRaf = 0; setHover(pickAt(e)); }); }
function clickAt(e) { const x = pickAt(e); if (x) openPart(x); else if (cardOpen === 'part') { closeCard(); } }


// ---------------------------------------------------------------- the parts shelf under the viewer: every part, tap to find it on the robot
const SHELF = [
  { key: 'body_front', nodes: ['body_front_R'], count: '2 per robot', size: '241 × 42 × 86 mm' },
  { key: 'body_rear', nodes: ['body_rear_R'], count: '2 per robot', size: '172 × 41 × 86 mm' },
  { key: 'plate_front', nodes: ['plate_front_R'], count: '2 per robot', size: '203 mm long' },
  { key: 'plate_rear', nodes: ['plate_rear_R'], count: '2 per robot', size: '208 mm long' },
  { key: 'lt_front', nodes: ['lt_front_R_black', 'lt_front_R_white', 'lt_front_R_yellow', 'lt_front_R_blue'], count: 'Bonus, 4 colours', size: 'Swaps for the orange plate', lt: true },
  { key: 'lt_rear', nodes: ['lt_rear_R_black', 'lt_rear_R_white', 'lt_rear_R_yellow', 'lt_rear_R_blue'], count: 'Bonus, 4 colours', size: 'Swaps for the orange plate', lt: true },
  { key: 'post', nodes: ['post1_R'], count: '4 per robot', size: '16 × 16 × 34 mm' },
  { key: 'sign', nodes: ['sign_plate_R', 'sign_digits_R'], count: '2 per robot', size: '6 mm higher than before' },
  { key: 'holder', nodes: ['sign_holder_R'], count: '2 per robot', size: 'Holds the number plate' },
  { key: 'screw', kind: 'screw', count: '24 per robot', size: 'M4 × 16' },
  { key: 'frame', kind: 'frame', count: '8 per robot', size: 'M4 × 16' },
  { key: 'hidden', kind: 'hidden', count: '8 per robot', size: 'M4 × 12' },
  { key: 'postScrew', kind: 'postScrew', count: '4 per robot', size: 'M4 × 16' },
  { key: 'nut', kind: 'nut', count: '24 per robot', size: 'M4 lock nut' },
];
function buildShelf() {
  const host = $('#shelf'); if (!host) return;
  const S = 360, rt = new THREE.WebGLRenderTarget(S, S, { samples: 4 }); rt.texture.colorSpace = THREE.SRGBColorSpace;
  const ts = new THREE.Scene(); ts.environment = scene.environment; ts.environmentIntensity = 0.75;
  const k2 = new THREE.DirectionalLight(0xffffff, 2.2); k2.position.set(1, 2, 1.5); ts.add(k2);
  const tc = new THREE.PerspectiveCamera(26, 1, 0.001, 10);
  const px = new Uint8Array(S * S * 4), cv = document.createElement('canvas'); cv.width = cv.height = S; const cx = cv.getContext('2d'); const id = cx.createImageData(S, S);
  const prevTM = renderer.toneMapping;
  for (const e of SHELF) {
    const g = new THREE.Group();
    const src = e.kind ? [items.find((x) => x.kind === e.kind && x.side === 'R').obj] : e.nodes.map((n) => P[n]).filter(Boolean);
    if (!src.length) continue;
    for (const o of src) { o.updateWorldMatrix(true, true); o.traverse((m) => { if (!m.isMesh) return; const mat = (m.userData.base || m.material).clone(); mat.clippingPlanes = null; const c = new THREE.Mesh(m.geometry, mat); c.matrixAutoUpdate = false; c.matrix.copy(m.matrixWorld); g.add(c); }); }
    ts.add(g);
    const b = new THREE.Box3().setFromObject(g), ctr = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length() / 2;
    const dir = new THREE.Vector3(1, 0.55, e.kind ? 0.35 : 0.8).normalize();
    tc.position.copy(ctr).addScaledVector(dir, r / Math.sin(THREE.MathUtils.degToRad(13)) * 1.02); tc.lookAt(ctr); tc.near = r * 0.1; tc.far = r * 20; tc.updateProjectionMatrix();
    renderer.setRenderTarget(rt); renderer.setClearColor(0xffffff, 0); renderer.clear(); renderer.render(ts, tc); renderer.readRenderTargetPixels(rt, 0, 0, S, S, px); renderer.setRenderTarget(null);
    for (let y = 0; y < S; y++) id.data.set(px.subarray((S - 1 - y) * S * 4, (S - y) * S * 4), y * S * 4);
    cx.putImageData(id, 0, 0);
    ts.remove(g);
    const info = PART_INFO[e.key] || [e.title, e.text];
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'tile' + (e.lt ? ' bonus' : '');
    btn.innerHTML = '<img alt=""><b></b><span></span><em></em>';
    btn.querySelector('img').src = cv.toDataURL('image/png'); btn.querySelector('b').textContent = e.title || info[0];
    btn.querySelector('span').textContent = e.count; btn.querySelector('em').textContent = e.size;
    btn.addEventListener('click', () => shelfPick(e));
    btn.addEventListener('pointerenter', () => { const x = shelfItem(e); if (x && !cardOpen) setHover(x); });
    btn.addEventListener('pointerleave', () => { if (!cardOpen) setHover(null); });
    host.append(btn);
  }
  renderer.setClearColor(0x000000, 0); renderer.toneMapping = prevTM; rt.dispose();
}
function shelfItem(e) { return e.kind ? items.find((x) => x.kind === e.kind && x.side === 'R' && (x.kind !== 'screw' || x.half === 'front')) : it(e.nodes[0]); }
function shelfPick(e) {
  stage.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
  if (e.lt && style !== 'lt') setStyle('lt'); else if (/^plate/.test(e.key) && style !== 'plate') setStyle('plate');
  settle(); const x = shelfItem(e); if (!x) return;
  openPart(x);
  const small = !!e.kind || e.key === 'post';
  if (small) {   // small parts sit inside or behind others: fade everything else so the part shows where it lives
    sub.see = true; setGhost(true);
    for (const y of items) if (y !== x) y.obj.traverse((m) => { if (m.isMesh && y.obj.name) m.material = guardGhost; });
  }
  aim({ theta: 1.2, phi: 1.15, radius: (small ? 0.5 : 0.75) * fitK(), target: new THREE.Box3().setFromObject(x.obj).getCenter(new THREE.Vector3()) });
}

// ---------------------------------------------------------------- loop
let visible = true, awake = 0, raf = 0, last = performance.now();
new IntersectionObserver((e) => { visible = e[0].isIntersecting; if (visible) wake(); }).observe(stage);
function wake() { awake = performance.now() + 700; if (!raf) raf = requestAnimationFrame(tick); }
function tick(t) {
  raf = 0; const dt = Math.min(0.05, (t - last) / 1000); last = t; now = t;
  // scrubber: playing walks it forward at an even pace; a tick click eases it to the step
  if (playing) { scrubGoal = 7; scrub = Math.min(7, scrub + dt / (reduce ? 0.01 : 2.4)); if (scrub >= 7) { scrub = 7; stopPlay(); } }
  else if (scrub !== scrubGoal) { scrub = Math.abs(scrub - scrubGoal) < 0.002 ? scrubGoal : damp(scrub, scrubGoal, 3.2, dt); }
  const scrubbing = playing || scrub !== scrubGoal;
  if (ready && !cardOpen && (scrubbing || applied !== scrub)) { applyScrub(scrub); applied = scrub; showStep(scrub); if (followCam) { const c = camAt(scrub); goal.theta = wrap(view.theta, c.theta); goal.phi = c.phi; goal.radius = c.radius; goal.target.copy(c.target); } }
  if (expl !== explGoal) { expl = Math.abs(expl - explGoal) < 0.002 ? explGoal : damp(expl, explGoal, 5, dt); csDirty = true; }
  const busy = stepItems() || expl !== explGoal || scrubbing;
  const idleSpin = !cardOpen && !playing && scrub > 6.98 && !drag && t > spinHold && !reduce;
  if (idleSpin) goal.theta += dt * 0.1;
  view.theta = damp(view.theta, goal.theta, 4, dt); view.phi = damp(view.phi, goal.phi, 4, dt); view.radius = damp(view.radius, goal.radius, 4, dt);
  view.target.set(damp(view.target.x, goal.target.x, 4, dt), damp(view.target.y, goal.target.y, 4, dt), damp(view.target.z, goal.target.z, 4, dt));
  const moving = Math.abs(vlift - (stage.classList.contains('narrow') && cardOpen ? 0.2 : 0)) + Math.abs(view.theta - goal.theta) + Math.abs(view.phi - goal.phi) + Math.abs(view.radius - goal.radius) + view.target.distanceTo(goal.target) > 1e-4;
  // on a phone the card sits over the lower half, so the picture slides up out of its way
  const lift = stage.classList.contains('narrow') && cardOpen ? 0.2 : 0; vlift = damp(vlift, lift, 5, dt); if (Math.abs(vlift - lift) < 1e-3) vlift = lift;
  const W0 = canvas.clientWidth, H0 = canvas.clientHeight;
  if (vlift > 0) camera.setViewOffset(W0, H0, 0, H0 * vlift, W0, H0); else if (camera.view && camera.view.enabled) camera.clearViewOffset();
  camera.position.setFromSphericalCoords(view.radius, view.phi, view.theta).add(view.target); camera.lookAt(view.target);
  if (busy) csDirty = true;
  if (csDirty && !busy) drawShadow();
  renderer.render(scene, camera);
  const W = canvas.clientWidth, H = canvas.clientHeight; placeTags(W, H); placePins(W, H);
  if (visible && (busy || moving || idleSpin || t < awake || csDirty)) raf = requestAnimationFrame(tick);
}
let applied = -1, ready = false, vlift = 0;
function resize() { const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); stage.classList.toggle('narrow', w < 640); wake(); }
new ResizeObserver(resize).observe(stage);

// ---------------------------------------------------------------- boot
(async () => {
  resize();
  const partsInfo = fetch('/hub/data/parts.json').then((r) => r.json()).then((d) => d.parts).catch(() => ({}));
  const [rb, ab, gb] = await Promise.all([gunzipParts(PHONE ? LITE : FULL), gunzipParts([ADDONS]), fetchBytes(GUARDS).then((u) => u.buffer)]);
  loadTxt.textContent = 'Putting the robot together';
  const [rg, ag, gg] = await Promise.all([parse(rb), parse(ab), parse(gb)]);
  const robot = rg.scene; robot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(robot), c = box.getCenter(new THREE.Vector3());
  robot.position.set(-c.x, -box.min.y, -c.z); world.add(robot);
  cadM.position.set(-0.00015, 0.05504, -0.034);   // CAD frame to hub frame, measured on the full model
  const drop = new Set(['guard', 'cradle', 'plate', 'digits']);
  const addons = ag.scene; const kill = [], cradles = [], oldPlate = new THREE.Box3();
  addons.traverse((o) => {
    if (!o.isMesh) return;
    const name = o.material && o.material.name;
    if (name === 'cradle') { cradles.push(o); kill.push(o); return; }
    if (name === 'plate') { o.updateMatrixWorld(true); oldPlate.expandByObject(o); }
    if (drop.has(name)) { kill.push(o); return; }
    if (name === 'c(0.01, 0.01, 0.01)') {        // black: the old posts and sockets sit outside the side channel; hubs and wires inside it
      const g = o.geometry, pos = g.attributes.position; if (!g.index) g.setIndex([...Array(pos.count).keys()]); const idx = g.index; o.updateMatrixWorld(true);
      const keep = [], a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
      for (let i = 0; i < idx.count; i += 3) {
        a.fromBufferAttribute(pos, idx.getX(i)).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(pos, idx.getX(i + 1)).applyMatrix4(o.matrixWorld); d.fromBufferAttribute(pos, idx.getX(i + 2)).applyMatrix4(o.matrixWorld);
        if (Math.abs((a.x + b.x + d.x) / 3) < 0.181) keep.push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
      }
      g.setIndex(keep);
    }
  });
  kill.forEach((o) => o.parent.remove(o));
  world.add(addons);
  const info = await partsInfo, RUBBER = new Set(['Intake Roller', '48mm Gecko Wheel', '72mm Gecko Wheel', 'Flywheel']);
  const rubber = cappable(phys(0x0b0b0c, { roughness: 0.92 }), 0x3a3b3d);
  for (const n of robot.children) { const i = info[n.name]; if (i && RUBBER.has(i[2])) n.traverse((o) => { if (o.isMesh) o.userData.rubber = true; }); }
  const copies = new Map();
  for (const root of [robot, addons]) root.traverse((o) => {
    if (!o.isMesh) return;
    if (o.userData.rubber) { o.material = rubber; o.userData.real = rubber; robotMeshes.push(o); return; }
    let m = copies.get(o.material);
    if (!m) { m = o.material.clone(); cappable(m, (m.color ? m.color.clone() : new THREE.Color(0x777777)).multiplyScalar(0.8).getHex()); copies.set(o.material, m); }
    o.material = m; o.userData.real = m; robotMeshes.push(o);
  });
  for (const o of gg.scene.children.slice()) {
    if (o.name.startsWith('dmg')) continue;
    const n = o.name; P[n] = o; cadM.add(o);
    const mat = n.startsWith('body') ? MAT.body : n.startsWith('plate') ? MAT.plate : n.startsWith('dmgwear') ? MAT.wear : n.startsWith('dmg') ? MAT.worn : n.startsWith('post') ? MAT.post
      : n.startsWith('sign_digits') ? MAT.digits : n.startsWith('sign_plate') ? MAT.sign : n.startsWith('lt_') ? MAT['lt_' + n.split('_')[3]] : MAT.body;
    o.traverse((m) => { if (m.isMesh) m.material = mat; });
    const bb = new THREE.Box3().setFromObject(o); const s = bb.min.x + bb.max.x > 0 ? 1 : -1;
    const mm = (x, y = 0) => new THREE.Vector3(s * x / 1000, y / 1000, 0);
    // guards drop in from above (and a little outside), not sideways through the wheels
    let away = mm(50, 190), apart = mm(APART.body);
    if (/^(plate|lt|dmg)/.test(n)) { away = mm(40, 170); apart = mm(APART.plate); }
    if (n.startsWith('post')) { away = mm(0, 80); apart = mm(APART.post[0], APART.post[1]); }
    if (n.startsWith('sign')) { away = mm(0, 110); apart = mm(APART.sign[0], APART.sign[1]); }
    item(o, away, apart, { side: s > 0 ? 'R' : 'L' });
  }
  // The number plate holder: the real cradle from the robot's Fusion add-ons, moved up with the new number plate.
  world.updateMatrixWorld(true);
  const lift = new THREE.Box3().setFromObject(P.sign_plate_R).min.y - (oldPlate.isEmpty() ? 0 : oldPlate.min.y);
  for (const o of cradles) {
    const src = o.geometry.clone().applyMatrix4(o.matrixWorld); src.translate(-cadM.position.x, lift - cadM.position.y, -cadM.position.z);
    const g = src.index ? src.toNonIndexed() : src; const pos = g.attributes.position;
    for (const s of [1, -1]) {
      const keep = [];
      for (let i = 0; i < pos.count; i += 3) if (s * (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) > 0) keep.push(i, i + 1, i + 2);
      if (!keep.length) continue;
      const part = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(g.attributes)) { const arr = new a.array.constructor(keep.length * a.itemSize); keep.forEach((v, j) => { for (let c = 0; c < a.itemSize; c++) arr[j * a.itemSize + c] = a.array[v * a.itemSize + c]; }); part.setAttribute(k, new THREE.BufferAttribute(arr, a.itemSize, a.normalized)); }
      const mesh = new THREE.Mesh(part, MAT.holder); mesh.name = `sign_holder_${s > 0 ? 'R' : 'L'}`; P[mesh.name] = mesh; cadM.add(mesh);
      item(mesh, new THREE.Vector3(0, 0.11, 0), new THREE.Vector3(s * APART.sign[0] / 1000, (APART.sign[1] - 30) / 1000, 0), { side: s > 0 ? 'R' : 'L' });
    }
  }
  buildScrews();
  // which step each part belongs to, and its place in that step's stagger
  const groups = {};
  for (const x of items) { x.step = stepOf(x); x.obj.userData.item = x; const key = x.step + (x.kind || 'part'); (groups[key] = groups[key] || []).push(x); }
  for (const list of Object.values(groups)) if (list[0].kind) list.forEach((x, i) => { x.order = i; x.count = list.length; });
  for (const x of items) if (/^body_rear|plate_rear|lt_rear/.test(x.obj.name || '')) x.lag = 0.15;
  for (const x of items) x.obj.traverse((m) => { if (m.isMesh) { m.userData.base = m.material; pickables.push(m); } });

  $('#load').hidden = true; stage.classList.add('ready');
  const h = viewParams('hero'); view.theta = goal.theta = h.theta - 0.5; view.phi = goal.phi = h.phi; view.radius = h.radius * 1.15; goal.radius = h.radius; view.target.copy(h.target); goal.target.copy(h.target);
  spinHold = performance.now() + 2500;
  ready = true; applyScrub(7); applied = 7;
  try { buildShelf(); } catch (err) { console.error(err); } showStep(7); range.value = 7;
  wake();
})().catch((e) => { loadTxt.textContent = 'The robot could not load here: ' + e.message; console.error(e); });
