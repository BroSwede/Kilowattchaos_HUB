// The hall around the field: a competition floor the way a league meet looks, kept in the hub's muted colours.
// Polished concrete with taped alliance stations and a competition boundary, pipe and drape on three sides, a
// lighting truss over the field, belt barriers, a scoring table and a score screen that shows the live match.
// Everything is static and instanced: a handful of draw calls, the same on phones. Colours follow the theme.
import * as THREE from 'three';

const FLOOR_Y = -0.016;            // the hall floor is under the field's 16 mm foam tiles
const HALL = 15, CEIL = 7.5;       // half width of the hall, and its height
const RIG = 4.4, RIG_H = 3.9;      // truss square: half size and height
const DRAPE = 6.6, DRAPE_H = 2.45; // pipe and drape line, 8 ft high

const PAL = {
  light: { floor: '#C2C2B9', pool: '#D3D3CA', joint: '#B3B3AA', wall: '#C9C9C0', wallTop: '#D9D9D1', drape: '#3B4242', truss: '#B9BBB5', tape: '#F3F3EC', red: '#B5523F', blue: '#4E6EA6', skirt: '#2F3737', bleach: '#7B817E', top: '#E8E8E1', post: '#2A2F2E', belt: '#3B4242', lamp: '#FFFDF2', boardBg: '#1C201F', boardInk: '#F2F2EC' },
  dark: { floor: '#272C2B', pool: '#3A4140', joint: '#1F2322', wall: '#1E2221', wallTop: '#1C201F', drape: '#121514', truss: '#7C837F', tape: '#B9BBB5', red: '#9C4636', blue: '#44609A', skirt: '#141817', bleach: '#262B2A', top: '#3A4140', post: '#0F1211', belt: '#2A2F2E', lamp: '#FFF6D8', boardBg: '#0D0F0E', boardInk: '#EDEEE8' },
};
const isDark = (el) => {
  const m = /^#?([0-9a-f]{6})$/i.exec((getComputedStyle(el).getPropertyValue('--stage-lo') || '').trim());
  if (!m) return matchMedia('(prefers-color-scheme: dark)').matches;
  const n = parseInt(m[1], 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) < 110;
};

