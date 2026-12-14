// The code panel: write an FTC OpMode in Java, press Init and Start like on a Driver Station, and it drives the
// robot in the game. "My robot" holds the team's own hardware names and motor layout, so code copied from the
// real robot finds its motors. Loaded only when a player opens the panel.
import { compile, extend, JavaCompileError } from './transpile.js';
import { createRuntime, hardwareNames } from './runtime.js';
import { LIB } from './libs.js';
import { sample, samplesFor } from './samples.js';
import { PRESETS, LIBS, ODO, FEEDERS, loadConfig, saveConfig, preset, tidy, clashes, fieldPose } from './config.js';
import { KEY_HELP } from './pads.js';

extend(LIB);
const KEY = 'kwc-play-code';
const LINE = 18, PADY = 10;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const isAuto = (src) => /@Autonomous\b/.test(src);
const opt = (v, label, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(label)}</option>`;
const WHEEL_LABEL = { fl: 'Front left', fr: 'Front right', bl: 'Back left', br: 'Back right' };

export function mountLab(host, api) {
  let cfg = loadConfig();
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { saved = {}; }
  let sampleId = samplesFor(cfg).some((s) => s.id === saved.sample) ? saved.sample : samplesFor(cfg)[0].id;
  let run = null;            // { rt, auto, state: 'init' | 'run' }
  let status = 'Stopped', mark = null, tele = [], teleDirty = true, open = false, lastPose = '';

  const el = document.createElement('aside');
  el.className = 'play-code';
  el.hidden = true;
  el.setAttribute('aria-label', 'Your code');
  el.innerHTML = `
    <header class="pc-head">
      <div class="seg" role="radiogroup" aria-label="Code panel">
        <button type="button" role="radio" data-tab="code" aria-checked="true">Code</button>
        <button type="button" role="radio" data-tab="robot" aria-checked="false">My robot</button>
        <button type="button" role="radio" data-tab="help" aria-checked="false">What works</button>
      </div>
      <button class="icon-btn" type="button" data-pc="close" aria-label="Close the code panel"><svg class="i" aria-hidden="true"><use href="#i-x"/></svg></button>
    </header>
    <section class="pc-pane" data-pane="code">
      <div class="pc-row">
        <label class="pc-lbl" for="pcSample">Sample</label>
        <select id="pcSample" class="pc-in" data-pc="sample"></select>
        <button class="btn ghost pill sm" type="button" data-pc="load">Load</button>
      </div>
      <p class="cap pc-about" data-o="about"></p>
      <p class="cap pc-about">Testing an autonomous from the real robot? The <a href="/auto">Auto tester</a> gives it a clean field, a start spot and a timeline of what happened.</p>
      <div class="pc-edit">
        <div class="pc-gutter" data-o="gutter" aria-hidden="true"></div>
        <div class="pc-scroll">
          <i class="pc-mark" data-o="mark" hidden></i>
          <textarea class="pc-ta" data-o="ta" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off" aria-label="Your OpMode, in Java"></textarea>
        </div>
      </div>
      <div class="pc-err" data-o="err" role="alert" hidden></div>
      <div class="pc-ds">
        <button class="btn soft pill sm" type="button" data-pc="init">Init</button>
        <button class="btn primary pill sm" type="button" data-pc="start" disabled><svg class="i sm" aria-hidden="true"><use href="#i-play"/></svg>Start</button>
        <button class="btn ghost pill sm" type="button" data-pc="stop" disabled>Stop</button>
        <span class="pc-status" data-o="status" role="status">Stopped</span>
      </div>
      <div class="pc-opts">
        <label><input type="checkbox" data-pc="toStart"> Put the robot back at the start on Init</label>
        <label><input type="checkbox" data-pc="inMatch"> Run this OpMode in a Match</label>
      </div>
      <pre class="pc-tele" data-o="tele" aria-label="Telemetry from your code"></pre>
      <p class="cap pc-pose" data-o="pose"></p>
    </section>
    <section class="pc-pane" data-pane="robot" hidden></section>
    <section class="pc-pane pc-help" data-pane="help" hidden>
      <h4>Runs in the game</h4>
      <ul>
        <li><b>FTC SDK</b>: LinearOpMode and OpMode, DcMotor and DcMotorEx (power, velocity, encoders, RUN_TO_POSITION), Servo, CRServo, IMU, AprilTag detections, ElapsedTime, telemetry, gamepad1 and gamepad2.</li>
        <li><b>Pedro Pathing</b>: Follower, Pose, BezierLine, BezierCurve, Path, PathChain, pathBuilder, heading interpolation, holdPoint, TeleOp drive, Timer.</li>
        <li><b>Road Runner 1.0</b>: MecanumDrive, Pose2d, Vector2d, actionBuilder (lineTo, strafeTo, splineTo, turn, waitSeconds), Actions.runBlocking, Sequential, Parallel and Sleep actions.</li>
        <li><b>FTCLib and SolversLib</b>: Motor, the MecanumDrive drivebase, GamepadEx, PIDController and PIDFController.</li>
        <li><b>FTC Dashboard</b>: telemetry and packets show up in the telemetry box.</li>
        <li><b>Odometry</b>: goBILDA Pinpoint and SparkFun OTOS, read like the real ones.</li>
      </ul>
      <h4>How close is it?</h4>
      <p>Your motors, encoders, gyro and launcher act like the real robot's: the left side is mounted mirrored, the wheel takes a moment to spin up, and a slow wheel throws a short ball. The path libraries follow the path you wrote with one simple controller, so the shape and the order of your steps are real but your tuning numbers are not used. Odometry reads perfectly here; on carpet it drifts.</p>
      <h4>Not in the game yet</h4>
      <p>Command-based code (FTCLib commands, NextFTC, Dairy), lambdas and your own Action classes, more than one class in a program, EasyOpenCV pipelines and Kotlin.</p>
      <h4>Controller</h4>
      <p>Plug in or pair a controller and press any button: the first one is gamepad1, a second is gamepad2. Without one, click the field and use the keyboard as gamepad1: ${esc(KEY_HELP)}. On a phone the two sticks are the left stick and right stick x, Launch is A and Aim is the left trigger.</p>
      <h4>Field numbers</h4>
      <p>You stand at the bottom. X runs to the right, Y runs away from you, and 90 degrees faces away from you. Pedro counts inches from the bottom left corner. Road Runner counts from the middle of the field.</p>
    </section>`;
  host.appendChild(el);
  const $ = (k) => el.querySelector(`[data-o="${k}"]`), $p = (k) => el.querySelector(`[data-pc="${k}"]`);
  const ta = $('ta'), gutter = $('gutter'), markEl = $('mark'), codeBtn = host.querySelector('[data-act="code"]');
  $p('toStart').checked = saved.toStart !== false;
  $p('inMatch').checked = !!saved.inMatch;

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
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify({ code: ta.value, sample: sampleId, toStart: $p('toStart').checked, inMatch: $p('inMatch').checked })); } catch (e) { /* this visit only */ } };
  let storeT = 0;
  ta.addEventListener('input', () => { gutterFill(); if (mark && mark.kind === 'bad') { setMark(0); showError(null); } clearTimeout(storeT); storeT = setTimeout(store, 500); });
  ta.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); if (init()) start(); return; }
    const put = (text) => { ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); };
    if (e.key === 'Tab' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); put('    '); }
    else if (e.key === 'Enter' && !e.shiftKey) {
      // keep the indent of the line, and go one step in after a {
      const before = ta.value.slice(0, ta.selectionStart), cur = before.slice(before.lastIndexOf('\n') + 1);
      const ind = /^\s*/.exec(cur)[0] + (/\{\s*$/.test(cur) ? '    ' : '');
      e.preventDefault(); put('\n' + ind);
    }
  });
  function setCode(text) { ta.value = text; lines = 0; gutterFill(); ta.scrollTop = 0; setMark(0); showError(null); store(); }

  // ---------------------------------------------------------------- samples
  const pristine = () => ta.value === sample(sampleId).code(cfg);
  function fillSamples() {
    const list = samplesFor(cfg);
    if (!list.some((s) => s.id === sampleId)) sampleId = list[0].id;
    $p('sample').innerHTML = list.map((s) => opt(s.id, s.title, s.id === sampleId)).join('');
    $('about').textContent = sample($p('sample').value).about;
  }
  $p('sample').addEventListener('change', () => { $('about').textContent = sample($p('sample').value).about; });
  let sureT = 0;
  const unsure = () => { clearTimeout(sureT); const b = $p('load'); b.classList.remove('is-sure'); b.textContent = 'Load'; };
  function loadSample() {
    const id = $p('sample').value;
    const b = $p('load');
    // code the player has changed is only replaced on a second press
    if (!pristine() && ta.value.trim() && !b.classList.contains('is-sure')) {
      b.classList.add('is-sure'); b.textContent = 'Replace my code?';
      clearTimeout(sureT); sureT = setTimeout(unsure, 4000);
      return;
    }
    unsure();
    sampleId = id; setCode(sample(id).code(cfg));
  }

  // ---------------------------------------------------------------- driver station
  function showError(e, when) {
    const box = $('err');
    if (!e) { box.hidden = true; box.textContent = ''; return; }
    box.hidden = false;
    box.innerHTML = `<b>${when === 'compile' ? 'Fix this first' : 'The OpMode stopped'}${e.line ? `, line ${e.line}` : ''}:</b> ${esc(e.message)}${e.hint ? `<span>${esc(e.hint)}</span>` : ''}`;
    if (e.line) { setMark(e.line, 'bad'); reveal(e.line); }
  }
  function buttons() {
    $p('init').disabled = !!run; $p('start').disabled = !run || run.state !== 'init'; $p('stop').disabled = !run;
    codeBtn.classList.toggle('is-live', !!run);
  }
  function setStatus(s) { status = s; $('status').textContent = s; }
  function release(text) {
    const auto = run && run.auto;
    run = null; api.end(auto); buttons(); setStatus(text);
  }
  function step(dt) {
    const r = run; if (!r) return;
    r.rt.step(dt);
    if (!r.rt.done || run !== r) return;
    const err = r.rt.error;
    release(err ? 'Stopped by an error' : 'Finished');
    if (err) showError(err, 'run'); else setMark(0);
  }
  /** Compile and run the OpMode up to waitForStart(), like the Driver Station's INIT. Returns true when it is running. */
  function init() {
    if (run) stop();
    showError(null); setMark(0);
    const src = ta.value;
    const twice = clashes(cfg);
    if (twice.length) { showError({ line: 0, message: `Two devices in My robot are both called "${twice[0]}".`, hint: 'Give every device its own name.' }, 'compile'); return false; }
    let program;
    try { program = compile(src); } catch (e) {
      if (e instanceof JavaCompileError) { showError(e, 'compile'); setStatus('Not running'); return false; }
      console.error(e); showError({ line: 0, message: 'The game could not read this code.', hint: String((e && e.message) || e) }, 'compile'); return false;
    }
    let rt;
    try { rt = createRuntime(program, api.bot, api.pads, cfg); } catch (e) {
      console.error(e); showError({ line: e.line || 0, message: e.message || String(e), hint: e.hint }, 'run'); return false;
    }
    tele = []; teleDirty = true;
    run = { rt, auto: isAuto(src), state: 'init' };
    api.begin(step, $p('toStart').checked);
    buttons(); setStatus(`Init: ${rt.name}. Press Start.`);
    return true;
  }
  function start() {
    if (!run || run.state !== 'init') return;
    run.state = 'run'; run.rt.start(); buttons(); setStatus(`Running ${run.rt.name}`);
    api.focus();
  }
  function stop() {
    if (!run) return;
    const r = run; r.rt.stop();
    release('Stopped'); setMark(0);
    if (r.rt.error) showError(r.rt.error, 'run');
  }

  // ---------------------------------------------------------------- my robot
  const robotPane = el.querySelector('[data-pane="robot"]');
  function drawRobot() {
    const wheel = (k) => `<div class="pc-wheel ${k}"><label>${WHEEL_LABEL[k]}<input class="pc-in" data-cfg="drive.${k}" value="${esc(cfg.drive[k])}" maxlength="40" spellcheck="false"></label><label class="pc-rev"><input type="checkbox" data-cfg="mirror.${k}"${cfg.mirror[k] ? ' checked' : ''}> needs REVERSE</label></div>`;
    const field = (label, path, v) => `<label class="pc-f">${label}<input class="pc-in" data-cfg="${path}" value="${esc(v)}" maxlength="40" spellcheck="false"></label>`;
    const twice = clashes(cfg);
    robotPane.innerHTML = `
      <p class="pc-note">Type the names from your Driver Station robot configuration. Your code finds each device by its name, like <code>hardwareMap.get(DcMotor.class, "${esc(cfg.drive.fl)}")</code>.</p>
      <div class="pc-row"><label class="pc-lbl" for="pcPreset">Start from</label><select id="pcPreset" class="pc-in" data-pc="preset"><option value="">Pick a set of names</option>${Object.entries(PRESETS).map(([id, p]) => opt(id, p.label)).join('')}</select></div>
      <div class="pc-chassis" aria-label="Drive motors, seen from above">
        <span class="pc-end">Front: intake</span>
        ${wheel('fl')}${wheel('fr')}${wheel('bl')}${wheel('br')}
        <span class="pc-end">Back: launcher</span>
      </div>
      <p class="cap">Tick <b>needs REVERSE</b> for each motor that is mounted the other way round, so your code has to call setDirection(REVERSE) to roll it forward. On most robots that is one whole side.</p>
      <div class="pc-grid">
        ${field('Launcher motor', 'launcher', cfg.launcher)}
        ${field('Intake motor', 'intake', cfg.intake)}
        <label class="pc-f">Feeder<select class="pc-in" data-cfg="feeder.kind">${Object.entries(FEEDERS).map(([k, v]) => opt(k, v, k === cfg.feeder.kind)).join('')}</select></label>
        ${cfg.feeder.kind === 'servo' ? field('Feeder servo', 'feeder.names.0', cfg.feeder.names[0]) : field('Left feeder', 'feeder.names.0', cfg.feeder.names[0]) + field('Right feeder', 'feeder.names.1', cfg.feeder.names[1])}
        ${field('IMU', 'imu', cfg.imu)}
        ${field('Webcam', 'webcam', cfg.webcam)}
        <label class="pc-f">Odometry computer<select class="pc-in" data-cfg="odo.kind">${Object.entries(ODO).map(([k, v]) => opt(k, v, k === cfg.odo.kind)).join('')}</select></label>
        ${cfg.odo.kind === 'none' ? '' : field('Odometry name', 'odo.name', cfg.odo.name)}
        <label class="pc-f pc-wide">Library your team uses<select class="pc-in" data-cfg="lib">${Object.entries(LIBS).map(([k, v]) => opt(k, v.label, k === cfg.lib)).join('')}</select><span class="cap">${esc(LIBS[cfg.lib].note)}</span></label>
      </div>
      ${twice.length ? `<p class="pc-err">Two devices are both called "${esc(twice[0])}". Give every device its own name.</p>` : ''}
      <p class="cap">Saved on this device. The samples on the Code tab are written with these names.</p>`;
  }
  function applyConfig(next, redraw) {
    const follow = pristine();          // untouched sample code follows the names
    cfg = tidy(next); saveConfig(cfg);
    fillSamples();
    if (follow) setCode(sample(sampleId).code(cfg));
    if (redraw) drawRobot();
  }
  robotPane.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.pc === 'preset') { if (t.value) applyConfig(preset(t.value), true); return; }
    const path = t.dataset.cfg; if (!path) return;
    const next = JSON.parse(JSON.stringify(cfg)), parts = path.split('.');
    let o = next; for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
    o[parts[parts.length - 1]] = t.type === 'checkbox' ? t.checked : t.value;
    if (path === 'feeder.kind') next.feeder.names = [];
    if (path === 'odo.kind') next.odo.name = '';
    applyConfig(next, true);
  });

  // ---------------------------------------------------------------- panel
  function tab(name) {
    el.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.tab === name)));
    el.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== name; });
    if (name === 'robot') drawRobot();
    if (name === 'code') { gutterFill(); placeMark(); }
  }
  function toggle(on) {
    open = on === undefined ? !open : !!on;
    el.hidden = !open; host.classList.toggle('has-code', open);
    codeBtn.setAttribute('aria-pressed', String(open));
    if (open) { gutterFill(); placeMark(); frame(); }
  }
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]'); if (t) { tab(t.dataset.tab); return; }
    const b = e.target.closest('[data-pc]'); if (!b || b.tagName !== 'BUTTON') return;
    const k = b.dataset.pc;
    if (k === 'close') toggle(false);
    else if (k === 'load') loadSample();
    else if (k === 'init') init();
    else if (k === 'start') start();
    else if (k === 'stop') stop();
  });
  el.addEventListener('change', (e) => { if (e.target.dataset.pc === 'toStart' || e.target.dataset.pc === 'inMatch') store(); });

  function frame() {
    if (!open) return;
    if (run) {
      if (run.state === 'run' && run.rt.line) setMark(run.rt.line, 'now');
      const pads = api.pads();
      const who = pads.count ? (pads.count > 1 ? 'two controllers' : 'controller is gamepad1') : 'keyboard is gamepad1';
      const s = run.state === 'init' ? `Init: ${run.rt.name}. Press Start.` : `Running ${run.rt.name}, ${who}`;
      if (s !== status) setStatus(s);
    }
    if (teleDirty) { teleDirty = false; $('tele').textContent = tele.length ? tele.join('\n') : 'Telemetry from your code shows up here.'; }
    const p = fieldPose(api.pose()), txt = `Robot now: Pedro (${p.pedro.x}, ${p.pedro.y}, ${p.pedro.h} deg), Road Runner (${p.rr.x}, ${p.rr.y}, ${p.rr.h} deg)`;
    if (txt !== lastPose) { lastPose = txt; $('pose').textContent = txt; }
  }

  // first open: the saved code, or the first sample written with this robot's names
  fillSamples();
  setCode(typeof saved.code === 'string' && saved.code.trim() ? saved.code : sample(sampleId).code(cfg));
  buttons();

  return {
    toggle, frame,
    telemetry(l) { tele = l.slice(0, 40); teleDirty = true; },
    /** The match moved on: an Autonomous OpMode runs in the 30 seconds of auto, a TeleOp one in the driving part. */
    phase(p) {
      if (api.mode() !== 'match' || !$p('inMatch').checked) return;
      const auto = isAuto(ta.value);
      if (p === 'auto') { if (auto && init()) start(); }
      else if (p === 'ready') { if (run && run.auto) stop(); if (!auto) init(); }
      else if (p === 'teleop') { if (run && !run.auto) start(); }
      else if (p === 'over') stop();
    },
    reset() { if (run) stop(); },
    get running() { return run ? run.state : null; },
    get error() { const b = $('err'); return b.hidden ? null : b.textContent; },
    get config() { return cfg; },
    setConfig(c) { applyConfig(c, true); },
    setCode, getCode: () => ta.value, loadSample(id) { sampleId = id; fillSamples(); setCode(sample(id).code(cfg)); },
    init, start, stop,
    destroy() { if (run) stop(); clearTimeout(storeT); el.remove(); host.classList.remove('has-code'); },
  };
}
