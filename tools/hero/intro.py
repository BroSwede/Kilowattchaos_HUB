# The cinematic intro (version 3): a dark garage, LED bars and cables on a wet floor, a neon KC sign on the wall.
# Seven shots: far away, three close-ups, the whole robot, the charge running up into the sign, the title.
#   python3 intro.py still <W> <H> <spp> <frame> [frame ...]     frames (base + mask + meta) into WORK/frames3/; `212s` also renders the surge pass; SKIP=1 skips frames already there
#   python3 intro.py meta  <W> <H> <spp>                         per-frame screen geometry for the compositor
#   python3 intro.py batch <W> <H> <spp> [first last]            every frame
import bpy, sys, json, math, time, os
import numpy as np
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view as w2c

AV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]          # works under `python intro.py ...` and `blender -b -P intro.py -- ...`
MODE, W, H, SAMPLES = AV[0], int(AV[1]), int(AV[2]), int(AV[3])
ARGS = AV[4:]
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.environ.get('HERO_REPO', os.path.abspath(os.path.join(HERE, '..', '..')))      # the site repository (parts list)
WORK = os.environ.get('HERO_WORK', '/tmp/hero')                                         # robot.blend lives here; frames go to WORK/frames3
OUT = os.environ.get('HERO_FRAMES', os.path.join(WORK, 'frames3')); os.makedirs(OUT, exist_ok=True)
FPS = 24
SHOTS = [('far', 48), ('rear', 24), ('feeder', 24), ('side', 24), ('plate', 24), ('low', 34), ('hero', 50), ('rise', 36), ('title', 40)]   # name, frames
START = {}; n = 0
for name, ln in SHOTS: START[name] = n; n += ln
NF = n
def shot_of(i):
    for name, ln in SHOTS:
        if i < START[name] + ln: return name, (i - START[name]) / (ln - 1)
    return SHOTS[-1][0], 1.0
t0 = time.time()
bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, 'robot.blend'))
scene = bpy.context.scene
PARTS = json.load(open(os.path.join(REPO, 'public', 'hub', 'data', 'parts.json')))['parts']
ADDON_ROOTS = {'body', 'digits', 'plate', 'wires'}
roots = [o for o in bpy.data.objects if o.parent is None]
bot_roots = [o for o in roots if o.name not in ADDON_ROOTS]
add_roots = [o for o in roots if o.name in ADDON_ROOTS]
def bbox(objs):
    lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
    def walk(o):
        if o.type == 'MESH':
            for c in o.bound_box:
                v = o.matrix_world @ Vector(c)
                for k in range(3): lo[k] = min(lo[k], v[k]); hi[k] = max(hi[k], v[k])
        for ch in o.children: walk(ch)
    for o in objs: walk(o)
    return lo, hi
bpy.context.view_layer.update()
lo, hi = bbox(bot_roots)
shift = Vector((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))
for o in bot_roots: o.location += shift
turn = bpy.data.objects.new('turn', None); scene.collection.objects.link(turn)
bpy.context.view_layer.update()
for o in bot_roots + add_roots:
    mw = o.matrix_world.copy(); o.parent = turn; o.matrix_world = mw
    o.location.z -= 0.0015
bpy.context.view_layer.update()
lo, hi = bbox(bot_roots + add_roots)

# ---------------------------------------------------------------- things that turn
TAU = 2 * math.pi
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
def rng(a, b): return [f'p{i:03d}' for i in range(a, b + 1)]
def pivot(name, members, at, axis):
    lo_, hi_ = bbox([bpy.data.objects[at]]); c = (lo_ + hi_) / 2
    pv = bpy.data.objects.new('spin_' + name, None); scene.collection.objects.link(pv); pv.parent = turn; pv.location = c
    bpy.context.view_layer.update()
    for nm in members:
        o = bpy.data.objects[nm]; mw = o.matrix_world.copy(); o.parent = pv; o.matrix_world = mw
    pv['axis'] = axis; return pv
def sm(x): x = min(1.0, max(0.0, x)); return x * x * (3 - 2 * x)
def rev(i):
    """How hard the mechanisms are revving at frame i: idling, a blip in the close-ups, flat out when the charge hits."""
    r = 0.22 + 0.33 * sm((i - START['rear']) / 40.0) + 0.45 * sm((i - START['low']) / 70.0) + 0.7 * sm((i - START['rise'] + 6) / 14.0) - 0.6 * sm((i - START['title'] - 6) / 30.0)
    return r
def spin(pv, rps):
    ax = pv['axis']; ang = 0.0
    for f in range(-2, NF + 3):
        e = [0.0, 0.0, 0.0]; e[ax] = ang; pv.rotation_euler = e; pv.keyframe_insert('rotation_euler', frame=f)
        ang += TAU * rps * rev(f) / FPS
GEAR = 0.55                                                           # turns a second of the big gear at full rev
spin(pivot('gear', ['p106', 'p107'], 'p107', 0), -GEAR)
spin(pivot('feeder', rng(88, 105), 'p090', 0), GEAR * 5)
spin(pivot('rollers', rng(48, 64), 'p049', 0), GEAR * 5)
spin(pivot('sideL', ['p119'], 'p119', 2), 1.7)
spin(pivot('sideR', ['p120'], 'p120', 2), -1.7)
spin(pivot('fly', ['p135'], 'p135', 0), 3.2)
def ctr(nm): lo_, hi_ = bbox([bpy.data.objects[nm]]); return (lo_ + hi_) / 2
bpy.context.view_layer.update()

# ---------------------------------------------------------------- materials
def bsdf(m): return m.node_tree.nodes.get('Principled BSDF')
def setp(m, **kw):
    b = bsdf(m)
    for k, v in kw.items():
        if k in b.inputs: b.inputs[k].default_value = v
def new_mat(name, **kw):
    m = bpy.data.materials.new(name); m.use_nodes = True; setp(m, **kw); return m
