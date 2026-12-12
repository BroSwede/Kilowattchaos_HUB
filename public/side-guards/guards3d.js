// Side guards, version 27, on the hub's own robot.
// The robot is the hub's full StarterBot model (every part from goBILDA's STEP, nothing decimated) plus the team's add-ons
// from its Fusion assembly, loaded from the same files the hub uses. Only the old guards, sign cradles, posts and signs are
// taken out; Eric's V27 guards go in their place. Phones get the hub's own light copy, as the hub does.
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

const FULL = { parts: [0, 1, 2, 3].map((i) => `/hub/model/starterbot-full.glb.gz.part${i}.bin`), bytes: 107308093, glb: 186775304 };
const LITE = { parts: ['/hub/play/model/lite.glb.gz.bin'], bytes: 0 };
const ADDONS = PHONE ? '/hub/play/model/addons.glb.gz.bin' : '/hub/play/model/addons-full.glb.gz.bin';
const GUARDS = new URL('./assets/v27.glb', import.meta.url).href;

// ---------------------------------------------------------------- download
const bar = $('#load i b'), loadTxt = $('#load span');
const got = { n: 0, total: (PHONE ? 3427011 : FULL.bytes) + (PHONE ? 1944475 : 7076467) + 1382892 };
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

// ---------------------------------------------------------------- renderer and scene (the wrist viewer's white-page look)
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

// everything lives in the hub's frame: robot bottom centre at the origin, y up, front of the robot toward +z
const world = new THREE.Group(); scene.add(world);
const cadM = new THREE.Group(); world.add(cadM);                   // the CAD frame in metres (x right, y up, z = -CAD y)
const cadMM = new THREE.Group(); cadMM.rotation.x = -Math.PI / 2; cadMM.scale.setScalar(0.001); cadM.add(cadMM);   // CAD millimetres, z up
const cad = (x, y, z) => new THREE.Vector3(x / 1000, z / 1000, -y / 1000).add(cadM.position);

// ---------------------------------------------------------------- section plane and the ghost look
const clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 10);
function cappable(m, cap) {
  m.clippingPlanes = [clip]; m.side = THREE.DoubleSide;
  const c = new THREE.Color(cap);
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { prev && prev.call(m, sh, r); sh.uniforms.capColor = { value: c }; sh.fragmentShader = 'uniform vec3 capColor;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif(!gl_FrontFacing){ gl_FragColor = vec4(capColor, 1.0); }'); };
  m.customProgramCacheKey = () => 'cap1';
  return m;
}
// the wrist viewer's x-ray: only the silhouette edges of the robot stay, so the guard parts read on their own
const ghostMat = new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(0x24272c) }, amount: { value: 1 } },
  vertexShader: 'varying vec3 vN; varying vec3 vV;\n#include <clipping_planes_pars_vertex>\nvoid main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv;\n vec4 mvPosition = mv;\n#include <clipping_planes_vertex>\n}',
  fragmentShader: 'uniform vec3 color; uniform float amount; varying vec3 vN; varying vec3 vV;\n#include <clipping_planes_pars_fragment>\nvoid main(){\n#include <clipping_planes_fragment>\n float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); float a = clamp((0.03 + 0.34 * pow(f, 2.4)) * amount, 0.0, 1.0); gl_FragColor = vec4(color, a);\n#include <colorspace_fragment>\n}',
  transparent: true, depthWrite: false, clipping: true, clippingPlanes: [clip], side: THREE.DoubleSide,
});

// ---------------------------------------------------------------- the guard's own materials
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
  sign: cappable(phys(0xa3191a, { roughness: 0.5 }), 0xd06a5a),
  digits: cappable(phys(0xf2f2ee, { roughness: 0.5 }), 0xf2f2ee),
  steel: cappable(new THREE.MeshStandardMaterial({ color: 0xb9bcc1, roughness: 0.28, metalness: 1 }), 0x777b80),
  nut: cappable(new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.35, metalness: 1 }), 0x8a6d2c),
  dark: new THREE.MeshBasicMaterial({ color: 0x141516, clippingPlanes: [clip] }),
};

