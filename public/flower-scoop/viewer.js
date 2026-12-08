import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
const VW = [...document.querySelectorAll('.viewer')].map(el => ({el, m: el.dataset.m, t: 0, play: false, r: 'ghost', cam: null,
  stage: el.querySelector('.stage'), msg: el.querySelector('.vmsg'), scrub: el.querySelector('.scrub'), playB: el.querySelector('.play'), phase: el.querySelector('.phase')}));
let state = VW[0], loaded = false;
const DEG = Math.PI / 180, YUP = new THREE.Vector3(0, 1, 0);
const V3 = (x, u, h) => new THREE.Vector3(x / 100, h / 100, u / 100);
try {
  const renderer = new THREE.WebGLRenderer({antialias: true, alpha: true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const cam = new THREE.PerspectiveCamera(32, 1.6, 0.02, 20);
  const ctl = new OrbitControls(cam, renderer.domElement); ctl.enableDamping = true; ctl.maxPolarAngle = Math.PI * 0.52; ctl.minDistance = 0.15; ctl.maxDistance = 3;
  // on touch screens an up or down swipe scrolls the page; a sideways drag turns the model
  const TOUCH = matchMedia('(pointer:coarse)').matches; if (TOUCH) renderer.domElement.style.touchAction = 'pan-y';
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(-1, 2, 1.5); scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), new THREE.MeshStandardMaterial({color: 0x5b626d, roughness: .95}));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.001; scene.add(floor);
  scene.add(new THREE.GridHelper(3.6, 6, 0x3d434c, 0x3d434c));
  const M = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({color: c, roughness: .45, metalness: .2}, o));
  const ghostMat = M(0x9fb0c8, {transparent: true, opacity: .2, depthWrite: false, roughness: .6, metalness: .1});
  const solidMat = M(0xb4bac4, {roughness: .5, metalness: .6});
  const mRed = M(0xd9241c), mBlue = M(0x1a4fd9), mGreen = M(0x12a83c, {metalness: 0}), mSteel = M(0xc4c7cc, {metalness: .9, roughness: .3}), mDark = M(0x3b4250), mSlot = M(0x10131a);
  const ld = new GLTFLoader();
  const load = async u => {
    const J = await (await fetch(u)).json();
    const bin = Uint8Array.from(atob(J.buffers[0].uri.split(',')[1]), c => c.charCodeAt(0));
    delete J.buffers[0].uri;
    const js = new TextEncoder().encode(JSON.stringify(J));
    const jl = Math.ceil(js.length / 4) * 4, bl = Math.ceil(bin.length / 4) * 4;
    const out = new Uint8Array(28 + jl + bl).fill(32, 20, 20 + jl); const dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true);
    dv.setUint32(12, jl, true); dv.setUint32(16, 0x4E4F534A, true); out.set(js, 20);
    dv.setUint32(20 + jl, bl, true); dv.setUint32(24 + jl, 0x004E4942, true); out.set(bin, 28 + jl);
    return new Promise((ok, no) => ld.parse(out.buffer, '', g => ok(g.scene), no));
  };
  const rig = new THREE.Group(); scene.add(rig);
  const robot = new THREE.Group(); robot.position.y = 0.055; rig.add(robot);
  const models = {}, movers = {}; const flower = new THREE.Group(); scene.add(flower); const balls = []; let ANIM = null;
  const big = new THREE.Mesh(new THREE.SphereGeometry(.0455, 40, 24), M(0xf2a11a, {roughness: .4, metalness: 0}));
  big.visible = false; scene.add(big);

  // ---- small part builders (design cm: x across, u forward, h up)
  const rodX = (r, x0, x1, mat) => { const g = new THREE.CylinderGeometry(r / 100, r / 100, (x1 - x0) / 100, 28); g.rotateZ(Math.PI / 2); const m = new THREE.Mesh(g, mat); m.position.x = (x0 + x1) / 200; return m; };
  const at = (m, u, h) => { m.position.y = h / 100; m.position.z = u / 100; return m; };
  const bar = (u0, h0, u1, h1, w, x, th, mat) => {
    const L = Math.hypot(u1 - u0, h1 - h0); const m = new THREE.Mesh(new THREE.BoxGeometry(th / 100, w / 100, (L + w) / 100), mat);
    m.position.set(x / 100, (h0 + h1) / 200, (u0 + u1) / 200); m.rotation.x = -Math.atan2(h1 - h0, u1 - u0); return m;
  };
  const both = (g, f) => { g.add(f(1)); g.add(f(-1)); };
  const bandGeo = new THREE.CylinderGeometry(.0013, .0013, 1, 10); bandGeo.translate(0, .5, 0);
  const mkBand = () => { const m = new THREE.Mesh(bandGeo, mGreen); rig.add(m); m.visible = false; return m; };
  const bands = [mkBand(), mkBand()];
  const setBand = (x, u0, h0, u1, h1) => bands.forEach((b, i) => {
    const s = i ? -1 : 1, p0 = V3(s * x, u0, h0), p1 = V3(s * x, u1, h1), dir = p1.clone().sub(p0), L = dir.length();
    b.visible = true; b.position.copy(p0); b.scale.set(1, L, 1); b.quaternion.setFromUnitVectors(YUP, dir.divideScalar(L));
  });

  // ---- rejector models
  const rej = {}; const mk = k => { const g = new THREE.Group(); g.visible = false; scene.add(g); rej[k] = g; return g; };
  const PV = [19.53, 7.55], RO = [18.5, 9.0];
  { const g = mk('gate'); g.add(at(rodX(.3, -11.8, 11.8, mRed), 22.6, 8.0)); both(g, s => bar(PV[0], PV[1], 22.6, 8.0, 1.0, s * 11.6, .4, mRed)); }
  const armG = new THREE.Group();
  { const g = mk('float'); armG.position.copy(V3(0, 12.5, 12.0)); g.add(armG);
    armG.add(at(rodX(2.4, -11, 11, mDark), 6, -3)); armG.add(at(rodX(.3, -12.4, 12.4, mSteel), 6, -3));
    both(armG, s => bar(0, 0, 6, -3, 1.3, s * 12, .4, mBlue)); g.add(at(rodX(.45, -12.6, 12.6, mSteel), 12.5, 12.0)); }
  const slotR = new THREE.Group();
  { const g = mk('slot'); g.add(slotR); slotR.add(rodX(2.4, -11, 11, mDark)); slotR.add(rodX(.3, -13.1, 13.1, mSteel));
    both(g, s => bar(18.5, 8.1, 18.5, 12.7, 2.6, s * 12.5, .3, mBlue)); both(g, s => bar(18.5, 9.0, 18.5, 11.9, .7, s * 12.5, .36, mSlot)); }
  const flapG = new THREE.Group();
  { const g = mk('flap'); flapG.position.copy(V3(0, 18.5, 10.6)); g.add(flapG); flapG.add(rodX(1.3, -11, 11, mDark));
    for (let k = 0; k < 6; k++) { const p = new THREE.Group(); p.rotation.x = k * Math.PI / 3; const f = new THREE.Mesh(new THREE.BoxGeometry(.22, .029, .0018), mRed); f.position.y = .0275; p.add(f); flapG.add(p); } }
  // the plain roller with stripes, for the jam and auto-reverse animations
  const spinG = new THREE.Group(); const spinOf = {};
  for (const k of ['jam', 'rev']) { const g = mk(k); const sg = new THREE.Group(); sg.position.copy(V3(0, 18.5, 9.0)); g.add(sg); spinOf[k] = sg; sg.add(rodX(2.4, -11, 11, mDark));
    for (let j = 0; j < 4; j++) { const p_ = new THREE.Group(); p_.rotation.x = j * Math.PI / 2; const f = new THREE.Mesh(new THREE.BoxGeometry(.2, .004, .012), mRed); f.position.y = .0235; p_.add(f); sg.add(p_); } }
  const isRej = () => state.m in rej;

  const VIEWS = {close: [[-.62, .26, .1], [0, .07, .22]], whole: [[-.95, .62, .95], [0, .1, .02]], side: [[-.6, .08, .24], [0, .07, .22]]};
  const view = k => { cam.position.set(...VIEWS[k][0]); ctl.target.set(...VIEWS[k][1]); ctl.update(); };
  const putBall = (b, x, u, h, sz, roll) => { b.visible = sz > 0.01; b.position.set(x / 100, h / 100, u / 100); b.scale.setScalar(Math.max(sz, 0.001)); b.rotation.set(-roll, 0, 0); };
  const fade = u => Math.max(0, Math.min(1, (u - 13.5) / 1.5));
  const lift = (u, f) => { let v = 0; while (v < 60 && f(v) < 6.75) v += 0.02; return v; };

  const pose = () => {
    bands.forEach(b => b.visible = false);
    let label = '';
    if (!isRej()) {
      const A = ANIM && ANIM[state.m]; if (!A) return;
      const n = A.f.length, i = Math.min(n - 1, Math.round(state.t * (n - 1))), r = A.f[i]; let k = 4;
      flower.position.set(0, 0, A.U / 100); rig.position.z = -r[0] / 100;
      const mv = movers[state.m] || {};
      const put = (o, a, tu, th) => { if (o) { o.position.set(0, th / 100 - 0.055, tu / 100); o.rotation.set(-a * DEG, 0, 0); } };
      put(mv.blade, r[1], r[2], r[3]);
      if (state.m === '3') { put(mv.crank, r[4], r[5], r[6]); k = 7; }
      if (A.band) { setBand(A.band[2], A.band[0], A.band[1], r[k], r[k + 1]); k += 2; }
      balls.forEach((b, j) => putBall(b, 0, r[k + 4 * j], r[k + 4 * j + 1], r[k + 4 * j + 2], r[k + 4 * j + 3]));
      const tt = i / 24; label = tt < 1 ? 'Parked' : tt < 4.6 ? 'Driving in' : tt < 7.4 ? 'On the Flower' : tt < 9.5 ? 'Backing away' : 'Clear';
    } else {
      // the balls sit still on the tile and the robot drives up to them
      const s = state.t, JR = state.m === 'jam' || state.m === 'rev';
      const u = 36 - 24 * (state.m === 'rev' ? Math.min(s, .66) : JR ? Math.min(s, .8) : s), roll = 0, off = (12 - u) / 100;
      rig.position.z = off; for (const k in rej) rej[k].position.z = off;
      balls.forEach(b => b.visible = false); big.visible = true; label = u > 30 ? 'Parked' : 'Driving to the balls';
      if (JR) {
        // a ball that is too big wedges at u = 22.6; the roller turns until it stalls
        const J = 22.6, sj = (36 - J) / 24; let ub = Math.max(u, J), spin = Math.min(s, sj + .04) * 60;
        label = u > 30 ? 'Parked' : s < sj ? 'Driving to the ball' : 'Too big: the ball wedges and the motor stalls';
        if (state.m === 'rev' && s > .66) {
          const k = Math.min(1, (s - .66) / .16), e2 = 1 - (1 - k) * (1 - k); ub = J + 20 * e2; spin -= Math.min(s - .66, .2) * 90;
          label = s < .86 ? 'Roller runs backward and spits the ball out' : 'Roller runs forward again';
          if (s > .86) spin += (s - .86) * 60;
        }
        big.position.set(0, .0455, ub / 100 + off); big.scale.setScalar(1); spinOf[state.m].rotation.x = spin;
      } else if (state.m === 'gate') {
        if (balls[0]) putBall(balls[0], -5.5, u, 3.55, fade(u), roll);
        const ub = Math.max(26.0, u); big.position.set(.055, .0455, ub / 100 + off); big.scale.setScalar(1); if (u < 26) label = 'Big ball stopped';
      } else if (state.m === 'flap') {
        if (balls[0]) putBall(balls[0], -5.5, u, 3.55, fade(u), roll);
        big.position.set(.055, .0455, u / 100 + off); big.scale.setScalar(Math.max(fade(u), .001)); flapG.rotation.x = s * 16;
        if (u < 23 && u > 14) label = 'Flaps pull it in';
      } else {
        big.position.set(0, .0455, u / 100 + off); big.scale.setScalar(Math.max(fade(u), .001));
        let ru, rh;
        if (state.m === 'float') {
          const L = Math.hypot(6, 3), a0 = Math.atan2(-3, 6), c = v => [12.5 + L * Math.cos(a0 + v * DEG), 12 + L * Math.sin(a0 + v * DEG)];
          const v = lift(u, v => { const p = c(v); return Math.hypot(p[0] - u, p[1] - 4.55); });
          armG.rotation.x = -v * DEG; [ru, rh] = c(v); if (v > 0.5) label = 'Roller lifts';
          setBand(12.3, ru, rh, 17.6, 3.8);
        } else {
          const v = lift(u, v => Math.hypot(RO[0] - u, RO[1] + v * 0.05 - 4.55)); ru = RO[0]; rh = RO[1] + v * 0.05;
          slotR.position.set(0, rh / 100, ru / 100); if (v > 0.5) label = 'Roller lifts';
          setBand(13.0, ru, rh, 17.6, 3.8);
        }
      }
    }
    state.phase.textContent = label;
  };
  const apply = () => {
    const r = isRej();
    for (const k in models) models[k].visible = !r && k === state.m;
    for (const k in rej) rej[k].visible = k === state.m;
    flower.visible = !r; if (!r) big.visible = false;
    robot.visible = state.r !== 'hide'; robot.traverse(o => { if (o.isMesh) o.material = state.r === 'solid' ? solidMat : ghostMat; });
    state.el.querySelectorAll('button[data-r]').forEach(b => b.setAttribute('aria-pressed', b.dataset.r === state.r));
    state.playB.textContent = state.play ? 'Pause' : 'Play';
    state.scrub.value = Math.round(state.t * 1000); pose();
  };
  const size = () => { const w = state.stage.clientWidth, h = state.stage.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = w / h; cam.fov = cam.aspect < 1.6 ? 2 * Math.atan(Math.tan(16 * DEG) * 1.6 / cam.aspect) / DEG : 32; cam.updateProjectionMatrix(); };
  const note = () => VW.forEach(v => { const on = v === state; v.msg.style.display = on && loaded ? 'none' : ''; v.msg.textContent = on ? 'Loading 3D model' : 'Scroll here or tap to show this 3D model'; });
  const activate = v => {
    if (v === state && renderer.domElement.parentNode === v.stage) return;
    if (renderer.domElement.parentNode) { state.cam = [cam.position.toArray(), ctl.target.toArray()]; state.play = false; state.playB.textContent = 'Play'; }
    state = v; v.stage.appendChild(renderer.domElement);
    if (v.cam) { cam.position.fromArray(v.cam[0]); ctl.target.fromArray(v.cam[1]); ctl.update(); } else view('close');
    size(); note(); apply();
  };
  VW.forEach(v => {
    v.el.addEventListener('pointerdown', () => activate(v), true);
    v.el.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      activate(v);
      if (b.dataset.r) v.r = b.dataset.r; if (b.dataset.c) view(b.dataset.c);
      if (b === v.playB) { v.play = !v.play; if (v.play && v.t >= 0.999) v.t = 0; }
      apply();
    }));
    v.scrub.addEventListener('input', () => { const nv = v.scrub.value / 1000; activate(v); v.play = false; v.t = nv; v.scrub.value = Math.round(nv * 1000); v.playB.textContent = 'Play'; pose(); });
  });
  const ratio = new Map();
  const io = new IntersectionObserver(es => {
    es.forEach(e => ratio.set(e.target, e.intersectionRatio));
    let best = null, br = 0.35; VW.forEach(v => { const r = ratio.get(v.stage) || 0; if (r > br) { br = r; best = v; } });
    if (best && !(ratio.get(state.stage) >= br)) activate(best);
  }, {threshold: [0, .2, .4, .6, .8, 1]});
  VW.forEach(v => io.observe(v.stage));
  new ResizeObserver(() => size()).observe(document.body);
  activate(VW[0]);
  let last = performance.now();
  renderer.setAnimationLoop(now => {
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    if (state.play) {
      state.t += dt / (isRej() ? 5 : 10);
      if (state.t >= 1) { state.t = 1; state.play = false; state.playB.textContent = 'Play'; }
      state.scrub.value = Math.round(state.t * 1000); pose();
    }
    ctl.update(); renderer.render(scene, cam);
  });
  const an = fetch('anim.json').then(r => r.json()).then(j => { ANIM = j; apply(); });
  const parts = [1, 2, 3, 4, 5].map(i => load('v' + i + '.gltf.json').then(g => {
    models[String(i)] = g; movers[String(i)] = {blade: g.getObjectByName('mov_blade'), crank: g.getObjectByName('mov_crank')}; rig.add(g); apply();
  }));
  const fl = load('flower.gltf.json').then(g => {
    const b = g.getObjectByName('ball');
    if (b) { b.removeFromParent(); for (let i = 0; i < 4; i++) { const c = b.clone(); rig.add(c); balls.push(c); } }
    flower.add(g); apply();
  });
  const rb = load('robot.gltf.json').then(g => { robot.add(g); apply(); });
  Promise.all([an, ...parts, fl, rb]).then(() => { loaded = true; note(); }).catch(() => { state.msg.textContent = 'Some 3D models did not load. Reload the page to try again.'; });
} catch (e) { VW.forEach(v => v.msg.textContent = 'This device could not start the 3D viewer. The animation above shows the same parts.'); }
