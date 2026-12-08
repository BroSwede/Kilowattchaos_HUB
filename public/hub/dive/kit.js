// Shared 3D kit for the "How it's made" deep dives: one small three.js stage plus the
// building blocks (gears, wires, moving electrons, labels) every chapter models with.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export { THREE };

export const C = {
  volt: '#E8F542', ink: '#222624', steel: '#B4B9BB', iron: '#6E7577', dark: '#34393A', black: '#1D2021',
  copper: '#C9773B', brass: '#C9A64B', alu: '#CDD0CF', red: '#D8452B', blue: '#2E63D6', green: '#3E9A5B',
  power: '#C42D6B', orange: '#F07A2A', teal: '#0E8F9E', white: '#F4F4F0', ore: '#A6502F', hot: '#FF8A2A',
};

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (k) => { const x = clamp(k, 0, 1); return x * x * (3 - 2 * x); };
// 0..1 progress of `k` through the window [a, b].
export const span = (k, a, b) => clamp((k - a) / (b - a), 0, 1);
export const TAU = Math.PI * 2;

export function mat(color, o = {}) {
  const m = new (o.coat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({
    color, roughness: o.rough ?? 0.5, metalness: o.metal ?? 0,
    transparent: o.opacity !== undefined && o.opacity < 1, opacity: o.opacity ?? 1,
    side: o.double ? THREE.DoubleSide : THREE.FrontSide,
  });
  if (o.glow) { m.emissive = new THREE.Color(o.glow === true ? color : o.glow); m.emissiveIntensity = o.glowPower ?? 0.6; }
  if (o.opacity !== undefined && o.opacity < 1) m.depthWrite = false;
  if (o.coat) { m.clearcoat = o.coat; m.clearcoatRoughness = 0.25; }
  return m;
}
// Moulded or painted surface: colour under a thin glossy coat.
export const plastic = (color, rough = 0.45, coat = 0.5) => mat(color, { rough, coat });

// ---- Detailed parts, modelled in Blender (scripts/blender) and shipped as one small file.
// Each part is a named node: its own axis runs along Y and it is centred where it would be held.
let partsReady = null, PARTS = null;
const COAT = { black_plastic: 0.35, hub_body: 0.3, xt_yellow: 0.5, cell_sleeve: 0.7, pack_wrap: 0.9, machine_yellow: 0.6, machine_white: 0.6, wheel_yellow: 0.4, rev_orange: 0.4, volt: 0.5, cream: 0.3, magnet_n: 0.5, pcb: 0.6 };
export function loadParts() {
  partsReady ??= new GLTFLoader().loadAsync(new URL('./parts.glb', import.meta.url).href).then((gltf) => {
    const mats = new Map();
    PARTS = {};
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      let m = mats.get(o.material);
      if (!m) {
        const src = o.material, coat = COAT[src.name];
        m = coat ? new THREE.MeshPhysicalMaterial({ color: src.color, roughness: src.roughness, metalness: src.metalness, clearcoat: coat, clearcoatRoughness: 0.28, transparent: src.transparent, opacity: src.opacity }) : src;
        m.name = src.name;
        if (m.metalness > 0.5) m.envMapIntensity = 1.25;
        if (src.name === 'cell_sleeve') m.side = THREE.DoubleSide;
        m.userData.shared = true;
        mats.set(src, m);
      }
      o.material = m;
      o.userData.keepGeo = true;
    });
    for (const n of gltf.scene.children) PARTS[n.name] = n;
    return PARTS;
  });
  return partsReady;
}
// A fresh copy of a Blender part. `o.scale` is a number or [x, y, z]; `o.axis` lays its Y axis along 'x' or 'z'.
export function part(name, o = {}) {
  const src = PARTS && PARTS[name];
  const g = new THREE.Group();
  if (!src) return g;
  const c = src.clone(true);
  c.position.set(0, 0, 0);
  if (o.tint) c.traverse((m) => { if (m.isMesh && (!o.only || m.material.name === o.only)) { m.material = m.material.clone(); m.material.color.set(o.tint); m.material.userData.shared = false; } });
  g.add(c);
  if (o.axis === 'x') c.rotation.z = -Math.PI / 2;
  else if (o.axis === 'z') c.rotation.x = Math.PI / 2;
  if (o.scale) Array.isArray(o.scale) ? c.scale.set(...o.scale) : c.scale.setScalar(o.scale);
  if (o.pos) g.position.set(...o.pos);
  return g;
}
// ---- Real CAD: whole products converted straight from the maker's STEP file (millimetres, every face kept).
const MODELS = {};
export function loadModel(file) {
  return (MODELS[file] ??= new GLTFLoader().loadAsync(new URL(`./models/${file}`, import.meta.url).href).then((gltf) => {
    gltf.scene.traverse((o) => { if (o.isMesh) { o.userData.keepGeo = true; o.material.userData.shared = true; } });
    return gltf.scene;
  }));
}
export const metal = (color, rough = 0.35) => mat(color, { metal: 0.85, rough });
const asMat = (c, o) => (c && c.isMaterial ? c : mat(c, o));