def printed(m, pitch, strength):
    """Fine layer lines up the part (object Z); diagonal top-layer lines on faces that lie flat."""
    nt = m.node_tree; b = bsdf(m); N = nt.nodes.new; L = nt.links.new
    tc = N('ShaderNodeTexCoord'); sep = N('ShaderNodeSeparateXYZ'); L(tc.outputs['Object'], sep.inputs[0])
    def wave(src, k):
        mul = N('ShaderNodeMath'); mul.operation = 'MULTIPLY'; L(src, mul.inputs[0]); mul.inputs[1].default_value = k
        sn = N('ShaderNodeMath'); sn.operation = 'SINE'; L(mul.outputs[0], sn.inputs[0])
        ab = N('ShaderNodeMath'); ab.operation = 'ABSOLUTE'; L(sn.outputs[0], ab.inputs[0]); return ab.outputs[0]
    side = wave(sep.outputs['Z'], math.pi / pitch)
    add = N('ShaderNodeMath'); add.operation = 'ADD'; L(sep.outputs['X'], add.inputs[0]); L(sep.outputs['Y'], add.inputs[1])
    top = wave(add.outputs[0], math.pi / (pitch * 1.3))
    nrm = N('ShaderNodeTexCoord'); sn = N('ShaderNodeSeparateXYZ'); L(nrm.outputs['Normal'], sn.inputs[0])
    az = N('ShaderNodeMath'); az.operation = 'ABSOLUTE'; L(sn.outputs['Z'], az.inputs[0])
    gt = N('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; L(az.outputs[0], gt.inputs[0]); gt.inputs[1].default_value = 0.92
    mix = N('ShaderNodeMix'); mix.data_type = 'FLOAT'; L(gt.outputs[0], mix.inputs[0]); L(side, mix.inputs[2]); L(top, mix.inputs[3])
    bump = N('ShaderNodeBump'); bump.inputs['Strength'].default_value = strength; bump.inputs['Distance'].default_value = pitch * 0.5
    L(mix.outputs[0], bump.inputs['Height']); L(bump.outputs['Normal'], b.inputs['Normal'])
RUBBER_PARTS = {'Intake Roller', '48mm Gecko Wheel', '72mm Gecko Wheel', 'Flywheel', 'Mecanum Wheel'}
CLEAR_PARTS = {'Hopper Panel', 'Ramp Panel'}
def part_of(o):
    while o.parent and o.parent.name != 'turn' and not o.parent.name.startswith('spin_'): o = o.parent
    info = PARTS.get(o.name)
    return info[2] if info else None
rubber = new_mat('kc_rubber', **{'Base Color': (0.012, 0.012, 0.013, 1), 'Roughness': 0.78, 'Metallic': 0.0})
clear = new_mat('kc_clear', **{'Base Color': (0.86, 0.92, 0.95, 1), 'Roughness': 0.08, 'Metallic': 0.0, 'Transmission Weight': 1.0, 'IOR': 1.2, 'Alpha': 1.0})
seen = set()
for o in bpy.data.objects:
    if o.type != 'MESH' or o.data.name in seen: continue
    name = part_of(o)
    if name is None: continue
    seen.add(o.data.name)
    for k, m in enumerate(o.data.materials):
        if m is None: continue
        col = bsdf(m).inputs['Base Color'].default_value
        dark = max(col[0], col[1], col[2]) < 0.13
        if name in CLEAR_PARTS: o.data.materials[k] = clear
        elif name in RUBBER_PARTS and (dark or name != 'Mecanum Wheel'): o.data.materials[k] = rubber
# Every black printed piece is one material: black PETG, a little glossy, with fine layer lines.
petg = new_mat('kc_petg', **{'Base Color': (0.004, 0.004, 0.005, 1), 'Roughness': 0.3, 'Metallic': 0.0, 'Specular IOR Level': 0.55, 'Coat Weight': 0.2, 'Coat Roughness': 0.15})
printed(petg, 0.0014, 0.75)
body = bpy.data.objects['body']
for k, m in enumerate(body.data.materials):
    if m and (m.name in ('guard', 'cradle') or m.name.startswith('c(0.01, 0.01, 0.01)')): body.data.materials[k] = petg
for m in bpy.data.materials:
    b = bsdf(m) if m.use_nodes else None
    if not b or m.name.startswith('kc_'): continue
    c = b.inputs['Base Color'].default_value
    mx, mn = max(c[0], c[1], c[2]), min(c[0], c[1], c[2])
    if m.name.startswith('m'):
        if mx < 0.13: setp(m, Metallic=0.25, Roughness=0.42)
        elif mx - mn > 0.3: setp(m, Metallic=0.35, Roughness=0.36)
        else: setp(m, Metallic=1.0, Roughness=0.3)
    elif m.name == 'plate': setp(m, **{'Roughness': 0.7, 'Specular IOR Level': 0.25, 'Base Color': (0.42, 0.012, 0.01, 1)}); printed(m, 0.0009, 0.2)
    elif m.name == 'digits': setp(m, **{'Roughness': 0.6, 'Specular IOR Level': 0.3}); printed(m, 0.0009, 0.2)

# A single paint index wraps onto each feeder tread and its sidewall. Its
# angular reference is the animated shaft, so the mark turns with the rubber.
def feeder_indices():
    mat = rubber.copy(); mat.name = 'feeder_index'
    nt = mat.node_tree
    coord = nt.nodes.new('ShaderNodeTexCoord'); coord.object = bpy.data.objects['spin_feeder']
    axes = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(coord.outputs['Object'], axes.inputs[0])
    def math_node(op, a, b=None):
        n = nt.nodes.new('ShaderNodeMath'); n.operation = op
        for index, value in enumerate((a, b)):
            if value is None: continue
            if isinstance(value, (float, int)): n.inputs[index].default_value = value
            else: nt.links.new(value, n.inputs[index])
        return n.outputs[0]
    angle = math_node('ARCTAN2', axes.outputs['Z'], axes.outputs['Y'])
    stagger = math_node('MULTIPLY', axes.outputs['X'], 16.)
    wave = math_node('COSINE', math_node('ADD', angle, stagger))
    stripe = math_node('GREATER_THAN', wave, .986)
    switch = nt.nodes.new('ShaderNodeValue')
    amount = math_node('MULTIPLY', stripe, switch.outputs[0])
    mix = nt.nodes.new('ShaderNodeMixRGB')
    mix.inputs[1].default_value = (.012, .012, .013, 1)
    mix.inputs[2].default_value = (.48, .37, .10, 1)
    nt.links.new(amount, mix.inputs[0]); nt.links.new(mix.outputs[0], bsdf(mat).inputs['Base Color'])
    for o in bpy.data.objects:
        if o.type == 'MESH' and part_of(o) == '48mm Gecko Wheel':
            for slot in o.material_slots:
                if slot.material == rubber:
                    slot.link = 'OBJECT'; slot.material = mat
    return switch.outputs[0]

feeder_mark = feeder_indices()

# ---------------------------------------------------------------- the garage, built round the line of sight of the hero shot
AZ = -40
az = math.radians(AZ)
fwd = Vector((-math.sin(az), math.cos(az), 0)); right = Vector((fwd.y, -fwd.x, 0))
P = lambda f, r, z: fwd * f + right * r + Vector((0, 0, z))       # f metres past the robot, r to the right, z up
yaw = math.atan2(fwd.y, fwd.x) - math.pi / 2
WALL = 1.6
def plane(name, size, loc, rot, mat):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object; o.name = name; o.scale = (size[0], size[1], 1); o.data.materials.append(mat); return o
# The floor: worn concrete slabs with joints and hairline cracks, dark puddles standing on it, a faded painted bay round the robot.
floor_m = new_mat('kc_floor', **{'Base Color': (0.03, 0.03, 0.032, 1), 'Roughness': 0.3, 'Metallic': 0.0, 'Specular IOR Level': 0.6})
nt = floor_m.node_tree; b = bsdf(floor_m); N = nt.nodes.new; L = nt.links.new
def M(op, a=None, b_=None, clamp=False):
    n = N('ShaderNodeMath'); n.operation = op; n.use_clamp = clamp
    for k, v in enumerate((a, b_)):
        if v is None: continue
        if isinstance(v, (int, float)): n.inputs[k].default_value = v
        else: L(v, n.inputs[k])
    return n.outputs[0]
def MR(src, a, b_, c, d, smooth=False):
    n = N('ShaderNodeMapRange'); n.interpolation_type = 'SMOOTHSTEP' if smooth else 'LINEAR'
    for k, v in zip(('From Min', 'From Max', 'To Min', 'To Max'), (a, b_, c, d)): n.inputs[k].default_value = v
    L(src, n.inputs['Value']); return n.outputs['Result']
def NZ(src, scale, detail, rough=0.55):
    n = N('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough; L(src, n.inputs['Vector']); return n.outputs['Fac']
def MIXC(fac, c1, c2):
    n = N('ShaderNodeMix'); n.data_type = 'RGBA'; L(fac, n.inputs[0])
    for k, v in ((6, c1), (7, c2)):
        if isinstance(v, tuple): n.inputs[k].default_value = v
        else: L(v, n.inputs[k])
    return n.outputs[2]
pos = N('ShaderNodeNewGeometry').outputs['Position']
mp = N('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (0, 0, -math.atan2(right.y, right.x)); L(pos, mp.inputs['Vector']); uv = mp.outputs['Vector']
wet = MR(NZ(uv, 1.3, 5), 0.47, 0.6, 0.0, 1.0, True)
br = N('ShaderNodeTexBrick'); br.offset = 0.0; br.inputs['Scale'].default_value = 1.0; br.inputs['Mortar Size'].default_value = 0.005; br.inputs['Mortar Smooth'].default_value = 0.3
br.inputs['Brick Width'].default_value = 1.24; br.inputs['Row Height'].default_value = 1.24; br.inputs['Color1'].default_value = (1, 1, 1, 1); br.inputs['Color2'].default_value = (1, 1, 1, 1); br.inputs['Mortar'].default_value = (0, 0, 0, 1)
off = N('ShaderNodeVectorMath'); off.operation = 'ADD'; off.inputs[1].default_value = (0.62, 0.62, 0); L(uv, off.inputs[0]); L(off.outputs[0], br.inputs['Vector']); joint = br.outputs['Fac']
vo = N('ShaderNodeTexVoronoi'); vo.feature = 'DISTANCE_TO_EDGE'; vo.inputs['Scale'].default_value = 2.3; L(uv, vo.inputs['Vector'])
crack = M('MULTIPLY', M('LESS_THAN', vo.outputs['Distance'], 0.006), M('GREATER_THAN', NZ(uv, 0.9, 2), 0.52))
sp_ = N('ShaderNodeSeparateXYZ'); L(uv, sp_.inputs[0])
edge = M('ABSOLUTE', M('SUBTRACT', M('MAXIMUM', M('ABSOLUTE', sp_.outputs['X']), M('ABSOLUTE', sp_.outputs['Y'])), 0.5))
paint = M('MULTIPLY', M('LESS_THAN', edge, 0.02), MR(NZ(uv, 26, 4, 0.7), 0.38, 0.55, 0.0, 1.0, True))
grain = NZ(uv, 160, 4, 0.7); blot = NZ(uv, 5, 5, 0.6)
dry = MIXC(blot, (0.02, 0.02, 0.021, 1), (0.062, 0.06, 0.058, 1))
col = MIXC(wet, dry, (0.008, 0.009, 0.011, 1)); col = MIXC(M('MAXIMUM', joint, crack), col, (0.004, 0.004, 0.004, 1)); col = MIXC(M('MULTIPLY', paint, M('SUBTRACT', 1.0, M('MULTIPLY', wet, 0.6))), col, (0.42, 0.36, 0.1, 1))
L(col, b.inputs['Base Color'])
L(M('MAXIMUM', MR(wet, 0, 1, 0.5, 0.025), M('MULTIPLY', M('MAXIMUM', joint, crack), 0.7)), b.inputs['Roughness'])
hgt = M('SUBTRACT', M('MULTIPLY', M('MULTIPLY', grain, 0.25), M('SUBTRACT', 1.0, wet)), M('ADD', joint, crack))
bmp = N('ShaderNodeBump'); bmp.inputs['Strength'].default_value = 0.5; bmp.inputs['Distance'].default_value = 0.003; L(hgt, bmp.inputs['Height']); L(bmp.outputs['Normal'], b.inputs['Normal'])
# The wall: a dark steel roller door, ribbed, a little scuffed.
wall_m = new_mat('kc_wall', **{'Base Color': (0.018, 0.02, 0.023, 1), 'Roughness': 0.38, 'Metallic': 0.85})
nt = wall_m.node_tree; b = bsdf(wall_m); N = nt.nodes.new; L = nt.links.new
pos = N('ShaderNodeNewGeometry').outputs['Position']; sz = N('ShaderNodeSeparateXYZ'); L(pos, sz.inputs[0])
rib = M('POWER', M('ABSOLUTE', M('SINE', M('MULTIPLY', sz.outputs['Z'], math.pi / 0.075))), 0.35)
bmp = N('ShaderNodeBump'); bmp.inputs['Strength'].default_value = 0.9; bmp.inputs['Distance'].default_value = 0.012; L(rib, bmp.inputs['Height']); L(bmp.outputs['Normal'], b.inputs['Normal'])
L(MR(NZ(pos, 3.0, 5), 0.3, 0.7, 0.25, 0.6), b.inputs['Roughness'])
plane('floor', (0.16, 0.16), (0, 0, 0), (0, 0, 0), floor_m).scale = (16, 16, 1)
plane('wall', (16, 6), P(WALL, 0, 3), (math.radians(90), 0, yaw), wall_m)

def emit_mat(name, color, strength):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (*color, 1); e.inputs['Strength'].default_value = strength
    o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o.inputs['Surface']); m['emit'] = True; return m
def strength(m, v):
    nd = m.node_tree.nodes
    if 'Drive' in nd: nd['Drive'].outputs[0].default_value = v
    else: nd['Emission'].inputs['Strength'].default_value = v
def bar_mat(name, color, length, width=0.04, pitch=0.03):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; N = nt.nodes.new; L = nt.links.new; b = bsdf(m)
    setp(m, **{'Base Color': (0.008, 0.008, 0.01, 1), 'Roughness': 0.18, 'Metallic': 0.0, 'Specular IOR Level': 0.6})
    def M(op, a=None, b_=None):
        n = N('ShaderNodeMath'); n.operation = op
        for k, v in enumerate((a, b_)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[k].default_value = v
            else: L(v, n.inputs[k])
        return n.outputs[0]
    drive = N('ShaderNodeValue'); drive.name = 'Drive'; drive.outputs[0].default_value = 0.0
    tc = N('ShaderNodeTexCoord'); sp = N('ShaderNodeSeparateXYZ'); L(tc.outputs['Object'], sp.inputs[0]); nr = N('ShaderNodeSeparateXYZ'); L(tc.outputs['Normal'], nr.inputs[0])
    front = M('GREATER_THAN', nr.outputs['Y'], 0.9)
    u = M('MULTIPLY', M('SUBTRACT', M('FRACT', M('ADD', M('MULTIPLY', sp.outputs['Z'], length / pitch), 0.5)), 0.5), pitch); v = M('MULTIPLY', sp.outputs['X'], width)
    r = M('SQRT', M('ADD', M('MULTIPLY', u, u), M('MULTIPLY', v, v)))
    mr = N('ShaderNodeMapRange'); mr.interpolation_type = 'SMOOTHSTEP'; mr.inputs['From Min'].default_value = 0.0045; mr.inputs['From Max'].default_value = 0.0095; mr.inputs['To Min'].default_value = 1.0; mr.inputs['To Max'].default_value = 0.0; L(r, mr.inputs['Value'])
    lens = M('MAXIMUM', M('SUBTRACT', 1.0, M('MULTIPLY', r, 1 / 0.012)), 0.0)                              # a faint ring of glow round each LED, in its little reflector
    cam_look = M('ADD', M('MULTIPLY', mr.outputs['Result'], 1.3), M('MULTIPLY', lens, 0.08))
    lp = N('ShaderNodeLightPath'); mix = N('ShaderNodeMix'); mix.data_type = 'FLOAT'; L(lp.outputs['Is Camera Ray'], mix.inputs[0]); mix.inputs[2].default_value = 3.0; L(cam_look, mix.inputs[3])
    L(M('MULTIPLY', M('MULTIPLY', drive.outputs[0], mix.outputs[0]), front), b.inputs['Emission Strength']); b.inputs['Emission Color'].default_value = (*color, 1)
    return m
def led_mat(name, color, kind='tube', cam=0.4):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N = nt.nodes.new; L = nt.links.new
    def M(op, a=None, b_=None):
        n = N('ShaderNodeMath'); n.operation = op
        for k, v in enumerate((a, b_)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[k].default_value = v
            else: L(v, n.inputs[k])
        return n.outputs[0]
    drive = N('ShaderNodeValue'); drive.name = 'Drive'; drive.outputs[0].default_value = 0.0
    tc = N('ShaderNodeTexCoord'); sp = N('ShaderNodeSeparateXYZ'); L(tc.outputs['Object'], sp.inputs[0])
    if kind == 'tube':
        lw = N('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.5
        limb = M('SUBTRACT', 1.0, M('MULTIPLY', M('POWER', lw.outputs['Facing'], 1.6), 0.85))
        beat = M('ADD', 0.9, M('MULTIPLY', M('SINE', M('MULTIPLY', sp.outputs['Z'], 2 * math.pi / 0.0166)), 0.1))
        look = M('MULTIPLY', limb, beat)
    else:                                                     # a panel: rows of LED dots behind a light diffuser
        dx = M('SINE', M('MULTIPLY', sp.outputs['X'], 2 * math.pi * 22)); dy = M('SINE', M('MULTIPLY', sp.outputs['Y'], 2 * math.pi * 14))
        look = M('ADD', 0.35, M('MULTIPLY', M('GREATER_THAN', M('MULTIPLY', dx, dy), 0.25), 1.6))
    lp = N('ShaderNodeLightPath'); mix = N('ShaderNodeMix'); mix.data_type = 'FLOAT'; L(lp.outputs['Is Camera Ray'], mix.inputs[0])
    mix.inputs[2].default_value = 1.0; L(M('MULTIPLY', look, cam), mix.inputs[3])
    e = N('ShaderNodeEmission'); e.inputs['Color'].default_value = (*color, 1); L(M('MULTIPLY', drive.outputs[0], mix.outputs[0]), e.inputs['Strength'])
    o = N('ShaderNodeOutputMaterial'); L(e.outputs[0], o.inputs['Surface']); return m

# The KC mark as a neon sign: glass tubes bent along the outline of the team's own mark, a little off the wall.
KC = json.load(open(os.path.join(HERE, 'kc-outline.json')))                             # the outline of the team's mark, traced from public/hub/play/kc-mark.png
LOGO_H = 1.05; LOGO_W = LOGO_H * KC['aspect']; LOGO_Z = 0.76
cu = bpy.data.curves.new('neon', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.013; cu.bevel_resolution = 4; cu.use_fill_caps = True
for c in KC['contours']:
    sp = cu.splines.new('POLY'); sp.points.add(len(c) - 1); sp.use_cyclic_u = True
    for k, (x, y) in enumerate(c): sp.points[k].co = (x * LOGO_W, y * LOGO_H, 0, 1)
neon = bpy.data.objects.new('neon', cu); scene.collection.objects.link(neon)
neon.location = P(WALL - 0.05, 0.0, LOGO_Z); neon.rotation_euler = (math.radians(90), 0, yaw)
# colour runs from the mark's blue (top left) to its green (bottom right)
neon_m = bpy.data.materials.new('kc_neon'); neon_m.use_nodes = True; nt = neon_m.node_tree; nt.nodes.clear()
tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], sep.inputs[0])
hy = nt.nodes.new('ShaderNodeMath'); hy.operation = 'MULTIPLY'; hy.inputs[1].default_value = 0.45; nt.links.new(sep.outputs['Y'], hy.inputs[0])
d = nt.nodes.new('ShaderNodeMath'); d.operation = 'SUBTRACT'; nt.links.new(sep.outputs['X'], d.inputs[0]); nt.links.new(hy.outputs[0], d.inputs[1])
mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = -0.24; mr.inputs['From Max'].default_value = 0.24; nt.links.new(d.outputs[0], mr.inputs['Value'])
cr = nt.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].color = (0.05, 0.22, 1.0, 1); cr.color_ramp.elements[1].color = (0.30, 1.0, 0.22, 1)
mid = cr.color_ramp.elements.new(0.5); mid.color = (0.02, 0.75, 0.85, 1)
nt.links.new(mr.outputs['Result'], cr.inputs['Fac'])
e = nt.nodes.new('ShaderNodeEmission'); nt.links.new(cr.outputs['Color'], e.inputs['Color'])
gl = nt.nodes.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value = 0.08; gl.inputs['Color'].default_value = (0.5, 0.55, 0.6, 1)
ad = nt.nodes.new('ShaderNodeAddShader'); nt.links.new(e.outputs[0], ad.inputs[0]); nt.links.new(gl.outputs[0], ad.inputs[1])
om = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(ad.outputs[0], om.inputs['Surface'])
cu.materials.append(neon_m)
# the name under it, in thin white tubes
font = bpy.data.fonts.load(os.path.join(HERE, 'InterDisplay-BlackItalic.otf'))
bpy.ops.object.text_add(location=P(WALL - 0.05, 0.0, LOGO_Z + LOGO_H / 2 + 0.1), rotation=(math.radians(90), 0, yaw))
words_o = bpy.context.object; wd = words_o.data
wd.body = 'KILOWATT CHAOS'; wd.font = font; wd.size = 0.17; wd.align_x = 'CENTER'; wd.space_character = 1.1
wd.fill_mode = 'NONE'; wd.bevel_depth = 0.005; wd.bevel_resolution = 3
words_m = emit_mat('kc_words', (0.78, 0.9, 1.0), 0.0); wd.materials.append(words_m)

def area(name, loc, target, size, power, color=(1, 1, 1), spread=120):
    d = bpy.data.lights.new(name, 'AREA'); d.shape = 'RECTANGLE'; d.size = size[0]; d.size_y = size[1]; d.energy = power; d.color = color; d.spread = math.radians(spread)
    o = bpy.data.objects.new(name, d); scene.collection.objects.link(o); o.location = loc; o.visible_camera = False
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o
def point(name, loc, power, color, size=0.05):
    d = bpy.data.lights.new(name, 'POINT'); d.energy = power; d.color = color; d.shadow_soft_size = size
    o = bpy.data.objects.new(name, d); scene.collection.objects.link(o); o.location = loc; o.visible_camera = False; return o
def spot(name, loc, target, power, color, cone, blend=0.5, size=0.03):
    d = bpy.data.lights.new(name, 'SPOT'); d.energy = power; d.color = color; d.spot_size = math.radians(cone); d.spot_blend = blend; d.shadow_soft_size = size
    o = bpy.data.objects.new(name, d); scene.collection.objects.link(o); o.location = loc; o.visible_camera = False
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o
# LED tubes in real fixtures: a fat frosted tube, black end caps, an aluminium spine, feet or a base plate. And two film lights on stands.
from mathutils import Matrix
fix_m = new_mat('kc_fixture', **{'Base Color': (0.012, 0.012, 0.014, 1), 'Roughness': 0.32, 'Metallic': 0.9})
def fx(o, mat): o.name = 'fx_' + o.name; o.data.materials.append(mat); return o
def cyl(a, b_, r, mat, verts=24):
    a, b_ = Vector(a), Vector(b_); d = b_ - a
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d.length, vertices=verts, location=(a + b_) / 2); o = bpy.context.object
    o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); bpy.ops.object.shade_smooth(); return fx(o, mat)
def box(center, x, y, z, size, mat):
    bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object
    m = Matrix((Vector(x).normalized(), Vector(y).normalized(), Vector(z).normalized())).transposed().to_4x4(); m.translation = Vector(center)
    o.matrix_world = m @ Matrix.Diagonal((*size, 1)); return fx(o, mat)
BARS = []; LEADS = []
TUBE_R = 0.021
def bar(name, a, b_, color, kind='floor'):
    a, b_ = Vector(a), Vector(b_)
    if kind == 'floor': a.z = b_.z = 0.05
    d = b_ - a; dn = d.normalized(); mid = (a + b_) / 2
    to = Vector((-mid.x, -mid.y, 0)).normalized()                             # toward the robot
    face = (to + Vector((0, 0, 0.9))).normalized() if kind == 'floor' else to   # floor bars are tipped up at it
    face = (face - dn * face.dot(dn)).normalized(); side = face.cross(dn)
    m = bar_mat('kc_' + name, color, d.length - 0.06); o = box(mid, side, face, dn, (0.04, 0.034, d.length - 0.06), m); o.name = name
    box(mid - face * 0.022, side, face, dn, (0.03, 0.012, d.length - 0.12), fix_m)                         # the heat sink down its back
    for k in range(int(d.length / 0.12)):                                                                  # cooling fins
        box(a + dn * (0.09 + 0.12 * k) - face * 0.024, side, face, dn, (0.044, 0.016, 0.004), fix_m)
    for end, sg in ((a, 1), (b_, -1)): box(end + dn * sg * 0.016, side, face, dn, (0.047, 0.041, 0.032), fix_m)
    if kind != 'lean': LEADS.append((a, -dn))
    if kind == 'floor':
        up = Vector((0, 0, 1)); hs = up.cross(dn).normalized()
        for t in (0.16, 0.84):
            p = a + d * t; box((p.x, p.y, 0.014), hs, dn, up, (0.11, 0.03, 0.028), fix_m)
    elif kind == 'up':
        cyl((a.x, a.y, 0), (a.x, a.y, 0.016), 0.09, fix_m, 40)
    BARS.append(dict(o=o, m=m, a=a, b=b_)); return o
STANDS = []
def stand(name, base, target, color, h):
    base = Vector(base); top = base + Vector((0, 0, h))
    cyl(base + Vector((0, 0, 0.02)), top, 0.011, fix_m); cyl(base + Vector((0, 0, 0.3)), base + Vector((0, 0, 0.62)), 0.015, fix_m)
    for k in range(3):
        a_ = math.radians(90 + 120 * k); foot = base + Vector((math.cos(a_) * 0.32, math.sin(a_) * 0.32, 0.008)); cyl(base + Vector((0, 0, 0.3)), foot, 0.008, fix_m, 12)
    z = (Vector(target) - top).normalized(); x = z.cross(Vector((0, 0, 1))).normalized(); y = x.cross(z)
    box(top - z * 0.03, x, y, z, (0.3, 0.2, 0.06), fix_m)
    for sg in (-1, 1): box(top + z * 0.03 + x * sg * 0.17, (x + z * sg * -0.6), y, (z + x * sg * 0.6), (0.09, 0.2, 0.004), fix_m)
    m = led_mat('kc_' + name, color, 'panel', 0.16); box(top + z * 0.002, x, y, z, (0.27, 0.17, 0.004), m).name = name
    for sx, sy, sz in ((0.3, 0.012, 0.02), (0.012, 0.2, 0.02)):
        for sg in (-1, 1): box(top + z * 0.008 + (y * sg * 0.094 if sx > 0.1 else x * sg * 0.144), x, y, z, (sx, sy, sz), fix_m)      # a bezel round the face
    lamp = spot('lamp_' + name, top + z * 0.01, target, 1, color, 44, 0.5, 0.07)
    STANDS.append(dict(m=m, lamp=lamp)); return lamp

ICE, GOLD = (0.07, 0.5, 1.0), (1.0, 0.4, 0.05)
if os.environ.get('PAL') == 'lime': GOLD = (0.55, 1.0, 0.2)
bar('bar0', P(0.25, -1.35, 0), P(1.05, -0.62, 0), ICE)
bar('bar1', P(0.35, 1.25, 0), P(1.1, 0.55, 0), GOLD)
bar('bar2', P(-0.75, 0.95, 0), P(-0.15, 1.75, 0), GOLD)
bar('bar3', P(-0.6, -1.0, 0), P(-0.1, -1.85, 0), ICE)
bar('bar4', P(WALL - 0.32, -1.75, 0.03), P(WALL - 0.05, -1.6, 1.25), ICE, 'lean')
bar('bar5', P(WALL - 0.36, 1.95, 0.03), P(WALL - 0.05, 1.8, 1.35), GOLD, 'lean')
bar('bar6', P(0.95, -0.82, 0.02), P(0.95, -0.82, 1.15), ICE, 'up')
bar('bar7', P(1.05, 1.05, 0.02), P(1.05, 1.05, 1.0), GOLD, 'up')

hx = bpy.data.curves.new('hexgrid', 'CURVE'); hx.dimensions = '3D'; hx.bevel_depth = 0.012; hx.bevel_resolution = 3
R_ = 0.36; seen_e = set()
for q in range(-5, 6):
    for r_ in range(-4, 5):
        cx = R_ * 1.5 * q; cy = R_ * math.sqrt(3) * (r_ + 0.5 * (q & 1))
        if abs(cx) > 2.4 or abs(cy) > 1.5: continue
        vs = [(cx + R_ * math.cos(math.radians(60 * k)), cy + R_ * math.sin(math.radians(60 * k))) for k in range(6)]
        for k in range(6):
            a_, b2 = vs[k], vs[(k + 1) % 6]; key = tuple(sorted(((round(a_[0], 3), round(a_[1], 3)), (round(b2[0], 3), round(b2[1], 3)))))
            if key in seen_e: continue
            seen_e.add(key); sp = hx.splines.new('POLY'); sp.points.add(1); sp.points[0].co = (a_[0], a_[1], 0, 1); sp.points[1].co = (b2[0], b2[1], 0, 1)
hexo = bpy.data.objects.new('hexgrid', hx); scene.collection.objects.link(hexo); hexo.location = P(0.15, 0, 2.35); hexo.rotation_euler = (0, 0, yaw)
hex_m = led_mat('kc_hex', (0.62, 0.8, 1.0), 'tube', 0.5); hx.materials.append(hex_m); hexo.visible_volume_scatter = False
# power leads out of the tubes, wandering off across the floor
for k, (p0, dr) in enumerate(LEADS):
    p0 = Vector((p0.x, p0.y, max(p0.z, 0.03))); out_ = Vector((dr.x, dr.y, 0)); out_ = out_.normalized() if out_.length > 0.1 else Vector((p0.x, p0.y, 0)).normalized()
    sd = Vector((-out_.y, out_.x, 0)); w_ = (0.5 - (k % 2)) * 0.5
    pts = [p0, p0 + out_ * 0.1 + Vector((0, 0, -0.01)), Vector((p0.x, p0.y, 0.006)) + out_ * 0.28 + sd * w_ * 0.3, Vector((p0.x, p0.y, 0.006)) + out_ * 0.7 + sd * w_, Vector((p0.x, p0.y, 0.006)) + out_ * 1.6 + sd * w_ * 0.2]
    c = bpy.data.curves.new(f'lead{k}', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = 0.0045; c.bevel_resolution = 3; c.resolution_u = 16
    sp = c.splines.new('NURBS'); sp.points.add(len(pts) - 1); sp.use_endpoint_u = True; sp.order_u = 4
    for j, q_ in enumerate(pts): sp.points[j].co = (*q_, 1)
    o = bpy.data.objects.new(f'fx_lead{k}', c); scene.collection.objects.link(o); c.materials.append(rubber)

conc = new_mat('kc_conc', **{'Base Color': (0.035, 0.035, 0.037, 1), 'Roughness': 0.75})
steel = new_mat('kc_steel', **{'Base Color': (0.05, 0.052, 0.056, 1), 'Roughness': 0.38, 'Metallic': 1.0})
hz_m = new_mat('kc_hazard', **{'Base Color': (0.5, 0.36, 0.02, 1), 'Roughness': 0.5})
nt = hz_m.node_tree; N = nt.nodes.new; L = nt.links.new; b = bsdf(hz_m)
pos = N('ShaderNodeNewGeometry').outputs['Position']; mp_ = N('ShaderNodeMapping'); mp_.inputs['Rotation'].default_value = (0, 0, -math.atan2(right.y, right.x)); L(pos, mp_.inputs['Vector']); sx = N('ShaderNodeSeparateXYZ'); L(mp_.outputs['Vector'], sx.inputs[0])
stripe = M('GREATER_THAN', M('SINE', M('MULTIPLY', M('ADD', sx.outputs['X'], sx.outputs['Z']), math.pi / 0.07)), 0.0)
worn = MR(NZ(pos, 30, 4, 0.7), 0.35, 0.6, 0.35, 1.0, True)
L(MIXC(M('MULTIPLY', stripe, worn), (0.006, 0.006, 0.006, 1), (0.55, 0.38, 0.02, 1)), b.inputs['Base Color'])
UP = Vector((0, 0, 1))
for sg in (-1, 1):
    box(P(WALL - 0.07, sg * 2.2, 1.6), right, fwd, UP, (0.26, 0.14, 3.2), conc)                      # door posts
    box(P(WALL - 0.02, sg * 2.04, 1.3), right, fwd, UP, (0.05, 0.04, 2.6), steel)                    # door guide rails
    cyl(P(WALL - 0.16, sg * 2.2, 0.1), P(WALL - 0.16, sg * 2.2, 2.6), 0.011, steel, 12)              # conduit down each post
    box(P(WALL - 0.17, sg * 2.2, 1.05), right, fwd, UP, (0.1, 0.05, 0.14), steel)                    # junction box
    lm = emit_mat(f'kc_status{sg}', (0.1, 1.0, 0.25) if sg < 0 else (1.0, 0.12, 0.05), 6.0); box(P(WALL - 0.2, sg * 2.2, 1.09), right, fwd, UP, (0.012, 0.006, 0.012), lm)
box(P(WALL - 0.035, 0, 0.065), right, fwd, UP, (4.1, 0.05, 0.13), hz_m)                               # the door's bottom rail
box(P(WALL - 0.07, 0, 2.62), right, fwd, UP, (4.7, 0.16, 0.22), steel)                                # lintel
cyl(P(WALL - 0.03, -2.0, 2.44), P(WALL - 0.03, 2.0, 2.44), 0.05, steel, 24)                           # the roller the door winds on

# Cables on the floor: from the bars and from off to the sides, all ending under the robot.
CABLES = []
def cable(name, pts, r=0.0055):
    c = bpy.data.curves.new(name, 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = 3; c.resolution_u = 16
    sp = c.splines.new('NURBS'); sp.points.add(len(pts) - 1); sp.use_endpoint_u = True; sp.order_u = 4
    for k, p in enumerate(pts): sp.points[k].co = (*p, 1)
    o = bpy.data.objects.new(name, c); scene.collection.objects.link(o); c.materials.append(rubber); CABLES.append(dict(o=o, pts=[Vector(p) for p in pts])); return o
rs = np.random.default_rng(4)
def snake(a, b_, n=7, wig=0.09):
    a, b_ = Vector(a), Vector(b_); d = b_ - a; side = Vector((-d.y, d.x, 0)).normalized(); out = []
    for k in range(n):
        t = k / (n - 1); out.append(a + d * t + side * (rs.normal() * wig * math.sin(math.pi * t)) + Vector((0, 0, 0)))
    return [tuple(p) for p in out]
cable('cab0', snake(P(0.65, -0.98, 0.006), P(0.05, -0.1, 0.006)))
cable('cab1', snake(P(0.72, 0.9, 0.006), P(0.1, 0.12, 0.006)))
cable('cab2', snake(P(-0.45, 1.35, 0.006), P(-0.1, 0.1, 0.006)))
cable('cab3', snake(P(-0.35, -1.42, 0.006), P(-0.12, -0.08, 0.006)))
cable('cab4', snake(P(-2.2, -0.9, 0.006), P(-0.2, -0.15, 0.006), 9, 0.14))        # runs toward the far camera
cable('cab5', snake(P(-2.3, 0.7, 0.006), P(-0.22, 0.12, 0.006), 9, 0.14))
cable('cab6', snake(P(1.25, 0.25, 0.006), P(0.2, 0.0, 0.006), 6, 0.07))

# ---------------------------------------------------------------- light
world = bpy.data.worlds.new('w'); scene.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.003, 0.004, 0.006, 1)
midp = Vector((0, 0, 0.17))
KEY = area('key', P(-0.9, -1.25, 1.25), midp, (0.7, 0.5), 1, (1.0, 0.96, 0.9), 60); KEY.visible_volume_scatter = False      # soft, from the camera side: just enough to read the detail
TOP = spot('top', P(0.12, 0.0, 2.3), (0, 0, 0.1), 1, (0.72, 0.86, 1.0), 34, 0.55, 0.04)   # a hard pool from straight above, a cone in the haze
RIML = spot('rimL', P(1.15, -1.25, 0.62), midp, 1, ICE, 46, 0.6, 0.05)                                # a film light behind left: the cold edge
RIMR = spot('rimR', P(1.15, 1.25, 0.72), midp, 1, GOLD, 46, 0.6, 0.05)                                  # a film light behind right: the warm edge
BACK = spot('back', P(1.45, 0.05, 0.16), P(-3.0, -0.1, 0.5), 1, (0.35, 0.72, 1.0), 62, 0.8, 0.02)   # low behind the robot, toward the lens: rays through the frame
BEAMS = [spot('beamTop', P(0.12, 0.0, 2.3), (0, 0, 0.1), 1, (0.6, 0.82, 1.0), 26, 0.3, 0.02)]
for o in BEAMS + [BACK]: o.visible_diffuse = False; o.visible_glossy = False; o.visible_transmission = False      # they light the haze, not the robot
BLUE = (0.04, 0.30, 1.0)
GLOW = []
for k, (x, y) in enumerate([(-0.07, -0.06), (0.07, -0.06), (-0.07, 0.09), (0.07, 0.09)]):
    o = point(f'glow{k}', (x, y, 0.03), 0.3, BLUE); o.parent = turn; GLOW.append(o)
SURGE = []
for k, (loc, pw) in enumerate([((0.0, 0.02, 0.15), 7), ((0.0, -0.13, 0.085), 5), ((0.0, 0.12, 0.2), 5)]):
    o = point(f'surge{k}', loc, pw, (0.55, 0.78, 1.0), 0.03); o.parent = turn; SURGE.append(o)

# Haze: real fog in the room, so every tube and lamp throws light you can see. Thicker near the floor, slowly drifting.
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 1.6)); haze = bpy.context.object; haze.name = 'haze'; haze.scale = (14, 14, 3.2)
hz = bpy.data.materials.new('kc_haze'); hz.use_nodes = True; nt = hz.node_tree; nt.nodes.clear(); N = nt.nodes.new; L = nt.links.new
geo_ = N('ShaderNodeNewGeometry'); sep = N('ShaderNodeSeparateXYZ'); L(geo_.outputs['Position'], sep.inputs[0]); pos = geo_.outputs['Position']
def noise4(scale, detail, rough=0.55):
    n = N('ShaderNodeTexNoise'); n.noise_dimensions = '4D'; n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough; L(pos, n.inputs['Vector']); return n