// ---------------------------------------------------------------- part bookkeeping
// Every guard piece has a home, a place it comes from while it is put on (away), and a place in the pulled-apart view.
const items = [];
function item(obj, away, apart, info = {}) {
  const it = { obj, home: obj.position.clone(), away: obj.position.clone().add(away), apart: info.side === 'L' ? new THREE.Vector3() : apart.clone(), t: 0, from: 0, to: 0, start: 0, dur: 900, spin: info.spin || null, q0: obj.quaternion.clone(), ...info };
  obj.visible = false; items.push(it); return it;
}
const P = {};
let expl = 0, explGoal = 0;
let now = 0;
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
function place(it) {
  const e = ease(it.t);
  it.obj.position.lerpVectors(it.away, it.home, e).addScaledVector(it.apart, expl);
  if (it.spin) it.obj.quaternion.copy(it.q0).multiply(new THREE.Quaternion().setFromAxisAngle(it.spin, (1 - e) * 24));
}
function go(list, to, delay = 0, stagger = 0, dur) {
  [].concat(list).filter(Boolean).forEach((it, i) => { it.from = it.t; it.to = to; it.start = now + delay + i * stagger; if (dur) it.dur = dur; if (to > 0) it.obj.visible = true; });
}
function setNow(list, t) { [].concat(list).filter(Boolean).forEach((it) => { it.t = it.from = it.to = t; it.obj.visible = t > 0.001; place(it); }); }
function stepItems() {
  let busy = false;
  for (const it of items) {
    if (it.t !== it.to && now >= it.start) {
      const k = Math.min(1, (now - it.start) / (reduce ? 1 : it.dur)); it.t = it.from + (it.to - it.from) * k;
      if (k >= 1) { it.t = it.to; if (it.t === 0) it.obj.visible = false; }
      busy = true;
    } else if (it.t !== it.to) busy = true;
    place(it);
  }
  return busy;
}

// ---------------------------------------------------------------- screws, in CAD mm
const SG = {
  head: new THREE.CylinderGeometry(3.5, 3.5, 4, 32).rotateZ(-Math.PI / 2).translate(-2, 0, 0),
  sock: new THREE.CylinderGeometry(1.6, 1.6, 0.4, 6).rotateZ(-Math.PI / 2).translate(-4.05, 0, 0),
  nut: new THREE.CylinderGeometry(4.04, 4.04, 5, 6).rotateZ(-Math.PI / 2),
};
const shafts = {}; const shaft = (L) => shafts[L] || (shafts[L] = new THREE.CylinderGeometry(1.95, 1.95, L, 16).rotateZ(-Math.PI / 2).translate(L / 2, 0, 0));
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function screw(pos, dir, L) {
  const g = new THREE.Group(); g.add(new THREE.Mesh(SG.head, MAT.steel), new THREE.Mesh(shaft(L), MAT.steel), new THREE.Mesh(SG.sock, MAT.dark));
  g.quaternion.setFromUnitVectors(V(1, 0, 0), dir); g.position.copy(pos); cadMM.add(g); return g;
}
const HIDDEN = [[-168, 13.7], [-168, -13.7], [144, 13.7], [144, -13.7]];
const FRAME = [[-64, -16], [8, 16], [40, -16], [40, 16]];
const COLS = { front: [-205, -83, -35.7], rear: [11.7, 59, 181] };
const ROWS = [50, -12];
const POSTS = [[195, -32.9], [195, 36]];
const XO = 228.56;
// how far each layer moves out in the pulled-apart view (CAD mm, along +x on the right side)
const APART = { body: 40, frame: 70, hidden: -40, plate: 120, screw: 175, nut: 40, post: [70, 60], sign: [70, 120] };
const G = { hidden: [], frame: [], screws: [], nuts: [], postScrews: [] };
function buildScrews() {
  for (const s of [1, -1]) {
    const S = s > 0 ? 'R' : 'L';
    for (const [y, z] of HIDDEN) G.hidden.push(item(screw(V(s * 177.6, y, z), V(s, 0, 0), 12), V(-s * 45, 0, 0), V(s * APART.hidden, 0, 0), { side: S, half: y < 20 ? 'front' : 'rear', spin: V(1, 0, 0) }));
    for (const [y, z] of FRAME) G.frame.push(item(screw(V(s * 188.2, y, z), V(-s, 0, 0), 16), V(s * 45, 0, 0), V(s * APART.frame, 0, 0), { side: S, spin: V(1, 0, 0) }));
    for (const half of ['front', 'rear']) for (const y of COLS[half]) for (const z of ROWS) {
      G.screws.push(item(screw(V(s * (XO - 4.6), y, z), V(-s, 0, 0), 16), V(s * 55, 0, 0), V(s * APART.screw, 0, 0), { side: S, half, spin: V(1, 0, 0) }));
      const n = new THREE.Mesh(SG.nut, MAT.nut); n.position.set(s * 212.2, y, z); cadMM.add(n);
      G.nuts.push(item(n, V(0, 0, z > 0 ? 40 : -40), V(s * APART.nut, 0, 0), { side: S, half }));
    }
    for (const [kx, ky] of POSTS) G.postScrews.push(item(screw(V(s * kx, ky, 57), V(0, 0, -1), 16), V(0, 0, 80), V(s * APART.post[0], 0, APART.post[1] + 40), { side: S, spin: V(1, 0, 0) }));
  }
}

