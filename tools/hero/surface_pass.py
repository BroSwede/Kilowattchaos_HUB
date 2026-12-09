"""Rasterize airborne electrical filaments through the original Blender camera."""
import os
import sys
from collections import defaultdict

import bpy
import moderngl
import numpy as np

os.environ.setdefault('OPENCV_IO_ENABLE_OPENEXR', '1')
import cv2
from air_arcs import chassis_spans, segments


def render_arcs(scene, turn, pose, frames, directory):
    width, height = scene.render.resolution_x, scene.render.resolution_y
    context_options = {'backend': 'egl'} if sys.platform == 'linux' and not os.environ.get('DISPLAY') else {}
    ctx = moderngl.create_standalone_context(**context_options)
    program = ctx.program(vertex_shader="""
        #version 330
        in vec3 local;
        uniform mat4 clipFromLocal;
        void main() {
            gl_Position = clipFromLocal * vec4(local, 1.);
        }
    """, fragment_shader="""
        #version 330
        out vec4 surface;
        void main() { surface = vec4(0.,0.,0.,1.); }
    """)
    batches = defaultdict(list)
    for obj in scene.objects:
        if obj.type != 'MESH' or obj.hide_render: continue
        parent = obj
        while parent.parent and parent.parent != turn: parent = parent.parent
        if parent.parent != turn: continue
        pivot = parent if parent.name.startswith('spin_') else turn
        batches[pivot.name].append(obj)

    draws = []
    for name, objects in batches.items():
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
        draws.append((pivot,vao))

    fbo = ctx.framebuffer([ctx.texture((width,height),4,dtype='f4')],ctx.depth_renderbuffer((width,height)))
    fbo.use()
    ctx.enable_only(moderngl.DEPTH_TEST)
    camera = scene.camera
    spans=chassis_spans(scene,turn)
    sparks=ctx.program(vertex_shader="""
        #version 330
        uniform mat4 viewproj;
        in vec3 position; in float power; out float energy;
        void main(){gl_Position=viewproj*vec4(position,1.);energy=power;}
    """,geometry_shader="""
        #version 330
        layout(lines) in; layout(triangle_strip,max_vertices=4) out;
        in float energy[]; out float lum; out float dist;
        uniform vec2 pixels; uniform float focal;
        void edge(int k,float side,vec2 normal){
            vec4 p=gl_in[k].gl_Position;
            float radius=max(.75,.00075*focal/p.w);
            gl_Position=p+vec4(normal*side*3.5*radius*2./pixels*p.w,0.,0.);
            lum=energy[k];dist=side*3.5;EmitVertex();
        }
        void main(){
            vec4 a=gl_in[0].gl_Position,b=gl_in[1].gl_Position;
            vec2 d=(b.xy/b.w-a.xy/a.w)*pixels;
            if(length(d)<.001)return;
            vec2 n=normalize(vec2(-d.y,d.x));
            edge(0,1.,n);edge(0,-1.,n);edge(1,1.,n);edge(1,-1.,n);EndPrimitive();
        }
    """,fragment_shader="""
        #version 330
        in float lum; in float dist; out vec4 rgba;
        void main(){
            float d=dist*dist;
            rgba=vec4(lum*(vec3(8.,12.,17.)*exp(-1.5*d)+vec3(.06,.7,3.6)*exp(-.32*d)),0.);
        }
    """)
    lines=ctx.buffer(reserve=1_000_000,dynamic=True)
    wires=ctx.vertex_array(sparks,[(lines,'3f 1f','position','power')])
    sparks['pixels'].value=(width,height)
    for i,power,blackout in frames:
        path = os.path.join(directory,f'arc_{i:03d}.exr')
        if os.environ.get('SKIP') and os.path.isfile(path): continue
        pose(i)
        bpy.context.view_layer.update()
        proj = camera.calc_matrix_camera(bpy.context.evaluated_depsgraph_get(),x=width,y=height)
        viewproj = proj @ camera.matrix_world.inverted()
        fbo.clear(0,0,0,0,depth=1)
        for pivot, vao in draws:
            program['clipFromLocal'].write(np.asarray(viewproj @ pivot.matrix_world, dtype='f4').T.copy())
            vao.render()
        data=segments(spans,i,power,blackout)
        if len(data):
            sparks['viewproj'].write(np.asarray(viewproj,dtype='f4').T.copy())
            sparks['focal'].value=proj[0][0]*width/2
            lines.write(data)
            fbo.depth_mask=False
            ctx.enable(moderngl.BLEND)
            ctx.blend_func=moderngl.ONE,moderngl.ONE
            wires.render(mode=moderngl.LINES,vertices=len(data))
            ctx.disable(moderngl.BLEND)
            fbo.depth_mask=True
        rgba = np.frombuffer(fbo.read(components=4,dtype='f4'),np.float32).reshape(height,width,4)
        bgra = cv2.cvtColor(np.flipud(rgba),cv2.COLOR_RGBA2BGRA)
        temp = path[:-4]+'.tmp.exr'
        if not cv2.imwrite(temp,bgra,[cv2.IMWRITE_EXR_TYPE,cv2.IMWRITE_EXR_TYPE_HALF]):
            raise OSError(temp)
        os.replace(temp,path)
        print('arcs',i,flush=True)
    ctx.release()
