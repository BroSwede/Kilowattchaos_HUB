"""Timing and compositing for the robot’s three-dimensional electrical discharge."""
import os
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


def electricity(directory, meta, frame):
    if not strength(meta['shot'], meta['u'], frame, meta['T0']):
        return None
    # The depth-tested 3D filaments are already in scene-linear RGB.
    return exr(os.path.join(directory, f'arc_{frame:03d}.exr'))
