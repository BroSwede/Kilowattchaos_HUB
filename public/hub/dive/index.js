// "How it's made" deep dives: click a part on the robot, open it up, and learn how it works,
// how it was manufactured and what it does for the rest of the robot.
// This file is the pop-up shell (chapters, sliders, knobs, readouts). Each topic models its own 3D.
import { createStage, loadParts, THREE, clamp } from './kit.js';

// Four groups in an order that hooks a new student: start with what moves and scores, then what drives it,
// then the brain and sensors, then the code and math. The topics below are listed in the same order.
export const LEVELS = [
  ['made', 'How it’s made and how it works', 'Open up the motor and the battery, then see how the wheels, gears, frame, intake and launcher do their jobs'],
  ['elec', 'Sensors and electronics', 'The Control Hub, the sensors, the power, and fixing problems'],
  ['code', 'Code and math', 'The loop, the math that steers the robot, and how the code runs a match'],
];
const TOPICS = {
  motor: { load: () => import('./motor.js'), name: 'Motor', sys: 'drivetrain', blurb: 'Magnets, coils and gears: what makes a wheel turn', kind: 'made', level: 'made', icon: 'sliders', tabs: [['open', 'Open it up'], ['spin', 'Why it spins'], ['wind', 'Wind a stator'], ['gears', 'Planetary gears'], ['made', 'How it\u2019s made'], ['robot', 'On the robot']] },
  battery: { load: () => import('./battery.js'), name: 'Battery', sys: 'power', blurb: 'Ten small cells, and what volts and amps mean', kind: 'made', level: 'made', icon: 'bulb', tabs: [['open', 'Open it up'], ['cell', 'Inside a cell'], ['lab', 'Volts, amps, watts'], ['made', 'How it\u2019s made']] },
  wheels: { load: () => import('./wheels.js'), name: 'Mecanum wheels', sys: 'drivetrain', blurb: 'Why our robot can drive sideways', kind: 'works', level: 'made', icon: 'focus', tabs: [['roller', 'The rollers'], ['four', 'Four wheels'], ['tank', 'Tank or mecanum']] },
  gears: { load: () => import('./gears.js'), name: 'Gears', sys: 'drivetrain', blurb: 'Trading speed for muscle', kind: 'works', level: 'made', icon: 'reset', tabs: [['ratio', 'Speed or muscle'], ['drive', 'Why 19.2 to 1?']] },
  frame: { load: () => import('./frame.js'), name: 'Frame', sys: 'structure', blurb: 'From red rock to a drilled channel', kind: 'made', level: 'made', icon: 'home', tabs: [['ore', 'Rock to metal'], ['extrude', 'Squeeze it'], ['holes', 'Add the holes'], ['finish', 'Finish it'], ['shape', 'Why a U?']] },
  intake: { load: () => import('./intake.js'), name: 'Intake and ball path', sys: 'intake', blurb: 'Soft wheels that grab a ball and feed it to the launcher', kind: 'works', level: 'made', icon: 'layers', tabs: [['grab', 'The squeeze'], ['speed', 'Fast enough?'], ['path', 'One at a time'], ['jam', 'Jams']] },
  launcher: { load: () => import('./launcher.js'), name: 'The launcher', sys: 'launcher', blurb: 'How a spinning wheel throws a ball', kind: 'works', level: 'made', icon: 'flag', tabs: [['speed', 'Wheel to ball'], ['arc', 'Angle and arc'], ['recover', 'Spin back up'], ['steady', 'Same shot every time']] },
  hubs: { load: () => import('./hubs.js'), name: 'Control Hub and Driver Hub', sys: 'hardware', blurb: 'The robot\u2019s brain, and how a stick push reaches a wheel', kind: 'works', level: 'elec', icon: 'bot', tabs: [['signal', 'Stick to wheel'], ['ports', 'Ports tour'], ['inside', 'Open it up'], ['motor', 'Motor port'], ['servo', 'Servo port'], ['sensor', 'Sensor ports']] },
  sensors: { load: () => import('./sensors.js'), name: 'Sensors', sys: 'intake', blurb: 'How the robot feels the world', kind: 'works', level: 'elec', icon: 'zap', tabs: [['enc', 'Encoder'], ['imu', 'IMU (gyro)'], ['dist', 'Distance'], ['color', 'Colour']] },
  power: { load: () => import('./power.js'), name: 'Power budget', sys: 'power', blurb: 'Amps, the 20 amp fuse, and how long a battery lasts', kind: 'works', level: 'elec', icon: 'sun', tabs: [['one', 'One motor'], ['budget', 'Power budget'], ['match', 'Will it last?']] },
  fix: { load: () => import('./fix.js'), name: 'Troubleshooting', sys: 'structure', blurb: 'What to check first, and how to find the one broken part', kind: 'works', level: 'elec', icon: 'wrench', tabs: [['find', 'What do I check?'], ['swap', 'Swap one thing']] },
  math: { load: () => import('./math.js'), name: 'Code and math', sys: 'ballpath', blurb: 'The loop, control that steers itself, and names that must match', kind: 'works', level: 'code', icon: 'code', tabs: [['stick', 'Joystick math'], ['loop', 'The loop'], ['pid', 'Turn to 90\u00b0'], ['drive', 'Drive a distance'], ['names', 'Names must match'], ['plan', 'Plan an autonomous']] },
};
const KIND = { made: 'How it\u2019s made and how it works', works: 'How it works' };
export const DIVES = Object.entries(TOPICS).map(([key, t]) => ({ key, name: t.name, sys: t.sys, blurb: t.blurb, kind: t.kind || 'made', level: t.level || 'made', icon: t.icon || 'sparkle', tabs: t.tabs || [], chapters: (t.tabs || []).length || t.chapters || 0 }));

