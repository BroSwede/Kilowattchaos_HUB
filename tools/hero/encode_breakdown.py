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


def main():
    captures, film, destination = map(Path, sys.argv[1:4])
    stages = [
        ("Blender viewport", "The StarterBot and the club-built parts in solid shading."),
        ("Feeder rig", "One pivot turns the feeder wheels together. Watch its X rotation on the right."),
        ("Camera and lights", "The selected camera moves through the garage lighting rig as the timeline advances."),
        ("Finished shot", "The same assembly with its materials, lighting and animated sparks."),
    ]
    destination.parent.mkdir(exist_ok=True,parents=True)
    temp = destination.with_suffix(".tmp.mp4")
    args = ["ffmpeg","-nostdin","-hide_banner","-loglevel","error","-y","-f","rawvideo",
            "-pix_fmt","rgb24","-s","1440x960","-r","24","-i","-","-an","-c:v","libx264",
            "-threads","4","-crf","17","-pix_fmt","yuv420p","-movflags","+faststart",str(temp)]
    film_start = 178
    with subprocess.Popen(args,stdin=subprocess.PIPE) as encoder:
        last_stage = None
        canvas = Image.new("RGB",(1440,960))
        try:
            for frame in range(150 + 72):
                stage = 0 if frame < 48 else 1 if frame < 102 else 2 if frame < 150 else 3
                if stage != last_stage:
                    caption(canvas, *stages[stage])
                    last_stage = stage
                if stage < 3:
                    path = captures / f"b_{frame:04}.png"
                    with Image.open(path) as source:
                        if source.size != (1440,860): raise ValueError(f"Unexpected viewport size in {path}")
                        canvas.paste(source,(0,0))
                    repeats = 2
                else:
                    path = film / f"c_{film_start + frame - 150:04}.png"
                    with Image.open(path) as source:
                        canvas.paste(source.resize((1440,810),Image.Resampling.LANCZOS),(0,25))
                    draw=ImageDraw.Draw(canvas)
                    draw.rectangle((0,0,1439,24), fill="#000000")
                    draw.rectangle((0,835,1439,859),fill="#000000")
                    repeats = 1
                rgb = canvas.tobytes()
                for _ in range(repeats): encoder.stdin.write(rgb)
        finally:
            encoder.stdin.close()
        if encoder.wait(): raise RuntimeError("Breakdown encoding failed")
    os.replace(temp,destination)


if __name__ == "__main__":
    main()
