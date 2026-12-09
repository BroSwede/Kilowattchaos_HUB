"""Render the hero's baked camera animation as a neutral Blender Workbench playblast."""
from pathlib import Path
import os
import bpy

scene=bpy.context.scene
scene.render.engine='BLENDER_WORKBENCH'
scene.frame_start=0
scene.frame_end=303
scene.render.fps=24
scene.render.resolution_x=1280
scene.render.resolution_y=720
scene.render.resolution_percentage=100
scene.render.film_transparent=False
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGB'
scene.render.image_settings.color_depth='8'
scene.render.image_settings.compression=12
scene.render.use_file_extension=True
scene.render.use_overwrite=False
scene.render.use_compositing=False
scene.render.use_sequencer=False
scene.camera.data.dof.use_dof=False
scene.display.render_aa='FXAA'
shade=scene.display.shading
shade.type='SOLID'
shade.light='STUDIO'
shade.color_type='SINGLE'
shade.single_color=(.58,.58,.58)
shade.background_type='WORLD'
scene.world.color=(.09,.09,.09)
shade.show_shadows=True
shade.show_cavity=True
shade.cavity_type='WORLD'
shade.show_specular_highlight=False
# The production haze is a transparent volume in Cycles; Workbench treats its
# enclosing mesh as a solid cube. Every physical object stays in the clay shot.
scene.objects['haze'].hide_render=True
scene.view_settings.view_transform='Standard'
dest=Path(os.environ['BREAKDOWN_CLAY'])
dest.mkdir(exist_ok=True,parents=True)
scene.render.filepath=str(dest/'clay_')
bpy.ops.render.render(animation=True)