// ---------------------------------------------------------------- contact shadow (the wrist viewer's, drawn once per change)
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

// ---------------------------------------------------------------- camera: an orbit of our own (the page keeps the mouse wheel)
const view = { theta: 0.95, phi: 1.2, radius: 1.1, target: new THREE.Vector3(0, 0.09, 0) };
const goal = { theta: 0.95, phi: 1.2, radius: 1.1, target: new THREE.Vector3(0, 0.09, 0) };
const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
function aim(theta, phi, radius, target) { goal.theta = view.theta + ((((theta - view.theta) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI; goal.phi = phi; goal.radius = radius; goal.target.copy(target); wake(); }
let drag = null, spinHold = 0;
// one finger or the mouse turns the robot; two fingers pinch to zoom; the mouse wheel or a trackpad pinch zooms on desktop
const ptrs = new Map(); let pinch = 0;
const zoomTo = (r) => { goal.radius = Math.min(2.6, Math.max(0.22, r)); spinHold = performance.now() + 6000; wake(); };
const spread = () => { const [a, b] = [...ptrs.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
canvas.addEventListener('pointerdown', (e) => {
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); canvas.setPointerCapture(e.pointerId); spinHold = Infinity;
  if (ptrs.size === 2) { drag = null; pinch = spread(); } else if (ptrs.size === 1) { drag = { x: e.clientX, y: e.clientY }; canvas.style.cursor = 'grabbing'; }
});
canvas.addEventListener('pointermove', (e) => {
  if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 2) { if (e.pointerType !== 'touch') { const d = spread(); if (pinch > 0 && d > 0) zoomTo(goal.radius * (pinch / d)); pinch = d; } return; }
  if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
  goal.theta -= dx * 0.008; goal.phi = Math.min(1.62, Math.max(0.2, goal.phi - dy * 0.006)); wake();
});
const endDrag = (e) => { ptrs.delete(e.pointerId); pinch = 0; if (ptrs.size === 1) { const [p] = ptrs.values(); drag = { x: p.x, y: p.y }; } else { drag = null; canvas.style.cursor = ''; spinHold = performance.now() + 6000; } };
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
// on touch screens the page keeps one-finger vertical scrolling, so the pinch is read from touch events, which can stop the browser's own zoom
let tpinch = 0; const tspread = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
canvas.addEventListener('touchstart', (e) => { if (e.touches.length === 2) { tpinch = tspread(e.touches); drag = null; e.preventDefault(); } }, { passive: false });
canvas.addEventListener('touchmove', (e) => { if (e.touches.length === 2) { e.preventDefault(); const d = tspread(e.touches); if (tpinch > 0 && d > 0) zoomTo(goal.radius * (tpinch / d)); tpinch = d; } }, { passive: false });
canvas.addEventListener('touchend', (e) => { if (e.touches.length < 2) tpinch = 0; });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1; zoomTo(goal.radius * Math.exp(e.deltaY * k * (e.ctrlKey ? 0.01 : 0.0015))); }, { passive: false });
canvas.addEventListener('keydown', (e) => { const k = { ArrowLeft: [0.2, 0], ArrowRight: [-0.2, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] }[e.key]; if (k) { goal.theta += k[0]; goal.phi = Math.min(1.62, Math.max(0.2, goal.phi + k[1])); e.preventDefault(); wake(); } });
$('#zin').addEventListener('click', () => { goal.radius = Math.max(0.28, goal.radius * 0.8); wake(); });
$('#zout').addEventListener('click', () => { goal.radius = Math.min(2.4, goal.radius * 1.25); wake(); });

// ---------------------------------------------------------------- callouts (the wrist viewer's named parts with leader lines)
const labels = $('#labels'), lsvg = $('#labels svg'); const NSV = 'http://www.w3.org/2000/svg';
let tags = [];
function setTags(list) {
  for (const t of tags) { t.p.remove(); t.l.remove(); t.c.remove(); } tags = [];
  for (const [title, line, at, mine] of list) {
    const p = document.createElement('p'); p.innerHTML = `<b></b><span></span>`; p.firstChild.textContent = title; p.lastChild.textContent = line; if (mine) p.className = 'mine'; labels.append(p);
    const l = document.createElementNS(NSV, 'line'), c = document.createElementNS(NSV, 'circle'); c.setAttribute('r', '2.6'); lsvg.append(l, c);
    tags.push({ p, l, c, at });
  }
}
const tv = new THREE.Vector3();
function placeTags(W, H) {
  if (!tags.length) return;
  const narrow = W < 640, x0 = W - (narrow ? 128 : 230), gap = narrow ? 30 : 44, top = 70, bot = H - (narrow ? 150 : 110);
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
const centerOf = (obj) => () => new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3());
const pointOn = (obj, fx, fy, fz) => () => { const b = new THREE.Box3().setFromObject(obj); return new THREE.Vector3(b.min.x + (b.max.x - b.min.x) * fx, b.min.y + (b.max.y - b.min.y) * fy, b.min.z + (b.max.z - b.min.z) * fz); };

// ---------------------------------------------------------------- robot look: real colours, or ghosted
let robotMeshes = [];
let ghost = 0, ghostGoal = 0;
function setGhost(on) {
  ghostGoal = on ? 1 : 0;
  for (const m of robotMeshes) m.material = on ? ghostMat : m.userData.real;
  csDirty = true; wake();
}

// ---------------------------------------------------------------- states
const it = (n) => items.find((x) => x.obj.name === n);
const S2 = ['R', 'L'];
const bodies = (h) => S2.map((s) => it(`body_${h}_${s}`));
const plates = (h) => S2.map((s) => it(`plate_${h}_${s}`));
const lts = (h, s) => ['black', 'white', 'yellow', 'blue'].map((c) => it(`lt_${h}_${s}_${c}`)).filter(Boolean);
const dmg = () => ['dmg_front_R', 'dmg_rear_R', 'dmgwear_front_R', 'dmgwear_rear_R'].map(it);
const posts = () => items.filter((x) => /^post\d/.test(x.obj.name));
const signs = () => items.filter((x) => /^sign_/.test(x.obj.name));
const pick = (list, f) => list.filter(f);
let style = 'plate';
function platesFor(h, s) { return style === 'lt' ? lts(h, s) : [it(`plate_${h}_${s}`)]; }
function allPlateItems() { return items.filter((x) => /^(plate|lt|dmg|dmgwear)_/.test(x.obj.name)); }

function built(n, quick) {
  const f = quick ? (l, t) => setNow(l, t) : go;
  const want = (k) => (k <= n ? 1 : 0);
  f(bodies('front'), want(1), 0, 0, 900); f(pick(G.hidden, (x) => x.half === 'front'), want(1), want(1) ? 650 : 0, 90, 700);
  f(bodies('rear'), want(2), 0, 0, 900); f(pick(G.hidden, (x) => x.half === 'rear'), want(2), want(2) ? 650 : 0, 90, 700);
  f(G.frame, want(3), 0, 70, 700);
  for (const x of allPlateItems()) { const [, h, s] = x.obj.name.match(/_(front|rear)_(R|L)/) || []; const mine = platesFor(h, s).includes(x); f(x, mine ? want(4) : 0, mine && h === 'rear' && !quick ? 250 : 0, 0, 900); }
  f(G.screws, want(5), 0, 22, 650); f(G.nuts, want(5), 0, 22, 450);
  f(posts(), want(6), 0, 90, 800); f(G.postScrews, want(6), want(6) ? 600 : 0, 90, 600);
  f(signs(), want(7), 0, 0, 900);
}

const VIEWS = {
  hero: [0.95, 1.18, 1.05, [0, 0.085, 0]],
  right: [1.42, 1.32, 0.82, [0.2, 0.06, -0.01]],
  rightLow: [1.12, 1.42, 0.78, [0.2, 0.05, 0.03]],
  left: [-1.42, 1.32, 0.82, [-0.2, 0.06, -0.01]],
  apart: [1.18, 1.16, 1.12, [0.24, 0.08, 0.0]],
  top: [1.0, 0.95, 0.85, [0.19, 0.11, 0.0]],
};
function viewTo(v) { const [th, ph, r, t] = VIEWS[v]; aim(th, ph, r * fitK(), new THREE.Vector3(...t).add(new THREE.Vector3(0, 0, 0))); }
function fitK() { const a = camera.aspect; return a < 0.8 ? 2 : a < 1.15 ? 1.5 : a < 1.5 ? 1.2 : 1.05; }

const BUILD = [
  ['The robot as it drives today', 'The hub’s robot with the team’s add-ons, minus the old guards. The mecanum wheels sit right at the edge of the frame, so the first thing another robot hits is a wheel.', 'hero'],
  ['Front body half', 'Slides onto the side channel and wraps both wheel bays with 3.2 mm of air around the tyre. Two M4 × 12 screws come in from inside the channel, into nuts hidden in the body wall.', 'rightLow'],
  ['Rear body half', 'Locks to the front half with a dovetail, so the two act like one long part but each fits a 256 mm print bed. Two more hidden screws hold it.', 'right'],
  ['Frame bolts', 'Four M4 × 16 bolts go into the side channel’s own holes. Their heads end up under the plates, so nothing sticks out to snag.', 'right'],
  ['Outer plates', 'The part that takes the hits. They seat on the body with a 0.3 mm gap, wrap the front and rear ends, and cover the wheels. Their seam sits 32 mm away from the body joint.', 'right'],
  ['Plate screws', 'Twelve flush M4 × 16 cap screws per side bite into lock nuts trapped in the body. These are the only screws you touch to change a plate.', 'right'],
  ['Number plate posts', 'Two posts per side drop into 16.4 mm sockets, one M4 screw each. A bent post is a small reprint, not a new guard.', 'top'],
  ['Number plate', 'The team number goes back on the posts, 6 mm higher than before. Both sides together: 4 bodies, 4 plates, 4 posts, 44 screws.', 'hero'],
];
const SWAP = [
  ['After a hard match', 'Scuffs along the plates, a crack running out from a screw hole, a cracked edge over the rear wheel and a chipped front corner. The body underneath is untouched, because the plates took the hit.', 'rightLow'],
  ['Twelve screws out', 'Back out the twelve cap screws on that side. The lock nuts stay trapped in the body, so nothing falls into the robot.', 'right'],
  ['Old plates off', 'The plates lift straight off. Wheels, bodies, posts and the number plate all stay where they are.', 'right'],
  ['Fresh plates on', 'New plates seat on the body and the same twelve screws go back in. A spare set in the pit turns a cracked guard into a few minutes of work.', 'right'],
];
let mode = 'build', step = 0, timer = 0;
const spec = $('#spec'), ttl = $('#ttl'), cap = $('#cap'), cnt = $('#cnt');
function say(t, c, n) { ttl.textContent = t; cap.textContent = c; cnt.textContent = n || ''; }
function setSteps(list, i) {
  step = Math.max(0, Math.min(list.length - 1, i));
  const [t, c, v] = list[step]; say(t, c, `${step + 1} / ${list.length}`); viewTo(v);
  $('#prev').disabled = step === 0; $('#next').disabled = step === list.length - 1;
}
function swapState(n) {
  const fresh = [it('plate_front_R'), it('plate_rear_R')];
  const scr = pick(G.screws, (x) => x.side === 'R');
  const d = dmg();
  if (n === 0) { built(7, true); setNow(fresh, 0); setNow(d, 1); setNow(scr, 1); d.forEach((x) => x.away.copy(x.home).add(new THREE.Vector3(0.075, 0, 0))); }
  if (n === 1) { setNow(fresh, 0); setNow(d, 1); go(scr, 0, 0, 45, 700); }
  if (n === 2) { setNow(scr, 0); setNow(fresh, 0); d.forEach((x) => x.away.copy(x.home).add(new THREE.Vector3(0.2, 0.09, 0.04))); go(d, 0, 0, 0, 1100); }
  if (n === 3) { setNow(d, 0); go(fresh, 1, 0, 200, 1000); go(scr, 1, 1200, 40, 650); }
}
const RUN = {
  build: { list: BUILD, enter() { setGhost(false); explGoal = 0; setTags([]); built(0, true); }, step(i) { built(i); } },
  swap: { list: SWAP, enter() { setGhost(false); explGoal = 0; setTags([]); style = 'plate'; markStyle(); }, step(i) { swapState(i); } },
};
function setMode(m) {
  clearInterval(timer); timer = 0; $('#play').textContent = 'Play';
  mode = m; clip.constant = 10;
  stage.dataset.mode = m;
  document.querySelectorAll('[data-m]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === m)));
  if (RUN[m]) { RUN[m].enter(); RUN[m].step(0); setSteps(RUN[m].list, 0); }
  if (m === 'build') { const L = BUILD.length - 1; built(L, true); setSteps(BUILD, L); }   // the guard starts finished, number plate on; Play walks through it
  if (m === 'apart') {
    built(7, true); setGhost(true); explGoal = 1;
    say('The guard, pulled apart', 'Every part of the right side guard, in the order it goes on. The robot fades back to an outline so the guard reads on its own.');
    const r = (n) => P[n];
    setTags([
      ['Outer plates', 'Take the hits, swap in minutes', pointOn(r(style === 'lt' ? 'lt_rear_R_black' : 'plate_rear_R'), 1, 0.75, 0.3), 1],
      ['Plate screws', '12 × M4 × 16, flush', () => G.screws.find((x) => x.side === 'R' && x.half === 'front').obj.getWorldPosition(new THREE.Vector3()), 1],
      ['Number plate', 'Same spot, 6 mm higher', pointOn(r('sign_plate_R'), 0.5, 0.9, 0.5), 0],
      ['Posts', 'Drop into 16.4 mm sockets', centerOf(r('post2_R')), 1],
      ['Body halves', 'Dovetailed, one per print bed', pointOn(r('body_front_R'), 1, 0.85, 0.35), 1],
      ['Frame bolts', '4 × M4 × 16 into the channel', () => G.frame.find((x) => x.side === 'R').obj.getWorldPosition(new THREE.Vector3()), 1],
      ['Hidden screws', '4 × M4 × 12 from inside the channel', () => G.hidden.find((x) => x.side === 'R').obj.getWorldPosition(new THREE.Vector3()), 1],
    ]);
    viewTo('apart');
  }
  if (m === 'section') {
    built(7, true); setGhost(false); explGoal = 0; setCut(CUT.y, true);
    say('Cut it open', 'Slide the cut along the robot. Coloured faces are where the cut passes through a part. The tight spots are over the wheels, where the cover must clear a spinning tyre and stay inside the 18 inch limit.');
  }
  if (m !== 'section') { if (m !== 'apart') setTags([]); }
  wake();
}
// section
const CUT = { y: -144 };
function setCut(y, fly) {
  CUT.y = y; clip.constant = cadM.position.z - y / 1000;   // the plane keeps z <= constant: the part of the robot behind the cut
  $('#cutv').textContent = `${Math.round(y)} mm`;
  const near = (c) => Math.abs(y - c) < 14;
  if (near(-144) || near(120)) setTags([
    ['3.2 mm', 'Around the tyre', cad(205, y, 56), 0],
    ['About 1.2 to 1.5 mm', 'Wheel to the 1.2 mm cover', cad(227.5, y, -6), 0],
    ['4 mm', 'Behind the wheel', cad(184, y, -30), 0],
    ['0.3 mm', 'Plate seat on the body', cad(221.5, y, 61.5), 0],
  ]);
  else setTags([['Outer plate', 'Orange', cad(226, y, 30), 1], ['Body half', 'Charcoal', cad(200, y, 20), 1], ['Side channel', 'goBILDA', cad(170, y, 10), 0]]);
  if (fly) aim(0.38, 1.38, 0.62 * fitK(), cad(205, y, 10));
  wake();
}
function markStyle() { document.querySelectorAll('[data-s]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.s === style))); }
function setStyle(s) {
  style = s; markStyle();
  if (mode === 'swap') setMode('build');
  for (const h of ['front', 'rear']) for (const sd of S2) { const showOrange = s === 'plate'; setNow(it(`plate_${h}_${sd}`), showOrange ? 1 : 0); setNow(lts(h, sd), showOrange ? 0 : 1); }
  setNow(dmg(), 0);
  if (mode === 'build') { setSteps(BUILD, 7); built(7, true); }
  if (mode === 'apart') setMode('apart');
  if (s === 'lt') { say('Lightning plates', 'A drop-in set of outer plates in four colours: a black plate, white KILOWATT, yellow CHAOS and bolts, blue electricity. The art is 0.6 mm deep and prints face down, so the colours land in the first three layers.'); if (mode !== 'apart') viewTo('right'); }
  csDirty = true; wake();
}
document.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.m)));
document.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => setStyle(b.dataset.s)));
document.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => viewTo(b.dataset.v)));
$('#prev').addEventListener('click', () => { stopPlay(); const r = RUN[mode]; if (r) { setSteps(r.list, step - 1); r.step(step); } });
$('#next').addEventListener('click', () => { stopPlay(); const r = RUN[mode]; if (r) { setSteps(r.list, step + 1); r.step(step); } });
function stopPlay() { clearInterval(timer); timer = 0; $('#play').textContent = 'Play'; }
$('#play').addEventListener('click', () => {
  const r = RUN[mode]; if (!r) return; if (timer) return stopPlay();
  if (step >= r.list.length - 1) { setSteps(r.list, 0); r.step(0); }
  $('#play').textContent = 'Pause';
  timer = setInterval(() => { if (step >= r.list.length - 1) return stopPlay(); setSteps(r.list, step + 1); r.step(step); wake(); }, 3300);
});
$('#cut').addEventListener('input', (e) => setCut(+e.target.value));
document.querySelectorAll('[data-cut]').forEach((b) => b.addEventListener('click', () => { $('#cut').value = b.dataset.cut; setCut(+b.dataset.cut, true); }));