export function buildVenue(stage, { F = 1.83 } = {}) {
  const group = new THREE.Group();
  group.name = 'venue';
  const mats = {};
  const mat = (key, o = {}) => (mats[key] ||= new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, ...o }));
  // ---- instanced boxes and bars, one draw call per material
  const bins = {};
  const unit = new THREE.BoxGeometry(1, 1, 1), cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), Sc = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), D = new THREE.Vector3();
  const put = (key, geo, m) => { const b = (bins[key + (geo === cyl ? ':c' : '')] ||= { key, geo, list: [] }); b.list.push(m.clone()); };
  const box = (key, w, h, d, x, y, z, ry = 0) => { Q.setFromAxisAngle(UP, ry); put(key, unit, M.compose(P.set(x, y, z), Q, Sc.set(w, h, d))); };
  const bar = (key, a, b, t, round) => {      // a bar from a to b, t thick
    D.subVectors(b, a); const len = D.length(); Q.setFromUnitVectors(UP, D.normalize());
    put(key, round ? cyl : unit, M.compose(P.addVectors(a, b).multiplyScalar(0.5), Q, Sc.set(t, len, t)));
  };
  const v = (x, y, z) => new THREE.Vector3(x, y, z);

  // ---- floor: one big plane, painted per theme (concrete, joints, a pool of light under the rig)
  const fc = document.createElement('canvas'); fc.width = fc.height = 1024;
  const ftex = new THREE.CanvasTexture(fc); ftex.colorSpace = THREE.SRGBColorSpace; ftex.anisotropy = 8;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALL * 2, HALL * 2), new THREE.MeshBasicMaterial({ map: ftex, toneMapped: false }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = FLOOR_Y; floor.renderOrder = -2;
  group.add(floor);
  // ---- walls and ceiling: a plain hall, a shade apart from the floor
  const wc = document.createElement('canvas'); wc.width = 16; wc.height = 256;
  const wtex = new THREE.CanvasTexture(wc); wtex.colorSpace = THREE.SRGBColorSpace;
  const wallMat = new THREE.MeshBasicMaterial({ map: wtex, side: THREE.BackSide, toneMapped: false });
  const walls = new THREE.Mesh(new THREE.CylinderGeometry(HALL * 1.38, HALL * 1.38, CEIL, 4, 1, true), wallMat);
  walls.rotation.y = Math.PI / 4; walls.position.y = FLOOR_Y + CEIL / 2;
  const ceilMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(HALL * 2, HALL * 2), ceilMat); ceil.rotation.x = Math.PI / 2; ceil.position.y = FLOOR_Y + CEIL;
  group.add(walls, ceil);

  // ---- tape on the floor: alliance stations behind each alliance wall, and the competition boundary
  const tapeY = FLOOR_Y + 0.0012, TW = 0.05;
  const rect = (key, x0, z0, x1, z1) => {
    box(key, x1 - x0 + TW, 0.001, TW, (x0 + x1) / 2, tapeY, z0); box(key, x1 - x0 + TW, 0.001, TW, (x0 + x1) / 2, tapeY, z1);
    box(key, TW, 0.001, z1 - z0, x0, tapeY, (z0 + z1) / 2); box(key, TW, 0.001, z1 - z0, x1, tapeY, (z0 + z1) / 2);
  };
  rect('red', -F, F + 0.12, F, F + 1.2);
  rect('blue', -F, -F - 1.2, F, -F - 0.12);
  rect('tape', -3.5, -3.5, 3.5, 3.5);
  // queue boxes where the next teams wait, off the left side
  for (const z of [-1.6, 0, 1.6]) rect('tape', -5.6, z - 0.55, -4.5, z + 0.55);

  // ---- lighting truss: four towers and a square of beams, built from chords and zigzag braces
  const TR = 0.145, CH = 0.045, BR = 0.02;
  function truss(a, b, n1, n2) {   // box truss from a to b; n1 and n2 span its cross-section
    const len = a.distanceTo(b), steps = Math.max(2, Math.round(len / 0.36)), o = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
    const at = (i, t) => v(0, 0, 0).lerpVectors(a, b, t).addScaledVector(n1, o[i][0] * TR).addScaledVector(n2, o[i][1] * TR);
    for (let i = 0; i < 4; i++) bar('truss', at(i, 0), at(i, 1), CH, true);
    for (let s = 0; s < steps; s++) for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, t0 = s / steps, t1 = (s + 1) / steps;
      bar('truss', s % 2 ? at(i, t0) : at(j, t0), s % 2 ? at(j, t1) : at(i, t1), BR, true);
    }
  }
  const X = v(1, 0, 0), Y = v(0, 1, 0), Z = v(0, 0, 1), top = FLOOR_Y + RIG_H;
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
    truss(v(sx * RIG, FLOOR_Y + 0.02, sz * RIG), v(sx * RIG, top + TR, sz * RIG), X, Z);
    box('post', 0.62, 0.02, 0.62, sx * RIG, FLOOR_Y + 0.01, sz * RIG);          // base plate
  }
  truss(v(-RIG, top, -RIG), v(RIG, top, -RIG), Y, Z); truss(v(-RIG, top, RIG), v(RIG, top, RIG), Y, Z);
  truss(v(-RIG, top, -RIG), v(-RIG, top, RIG), Y, X); truss(v(RIG, top, -RIG), v(RIG, top, RIG), Y, X);
  // ---- lamps on the rig, aimed at the field
  const lampGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.26, 16), lensGeo = new THREE.CircleGeometry(0.105, 20);
  const lampMat = mat('lamp', { color: '#151817', roughness: 0.5, metalness: 0.3 });
  const lensMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  for (const [x, z] of [[-RIG, -2.2], [-RIG, 0], [-RIG, 2.2], [RIG, -2.2], [RIG, 0], [RIG, 2.2], [-2.2, -RIG], [0, -RIG], [2.2, -RIG], [-2.2, RIG], [2.2, RIG]]) {
    const from = v(x, top - TR - 0.2, z), aim = v(x * 0.18, 0, z * 0.18), g = new THREE.Group();
    g.position.copy(from); Q.setFromUnitVectors(v(0, -1, 0), D.subVectors(aim, from).normalize()); g.quaternion.copy(Q);
    const body = new THREE.Mesh(lampGeo, lampMat), lens = new THREE.Mesh(lensGeo, lensMat);
    lens.rotation.x = Math.PI / 2; lens.position.y = -0.135;
    g.add(body, lens); group.add(g);
    bar('post', v(x, top - TR, z), from, 0.03, true);       // the clamp it hangs on
  }

  // ---- pipe and drape on the far side and both ends
  const dc = document.createElement('canvas'); dc.width = 256; dc.height = 64;
  const dtex = new THREE.CanvasTexture(dc); dtex.colorSpace = THREE.SRGBColorSpace; dtex.wrapS = THREE.RepeatWrapping;
  const drapeMat = new THREE.MeshStandardMaterial({ map: dtex, roughness: 0.95, side: THREE.DoubleSide });
  function drape(a, b) {
    const len = a.distanceTo(b), g = new THREE.PlaneGeometry(len, DRAPE_H - 0.06);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (len / 1.5));
    const m = new THREE.Mesh(g, drapeMat);
    m.position.addVectors(a, b).multiplyScalar(0.5).setY(FLOOR_Y + (DRAPE_H - 0.06) / 2 + 0.03);
    m.rotation.y = Math.atan2(-(b.z - a.z), b.x - a.x);
    group.add(m);
    bar('pipe', v(a.x, FLOOR_Y + DRAPE_H, a.z), v(b.x, FLOOR_Y + DRAPE_H, b.z), 0.04, true);
    const n = Math.round(len / 3);
    for (let i = 0; i <= n; i++) { const p = v(0, 0, 0).lerpVectors(a, b, i / n); bar('pipe', v(p.x, FLOOR_Y, p.z), v(p.x, FLOOR_Y + DRAPE_H + 0.05, p.z), 0.045, true); box('post', 0.42, 0.012, 0.42, p.x, FLOOR_Y + 0.006, p.z); }
  }
  drape(v(-DRAPE, 0, -DRAPE), v(DRAPE, 0, -DRAPE));
  drape(v(-DRAPE, 0, -DRAPE), v(-DRAPE, 0, 3.2));
  drape(v(DRAPE, 0, -DRAPE), v(DRAPE, 0, 3.2));

  // ---- belt barriers between the field and the crowd side walkways
  function barrier(pts) {
    pts.forEach((p, i) => {
      bar('post', v(p[0], FLOOR_Y, p[1]), v(p[0], FLOOR_Y + 0.95, p[1]), 0.055, true);
      bar('post', v(p[0], FLOOR_Y, p[1]), v(p[0], FLOOR_Y + 0.018, p[1]), 0.34, true);
      if (i) { const q = pts[i - 1]; bar('belt', v(q[0], FLOOR_Y + 0.9, q[1]), v(p[0], FLOOR_Y + 0.9, p[1]), 0.012); box('belt', Math.hypot(p[0] - q[0], p[1] - q[1]), 0.05, 0.004, (p[0] + q[0]) / 2, FLOOR_Y + 0.9, (p[1] + q[1]) / 2, Math.atan2(-(p[1] - q[1]), p[0] - q[0])); }
    });
  }
  barrier([[5.2, -5.2], [5.2, -3.4], [5.2, -1.6], [5.2, 0.2], [5.2, 2]]);
  barrier([[-3.4, -5.2], [-1.6, -5.2], [0.2, -5.2], [2, -5.2], [3.8, -5.2]]);

  // ---- scoring table on the far side, with two laptops, and a pair of field carts
  function table(x, z, w, ry) {
    Q.setFromAxisAngle(UP, ry);
    box('top', w, 0.03, 0.76, x, FLOOR_Y + 0.745, z, ry);
    box('skirt', w - 0.02, 0.72, 0.74, x, FLOOR_Y + 0.37, z, ry);
  }
  table(-1.9, -4.45, 2.4, 0); table(0.6, -4.45, 2.4, 0);
  for (const x of [-2.5, -1.3, 0.3]) {
    box('laptop', 0.34, 0.016, 0.24, x, FLOOR_Y + 0.77, -4.42);
    Q.setFromAxisAngle(X, -0.3); put('laptop', unit, M.compose(P.set(x, FLOOR_Y + 0.885, -4.56), Q, Sc.set(0.34, 0.23, 0.012)));
    Q.setFromAxisAngle(X, -0.3); put('screen', unit, M.compose(P.set(x, FLOOR_Y + 0.887, -4.553), Q, Sc.set(0.31, 0.2, 0.004)));
  }
  for (const [x, z, ry] of [[-5.3, -4.9, 0.3], [-4.3, -5.3, -0.1]]) {       // flight cases on wheels
    box('case', 0.9, 0.6, 0.6, x, FLOOR_Y + 0.42, z, ry); box('pipe', 0.92, 0.03, 0.62, x, FLOOR_Y + 0.73, z, ry); box('pipe', 0.92, 0.03, 0.62, x, FLOOR_Y + 0.115, z, ry);
  }

  // ---- empty bleachers on the audience side, behind where the drivers stand
  for (let i = 0; i < 5; i++) {
    const h = 0.4 * (i + 1), z = 6.6 + 0.78 * i;
    box('bleach', 12.5, h, 0.78, 0, FLOOR_Y + h / 2, z);
    box('top', 12.5, 0.045, 0.3, 0, FLOOR_Y + h + 0.022, z + 0.16);
  }
  for (const x of [-6.28, 6.28]) { bar('pipe', v(x, FLOOR_Y + 0.4, 6.25), v(x, FLOOR_Y + 2.95, 10.1), 0.04, true); for (let i = 0; i < 5; i++) bar('pipe', v(x, FLOOR_Y + 0.4 * (i + 1), 6.6 + 0.78 * i), v(x, FLOOR_Y + 0.4 * (i + 1) + 0.95, 6.6 + 0.78 * i), 0.035, true); }
  // ---- the hall itself: piers along the walls and strip lights on the ceiling
  const WALL = HALL * 1.38 * Math.SQRT1_2;
  for (let a = -12; a <= 12; a += 4.8) for (const s of [-1, 1]) { box('pier', 0.55, CEIL, 0.3, a, FLOOR_Y + CEIL / 2, s * (WALL - 0.15)); box('pier', 0.3, CEIL, 0.55, s * (WALL - 0.15), FLOOR_Y + CEIL / 2, a); }
  for (let x = -9; x <= 9; x += 6) for (let z = -9; z <= 9; z += 4.5) box('glow', 2.6, 0.04, 0.34, x, FLOOR_Y + CEIL - 0.06, z);

  // ---- score screen on a stand at the far right corner, turned to the drivers
  const bc = document.createElement('canvas'); bc.width = 640; bc.height = 360;
  const btex = new THREE.CanvasTexture(bc); btex.colorSpace = THREE.SRGBColorSpace; btex.anisotropy = 4;
  const board = new THREE.Group();
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(2.56, 1.44), new THREE.MeshBasicMaterial({ map: btex, toneMapped: false }));
  const bez = new THREE.Mesh(new THREE.BoxGeometry(2.66, 1.54, 0.07), mat('lamp'));
  bez.position.z = -0.04; scr.position.z = 0.001;
  board.add(bez, scr);
  board.position.set(3.55, FLOOR_Y + 2.25, -5.6); board.rotation.y = -0.38;
  group.add(board);
  for (const dx of [-0.9, 0.9]) {
    const p = v(dx, 0, -0.08).applyAxisAngle(UP, -0.38).add(v(3.55, 0, -5.6));
    bar('pipe', v(p.x, FLOOR_Y, p.z), v(p.x, FLOOR_Y + 1.6, p.z), 0.06, true); box('post', 0.5, 0.016, 0.5, p.x, FLOOR_Y + 0.008, p.z, -0.38);
  }
  // ---- a team banner and a season banner on the far drape
  function banner(x, w, h, paint) {
    const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
    m.position.set(x, FLOOR_Y + DRAPE_H - 0.18 - h / 2, -DRAPE + 0.03);
    group.add(m);
    return { c, t, paint };
  }
  const banners = [
    banner(-3.9, 2.2, 0.9, (g, w, h, p) => { g.fillStyle = '#2F3737'; g.fillRect(0, 0, w, h); g.fillStyle = '#E8F542'; g.fillRect(0, h - 14, w, 14); g.fillStyle = '#FAFAF8'; g.font = `italic 900 ${h * 0.3}px Inter, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('KILOWATT CHAOS', w / 2, h * 0.38, w * 0.9); g.fillStyle = '#E8F542'; g.font = `800 ${h * 0.2}px Inter, Arial, sans-serif`; g.fillText('37690', w / 2, h * 0.7); }),
    banner(-0.9, 1.8, 0.9, (g, w, h, p) => { g.fillStyle = p.top; g.fillRect(0, 0, w, h); g.fillStyle = p.skirt; g.font = `800 ${h * 0.3}px Inter, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('BIOBUZZ', w / 2, h * 0.4, w * 0.86); g.font = `600 ${h * 0.13}px Inter, Arial, sans-serif`; g.fillText('2026-27 SEASON  ·  LEAGUE MEET', w / 2, h * 0.72, w * 0.9); }),
  ];

  // ---- build the instanced meshes
  const instanced = [];
  for (const b of Object.values(bins)) {
    const m = new THREE.InstancedMesh(b.geo, b.key === 'glow' || b.key === 'screen' ? (mats[b.key] ||= new THREE.MeshBasicMaterial({ toneMapped: false, color: '#9FB0BF' })) : mat(b.key), b.list.length);
    b.list.forEach((x, i) => m.setMatrixAt(i, x));
    m.instanceMatrix.needsUpdate = true; m.frustumCulled = false;
    if (b.key === 'red' || b.key === 'blue' || b.key === 'tape') { m.material.polygonOffset = true; m.material.polygonOffsetFactor = -2; m.material.polygonOffsetUnits = -2; m.material.roughness = 0.7; }
    group.add(m); instanced.push(m);
  }
  mat('truss').metalness = 0.55; mat('truss').roughness = 0.42;
  mat('pipe').metalness = 0.5; mat('pipe').roughness = 0.45;

  // ---------------------------------------------------------------- painting, per theme
  let pal = PAL.light, score = null;
  function paintFloor() {
    const g = fc.getContext('2d'), W = 1024, px = W / (HALL * 2);
    g.fillStyle = pal.floor; g.fillRect(0, 0, W, W);
    // soft mottling, like sealed concrete
    let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 420; i++) { g.globalAlpha = 0.025 + r() * 0.03; g.fillStyle = r() < 0.5 ? pal.pool : pal.joint; const x = r() * W, y = r() * W, rad = 20 + r() * 90; g.beginPath(); g.ellipse(x, y, rad, rad * (0.5 + r() * 0.5), r() * 3, 0, 7); g.fill(); }
    // saw-cut joints every 3 m
    g.globalAlpha = 0.5; g.strokeStyle = pal.joint; g.lineWidth = 1.2;
    for (let m = -HALL; m <= HALL; m += 3) { const p = (m + HALL) * px; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, W); g.moveTo(0, p); g.lineTo(W, p); g.stroke(); }
    // light from the rig pools on the floor under it, and the field shades the floor at its foot
    g.globalAlpha = 1;
    const pool = g.createRadialGradient(W / 2, W / 2, 1.5 * px, W / 2, W / 2, 7.5 * px);
    pool.addColorStop(0, pal.pool); pool.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.85; g.fillStyle = pool; g.fillRect(0, 0, W, W);
    g.globalAlpha = 0.16; g.fillStyle = '#000'; g.filter = 'blur(6px)';
    g.fillRect(W / 2 - 1.98 * px, W / 2 - 1.98 * px, 3.96 * px, 3.96 * px);
    g.filter = 'none'; g.globalAlpha = 1;
    ftex.needsUpdate = true;
  }
  function paintBoard() {
    const g = bc.getContext('2d'), W = 640, H = 360, sc = score || { mode: 'free' };
    g.fillStyle = pal.boardBg; g.fillRect(0, 0, W, H);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#E8F542'; g.fillRect(0, 0, W, 8);
    g.fillStyle = pal.boardInk; g.font = '700 30px Inter, Arial, sans-serif';
    g.fillText(sc.mode === 'match' ? (sc.title || 'MATCH') : 'PRACTICE FIELD', W / 2, 52);
    if (sc.mode === 'match') {
      g.fillStyle = '#9C4636'; g.fillRect(40, 100, 200, 170); g.fillStyle = '#44609A'; g.fillRect(400, 100, 200, 170);
      g.fillStyle = '#F2F2EC'; g.font = '800 110px Inter, Arial, sans-serif';
      g.fillText(String(sc.red), 140, 192, 180); g.fillText(sc.blue === null ? '-' : String(sc.blue), 500, 192, 180);
      g.fillStyle = pal.boardInk; g.font = '800 64px Inter, Arial, sans-serif'; g.fillText(sc.clock, W / 2, 180);
      g.font = '600 22px Inter, Arial, sans-serif'; g.fillStyle = '#A3A69C'; g.fillText(sc.phase, W / 2, 236);
      g.fillText('RED', 140, 300); g.fillText('BLUE', 500, 300);
    } else {
      g.font = 'italic 900 64px Inter, Arial, sans-serif'; g.fillStyle = pal.boardInk; g.fillText('KILOWATT CHAOS', W / 2, 160, 560);
      g.font = '800 40px Inter, Arial, sans-serif'; g.fillStyle = '#E8F542'; g.fillText('37690', W / 2, 226);
      g.font = '600 24px Inter, Arial, sans-serif'; g.fillStyle = '#A3A69C'; g.fillText(`SCORE ${sc.red || 0}`, W / 2, 300);
    }
    btex.needsUpdate = true;
  }
  function paint() {
    pal = isDark(stage) ? PAL.dark : PAL.light;
    paintFloor();
    { const g = wc.getContext('2d'), grd = g.createLinearGradient(0, 0, 0, 256); grd.addColorStop(0, pal.wallTop); grd.addColorStop(0.72, pal.wall); grd.addColorStop(0.73, pal.joint); grd.addColorStop(1, pal.wall); g.fillStyle = grd; g.fillRect(0, 0, 16, 256); wtex.needsUpdate = true; }
    ceilMat.color.set(pal.wallTop);
    { const g = dc.getContext('2d'); g.fillStyle = pal.drape; g.fillRect(0, 0, 256, 64);
      for (let i = 0; i < 16; i++) { const x = i * 16, grd = g.createLinearGradient(x, 0, x + 16, 0); grd.addColorStop(0, 'rgba(0,0,0,.32)'); grd.addColorStop(0.45, 'rgba(255,255,255,.07)'); grd.addColorStop(1, 'rgba(0,0,0,.32)'); g.fillStyle = grd; g.fillRect(x, 0, 16, 64); }
      dtex.needsUpdate = true; }
    for (const k of ['truss', 'tape', 'red', 'blue', 'skirt', 'bleach', 'top', 'post', 'belt']) if (mats[k]) mats[k].color.set(pal[k]);
    if (mats.pipe) mats.pipe.color.set(pal.truss);
    if (mats.laptop) mats.laptop.color.set(pal.post);
    if (mats.case) mats.case.color.set(pal.skirt);
    if (mats.glow) mats.glow.color.set(pal.lamp);
    if (mats.pier) mats.pier.color.set(pal.joint);
    lensMat.color.set(pal.lamp);
    for (const b of banners) { const g = b.c.getContext('2d'); b.paint(g, b.c.width, b.c.height, pal); b.t.needsUpdate = true; }
    paintBoard();
    return pal;
  }
  paint();
  return {
    group, paint,
    /** The colour the far walls fade to, for the scene's fog. */
    get haze() { return pal.wall; },
    /** Show the live match on the score screen: { mode, red, blue, clock, phase }. */
    board(s) { const k = JSON.stringify(s); if (k === board.userData.k) return; board.userData.k = k; score = s; paintBoard(); },
    dispose() { for (const t of [ftex, wtex, dtex, btex, ...banners.map((b) => b.t)]) t.dispose(); },
  };
}
