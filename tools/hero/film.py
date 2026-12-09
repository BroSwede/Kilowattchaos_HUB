# The whole film from rendered frames:  python3 film.py <first> <last> <out.mp4>
# Needs ffmpeg on the PATH. Writes the graded frames to WORK/out/clip/ first, so a failed encode can be redone by hand.
import sys, os, subprocess
os.environ.setdefault('VIDEO', '1')
os.environ.setdefault('BP_FIXED', '0.011,0.02,0.032')      # one black point for every frame, measured on the hero shot
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import grade, cv2
a, b, out = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
clip = os.path.join(grade.OUTD, 'clip'); os.makedirs(clip, exist_ok=True)
for n, i in enumerate(range(a, b + 1)):
    o, _ = grade.still(i); cv2.imwrite(os.path.join(clip, f'c_{n:04d}.png'), o)
    if n % 20 == 0: print('graded', i, flush=True)
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', '24', '-i', os.path.join(clip, 'c_%04d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '15', '-movflags', '+faststart', out], check=True)
print('wrote', out)
