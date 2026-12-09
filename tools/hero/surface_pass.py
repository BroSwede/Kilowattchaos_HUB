"""Rasterize the robot's visible rest-space positions through the film camera."""
import os
import sys
from collections import defaultdict

import bpy
import moderngl
import numpy as np

os.environ.setdefault('OPENCV_IO_ENABLE_OPENEXR', '1')
import cv2


def render_positions(scene, turn, pose, frames, directory):
    width, height = scene.render.resolution_x, scene.render.resolution_y
    context_options = {'backend': 'egl'} if sys.platform == 'linux' and not os.environ.get('DISPLAY') else {}
    ctx = moderngl.create_standalone_context(**context_options)
    program = ctx.program(vertex_shader="""
        #version 330
        in vec3 local;
        uniform mat4 clipFromLocal;
        uniform vec3 restOffset;
        out vec3 rest;
        void main() {
            rest = local + restOffset;
            gl_Position = clipFromLocal * vec4(local, 1.);
        }
    """, fragment_shader="""
        #version 330
        in vec3 rest;
        uniform bool lettering;
        out vec4 surface;
        void main() { surface = vec4(lettering ? vec3(0.) : rest, 1.); }
    """)
    batches = defaultdict(list)
    for obj in scene.objects:
        if obj.type != 'MESH' or obj.hide_render: continue
        parent = obj
        while parent.parent and parent.parent != turn: parent = parent.parent
        if parent.parent != turn: continue
        pivot = parent if parent.name.startswith('spin_') else turn
        batches[pivot.name, parent.name == 'digits'].append(obj)

    draws = []
    for (name, lettering), objects in batches.items():
        pivot = scene.objects[name]
        to_local = pivot.matrix_world.inverted()
        positions, indices, count = [], [], 0
        for obj in objects:
            mesh = obj.data
            coords = np.empty(len(mesh.vertices)*3, np.float32)
            mesh.vertices.foreach_get('co', coords)
            matrix = np.asarray(to_local @ obj.matrix_world, dtype=np.float32)
            positions.append(coords.reshape(-1,3) @ matrix[:3,:3].T + matrix[:3,3])
            mesh.calc_loop_triangles()
            triangles = np.empty(len(mesh.loop_triangles)*3, np.int32)
            mesh.loop_triangles.foreach_get('vertices',triangles)
            indices.append(triangles + count)
            count += len(mesh.vertices)
        vertices = ctx.buffer(np.concatenate(positions).astype('f4',copy=False))
        elements = ctx.buffer(np.concatenate(indices))
        vao = ctx.vertex_array(program, [(vertices,'3f','local')], elements)
        draws.append((pivot,lettering,vao))

    fbo = ctx.framebuffer([ctx.texture((width,height),4,dtype='f4')],ctx.depth_renderbuffer((width,height)))
    fbo.use()
    ctx.enable_only(moderngl.DEPTH_TEST)
    camera = scene.camera
    for i in frames:
        path = os.path.join(directory,f'surface_{i:03d}.exr')
        if os.environ.get('SKIP') and os.path.isfile(path): continue
        pose(i)
        bpy.context.view_layer.update()
        proj = camera.calc_matrix_camera(bpy.context.evaluated_depsgraph_get(),x=width,y=height)
        viewproj = proj @ camera.matrix_world.inverted()
        fbo.clear(0,0,0,0,depth=1)
        for pivot, lettering, vao in draws:
            program['clipFromLocal'].write(np.asarray(viewproj @ pivot.matrix_world, dtype='f4').T.copy())
            program['restOffset'].value = tuple(.5 + x for x in pivot.location)
            program['lettering'].value = lettering
            vao.render()
        rgba = np.frombuffer(fbo.read(components=4,dtype='f4'),np.float32).reshape(height,width,4)
        bgra = cv2.cvtColor(np.flipud(rgba),cv2.COLOR_RGBA2BGRA)
        temp = path[:-4]+'.tmp.exr'
        if not cv2.imwrite(temp,bgra,[cv2.IMWRITE_EXR_TYPE,cv2.IMWRITE_EXR_TYPE_HALF]):
            raise OSError(temp)
        os.replace(temp,path)
        print('surface',i,flush=True)
    ctx.release()
