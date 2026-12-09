"""Render the working garage from an off-axis inspection camera for the breakdown."""
from pathlib import Path
import sys
import bpy
from mathutils import Vector

scene_file, output = sys.argv[-2:]
bpy.ops.wm.open_mainfile(filepath=str(Path(scene_file).resolve()))
scene = bpy.context.scene
scene.frame_set(200)
forward = Vector((.642788,.766044,0))
right = Vector((.766044,-.642788,0))
up = Vector((0,0,1))
data = bpy.data.cameras.new('Garage overview')
camera = bpy.data.objects.new('Garage overview',data)
scene.collection.objects.link(camera)
camera.location = -4.8*forward + 1.38*right + 2.10*up
target = .38*forward + .83*up
camera.rotation_euler = (target-camera.location).to_track_quat('-Z','Y').to_euler()
data.lens = 27
scene.camera = camera
scene.render.engine = 'CYCLES'
scene.cycles.samples = 48
scene.cycles.use_denoising = True
prefs=bpy.context.preferences.addons['cycles'].preferences
for backend in ('OPTIX','CUDA','HIP','METAL','ONEAPI'):
    try:
        prefs.compute_device_type=backend
        prefs.get_devices()
        if any(d.type==backend for d in prefs.devices):
            for d in prefs.devices: d.use=d.type==backend
            scene.cycles.device='GPU'
            break
    except (TypeError,RuntimeError):
        continue
scene.render.resolution_x=1440
scene.render.resolution_y=860
scene.render.resolution_percentage=100
scene.render.film_transparent=False
scene.render.use_motion_blur=False
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGB'
scene.render.image_settings.color_depth='8'
scene.view_settings.view_transform='AgX'
scene.render.filepath=str(Path(output).resolve())
bpy.ops.render.render(write_still=True)