export function mesh(geo, material, pos, rot) {
  const m = new THREE.Mesh(geo, material);
  if (pos) m.position.set(pos[0], pos[1], pos[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  return m;
}
// Cylinder along `axis` ('x' | 'y' | 'z'). `r` can be [top, bottom].
export function cyl(r, h, color, o = {}) {
  const [r1, r2] = Array.isArray(r) ? r : [r, r];
  const g = new THREE.CylinderGeometry(r1, r2, h, o.seg ?? 40, 1, !!o.open, o.start ?? 0, o.theta ?? TAU);
  if (o.axis === 'x') g.rotateZ(-Math.PI / 2);
  else if (o.axis === 'z') g.rotateX(Math.PI / 2);
  return mesh(g, asMat(color, o), o.pos);
}
export function box(w, h, d, color, o = {}) {
  const r = o.r ?? Math.min(w, h, d) * 0.12;
  const g = r > 0 ? new RoundedBoxGeometry(w, h, d, 3, r) : new THREE.BoxGeometry(w, h, d);
  return mesh(g, asMat(color, o), o.pos);
}
// An invisible block: something to grab where the visible model is too thin or too detailed to hit.
export function ghost(w, h, d, pos) {
  const m = mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), pos);
  m.userData.noShadow = true;
  return m;
}
// A machine bench: dark top plate on an aluminium frame. Top surface sits at `y`.
export function bench(w, d, y, h = 1.1) {
  const leg = () => metal(C.alu, 0.4);
  const g = group(box(w, 0.14, d, mat('#2B2F30', { rough: 0.55, metal: 0.4 }), { r: 0.04, pos: [0, y - 0.07, 0] }), box(w - 0.5, 0.08, d - 0.5, leg(), { r: 0.02, pos: [0, y - h * 0.7, 0] }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.2, h, 0.2, leg(), { r: 0.03, pos: [sx * (w / 2 - 0.22), y - 0.14 - h / 2, sz * (d / 2 - 0.22)] }), cyl(0.16, 0.08, C.black, { pos: [sx * (w / 2 - 0.22), y - 0.18 - h, sz * (d / 2 - 0.22)], seg: 16 }));
  return g;
}
export function ball(r, color, o = {}) {
  return mesh(new THREE.SphereGeometry(r, o.seg ?? 20, o.seg ? Math.ceil(o.seg / 2) : 12), asMat(color, o), o.pos);
}
export function group(...kids) {
  const g = new THREE.Group();
  for (const k of kids) if (k) g.add(k);
  return g;
}

