"""Build and film an editable Blender compositor study using the real hero plates."""
import os
from pathlib import Path
import traceback

import bpy

folder = Path(os.environ['HERO_WORK']) / 'out/breakdown/compositor'
folder.mkdir(exist_ok=True, parents=True)
window = bpy.context.window_manager.windows[0]
scene = window.scene
scene.name = 'Kilowatt Chaos | Spark composite'
for obj in list(scene.objects):
    bpy.data.objects.remove(obj, do_unlink=True)
cam = bpy.data.objects.new('Composite frame', bpy.data.cameras.new('Inspection camera'))
scene.collection.objects.link(cam)
scene.camera = cam
scene.render.engine = 'BLENDER_WORKBENCH'
scene.render.resolution_x = 1104
scene.render.resolution_y = 432
scene.render.resolution_percentage = 100
scene.render.use_compositing = True
scene.render.fps = 12
scene.frame_start = 1
scene.frame_end = 64
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = -.45
window.workspace.name = 'Spark compositing'

tree = bpy.data.node_groups.new('Chassis discharge | composite study', 'CompositorNodeTree')
scene.compositing_node_group = tree
tree.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')

def node(kind, label, x, y, width, color):
    n = tree.nodes.new(kind)
    n.label = n.name = label
    n.location, n.width = (x,y), width
    n.use_custom_color = True
    n.color = color
    n.select = False
    return n

blue = (.13, .31, .48)
cyan = (.10, .39, .40)
amber = (.43, .28, .13)
violet = (.34, .22, .45)

def plate(label, x, y, color):
    n = node('CompositorNodeImage', label, x, y, 180, color)
    n.image = bpy.data.images.load(str(folder/'plates'/f'{label}.exr'))
    n.image.name = label
    n.image.pack()
    n.image.filepath = '//'+label+'.exr'
    n.outputs['Alpha'].hide = True
    return n

arcs = plate('Electric arcs', 0, 100, blue)
core = node('CompositorNodeExposure', 'Arc intensity', 224, 150, 155, blue)
core.inputs['Exposure'].default_value = 1.75
halo = node('CompositorNodeBlur', 'Soft halo', 224, 10, 155, cyan)
halo.inputs['Size'].default_value = (12,12)
for name in ('Type','Extend Bounds','Separable'):
    halo.inputs[name].hide = True
tint = node('ShaderNodeMixRGB', 'Blue scatter', 426, 10, 158, cyan)
tint.blend_type = 'MULTIPLY'
tint.inputs[0].default_value = 1
tint.inputs[2].default_value = (.24,.66,1,1)
energy = node('ShaderNodeMixRGB','Core + halo', 630, 145, 158, blue)
energy.blend_type = 'ADD'
energy.inputs[0].default_value = 1
base = plate('Garage plate', 630, 238, amber)
mix = node('ShaderNodeMixRGB', 'Spark strength', 842, 198, 178, violet)
mix.blend_type = 'ADD'
output = node('NodeGroupOutput', 'Composite output', 1070, 198, 155, violet)
base.hide = True
arcs.hide = True
tint.hide = True
output.hide = True

def connect(a, b, socket):
    tree.links.new(a.outputs[0], b.inputs[socket])

connect(arcs, core, 'Image')
connect(arcs, halo, 'Image')
connect(halo, tint, 1)
connect(core, energy, 1)
connect(tint, energy, 2)
connect(base, mix, 1)
connect(energy, mix, 2)
connect(mix, output, 0)
mix.select = True
tree.nodes.active = mix
for f, value in ((1,0.),(10,0.),(38,1.),(50,1.),(58,.22),(64,1.)):
    mix.inputs[0].default_value = value
    mix.inputs[0].keyframe_insert('default_value',frame=f)

source = bpy.data.texts.new('air_arcs.py')
source.from_string(Path(__file__).with_name('air_arcs.py').read_text(encoding='utf-8'))
main = next(a for a in window.screen.areas if a.type == 'VIEW_3D')
frame = 1
end = int(os.environ.get('COMPOSITOR_END',scene.frame_end))