HZ_N = [noise4(2.0, 7, 0.66), noise4(0.5, 2), noise4(3.2, 5, 0.6)]
HZ_N[0].inputs['Distortion'].default_value = 0.9
air = M('MULTIPLY', MR(HZ_N[0].outputs['Fac'], 0.45, 0.63, 0.0, 4.2, True), MR(HZ_N[1].outputs['Fac'], 0.3, 0.7, 0.2, 1.6))
air = M('MULTIPLY', M('ADD', air, 0.04), MR(sep.outputs['Z'], 0.0, 1.8, 1.0, 0.25, True))
xy = N('ShaderNodeVectorMath'); xy.operation = 'MULTIPLY'; xy.inputs[1].default_value = (1, 1, 0); L(pos, xy.inputs[0])
ln = N('ShaderNodeVectorMath'); ln.operation = 'LENGTH'; L(xy.outputs[0], ln.inputs[0])
away = MR(ln.outputs['Value'], 0.3, 1.0, 0.12, 1.0, True)
lay = M('MULTIPLY', MR(HZ_N[2].outputs['Fac'], 0.3, 0.7, 0.3, 2.0, True), 0.2)
ground = M('MULTIPLY', M('MULTIPLY', MR(M('DIVIDE', sep.outputs['Z'], lay), 0.0, 1.0, 1.0, 0.0, True), away), float(os.environ.get('GROUND', 9.0)))
HZ_D = M('MULTIPLY', M('ADD', air, ground), float(os.environ.get('HAZE', 0.12)))
pv_ = N('ShaderNodeVolumePrincipled'); pv_.inputs['Color'].default_value = (1, 1, 1, 1); pv_.inputs['Anisotropy'].default_value = 0.5
L(HZ_D, pv_.inputs['Density'])
om = N('ShaderNodeOutputMaterial'); L(pv_.outputs[0], om.inputs['Volume'])
haze.data.materials.append(hz)

