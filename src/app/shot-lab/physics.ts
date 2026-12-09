// Field and launcher measurements from stokkangri's Pollen Shot simulator.
// Coordinates are in inches: x runs from the wall toward the hive, y across the field, z up.
export const hive = { x: 52.7, y: 59.25, lip: 53.5, rise: 12.12, run: 7, width: 20, depth: 10.2, drop: 6 };
export const radius = 1.4;
export const robotDepth = 452 / 25.4;
export const defaults = {
  angle: 59, drive: 0, side: 59.25, linked: true, ticks: 1600, calibration: 250,
  power: 0.75, pulse: 0.40, speed: 250, speedSpread: 15, angleSpread: 1.5, width: 6, flex: 0, drag: false,
};
export type Settings = typeof defaults;
export type Point = { x: number; y: number; z: number };
export type Outcome = 'caught' | 'short' | 'high' | 'rim' | 'roof';
export const names: Record<Outcome, string> = {
  caught: 'In the hive', short: 'Below the lip', high: 'Over the hive', rim: 'Clipped the rim', roof: 'Hit the roof',
};
export const advice: Record<Outcome, string> = {
  caught: 'Try a batch to see how often this setup scores.',
  short: 'Try a steeper angle or a little more wheel speed.',
  high: 'Try less wheel speed to bring the arc down.',
  rim: 'Center the robot on the opening or aim deeper into the cell.',
  roof: 'Try a slower shot so the ball settles inside the cell.',
};
export function launch(s: Settings) {
  // Measured tangent and radial angles along the exit plate on the 96 mm wheel.
  const plate = [[47.2,-42.6],[52.4,-33.2],[56.7,-24],[60.2,-15.1],[63,-6.7],[65.1,0.8],[67,7.4],[67.9,13.7]];
  let polar = plate[plate.length - 1][1];
  for (let i = 1; i < plate.length; i++) {
    if (s.angle <= plate[i][0]) {
      const [t, a] = plate[i - 1], [u, b] = plate[i];
      polar = a + (b-a) * (s.angle-t) / (u-t);
      break;
    }
  }
  const theta = polar * Math.PI / 180;
  const feed = s.power / 0.75 * s.pulse / 0.4;
  const speed = s.linked ? s.calibration * s.ticks / 1600 * (1 - 0.08 * Math.min(2, feed)) : s.speed;
  const spread = s.linked ? Math.max(5, s.calibration / 32 * (1 + Math.max(0, feed - 1) / 2)) : s.speedSpread;
  return { x: s.drive + 300/25.4 + (48/25.4 + radius)*Math.cos(theta), y: s.side,
    z: 175.2/25.4 + (48/25.4 + radius)*Math.sin(theta), speed, spread, feed };
}

export interface Flight {
  points: Point[];
  outcome: Outcome;
  peak: number;
  seconds: number;
  entry: number | null;
  planeHeight: number | null;
  falling: boolean;
  room: number;
}
// In the inclined cell's own coordinates, u runs from the low lip to the peak
// and d from the opening to the back. Intersect the flight with those four planes.
function cell(p: Point) {
  const x = p.x - hive.x, z = p.z - hive.lip;
  const det = hive.run * hive.drop + hive.rise * hive.depth;
  return { u: (hive.drop*x + hive.depth*z)/det, d: (hive.rise*x - hive.run*z)/det };
}
function mouthRoom(u: number) {
  const height = 14, half = hive.width/2, taper = height * 0.45;
  if (u*height < radius) return 0;
  return Math.max(0,Math.min(half-radius,(half*(1-u)*height - radius*Math.hypot(half,taper))/taper));
}
export function laneResult(f: Flight, center: number, width: number): Outcome {
  if (f.entry !== null && Math.abs(center-hive.y)+width/2 > f.room) return 'rim';
  return f.outcome;
}
export function trace(s: Settings, speed = launch(s).speed, angle = s.angle, y = s.side): Flight {
  const origin = launch(s), theta = angle * Math.PI/180;
  let p: Point = { x: origin.x, y, z: origin.z };
  let vx = speed*Math.cos(theta), vz = speed*Math.sin(theta);
  let peak = p.z, entered = false, entry: number | null = null;
  let planeHeight: number | null = null, falling = false, room = 0;
  const dt = 0.004, points = [p];
  let previousCell = cell(p), outcome: Outcome = 'short', seconds = 0;
  for (let step = 1; step <= 800; step++) {
    const drag = s.drag ? 0.004*Math.hypot(vx,vz) : 0;
    const midX = vx - drag*vx*dt/2, midZ = vz - (386.09+drag*vz)*dt/2;
    const midDrag = s.drag ? 0.004*Math.hypot(midX,midZ) : 0;
    vx -= midDrag*midX*dt;
    vz -= (386.09+midDrag*midZ)*dt;
    const next = { x: p.x + vx*dt, y, z: p.z + vz*dt };
    const c = cell(next);
    let stop: number | null = null;
    if (!entered && (previousCell.d <= 0) !== (c.d <= 0)) {
      const t = -previousCell.d/(c.d-previousCell.d);
      const u = previousCell.u + t*(c.u-previousCell.u);
      const height = p.z + t*(next.z-p.z);
      if (planeHeight === null && u >= -3 && u <= 3) planeHeight = height;
      const wasInside = previousCell.d >= 0 && previousCell.d <= 1 && previousCell.u >= 0 && previousCell.u <= 1;
      if (!wasInside && u >= 0 && u <= 1) {
        entry = height;
        falling = vz < 0;
        room = mouthRoom(u);
        if (room > 0 && Math.abs(y-hive.y) <= room) entered = true;
        else { outcome = 'rim'; stop = t; }
      }
    }
    if (entered) {
      const events: [number, Outcome][] = [];
      if (c.u < 0) events.push([-previousCell.u/(c.u-previousCell.u), 'caught']);
      if (c.u > 1) events.push([(1-previousCell.u)/(c.u-previousCell.u), 'roof']);
      if (c.d >= 1) events.push([(1-previousCell.d)/(c.d-previousCell.d), 'caught']);
      if (previousCell.d > 0 && c.d <= 0) events.push([-previousCell.d/(c.d-previousCell.d), 'roof']);
      if (events.length) [stop,outcome] = events.sort((a,b) => a[0]-b[0])[0];
    }
    if (stop === null && next.z <= 0) {
      stop = p.z/(p.z-next.z);
      outcome = p.x < hive.x || peak < hive.lip ? 'short' : outcome;
    }
    if (entry === null && next.x >= hive.x && p.x < hive.x) {
      const lipHeight = p.z + (next.z-p.z)*(hive.x-p.x)/(next.x-p.x);
      outcome = lipHeight > hive.lip ? 'high' : 'short';
    }
    const fraction = stop ?? 1;
    p = { x: p.x + (next.x-p.x)*fraction, y, z: p.z+(next.z-p.z)*fraction };
    peak = Math.max(peak,p.z);
    seconds = (step-1+fraction)*dt;
    points.push(p);
    if (stop !== null || p.x > hive.x+40) break;
    previousCell = c;
  }
  return { points, outcome, peak, seconds, entry, planeHeight, falling, room };
}
export function sample(s: Settings) {
  const l = launch(s);
  const vary = (extent: number) => (Math.random()*2-1)*extent;
  return trace(s, Math.max(20,l.speed+vary(l.spread)), s.angle+vary(s.angleSpread), s.side+vary(s.width/2));
}
