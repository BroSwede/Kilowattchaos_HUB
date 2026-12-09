# Build WORK/robot.blend from the site's own model files (the full, unoptimized robot plus the team's add-ons).
#   python3 make_blend.py        (or: blender -b -P make_blend.py)
import bpy, os, gzip, glob, shutil
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.environ.get('HERO_REPO', os.path.abspath(os.path.join(HERE, '..', '..')))
WORK = os.environ.get('HERO_WORK', '/tmp/hero'); os.makedirs(WORK, exist_ok=True)
def gunzip_parts(parts, dst):
    with open(dst + '.gz', 'wb') as f:
        for p in parts:
            with open(p, 'rb') as g: shutil.copyfileobj(g, f)
    with gzip.open(dst + '.gz', 'rb') as g, open(dst, 'wb') as f: shutil.copyfileobj(g, f)
    os.remove(dst + '.gz')
bot, add = os.path.join(WORK, 'bot.glb'), os.path.join(WORK, 'addons.glb')
gunzip_parts(sorted(glob.glob(os.path.join(REPO, 'public', 'hub', 'model', 'starterbot-full.glb.gz.part*.bin'))), bot)
gunzip_parts([os.path.join(REPO, 'public', 'hub', 'play', 'model', 'addons-full.glb.gz.bin')], add)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=bot); bpy.ops.import_scene.gltf(filepath=add)
print('roots', sorted(o.name for o in bpy.data.objects if o.parent is None)[:12])
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, 'robot.blend'))
print('saved', os.path.join(WORK, 'robot.blend'))