def region(area):
    return next(r for r in area.regions if r.type=='WINDOW')

def record():
    global frame
    try:
        scene.frame_set(frame)
        if frame in (10, 38, 58, 64):
            with bpy.context.temp_override(window=window,area=dock,region=region(dock)):
                bpy.ops.console.insert(text='scene.frame_current, round(gain.default_value, 2)')
                bpy.ops.console.execute()
        bpy.ops.render.render()
        preview.spaces.active.image = bpy.data.images['Render Result']
        if frame == 1:
            with bpy.context.temp_override(window=window,area=preview,region=region(preview)):
                bpy.ops.image.view_all(fit_view=True)
            with bpy.context.temp_override(window=window,area=graph,region=region(graph)):
                bpy.ops.node.view_all()
        with bpy.context.temp_override(window=window,area=graph,region=region(graph)):
            bpy.ops.wm.redraw_timer(type='DRAW_WIN_SWAP',iterations=2)
            bpy.ops.screen.screenshot(filepath=str(folder/f'node_{frame-1:04}.png'))
        if frame >= end:
            if frame == scene.frame_end:
                render = bpy.data.images['Render Result']
                poster = folder/'Node preview.png'
                render.save_render(str(poster), scene=scene)
                image = bpy.data.images.load(str(poster))
                image.name = 'Spark composite | rendered preview'
                image.pack()
                image.filepath = '//Node preview.png'
                preview.spaces.active.image = image
                bpy.ops.wm.save_as_mainfile(filepath=str(folder/'Kilowatt Chaos - Spark Compositor.blend'),compress=True)
            bpy.ops.wm.quit_blender()
            return None
        frame += 1
        return .02
    except Exception:
        (folder/'error.txt').write_text(traceback.format_exc())
        bpy.ops.wm.quit_blender()
        return None

def layout():
    try:
        before = set(window.screen.areas)
        with bpy.context.temp_override(window=window, area=main):
            bpy.ops.screen.area_split(direction='HORIZONTAL', factor=.47)
        other = next(a for a in window.screen.areas if a not in before)
        bpy.app.timers.register(lambda: arrange_editors(other),first_interval=.35)
    except Exception:
        (folder/'error.txt').write_text(traceback.format_exc())
        bpy.ops.wm.quit_blender()

def arrange_editors(other):
    global graph, preview, dock
    try:
        graph,preview = sorted((main,other), key=lambda a:a.y)
        graph.type = 'NODE_EDITOR'
        graph.ui_type = 'CompositorNodeTree'
        graph.spaces.active.show_region_ui = False
        graph.spaces.active.show_region_toolbar = False
        graph.spaces.active.show_region_asset_shelf = False
        preview.type = 'IMAGE_EDITOR'
        preview.spaces.active.show_region_ui = False
        preview.spaces.active.show_region_toolbar = False
        dock = next(a for a in window.screen.areas if a.type == 'PROPERTIES')
        dock.type = 'CONSOLE'
        dock.spaces.active.language = 'python'
        dock.spaces.active.font_size = 12
        with bpy.context.temp_override(window=window,area=dock,region=region(dock)):
            for command in ('scene = C.scene','tree = scene.compositing_node_group','mix = tree.nodes.active','mix.name',
                            'len(tree.links)','[n.label for n in tree.nodes if n.type == "IMAGE"]',
                            'scene.render.fps','gain = mix.inputs[0]','round(gain.default_value, 2)'):
                bpy.ops.console.insert(text=command)
                bpy.ops.console.execute()
        outliner = next(a for a in window.screen.areas if a.type == 'OUTLINER')
        outliner.spaces.active.display_mode='LIBRARIES'
        bpy.app.timers.register(record,first_interval=.4)
    except Exception:
        (folder/'error.txt').write_text(traceback.format_exc())
        bpy.ops.wm.quit_blender()

bpy.app.timers.register(layout,first_interval=.8)