// ---- Gears. Teeth are centred on angle 0, 1 pitch, 2 pitches... so chapters can mesh them by phase.
function toothRing(teeth, rRoot, rTip, a0 = 0) {
  const pts = [];
  const p = TAU / teeth;
  const prof = [[-0.5, 0], [-0.3, 0], [-0.16, 1], [0.16, 1], [0.3, 0]];
  for (let i = 0; i < teeth; i++) {
    for (const [f, tip] of prof) {
      const a = a0 + (i + f) * p, r = tip ? rTip : rRoot;
      pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
    }
  }
  return pts;
}
const extrude = (shape, depth, bevel = 0) => {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 24 });
  g.translate(0, 0, -depth / 2);
  return g;
};
// External spur gear in the XY plane, `width` thick along Z.
export function gearGeo({ teeth, pitchR, m, width, bore = 0, hex = false }) {
  const s = new THREE.Shape(toothRing(teeth, pitchR - 1.2 * m, pitchR + 0.95 * m));
  if (bore > 0) {
    const h = new THREE.Path();
    if (hex) { for (let i = 0; i <= 6; i++) { const a = (i / 6) * TAU; h[i ? 'lineTo' : 'moveTo'](Math.cos(a) * bore, Math.sin(a) * bore); } }
    else h.absarc(0, 0, bore, 0, TAU, true);
    s.holes.push(h);
  }
  return extrude(s, width);
}
// Internal ring gear: teeth point inward. A tooth is centred on angle 0.
export function ringGeo({ teeth, pitchR, m, width, outerR }) {
  const s = new THREE.Shape();
  s.absarc(0, 0, outerR, 0, TAU, false);
  const pts = toothRing(teeth, pitchR + 1.2 * m, pitchR - 0.95 * m).reverse();
  const h = new THREE.Path();
  pts.forEach((p, i) => h[i ? 'lineTo' : 'moveTo'](p.x, p.y));
  h.closePath();
  s.holes.push(h);
  return extrude(s, width);
}
// Any flat outline [[x, y], ...] pushed out along Z, with optional round holes [[x, y, r], ...].
export function plateGeo(outline, depth, holes = [], bevel = 0) {
  const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const [x, y, r] of holes) { const h = new THREE.Path(); h.absarc(x, y, r, 0, TAU, true); s.holes.push(h); }
  return extrude(s, depth, bevel);
}

export function curveOf(points, closed = false) {
  return new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])), closed, 'catmullrom', 0.12);
}
export function tube(points, r, color, o = {}) {
  const curve = (points instanceof THREE.Curve) ? points : curveOf(points, o.closed);
  return mesh(new THREE.TubeGeometry(curve, o.steps ?? (Array.isArray(points) ? Math.max(24, points.length * 12) : 96), r, 10, !!o.closed), asMat(color, o));
}

// Glowing dots that run along a curve: electrons in a wire, ions in a cell, chips off a drill.
export class Flow {
  constructor(points, count, { color = C.volt, size = 0.09, closed = false } = {}) {
    this.curve = (points instanceof THREE.Curve) ? points : curveOf(points, closed);
    this.count = count;
    this.phase = 0;
    const m = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    this.object = new THREE.InstancedMesh(new THREE.SphereGeometry(size, 10, 8), m, count);
    this.object.frustumCulled = false;
    this.tmp = new THREE.Object3D();
    this.advance(0);
  }
  advance(d) {
    this.phase = (((this.phase + d) % 1) + 1) % 1;
    for (let i = 0; i < this.count; i++) {
      this.curve.getPointAt((i / this.count + this.phase) % 1, this.tmp.position);
      this.tmp.updateMatrix();
      this.object.setMatrixAt(i, this.tmp.matrix);
    }
    this.object.instanceMatrix.needsUpdate = true;
  }
}

// Make everything under `obj` fade together. Materials are cloned once so shared ones stay untouched.
export function fade(obj, opacity) {
  obj.visible = opacity > 0.01;
  obj.traverse((o) => {
    if (!o.isMesh) return;
    if (!o.userData.fadeMat) { o.material = o.material.clone(); o.material.userData.shared = false; o.userData.fadeMat = true; o.userData.baseOpacity = o.material.opacity; }
    o.castShadow = opacity > 0.5 && o.userData.baseOpacity > 0.9;
    const v = opacity * o.userData.baseOpacity;
    o.material.transparent = v < 0.995;
    o.material.depthWrite = v > 0.6;
    o.material.opacity = v;
  });
}