// Which deep dive (and which chapter of it) explains each kind of part on the robot.
// Every part type on the StarterBot has one, so any part you click can open an explainer.
const PART_DIVE = {
  '12V Battery': ['battery'], 'Battery Mount': ['power', 'budget'],
  'Drive Motor': ['motor'], 'Intake Motor': ['motor', 'robot'], 'Launcher Motor': ['launcher', 'steady'],
  'Mecanum Wheel': ['wheels'],
  'Flywheel': ['launcher'], 'Launcher Mount': ['launcher', 'arc'],
  'Intake Roller': ['intake'], '48mm Gecko Wheel': ['intake'], '72mm Gecko Wheel': ['intake'],
  'Hopper Panel': ['intake', 'path'], 'Ramp Panel': ['intake', 'path'],
  'Hopper Servo': ['hubs', 'servo'], 'Speed Servo': ['hubs', 'servo'], 'Compact ServoBlock': ['hubs', 'servo'],
  '100-Tooth Gear': ['gears'], '20-Tooth Gear': ['gears'],
  '8mm REX Shaft': ['motor', 'gears'], 'Hub': ['gears'], 'Bearing / Collar': ['gears'],
  '15-Hole U-Channel': ['frame'], 'U-Channel': ['frame'],
  'Dual Block Mount': ['frame', 'holes'], 'Quad Block Mount': ['frame', 'holes'], 'Standoff / Spacer': ['frame', 'holes'], 'Hardware': ['frame', 'holes'],
};
// Chapters that were folded into another one keep their old links working.
const MOVED = {
  'code': ['math', 'names'], 'code:clock': ['math', 'loop'], 'code:names': ['math', 'names'], 'code:plan': ['math', 'plan'],
  'battery:robot': ['power', 'budget'], 'wheels:size': ['sensors', 'enc'], 'gears:planet': ['motor', 'gears'],
  'hubs:two': ['hubs', 'signal'], 'motor:cut': ['motor', 'wind'], 'hubs:power': ['hubs', 'ports'], 'frame:stamp': ['frame', 'extrude'], 'fix:safe': ['fix', 'swap'],
};
/** Where a dive key (and chapter) lives now: [key, chapter] or null when there is no such dive. */
export function resolveDive(key, chapter) {
  const hit = MOVED[chapter ? `${key}:${chapter}` : key] || (TOPICS[key] ? null : MOVED[key]);
  if (hit) return hit;
  return TOPICS[key] ? [key, chapter || undefined] : null;
}
export function chapterFor(info) {
  if (!info || !info.name) return null;
  const hit = PART_DIVE[info.name];
  if (hit && TOPICS[hit[0]]) return hit;
  if (/Motor$/.test(info.name)) return ['motor'];
  if (/U-Channel$/.test(info.name)) return ['frame'];
  return null;
}
export function topicFor(info) { const c = chapterFor(info); return c ? c[0] : null; }
// A part on the robot to jump to when a dive is opened from the shortcut buttons.
export const PART_FOR = { battery: '12V Battery', motor: 'Drive Motor', frame: '15-Hole U-Channel' };

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ICON = (id, cls = 'i') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;

