"""Inspect the hero's production arc geometry and EXR light pass in Blender's native UI."""
import json
import math
import os
from pathlib import Path
import sys
import traceback

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from air_arcs import chassis_spans, segments
from surface_current import strength

root = Path(os.environ['HERO_WORK'])
metadata = Path(os.environ.get('HERO_FRAMES', root / 'frames3'))
passes = Path(os.environ['HERO_ARCS'])
destination = Path(os.environ.get('BREAKDOWN_SPARKS', root / 'out/breakdown/sparks'))
destination.mkdir(exist_ok=True, parents=True)
show_python = os.environ.get('BREAKDOWN_PYTHON_VIEW') == '1'
window = bpy.context.window_manager.windows[0]
scene = window.scene
area = next(a for a in window.screen.areas if a.type == 'VIEW_3D')
space = area.spaces.active
view = space.region_3d
robot = scene.objects['turn']
scene.frame_set(1)
bpy.context.view_layer.update()
contacts = chassis_spans(scene, robot)

robot_parts = set(robot.children_recursive)
for ob in scene.objects:
    ob.select_set(False)
    ob.hide_set(ob.type != 'MESH' or ob not in robot_parts)
    ob.color = (.31, .33, .35, 1)

curve = bpy.data.curves.new('Production spark paths', 'CURVE')
curve.dimensions = '3D'
curve.resolution_u = 1
curve.bevel_depth = .00125
curve.bevel_resolution = 1
arcs = bpy.data.objects.new('Sparks | chassis contacts', curve)
scene.collection.objects.link(arcs)
arcs.color = (.38, 5.5, 8., 1)
arcs.select_set(True)
window.view_layer.objects.active = arcs
arcs['Chassis contact pairs'] = len(contacts)
arcs['Geometry source'] = 'Production discharge pass'
space.shading.type = 'SOLID'
space.shading.color_type = 'OBJECT'
space.shading.light = 'STUDIO'
space.shading.show_shadows = False
space.shading.show_cavity = True
space.shading.cavity_type = 'SCREEN'
space.overlay.show_outline_selected = False
space.overlay.show_cursor = False
space.overlay.show_relationship_lines = False
space.overlay.show_extras = False
space.overlay.grid_scale = .1
space.clip_start = .004
view.view_perspective = 'ORTHO'
area.tag_redraw()

def build_curves(source):
    meta = json.loads((metadata / f'still_meta_{source:03d}.json').read_text())
    power = strength(meta['shot'], meta['u'], source, meta['T0'])
    rows = segments(contacts, source, power, meta['T0']).reshape(-1, 2, 4)
    curve.splines.clear()
    if not len(rows):
        return
    # The GPU pass uses independent line segments. Join adjacent vertices back
    # into each continuous path, retaining its position and relative energy.
    breaks = np.flatnonzero(np.any(rows[1:,0,:3] != rows[:-1,1,:3], axis=1)) + 1
    for path in np.split(rows, breaks):
        points = np.vstack((path[0,0], path[:,1]))
        spline = curve.splines.new('POLY')
        spline.points.add(len(points) - 1)
        coords = np.ones((len(points),4), dtype='f4')
        coords[:,:3] = points[:,:3]
        spline.points.foreach_set('co', coords.ravel())
        spline.points.foreach_set('radius', np.clip(np.sqrt(points[:,3]), .18, 1.9))

stage_frames = 88
pass_frames = 40
index = int(os.environ.get('SPARK_FIRST', 0))
end = int(os.environ.get('SPARK_END', 64 if show_python else stage_frames + pass_frames))
previous = None
image_data = None

def capture():
    global index, previous, image_data
    try:
        if index < stage_frames:
            source = min(289, 166 + 2 * index)
            scene.frame_set(source)
            if source != previous:
                build_curves(source)
            previous = source
            # At peak charge the timeline pauses while the view orbits. Parallax
            # exposes the clearance between the bridges and their anchor points.
            u = index / (stage_frames - 1)
            theta = math.radians(-130 + 78 * u)
            offset = Vector((math.cos(theta), math.sin(theta), .46 - .17 * u))
            view.view_rotation = (-offset).to_track_quat('-Z','Y')
            view.view_location = (0, 0, .148)
            view.view_distance = .86 - .12 * u if show_python else .83 - .17 * u
            if show_python:
                text_space.top = bow_line - 24 if index < 34 else branch_line - 24
                code.cursor_set(bow_line if index < 34 else branch_line)
        else:
            source = 211 + 2 * (index - stage_frames)
            scene.frame_set(source)
            if area.type != 'IMAGE_EDITOR':
                area.type = 'IMAGE_EDITOR'
            editor = area.spaces.active
            editor.show_region_ui = False
            editor.show_region_toolbar = False
            new_image = bpy.data.images.load(str(passes / f'arc_{source:03d}.exr'))
            editor.image = new_image
            editor.display_channels = 'COLOR'  # The additive EXRs have zero alpha.
            if image_data is not None:
                bpy.data.images.remove(image_data)
            image_data = new_image
            if index == stage_frames or index == int(os.environ.get('SPARK_FIRST',0)):
                image_region = next(r for r in area.regions if r.type == 'WINDOW')
                with bpy.context.temp_override(window=window,area=area,region=image_region):
                    bpy.ops.image.view_all(fit_view=True)
                    bpy.ops.image.view_zoom_ratio(ratio=1.)
        current_region = next(r for r in area.regions if r.type == 'WINDOW')
        with bpy.context.temp_override(window=window,area=area,region=current_region):
            bpy.ops.wm.redraw_timer(type='DRAW_WIN_SWAP', iterations=1)
            prefix = 'py' if show_python else 's'
            result = bpy.ops.screen.screenshot(filepath=str(destination / f'{prefix}_{index:04d}.png'))
        if 'FINISHED' not in result:
            raise RuntimeError(str(result))
        index += 1
        if index >= end:
            bpy.ops.wm.quit_blender()
            return None
        return .015
    except Exception:
        (destination / 'capture-error.txt').write_text(traceback.format_exc())
        bpy.ops.wm.quit_blender()
        return None

def open_source():
    before = set(window.screen.areas)
    with bpy.context.temp_override(window=window, area=area):
        bpy.ops.screen.area_split(direction='VERTICAL', factor=.62)
    other = next(a for a in window.screen.areas if a not in before)
    bpy.app.timers.register(lambda: setup_source(other),first_interval=.35)

def setup_source(other):
    global area, view, text_space, code, bow_line, branch_line
    smaller, larger = sorted((area,other),key=lambda a:a.width)
    area = larger
    view = larger.spaces.active.region_3d
    smaller.type = 'TEXT_EDITOR'
    text_space = smaller.spaces.active
    code = bpy.data.texts.new('air_arcs.py')
    code.from_string(Path(__file__).with_name('air_arcs.py').read_text(encoding='utf-8'))
    text_space.text = code
    text_space.show_line_numbers = True
    text_space.show_word_wrap = True
    text_space.show_syntax_highlight = True
    text_space.font_size = 10
    lines = code.as_string().splitlines()
    bow_line = next(i for i,line in enumerate(lines) if 'arch*=' in line)
    branch_line = next(i for i,line in enumerate(lines) if 'fork_power=' in line)
    bpy.app.timers.register(capture, first_interval=.5)

bpy.app.timers.register(open_source if show_python else capture, first_interval=2.)
