"""Timing and compositing for the robot’s three-dimensional electrical discharge."""
import os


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


def electricity(directory, meta, frame):
    from lib import exr
    import cv2
    import numpy as np

    if not strength(meta['shot'], meta['u'], frame, meta['T0']):
        return None
    arcs = exr(os.path.join(os.environ.get('HERO_ARCS',directory), f'arc_{frame:03d}.exr'))
    if frame >= meta['T0']:
        return arcs  # Two brief aftershocks following the blackout.

    # Run a single charge envelope through all camera cuts. Keep the luminous
    # core in its depth-tested position and spread only the optical glow.
    start = meta['T0'] - 126
    t = max(0., min(1., (frame - start) / 125.))
    ramp = t * t * (3. - 2. * t)
    gain = 1. + 2.8 * ramp + 1.4 * t ** 5
    if ramp == 0.:
        return arcs
    height, width = arcs.shape[:2]
    small = cv2.resize(arcs, (max(1, width//3), max(1, height//3)), interpolation=cv2.INTER_AREA)
    sigma = max(.5, (2. + 3. * ramp) * width / 1920. / 3.)
    near = cv2.GaussianBlur(small, (0, 0), sigma)
    far = cv2.GaussianBlur(small, (0, 0), 3.4 * sigma)
    halo = cv2.resize(.80 * near + .32 * far, (width, height), interpolation=cv2.INTER_LINEAR)
    return gain * (arcs + ramp * halo * np.array([.23, .60, 1.], np.float32))