# ---------------------------------------------------------------- the film: what is lit, and how brightly, in each frame
def flick_on(i, at, seed):
    """A tube striking: a few stutters, then steady."""
    k = i - at
    if k < 0: return 0.0
    if k >= 14: return 1.0
    r = np.random.default_rng(seed); pat = [1, 0, 0.6, 0, 0, 0.9, 0.3, 1, 0.5, 1, 0.8, 1, 0.9, 1]
    return pat[k] * (0.7 + 0.3 * r.random())
BAR_ON = [18, 22, 30, 28, 4, 8, 11, 14]               # frame each bar strikes: the wall first, then closer and closer
BAR_E = [22, 22, 18, 18, 26, 26, 26, 26]
def state(i):
    name, u = shot_of(i); s = {}
    build = sm((i - START['low']) / 100.0)                     # the charge that builds through the last shots
    s['bars'] = [flick_on(i, BAR_ON[k], 40 + k) * BAR_E[k] * (1 + 0.4 * build) for k in range(len(BARS))]
    lit = sm((i - 10) / 30.0)                                  # the robot starts as a shape against the light, then comes out of the dark
    s['back'] = 160 * flick_on(i, 3, 5); s['beams'] = [500 * lit]
    s['key'] = 15 * lit + 6 * build + 14 * sm((i - START['rise']) / 30.0); s['top'] = 40 * lit; s['rimL'] = 300 * flick_on(i, 16, 21) * (1 + 0.3 * build); s['rimR'] = 250 * flick_on(i, 24, 22) * (1 + 0.3 * build)
    s['glow'] = 0.02 + 0.05 * lit + 0.22 * build
    ig = START['rise'] + 22                                    # the sign strikes when the charge reaches it
    s['neon'] = 16.0 * flick_on(i, ig, 7) ; s['words'] = 10.0 * flick_on(i, ig + 10, 9)
    T0 = START['title'] + 26; over = sm((i - (T0 - 14)) / 14.0); rj = np.random.default_rng(500 + i).random()
    pw = 1 + 1.7 * over * (0.7 + 0.3 * rj) if i < T0 else {2: 0.3, 4: 0.1}.get(i - T0, 0.0)
    glow_after = pw if i < T0 else max(pw, 0.6 * math.exp(-(i - T0) / 2.5))                         # neon tubes die away, they do not snap off
    s['bars'] = [v * pw for v in s['bars']]
    for k in ('key', 'top', 'rimL', 'rimR', 'back'): s[k] *= min(pw, 1.4)
    s['beams'] = [v * min(pw, 1.4) for v in s['beams']]; s['glow'] *= pw; s['neon'] *= glow_after; s['words'] *= glow_after
    s['pw'] = pw; s['T0'] = T0; s['surge'] = 0.0
    return s
