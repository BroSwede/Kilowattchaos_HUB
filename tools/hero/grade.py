# The grade for the intro film: one rendered frame in, one finished frame out.
# Reads WORK/frames3/still_{base,mask,surge}_###.exr and still_meta_###.json (WORK = $HERO_WORK, default /tmp/hero).
#   python3 grade.py <frame> [frame ...]      writes WORK/out/v3_<n>_<shot>_<frame>.png and v3_sheet.jpg (stills)
# For the film use film.py, which sets VIDEO=1 (no screen-fixed mist) and one black point for every frame.
import sys, os, json
os.environ.setdefault('OPENCV_IO_ENABLE_OPENEXR', '1')      # must be set before OpenCV is first imported
import cv2, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import exr, agx
from surface_current import electricity
WORK = os.environ.get('HERO_WORK', '/tmp/hero'); D = os.environ.get('HERO_FRAMES', os.path.join(WORK, 'frames3')); OUTD = os.path.join(WORK, 'out'); os.makedirs(OUTD, exist_ok=True)
EXPO = {'far': -0.1, 'rear': -0.1, 'feeder': 0.25, 'side': 0.25, 'plate': -0.35, 'low': -0.2, 'hero': -0.15, 'rise': -0.25, 'title': -0.25}
WIDE = ('far', 'low', 'hero', 'rise', 'title')