export function arrow(len, color, r = 0.06) {
  const g = group(
    cyl(r, len * 0.7, color, { pos: [0, len * 0.35, 0], seg: 12, glow: true, glowPower: 0.35 }),
    mesh(new THREE.ConeGeometry(r * 2.6, len * 0.3, 14), mat(color, { glow: true, glowPower: 0.35 }), [0, len * 0.85, 0]),
  );
  return g; // points along +Y
}

// ---------------------------------------------------------------- Stage
export function createStage({ canvas, wrap, labels, reduced = false, onTip = null }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.75;
  pmrem.dispose();
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(6, 12, 8);
  const rim = new THREE.DirectionalLight(0xffffff, 0.7);
  rim.position.set(-8, 4, -6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0004;
  scene.add(key, key.target, rim);
  // The floor only shows up as a soft shadow and a faint pool of light under the model.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.2 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  const poolTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, toneMapped: false }));
  pool.rotation.x = -Math.PI / 2;
  floor.visible = pool.visible = false;
  scene.add(floor, pool);
  // Fit the floor and the shadow to whatever the chapter just built.
  const bb = new THREE.Box3(), tb = new THREE.Box3(), bs = new THREE.Sphere();
  function ground(y) {
    world.updateMatrixWorld(true);
    bb.makeEmpty();
    (function walk(o) { // only what is showing counts
      if (!o.visible) return;
      if (o.isMesh && !o.userData.noShadow) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); bb.union(tb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)); }
      for (const c of o.children) walk(c);
    })(world);
    if (bb.isEmpty()) { floor.visible = pool.visible = false; return; }
    bb.getBoundingSphere(bs);
    const r = Math.max(2, bs.radius), gy = (y ?? bb.min.y) - 0.02;
    world.traverse((o) => {
      if (!o.isMesh || o.userData.noShadow) return;
      const m = o.material;
      if (m.isMeshBasicMaterial || (m.transparent && m.opacity < 0.9)) return;
      o.castShadow = true; o.receiveShadow = !o.isInstancedMesh;
    });
    floor.visible = pool.visible = true;
    floor.position.set(bs.center.x, gy, bs.center.z); floor.scale.set(r * 6, r * 6, 1);
    pool.position.set(bs.center.x, gy - 0.01, bs.center.z); pool.scale.set(r * 3.4, r * 3.4, 1);
    key.target.position.copy(bs.center);
    key.position.copy(bs.center).add(new THREE.Vector3(0.45, 1, 0.6).normalize().multiplyScalar(r * 3));
    const cam = key.shadow.camera;
    cam.left = cam.bottom = -r * 1.25; cam.right = cam.top = r * 1.25; cam.near = r * 0.5; cam.far = r * 6;
    cam.updateProjectionMatrix();
    key.shadow.normalBias = r * 0.004;
  }

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 400);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.enablePan = false;
  controls.minDistance = 3;
  controls.maxDistance = 90;

  let world = new THREE.Group();
  scene.add(world);
  let tick = null, raf = 0, alive = true, last = performance.now(), time = 0;
  let cam = null, view = null, labelList = [];
  let frames = 0, slow = 0, dprDropped = false;

  let inset = () => 0, insetPx = 0;
  const fitScale = () => { const h = Math.max(1, wrap.clientHeight), a = wrap.clientWidth / Math.max(120, h - insetPx); return Math.max(1, 1.35 / a) * (h / Math.max(120, h - insetPx)) * (insetPx > 0 ? 1.06 : 1); };
  function setView(pos, target, ms = 700) {
    view = { pos: new THREE.Vector3(...pos), target: new THREE.Vector3(...target) };
    const t1 = view.target.clone();
    const p1 = t1.clone().add(view.pos.clone().sub(t1).multiplyScalar(fitScale()));
    if (reduced || ms <= 0) { camera.position.copy(p1); controls.target.copy(t1); controls.update(); cam = null; return; }
    cam = { p0: camera.position.clone(), t0: controls.target.clone(), p1, t1, start: performance.now(), ms };
  }
  controls.addEventListener('start', () => { cam = null; });

  function resize() {
    const w = Math.max(1, wrap.clientWidth), h = Math.max(1, wrap.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Something covers the bottom of the stage (the control dock): slide the picture up so the model stays clear of it.
    insetPx = Math.min(h * 0.5, inset() || 0);
    if (insetPx > 0) camera.setViewOffset(w, h, 0, insetPx / 2, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(wrap);
  resize();

  // HTML labels pinned to 3D points: crisp text that follows the theme.
  const v = new THREE.Vector3();
  function label(text, target, o = {}) {
    const el = document.createElement(o.tip ? 'button' : 'div');
    el.className = `dd-label${o.tone ? ` is-${o.tone}` : ''}${o.tip ? ' is-tip' : ''}${o.hand ? ' is-hand' : ''}`;
    const tx = document.createElement('span');
    tx.textContent = text;
    el.append(tx);
    if (o.tip) {
      // A label you can tap: it opens a short explanation right on the model.
      el.type = 'button';
      el.setAttribute('aria-expanded', 'false');
      const body = document.createElement('div');
      body.className = 'lt';
      body.innerHTML = o.tip;
      el.append(body);
      el.addEventListener('click', () => {
        // With a side panel, the note opens there, so the 3D part stays in view.
        if (onTip) {
          const was = el.classList.contains('is-sel');
          for (const x of labels.querySelectorAll('.dd-label.is-sel')) x.classList.remove('is-sel');
          el.classList.toggle('is-sel', !was);
          el.classList.add('is-seen');
          el.setAttribute('aria-expanded', String(!was));
          onTip(was ? null : { title: text, html: o.tip, close: () => { el.classList.remove('is-sel'); el.setAttribute('aria-expanded', 'false'); } });
          return;
        }
        const openNow = el.classList.contains('is-open');
        for (const x of labels.querySelectorAll('.dd-label.is-open')) { x.classList.remove('is-open'); x.setAttribute('aria-expanded', 'false'); }
        el.classList.toggle('is-open', !openNow);
        el.setAttribute('aria-expanded', String(!openNow));
        el.classList.add('is-seen');
      });
    }
    labels.append(el);
    const L = { el, target, dy: o.dy ?? 0, on: true, off: o.off || null };
    labelList.push(L);
    return {
      show(on) { L.on = !!on; },
      text(s) { if (tx.textContent !== s) tx.textContent = s; },
      el,
      to(t) { L.target = t; },
    };
  }
  // Labels never sit on each other or under the readouts at the top and the control dock at the bottom.
  // A label pushed away from its part gets a thin leader line and a dot on the part, so the part stays visible.
  const svgNS = 'http://www.w3.org/2000/svg';
  const leaders = document.createElementNS(svgNS, 'svg');
  leaders.setAttribute('class', 'dd-leaders');
  leaders.setAttribute('aria-hidden', 'true');
  labels.prepend(leaders);
  const topBar = wrap.querySelector('.dd-top');
  const dockEl = wrap.parentElement && wrap.parentElement.querySelector('.dd-dock');
  const togEl = wrap.querySelector('.dd-labtoggle');
  let leaderHtml = '';
  function placeLabels() {
    const w = wrap.clientWidth, h = wrap.clientHeight;
    // Reads first (sizes and the safe band), then writes, so the browser lays out once.
    const wr = wrap.getBoundingClientRect();
    let padTop = 10, padBot = h - 10;
    if (topBar) { let b = 0; for (const c of topBar.children) if (!c.hidden && c.offsetHeight) b = Math.max(b, c.getBoundingClientRect().bottom - wr.top); padTop = Math.max(58, b + 8); }
    if (dockEl && !dockEl.hidden && dockEl.offsetHeight) { const r = dockEl.getBoundingClientRect(); if (r.top < wr.bottom && r.top > wr.top) padBot = Math.min(padBot, r.top - wr.top - 8); }
    // On phones the Labels button sits in the bottom corner: keep labels above it.
    if (togEl && togEl.offsetHeight) { const r = togEl.getBoundingClientRect(); if (r.top > wr.top + h / 2 && r.top < wr.bottom) padBot = Math.min(padBot, r.top - wr.top - 6); }
    const vis = [];
    for (const L of labelList) {
      if (L.target.isObject3D) { L.target.getWorldPosition(v); if (L.off) v.add(L.off); } else v.copy(L.target);
      let shown = L.on;
      if (shown && L.target.isObject3D) { let o = L.target; while (o) { if (!o.visible) { shown = false; break; } o = o.parent; } }
      v.project(camera);
      if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) shown = false;
      L.shown = shown;
      if (!shown) continue;
      L.ax = (v.x * 0.5 + 0.5) * w; L.ay = (-v.y * 0.5 + 0.5) * h + L.dy;
      L.w = L.el.offsetWidth; L.h = L.el.offsetHeight;
      vis.push(L);
    }
    // Callouts: part labels move out to the side of the parts they name (left half to the left, right half
    // to the right) and a thin line runs back to the part, so the model itself stays visible.
    // "Drag here" hints stay on their spot. Then overlapping labels are pushed apart.
    const parts = vis.filter((L) => !L.el.classList.contains('is-hand'));
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, sum = 0, maxW = 0;
    for (const L of parts) { minX = Math.min(minX, L.ax); maxX = Math.max(maxX, L.ax); minY = Math.min(minY, L.ay); maxY = Math.max(maxY, L.ay); sum += L.ax; maxW = Math.max(maxW, L.w); }
    const gap = w < 520 ? 14 : 34;
    const midX = parts.length > 1 ? (minX + maxX) / 2 : w / 2, midY = parts.length > 1 ? (minY + maxY) / 2 : h / 2;
    // Callouts should clear the whole model, not only the points they name. The model's outline on screen comes from
    // the box the floor was fitted to. It is used when that still leaves room for labels (a small model on a big
    // stage); a scene that fills the stage, like a field, keeps the old rule.
    let boxBot = -1;
    if (floor.visible && !bb.isEmpty()) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, ok = true;
      for (let c = 0; c < 8 && ok; c++) {
        v.set(c & 1 ? bb.max.x : bb.min.x, c & 2 ? bb.max.y : bb.min.y, c & 4 ? bb.max.z : bb.min.z).project(camera);
        if (v.z > 1) { ok = false; break; }
        const sx = (v.x * 0.5 + 0.5) * w, sy = (-v.y * 0.5 + 0.5) * h;
        x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
      }
      if (ok) {
        // The box is a loose fit (it is square to the world, not to the view), so pull it in a little.
        const px = (x1 - x0) * 0.08, py = (y1 - y0) * 0.1;
        x0 = Math.max(6, Math.min(x0 + px, minX)); x1 = Math.min(w - 6, Math.max(x1 - px, maxX));
        y0 = Math.max(padTop, Math.min(y0 + py, minY)); y1 = Math.min(padBot, Math.max(y1 - py, maxY));
        boxBot = y1;
        const side = Math.min(x0 - gap - 6, w - 6 - x1 - gap), upDown = Math.min(y0 - gap - padTop, padBot - y1 - gap);
        if (parts.length && (side >= maxW * 0.8 || upDown >= 24)) { minX = x0; maxX = x1; minY = y0; maxY = y1; }
      }
    }
    // Beside the model when there is room at the sides, otherwise above and below it (long models like the motor).
    const roomSide = Math.min(minX - gap - 6, w - 6 - maxX - gap), roomUpDown = Math.min(minY - gap - padTop, padBot - maxY - gap);
    const sideways = parts.length < 2 || roomSide >= maxW * 0.8 || roomUpDown < 22;
    for (const L of vis) {
      L.part = parts.includes(L);
      L.lo = padTop; L.hi = padBot;
      if (L.part && sideways) {
        const left = L.ax < midX || (L.ax === midX && sum / parts.length < w / 2);
        L.x = left ? minX - gap - L.w : maxX + gap;
        L.y = L.ay - L.h / 2;
      } else if (L.part) {
        const up = L.ay < midY || (L.ay === midY && L.ax < midX);
        if (up) { L.hi = Math.max(padTop + L.h, minY - gap); L.y = L.hi - L.h; } else { L.lo = Math.min(padBot - L.h, maxY + gap); L.y = L.lo; }
        L.x = L.ax - L.w / 2;
      } else {
        // "Drag here" hints: under the model when its outline is known and there is room, so they never cover the part
        // they point at. Otherwise just above their spot.
        L.x = L.ax - L.w / 2;
        L.y = boxBot > 0 && boxBot + 10 + L.h <= padBot ? Math.max(L.ay + 16, boxBot + 10) : L.ay - 12 - L.h;
      }
      L.x = clamp(L.x, 6, Math.max(6, w - L.w - 6));
      L.y = clamp(L.y, L.lo, Math.max(L.lo, L.hi - L.h));
    }
    vis.sort((a, b) => a.y - b.y);
    for (let pass = 0; pass < 12; pass++) {
      let moved = false;
      for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
        const a = vis[i], b = vis[j];
        if (a.x + a.w + 4 <= b.x || b.x + b.w + 4 <= a.x) continue;
        const over = a.y + a.h + 4 - b.y;
        if (over <= 0 || b.y + b.h + 4 <= a.y) continue;
        // Push the lower one down; if it would leave the band, slide it sideways, then try pushing the upper one up.
        if (b.y + over + b.h <= b.hi) b.y += over;
        else if (b.ax >= a.x + a.w / 2 && a.x + a.w + 4 + b.w <= w - 6) b.x = a.x + a.w + 4;
        else if (a.x - 4 - b.w >= 6) b.x = a.x - 4 - b.w;
        else if (a.y - over >= a.lo) a.y -= over;
        else continue;
        moved = true;
      }
      if (!moved) break;
      vis.sort((a, b) => a.y - b.y);
    }
    // Too crowded to fit (small phone screens): drop the later ones rather than stack them on top of each other.
    const kept = [];
    const rank = (L) => (L.el.classList.contains('is-hand') || L.el.classList.contains('is-sel') || L.el.classList.contains('is-open') ? 0 : 1);
    for (const L of [...vis].sort((a, b) => rank(a) - rank(b))) {
      if (kept.some((k) => L.x < k.x + k.w && k.x < L.x + L.w && L.y < k.y + k.h && k.y < L.y + L.h)) L.shown = false;
      else kept.push(L);
    }
    let lines = '';
    for (const L of labelList) {
      L.el.classList.toggle('is-on', !!L.shown);
      if (!L.shown) continue;
      L.el.style.transform = `translate(${L.x.toFixed(1)}px, ${L.y.toFixed(1)}px)`;
      // Where the label's edge is nearest its part.
      let ex, ey;
      if (L.ax < L.x || L.ax > L.x + L.w) { ex = L.ax < L.x ? L.x : L.x + L.w; ey = L.y + L.h / 2; }
      else { ex = clamp(L.ax, L.x + 8, L.x + L.w - 8); ey = L.ay < L.y ? L.y : L.ay > L.y + L.h ? L.y + L.h : L.y + L.h / 2; }
      if (Math.hypot(ex - L.ax, ey - L.ay) > (L.part ? 4 : 14) && L.ay > 0 && L.ay < h) lines += `<line x1="${L.ax.toFixed(1)}" y1="${L.ay.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}"/><circle cx="${L.ax.toFixed(1)}" cy="${L.ay.toFixed(1)}" r="3"/>`;
    }
    if (lines !== leaderHtml) { leaders.innerHTML = lines; leaderHtml = lines; }
  }

  function frame(now) {
    raf = 0;
    if (!alive) return;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (!document.hidden) {
      time += dt;
      if (cam) {
        const k = clamp((now - cam.start) / cam.ms, 0, 1), e = smooth(k);
        camera.position.lerpVectors(cam.p0, cam.p1, e);
        controls.target.lerpVectors(cam.t0, cam.t1, e);
        if (k >= 1) cam = null;
      }
      controls.update();
      if (tick) tick(dt, time);
      renderer.render(scene, camera);
      placeLabels();
      // Slow device: after a run of long frames, drop to one pixel per pixel and stay there.
      if (!dprDropped) {
        frames += 1;
        if (dt > 0.045) slow += 1;
        if (frames >= 45) { if (slow > 27 && renderer.getPixelRatio() > 1) { renderer.setPixelRatio(1); resize(); dprDropped = true; } frames = 0; slow = 0; }
      }
    }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  function disposeTree(root) {
    root.traverse((o) => {
      if (!o.isMesh) return;
      if (!o.userData.keepGeo) o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (!m.userData.shared) m.dispose();
    });
  }

  // ---- Touching the model: chapters hand over objects that can be dragged or tapped.
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let grabs = [], held = null;
  const seen = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  function hit(e) {
    if (!grabs.length) return null;
    const r = canvas.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    let best = null, d = Infinity;
    for (const g of grabs) {
      if (!seen(g.obj)) continue;
      const h = ray.intersectObject(g.obj, true)[0];
      if (h && h.distance < d) { d = h.distance; best = g; }
    }
    return best;
  }
  const onDown = (e) => {
    const g = hit(e);
    if (!g) return;
    held = { g, x: e.clientX, y: e.clientY, far: 0 };
    controls.enabled = false;
    cam = null;
    canvas.setPointerCapture(e.pointerId);
    if (g.hint) g.hint.el.classList.add('is-used');
    if (g.onStart) g.onStart();
  };
  const onMove = (e) => {
    if (held) {
      const dx = e.clientX - held.x, dy = e.clientY - held.y;
      held.far = Math.max(held.far, Math.hypot(dx, dy));
      if (held.g.onDrag) held.g.onDrag(dx, dy);
      return;
    }
    if (e.pointerType === 'mouse' && !e.buttons) { const g = hit(e); canvas.style.cursor = g ? (g.onDrag ? (g.cursor || 'ns-resize') : 'pointer') : ''; }
  };
  const onUp = () => {
    if (!held) return;
    const h = held;
    held = null;
    controls.enabled = true;
    if (h.far < 6 && h.g.onTap) h.g.onTap();
  };
  canvas.addEventListener('pointerdown', onDown, true);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  // grab(obj, { onDrag(dx, dy), onStart(), onTap(), hint: 'Drag up', cursor })
  function grab(obj, o = {}) {
    const g = { obj, ...o, hint: o.hint ? label(o.hint, o.hintAt || obj, { hand: true, dy: o.dy ?? 0, off: o.off }) : null };
    grabs.push(g);
    return g;
  }
  function clear() {
    tick = null;
    scene.remove(world);
    disposeTree(world);
    world = new THREE.Group();
    scene.add(world);
    for (const L of labelList) L.el.remove();
    labelList = [];
    leaders.innerHTML = ''; leaderHtml = '';
    grabs = [];
    held = null;
    controls.enabled = true;
    canvas.style.cursor = '';
    floor.visible = pool.visible = false;
  }
  function dispose() {
    alive = false;
    cancelAnimationFrame(raf);
    ro.disconnect();
    clear();
    controls.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }

  return {
    THREE, scene, camera, controls, reduced, renderer,
    get world() { return world; },
    add(...o) { world.add(...o); return o[0]; },
    setView, label, clear, dispose, disposeTree, grab, ground,
    onTick(fn) { tick = fn; },
    setInset(fn) { inset = fn; resize(); },
    get time() { return time; },
  };
}