def apply_state(i, which):
    s = state(i); base = which == 'base'
    close_feeder = shot_of(i)[0] == 'feeder'
    feeder_mark.default_value = float(close_feeder)
    feeder_fill.hide_render = not (close_feeder and base)
    scene.render.motion_blur_shutter = .18 if close_feeder else .5
    for b_, v in zip(BARS, s['bars']): strength(b_['m'], v if base else 0.0)
    for o, k in ((KEY, 'key'), (TOP, 'top'), (RIML, 'rimL'), (RIMR, 'rimR'), (BACK, 'back')): o.data.energy = s[k]; o.hide_render = not base
    strength(hex_m, 1.4 * flick_on(i, 2, 77) * s['pw'] if base else 0.0)
    for st, k in zip(STANDS, ('rimL', 'rimR')): strength(st['m'], s[k] / 300 * 9.0 if base else 0.0)
    for o, v in zip(BEAMS, s['beams']): o.data.energy = v; o.hide_render = not base
    for o in GLOW: o.data.energy = s['glow'] if base else 6.0; o.hide_render = which not in ('base', 'surge')
    for o in SURGE: o.hide_render = which != 'surge'
    neon_m.node_tree.nodes['Emission'].inputs['Strength'].default_value = s['neon'] if base else 0.0
    strength(words_m, s['words'] if base else 0.0)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0 if base else 0.0
    return s