def blur_big(a, s, k=4):
    small = cv2.resize(a, (max(1, a.shape[1] // k), max(1, a.shape[0] // k)), interpolation=cv2.INTER_AREA)
    return cv2.resize(cv2.GaussianBlur(small, (0, 0), max(0.3, s / k)), (a.shape[1], a.shape[0]), interpolation=cv2.INTER_LINEAR)
def fbm(h, w, beta, seed):
    r = np.random.default_rng(seed); f = np.fft.fftfreq(h)[:, None] ** 2 + np.fft.fftfreq(w)[None, :] ** 2; f[0, 0] = 1
    a = np.fft.ifft2(np.fft.fft2(r.normal(size=(h, w))) / f ** (beta / 2)).real
    a = (a - a.min()) / (a.max() - a.min()); return a.astype(np.float32)
def still(i):
    L = exr(f'{D}/still_base_{i:03d}.exr'); H, W = L.shape[:2]; S = W / 1280
    m = json.load(open(f'{D}/still_meta_{i:03d}.json')); shot = m['shot']
    mask = np.clip(cv2.GaussianBlur(exr(f'{D}/still_mask_{i:03d}.exr', True)[..., 3], (0, 0), 1.2), 0, 1)
    sp = f'{D}/still_surge_{i:03d}.exr'
    if os.path.exists(sp): L = L + exr(sp) * (0.9 if i < m.get('T0', 10 ** 6) else 0.0)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    if shot in WIDE and not os.environ.get('VIDEO'):                                      # thin mist lying on the floor, thinner still across the robot
        (ax, ay, _), (bx, by, _) = m['floor']; hy = ay + (by - ay) * (xx - ax) / (bx - ax + 1e-6)
        dy = (yy - hy) / H
        band = np.exp(-(np.clip(-dy, 0, None) / 0.07) ** 1.4) * (dy < 0) + np.exp(-(np.clip(dy, 0, None) / 0.3) ** 1.2) * (dy >= 0)
        dens = band * (0.25 + 0.75 * cv2.resize(fbm(180, 320, 2.6, 7), (W, H))) * (0.5 + 0.5 * cv2.resize(fbm(90, 160, 3.0, 9), (W, H)))
        db = (0.3 * dens * (1 - 0.78 * mask))[..., None]
        light = blur_big(np.clip(L, 0, 6), 60 * S, 8) * 1.5 + blur_big(np.clip(L, 0, 3), 180 * S, 8) * 0.6
        L = L * (1 - 0.5 * db) + db * light
    Lb = exr(f"{D}/still_base_{int(os.environ['BP_FROM']):03d}.exr") if os.environ.get('BP_FROM') else L
    bp = np.percentile(Lb.reshape(-1, 3), 4, axis=0).astype(np.float32)
    if os.environ.get('BP_FIXED'): bp = np.array([float(v) for v in os.environ['BP_FIXED'].split(',')], np.float32); L = np.clip(L - 0.7 * bp, 0, None)      # set the black point: take the even veil out, keep the smoke
    el = electricity(D, m, i)
    if el is not None: L = L + el
    hi = np.clip(L - 1.0, 0, 10)
    L = L + blur_big(hi, 6 * S) * 0.11 + blur_big(hi, 30 * S, 8) * 0.09 + blur_big(hi, 110 * S, 8) * 0.04
    streak = cv2.resize(cv2.GaussianBlur(cv2.resize(hi, (W // 8, H // 2), interpolation=cv2.INTER_AREA), (0, 0), 34 * S / 8, sigmaY=0.7), (W, H), interpolation=cv2.INTER_LINEAR)
    L = L + streak * np.array([0.02, 0.04, 0.075], np.float32)
    hot = np.clip(L - 3.0, 0, 12)                                                                              # anamorphic flare: long thin blue lines off the brightest sources
    long_ = cv2.resize(cv2.GaussianBlur(cv2.resize(hot, (W // 8, H), interpolation=cv2.INTER_AREA), (0, 0), 150 * S / 8, sigmaY=0.6), (W, H), interpolation=cv2.INTER_LINEAR)
    L = L + long_.max(axis=2, keepdims=True) * np.array([0.006, 0.02, 0.05], np.float32)
    L = L + blur_big(np.clip(L - 2.5, 0, 6), 9 * S)[..., :1] * np.array([0.05, 0.012, 0.004], np.float32)      # halation
    out = np.nan_to_num(agx(L, contrast=1.55, sat=1.28, exposure=EXPO.get(shot, 0.0)))
    out = np.clip((out - 0.018) / (1 - 0.018), 0, 1)                                                           # blacks go to black
    lum = (out @ np.array([0.2126, 0.7152, 0.0722], np.float32))[..., None]
    out = out + (1 - lum) ** 3 * np.array([-0.006, 0.004, 0.012], np.float32) + lum ** 2 * np.array([0.012, 0.004, -0.012], np.float32)
    for c, k in ((0, 1.001), (2, 0.999)):                                                                    # a little colour fringing toward the edges, like real glass
        out[..., c] = cv2.warpAffine(np.ascontiguousarray(out[..., c]), np.float32([[k, 0, (1 - k) * W / 2], [0, k, (1 - k) * H / 2]]), (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    r2 = np.sqrt(((xx - W / 2) / (W / 2)) ** 2 + ((yy - H / 2) / (H / 2)) ** 2)
    out = out * (1 - 0.5 * np.clip(r2 - 0.4, 0, 1) ** 1.6)[..., None]
    out = out + np.random.default_rng(i).normal(0, 0.008, out.shape).astype(np.float32) * (0.4 + 0.6 * (1 - lum))
    bar = int(round((H - W / 2.39) / 2)); out[:bar] = 0; out[H - bar:] = 0
    return (np.clip(out, 0, 1) * 255).astype(np.uint8)[..., ::-1], shot

if __name__ == '__main__':
    outs = []
    for n, a in enumerate(sys.argv[1:]):
        o, shot = still(int(a)); cv2.imwrite(f'{OUTD}/v3_{n + 1:02d}_{shot}_{int(a):03d}.png', o)
        outs.append(cv2.resize(o, (640, 360), interpolation=cv2.INTER_AREA))
    while len(outs) % 3: outs.append(np.zeros_like(outs[0]))
    cv2.imwrite(f'{OUTD}/v3_sheet.jpg', np.vstack([np.hstack(outs[k:k + 3]) for k in range(0, len(outs), 3)]), [cv2.IMWRITE_JPEG_QUALITY, 90])
