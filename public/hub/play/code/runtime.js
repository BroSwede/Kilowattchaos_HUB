// The `$` object a compiled OpMode runs against: the FTC SDK surface, backed by the robot in the game.
// After Eric's BioBuzzXR Code Lab (web/src/code/runtime.ts), rebuilt so the hardware names come from the
// team's own "My robot" setup and the motors drive the game's robot through its real wheel speeds.
//
// bot (from game.js): now(), pose() {x, z, th}, vel() {vx, vy, w}, wheelV() [fl, fr, bl, br], setWheels([..]),
//   setFlywheel(rpm), rpm(), setIntake(on), feed(), held(), tags() [{id, x, y, z}], telemetry(lines)
import { installLibs } from './libs.js';

export class JavaRuntimeError extends Error {
  constructor(line, message, hint) { super(message); this.line = line; this.hint = hint; }
}
export const DRIVE_TICKS_PER_REV = 537.7;   // goBILDA 5203, 312 rpm (19.2:1)
export const LAUNCHER_TICKS_PER_REV = 28;   // bare 5203 on the flywheel
export const LAUNCHER_MAX_RPM = 6000;
// The drive, measured on the robot's CAD: 104 mm mecanum wheels (103.8 mm), and a top speed of 1.6 m/s at full
// power on a charged battery, which is 94% of the motor's 312 rpm free speed.
export const WHEEL_D = 0.1038;
export const TICKS_PER_M = DRIVE_TICKS_PER_REV / (Math.PI * WHEEL_D);       // 1649 ticks per metre of wheel travel
const FREE_TPS = (312 / 60) * DRIVE_TICKS_PER_REV;                          // 2796 ticks/s, no load
const VEL_MAX_TPS = 0.85 * FREE_TPS;  // the SDK's velocity modes: setPower(1) asks for 85% of free speed (MotorType default)
const POS_P = 10;                     // RUN_TO_POSITION: ticks/s of speed asked for each tick of error (REV default)
const POS_TOL = 5;                    // isBusy() goes false within 5 ticks (SDK default tolerance)
// Motors on a REV hub start in BRAKE until the code says FLOAT.
const WHEELS = ['fl', 'fr', 'bl', 'br'];
const IN = 0.0254;

/** Java's Formatter for what telemetry needs: %d %f %.2f %5.1f %s %b %n %% */
export function javaFormat(fmt, args) {
  let i = 0;
  return String(fmt).replace(/%(-?)(0?)(\d*)(?:\.(\d+))?([dfsbxn%e])/g, (_m, left, zero, width, prec, conv) => {
    if (conv === '%') return '%';
    if (conv === 'n') return '\n';
    const v = args[i++];
    let s;
    if (conv === 'd') s = String(Math.trunc(Number(v)));
    else if (conv === 'f') s = Number(v).toFixed(prec === undefined ? 6 : Number(prec));
    else if (conv === 'e') s = Number(v).toExponential(prec === undefined ? 6 : Number(prec));
    else if (conv === 'x') s = Math.trunc(Number(v)).toString(16);
    else s = jstr(v);
    const w = Number(width || 0);
    if (s.length < w) s = left ? s.padEnd(w) : s.padStart(w, zero ? '0' : ' ');
    return s;
  });
}
export const jstr = (v) => (v === null || v === undefined ? 'null' : String(v));
const jdouble = (v) => (Number.isInteger(v) && Math.abs(v) < 1e7 ? v.toFixed(1) : Number.isNaN(v) ? 'NaN' : String(Math.round(v * 1e6) / 1e6));

