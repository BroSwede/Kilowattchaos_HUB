// The Auto tester (/auto): paste a real FTC autonomous OpMode, press Init and Start like on the Driver Station,
// and watch team 37690's StarterBot run it on the BIOBUZZ field for 30 seconds. Same compiler and runtime as
// the game's code panel; this page adds a clean field, a start pose, the 30-second cut-off, the path the robot
// drove and a plain list of what happened. Loaded by game.js when the game is mounted with { tester: true }.
import { compile, extend, JavaCompileError } from './transpile.js';
import { createRuntime } from './runtime.js';
import { LIB } from './libs.js';
import { sample } from './samples.js';
import { loadConfig, fieldPose } from './config.js';
import { KEY_HELP } from './pads.js';

extend(LIB);
const KEY = 'kwc-auto-tester';
const IN = 0.0254, AUTO_S = 30;
const LINE = 18, PADY = 10;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const r1 = (v) => Math.round(v * 10) / 10;

// Start poses in Road Runner inches and degrees (x right, y away from the red drivers, 90 = facing away).
const STARTS = {
  launch: { label: 'Red, at the launch spot facing the wall', x: 48, y: -48, h: -45 },
  red1: { label: 'Red, right of the HIVE', x: 40, y: -60.5, h: 90 },
  red2: { label: 'Red, left of the HIVE', x: -30, y: -61, h: 90 },
  blue1: { label: 'Blue, left of the HIVE', x: 30, y: 61, h: -90 },
  blue2: { label: 'Blue, right of the HIVE', x: -40, y: 61, h: -90 },
};
const SAMPLES = [
  { id: 'mec', title: 'goBILDA StarterBotAuto, made for our mecanum robot', file: 'StarterBotAutoMecanums.java', start: 'launch', about: "goBILDA's own autonomous with the four drive motor names from their mecanum TeleOp, 104 mm wheels and the mecanum turning distance. It launches 3, backs up 4 inches, turns 45 degrees and drives 26 inches." },
  { id: 'kit', title: 'goBILDA StarterBotAuto, exactly as goBILDA ships it', file: 'StarterBotAuto.java', start: 'launch', about: "goBILDA's file, unchanged. It is written for the two-motor kit robot (left_drive, right_drive, 96 mm wheels), so on our mecanum robot each name drives both wheels on its side and the turns come out short. That is what the real robot would do with it too." },
  { id: 'enc', title: 'Kilowatt Chaos sample: encoders and the gyro (LinearOpMode)', gen: 'auto', start: 'red1', about: 'A LinearOpMode that starts by the wall, drives by encoder, turns with the IMU to face the HIVE and launches its three preloads.' },
];

