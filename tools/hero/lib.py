import os
os.environ.setdefault('OPENCV_IO_ENABLE_OPENEXR', '1')
import numpy as np, cv2
def _exr_openexr(path):
    """Fallback reader for when this OpenCV build has no OpenEXR: the OpenEXR Python module (pip install OpenEXR)."""
    import OpenEXR, Imath
    f = OpenEXR.InputFile(path); hd = f.header(); dw = hd['dataWindow']; w, h = dw.max.x - dw.min.x + 1, dw.max.y - dw.min.y + 1
    names = list(hd['channels'].keys()); pt = Imath.PixelType(Imath.PixelType.FLOAT)
    def ch(c):
        n = c if c in names else next((k for k in names if k.endswith('.' + c)), None)
        return None if n is None else np.frombuffer(f.channel(n, pt), dtype=np.float32).reshape(h, w)
    planes = [ch(c) for c in 'RGBA']
    if planes[3] is None: planes[3] = np.ones((h, w), np.float32)
    return np.stack(planes, axis=-1)
def exr(path, alpha=False):
    """A render pass as float32 RGB (or RGBA), linear."""
    a = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    if a is not None:
        a = a.astype(np.float32)
        if a.ndim == 2: a = np.stack([a] * 3, axis=-1)
        al = a[..., 3:4] if a.shape[2] > 3 else np.ones_like(a[..., :1])
        a = np.concatenate([a[..., 2::-1], al], axis=-1)
    else:
        a = _exr_openexr(path)
    return np.ascontiguousarray(a if alpha else a[..., :3])
# AgX (Troy Sobotka), compact fit by Benjamin Wrensch. Input: linear Rec.709. Output: display-encoded 0..1.
_M = np.array([[0.842479062253094, 0.0784335999999992, 0.0792237451477643], [0.0423282422610123, 0.878468636469772, 0.0791661274605434], [0.0423756549057051, 0.0784336, 0.879142973793104]], np.float32)
_MI = np.linalg.inv(_M).astype(np.float32)
def agx(lin, contrast=1.25, sat=1.12, exposure=0.0):
    v = np.maximum(lin * (2.0 ** exposure), 1e-10) @ _M.T
    v = np.clip(np.log2(np.maximum(v, 1e-10)), -12.47393, 4.026069)
    x = (v + 12.47393) / (4.026069 + 12.47393)
    x2 = x * x; x4 = x2 * x2
    v = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232
    luma = (v @ np.array([0.2126, 0.7152, 0.0722], np.float32))[..., None]
    v = np.power(np.maximum(v, 0), contrast)
    v = luma ** contrast + sat * (v - luma ** contrast)
    v = v @ _MI.T
    return np.clip(v, 0, 1)