class JList extends Array {
  static get [Symbol.species]() { return Array; }
  size() { return this.length; }
  isEmpty() { return this.length === 0; }
  get(i) { if (i < 0 || i >= this.length) throw new RangeError(`index ${i}`); return this[i]; }
  add(v) { this.push(v); return true; }
  clear() { this.length = 0; }
}
export const enumOf = (prefix, names) => Object.fromEntries(names.map((n) => [n, Object.freeze({ toString: () => n, name: n, of: prefix })]));
/** An enum we do not model: any name works and prints as itself (hub orientations, pod types and the like). */
export const anyEnum = (label) => { const cache = {}; return new Proxy({}, { get(_t, k) { if (typeof k !== 'string') return undefined; if (k === 'name') return label; if (k === 'toString') return () => label; return (cache[k] ??= anyEnum(k)); } }); };
const Direction = enumOf('Direction', ['FORWARD', 'REVERSE']);
const RunMode = enumOf('RunMode', ['RUN_WITHOUT_ENCODER', 'RUN_USING_ENCODER', 'RUN_TO_POSITION', 'STOP_AND_RESET_ENCODER']);
const ZeroPower = enumOf('ZeroPowerBehavior', ['BRAKE', 'FLOAT', 'UNKNOWN']);
const DcStatic = { Direction, RunMode, ZeroPowerBehavior: ZeroPower };
export const AngleUnit = Object.fromEntries(['DEGREES', 'RADIANS'].map((n) => [n, { toString: () => n, name: n, of: 'AngleUnit' }]));
{
  // the SDK's AngleUnit methods: DEGREES.toRadians(45), RADIANS.toDegrees(x), normalize, fromUnit
  const D = AngleUnit.DEGREES, R = AngleUnit.RADIANS, nd = (a) => { let x = a % 360; if (x >= 180) x -= 360; if (x < -180) x += 360; return x; }, nr = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  Object.assign(D, { toRadians: (v) => (v * Math.PI) / 180, toDegrees: (v) => v, normalize: nd, fromRadians: (v) => (v * 180) / Math.PI, fromDegrees: (v) => v, fromUnit: (u, v) => (u === R ? (v * 180) / Math.PI : v), getUnnormalized: () => D });
  Object.assign(R, { toRadians: (v) => v, toDegrees: (v) => (v * 180) / Math.PI, normalize: nr, fromRadians: (v) => v, fromDegrees: (v) => (v * Math.PI) / 180, fromUnit: (u, v) => (u === D ? (v * Math.PI) / 180 : v), getUnnormalized: () => R });
  Object.freeze(D); Object.freeze(R);
}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Every hardware name in a "My robot" setup, for error messages. */
export function hardwareNames(cfg) {
  const out = [...WHEELS.map((w) => cfg.drive[w]), cfg.launcher, cfg.intake, ...(cfg.feeder.names || []), cfg.imu, cfg.webcam];
  if (cfg.odo && cfg.odo.kind !== 'none') out.push(cfg.odo.name);
  return out.filter(Boolean);
}