// Turn the real CAD part (cloned from the robot viewer) so its long side lies along X, centre it,
// and scale it to `length`. With `shaft`, the thin shaft end is pointed toward +X.
export function fitReal(obj, length, { shaft = false } = {}) {
  if (!obj) return null;
  obj.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(obj);
  const size = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
  const ax = [['x', size.x], ['y', size.y], ['z', size.z]].sort((p, q) => q[1] - p[1]).map((p) => p[0]);
  const unit = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
  // Rows of the rotation: long side to X, short side to Y, the one left over to Z.
  const rot = new THREE.Matrix4().makeBasis(unit[ax[0]], unit[ax[2]], unit[ax[1]]).transpose();
  if (rot.determinant() < 0) rot.premultiply(new THREE.Matrix4().makeScale(1, 1, -1));
  const inner = new THREE.Group();
  obj.position.sub(c);
  inner.add(obj);
  inner.applyMatrix4(rot);
  const out = new THREE.Group();
  out.add(inner);
  const k = length / Math.max(size[ax[0]], 1e-6);
  out.scale.setScalar(k);
  if (shaft) {
    out.updateMatrixWorld(true);
    const far = [0, 0], v = new THREE.Vector3(), half = length / 2;
    out.traverse((o) => {
      if (!o.isMesh) return;
      const pos = o.geometry.attributes.position, step = Math.max(1, Math.floor(pos.count / 4000));
      for (let i = 0; i < pos.count; i += step) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        const end = v.x > half * 0.86 ? 1 : v.x < -half * 0.86 ? 0 : -1;
        if (end >= 0) far[end] = Math.max(far[end], Math.hypot(v.y, v.z));
      }
    });
    if (far[0] < far[1]) inner.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI));
  }
  return out;
}

let open = null;
export function closeDive() { if (open) open.close(); }
export const isDiveOpen = () => !!open;

/**
 * Open a deep dive.
 * @param {string} key      'battery' | 'motor' | 'frame' | 'hubs' | 'wheels' | 'sensors' | 'math' | 'launcher' | 'intake' | 'gears' | 'power' | 'fix'
 * @param {object} [opts]   { part: {name, sku, sys}, real: () => Object3D|null, startAt: chapter id,
 }
 */