// ---------------------------------------------------------------- loop
let visible = true, awake = 0, raf = 0, last = performance.now();
new IntersectionObserver((e) => { visible = e[0].isIntersecting; if (visible) wake(); }).observe(stage);
function wake() { awake = performance.now() + 700; if (!raf) raf = requestAnimationFrame(tick); }
function tick(t) {
  raf = 0; const dt = Math.min(0.05, (t - last) / 1000); last = t; now = t;
  if (expl !== explGoal) { expl = Math.abs(expl - explGoal) < 0.002 ? explGoal : damp(expl, explGoal, 5, dt); csDirty = true; }
  const busy = stepItems() || expl !== explGoal;
  const idleSpin = mode === 'build' && (step === 0 || step === BUILD.length - 1) && !timer && !drag && t > spinHold && !reduce;
  if (idleSpin) goal.theta += dt * 0.12;
  view.theta = damp(view.theta, goal.theta, 5, dt); view.phi = damp(view.phi, goal.phi, 5, dt); view.radius = damp(view.radius, goal.radius, 5, dt);
  view.target.set(damp(view.target.x, goal.target.x, 5, dt), damp(view.target.y, goal.target.y, 5, dt), damp(view.target.z, goal.target.z, 5, dt));
  const moving = Math.abs(view.theta - goal.theta) + Math.abs(view.phi - goal.phi) + Math.abs(view.radius - goal.radius) + view.target.distanceTo(goal.target) > 1e-4;
  camera.position.setFromSphericalCoords(view.radius, view.phi, view.theta).add(view.target); camera.lookAt(view.target);
  if (busy) csDirty = true;
  if (csDirty && !busy) drawShadow();
  renderer.render(scene, camera);
  placeTags(canvas.clientWidth, canvas.clientHeight);
  if (visible && (busy || moving || idleSpin || t < awake || csDirty)) raf = requestAnimationFrame(tick);
}
function resize() { const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); stage.classList.toggle('narrow', w < 640); wake(); }
new ResizeObserver(resize).observe(stage);

