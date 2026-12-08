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
  // Scoring effects are drawn at a calm size, a little smaller on a phone.
  const K = () => (Math.min(W, H) < 500 ? 0.85 : 1);
  const zoom = (p) => { const k = K(); g.translate(p.x, p.y); g.scale(k, k); g.translate(-p.x, -p.y); };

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
  function burst(x, y, rIn, rOut, n, seed, color) {
    const r = rnd(seed);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + r() * 0.3, r0 = rIn * (0.8 + r() * 0.4), r1 = rOut * (0.7 + r() * 0.5);
      const p = [[x + Math.cos(a) * r0, y + Math.sin(a) * r0], [x + Math.cos(a) * r1, y + Math.sin(a) * r1]];
      sketch(p, { color: INK, width: 6, rough: 1, seed: seed + i, passes: 1 });
      sketch(p, { color: color || KC[i % 4], width: 3, rough: 1.4, seed: seed + i + 50, passes: 1 });
    }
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
      burst(p.x, p.y, 18 + 14 * ease(k), 44 + 30 * ease(k), 12, e.seed + b);
      const t = e.age;
      for (const c of e.bits) {
        const x = p.x + c.vx * t, y = p.y + c.vy * t + 380 * t * t, a = c.a + c.w * t;
        if (y > H + 20) continue;
        g.save(); g.translate(x, y); g.rotate(a);
        g.fillStyle = c.col; g.strokeStyle = INK; g.lineWidth = 2;
        g.beginPath(); g.moveTo(-c.s, -c.s * 0.5); g.lineTo(c.s, -c.s * 0.2); g.lineTo(c.s * 0.2, c.s * 0.6); g.closePath();
        g.fill(); g.stroke(); g.restore();
      }
      word('HIVE TIP!', p.x, p.y - 58 - 12 * ease(k), 34 * pop(k), -0.08, KC[0], e.seed + b);
      word('+20', p.x + 56, p.y - 18, 26 * pop(Math.max(0, k - 0.08)), 0.1, KC[3], e.seed + b + 4);
    },
    // Speed lines: a few thin streaks trail behind the robot when it is really moving. They start clear of the
    // robot and never draw over it.
    speed(e, k, b) {
      const p = screen(e.at); if (!p.ok) return;
      const q = screen(e.to); let dx = q.x - p.x, dy = q.y - p.y; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
      const nx = -dy, ny = dx, r = rnd(e.seed), span = Math.min(L * 0.9, 46);
      g.globalAlpha = (1 - k) * 0.6;
      for (let i = 0; i < 3; i++) {
        const o = (r() - 0.5) * span, s0 = r() * 10 + 26 * k, len = 14 + r() * 26;
        const x0 = p.x + nx * o + dx * s0, y0 = p.y + ny * o + dy * s0;
        sketch([[x0, y0], [x0 + dx * len, y0 + dy * len]], { color: i === 1 ? KC[1] : INK, width: i === 1 ? 2 : 1.6, rough: 0.8, seed: e.seed + i + b, passes: 1 });
      }
    },
    // Bonk: a small burst and a word at the wall, on the far side from the robot.
    bonk(e, k, b) {
      const p = screen(e.at); if (!p.ok) return;
      const q = screen(e.to); let dx = q.x - p.x, dy = q.y - p.y; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
      g.globalAlpha = k > 0.6 ? (1 - k) / 0.4 : 1;
      burst(p.x, p.y, 5 + 4 * ease(k), 12 + 10 * ease(k), 7, e.seed + b, KC[3]);
      word('BONK', p.x + dx * 30, p.y + dy * 30 - 6 * ease(k), 15 * pop(k), 0.06, KC[3], e.seed + b);
    },
    // A plain shout in the middle of the screen (match start, time).
    shout(e, k, b) {
      g.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
      burst(W / 2, H * 0.24, 26, 60 + 20 * ease(k), 14, e.seed + b);
      word(e.text, W / 2, H * 0.24, Math.min(46, W / 12) * pop(k), -0.06, KC[0], e.seed + b);
    },
  };

  function add(type, o = {}) {
    if (list.length > 60) list.shift();
    const e = { type, age: 0, life: o.life || ({ score: 1.1, tip: 2.2, shout: 1.2, speed: 0.26, bonk: 0.7 }[type]), seed: (Math.random() * 1e6) | 0, ...o };
    if (type === 'tip') {
      e.bits = Array.from({ length: 26 }, (_, i) => ({ vx: (Math.random() - 0.5) * 520, vy: -160 - Math.random() * 320, a: Math.random() * TAU, w: (Math.random() - 0.5) * 12, s: 4 + Math.random() * 5, col: KC[i % 4] }));
    }
    list.push(e);
  }

  function frame(dt) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    if (!list.length) return;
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
  }

  resize();
  return { add, frame, resize, busy: () => list.length > 0, destroy() { cv.remove(); } };
}
