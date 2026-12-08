// Ported from the BIOBUZZ Digital Twin (MIT, camels-hump-coders) via Eric's BioBuzzXR project.
export const IN = 0.0254;
export const inToM = (v) => v * IN;
export const mToIn = (v) => v / IN;
export const deg = (d) => (d * Math.PI) / 180;
export const rad2deg = (r) => (r * 180) / Math.PI;
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrapAngle = (a) => {
    let r = a % (2 * Math.PI);
    if (r > Math.PI)
        r -= 2 * Math.PI;
    if (r < -Math.PI)
        r += 2 * Math.PI;
    return r;
};
