// Stand-ins for the libraries FTC teams use most, so code written against them runs on the robot in the game.
// They keep the class and method names of the real libraries and move the robot the same way from the outside
// (follow this path, turn to that heading, hold this point), with one simple controller underneath instead of
// each library's own tuning. Poses come from the game's robot, like a perfect odometry computer.
//
//   Pedro Pathing   Follower, Pose, Point, BezierLine, BezierCurve, BezierPoint, Path, PathChain, pathBuilder, Timer
//   Road Runner 1.0 MecanumDrive, Pose2d, Vector2d, PoseVelocity2d, actionBuilder, Actions.runBlocking, Sequential/Parallel/Sleep
//   FTCLib/SolversLib basics   Motor, MotorEx, MecanumDrive (drivebase), GamepadEx, GamepadKeys, PIDController, PIDFController
//   FTC Dashboard   FtcDashboard, TelemetryPacket, MultipleTelemetry
//   Odometry        GoBildaPinpointDriver, SparkFunOTOS, Pose2D, DistanceUnit
// Left out for now: command-based code (FTCLib commands, NextFTC, Dairy), lambdas and your own Action classes,
// EasyOpenCV pipelines, Kotlin.
//
// Field frames, with our drivers at the bottom of the picture: X to the right, Y away from the drivers, heading
// counter-clockwise from +X. Pedro counts inches from the bottom left corner (0..144); Road Runner, Pinpoint and
// OTOS count from wherever the code says the robot starts.
import { anyEnum, enumOf, AngleUnit } from './runtime.js';

const IN = 0.0254, F_IN = 72;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TOP_IN_S = 55;   // what the chassis really reaches flat out, inches per second

/** Names the compiler needs to know about. */
export const LIB = {
  types: ['Follower', 'Pose', 'Point', 'Path', 'PathChain', 'PathBuilder', 'BezierLine', 'BezierCurve', 'BezierPoint', 'Timer', 'Vector',
    'Pose2d', 'Vector2d', 'PoseVelocity2d', 'Rotation2d', 'Action', 'TrajectoryActionBuilder', 'SequentialAction', 'ParallelAction', 'SleepAction',
    'Motor', 'MotorEx', 'GamepadEx', 'PIDController', 'PIDFController', 'PIDCoefficients', 'PIDFCoefficients',
    'TelemetryPacket', 'MultipleTelemetry', 'Pose2D', 'SparkFunOTOS.Pose2D', 'VoltageSensor'],
  statics: ['Constants', 'FConstants', 'LConstants', 'Actions', 'MecanumDrive', 'FtcDashboard', 'GamepadKeys', 'Motor', 'DistanceUnit', 'GoBildaPinpointDriver', 'SparkFunOTOS', 'Point', 'Rotation2d', 'PathConstraints', 'UnnormalizedAngleUnit'],
  newable: ['Follower', 'Pose', 'Point', 'Path', 'BezierLine', 'BezierCurve', 'BezierPoint', 'Timer',
    'Pose2d', 'Vector2d', 'PoseVelocity2d', 'MecanumDrive', 'SequentialAction', 'ParallelAction', 'SleepAction', 'RaceAction', 'NullAction',
    'Motor', 'MotorEx', 'GamepadEx', 'PIDController', 'PIDFController', 'PIDCoefficients', 'PIDFCoefficients',
    'TelemetryPacket', 'MultipleTelemetry', 'Pose2D', 'SparkFunOTOS.Pose2D'],
  blocking: ['Actions.runBlocking'],
  ret: {
    getX: 'double', getY: 'double', getHeading: 'double', getElapsedTime: 'double', getElapsedTimeSeconds: 'double', toDouble: 'double', calculate: 'double',
    getLeftX: 'double', getLeftY: 'double', getRightX: 'double', getRightY: 'double', getTrigger: 'double', getPosX: 'double', getPosY: 'double', getMagnitude: 'double', norm: 'double', getCurrentTValue: 'double', getVoltage: 'double',
    wasJustPressed: 'boolean', wasJustReleased: 'boolean', getButton: 'boolean', isDown: 'boolean', atParametricEnd: 'boolean', atSetPoint: 'boolean', isRobotStuck: 'boolean', atPose: 'boolean',
  },
  gamepad: ['cross', 'circle', 'square', 'triangle', 'options', 'share', 'touchpad', 'ps'],
};

