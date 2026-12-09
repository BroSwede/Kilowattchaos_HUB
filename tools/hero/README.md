# The intro film

The cinematic intro at the top of the site is rendered in Blender (Cycles) from the real robot model and graded with a small Python compositor.

## Files

- `make_blend.py` builds `robot.blend` from the model files the site already serves.
- `intro.py` is the scene: the bay, the LED bars, the neon KC sign, the smoke, nine camera shots, the charge and the blackout. 304 frames, 24 a second.
- `grade.py` turns one rendered frame into a finished frame (electricity, bloom, grade, 2.39:1 bars). `film.py` does every frame and encodes the film.
- `kc-outline.json` is the outline of the KC mark, traced from `public/hub/play/kc-mark.png`. `InterDisplay-BlackItalic.otf` is the Inter typeface (SIL Open Font License).

## Run

Needs Python with `bpy` (or Blender itself), `numpy`, `opencv-python`, and `ffmpeg`. The surface pass also uses `moderngl` with an OpenGL 3.3 context. Set `HERO_WORK` to a scratch folder with a few GB free.

```
python make_blend.py
HERO_DEVICE=GPU SKIP=1 python intro.py still 1920 1080 96 0 1 2 ... 303      # add an s (228s) for frames 228 to 289: they need the surge pass
HERO_DEVICE=GPU python intro.py surface 1920 1080 1
python film.py 0 303 intro.mp4
```

`intro.py still` writes `still_base_###.exr`, `still_mask_###.exr` and `still_meta_###.json` per frame into `HERO_WORK/frames3`. With `SKIP=1` a frame that already has its meta file is skipped, so a stopped run can be started again.

The feeder insert occupies frames 72â€“95. Its camera focuses on a 48 mm Gecko wheel, and the short shutter and grazing light reveal the rotating treads. To render an insert separately, set `HERO_FRAMES` to a new directory for both the render and grade commands.

`intro.py surface` samples contact points on the chassis with Blender ray casts. Animated 3D filaments bridge nearby contacts, bow outward and return to the robot. Additional contacts, taller arcs and optical bloom build up before the blackout. The spark pass uses the original camera and a depth buffer from the full CAD mesh so parts in front hide the filaments. It saves scene-linear RGB to `arc_###.exr` for the compositor. Pass frame numbers after the sample count to render a selection.

## Behind the scenes

Run the same scene with `intro.py breakdown 1920 1080 1` to save the animated Blender project under `HERO_WORK/out/breakdown`. Open it in a Blender window sized 1440 × 860 and run `capture_breakdown.py` with `BREAKDOWN_FRAMES` pointing to the capture directory. It records the solid viewport, feeder pivot, camera, complete garage and lighting rig from the .blend file. Run Blender with the same project and `-P render_clay.py` to render the complete 304-frame Workbench cut into `BREAKDOWN_CLAY` (the `clay-hero` sibling of the capture folder). Run `python render_garage.py <scene.blend> <wide-garage.png>` to save the wide lit view beside those folders. To assemble the footage with the final graded frames, run:

```
python encode_breakdown.py <capture-directory> <graded-frame-directory> blender-breakdown.mp4
```

Before encoding, open the same rig in a 1440 × 860 Blender window with `-P capture_sparks.py`. Set `HERO_WORK` to the project folder, `HERO_ARCS` to the final EXR spark-pass directory, and `HERO_FRAMES` if the original frame metadata is outside `HERO_WORK/frames3`. The script reconstructs the production discharge paths for viewport inspection, then opens the original EXRs in Blender’s Image Editor. It saves the window captures in `out/breakdown/sparks` by default.

For the Python view, repeat the native capture with `BREAKDOWN_PYTHON_VIEW=1` and `BREAKDOWN_SPARKS` set to `out/breakdown/python`. Restore the regular spark directory before encoding. This shot displays the production source alongside its geometry.

Run `prepare_compositor_plates.py` with the same hero environment to crop the linear frame-225 plate and arc pass. Open a new, saved default Blender scene at 1440 × 860 and run `capture_compositor.py`. It creates a separate compositor study, renders each keyed strength setting, and saves a packed project and native window captures under `out/breakdown/compositor`. The finishing grade for the released hero is in `grade.py`.

The spark chapter begins 8.5 seconds into the breakdown and runs for 512 frames at 24 fps. To export it for team chat, use:

```
ffmpeg -ss 8.5 -i blender-breakdown.mp4 -frames:v 512 -an -c:v libx264 -crf 16 -pix_fmt yuv420p -movflags +faststart blender-sparks.mp4
```
