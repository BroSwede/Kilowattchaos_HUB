"""Make the shareable breakdown from native Blender window captures and the final film PNGs."""
import os
from pathlib import Path
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont


def font(size, bold=False):
    for name in (("segoeuib.ttf", "DejaVuSans-Bold.ttf") if bold else ("segoeui.ttf","DejaVuSans.ttf")):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size=size)


def caption(canvas, title, detail):
    draw = ImageDraw.Draw(canvas)
    draw.rectangle((0,860,1440,960), fill="#1a1d1c")
    draw.rectangle((0,860,1440,861), fill="#414845")
    draw.rounded_rectangle((26,878,30,939), radius=2, fill="#e8f542")
    draw.text((47,870), title, font=font(31,True), fill="#f0f1eb")
    draw.text((48,919), detail, font=font(21), fill="#c2c7bf")
    draw.text((1410,880), "Kilowatt Chaos  /  FTC 37690", font=font(22), fill="#c2c7bf", anchor="ra")

def insert_sparks(encoder, canvas, directory, breakdown):
    chapters = {
        0: ("Spark paths on the chassis", "The blue curves follow the film’s 3D spark paths. Each arc leaves the metal and bends back to a contact."),
        62: ("Peak charge", "The timeline pauses at frame 289. Watch the gap between the sparks and the metal as the view turns."),
        88: ("Isolated spark pass", "Blender’s Image Editor shows the light from those arcs before it is added to the garage render."),
        128: ("Compositing the sparks", "This node study combines two production passes. Watch the Spark strength factor and the live preview above it."),
        192: ("Python inside Blender", "The 3D viewport runs the air_arcs.py function shown beside it. Its curve height grows as the chassis charges."),
    }
    for i in range(256):
        if i in chapters:
            caption(canvas, *chapters[i])
        if i < 128:
            path = directory / f's_{i:04}.png'
        elif i < 192:
            path = breakdown / 'compositor' / f'node_{i-128:04}.png'
        else:
            path = breakdown / 'python' / f'py_{i-192:04}.png'
        with Image.open(path) as source:
            if source.size != (1440, 860):
                raise ValueError(f"Unexpected Blender window size in {path}: {source.size}")
            canvas.paste(source, (0, 0))
        rgb = canvas.tobytes()
        for _ in range(2):
            encoder.stdin.write(rgb)


def main():
    captures, film, destination = map(Path, sys.argv[1:4])
    stages = [
        ("Blender viewport", "The StarterBot and the club-built parts in solid shading."),
        ("Feeder rig", "One pivot turns the feeder wheels together. Watch its X rotation on the right."),
        ("Camera and lights", "The selected camera moves through the garage lighting rig as the timeline advances."),
        ("The whole garage", "The backdrop, haze volume, overhead grid, neon sign and robot share one Blender scene."),
        ("Lighting the set", "The key light faces the robot. The overhead spot and two rear rim lights shape its outline."),
        ("Overhead layout", "Floor bars and their cable runs frame the robot. The selected camera follows its original animation."),
        ("Garage under production lighting", "A wide Cycles render shows how the blue and amber lights meet around the robot."),
        ("The original camera edit in clay", "All nine shots at their original timing, with neutral gray surfaces from Blender Workbench."),
        ("Finished shot", "The same assembly with its materials, lighting and animated sparks."),
    ]
    destination.parent.mkdir(exist_ok=True,parents=True)
    temp = destination.with_suffix(".tmp.mp4")
    args = ["ffmpeg","-nostdin","-hide_banner","-loglevel","error","-y","-f","rawvideo",
            "-pix_fmt","rgb24","-s","1440x960","-r","24","-i","-","-an","-c:v","libx264",
            "-threads","4","-crf","17","-pix_fmt","yuv420p","-movflags","+faststart",str(temp)]
    film_start = 218
    native_frames = 310
    clay_start = native_frames + 1
    finished_start = clay_start + 304
    spark_directory = Path(os.environ.get('BREAKDOWN_SPARKS', captures.parent / 'sparks'))
    with subprocess.Popen(args,stdin=subprocess.PIPE) as encoder:
        last_stage = None
        canvas = Image.new("RGB",(1440,960))
        try:
            for frame in range(finished_start + 72):
                if frame == 102:
                    insert_sparks(encoder, canvas, spark_directory, captures.parent)
                stage = sum(frame >= boundary for boundary in (48, 102, 150, 210, 266, native_frames, clay_start, finished_start))
                if stage != last_stage:
                    caption(canvas, *stages[stage])
                    last_stage = stage
                if frame < native_frames:
                    path = captures / f"b_{frame:04}.png"
                    with Image.open(path) as source:
                        if source.size != (1440,860): raise ValueError(f"Unexpected viewport size in {path}")
                        canvas.paste(source,(0,0))
                    repeats = 2
                elif frame == native_frames:
                    with Image.open(captures.parent / "wide-garage.png") as source:
                        canvas.paste(source,(0,0))
                    repeats = 60
                else:
                    clay = frame < finished_start
                    path = (captures.parent / "clay-hero" / f"clay_{frame-clay_start:04}.png" if clay
                            else film / f"c_{film_start + frame - finished_start:04}.png")
                    with Image.open(path) as source:
                        canvas.paste(source.resize((1440,810),Image.Resampling.LANCZOS),(0,25))
                    draw=ImageDraw.Draw(canvas)
                    margin=25+(104 if clay else 0)
                    draw.rectangle((0,0,1439,margin-1), fill="#000000")
                    draw.rectangle((0,860-margin,1439,859),fill="#000000")
                    repeats = 1
                rgb = canvas.tobytes()
                for _ in range(repeats): encoder.stdin.write(rgb)
        finally:
            encoder.stdin.close()
        if encoder.wait(): raise RuntimeError("Breakdown encoding failed")
    os.replace(temp,destination)


if __name__ == "__main__":
    main()