export async function openDive(key, opts = {}) {
  const now = resolveDive(key, opts.startAt);
  if (!now) return;
  if (now[0] !== key || now[1] !== opts.startAt) { key = now[0]; opts = { ...opts, startAt: now[1] }; }
  const T = TOPICS[key];
  closeDive();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // A native modal dialog sits in the browser's top layer, so nothing on the page under it can show through.
  const el = document.createElement('dialog');
  el.className = 'dd';
  el.setAttribute('aria-label', `${T.kind === 'works' ? 'How it works' : "How it's made"}: ${T.name}`);
  el.innerHTML = `
    <div class="dd-stage" id="ddStage">
      <canvas id="ddCanvas" tabindex="0" aria-label="3D model for this chapter. Drag to turn it, scroll or pinch to zoom."></canvas>
      <div class="dd-labels" id="ddLabels" aria-hidden="true"></div>
      <div class="dd-top">
        <div class="dd-outs" id="ddOuts" aria-live="off"></div>
        <div class="dd-coderow"><button class="btn soft pill sm dd-codebtn" type="button" id="ddCodeBtn" aria-expanded="false" hidden>Show the code</button><button class="btn soft pill sm dd-copybtn" type="button" id="ddCopyBtn" hidden>Copy Java</button><span class="dd-copied" id="ddCopied" role="status" aria-live="polite"></span></div>
        <div class="dd-hud" id="ddHud" aria-live="off"></div>
      </div>
      <div class="dd-hint" id="ddHint">${ICON('reset', 'i sm')}Drag empty space to turn · scroll to zoom</div>
      <div class="dd-loading" id="ddLoading">Building the model</div>
      <button class="btn soft pill sm dd-labtoggle" type="button" id="ddLabToggle" aria-pressed="true">Labels: On</button>
    </div>
    <div class="dd-dock" id="ddDock" hidden></div>
    <div class="dd-side">
      <header class="dd-head">
        <div>
          <div class="eyebrow"><span class="dd-dot" style="--c:var(--sys-${T.sys})"></span>${KIND[T.kind] || KIND.made}</div>
          <h2 id="ddTitle">${esc(T.name)}</h2>
        </div>
        <button class="icon-btn sm" type="button" id="ddClose" aria-label="Close">${ICON('x')}</button>
      </header>
      <div class="dd-tabwrap" id="ddTabWrap">
        <button class="dd-tabarrow is-l" type="button" id="ddTabL" aria-label="Earlier chapters" hidden>‹</button>
        <nav class="dd-tabs" id="ddTabs" role="tablist" aria-label="Chapters"></nav>
        <button class="dd-tabarrow is-r" type="button" id="ddTabR" aria-label="More chapters" hidden>›</button>
      </div>
      <div class="dd-tipnote" id="ddTipNote" hidden></div>
      <div class="dd-body" id="ddBody" role="tabpanel"></div>
      <footer class="dd-foot">
        <button class="btn ghost pill" type="button" id="ddPrev">Back</button>
        <span class="cap" id="ddStep"></span>
        <button class="btn primary pill" type="button" id="ddNext">Next</button>
      </footer>
    </div>`;
  const prevFocus = opts.focusBack || document.activeElement;
  document.body.append(el);
  try { el.showModal(); } catch (err) { el.setAttribute('open', ''); }
  document.dispatchEvent(new Event('dive:open'));
  document.body.classList.add('no-scroll');
  requestAnimationFrame(() => { el.classList.add('is-open'); });
  const $ = (s) => el.querySelector(s);

  let stage = null, inst = null, closed = false, chapters = [], at = -1;
  const S = {}; // every control's current value, shared across chapters

  const close = () => {
    if (closed) return;
    closed = true;
    open = null;
    document.removeEventListener('keydown', onKey, true);
    el.classList.remove('is-open');
    document.body.classList.remove('no-scroll');
    document.dispatchEvent(new Event('dive:close'));
    if (inst && inst.dispose) inst.dispose();
    setTimeout(() => { if (stage) stage.dispose(); try { el.close(); } catch (err) { /* already closed */ } el.remove(); }, 260);
    if (prevFocus && prevFocus.focus) prevFocus.focus({ preventScroll: true });
    if (opts.onClose) opts.onClose();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); }
  };
  document.addEventListener('keydown', onKey, true);
  $('#ddClose').addEventListener('click', close);
  el.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  // A click on the dimmed page around the pop-up closes it (the backdrop belongs to the dialog itself).
  el.addEventListener('click', (e) => {
    if (e.target !== el) return;
    const r = el.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
  });
  // Labels on or off, remembered on this device.
  const labOn = (on) => {
    $('#ddLabels').classList.toggle('is-off', !on);
    const b = $('#ddLabToggle'); b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'Labels: On' : 'Labels: Off';
    try { localStorage.setItem('kwc-dive-labels', on ? '1' : '0'); } catch (err) { /* fine */ }
  };
  labOn((() => { try { return localStorage.getItem('kwc-dive-labels') !== '0'; } catch (err) { return true; } })());
  $('#ddLabToggle').addEventListener('click', () => labOn($('#ddLabels').classList.contains('is-off')));
  // Long chapter rows scroll, with arrows and faded edges showing there is more.
  const tabs = $('#ddTabs');
  const tabEdges = () => {
    const more = tabs.scrollWidth > tabs.clientWidth + 2;
    const l = more && tabs.scrollLeft > 2, r = more && tabs.scrollLeft + tabs.clientWidth < tabs.scrollWidth - 2;
    $('#ddTabL').hidden = !l; $('#ddTabR').hidden = !r;
    $('#ddTabWrap').classList.toggle('fade-l', l); $('#ddTabWrap').classList.toggle('fade-r', r);
  };
  tabs.addEventListener('scroll', tabEdges, { passive: true });
  new ResizeObserver(tabEdges).observe(tabs);
  $('#ddTabL').addEventListener('click', () => tabs.scrollBy({ left: -tabs.clientWidth * 0.7, behavior: reduced ? 'auto' : 'smooth' }));
  $('#ddTabR').addEventListener('click', () => tabs.scrollBy({ left: tabs.clientWidth * 0.7, behavior: reduced ? 'auto' : 'smooth' }));
  // A tapped label's note opens at the top of the side panel instead of over the model.
  const showTip = (t) => {
    const n = $('#ddTipNote');
    if (!t) { n.hidden = true; n.innerHTML = ''; return; }
    n.innerHTML = `<div class="dd-tiphead"><b>${esc(t.title)}</b><button class="icon-btn sm" type="button" aria-label="Close note">${ICON('x')}</button></div><div class="dd-tipbody">${t.html}</div>`;
    n.hidden = false;
    n.querySelector('button').addEventListener('click', () => { t.close(); showTip(null); });
    if (matchMedia('(max-width: 900px)').matches) n.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  };
  open = { close };
  $('#ddClose').focus({ preventScroll: true });

  let topic;
  try {
    stage = createStage({ canvas: $('#ddCanvas'), wrap: $('#ddStage'), labels: $('#ddLabels'), reduced, onTip: showTip });
    const [mod] = await Promise.all([T.load(), loadParts()]);
    if (closed) return;
    topic = mod.default({ part: opts.part || null, real: opts.real || (() => null), fitReal });
  } catch (err) {
    console.error(err);
    if (!closed) $('#ddLoading').textContent = `3D couldn't start here (${(err && err.message) || 'unknown error'}).`;
    return;
  }
  $('#ddLoading').remove();
  $('#ddTitle').textContent = topic.title;
  chapters = topic.chapters;

  {
    $('#ddTabs').innerHTML = chapters.map((c, i) => `<button type="button" role="tab" aria-selected="false" data-i="${i}"><span class="n">${i + 1}</span>${esc(c.tab)}</button>`).join('');
    $('#ddTabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) go(Number(b.dataset.i)); });
    $('#ddPrev').addEventListener('click', () => go(at - 1));
    $('#ddNext').addEventListener('click', () => (at === chapters.length - 1 ? close() : go(at + 1)));
  }
  const chapterHtml = (ch, kicker, extra = '') => `
      <div class="dd-kicker">${kicker}</div>
      <h3>${esc(ch.title)}</h3>${extra}
      ${ch.big ? `<p class="dd-big"><span>Big idea</span>${ch.big}</p>` : ''}
      <p class="dd-lead">${ch.lead}</p>
      ${ch.real ? `<p class="dd-real"><span>On our robot</span>${ch.real}</p>` : ''}
      ${(ch.more || []).length ? `<div class="dd-mores"><div class="dd-mh">Dig deeper</div>${ch.more.slice(0, ch.moreMax || 2).map(([q, a]) => `<details class="dd-more"><summary>${esc(q)}${ICON('plus', 'i sm')}</summary><div class="a">${a}</div></details>`).join('')}</div>` : ''}`;

  // ---- Controls ----
  const fmtOf = (c) => c.fmt || ((v) => `${v}${c.unit || ''}`);
  function rangeHtml(c) {
    return `<div class="ctrl dd-ctrl"><label for="dd-${c.id}">${esc(c.label)} <output id="dd-${c.id}-o"></output></label>
      <input type="range" id="dd-${c.id}" data-id="${c.id}" min="${c.min}" max="${c.max}" step="${c.step ?? 1}" value="${S[c.id]}"></div>`;
  }
  function knobHtml(c) {
    return `<div class="dd-knob" data-id="${c.id}">
      <div class="dial" id="dd-${c.id}-d"><svg viewBox="0 0 100 100" aria-hidden="true"><path class="tr" d="M 21.7 78.3 A 40 40 0 1 1 78.3 78.3"/><path class="fl" id="dd-${c.id}-f" d="M 21.7 78.3 A 40 40 0 1 1 78.3 78.3" pathLength="100"/></svg><span class="cap-dot" id="dd-${c.id}-p"></span></div>
      <div class="kt"><label for="dd-${c.id}">${esc(c.label)}</label><output id="dd-${c.id}-o"></output>
      <input type="range" class="sr-range" id="dd-${c.id}" data-id="${c.id}" min="${c.min}" max="${c.max}" step="${c.step ?? 1}" value="${S[c.id]}"></div></div>`;
  }
  function segHtml(c) {
    return `<div class="dd-segwrap"><span class="lbl">${esc(c.label)}</span><div class="seg dd-seg" role="radiogroup" aria-label="${esc(c.label)}" data-id="${c.id}">
      ${c.options.map(([v, l]) => `<button type="button" role="radio" aria-checked="${String(S[c.id]) === String(v)}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div></div>`;
  }
  function paint(c) {
    const v = S[c.id];
    if (c.type === 'seg') {
      el.querySelectorAll(`.dd-seg[data-id="${c.id}"] button`).forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === String(v))));
      return;
    }
    if (c.type === 'button') return;
    const inp = $(`#dd-${c.id}`), out = $(`#dd-${c.id}-o`);
    if (!inp) return;
    if (Number(inp.value) !== v) inp.value = v;
    const k = (v - c.min) / (c.max - c.min);
    out.textContent = fmtOf(c)(v);
    if (c.type === 'knob') {
      $(`#dd-${c.id}-f`).style.strokeDasharray = `${k * 100} 100`;
      $(`#dd-${c.id}-p`).style.transform = `rotate(${-135 + k * 270}deg)`;
    } else inp.style.setProperty('--fill', `${k * 100}%`);
  }
  function setValue(c, v, tell = true) {
    if (c.type !== 'seg') { const st = c.step ?? 1; v = clamp(Math.round(v / st) * st, c.min, c.max); v = Number(v.toFixed(4)); }
    if (S[c.id] === v) return;
    S[c.id] = v;
    paint(c);
    showWhen();
    if (tell && inst && inst.change) inst.change(c.id);
  }
  // A control can carry `when(S)`: it only shows while that is true (one chapter, two modes, never more than two controls).
  function showWhen() {
    for (const c of chapters[at].controls || []) {
      if (!c.when) continue;
      const inp = $(`#dd-${c.id}`), box = inp && (inp.closest('.dd-ctrl, .dd-knob') || inp);
      if (box) box.style.display = c.when(S) ? '' : 'none';
    }
  }
  function wire(ch) {
    const body = $('#ddDock');
    for (const c of ch.controls || []) {
      if (c.type === 'seg') {
        body.querySelector(`.dd-seg[data-id="${c.id}"]`).addEventListener('click', (e) => {
          const b = e.target.closest('button');
          if (!b) return;
          const raw = b.dataset.v, opt = c.options.find(([v]) => String(v) === raw);
          setValue(c, opt ? opt[0] : raw);
        });
      } else if (c.type === 'button') {
        body.querySelector(`#dd-${c.id}`).addEventListener('click', () => inst && inst.change && inst.change(c.id));
      } else {
        const inp = body.querySelector(`#dd-${c.id}`);
        inp.addEventListener('input', () => setValue(c, Number(inp.value)));
        if (c.type === 'knob') {
          const dial = body.querySelector(`#dd-${c.id}-d`);
          const turn = (e) => {
            const r = dial.getBoundingClientRect();
            let a = (Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) * 180) / Math.PI; // 0 = up
            a = clamp(a, -135, 135);
            setValue(c, c.min + ((a + 135) / 270) * (c.max - c.min));
          };
          dial.addEventListener('pointerdown', (e) => { dial.setPointerCapture(e.pointerId); turn(e); inp.focus({ preventScroll: true }); e.preventDefault(); });
          dial.addEventListener('pointermove', (e) => { if (dial.hasPointerCapture(e.pointerId)) turn(e); });
        }
      }
      paint(c);
    }
    showWhen();
  }

  // What a chapter can do to the page around the 3D stage.
  const ui = {
    out(id, value, sub) {
      const t = el.querySelector(`[data-out="${id}"]`);
      if (!t) return;
      const txt = String(value);
      if (t.firstChild.textContent !== txt) t.firstChild.textContent = txt;
      if (sub !== undefined) { const s = t.parentNode.querySelector('.sub'); if (s && s.textContent !== sub) s.textContent = sub; }
    },
    tone(id, tone) { const t = el.querySelector(`[data-out="${id}"]`); if (t) t.parentNode.dataset.tone = tone || ''; },
    note(html, tone) {
      const n = $('#ddNote');
      if (!n) return;
      if (n.dataset.html !== html) { n.innerHTML = html; n.dataset.html = html; }
      n.hidden = !html;
      n.dataset.tone = tone || '';
    },
    // Kept quiet on purpose: code sits behind a closed "Show the code" button, and the little
    // chips only show on chapters that keep score (hud: true).
    hud(html) {
      const h = $('#ddHud'), code = /<pre/.test(html);
      if (code) html = html.replace(/<span class="chip">.*?<\/span>/g, '');
      else if (!chapters[at].hud) html = '';
      if (h.dataset.html !== html) { h.innerHTML = html; h.dataset.html = html; }
      h.classList.toggle('is-code', code);
      $('#ddCodeBtn').hidden = !code;
      $('#ddCopyBtn').hidden = !code;
    },
    set(id, v, tell = false) { const c = (chapters[at].controls || []).find((x) => x.id === id); if (c) setValue(c, v, tell); },
    label(id, text) { const b = $(`#dd-${id}`); if (b && b.tagName === 'BUTTON') b.textContent = text; },
  };

  const setCode = (on) => { $('#ddHud').classList.toggle('is-open', on); const b = $('#ddCodeBtn'); b.setAttribute('aria-expanded', String(on)); b.textContent = on ? 'Hide the code' : 'Show the code'; };
  $('#ddCodeBtn').addEventListener('click', () => setCode(!$('#ddHud').classList.contains('is-open')));
  let copiedT = 0;
  $('#ddCopyBtn').addEventListener('click', async () => {
    const pre = $('#ddHud pre'), st = $('#ddCopied');
    if (!pre) return;
    try { await navigator.clipboard.writeText(pre.textContent); st.textContent = 'Copied'; } catch (err) { st.textContent = 'Could not copy'; }
    clearTimeout(copiedT); copiedT = setTimeout(() => { st.textContent = ''; }, 1600);
  });
  function go(i) {
    i = clamp(i, 0, chapters.length - 1);
    if (i === at) return;
    at = i;
    const ch = chapters[i];
    if (inst && inst.dispose) inst.dispose();
    inst = null;
    stage.clear();
    showTip(null);
    ui.hud('');
    setCode(false);
    $('#ddHint').hidden = i !== 0;
    // Controls a chapter used to have are now fixed at one sensible value.
    Object.assign(S, ch.fixed || {});
    for (const c of ch.controls || []) if (S[c.id] === undefined && c.type !== 'button') S[c.id] = c.value;
    el.querySelectorAll('#ddTabs button').forEach((b, n) => { b.setAttribute('aria-selected', String(n === i)); if (n === i) b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduced ? 'auto' : 'smooth' }); });
    const ctl = (ch.controls || []).map((c) => (c.type === 'knob' ? knobHtml(c) : c.type === 'seg' ? segHtml(c) : c.type === 'button' ? `<button class="btn soft pill dd-act" type="button" id="dd-${c.id}">${esc(c.label)}</button>` : rangeHtml(c))).join('');
    // Controls and live numbers sit on the 3D stage, next to the thing they change.
    const dock = $('#ddDock');
    dock.hidden = !ctl;
    dock.innerHTML = `
      <div class="dd-try">${ICON('reset', 'i sm')}<span><b>Try it</b> ${ch.try || 'Move a control and watch the model.'}</span></div>
      ${ctl ? `<div class="dd-controls">${ctl}</div>` : ''}
      <div class="dd-note" id="ddNote" hidden></div>`;
    dock.classList.remove('is-used');
    $('#ddOuts').innerHTML = (ch.readouts || []).slice(0, 2).map(([id, lab, sub]) => `<div class="dd-out"><div class="lab">${esc(lab)}</div><div class="val num" data-out="${id}"><span>–</span></div><div class="sub">${esc(sub || '')}</div></div>`).join('');
    $('#ddBody').innerHTML = chapterHtml(ch, `Chapter ${i + 1} of ${chapters.length}`);
    $('#ddBody').scrollTop = 0;
    $('#ddStep').textContent = `${i + 1} / ${chapters.length}`;
    $('#ddPrev').disabled = i === 0;
    $('#ddNext').innerHTML = i === chapters.length - 1 ? 'Done' : `<span>Next: ${esc(chapters[i + 1].tab)}</span>${ICON('arrow', 'i sm')}`;
    stage.setInset(() => (dock.hidden || getComputedStyle(dock).gridRow === 'auto' || window.innerWidth <= 900 ? 0 : dock.offsetHeight + 20));
    try {
      inst = ch.build(stage, S, ui) || {};
      const v = inst.view || ch.view;
      if (v) stage.setView(v.pos, v.target, at === i && stage.time > 0.3 ? 700 : 0);
      if (inst.tick) stage.onTick(inst.tick);
      if (inst.ground !== false) stage.ground(inst.groundY);
      for (const tp of inst.taps || []) stage.grab(tp.obj, { hint: tp.hint, hintAt: tp.hintAt, off: tp.off, dy: tp.dy, onTap: tp.onTap, onStart() { dock.classList.add('is-used'); } });
      // Parts of the model that drive a control when you drag them.
      for (const h of inst.handles || []) {
        const c = (ch.controls || []).find((x) => x.id === h.id);
        if (!c) continue;
        let from = 0;
        stage.grab(h.obj, {
          hint: h.hint, hintAt: h.hintAt, off: h.off, dy: h.dy, cursor: h.axis === 'x' ? 'ew-resize' : 'ns-resize',
          onStart() { from = S[c.id]; dock.classList.add('is-used'); },
          onDrag(dx, dy) { setValue(c, from + ((h.axis === 'x' ? dx : -dy) / (h.span || 240)) * (c.max - c.min) * (h.invert ? -1 : 1)); },
        });
      }
    } catch (err) {
      console.error(err);
      ui.note(`This chapter's 3D model hit a snag (${esc((err && err.message) || 'unknown error')}). The text still works.`, 'warn');
    }
    wire(ch);
  }
  $('#ddDock').addEventListener('pointerdown', () => { $('#ddDock').classList.add('is-used'); for (const h of el.querySelectorAll('.dd-label.is-hand')) h.classList.add('is-used'); });
  const first = Math.max(0, chapters.findIndex((c) => c.id === opts.startAt));
  go(first);
  window.__dive = { go, S, stage, close, set: (id, v) => ui.set(id, v, true) };
}
