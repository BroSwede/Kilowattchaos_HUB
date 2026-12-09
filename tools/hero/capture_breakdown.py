"""Capture the native Blender window while inspecting the intro rig.

Open the .blend saved by intro.py breakdown in Blender with -P this_file.py.
Set BREAKDOWN_FRAMES to the output directory. No desktop capture is used.
"""
import math
import os
from pathlib import Path
import traceback

import bpy
from mathutils import Vector

dst = Path(os.environ['BREAKDOWN_FRAMES'])
dst.mkdir(parents=True, exist_ok=True)
window = bpy.context.window_manager.windows[0]
scene = window.scene
area = next(a for a in window.screen.areas if a.type == 'VIEW_3D')
space = area.spaces.active
region = next(r for r in area.regions if r.type == 'WINDOW')
view = space.region_3d
root = bpy.data.objects['turn']
pivots = [o for o in root.children if o.name.startswith('spin_')]
rig = bpy.data.objects['spin_feeder']
camera = scene.camera
frame = 0
last_shot = None

def parented_to(obj, ancestor):
    while obj:
        if obj == ancestor: return True
        obj = obj.parent
    return False

def set_shot(shot):
    for ob in scene.objects:
        robot = parented_to(ob,root)
        visible = robot and ob.type == 'MESH'
        if shot == 'pivot' and ob in pivots:
            visible = True
            ob.empty_display_type = 'ARROWS'
            ob.empty_display_size = .035 if ob != rig else .11
            ob.show_name = ob == rig
            ob.show_in_front = ob == rig
        if shot == 'stage' and (ob == camera or ob.name in ('key','top','rimL','rimR','neon','words')):
            visible = True
        ob.hide_set(not visible)
        ob.select_set(False)
    active = rig if shot == 'pivot' else camera if shot == 'stage' else root.children[0]
    if shot != 'clay':
        active.select_set(True)
        window.view_layer.objects.active=active
    camera.data.display_size=.16
    space.overlay.show_extras = shot != 'clay'
    space.overlay.show_relationship_lines = False
    space.overlay.show_wireframes = False
    if shot == 'pivot':
        for ob in rig.children_recursive:
            if ob.type == 'MESH':
                ob.show_wire = True
                ob.show_all_edges = True
    elif shot == 'stage':
        for ob in rig.children_recursive:
            ob.show_wire = False
    space.overlay.show_cursor=False
    space.overlay.grid_scale=.1
    space.shading.type='SOLID'
    space.shading.color_type='SINGLE'
    space.shading.single_color=(.55,.55,.55)
    space.shading.light='STUDIO'
    space.shading.show_cavity=True
    space.shading.cavity_type='WORLD'
    space.shading.show_shadows=True
    space.clip_start=.005
    view.view_perspective='ORTHO'
    area.tag_redraw()

def tick():
    global frame,last_shot
    try:
        shot = 'clay' if frame < 48 else 'pivot' if frame < 102 else 'stage'
        if shot != last_shot:
            set_shot(shot)
            last_shot=shot
        if shot=='clay':
            t=frame/47
            target=Vector((0,0,.14))
            offset=Vector((-.72+.32*t,-.75-.2*t,.37+.09*t)); distance=.92
            scene.frame_set(165+frame)
        elif shot=='pivot':
            t=(frame-48)/53
            target=Vector((-.02,-.13,.115))
            offset=Vector((-.52+.16*t,-.84,.12+.14*t)); distance=.53
            scene.frame_set(71+(frame-48))
        else:
            t=(frame-102)/47
            target=Vector((-.32,-.38,.51))
            offset=Vector((1.1,-.85+.40*t,.72)); distance=4.60
            scene.frame_set(164+2*(frame-102))
        view.view_location=target
        view.view_distance=distance
        view.view_rotation=(-offset).to_track_quat('-Z','Y')
        with bpy.context.temp_override(window=window,area=area,region=region):
            bpy.ops.wm.redraw_timer(type='DRAW_WIN_SWAP',iterations=1)
            response=bpy.ops.screen.screenshot(filepath=str(dst/f'b_{frame:04d}.png'))
        if 'FINISHED' not in response: raise RuntimeError(str(response))
        frame+=1
        if frame%12==0: print('captured',frame,flush=True)
        if frame>=150:
            bpy.ops.wm.quit_blender()
            return None
        return .015
    except Exception:
        (dst/'capture-error.txt').write_text(traceback.format_exc())
        bpy.ops.wm.quit_blender()
        return None

bpy.app.timers.register(tick, first_interval=2.5)
