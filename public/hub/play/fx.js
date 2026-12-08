// Hand-drawn "sketch" effects for the Play game, drawn on a 2D canvas over the 3D view.
// Every effect is redrawn with a fresh wobble 12 times a second (line "boil"), like ink on paper, in the
// Kilowatt Chaos colours: lime, cyan, blue and yellow with a dark ink outline. It is cheap enough for phones:
// a few hundred line segments a frame at most, nothing in the 3D scene.
const INK = '#141817';
// The hub's own colours: volt lime, paper, soft volt and concrete. Nothing louder than the rest of the site.
const KC = ['#E8F542', '#FAFAF8', '#EBF974', '#DFDFD7'];
const TAU = Math.PI * 2;

// Small, stable pseudo-random numbers, so a stroke keeps its shape between boil ticks.
function rnd(seed) {
  let s = (seed * 2654435761) >>> 0;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 10000) / 10000; };
}

export function createFx(stage, camera) {
  const cv = document.createElement('canvas');
  cv.className = 'play-fx';
  stage.appendChild(cv);
  const g = cv.getContext('2d');
  let W = 1, H = 1, dpr = 1;
  const list = [];
  // Everything is drawn big: 1.7 times on a laptop, a little less on a small phone screen.
  const K = () => (Math.min(W, H) < 500 ? 1.35 : 1.7);
  const zoom = (p) => { const k = K(); g.translate(p.x, p.y); g.scale(k, k); g.translate(-p.x, -p.y); };
  let shake = 0;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = stage.clientWidth; H = stage.clientHeight;
    cv.width = Math.max(1, Math.round(W * dpr)); cv.height = Math.max(1, Math.round(H * dpr));
  }
  function screen(v) {
    const p = v.clone().project(camera);
    return { ok: p.z < 1 && Math.abs(p.x) < 1.4 && Math.abs(p.y) < 1.4, x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H };
  }

  // A wobbly line through points, drawn twice a hair apart like a quick pen sketch.
  function sketch(pts, { color = INK, width = 3, rough = 2, seed = 1, close = false, passes = 2 } = {}) {
    g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round';
    for (let k = 0; k < passes; k++) {
      const r = rnd(seed * 7 + k * 131);
      g.beginPath();
      pts.forEach(([x, y], i) => { const jx = (r() - 0.5) * rough * 2, jy = (r() - 0.5) * rough * 2; i ? g.lineTo(x + jx, y + jy) : g.moveTo(x + jx, y + jy); });
      if (close) g.closePath();
      g.stroke();
    }
  }
  // A lightning bolt from a to b: a zigzag with a fat lime core and an ink edge.
  function bolt(ax, ay, bx, by, seed, w = 1) {
    const r = rnd(seed), n = 6, dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    const pts = [[ax, ay]];
    for (let i = 1; i < n; i++) { const t = i / n, o = (i % 2 ? 1 : -1) * (6 + r() * 10) * w; pts.push([ax + dx * t + nx * o, ay + dy * t + ny * o]); }
    pts.push([bx, by]);
    sketch(pts, { color: INK, width: 7 * w, rough: 1, seed, passes: 1 });
    sketch(pts, { color: KC[0], width: 3.5 * w, rough: 1.2, seed: seed + 3, passes: 1 });
    sketch(pts, { color: '#ffffff', width: 1.2 * w, rough: 0.6, seed: seed + 5, passes: 1 });
  }
  function burst(x, y, rIn, rOut, n, seed, color) {
    const r = rnd(seed);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + r() * 0.3, r0 = rIn * (0.8 + r() * 0.4), r1 = rOut * (0.7 + r() * 0.5);
      const p = [[x + Math.cos(a) * r0, y + Math.sin(a) * r0], [x + Math.cos(a) * r1, y + Math.sin(a) * r1]];
      sketch(p, { color: INK, width: 6, rough: 1, seed: seed + i, passes: 1 });
      sketch(p, { color: color || KC[i % 4], width: 3, rough: 1.4, seed: seed + i + 50, passes: 1 });
    }
  }
  function ring(x, y, rad, seed, color, width = 3) {
    const pts = [];
    for (let i = 0; i <= 18; i++) { const a = (i / 18) * TAU; pts.push([x + Math.cos(a) * rad, y + Math.sin(a) * rad * 0.82]); }
    sketch(pts, { color: INK, width: width + 3, rough: 2, seed, passes: 1 });
    sketch(pts, { color, width, rough: 2.5, seed: seed + 9 });
  }
  function word(text, x, y, size, rot, fill, seed) {
    g.save();
    g.translate(x + (rnd(seed)() - 0.5) * 2, y); g.rotate(rot);
    g.font = `italic 900 ${size}px Inter, system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.strokeStyle = INK; g.lineWidth = size * 0.22; g.strokeText(text, 0, 0);
    g.fillStyle = fill; g.fillText(text, 0, 0);
    g.globalAlpha *= 0.55; g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(1, size * 0.04);
    g.strokeText(text, -size * 0.03, -size * 0.04);
    g.restore();
  }
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  const pop = (t) => (t < 0.18 ? 0.4 + (t / 0.18) * 0.85 : t < 0.3 ? 1.25 - ((t - 0.18) / 0.12) * 0.25 : 1);

  // ---------------------------------------------------------------- Effect kinds
  const KINDS = {
    // Launch: a bolt kicks out of the launcher in the direction of the shot.
    launch(e, k, b) {
      const p = screen(e.at); if (!p.ok) return; zoom(p);
      const q = screen(e.to); const dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy) || 1;
      const len = 40 + 50 * ease(k), ux = dx / L, uy = dy / L;
      g.globalAlpha = 1 - k;
      bolt(p.x, p.y, p.x + ux * len, p.y + uy * len, e.seed + b, 1);
      bolt(p.x, p.y, p.x + (ux * 0.8 - uy * 0.5) * len * 0.6, p.y + (uy * 0.8 + ux * 0.5) * len * 0.6, e.seed + b + 20, 0.6);
      ring(p.x, p.y, 10 + 26 * ease(k), e.seed + b, KC[1], 2.5);
    },
    // A ball lands in our CELL.
    score(e, k, b) {
      const p = screen(e.at); if (!p.ok) return; zoom(p);
      g.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      burst(p.x, p.y, 14 + 10 * ease(k), 30 + 26 * ease(k), 10, e.seed + b);
      word(e.text, p.x, p.y - 30 - 40 * ease(k), 30 * pop(k), -0.12, KC[0], e.seed + b);
    },
    // HIVE TIP: the big one. Burst, shout, and a shower of sketchy paper bits in team colours.
    tip(e, k, b) {
      const p = screen(e.at); if (!p.ok) return; zoom(p);
      g.globalAlpha = k > 0.8 ? (1 - k) / 0.2 : 1;
      burst(p.x, p.y, 30 + 30 * ease(k), 80 + 70 * ease(k), 16, e.seed + b);
      for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + e.seed; bolt(p.x, p.y, p.x + Math.cos(a) * (70 + 60 * ease(k)), p.y + Math.sin(a) * (70 + 60 * ease(k)), e.seed + b + i * 9, 1.1); }
      const t = e.age;
      for (const c of e.bits) {
        const x = p.x + c.vx * t, y = p.y + c.vy * t + 380 * t * t, a = c.a + c.w * t;
        if (y > H + 20) continue;
        g.save(); g.translate(x, y); g.rotate(a);
        g.fillStyle = c.col; g.strokeStyle = INK; g.lineWidth = 2;
        g.beginPath(); g.moveTo(-c.s, -c.s * 0.5); g.lineTo(c.s, -c.s * 0.2); g.lineTo(c.s * 0.2, c.s * 0.6); g.closePath();
        g.fill(); g.stroke(); g.restore();
      }
      word('HIVE TIP!', p.x, p.y - 70 - 20 * ease(k), 54 * pop(k), -0.08, KC[0], e.seed + b);
      word('+20', p.x + 70, p.y - 20, 40 * pop(Math.max(0, k - 0.08)), 0.1, KC[3], e.seed + b + 4);
    },
    // Drift: ink streaks trail behind the robot and lime sparks fly off the wheels.
    drift(e, k, b) {
      const p = screen(e.at); if (!p.ok) return; zoom(p);
      const q = screen(e.to); const dx = q.x - p.x, dy = q.y - p.y;
      g.globalAlpha = (1 - k) * 0.9;
      const r = rnd(e.seed);
      for (let i = 0; i < 3; i++) {
        const o = (r() - 0.5) * 34, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
        const x0 = p.x + nx * o, y0 = p.y + ny * o, s = 0.4 + 0.6 * r();
        sketch([[x0, y0], [x0 + dx * s * (1 + k), y0 + dy * s * (1 + k)]], { color: i ? INK : KC[1], width: i ? 2 : 3, rough: 1.5, seed: e.seed + b + i, passes: 1 });
      }
      for (let i = 0; i < 2; i++) {
        const a = r() * TAU, d = 8 + 26 * k;
        sketch([[p.x + Math.cos(a) * d, p.y + Math.sin(a) * d], [p.x + Math.cos(a) * (d + 8), p.y + Math.sin(a) * (d + 8)]], { color: KC[0], width: 3, rough: 1, seed: e.seed + i, passes: 1 });
      }
    },
    // Picked up a ball: a quick lime tick at the intake.
    pick(e, k, b) {
      const p = screen(e.at); if (!p.ok) return; zoom(p);
      g.globalAlpha = 1 - k;
      ring(p.x, p.y, 8 + 22 * ease(k), e.seed + b, e.color || KC[3], 2.5);
    },
    // Emote: a swirl of motion lines around the robot and a shout.
    emote(e, k, b) {
      const p = screen(e.at); if (!p.ok) return; zoom(p);
      g.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
      const R = e.big || 70;
      if (e.text === 'SPIN!') {
        for (let j = 0; j < 3; j++) {
          const pts = [], a0 = e.age * 9 + j * 2.1;
          for (let i = 0; i <= 10; i++) { const a = a0 + i * 0.16; pts.push([p.x + Math.cos(a) * R * (0.9 + j * 0.12), p.y + Math.sin(a) * R * 0.45 * (0.9 + j * 0.12)]); }
          sketch(pts, { color: KC[j + 1], width: 3.5, rough: 1.5, seed: e.seed + b + j });
        }
      } else if (e.text === 'HOP!') {
        for (let i = -1; i <= 1; i++) sketch([[p.x + i * 18, p.y + 26], [p.x + i * 26, p.y + 44]], { color: INK, width: 3, rough: 1.2, seed: e.seed + b + i + 5 });
      } else {
        for (const s of [-1, 1]) for (let i = 0; i < 3; i++) sketch([[p.x + s * (R * 0.7 + i * 7), p.y - 18 + i * 14], [p.x + s * (R * 0.7 + i * 7 + 14), p.y - 22 + i * 14]], { color: i % 2 ? INK : KC[1], width: 3, rough: 1.5, seed: e.seed + b + i * 3 + s });
      }
      word(e.text, p.x, p.y - R * 0.95, 34 * pop(k), -0.1, KC[(e.seed % 3) + 1], e.seed + b);
    },
    // Speed lines: ink and lightning streaks stream off the robot when it is really moving.
    speed(e, k, b) {
      const p = screen(e.at); if (!p.ok) return; zoom(p);
      const q = screen(e.to); let dx = q.x - p.x, dy = q.y - p.y; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
      const nx = -dy, ny = dx, r = rnd(e.seed);
      g.globalAlpha = (1 - k) * 0.95;
      for (let i = 0; i < 5; i++) {
        const o = (r() - 0.5) * 60, s0 = 18 + r() * 20 + 60 * k, len = 30 + r() * 60;
        const x0 = p.x + nx * o + dx * s0, y0 = p.y + ny * o + dy * s0;
        sketch([[x0, y0], [x0 + dx * len, y0 + dy * len]], { color: i % 2 ? INK : KC[i % 4], width: i % 2 ? 2.2 : 3.4, rough: 1.2, seed: e.seed + i + b, passes: 1 });
      }
      if (e.hot) bolt(p.x + dx * 16, p.y + dy * 16, p.x + dx * (60 + 40 * k) + nx * 10, p.y + dy * (60 + 40 * k) + ny * 10, e.seed + b, 0.7);
    },
    // Peel out: bolts and a dust ring kick out from under the robot when it takes off from a stop.
    peel(e, k, b) {
      const p = screen(e.at); if (!p.ok) return; zoom(p);
      const q = screen(e.to); let dx = q.x - p.x, dy = q.y - p.y; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
      g.globalAlpha = 1 - k;
      for (const a of [-0.6, 0, 0.6]) { const c = Math.cos(a), s2 = Math.sin(a), ux = dx * c - dy * s2, uy = dx * s2 + dy * c; bolt(p.x, p.y, p.x + ux * (40 + 50 * ease(k)), p.y + uy * (40 + 50 * ease(k)), e.seed + b + a * 10, 0.9); }
      ring(p.x, p.y, 16 + 40 * ease(k), e.seed + b, '#ffffff', 3);
      ring(p.x, p.y, 8 + 26 * ease(k), e.seed + b + 2, KC[1], 2.5);
    },
    // Bonk: stars and a shout when the robot runs into a wall or a rail at speed.
    bonk(e, k, b) {
      const p = screen(e.at); if (!p.ok) return; zoom(p);
      g.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      burst(p.x, p.y, 10 + 8 * ease(k), 26 + 22 * ease(k), 9, e.seed + b, KC[3]);
      for (let i = 0; i < 3; i++) {
        const a = e.seed + i * 2.1 + k * 3, R = 30 + 14 * ease(k), x = p.x + Math.cos(a) * R, y = p.y - 26 + Math.sin(a) * R * 0.4, pts = [];
        for (let j = 0; j <= 10; j++) { const t = (j / 10) * TAU, rr = j % 2 ? 3 : 8; pts.push([x + Math.cos(t) * rr, y + Math.sin(t) * rr]); }
        sketch(pts, { color: INK, width: 4, rough: 0.6, seed: e.seed + i, passes: 1 }); sketch(pts, { color: KC[3], width: 2, rough: 0.6, seed: e.seed + i, passes: 1 });
      }
      word('BONK!', p.x, p.y - 44 - 10 * ease(k), 26 * pop(k), 0.08, KC[3], e.seed + b);
    },
    // A plain shout in the middle of the screen (match start, time).
    shout(e, k, b) {
      g.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
      burst(W / 2, H * 0.42, 40, 110 + 40 * ease(k), 18, e.seed + b);
      word(e.text, W / 2, H * 0.42, Math.min(72, W / 9) * pop(k), -0.06, KC[0], e.seed + b);
    },
  };

  function add(type, o = {}) {
    if (list.length > 60) list.shift();
    const e = { type, age: 0, life: o.life || ({ launch: 0.5, score: 1.2, tip: 2.4, drift: 0.4, pick: 0.45, emote: 1.25, shout: 1.4, speed: 0.28, peel: 0.5, bonk: 0.9 }[type]), seed: (Math.random() * 1e6) | 0, ...o };
    if (type === 'tip') {
      e.bits = Array.from({ length: 46 }, (_, i) => ({ vx: (Math.random() - 0.5) * 900, vy: -200 - Math.random() * 520, a: Math.random() * TAU, w: (Math.random() - 0.5) * 14, s: 5 + Math.random() * 7, col: KC[i % 4] }));
      shake = 0.35;
    }
    list.push(e);
  }

  function frame(dt) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    if (!list.length) { cv.style.transform = ''; return; }
    const boil = Math.floor(performance.now() / 83);
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      e.age += dt;
      const k = e.age / e.life;
      if (k >= 1) { list.splice(i, 1); continue; }
      g.save();
      KINDS[e.type](e, k, boil % 7);
      g.restore();
    }
    // A little shake on the big moments, on the sketch layer only, so the 3D view stays steady to drive.
    if (shake > 0) { shake = Math.max(0, shake - dt); const s = shake * 18; cv.style.transform = `translate(${(Math.random() - 0.5) * s}px, ${(Math.random() - 0.5) * s}px)`; }
    else cv.style.transform = '';
  }

  resize();
  return { add, frame, resize, busy: () => list.length > 0, destroy() { cv.remove(); } };
}
