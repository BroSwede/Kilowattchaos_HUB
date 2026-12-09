"""Light emitted on the visible CAD surfaces, evaluated in each assembly's rest pose."""
import os
import numpy as np
from lib import exr


def strength(shot, u, frame, blackout):
    if shot == 'low' and u > .6:
        return .65 * min(1., (u - .6) / .22)
    if shot == 'hero':
        return .72 + .58 * u
    if shot == 'rise':
        return 1.3 + .45 * u
    if shot == 'title':
        if frame < blackout:
            return 1.75 + .85 * max(0., 1 - (blackout - frame) / 14)
        return {2: .42, 4: .22}.get(frame - blackout, 0.)
    return 0.


def kink(t, knots, seed):
    # Periodic piecewise-linear noise keeps a channel fixed at the azimuth seam.
    values = np.random.default_rng(seed).uniform(-1, 1, knots).astype(np.float32)
    index = np.floor(t * knots).astype(np.int32)
    f = t * knots - index
    return (values[index % knots] * (1 - f) + values[(index + 1) % knots] * f).astype(np.float32)


def electricity(directory, meta, frame):
    power = strength(meta['shot'], meta['u'], frame, meta['T0'])
    if power == 0:
        return None
    p = exr(os.path.join(directory, f'surface_{frame:03d}.exr'), alpha=True)
    # Black RGB is the team lettering, which occludes the charged plate underneath.
    hit = (p[..., 3] > .95) & (p[..., 2] > .45)
    x, y, z = (p[hit, :3] - .5).T
    az = np.arctan2(y, x) / (2 * np.pi)
    radius = np.hypot(x, y)
    t = (frame - 164) / 24.
    core = np.zeros_like(x)
    spill = np.zeros_like(x)

    def illuminate(distance, width, energy):
        # The wider blue penumbra lights adjacent points on the same physical surface.
        d = distance / width
        np.maximum(core, np.exp(-.5*d*d) * energy, out=core)
        np.maximum(spill, np.exp(-.5*(d/4.2)**2) * energy, out=spill)

    # Braided channels climb the chassis. Height and radius both enter the field,
    # letting the same filament turn a corner from a side panel onto a sloped face.
    for lane, (base, phase, slope) in enumerate(((.098, .19, .70), (.172, .57, -.58), (.223, .88, .82))):
        if lane == 2 and frame < 202:
            continue
        seed = 170 + lane * 7
        s = az + .14 * (radius - .19) + phase
        curve = (base + .055 * np.sin(2*np.pi*s) + .025 * np.sin(4*np.pi*s + phase)
                 + .026*kink(s, 14, seed) + .012*kink(s, 43, seed+1) + .004*kink(s, 110, seed+2))
        d = z + slope*(radius - .19) - curve
        # A bright short front moves into fresh metal and trails a longer afterglow.
        trail = (t*(.74 + .07*lane) - (2*s if lane != 1 else -2*s) + phase) % 1
        tip = np.minimum(trail, 1-trail)
        pulse = .18 + .84*np.exp(-trail/.24) + .9*np.exp(-.5*(tip/.07)**2)
        ramp = min(1., max(0., (frame-202)/9)) if lane == 2 else 1.
        energy = pulse * ramp
        width = .00125 + .00065 * np.exp(-trail/.20)
        illuminate(d, width, energy)

        # Each side discharge shares a root with its parent, tapers, then dies away.
        branch = (s*7 + phase) % 1
        taper = np.clip(1-branch/.68, 0, 1)
        direction = np.where(np.floor(s*7 + phase).astype(int) % 2 == 0, 1, -1)
        split = direction*branch*(.067 + .012*kink(s, 65, seed+3))
        illuminate(d - split, width*(.42 + .33*taper), energy*taper*.86)

    out = np.zeros(p.shape[:2]+(3,), np.float32)
    out[hit] = power * (core[:, None]*np.array([9., 18., 35.], np.float32)
                        + spill[:, None]*np.array([.035, .82, 4.2], np.float32))
    return out