# ---------------------------------------------------------------- camera: seven shots
cd = bpy.data.cameras.new('cam'); cam = bpy.data.objects.new('cam', cd); scene.collection.objects.link(cam); scene.camera = cam
cd.sensor_width = 36; cd.dof.use_dof = True
def lerp(a, b_, t): return a + (b_ - a) * t
def polar(azd, dist, h): a = math.radians(azd); return Vector((math.sin(a) * dist, -math.cos(a) * dist, h))    # azd = AZ puts the camera on the hero line of sight
def W_(p): return turn.matrix_world @ Vector(p)
C_SIDE, C_FLY, C_GEAR, C_FEED = ctr('p119'), ctr('p135'), ctr('p107'), ctr('p094')
feeder_fill = area('feeder_fill', C_FEED + Vector((-.12,-.25,.055)), C_FEED, (.22,.10), 1.1, (.78,.88,1))
feeder_fill.visible_volume_scatter = False
print('centres', [tuple(round(v, 3) for v in c) for c in (C_SIDE, C_FLY, C_GEAR, C_FEED)], flush=True)
def camera(i):
    name, u = shot_of(i); e = sm(u); roll = 0.0; foc = None
    if name == 'far':        # the whole bay in one wide frame, dark; the bars strike on one by one as the camera creeps in
        loc = polar(AZ + 7 - 5 * u, lerp(2.15, 1.8, u), lerp(0.16, 0.13, u)); look = P(0.5, 0, 0.52); lens, fs = 24, 4.0; foc = (Vector((0, 0, 0.2)) - loc).length
    elif name == 'rear':     # from behind, low, sliding past: the robot dark against its own lights
        loc = polar(AZ + 162 + 16 * u, lerp(1.2, 1.1, u), 0.085); look = Vector((0, 0, 0.17)); lens, fs = 36, 2.8; foc = (look - loc).length - 0.1
    elif name == 'feeder':   # along the spinning feeder wheels, the big gear turning behind them
        loc = C_FEED + Vector((lerp(-.20,-.19,e),-.35,.035))
        look = C_FEED + Vector((.025,0,.005)); lens, fs = 50, 13.
        foc = (C_FEED + Vector((0,-.018,0)) - loc).length
    elif name == 'side':     # down at the floor: the side wheel spinning, the flywheel out of focus above
        t = C_SIDE; loc = t + Vector((lerp(-0.2, -0.14, u), lerp(-0.34, -0.31, u), lerp(0.05, 0.07, u))); look = t + Vector((0.02, 0.02, 0.02)); lens, fs = 50, 2.8; foc = (t - loc).length
    elif name == 'plate':    # sliding up the printed guard to the number
        t = Vector((-0.23, lerp(-0.06, 0.02, u), lerp(0.07, 0.15, e))); loc = t + Vector((-0.4, lerp(-0.3, -0.22, u), 0.03)); look = t; lens, fs = 65, 2.8
    elif name == 'low':      # on the floor in front of it with a wide lens, pushing in and looking up
        loc = polar(AZ + 34 - 10 * u, lerp(1.0, 0.82, e), 0.04); look = Vector((0, 0, lerp(0.17, 0.2, u))); lens, fs = 24, 2.8; roll = math.radians(4 - 3 * u)
    elif name == 'hero':     # the whole robot, three quarter: the camera arcs round it and in
        loc = polar(AZ - 20 + 30 * e, lerp(1.5, 1.25, e), lerp(0.13, 0.24, u)); look = Vector((0, 0, 0.17)); lens, fs = 38, 4.0
    elif name == 'rise':     # the charge leaves the robot: the camera cranes back and tilts up to the sign
        loc = polar(AZ + 10 - 10 * e, lerp(1.25, 1.5, e), lerp(0.24, 0.12, e)); look = Vector((0, 0, 0.17)).lerp(P(0.5, 0, 0.48), e); lens, fs = lerp(38, 24, e), 5.6
    else:                    # the title: the robot under its sign, drifting in
        loc = polar(AZ, lerp(1.5, 1.42, u), 0.12); look = P(0.5, 0, 0.48); lens, fs = 24, 5.6
    cam.location = loc
    q = (look - loc).to_track_quat('-Z', 'Y')
    eu = q.to_euler(); cam.rotation_euler = eu
    if roll: cam.rotation_euler.rotate_axis('Z', roll)
    cd.lens = lens; cd.dof.aperture_fstop = fs
    if foc is None: foc = ((Vector((0, 0, 0.2)) if name in ('low', 'hero', 'rise', 'title') else look) - loc).length - (0.08 if name in ('low', 'hero', 'rise', 'title') else 0.0)
    cd.dof.focus_distance = foc