// ---------------------------------------------------------------- boot
(async () => {
  resize();
  const robotJob = PHONE ? gunzipParts(LITE.parts) : gunzipParts(FULL.parts);
  const addJob = gunzipParts([ADDONS]);
  const guardJob = fetchBytes(GUARDS).then((u) => u.buffer);
  const [rb, ab, gb] = await Promise.all([robotJob, addJob, guardJob]);
  loadTxt.textContent = 'Putting the robot together';
  const [rg, ag, gg] = await Promise.all([parse(rb), parse(ab), parse(gb)]);

  // the hub's robot, placed exactly as the hub places it: bottom centre at the origin
  const robot = rg.scene; robot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(robot), c = box.getCenter(new THREE.Vector3());
  const off = new THREE.Vector3(-c.x, -box.min.y, -c.z);
  robot.position.copy(off); world.add(robot);
  cadM.position.set(-0.00015, 0.05504, -0.034); // CAD frame to hub frame, measured on the full model (its file is in the CAD frame; the hub centres it)
  // the team's add-ons are already in the hub frame; leave out the old guards, cradles, posts and signs
  const drop = new Set(['guard', 'cradle', 'plate', 'digits']);
  const addons = ag.scene; const kill = [];
  addons.traverse((o) => {
    if (!o.isMesh) return;
    const name = o.material && o.material.name;
    if (drop.has(name)) { kill.push(o); return; }
    if (name === 'c(0.01, 0.01, 0.01)') {        // black: the old posts and sockets sit outside the side channel, the hubs and wires inside it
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
  robotMeshes = [];
  const copies = new Map();
  for (const root of [robot, addons]) root.traverse((o) => {
    if (!o.isMesh) return;
    let m = copies.get(o.material);
    if (!m) { m = o.material.clone(); cappable(m, (m.color ? m.color.clone() : new THREE.Color(0x777777)).multiplyScalar(0.8).getHex()); copies.set(o.material, m); }
    o.material = m; o.userData.real = m; robotMeshes.push(o);
  });

  // Eric's V27 parts, in the CAD frame (metres)
  for (const o of gg.scene.children.slice()) {
    const n = o.name; P[n] = o; cadM.add(o);
    const mat = n.startsWith('body') ? MAT.body : n.startsWith('plate') ? MAT.plate : n.startsWith('dmgwear') ? MAT.wear : n.startsWith('dmg') ? MAT.worn : n.startsWith('post') ? MAT.post
      : n.startsWith('sign_digits') ? MAT.digits : n.startsWith('sign_plate') ? MAT.sign : n.startsWith('lt_') ? MAT['lt_' + n.split('_')[3]] : MAT.body;
    o.traverse((m) => { if (m.isMesh) m.material = mat; });
    const bb = new THREE.Box3().setFromObject(o); const s = bb.min.x + bb.max.x > 0 ? 1 : -1;
    const mm = (x, y = 0) => new THREE.Vector3(s * x / 1000, y / 1000, 0);
    let away = mm(90), apart = mm(APART.body);
    if (n.startsWith('body_rear')) { away = mm(90); apart = mm(APART.body); }
    if (/^(plate|lt|dmg)/.test(n)) { away = mm(75); apart = mm(APART.plate); }
    if (n.startsWith('post')) { away = mm(0, 70); apart = mm(APART.post[0], APART.post[1]); }
    if (n.startsWith('sign')) { away = mm(0, 90); apart = mm(APART.sign[0], APART.sign[1]); }
    item(o, away, apart, { side: s > 0 ? 'R' : 'L' });
  }
  buildScrews();

  $('#load').hidden = true; stage.classList.add('ready');
  view.theta = goal.theta = VIEWS.hero[0]; view.phi = goal.phi = VIEWS.hero[1]; view.radius = goal.radius = VIEWS.hero[2] * fitK(); view.target.set(...VIEWS.hero[3]); goal.target.copy(view.target);
  spinHold = performance.now() + 1500;
  setMode('build');
  // open on the finished guard, number plate on; Play or Back walks through how it goes on
  setSteps(BUILD, BUILD.length - 1); built(BUILD.length - 1, true);
  say('Side guards, version 27', 'Bolt-on guards that wrap the mecanum wheels, with the number plate on its posts. Press Play to watch them go on, or pull them apart to see every part.', '');
  viewTo('hero');
})().catch((e) => { loadTxt.textContent = 'The robot could not load here: ' + e.message; console.error(e); });
