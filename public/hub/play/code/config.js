// "My robot": the names a team typed into the Driver Station's robot configuration, the way their motors are
// mounted, and the extras they use. Code in the game looks devices up by these names, like hardwareMap does.
const KEY = 'kwc-play-robot';
const IN = 0.0254;

const base = {
  drive: { fl: 'left_front_drive', fr: 'right_front_drive', bl: 'left_back_drive', br: 'right_back_drive' },
  // true = this motor is mounted mirrored: +power rolls its wheel backward until the code reverses it
  mirror: { fl: true, fr: false, bl: true, br: false },
  launcher: 'launcher', intake: 'intake',
  feeder: { kind: 'crservo2', names: ['left_feeder', 'right_feeder'] },
  imu: 'imu', webcam: 'Webcam 1',
  odo: { kind: 'none', name: 'pinpoint' },
  lib: 'sdk',
};
const drive = (fl, fr, bl, br) => ({ fl, fr, bl, br });

/** Starting points that match the names in each library's own sample code. */
export const PRESETS = {
  sdk: { label: 'FTC samples', note: 'The names in the FTC SDK samples and the goBILDA StarterBot code.', cfg: { ...base } },
  rr: { label: 'Road Runner quickstart', note: 'leftFront, leftBack, rightBack and rightFront, as in MecanumDrive.java.', cfg: { ...base, drive: drive('leftFront', 'rightFront', 'leftBack', 'rightBack'), lib: 'rr' } },
  pedro: { label: 'Pedro Pathing quickstart', note: 'leftFront, leftRear, rightRear and rightFront, with a Pinpoint odometry computer.', cfg: { ...base, drive: drive('leftFront', 'rightFront', 'leftRear', 'rightRear'), odo: { kind: 'pinpoint', name: 'pinpoint' }, lib: 'pedro' } },
  ftclib: { label: 'FTCLib style', note: 'frontLeft, frontRight, backLeft and backRight.', cfg: { ...base, drive: drive('frontLeft', 'frontRight', 'backLeft', 'backRight'), lib: 'ftclib' } },
  xr: { label: 'BioBuzz XR Code Lab', note: 'The names from the Code Lab: frontLeft, shooter, feeder.', cfg: { ...base, drive: drive('frontLeft', 'frontRight', 'backLeft', 'backRight'), launcher: 'shooter', feeder: { kind: 'servo', names: ['feeder'] } } },
};
export const LIBS = {
  sdk: { label: 'FTC SDK only', note: 'DcMotor, Servo, IMU, AprilTags, telemetry and gamepads.' },
  pedro: { label: 'Pedro Pathing', note: 'Follower, Pose, BezierLine, BezierCurve, PathChain, Timer.' },
  rr: { label: 'Road Runner', note: 'MecanumDrive, Pose2d, actionBuilder, Actions.runBlocking.' },
  ftclib: { label: 'FTCLib or SolversLib', note: 'Motor, MecanumDrive, GamepadEx, PIDController. Commands are not in the game yet.' },
};
export const ODO = { none: 'None', pinpoint: 'goBILDA Pinpoint', otos: 'SparkFun OTOS' };
export const FEEDERS = { crservo2: 'Two continuous servos', servo: 'One servo that flicks' };

const clone = (o) => JSON.parse(JSON.stringify(o));
const name = (v, d) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 40) : d);

/** Make any saved or typed setup safe to use: every name filled in, known kinds only. */
export function tidy(c) {
  const d = clone(base), s = c && typeof c === 'object' ? c : {};
  const out = clone(d);
  for (const k of ['fl', 'fr', 'bl', 'br']) { out.drive[k] = name(s.drive && s.drive[k], d.drive[k]); out.mirror[k] = s.mirror && typeof s.mirror[k] === 'boolean' ? s.mirror[k] : d.mirror[k]; }
  out.launcher = name(s.launcher, d.launcher); out.intake = name(s.intake, d.intake); out.imu = name(s.imu, d.imu); out.webcam = name(s.webcam, d.webcam);
  const kind = s.feeder && FEEDERS[s.feeder.kind] ? s.feeder.kind : d.feeder.kind, fn = (s.feeder && s.feeder.names) || [];
  out.feeder = kind === 'servo' ? { kind, names: [name(fn[0], 'feeder')] } : { kind, names: [name(fn[0], 'left_feeder'), name(fn[1], 'right_feeder')] };
  out.odo = { kind: s.odo && ODO[s.odo.kind] ? s.odo.kind : 'none', name: name(s.odo && s.odo.name, s.odo && s.odo.kind === 'otos' ? 'sensor_otos' : 'pinpoint') };
  out.lib = LIBS[s.lib] ? s.lib : 'sdk';
  return out;
}
/** Two devices cannot share a name. Returns the names used twice. */
export function clashes(c) {
  const all = [c.drive.fl, c.drive.fr, c.drive.bl, c.drive.br, c.launcher, c.intake, ...c.feeder.names, c.imu, c.webcam];
  if (c.odo.kind !== 'none') all.push(c.odo.name);
  return [...new Set(all.filter((n, i) => all.indexOf(n) !== i))];
}
export function loadConfig() { try { return tidy(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return tidy(null); } }
export function saveConfig(c) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { /* private mode: the setup lasts for this visit */ } }
export const preset = (id) => tidy(clone((PRESETS[id] || PRESETS.sdk).cfg));

/** Where the robot is, in the two field frames the path libraries use. Inches and degrees. */
export function fieldPose({ x, z, th }) {
  const deg = (((((th - Math.PI / 2) * 180) / Math.PI) % 360) + 540) % 360 - 180;
  const r = (v) => Math.round(v * 10) / 10;
  return { rr: { x: r(x / IN), y: r(-z / IN), h: r(deg) }, pedro: { x: r(x / IN + 72), y: r(-z / IN + 72), h: r(deg) } };
}