# ---------------------------------------------------------------- render
scene.render.engine = 'CYCLES'
cy = scene.cycles
cy.device = 'CPU'
if os.environ.get('HERO_DEVICE', 'CPU').upper() != 'CPU':                                # HERO_DEVICE=GPU: use the graphics card when Cycles can find one
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for t in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL'):
        try:
            prefs.compute_device_type = t; prefs.get_devices()
            if any(d.type == t for d in prefs.devices):
                for d in prefs.devices: d.use = (d.type == t)
                cy.device = 'GPU'; print('gpu', t, [d.name for d in prefs.devices if d.use], flush=True); break
        except Exception as ex: pass
    if cy.device != 'GPU': print('no graphics card found, using the CPU', flush=True)
cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.03
cy.use_denoising = True
try: cy.denoiser = 'OPENIMAGEDENOISE'
except Exception as ex: print('denoiser', ex)
cy.volume_bounces = 0; cy.max_bounces = 6; cy.glossy_bounces = 3; cy.transmission_bounces = 6; cy.transparent_max_bounces = 10; cy.diffuse_bounces = 2
cy.caustics_reflective = False; cy.caustics_refractive = False; cy.sample_clamp_indirect = 6.0; cy.sample_clamp_direct = 40.0
scene.render.use_persistent_data = True
scene.render.resolution_x = W; scene.render.resolution_y = H; scene.render.resolution_percentage = 100
scene.render.use_motion_blur = True; scene.render.motion_blur_shutter = 0.5
scene.render.image_settings.file_format = 'OPEN_EXR'; scene.render.image_settings.color_mode = 'RGBA'; scene.render.image_settings.color_depth = '16'      # plain half-float EXR: OpenCV reads it
try: scene.render.image_settings.exr_codec = 'ZIP'
except Exception as ex: print('codec', ex)
print('setup s', round(time.time() - t0), 'frames', NF, flush=True)

