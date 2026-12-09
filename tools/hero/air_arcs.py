"""Find contacts on the real chassis and animate spark bridges between them."""
import math
import numpy as np
import bpy
from mathutils import Vector


def chassis_spans(scene, turn):
    graph=bpy.context.evaluated_depsgraph_get()
    count=90
    spans=[]
    tracks = ((.073,.030,.45),(.146,.050,1.8),(.219,.053,3.6),
              (.109,.039,4.7),(.183,.047,5.8),(.257,.043,2.5))
    for lane,(height,variation,phase) in enumerate(tracks):
        contacts=[]
        for j in range(count):
            a=math.tau*j/count
            radial=Vector((math.cos(a),math.sin(a),.10))
            z=height+variation*math.sin(2*a+phase)+.010*math.sin(7*a+phase)
            origin=Vector((.43*radial.x,.43*radial.y,z+.025))
            direction=-radial.normalized()
            contact=None
            for _ in range(12):
                hit,point,normal,_,obj,_=scene.ray_cast(graph,origin,direction,distance=.43)
                if not hit: break
                top=obj
                while top.parent and top.parent!=turn: top=top.parent
                if top.parent==turn and not top.name.startswith('spin_') and top.name!='digits':
                    if normal.dot(radial)<0: normal=-normal
                    if point.x*radial.x+point.y*radial.y>.065:
                        contact=(np.array(point),np.array(normal.normalized()))
                    break
                origin=point+.0004*direction
            contacts.append(contact)
        for j,left in enumerate(contacts):
            right=contacts[(j+1)%count]
            if left is None or right is None: continue
            a,na=left; b,nb=right
            length=np.linalg.norm(b-a)
            # Never connect points across a deep recess or to the opposite side.
            if not .005<length<.041 or na@nb<-.1: continue
            n=na+nb; n/=max(np.linalg.norm(n),1e-6)
            side=np.cross((b-a)/length,n); side/=max(np.linalg.norm(side),1e-6)
            spans.append((lane,j/count,a+.00045*na,b+.00045*nb,n,side,length))
    print('CAD contact pairs',len(spans),flush=True)
    return spans


def segments(spans, frame, power, blackout):
    vertices=[]
    f=np.linspace(0.,1.,11)
    envelope=np.sin(np.pi*f)
    t=(frame-164)/24.
    charge=np.clip((frame-(blackout-100))/99.,0.,1.) if frame<blackout else 0.
    charge=charge*charge*(3.-2.*charge)
    def polyline(points,energies):
        rows=np.column_stack((points,energies))
        vertices.extend(np.stack((rows[:-1],rows[1:]),axis=1).reshape(-1,4))
    for lane,u,a,b,n,side,length in spans:
        if lane==2 and frame<196: continue
        # Three new contact tracks power up successively. Their current rises
        # continuously and dies with the blackout along with the taller bridges.
        track_power=np.clip((charge-(.16+.19*(lane-3)))/.30,0.,1.) if lane>=3 else 1.
        if not track_power: continue
        seed=lane*27.7+u*371.
        trail=(t*(.92+.07*lane)-(2*u if lane!=1 else -2*u)+lane*.31)%1
        tip=min(trail,1-trail)
        level=(.06+.92*math.exp(-trail/.24)+.48*math.exp(-.5*(tip/.065)**2))
        level*=power*track_power*(.83+.17*math.sin(seed+frame*.68))
        if level<.15: continue
        # A three-dimensional bow leaves the first contact along its normal and
        # returns to the second. The same seeded span persists across camera cuts.
        arch=.007+length*.18+.003*math.sin(seed+t*7)
        arch*=1.+charge*(1.65+.40*math.sin(seed))
        wobble=(.0014*np.sin(29*f+seed+5*t)+.0008*np.sin(63*f-seed-7*t))*envelope
        side_step=(.0022*np.sin(21*f+seed+t*6)+.0013*np.sin(51*f+2*seed-t*8))*envelope
        points=a+(b-a)*f[:,None]+(arch*envelope+wobble)[:,None]*n+side_step[:,None]*side
        polyline(points,level*(.78+.22*envelope))
        branch_id=int(round(u*90)+lane)
        fork_power=1. if branch_id%4==0 else charge**2 if branch_id%3==0 else 0.
        if fork_power>.03 and level>.35:
            q=points[5]
            reach=1.+1.5*charge
            branch=np.stack((q,q+reach*(.003*n+.002*side),q+reach*(.006*n+.001*side),q+reach*(.008*n+.005*side)))
            polyline(branch,fork_power*level*np.array([.68,.54,.29,.035]))
    return np.asarray(vertices,dtype='f4').reshape(-1,4)
