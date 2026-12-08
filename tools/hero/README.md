# The intro film

The cinematic intro at the top of the site is rendered in Blender (Cycles) from the real robot model and graded with a small Python compositor.

## Files

- `make_blend.py` builds `robot.blend` from the model files the site already serves.
- `intro.py` is the scene: the bay, the LED bars, the neon KC sign, the smoke, nine camera shots, the charge and the blackout. 304 frames, 24 a second.
- `grade.py` turns one rendered frame into a finished frame (electricity, bloom, grade, 2.39:1 bars). `film.py` does every frame and encodes the film.
- `kc-outline.json` is the outline of the KC mark, traced from `public/hub/play/kc-mark.png`. `InterDisplay-BlackItalic.otf` is the Inter typeface (SIL Open Font License).

## Run

Needs Python with `bpy` (or Blender itself), `numpy`, `opencv-python`, and `ffmpeg`. Set `HERO_WORK` to a scratch folder with a few GB free.

```
python make_blend.py
HERO_DEVICE=GPU SKIP=1 python intro.py still 1920 1080 96 0 1 2 ... 303      # add an s (228s) for frames 228 to 289: they need the surge pass
python film.py 0 303 intro.mp4
```

`intro.py still` writes `still_base_###.exr`, `still_mask_###.exr` and `still_meta_###.json` per frame into `HERO_WORK/frames3`. With `SKIP=1` a frame that already has its meta file is skipped, so a stopped run can be started again.