ENV = [bpy.data.objects[n] for n in ('floor', 'wall', 'neon', 'haze', 'hexgrid')] + [o for o in bpy.data.objects if o.name.startswith('fx_lead')] + [words_o] + [b_['o'] for b_ in BARS] + [c['o'] for c in CABLES] + [o for o in bpy.data.objects if o.type == 'MESH' and o.parent is None and o.name.startswith(('Cylinder', 'fx_', 'panel'))]
def pose(i):
    scene.frame_set(i)
    for k, n_ in enumerate(HZ_N): n_.inputs['W'].default_value = i * (0.004, 0.002, 0.006)[k] + 3.0 * k
    bpy.context.view_layer.update(); camera(i)
def shoot(which, i, spp, path):
    mask = which == 'mask'
    for o in ENV: o.hide_render = mask
    scene.render.film_transparent = mask; cy.use_denoising = not mask
    pose(i); apply_state(i, which); cy.samples = spp
    scene.render.filepath = path
    t = time.time(); bpy.ops.render.render(write_still=True); print(which, i, 's', round(time.time() - t, 1), flush=True)
def px(v):
    c = w2c(scene, cam, Vector(v)); return [round(c.x * W, 2), round((1 - c.y) * H, 2), round(c.z, 3)]
ANCH = {'fly': 'p135', 'gear': 'p107', 'feedL': 'p090', 'feedR': 'p100', 'sideL': 'p119', 'sideR': 'p120', 'wFR': 'p044', 'wBL': 'p045', 'wFL': 'p046', 'wBR': 'p047',
        'imotor': 'p085', 'plate': 'plate', 'digits': 'digits', 'lmotor': 'p133', 'm1': 'p012', 'm2': 'p013'}
def meta(i):
    pose(i); bpy.context.view_layer.update()
    name, u = shot_of(i)
    out = {'i': i, 'T0': START['title'] + 26, 'shot': name, 'u': round(u, 4), 'state': {k: (v if not isinstance(v, list) else [round(x, 3) for x in v]) for k, v in state(i).items()},
           'logo': [px(neon.matrix_world @ Vector((sx * LOGO_W / 2, sy * LOGO_H / 2, 0))) for sx in (-1, 1) for sy in (-1, 1)],
           'words': [px(words_o.matrix_world @ Vector(c)) for c in words_o.bound_box],
           'floor': [px(P(WALL, -4, 0)), px(P(WALL, 4, 0))], 'anch': {}, 'bars': [[px(b_['a']), px(b_['b'])] for b_ in BARS], 'cables': []}
    for k, nm in ANCH.items():
        lo_, hi_ = bbox([bpy.data.objects[nm]]); out['anch'][k] = px((lo_ + hi_) / 2)
    lo_, hi_ = bbox(bot_roots + add_roots)
    out['top'] = px(((lo_.x + hi_.x) / 2, (lo_.y + hi_.y) / 2, hi_.z)); out['foot'] = px(turn.matrix_world @ Vector((0, 0, 0)))
    dg = bpy.context.evaluated_depsgraph_get()
    for c in CABLES:
        me = c['o'].evaluated_get(dg).to_mesh(); vs = np.array([v.co[:] for v in me.vertices]); c['o'].evaluated_get(dg).to_mesh_clear()
        ring = 4 * (3 * 2 + 2) if False else None
        sp = c['o'].data.splines[0]; pts = [Vector(p.co[:3]) for p in sp.points]
        out['cables'].append([px(p) for p in pts])
    return out

if MODE == 'surface':
    sys.path.insert(0, HERE)
    from surface_current import strength as current_strength
    from surface_pass import render_positions
    frames = map(int, ARGS) if ARGS else range(NF)
    active = (i for i in frames if current_strength(*shot_of(i), i, START['title'] + 26))
    render_positions(scene, turn, pose, active, OUT)
elif MODE == 'meta':
    json.dump([meta(i) for i in range(NF)], open(f'{OUT}/meta.json', 'w'))
elif MODE == 'still':
    for a in ARGS:
        i = int(a.rstrip('s'))
        if os.environ.get('SKIP') and os.path.exists(f'{OUT}/still_meta_{i:03d}.json'): continue
        if a.endswith('s'): shoot('surge', i, max(8, SAMPLES // 2), f'{OUT}/still_surge_{i:03d}.exr')
        shoot('base', i, SAMPLES, f'{OUT}/still_base_{i:03d}.exr'); shoot('mask', i, 6, f'{OUT}/still_mask_{i:03d}.exr')
        json.dump(meta(i), open(f'{OUT}/still_meta_{i:03d}.json', 'w'))
else:
    a, b_ = (int(ARGS[0]), int(ARGS[1])) if len(ARGS) > 1 else (0, NF - 1)
    plan = {'surge': []}
    ns = set(plan.get('surge', []))
    for i in range(a, b_ + 1):
        for which, spp, on in (('base', SAMPLES, True), ('surge', 10, i in ns), ('mask', 6, True)):
            p = f'{OUT}/{which}_{i:03d}.exr'
            if on and not os.path.exists(p): shoot(which, i, spp, p)
print('done', round(time.time() - t0), flush=True)