export function mountTester(host, api) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { saved = {}; }
  const cfg = loadConfig();
  // the tester always uses the StarterBot's real names; "My robot" in the game can rename them
  Object.assign(cfg, { drive: { fl: 'left_front_drive', fr: 'right_front_drive', bl: 'left_back_drive', br: 'right_back_drive' }, mirror: { fl: true, fr: false, bl: true, br: false }, launcher: 'launcher', intake: 'intake', feeder: { kind: 'crservo2', names: ['left_feeder', 'right_feeder'] }, imu: 'imu', webcam: 'Webcam 1', tank: { left: 'left_drive', right: 'right_drive' }, namesHint: "Team 37690's robot configuration has: left_front_drive, right_front_drive, left_back_drive, right_back_drive (or left_drive and right_drive), launcher, left_feeder, right_feeder, imu, Webcam 1." });
  let start = { ...(STARTS[saved.startId] || STARTS.launch), id: STARTS[saved.startId] ? saved.startId : 'launch' };
  if (saved.startId === 'custom' && saved.custom) start = { ...saved.custom, id: 'custom', label: 'My own spot' };
  let preload = Number.isInteger(saved.preload) ? saved.preload : 3;
  let run = null, mark = null, tele = [], teleDirty = true, open = false, path = 0, lastP = null, traceT = 0, status = '', shownEvents = 0, finished = null;

  const el = document.createElement('aside');
  el.className = 'play-code at-panel';
  el.hidden = true;
  el.setAttribute('aria-label', 'Auto tester');
  el.innerHTML = `
    <header class="at-head">
      <div><h1 class="at-title">Auto tester</h1><p class="cap">Paste your autonomous OpMode. It runs on team 37690's StarterBot exactly as written: same names, encoders, motor modes and 30 seconds.</p></div>
    </header>
    <div class="at-scroll">
      <div class="pc-row">
        <select class="pc-in" data-at="sample" aria-label="Sample code">${SAMPLES.map((s) => `<option value="${s.id}">${esc(s.title)}</option>`).join('')}</select>
        <button class="btn ghost pill sm" type="button" data-at="load">Load</button>
      </div>
      <p class="cap pc-about" data-o="about"></p>
      <div class="pc-edit at-edit">
        <div class="pc-gutter" data-o="gutter" aria-hidden="true"></div>
        <div class="pc-scroll">
          <i class="pc-mark" data-o="mark" hidden></i>
          <textarea class="pc-ta" data-o="ta" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off" aria-label="Your autonomous OpMode, in Java" placeholder="Paste your whole .java file here"></textarea>
        </div>
      </div>
      <div class="pc-err" data-o="err" role="alert" hidden></div>
      <div class="at-setup">
        <label class="pc-f">Start<select class="pc-in" data-at="start">${Object.entries(STARTS).map(([k, s]) => `<option value="${k}">${esc(s.label)}</option>`).join('')}<option value="custom">My own spot</option></select></label>
        <label class="pc-f at-n">X in<input class="pc-in" data-at="x" inputmode="decimal"></label>
        <label class="pc-f at-n">Y in<input class="pc-in" data-at="y" inputmode="decimal"></label>
        <label class="pc-f at-n">Heading<input class="pc-in" data-at="h" inputmode="decimal"></label>
        <label class="pc-f at-n">Preload<select class="pc-in" data-at="preload">${[0, 1, 2, 3].map((n) => `<option value="${n}"${n === preload ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      </div>
      <div class="pc-ds">
        <button class="btn soft pill sm" type="button" data-at="init">Init</button>
        <button class="btn primary pill sm" type="button" data-at="start" disabled><svg class="i sm" aria-hidden="true"><use href="#i-play"/></svg>Start</button>
        <button class="btn ghost pill sm" type="button" data-at="stop" disabled>Stop</button>
        <button class="btn ghost pill sm" type="button" data-at="reset">Reset robot</button>
        <span class="at-clock" data-o="clock" aria-live="off">0.0 s</span>
      </div>
      <p class="pc-status" data-o="status" role="status"></p>
      <section class="at-out" aria-label="What happened">
        <h2 class="at-h">What happened</h2>
        <ol class="at-log" data-o="log"><li class="cap">Press Init, then Start.</li></ol>
        <p class="at-sum" data-o="sum" hidden></p>
        <h2 class="at-h">Telemetry</h2>
        <pre class="pc-tele" data-o="tele">Telemetry from your code shows up here.</pre>
      </section>
      <details class="at-help">
        <summary>What the tester copies from the real robot</summary>
        <ul>
          <li><b>Names.</b> left_front_drive, right_front_drive, left_back_drive, right_back_drive, launcher, left_feeder, right_feeder, imu, Webcam 1. The kit StarterBot's left_drive and right_drive also work: each turns both wheels on its side. A wrong name stops the OpMode, like on the robot.</li>
          <li><b>Directions.</b> Both left motors and the left feeder are mounted mirrored, so your code must reverse them. Feeders that fight each other jam; a launcher spinning backward throws nothing.</li>
          <li><b>Encoders.</b> 537.7 ticks per wheel turn on 104 mm wheels: about 41.9 ticks per inch. Turning follows the mecanum math from the CAD: wheel centres 414 mm apart and 264 mm front to back.</li>
          <li><b>Motor modes.</b> RUN_WITHOUT_ENCODER is battery power (top speed 1.6 m/s). RUN_USING_ENCODER and RUN_TO_POSITION cap at 85% of free speed, like the SDK. RUN_TO_POSITION stops within 5 ticks; BRAKE stops the wheels, FLOAT lets them coast.</li>
          <li><b>Launcher.</b> 28 ticks per turn. setVelocity(1125) takes about 0.8 s to pass 1075 from rest, and a shot slows the wheel. The spin-up time is an estimate: time your real launcher and we can match it.</li>
          <li><b>Time.</b> sleep, ElapsedTime and getRuntime use robot time. Autonomous stops at 30 seconds. init_loop runs while you wait after Init. During Init, click the field and use the keyboard as gamepad1: ${esc(KEY_HELP)}.</li>
          <li><b>Java.</b> LinearOpMode and OpMode; fields, methods, enums and switch; if, for, while, do; arrays and ArrayList; int, double and boolean math with Java's rules; String.format; Range.clip; import static. Also the IMU, AprilTags, Pedro Pathing, Road Runner and FTCLib basics.</li>
          <li><b>Not yet.</b> More than one class or file, inner classes, lambdas, command-based code, interfaces, try/catch with your own exceptions, EasyOpenCV, Kotlin. If your code uses one, the tester says which line.</li>
          <li><b>Not modelled.</b> Wheel slip beyond a 15% strafe loss, battery sag over a match, other robots. A real robot will land a little off; measure with a tape and compare.</li>
        </ul>
      </details>
    </div>`;
  host.appendChild(el);
  const $ = (k) => el.querySelector(`[data-o="${k}"]`), $a = (k) => el.querySelector(`[data-at="${k}"]`);
  const ta = $('ta'), gutter = $('gutter'), markEl = $('mark');

  // ---------------------------------------------------------------- editor
  let lines = 0;
  function gutterFill() {
    const n = ta.value.split('\n').length;
    if (n === lines) return;
    lines = n;
    let s = ''; for (let i = 1; i <= n; i++) s += i + '\n';
    gutter.textContent = s;
  }
  function placeMark() {
    if (!mark) { markEl.hidden = true; return; }
    markEl.hidden = false;
    markEl.className = `pc-mark ${mark.kind}`;
    markEl.style.transform = `translateY(${PADY + (mark.line - 1) * LINE - ta.scrollTop}px)`;
  }
  const setMark = (line, kind) => { const m = line > 0 ? { line, kind } : null; if ((m && mark && m.line === mark.line && m.kind === mark.kind) || (!m && !mark)) return; mark = m; placeMark(); };
  function reveal(line) { const y = (line - 1) * LINE; if (y < ta.scrollTop || y > ta.scrollTop + ta.clientHeight - LINE * 3) ta.scrollTop = Math.max(0, y - ta.clientHeight / 3); }
  ta.addEventListener('scroll', () => { gutter.scrollTop = ta.scrollTop; placeMark(); });
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify({ code: ta.value, sample: $a('sample').value, startId: start.id, custom: start.id === 'custom' ? { x: start.x, y: start.y, h: start.h } : null, preload })); } catch (e) { /* this visit only */ } };
  let storeT = 0;
  ta.addEventListener('input', () => { gutterFill(); if (mark && mark.kind === 'bad') { setMark(0); showError(null); } clearTimeout(storeT); storeT = setTimeout(store, 400); });
  ta.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); if (init()) begin(); return; }
    const put = (text) => { ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); };
    if (e.key === 'Tab' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); put('    '); }
  });
  function setCode(text) { ta.value = text; lines = 0; gutterFill(); ta.scrollTop = 0; setMark(0); showError(null); store(); }

  // ---------------------------------------------------------------- samples
  const cache = {};
  async function sampleCode(id) {
    const s = SAMPLES.find((x) => x.id === id) || SAMPLES[0];
    if (s.gen) return sample(s.gen).code(cfg);
    if (!cache[s.file]) {
      const res = await fetch(new URL(`./samples/${s.file}`, import.meta.url));
      if (!res.ok) throw new Error(`could not load ${s.file}`);
      cache[s.file] = await res.text();
    }
    return cache[s.file];
  }
  const about = () => { $('about').textContent = (SAMPLES.find((x) => x.id === $a('sample').value) || SAMPLES[0]).about; };
  $a('sample').addEventListener('change', about);
  let sureT = 0;
  const unsure = () => { clearTimeout(sureT); const b = $a('load'); b.classList.remove('is-sure'); b.textContent = 'Load'; };
  async function loadSample(force) {
    const b = $a('load');
    const known = await Promise.all(SAMPLES.map((s) => sampleCode(s.id).catch(() => '')));
    if (!force && ta.value.trim() && !known.includes(ta.value) && !b.classList.contains('is-sure')) {
      b.classList.add('is-sure'); b.textContent = 'Replace my code?';
      clearTimeout(sureT); sureT = setTimeout(unsure, 4000);
      return;
    }
    unsure();
    const sm = SAMPLES.find((x) => x.id === $a('sample').value);
    if (sm && sm.start && STARTS[sm.start]) { start = { ...STARTS[sm.start], id: sm.start }; drawStart(); place(); }
    try { setCode(await sampleCode($a('sample').value)); } catch (e) { showError({ line: 0, message: 'The sample could not load. Check your connection.' }, 'compile'); }
  }

  // ---------------------------------------------------------------- start pose
  function drawStart() {
    $a('start').value = start.id;
    $a('x').value = r1(start.x); $a('y').value = r1(start.y); $a('h').value = r1(start.h);
  }
  function place() {
    if (run) stopRun('Stopped');
    // Road Runner inches and degrees to the game: x = X, z = -Y, th = heading + 90 degrees
    api.prepare({ x: start.x * IN, z: -start.y * IN, th: ((start.h + 90) * Math.PI) / 180, preload });
    path = 0; lastP = null; finished = null;
    setClock(0);
  }
  $a('start').addEventListener('change', () => {
    const v = $a('start').value;
    start = v === 'custom' ? { ...start, id: 'custom', label: 'My own spot' } : { ...STARTS[v], id: v };
    drawStart(); store(); place();
  });
  for (const k of ['x', 'y', 'h']) {
    $a(k).addEventListener('change', () => {
      const n = parseFloat($a(k).value);
      if (!Number.isFinite(n)) { drawStart(); return; }
      const lim = k === 'h' ? 360 : 66;
      start = { ...start, [k]: Math.max(-lim, Math.min(lim, n)), id: 'custom', label: 'My own spot' };
      drawStart(); store(); place();
    });
  }
  $a('preload').addEventListener('change', () => { preload = Number($a('preload').value); store(); place(); });

  // ---------------------------------------------------------------- driver station
  function showError(e, when) {
    const box = $('err');
    if (!e) { box.hidden = true; box.textContent = ''; return; }
    box.hidden = false;
    box.innerHTML = `<b>${when === 'compile' ? 'This will not build' : 'Your OpMode crashed'}${e.line ? `, line ${e.line}` : ''}:</b> ${esc(e.message)}${e.hint ? `<span>${esc(e.hint)}</span>` : ''}`;
    if (e.line) { setMark(e.line, 'bad'); reveal(e.line); }
  }
  function buttons() {
    $a('init').disabled = !!run; $a('start').disabled = !run || run.state !== 'init'; $a('stop').disabled = !run;
  }
  function setStatus(s) { if (s !== status) { status = s; $('status').textContent = s; } }
  let clockShown = -1;
  function setClock(t) { const v = Math.floor(t * 10) / 10; if (v !== clockShown) { clockShown = v; $('clock').textContent = `${v.toFixed(1)} s`; } }
  function logReset(first) { $('log').innerHTML = first ? `<li class="cap">${esc(first)}</li>` : ''; shownEvents = 0; $('sum').hidden = true; }
  function logAdd(t, text, kind = '') {
    if (!kind.startsWith('ev')) flushEvents();
    const li = document.createElement('li');
    li.className = kind;
    li.innerHTML = `<b>${t < 0 ? 'Init' : `${t.toFixed(1)} s`}</b><span>${esc(text)}</span>`;
    $('log').appendChild(li);
    const box = el.querySelector('.at-scroll');
    if (box.scrollHeight - box.scrollTop - box.clientHeight < 240) li.scrollIntoView({ block: 'nearest' });
  }
  function flushEvents() {
    if (!run) return;
    const ev = run.rt.events;
    while (shownEvents < ev.length) { const e = ev[shownEvents++]; logAdd(e.t, e.text, `ev ${e.kind}`); }
  }
  function summary(reason, r) {
    const p = fieldPose(api.pose()).rr;
    const shots = r ? r.rt.events.filter((e) => e.kind === 'shot').length : 0;
    $('sum').hidden = false;
    $('sum').innerHTML = `<b>${esc(reason)}</b> Ended at X ${p.x} in, Y ${p.y} in, heading ${p.h} deg, after driving ${r1(path / IN)} in. ${shots} ball${shots === 1 ? '' : 's'} launched, ${api.held} still on the robot.`;
  }
  function stopRun(text, why) {
    const r = run; if (!r) return;
    r.rt.stop();
    flushEvents();
    run = null; api.end(false); buttons(); setStatus(text); setMark(0);
    if (r.rt.error) { showError(r.rt.error, 'run'); logAdd(r.started ? r.rt.time : -1, `Crashed on line ${r.rt.error.line}: ${r.rt.error.message}`, 'bad'); }
    if (why) logAdd(r.started ? r.rt.time : -1, why);
    finished = r;
    summary(text, r);
  }
  function step(dt) {
    const r = run; if (!r) return;
    r.rt.step(dt);
    if (r.state === 'run') {
      traceT += dt;
      const p = api.pose();
      if (lastP) path += Math.hypot(p.x - lastP.x, p.z - lastP.z);
      lastP = p;
      if (traceT >= 1 / 30) { traceT = 0; api.trace.add(); }
      if (r.rt.time >= AUTO_S && !r.rt.done) { stopRun('Autonomous over', 'The 30 seconds are up: the field stops the robot.'); return; }
    }
    if (!r.rt.done || run !== r) return;
    flushEvents();
    const err = r.rt.error;
    run = null; api.end(false); buttons();
    if (err) { setStatus('Crashed'); showError(err, 'run'); logAdd(r.started ? r.rt.time : -1, `Crashed on line ${err.line}: ${err.message}`, 'bad'); }
    else { setStatus('Finished'); setMark(0); logAdd(r.started ? r.rt.time : -1, 'Your OpMode finished.'); }
    finished = r;
    summary(err ? 'Crashed.' : 'Finished.', r);
  }
  /** Compile and run up to Start, like the Driver Station's INIT. */
  function init() {
    if (run) stopRun('Stopped');
    place();
    showError(null); setMark(0); logReset();
    let program;
    try { program = compile(ta.value); } catch (e) {
      if (e instanceof JavaCompileError) { showError(e, 'compile'); setStatus('Fix the code, then press Init again.'); logReset('It did not build, so nothing ran. The red box says why.'); return false; }
      console.error(e); showError({ line: 0, message: 'The tester could not read this code.', hint: String((e && e.message) || e) }, 'compile'); return false;
    }
    if (program.kind === 'linear' || program.kind === 'iterative') { /* both run */ }
    let rt;
    try { rt = createRuntime(program, api.bot, api.pads, cfg); } catch (e) {
      console.error(e); showError({ line: e.line || 0, message: e.message || String(e), hint: e.hint }, 'run'); return false;
    }
    tele = []; teleDirty = true; traceT = 0;
    const r = { rt, state: 'init', started: false };
    run = r;
    api.begin(step, false, (what) => { if (run === r) logAdd(rt.time, what === 'wall' ? 'Bumped into the field wall.' : 'Bumped into a field element.', 'warn'); });
    if (!/@Autonomous\b/.test(ta.value)) logAdd(-1, 'This OpMode is not marked @Autonomous. It runs anyway, with no gamepad driving it after Start.', 'warn');
    logAdd(-1, `${rt.name} loaded and init() ran.`);
    buttons(); setStatus(`Init: ${rt.name}. Press Start.`);
    return true;
  }
  function begin() {
    if (!run || run.state !== 'init') return;
    run.state = 'run'; run.started = true; run.rt.start();
    api.trace.clear(); api.trace.add(); lastP = api.pose(); path = 0;
    logAdd(0, 'Start.');
    if (matchMedia('(max-width: 860px)').matches) el.querySelector('.pc-ds').scrollIntoView({ block: 'start', behavior: 'smooth' });
    buttons(); setStatus(`Running ${run.rt.name}`);
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-at]'); if (!b || b.tagName !== 'BUTTON') return;
    const k = b.dataset.at;
    if (k === 'load') loadSample();
    else if (k === 'init') init();
    else if (k === 'start') begin();
    else if (k === 'stop') stopRun('Stopped', 'You pressed Stop.');
    else if (k === 'reset') { place(); logReset('The robot is back at its start. Press Init, then Start.'); setStatus(''); }
  });

  function toggle(on) {
    open = on === undefined ? !open : !!on;
    el.hidden = !open; host.classList.toggle('has-code', open);
    if (open) { gutterFill(); placeMark(); frame(); }
  }
  function frame() {
    if (!open) return;
    if (run) {
      flushEvents();
      if (run.state === 'run' && run.rt.line) setMark(run.rt.line, 'now');
      setClock(run.rt.time);
    }
    if (teleDirty) { teleDirty = false; $('tele').textContent = tele.length ? tele.join('\n') : 'Telemetry from your code shows up here.'; }
  }

  // first open: the saved code, or goBILDA's auto for our robot
  $a('sample').value = SAMPLES.some((s) => s.id === saved.sample) ? saved.sample : 'mec';
  about(); drawStart(); buttons();
  if (typeof saved.code === 'string' && saved.code.trim()) setCode(saved.code); else loadSample(true);
  place();
  logReset('Press Init, then Start, like on the Driver Station.');

  return {
    toggle, frame,
    telemetry(l) { tele = l.slice(0, 40); teleDirty = true; },
    phase() {},
    reset() { /* the game reset the field: a running program stops in place() */ },
    get running() { return run ? run.state : null; },
    get error() { const b = $('err'); return b.hidden ? null : b.textContent; },
    get log() { return [...$('log').querySelectorAll('li')].map((li) => li.textContent); },
    get summary() { return $('sum').hidden ? null : $('sum').textContent; },
    get events() { return (run || finished) ? (run || finished).rt.events : []; },
    get config() { return cfg; },
    setCode, getCode: () => ta.value, loadSample: async (id) => { $a('sample').value = id; about(); await loadSample(true); },
    setStart(s) { start = { ...start, ...s, id: 'custom', label: 'My own spot' }; drawStart(); place(); },
    init, start: begin, stop: () => stopRun('Stopped', 'You pressed Stop.'),
    destroy() { if (run) stopRun('Stopped'); clearTimeout(storeT); el.remove(); host.classList.remove('has-code'); },
  };
}
