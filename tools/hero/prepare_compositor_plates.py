"""Crop two linear production EXRs to the same inspection camera framing."""
import os
from pathlib import Path

os.environ.setdefault('OPENCV_IO_ENABLE_OPENEXR', '1')
import cv2

root = Path(os.environ['HERO_WORK'])
dest = root / 'out/breakdown/compositor/plates'
dest.mkdir(exist_ok=True, parents=True)
inputs = {
    'Garage plate': Path(os.environ.get('HERO_FRAMES', root/'frames3')) / 'still_base_225.exr',
    'Electric arcs': Path(os.environ['HERO_ARCS']) / 'arc_225.exr',
}
for label, path in inputs.items():
    data = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
    if data is None or data.shape[:2] != (1080,1920):
        raise ValueError(f'Expected a 1080p production pass at {path}')
    crop = cv2.resize(data[255:881,160:1760,:3], (1104,432), interpolation=cv2.INTER_AREA)
    if not cv2.imwrite(str(dest/f'{label}.exr'), crop, [cv2.IMWRITE_EXR_TYPE, cv2.IMWRITE_EXR_TYPE_HALF]):
        raise OSError(label)