export function createRuntime(program, bot, pads, cfg) {
  let line = 0, started = false, stopRequested = false, budget = 0, wallStart = 0, yieldNext = false, t = 0, resetAt = 0;
  let pendingLines = [];
  const devices = new Map();
  const fail = (msg, hint) => { throw new JavaRuntimeError(line, msg, hint); };
  const clampPower = (p) => { if (!Number.isFinite(p)) fail("setPower got a value that isn't a number. Did you divide by zero?"); return Math.max(-1, Math.min(1, p)); };

  // ---- drive motors: each has a power, a direction, an encoder and a run mode, like the real ones.
  // The left motors are mounted mirrored, so +1 on a left motor rolls its wheel backward until the code
  // calls setDirection(REVERSE), exactly like the real chassis.
  const wheels = Object.fromEntries(WHEELS.map((w) => [w, { power: 0, vel: null, dir: 1, ticks: 0, mode: 'RUN_WITHOUT_ENCODER', target: null, tol: POS_TOL, brake: true, mirror: (cfg.mirror ? cfg.mirror[w] : w[1] === 'l') ? -1 : 1 }]));
  const TOP_TPS = (bot.vmax || 1.6) * TICKS_PER_M;   // ticks/s of a wheel at the robot's top speed
  const events = [];
  const note = (kind, text, once) => { if (once && events.some((e) => e.kind === kind)) return; events.push({ t: started ? t - startAt : -1, kind, text }); };
  let startAt = 0;
  let libDrive = null;   // a library (Pedro, Road Runner, FTCLib) that has taken the drive motors: [fl, fr, bl, br] roll
  // A drive motor device. keys: the wheels it turns. One wheel normally; with the kit StarterBot's two-motor
  // code ("left_drive", "right_drive") one name turns both wheels on its side, and reads the front encoder.
  function wheelDevice(keys) {
    const all = keys.map((k) => wheels[k]), w = all[0], each = (f) => all.forEach(f);
    let warnedMode = false;
    return {
      kind: 'motor',
      setPower(p) { const v = clampPower(p); each((q) => { q.power = v; q.vel = null; }); libDrive = null; },
      getPower() { return w.power; },
      setDirection(d) { each((q) => { q.dir = d && d.name === 'REVERSE' ? -1 : 1; }); },
      getDirection() { return w.dir === -1 ? Direction.REVERSE : Direction.FORWARD; },
      setMode(mode) {
        if (!mode || !RunMode[mode.name]) return;
        if (mode.name === 'RUN_TO_POSITION' && !warnedMode && all.some((q) => q.target === null)) { warnedMode = true; fail('setMode(RUN_TO_POSITION) came before setTargetPosition(...).', 'The real SDK stops the OpMode here too. Call setTargetPosition first, then setMode(RUN_TO_POSITION).'); }
        each((q) => { q.mode = mode.name; if (mode.name === 'STOP_AND_RESET_ENCODER') { q.ticks = 0; q.power = 0; q.vel = null; } });
      },
      getMode() { return RunMode[w.mode]; },
      setZeroPowerBehavior(z) { each((q) => { q.brake = !!z && z.name === 'BRAKE'; }); },
      getZeroPowerBehavior() { return w.brake ? ZeroPower.BRAKE : ZeroPower.FLOAT; },
      getCurrentPosition() { return Math.round(w.ticks); },
      setTargetPosition(v) { each((q) => { q.target = Math.trunc(v); }); },
      getTargetPosition() { return w.target || 0; },
      setTargetPositionTolerance(v) { each((q) => { q.tol = Math.max(0, v); }); }, getTargetPositionTolerance: () => w.tol,
      setPIDFCoefficients() {}, setVelocityPIDFCoefficients() {}, setPositionPIDFCoefficients() {}, setMotorEnable() {}, setMotorDisable() {},
      isBusy() { return w.mode === 'RUN_TO_POSITION' && Math.abs((w.target || 0) - w.ticks) > w.tol; },
      setVelocity(tps, unit) { const v = unit && unit.name ? (unit.name === 'DEGREES' ? (tps / 360) * DRIVE_TICKS_PER_REV : (tps / (2 * Math.PI)) * DRIVE_TICKS_PER_REV) : tps; each((q) => { q.vel = v; q.power = clampPower(v / VEL_MAX_TPS); }); libDrive = null; },
      getVelocity() { const i = WHEELS.indexOf(keys[0]); return bot.wheelV()[i] * w.mirror * w.dir * TOP_TPS; },
      getCurrent() { return Math.abs(bot.wheelV()[WHEELS.indexOf(keys[0])]) * 4; },
      getDeviceName: () => 'goBILDA 5203 312 rpm',
      getPortNumber: () => WHEELS.indexOf(keys[0]),
    };
  }
  // The launcher: a bare 6000 rpm 5203 (28 ticks per turn). +power spins it the way that throws, unless the
  // code reverses it. In RUN_USING_ENCODER, setPower(1) asks for 85% of free speed, like the SDK.
  const fly = { power: 0, tps: null, dir: 1, mode: 'RUN_WITHOUT_ENCODER', ticks: 0, sign: 1 };
  const flySpin = () => {
    let rpm;
    if (fly.tps !== null) rpm = (fly.tps / LAUNCHER_TICKS_PER_REV) * 60;
    else rpm = fly.power * LAUNCHER_MAX_RPM * (fly.mode === 'RUN_WITHOUT_ENCODER' ? 0.95 : 0.85);
    rpm *= fly.dir;
    fly.sign = rpm < 0 ? -1 : 1;
    if (rpm < -1) note('backward', 'The launcher spins backward, so the feeders push balls into a wheel turning the wrong way. Nothing is launched.', true);
    bot.setFlywheel(Math.min(LAUNCHER_MAX_RPM, Math.abs(rpm)));
  };
  const launcher = {
    kind: 'motor',
    setPower(p) { fly.power = clampPower(p); fly.tps = null; flySpin(); },
    getPower: () => fly.power,
    setVelocity(tps, unit) { const v = unit && unit.name ? (unit.name === 'DEGREES' ? (tps / 360) * LAUNCHER_TICKS_PER_REV : (tps / (2 * Math.PI)) * LAUNCHER_TICKS_PER_REV) : tps; fly.tps = v; fly.power = clampPower(v / ((LAUNCHER_MAX_RPM / 60) * LAUNCHER_TICKS_PER_REV)); flySpin(); },
    getVelocity: () => fly.sign * fly.dir * (bot.rpm() / 60) * LAUNCHER_TICKS_PER_REV,
    getCurrentPosition: () => Math.round(fly.ticks), isBusy: () => false,
    setDirection(d) { fly.dir = d && d.name === 'REVERSE' ? -1 : 1; flySpin(); }, getDirection: () => (fly.dir < 0 ? Direction.REVERSE : Direction.FORWARD),
    setMode(m) { if (m && m.name) { fly.mode = m.name; if (m.name === 'STOP_AND_RESET_ENCODER') { fly.ticks = 0; fly.power = 0; fly.tps = null; flySpin(); } } },
    getMode: () => RunMode[fly.mode],
    setZeroPowerBehavior() {}, setPIDFCoefficients() {}, setVelocityPIDFCoefficients() {}, setTargetPosition() {}, getTargetPosition: () => 0, setTargetPositionTolerance() {},
    getCurrent: () => 1 + bot.rpm() / 2000, getDeviceName: () => 'goBILDA 5203 launcher',
  };
  const intakeM = { kind: 'motor', power: 0, setPower(p) { this.power = clampPower(p); bot.setIntake(Math.abs(this.power) > 0.1); }, getPower() { return this.power; }, setDirection() {}, setMode() {}, setZeroPowerBehavior() {}, getCurrentPosition: () => 0, setVelocity(v) { this.setPower(v ? 1 : 0); }, getVelocity: () => 0, isBusy: () => false };
  // Feeders push a ball into the spinning launcher. Two continuous servos (the StarterBot way) feed while they
  // run; one position servo feeds once each time it swings past the middle.
  // On the StarterBot the two feeder wheels face each other, so one is mounted mirrored ("left_feeder" by
  // default) and the code has to reverse it. Both turning inward push a ball into the launcher after about
  // 0.12 s, then one more every 0.5 s while they keep turning. One alone pushes slower; two that fight jam.
  const feed = { on: [0, 0], dir: [1, 1], next: -1, since: -1, shots: 0, gap: 0.5, pos: 0, pending: -1 };
  const fMirror = cfg.feederMirror || [true, false];
  const inward = (i) => feed.on[i] * feed.dir[i] * (fMirror[i] ? -1 : 1);
  const feedCheck = () => {
    const a = inward(0), b = inward(1);
    const push = a > 0.5 && b > 0.5 ? 0.12 : (a > 0.5 && b > -0.1) || (b > 0.5 && a > -0.1) ? 0.3 : -1;
    if ((a > 0.5 && b < -0.5) || (b > 0.5 && a < -0.5)) note('jam', 'The two feeder wheels turn against each other, so the ball is squeezed and never reaches the launcher. One feeder needs setDirection(REVERSE).', true);
    if (a < -0.5 && b < -0.5) note('feedback', 'Both feeder wheels turn outward, pushing the ball away from the launcher.', true);
    if (push < 0) { feed.next = -1; feed.since = -1; feed.shots = 0; }
    else {
      if (feed.since < 0 || feed.since === undefined) { feed.since = t; feed.shots = 0; }
      // the first ball goes when both wheels have had their 0.12 s (one alone takes 0.3 s); the rest follow
      if (!feed.shots) feed.next = feed.since + push;
      feed.gap = push > 0.2 ? 0.8 : 0.5;
    }
  };
  const crFeeder = (i) => ({ kind: 'crservo', setPower(p) { feed.on[i] = clampPower(p); feedCheck(); }, getPower: () => feed.on[i], setDirection(d) { feed.dir[i] = d && d.name === 'REVERSE' ? -1 : 1; feedCheck(); }, getDirection: () => (feed.dir[i] < 0 ? Direction.REVERSE : Direction.FORWARD) });
  const servoFeeder = { kind: 'servo', setPosition(p) { const rising = feed.pos < 0.5 && p >= 0.5; feed.pos = Math.max(0, Math.min(1, p)); if (rising && feed.pending < 0) feed.pending = t + 0.18; }, getPosition: () => feed.pos, setDirection() {}, scaleRange() {} };
  let yawZero = bot.pose().th;
  const imu = {
    kind: 'imu',
    initialize() { return true; },
    resetYaw() { yawZero = bot.pose().th; },
    getRobotYawPitchRollAngles() {
      const yaw = (wrap(bot.pose().th - yawZero) * 180) / Math.PI;
      const conv = (u) => (u && u.name === 'RADIANS' ? (yaw * Math.PI) / 180 : yaw);
      return { getYaw: conv, getPitch: () => 0, getRoll: () => 0 };
    },
    getRobotAngularVelocity() { const w = (-bot.vel().w * 180) / Math.PI; return { xRotationRate: 0, yRotationRate: 0, zRotationRate: w }; },
  };
  const camera = { kind: 'webcam', deviceName: cfg.webcam };
  function make(name) {
    const k = WHEELS.find((w) => cfg.drive[w] === name);
    if (k) return wheelDevice([k]);
    const tank = cfg.tank || { left: 'left_drive', right: 'right_drive' };
    if (name === tank.left || name === tank.right) {
      note('tank', `"${name}" turns both ${name === tank.left ? 'left' : 'right'} wheels, like the kit StarterBot's two-motor drive.`, false);
      return wheelDevice(name === tank.left ? ['fl', 'bl'] : ['fr', 'br']);
    }
    if (name === cfg.launcher) return launcher;
    if (name === cfg.intake) return intakeM;
    const fi = (cfg.feeder.names || []).indexOf(name);
    if (fi >= 0) return cfg.feeder.kind === 'servo' ? servoFeeder : crFeeder(fi);
    if (name === cfg.imu) return imu;
    if (name === cfg.webcam) return camera;
    if (cfg.odo && cfg.odo.kind !== 'none' && name === cfg.odo.name) return libs.odometry(cfg.odo.kind);
    return null;
  }
  const KIND = { DcMotor: 'motor', DcMotorEx: 'motor', DcMotorSimple: 'motor', Servo: 'servo', CRServo: 'crservo', IMU: 'imu', WebcamName: 'webcam', GoBildaPinpointDriver: 'pinpoint', SparkFunOTOS: 'otos' };
  const lookup = (type, name) => {
    let d = devices.get(name);
    if (!d) {
      d = make(name);
      if (!d) {
        const all = hardwareNames(cfg), lower = all.find((n) => n.toLowerCase() === String(name).toLowerCase());
        fail(`Your robot has no device named "${name}".`, lower ? `Names are case sensitive: use "${lower}".` : cfg.namesHint || `My robot has: ${all.join(', ')}. Change the names under My robot, or in your code.`);
      }
      devices.set(name, d);
    }
    const want = KIND[type];
    if (want && d.kind !== want) fail(`"${name}" is set up as a ${d.kind}, so it cannot be used as a ${type}.`, 'Check the type in hardwareMap.get(...) and the names under My robot.');
    return d;
  };
  const group = (type) => ({ get: (name) => lookup(type, name) });
  const hardwareMap = { get: lookup, dcMotor: group('DcMotor'), servo: group('Servo'), crservo: group('CRServo'), imu: group('IMU'), voltageSensor: { iterator: () => ({ next: () => ({ getVoltage: () => 12.6 }) }) } };

  const telemetry = {
    addData(cap, val, ...rest) { pendingLines.push(`${jstr(cap)}: ${rest.length ? javaFormat(String(val), rest) : jstr(val)}`); return telemetry; },
    addLine(s) { pendingLines.push(s === undefined ? '' : jstr(s)); return telemetry; },
    update() { bot.telemetry(pendingLines); pendingLines = []; yieldNext = true; return true; },
    clear() { pendingLines = []; }, clearAll() { pendingLines = []; bot.telemetry([]); },
    setMsTransmissionInterval() {}, setAutoClear() {}, setDisplayFormat() {}, speak() {}, log: () => ({ add() {}, setCapacity() {}, clear() {} }),
  };
  // gamepad1 and gamepad2 read the real controllers. xWasPressed() and xWasReleased() work for every button.
  const AXES = ['left_stick_x', 'left_stick_y', 'right_stick_x', 'right_stick_y', 'left_trigger', 'right_trigger'];
  const camel = (s) => s.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
  const pad = (which) => {
    const prev = {};
    return new Proxy({}, { get(_t, k) {
      if (typeof k !== 'string') return undefined;
      const p = pads()[which] || {};
      if (AXES.includes(k)) return p[k] || 0;
      const m = /^(\w+)Was(Pressed|Released)$/.exec(k);
      if (m) return () => { const b = camel(m[1]), now = !!p[b], was = !!prev[m[0]]; prev[m[0]] = now; return m[2] === 'Pressed' ? now && !was : !now && was; };
      if (k === 'rumble' || k === 'rumbleBlips' || k === 'stopRumble' || k === 'setLedColor' || k === 'runRumbleEffect' || k === 'runLedEffect') return () => {};
      if (k === 'isRumbling') return () => false;
      if (k === 'atRest') return () => AXES.slice(0, 4).every((a) => !p[a]);
      if (k === 'toString') return () => `gamepad ${which}`;
      return !!p[k];
    } });
  };
  const portal = { close() {}, stopStreaming() {}, resumeStreaming() {}, setProcessorEnabled() {}, getCameraState: () => 'STREAMING' };
  // The camera looks the way the launcher throws: over the robot's back.
  function detections() {
    const { x, z, th } = bot.pose(), fx = -Math.sin(th), fz = -Math.cos(th), camY = 0.33;
    const out = new JList();
    for (const tag of bot.tags()) {
      const dx = tag.x - x, dy = tag.y - camY, dz = tag.z - z, dist = Math.hypot(dx, dz);
      const fwd = dx * fx + dz * fz, left = dx * fz - dz * fx;
      if (fwd <= 0) continue;
      const bearing = (Math.atan2(left, fwd) * 180) / Math.PI, elevation = (Math.atan2(dy, dist) * 180) / Math.PI;
      if (Math.abs(bearing) > 36 || elevation < 6 || elevation > 64) continue;
      // a tag that faces away from the camera cannot be read
      if (tag.nx !== undefined && tag.nx * -dx + tag.ny * -dy + tag.nz * -dz < 0.12 * Math.hypot(dx, dy, dz)) continue;
      out.push({ id: tag.id, ftcPose: { range: Math.hypot(dist, dy) / IN, bearing, elevation, x: -left / IN, y: fwd / IN, z: dy / IN, yaw: 0, pitch: 0, roll: 0 }, metadata: { name: `HIVE tag ${tag.id}` } });
    }
    out.sort((p, q2) => p.ftcPose.range - q2.ftcPose.range);
    return out;
  }
  const processor = { getDetections: detections, getFreshDetections: detections, setDecimation() {} };
  const elapsed = () => {
    let zero = t;
    return { reset() { zero = t; }, seconds: () => t - zero, milliseconds: () => (t - zero) * 1000, time: () => t - zero, startTime: () => zero, toString: () => `${Math.round((t - zero) * 1e4) / 1e4} seconds` };
  };
  const chain = (result) => new Proxy({}, { get: (_t, k) => (k === 'build' ? () => result : () => chain(result)) });

  const $ = {
    l(n) { line = n; },
    loop() { if (yieldNext) { yieldNext = false; return true; } return ++budget >= 256 || performance.now() - wallStart > 6; },
    endLoop() { telemetry.update(); yieldNext = false; },
    hardwareMap, telemetry, gamepad1: pad('g1'), gamepad2: pad('g2'),
    *sleep(ms) { const end = t + ms / 1000; while (t < end && !stopRequested) yield; },
    *waitForStart() { while (!started && !stopRequested) yield; resetAt = t; },
    *idle() { yield; },
    opModeIsActive: () => { yieldNext = true; return started && !stopRequested; },
    opModeInInit: () => { yieldNext = true; return !started && !stopRequested; },
    isStarted: () => { yieldNext = true; return started; }, isStopRequested: () => stopRequested,
    getRuntime: () => t - resetAt, resetRuntime() { resetAt = t; },
    requestOpModeStop() { stopRequested = true; }, terminateOpModeNow() { stopRequested = true; },
    str: jstr, ds: (v) => (typeof v === 'number' ? jdouble(v) : jstr(v)),
    eq: (a, b) => a === b,
    toInt: (v) => { const n = Math.trunc(v); return Number.isFinite(n) ? n | 0 : 0; },
    toLong: (v) => { const n = Math.trunc(v); return Number.isFinite(n) ? n : 0; },
    idiv: (a, b) => { if (b === 0) fail('You divided a whole number by zero, which crashes a real robot too.'); return Math.trunc(a / b); },
    imod: (a, b) => { if (b === 0) fail('You used % with zero, which crashes a real robot too.'); return a % b; },
    array: (n, fill) => new Array(Math.max(0, n)).fill(fill),
    at(a, i) { $.ix(a, i); return a[i]; },
    ix(a, i) { if (a === null) fail('This array is null: it was declared, but never created.'); if (i < 0 || i >= a.length) fail(`Position ${i} is outside this array. It has positions 0 to ${a.length - 1}.`); return i; },
    iter: (v) => { if (v === null) fail('You tried to loop over something that is null.'); return v; },
    make(name, args) {
      switch (name) {
        case 'ElapsedTime': return elapsed();
        case 'ArrayList': return new JList();
        case 'IMU.Parameters': case 'RevHubOrientationOnRobot': case 'PIDFCoefficients': case 'PIDCoefficients': return { args };
        case 'AprilTagProcessor.Builder': return chain(processor);
        case 'VisionPortal.Builder': return chain(portal);
      }
      const made = libs.make(name, args);
      if (made !== undefined) return made;
      return fail(`The game can't create ${name} yet.`);
    },
    c: {
      Math: { ...Object.fromEntries(['abs', 'max', 'min', 'sqrt', 'pow', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'floor', 'ceil', 'hypot', 'log', 'log10', 'exp', 'random', 'cbrt'].map((k) => [k, Math[k]])), round: (v) => Math.round(v), signum: Math.sign, rint: Math.round, toRadians: (d) => (d * Math.PI) / 180, toDegrees: (r) => (r * 180) / Math.PI },
      String: { format: (f, ...a) => javaFormat(f, a) },
      Range: { clip: (v, lo, hi) => Math.max(lo, Math.min(hi, v)), scale: (v, a0, a1, b0, b1) => b0 + ((v - a0) / (a1 - a0)) * (b1 - b0) },
      Integer: { parseInt: (s) => parseInt(s, 10), toString: jstr }, Double: { parseDouble: parseFloat, toString: jstr }, Boolean: {},
      DcMotor: DcStatic, DcMotorEx: DcStatic, DcMotorSimple: DcStatic, Servo: { Direction }, CRServo: { Direction }, IMU: { Parameters: {} }, WebcamName: {}, AngleUnit,
      RevHubOrientationOnRobot: anyEnum('RevHubOrientationOnRobot'), ElapsedTime: {}, AprilTagDetection: {}, AprilTagProcessor: { easyCreateWithDefaults: () => processor }, VisionPortal: { easyCreateWithDefaults: () => portal }, Telemetry: anyEnum('Telemetry'), Gamepad: {},
    },
  };
  // What the libraries are allowed to touch.
  const ctx = {
    bot, cfg, fail, telemetry, hardwareMap, lookup, wheels,
    time: () => t, io() { yieldNext = true; }, stopRequested: () => stopRequested,
    /** Drive the chassis directly: forward, strafe left and turn counter-clockwise, each -1..1. */
    robotPowers(f, l, w) {
      let v = [f - l - w, f + l + w, f + l - w, f - l + w];
      const m = Math.max(1, ...v.map(Math.abs));
      libDrive = v.map((q) => q / m);
    },
    releaseDrive() { libDrive = null; },
  };
  const libs = installLibs($, ctx);

  // the program can only name `$`: the compiler prefixes every identifier the student wrote
  const gen = new Function('$', program.js)($).main();
  function drive(dt) {
    // encoders count what the wheels really did; then this step's commands go to the wheels
    // Commands become wheel speeds as a share of top speed, the way the Control Hub runs each mode.
    const actual = bot.wheelV(), out = [0, 0, 0, 0], brake = [false, false, false, false];
    WHEELS.forEach((k, i) => {
      const w = wheels[k];
      brake[i] = w.brake;
      if (w.mode === 'STOP_AND_RESET_ENCODER') { w.ticks = 0; return; }
      w.ticks += actual[i] * w.mirror * w.dir * TOP_TPS * dt;
      let tps;
      if (w.mode === 'RUN_TO_POSITION') {
        const err = (w.target || 0) - w.ticks, cap = Math.abs(w.power) * VEL_MAX_TPS;
        tps = Math.max(-cap, Math.min(cap, err * POS_P));
      } else if (w.mode === 'RUN_USING_ENCODER') tps = w.vel !== null ? w.vel : w.power * VEL_MAX_TPS;
      else tps = w.vel !== null ? w.vel : w.power * TOP_TPS;   // straight battery power
      out[i] = Math.max(-1, Math.min(1, tps / TOP_TPS)) * w.dir * w.mirror;
    });
    bot.setWheels(libDrive || out, brake);
    fly.ticks += fly.sign * fly.dir * (bot.rpm() / 60) * LAUNCHER_TICKS_PER_REV * dt;
    const shoot = () => {
      if (fly.sign < 0) return;
      const tps = Math.round((bot.rpm() / 60) * LAUNCHER_TICKS_PER_REV);
      if (bot.held && bot.held() <= 0) { note('empty', 'The feeders ran, but the robot has no balls left.', true); return; }
      if (bot.feed()) note('shot', `Ball launched, flywheel at ${tps} ticks/s`);
    };
    if (feed.next >= 0 && t >= feed.next) { shoot(); feed.shots = (feed.shots || 0) + 1; feed.next = t + (feed.gap || 0.5); }
    if (feed.pending >= 0 && t >= feed.pending) { shoot(); feed.pending = -1; }
  }
  const rt = {
    $, done: false, line: 0, error: null, kind: program.kind, name: program.opModeName || program.className,
    get started() { return started; },
    events, get time() { return started ? t - startAt : 0; },
    start() { started = true; startAt = t; },
    step(dt) {
      if (rt.done) return;
      t += dt; budget = 0; yieldNext = false; wallStart = performance.now();
      try {
        const r = gen.next();
        rt.line = line;
        if (r.done) rt.done = true;
      } catch (e) {
        rt.done = true; rt.line = line;
        rt.error = translate(e, line);
      }
      if (rt.done) rt.cut(); else drive(dt);
    },
    cut() { for (const k of WHEELS) wheels[k].power = 0; libDrive = null; bot.setWheels([0, 0, 0, 0]); bot.setFlywheel(0); feed.next = feed.pending = -1; },
    stop() {
      stopRequested = true;
      // give stop() and the end of the OpMode a moment, then cut power like the Stop button does
      for (let i = 0; i < 200 && !rt.done; i++) { budget = 0; yieldNext = false; wallStart = performance.now(); try { if (gen.next().done) rt.done = true; } catch (e) { rt.done = true; rt.error = rt.error || translate(e, line); } }
      rt.done = true; rt.cut();
    },
  };
  return rt;
}

function translate(e, line) {
  if (e instanceof JavaRuntimeError) return e;
  if (e instanceof RangeError) {
    if (/stack/i.test(e.message)) return new JavaRuntimeError(line, 'A method keeps calling itself and never stops.', 'Give it a way to finish.');
    return new JavaRuntimeError(line, `That position is outside the list (${e.message}).`);
  }
  if (e instanceof TypeError) {
    const m = /reading '(\w+)'/.exec(e.message) || /setting '(\w+)'/.exec(e.message);
    if (m) return new JavaRuntimeError(line, `You used .${m[1]} on something that is null.`, 'This is a NullPointerException. Did you set it up with hardwareMap.get(...) or new first?');
    const f = /\.?(\w+) is not a function/.exec(e.message);
    if (f) return new JavaRuntimeError(line, `${f[1]}() isn't in the game yet.`, 'It may still work on the real robot.');
  }
  return new JavaRuntimeError(line, `Something went wrong: ${(e && e.message) || e}`);
}