export function installLibs($, ctx) {
  const { bot, cfg, fail } = ctx;
  // ---- where the robot really is, in inches with the field centre as zero
  const truth = () => { const p = bot.pose(); return { x: p.x / IN, y: -p.z / IN, h: p.th - Math.PI / 2 }; };
  /** A localizer: reports the pose the code told it at the start, moved by what the robot has really done since. */
  function localizer(start) {
    let t0 = truth(), s0 = { ...start };
    const loc = {
      set(p) { t0 = truth(); s0 = { ...p }; },
      get() {
        const t = truth(), d = s0.h - t0.h, c = Math.cos(d), s = Math.sin(d), dx = t.x - t0.x, dy = t.y - t0.y;
        return { x: s0.x + c * dx - s * dy, y: s0.y + s * dx + c * dy, h: wrap(t.h + d) };
      },
      /** velocity in this localizer's frame, inches per second and rad/s */
      vel() {
        const v = bot.vel(), p = loc.get(), f = v.vy / IN, l = -v.vx / IN;
        return { x: f * Math.cos(p.h) - l * Math.sin(p.h), y: f * Math.sin(p.h) + l * Math.cos(p.h), w: -v.w, f, l };
      },
    };
    return loc;
  }
  /** Push the chassis toward a pose in a localizer's frame. Returns how far off it still is. */
  function steer(loc, target, maxPower = 1, ff = null) {
    const p = loc.get(), dx = target.x - p.x, dy = target.y - p.y, dh = wrap(target.h - p.h);
    let vx = dx * 0.075 + (ff ? ff.x : 0), vy = dy * 0.075 + (ff ? ff.y : 0);
    const m = Math.hypot(vx, vy);
    if (m > maxPower) { vx *= maxPower / m; vy *= maxPower / m; }
    const c = Math.cos(p.h), s = Math.sin(p.h);
    ctx.robotPowers(vx * c + vy * s, -vx * s + vy * c, clamp(dh * 1.7, -maxPower, maxPower));
    return { dist: Math.hypot(dx, dy), dh: Math.abs(dh) };
  }
  // ---- curves both path libraries share
  const xy = (p) => (p && typeof p.getX === 'function' ? { x: p.getX(), y: p.getY() } : p && p.position ? { x: p.position.x, y: p.position.y } : { x: p.x, y: p.y });
  function bezier(points) {
    const pts = points.map(xy), n = pts.length - 1;
    const at = (t) => {
      let q = pts.map((p) => ({ ...p }));
      for (let k = n; k > 0; k--) for (let i = 0; i < k; i++) q[i] = { x: q[i].x + (q[i + 1].x - q[i].x) * t, y: q[i].y + (q[i + 1].y - q[i].y) * t };
      return q[0];
    };
    let len = 0, prev = pts[0];
    for (let i = 1; i <= 24; i++) { const p = at(i / 24); len += Math.hypot(p.x - prev.x, p.y - prev.y); prev = p; }
    const tangent = (t) => { const a = at(Math.max(0, t - 0.01)), b = at(Math.min(1, t + 0.01)); return Math.atan2(b.y - a.y, b.x - a.x); };
    return { pts, at, len: Math.max(len, 0.01), tangent };
  }
  /** Follow a list of segments {curve, head(t, tangent)} with a point that runs ahead of the robot along the path. */
  function runner(loc) {
    const r = { segs: [], i: 0, t: 0, busy: false, hold: false, max: 1, end: null, doneAt: -1, last: ctx.time() };
    r.start = (segs, hold, max) => { Object.assign(r, { segs, i: 0, t: 0, busy: segs.length > 0, hold: !!hold, max: max || 1, doneAt: -1, last: ctx.time() }); };
    r.update = () => {
      const now = ctx.time(), dt = Math.min(0.1, Math.max(0, now - r.last)); r.last = now;
      if (!r.busy) { if (r.hold && r.end) steer(loc, r.end, r.max); return; }
      const seg = r.segs[r.i], p = loc.get(), c = seg.curve.at(r.t), lag = Math.hypot(c.x - p.x, c.y - p.y);
      const speed = TOP_IN_S * 0.8 * r.max * (seg.slow || 1);
      if (lag < 7) r.t = Math.min(1, r.t + (speed * dt) / seg.curve.len);
      const tan = seg.curve.tangent(r.t), goal = seg.curve.at(r.t);
      const target = { x: goal.x, y: goal.y, h: seg.head(r.t, tan, p.h) };
      const moving = r.t < 1 ? { x: Math.cos(tan) * 0.55 * r.max, y: Math.sin(tan) * 0.55 * r.max } : null;
      const off = steer(loc, target, r.max, moving);
      if (r.t >= 1) {
        if (r.i < r.segs.length - 1) { if (off.dist < 3) { r.i++; r.t = 0; } return; }
        if (r.doneAt < 0) r.doneAt = now;
        if ((off.dist < 1.2 && off.dh < 0.06) || now - r.doneAt > 1.6) { r.busy = false; r.end = target; if (!r.hold) ctx.robotPowers(0, 0, 0); }
      }
    };
    r.stop = () => { r.busy = false; r.hold = false; ctx.robotPowers(0, 0, 0); };
    return r;
  }
  const lerpAngle = (a, b, t) => a + wrap(b - a) * clamp(t, 0, 1);

  // =============================================================== Pedro Pathing
  class Pose {
    constructor(x = 0, y = 0, h = 0) { this.x = x; this.y = y; this.h = h; }
    getX() { return this.x; } getY() { return this.y; } getHeading() { return this.h; }
    setX(v) { this.x = v; } setY(v) { this.y = v; } setHeading(v) { this.h = v; }
    copy() { return new Pose(this.x, this.y, this.h); }
    mirror() { return new Pose(144 - this.x, this.y, wrap(Math.PI - this.h)); }
    getAsVector() { return vector(this.x, this.y); }
    distanceFrom(o) { return Math.hypot(this.x - o.x, this.y - o.y); }
    toString() { return `(${this.x.toFixed(1)}, ${this.y.toFixed(1)}, ${((this.h * 180) / Math.PI).toFixed(1)} deg)`; }
  }
  const vector = (x, y) => ({ getXComponent: () => x, getYComponent: () => y, getMagnitude: () => Math.hypot(x, y), getTheta: () => Math.atan2(y, x) });
  class Point extends Pose { constructor(a, b) { if (a instanceof Pose) super(a.x, a.y, 0); else super(a, b, 0); } }
  class Curve { constructor(pts) { if (pts.length === 1 && Array.isArray(pts[0])) pts = pts[0]; if (pts.length < 1) fail('A path needs at least one point.'); this.c = bezier(pts.length === 1 ? [pts[0], pts[0]] : pts); } }
  class Path {
    constructor(curve) { this.curve = curve.c || curve.curve; this.head = (t, tan) => tan; this.slow = 1; }
    setLinearHeadingInterpolation(a, b, endT = 1) { this.head = (t) => lerpAngle(a, b, t / (endT || 1)); return this; }
    setConstantHeadingInterpolation(a) { this.head = () => a; return this; }
    setTangentHeadingInterpolation() { this.rev = this.rev || false; this.head = (t, tan) => (this.rev ? tan + Math.PI : tan); return this; }
    setReversed(b = true) { this.rev = b; return this; }
    getEndPose() { const e = this.curve.at(1); return new Pose(e.x, e.y, this.head(1, this.curve.tangent(1))); }
    length() { return this.curve.len; }
  }
  // settings the real library has that change nothing here return the path, so chains keep working
  for (const n of ['setPathEndTimeoutConstraint', 'setPathEndTValueConstraint', 'setPathEndVelocityConstraint', 'setPathEndTranslationalConstraint', 'setPathEndHeadingConstraint', 'setZeroPowerAccelerationMultiplier', 'setBrakingStrength', 'setBrakingStart', 'setTimeoutConstraint', 'setTValueConstraint', 'setVelocityConstraint', 'setConstraints']) Path.prototype[n] = function () { return this; };
  class PathChain { constructor(paths) { this.paths = paths; } getPath(i) { return this.paths[i]; } size() { return this.paths.length; } length() { return this.paths.reduce((a, p) => a + p.curve.len, 0); } }
  class PathBuilder {
    constructor() { this.paths = []; }
    addPath(c) { this.paths.push(c instanceof Path ? c : new Path(c)); return this; }
    addBezierLine(a, b) { return this.addPath(new Curve([a, b])); }
    addBezierCurve(...p) { return this.addPath(new Curve(p)); }
    last() { if (!this.paths.length) fail('Add a path before you set its heading: pathBuilder().addPath(...) comes first.'); return this.paths[this.paths.length - 1]; }
    build() { return new PathChain(this.paths); }
  }
  for (const n of Object.getOwnPropertyNames(Path.prototype)) if (/^set/.test(n)) PathBuilder.prototype[n] = function (...a) { this.last()[n](...a); return this; };
  for (const n of ['addParametricCallback', 'addTemporalCallback', 'addPoseCallback', 'setGlobalDeceleration', 'setNoDeceleration', 'setGlobalConstraints']) PathBuilder.prototype[n] = function () { return this; };
  class Follower {
    constructor() {
      const t = truth();
      this.loc = localizer({ x: t.x + F_IN, y: t.y + F_IN, h: t.h });   // until the code sets a starting pose, it is right
      this.run = runner(this.loc); this.max = 1; this.tele = false;
    }
    setStartingPose(p) { this.loc.set({ x: p.x, y: p.y, h: p.h }); }
    setPose(p) { this.loc.set({ x: p.x, y: p.y, h: p.h }); }
    getPose() { const p = this.loc.get(); return new Pose(p.x, p.y, p.h); }
    getHeading() { return this.loc.get().h; }
    getVelocity() { const v = this.loc.vel(); return vector(v.x, v.y); }
    getAngularVelocity() { return this.loc.vel().w; }
    setMaxPower(p) { this.max = clamp(p, 0, 1); this.run.max = this.max; }
    update() { ctx.io(); if (!this.tele) this.run.update(); }
    followPath(p, a, b) {
      const hold = typeof a === 'boolean' ? a : typeof b === 'boolean' ? b : p instanceof PathChain;
      const max = typeof a === 'number' ? a : this.max;
      const paths = p instanceof PathChain ? p.paths : [p];
      if (!paths.length || !paths[0]) fail('followPath() got a path that is null. Build it before you follow it.');
      this.tele = false;
      this.run.start(paths.map((q) => ({ curve: q.curve, head: q.head, slow: q.slow })), hold, max);
    }
    holdPoint(p, h) { const q = xy(p), head = h !== undefined ? h : p.h || 0; this.tele = false; this.run.busy = false; this.run.hold = true; this.run.end = { x: q.x, y: q.y, h: head }; }
    isBusy() { return this.run.busy; }
    breakFollowing() { this.run.stop(); }
    atParametricEnd() { return !this.run.busy || (this.run.i === this.run.segs.length - 1 && this.run.t >= 0.995); }
    getCurrentTValue() { return this.run.t; }
    getCurrentPathNumber() { return this.run.i; }
    atPose(p, tx = 1, ty = 1) { const q = this.loc.get(); return Math.abs(q.x - p.x) < tx && Math.abs(q.y - p.y) < ty; }
    isRobotStuck() { return false; }
    pathBuilder() { return new PathBuilder(); }
    startTeleopDrive() { this.tele = true; this.run.busy = false; this.run.hold = false; }
    startTeleOpDrive() { this.startTeleopDrive(); }
    setTeleOpDrive(f, l, w, robotCentric = true) {
      this.tele = true;
      if (!robotCentric) { const h = this.loc.get().h, c = Math.cos(-h), s = Math.sin(-h), ff = f * c - l * s, ll = f * s + l * c; f = ff; l = ll; }
      ctx.robotPowers(f * this.max, l * this.max, w * this.max);
    }
    setTeleOpMovementVectors(f, l, w, robotCentric = true) { this.setTeleOpDrive(f, l, w, robotCentric); }
  }
  for (const n of ['activateAllPIDFs', 'telemetryDebug', 'drawOnDashBoard', 'updateConstants', 'setConstraints', 'startTeleopDrive2', 'resetIMU', 'updatePose', 'activateDrive', 'activateHeading', 'activateTranslational', 'deactivateAllPIDFs']) Follower.prototype[n] = function () {};
  const timer = () => { let z = ctx.time(); return { resetTimer() { z = ctx.time(); }, getElapsedTime: () => (ctx.time() - z) * 1000, getElapsedTimeSeconds: () => ctx.time() - z }; };

  // =============================================================== Road Runner 1.0
  class Vector2d {
    constructor(x = 0, y = 0) { this.x = x; this.y = y; }
    plus(o) { return new Vector2d(this.x + o.x, this.y + o.y); } minus(o) { return new Vector2d(this.x - o.x, this.y - o.y); }
    times(k) { return new Vector2d(this.x * k, this.y * k); } div(k) { return new Vector2d(this.x / k, this.y / k); }
    norm() { return Math.hypot(this.x, this.y); } angleCast() { return rot(Math.atan2(this.y, this.x)); }
    toString() { return `(${this.x.toFixed(1)}, ${this.y.toFixed(1)})`; }
  }
  const rot = (a) => ({ real: Math.cos(a), imag: Math.sin(a), toDouble: () => a, log: () => a, plus: (d) => rot(wrap(a + d)), inverse: () => rot(-a), toString: () => `${((a * 180) / Math.PI).toFixed(1)} deg` });
  class Pose2d {
    constructor(a = 0, b = 0, c = 0) { if (a instanceof Vector2d) { this.position = a; this.heading = rot(typeof b === 'number' ? b : b.toDouble()); } else { this.position = new Vector2d(a, b); this.heading = rot(c); } }
    toString() { return `${this.position} ${this.heading}`; }
  }
  class PoseVelocity2d { constructor(v, w) { this.linearVel = v; this.angVel = w; } }
  const done = { run: () => false };
  class Seq { constructor(list) { this.list = list.flat().filter(Boolean); this.i = 0; } run(p) { while (this.i < this.list.length) { if (this.list[this.i].run(p)) return true; this.i++; } return false; } }
  class Par { constructor(list) { this.live = list.flat().filter(Boolean); } run(p) { this.live = this.live.filter((a) => a.run(p)); return this.live.length > 0; } }
  class Race { constructor(list) { this.list = list.flat().filter(Boolean); } run(p) { return this.list.every((a) => a.run(p)); } }
  class Sleep { constructor(s) { this.s = s; this.end = -1; } run() { if (this.end < 0) this.end = ctx.time() + this.s; return ctx.time() < this.end; } }
  class RRDrive {
    constructor(_hw, start) {
      if (!(start instanceof Pose2d)) fail('Road Runner\'s MecanumDrive needs the starting pose: new MecanumDrive(hardwareMap, new Pose2d(x, y, heading))');
      this.loc = localizer({ x: start.position.x, y: start.position.y, h: start.heading.toDouble() });
      const self = this;
      this.localizer = { getPose: () => self.pose, setPose: (p) => { self.loc.set({ x: p.position.x, y: p.position.y, h: p.heading.toDouble() }); }, update: () => self.updatePoseEstimate() };
    }
    get pose() { const p = this.loc.get(); return new Pose2d(p.x, p.y, p.h); }
    set pose(p) { this.loc.set({ x: p.position.x, y: p.position.y, h: p.heading.toDouble() }); }
    updatePoseEstimate() { ctx.io(); const v = this.loc.vel(); return new PoseVelocity2d(new Vector2d(v.f, v.l), v.w); }
    setDrivePowers(pv) { ctx.robotPowers(pv.linearVel.x, pv.linearVel.y, pv.angVel); }
    actionBuilder(start) { return new TrajBuilder(this, start || this.pose); }
  }
  /** One built trajectory: moves, turns and waits in order, with the extra actions the code hung on it. */
  class TrajBuilder {
    constructor(drive, start, steps = []) { this.d = drive; this.p = { x: start.position.x, y: start.position.y, h: start.heading.toDouble() }; this.tan = this.p.h; this.steps = steps; this.rev = false; }
    move(to, endTan, head) {
      const a = this.p, d = Math.hypot(to.x - a.x, to.y - a.y), k = d / 3, t0 = this.rev ? this.tan + Math.PI : this.tan;
      const pts = endTan === null ? [a, to] : [a, { x: a.x + Math.cos(t0) * k, y: a.y + Math.sin(t0) * k }, { x: to.x - Math.cos(endTan) * k, y: to.y - Math.sin(endTan) * k }, to];
      const h0 = a.h, rev = this.rev;
      const mode = head.mode, h1 = head.h;
      const fn = mode === 'const' ? () => h0 : mode === 'linear' || mode === 'spline' ? (t) => lerpAngle(h0, h1, t) : (t, tan) => (rev ? tan + Math.PI : tan);
      const curve = bezier(pts);
      if (d > 0.05) this.steps.push({ kind: 'path', curve, head: fn });
      const endT = endTan === null ? Math.atan2(to.y - a.y, to.x - a.x) : endTan;
      this.p = { x: to.x, y: to.y, h: d > 0.05 ? wrap(fn(1, curve.tangent(1))) : a.h }; this.tan = endT; this.rev = false;
      return this;
    }
    v(p) { return p instanceof Pose2d ? { x: p.position.x, y: p.position.y, h: p.heading.toDouble() } : { x: p.x, y: p.y }; }
    lineToX(x) { const dx = x - this.p.x, y = this.p.y + (Math.abs(Math.cos(this.tan)) < 1e-6 ? 0 : dx * Math.tan(this.tan)); return this.move({ x, y }, null, { mode: 'const' }); }
    lineToY(y) { const dy = y - this.p.y, x = this.p.x + (Math.abs(Math.sin(this.tan)) < 1e-6 ? 0 : dy / Math.tan(this.tan)); return this.move({ x, y }, null, { mode: 'const' }); }
    lineToXConstantHeading(x) { return this.lineToX(x); } lineToYConstantHeading(y) { return this.lineToY(y); }
    lineToXLinearHeading(x, h) { const b = this.lineToX(x), s = b.steps[b.steps.length - 1], h0 = s ? s.head(0) : this.p.h; if (s) s.head = (t) => lerpAngle(h0, h, t); this.p.h = h; return this; }
    lineToYLinearHeading(y, h) { const b = this.lineToY(y), s = b.steps[b.steps.length - 1], h0 = s ? s.head(0) : this.p.h; if (s) s.head = (t) => lerpAngle(h0, h, t); this.p.h = h; return this; }
    lineToXSplineHeading(x, h) { return this.lineToXLinearHeading(x, h); } lineToYSplineHeading(y, h) { return this.lineToYLinearHeading(y, h); }
    strafeTo(p) { return this.move(this.v(p), null, { mode: 'const' }); }
    strafeToConstantHeading(p) { return this.strafeTo(p); }
    strafeToLinearHeading(p, h) { return this.move(this.v(p), null, { mode: 'linear', h }); }
    strafeToSplineHeading(p, h) { return this.strafeToLinearHeading(p, h); }
    splineTo(p, tan) { return this.move(this.v(p), tan, { mode: 'tangent' }); }
    splineToConstantHeading(p, tan) { return this.move(this.v(p), tan, { mode: 'const' }); }
    splineToLinearHeading(p, tan) { const q = this.v(p); return this.move(q, tan, { mode: 'linear', h: q.h }); }
    splineToSplineHeading(p, tan) { return this.splineToLinearHeading(p, tan); }
    turn(a) { this.p.h = wrap(this.p.h + a); this.steps.push({ kind: 'turn', to: { ...this.p } }); this.tan = this.p.h; return this; }
    turnTo(h) { this.p.h = wrap(typeof h === 'number' ? h : h.toDouble()); this.steps.push({ kind: 'turn', to: { ...this.p } }); this.tan = this.p.h; return this; }
    waitSeconds(s) { this.steps.push({ kind: 'wait', s }); return this; }
    setTangent(a) { this.tan = typeof a === 'number' ? a : a.toDouble(); return this; }
    setReversed(b = true) { this.rev = b; return this; }
    stopAndAdd(a) { this.steps.push({ kind: 'action', a }); return this; }
    afterTime(dt, a) { this.steps.push({ kind: 'side', a, dt }); return this; }
    afterDisp(_ds, a) { this.steps.push({ kind: 'side', a, dt: 0 }); return this; }
    endTrajectory() { return this; }
    fresh() { return new TrajBuilder(this.d, new Pose2d(this.p.x, this.p.y, this.p.h)); }
    build() {
      const d = this.d, steps = this.steps.slice(), run = runner(d.loc);
      let i = 0, begun = false, until = -1, sides = [];
      return { run(p) {
        sides = sides.filter((s) => (ctx.time() < s.at ? true : s.a.run(p)));
        while (i < steps.length) {
          const s = steps[i];
          if (s.kind === 'side') { sides.push({ a: s.a, at: ctx.time() + s.dt }); i++; continue; }
          if (s.kind === 'wait') { if (until < 0) until = ctx.time() + s.s; run.hold = true; run.update(); if (ctx.time() < until) return true; until = -1; i++; continue; }
          if (s.kind === 'action') { run.hold = true; run.update(); if (s.a.run(p)) return true; i++; continue; }
          if (!begun) { begun = true; if (s.kind === 'turn') run.start([{ curve: bezier([s.to, s.to]), head: () => s.to.h }], true, 1); else { const group = [s]; while (steps[i + group.length] && steps[i + group.length].kind === 'path') group.push(steps[i + group.length]); run.start(group, true, 1); s.n = group.length; } }
          run.update();
          if (run.busy) return true;
          begun = false; i += s.n || 1;
        }
        if (sides.length) { run.update(); return true; }
        ctx.robotPowers(0, 0, 0);
        return false;
      } };
    }
  }

  // =============================================================== FTCLib / SolversLib basics
  const Button = enumOf('Button', ['A', 'B', 'X', 'Y', 'LEFT_BUMPER', 'RIGHT_BUMPER', 'DPAD_UP', 'DPAD_DOWN', 'DPAD_LEFT', 'DPAD_RIGHT', 'START', 'BACK', 'LEFT_STICK_BUTTON', 'RIGHT_STICK_BUTTON', 'CROSS', 'CIRCLE', 'SQUARE', 'TRIANGLE']);
  const Trigger = enumOf('Trigger', ['LEFT_TRIGGER', 'RIGHT_TRIGGER']);
  const ALIAS = { CROSS: 'a', CIRCLE: 'b', SQUARE: 'x', TRIANGLE: 'y' };
  class GamepadEx {
    constructor(g) { this.gamepad = g; this.now = {}; this.before = {}; }
    key(b) { if (!b || !b.name) fail('Use a button from GamepadKeys.Button, like GamepadKeys.Button.A'); return ALIAS[b.name] || b.name.toLowerCase(); }
    getLeftX() { return this.gamepad.left_stick_x; } getLeftY() { return -this.gamepad.left_stick_y; }
    getRightX() { return this.gamepad.right_stick_x; } getRightY() { return -this.gamepad.right_stick_y; }
    getTrigger(t) { return this.gamepad[t.name.toLowerCase()]; }
    getButton(b) { return !!this.gamepad[this.key(b)]; } isDown(b) { return this.getButton(b); }
    readButtons() { this.before = this.now; this.now = {}; for (const n of Object.keys(Button)) this.now[n] = !!this.gamepad[ALIAS[n] || n.toLowerCase()]; }
    wasJustPressed(b) { return !!this.now[b.name] && !this.before[b.name]; }
    wasJustReleased(b) { return !this.now[b.name] && !!this.before[b.name]; }
    stateJustChanged(b) { return !!this.now[b.name] !== !!this.before[b.name]; }
  }
  class FMotor {
    constructor(hw, name) { this.m = hw.get('DcMotorEx', name); this.inv = 1; }
    set(p) { this.m.setPower(p * this.inv); } get() { return this.m.getPower() * this.inv; }
    setInverted(b) { this.inv = b ? -1 : 1; } getInverted() { return this.inv === -1; }
    stopMotor() { this.m.setPower(0); } getCurrentPosition() { return this.m.getCurrentPosition() * this.inv; }
    resetEncoder() { this.zero = this.m.getCurrentPosition(); } getVelocity() { return this.m.getVelocity(); } getCorrectedVelocity() { return this.m.getVelocity(); }
    setVelocity(v) { this.m.setVelocity(v); } setRunMode() {} setZeroPowerBehavior(z) { this.m.setZeroPowerBehavior(z); } setDistancePerPulse() {} setVeloCoefficients() {} setFeedforwardCoefficients() {} setPositionCoefficient() {}
  }
  class FDrive {
    constructor(motors) { if (motors.length < 4 || !motors.every((m) => m instanceof FMotor)) fail('FTCLib\'s MecanumDrive takes four motors: new MecanumDrive(frontLeft, frontRight, backLeft, backRight)'); this.max = 1; }
    driveRobotCentric(strafe, forward, turn) { ctx.robotPowers(forward * this.max, -strafe * this.max, -turn * this.max); }
    driveFieldCentric(strafe, forward, turn, gyroDeg) { const a = (-gyroDeg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); this.driveRobotCentric(strafe * c - forward * s, strafe * s + forward * c, turn); }
    setMaxSpeed(v) { this.max = clamp(v, 0, 1); } stop() { ctx.robotPowers(0, 0, 0); } setRange() {} setRightSideInverted() {}
  }
  class Pid {
    constructor(p = 0, i = 0, d = 0, f = 0) { Object.assign(this, { p, i, d, f, sp: 0, sum: 0, prev: null, last: ctx.time(), tol: 0.05, err: 0 }); }
    setPID(p, i, d) { this.p = p; this.i = i; this.d = d; } setPIDF(p, i, d, f) { this.p = p; this.i = i; this.d = d; this.f = f; }
    setP(v) { this.p = v; } setI(v) { this.i = v; } setD(v) { this.d = v; } setF(v) { this.f = v; }
    setSetPoint(v) { this.sp = v; } getSetPoint() { return this.sp; } setTolerance(v) { this.tol = v; }
    atSetPoint() { return Math.abs(this.err) < this.tol; } getPositionError() { return this.err; }
    reset() { this.sum = 0; this.prev = null; }
    calculate(pv, sp) {
      if (sp !== undefined) this.sp = sp;
      const now = ctx.time(), dt = Math.max(1e-3, now - this.last); this.last = now;
      this.err = this.sp - pv; this.sum += this.err * dt;
      const d = this.prev === null ? 0 : (this.err - this.prev) / dt; this.prev = this.err;
      return this.p * this.err + this.i * this.sum + this.d * d + this.f * this.sp;
    }
  }

  // =============================================================== Dashboard and odometry computers
  const packet = () => ({ data: [], put(k, v) { this.data.push([k, v]); }, putAll() {}, addLine(s) { this.data.push([s, null]); }, fieldOverlay() { const c = new Proxy({}, { get: () => () => c }); return c; } });
  const dashboard = { getTelemetry: () => ctx.telemetry, sendTelemetryPacket(p) { for (const [k, v] of p.data || []) (v === null ? ctx.telemetry.addLine(k) : ctx.telemetry.addData(k, typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)); ctx.telemetry.update(); }, setTelemetryTransmissionInterval() {}, startCameraStream() {}, stopCameraStream() {}, isEnabled: () => true, updateConfig() {}, clearTelemetry() {} };
  // k = how many of this unit make an inch. Methods as in the SDK's DistanceUnit: INCH.toMm(4) = 101.6
  const DistanceUnit = Object.fromEntries([['INCH', 1], ['MM', 25.4], ['CM', 2.54], ['METER', 0.0254]].map(([n, k]) => [n, Object.freeze({
    name: n, k, toString: () => n,
    toMm: (v) => (v / k) * 25.4, toCm: (v) => (v / k) * 2.54, toInches: (v) => v / k, toMeters: (v) => (v / k) * 0.0254,
    fromMm: (v) => (v / 25.4) * k, fromCm: (v) => (v / 2.54) * k, fromInches: (v) => v * k, fromMeters: (v) => (v / 0.0254) * k,
    fromUnit: (u, v) => (v / u.k) * k, toUnit: (v, u) => (v / k) * u.k,
  })]));
  const ang = (rad, u) => (u && u.name === 'DEGREES' ? (rad * 180) / Math.PI : rad);
  class Pose2D {
    constructor(du, x, y, au, h) { this.xin = x / du.k; this.yin = y / du.k; this.rad = au && au.name === 'DEGREES' ? (h * Math.PI) / 180 : h; }
    getX(u) { return this.xin * (u ? u.k : 1); } getY(u) { return this.yin * (u ? u.k : 1); } getHeading(u) { return ang(this.rad, u); }
  }
  class OtosPose { constructor(x = 0, y = 0, h = 0) { this.x = x; this.y = y; this.h = h; } set(o) { this.x = o.x; this.y = o.y; this.h = o.h; } }
  function odometry(kind) {
    const loc = localizer({ x: 0, y: 0, h: 0 });
    if (kind === 'pinpoint') return {
      kind: 'pinpoint',
      setOffsets() {}, setEncoderResolution() {}, setEncoderDirections() {}, setYawScalar() {}, recalibrateIMU() {}, initialize() {}, setBulkReadScope() {},
      resetPosAndIMU() { loc.set({ x: 0, y: 0, h: 0 }); }, update() { ctx.io(); },
      getPosition() { const p = loc.get(); return new Pose2D(DistanceUnit.INCH, p.x, p.y, AngleUnit.RADIANS, p.h); },
      setPosition(p) { loc.set({ x: p.xin, y: p.yin, h: p.rad }); },
      getPosX(u) { return loc.get().x * (u ? u.k : 25.4); }, getPosY(u) { return loc.get().y * (u ? u.k : 25.4); }, getHeading(u) { return ang(loc.get().h, u); },
      getVelX(u) { return loc.vel().x * (u ? u.k : 25.4); }, getVelY(u) { return loc.vel().y * (u ? u.k : 25.4); }, getHeadingVelocity(u) { return ang(loc.vel().w, u); },
      getVelocity() { const v = loc.vel(); return new Pose2D(DistanceUnit.INCH, v.x, v.y, AngleUnit.RADIANS, v.w); },
      getDeviceStatus: () => 'READY', getFrequency: () => 1500, getLoopTime: () => 650, getDeviceVersion: () => 2, getDeviceID: () => 1, getEncoderX: () => 0, getEncoderY: () => 0, getXOffset: () => 0, getYOffset: () => 0,
    };
    let lin = DistanceUnit.INCH, au = AngleUnit.DEGREES;
    const out = (p) => new OtosPose(p.x * lin.k, p.y * lin.k, ang(p.h, au));
    return {
      kind: 'otos',
      setLinearUnit(u) { lin = u; }, setAngularUnit(u) { au = u; }, getLinearUnit: () => lin, getAngularUnit: () => au,
      setOffset() {}, setLinearScalar() {}, setAngularScalar() {}, calibrateImu() { return true; }, begin() { return true; }, isConnected: () => true, setSignalProcessConfig() {},
      resetTracking() { loc.set({ x: 0, y: 0, h: 0 }); },
      setPosition(p) { loc.set({ x: p.x / lin.k, y: p.y / lin.k, h: au.name === 'DEGREES' ? (p.h * Math.PI) / 180 : p.h }); },
      getPosition() { ctx.io(); return out(loc.get()); },
      getVelocity() { const v = loc.vel(); return out({ x: v.x, y: v.y, h: v.w }); },
      getAcceleration: () => new OtosPose(),
    };
  }

  Object.assign($.c, {
    Constants: { createFollower: () => new Follower(), setConstants() {} }, FConstants: {}, LConstants: {},
    Point: { CARTESIAN: 'CARTESIAN', POLAR: 'POLAR' }, PathConstraints: anyEnum('PathConstraints'),
    Actions: { *runBlocking(a) { if (!a || typeof a.run !== 'function') fail('Actions.runBlocking needs an action, like drive.actionBuilder(pose)...build()'); const p = packet(); while (!ctx.stopRequested() && a.run(p)) yield; ctx.robotPowers(0, 0, 0); } },
    MecanumDrive: { PARAMS: anyEnum('PARAMS') }, Rotation2d: { exp: rot, fromDouble: rot },
    FtcDashboard: { getInstance: () => dashboard }, GamepadKeys: { Button, Trigger },
    Motor: { GoBILDA: anyEnum('GoBILDA'), RunMode: anyEnum('RunMode'), ZeroPowerBehavior: enumOf('ZeroPowerBehavior', ['BRAKE', 'FLOAT']), Direction: anyEnum('Direction') },
    DistanceUnit, UnnormalizedAngleUnit: enumOf('UnnormalizedAngleUnit', ['DEGREES', 'RADIANS']),
    GoBildaPinpointDriver: anyEnum('GoBildaPinpointDriver'), SparkFunOTOS: anyEnum('SparkFunOTOS'),
  });
  const CTOR = {
    Follower: () => new Follower(), Pose: (a) => new Pose(...a), Point: (a) => new Point(...a), Path: (a) => new Path(a[0]),
    BezierLine: (a) => new Curve(a), BezierCurve: (a) => new Curve(a), BezierPoint: (a) => new Curve([a[0]]), Timer: () => timer(),
    Pose2d: (a) => new Pose2d(...a), Vector2d: (a) => new Vector2d(...a), PoseVelocity2d: (a) => new PoseVelocity2d(...a),
    MecanumDrive: (a) => (a[0] instanceof FMotor ? new FDrive(a) : new RRDrive(...a)),
    SequentialAction: (a) => new Seq(a), ParallelAction: (a) => new Par(a), RaceAction: (a) => new Race(a), SleepAction: (a) => new Sleep(a[0]), NullAction: () => done,
    Motor: (a) => new FMotor(a[0], a[1]), MotorEx: (a) => new FMotor(a[0], a[1]), GamepadEx: (a) => new GamepadEx(a[0]),
    PIDController: (a) => new Pid(a[0], a[1], a[2]), PIDFController: (a) => new Pid(...a),
    TelemetryPacket: () => packet(), MultipleTelemetry: () => ctx.telemetry, Pose2D: (a) => new Pose2D(...a), 'SparkFunOTOS.Pose2D': (a) => new OtosPose(...a),
  };
  return { make: (name, args) => (CTOR[name] ? CTOR[name](args) : undefined), odometry };
}
