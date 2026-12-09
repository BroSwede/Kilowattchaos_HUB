import parts from './cad.json';
import { robotDepth } from './physics';

type Vec = [number,number,number];
export type Projection = (p:Vec)=>[number,number];
const inch=0.0254;
const unpack=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer;

function loadMeshes() {
  return parts.map(part=>{
    const pos=new Int16Array(unpack(part.p)), indices=new Uint16Array(unpack(part.i));
    const robot=part.group==='robot';
    const vertices:Vec[]=[];
    for(let i=0;i<pos.length;i+=3){
      const units=10000*inch;
      vertices.push([(robot?robotDepth/2:72)-pos[i+2]/units,(robot?0:72)+pos[i]/units,pos[i+1]/units]);
    }
    const shades=new Uint32Array(indices.length/3);
    const color=part.color.map(v=>Math.pow(v,1/2.2)*255);
    for(let i=0;i<indices.length;i+=3){
      const a=vertices[indices[i]], b=vertices[indices[i+1]], c=vertices[indices[i+2]];
      const bx=b[0]-a[0],by=b[1]-a[1],bz=b[2]-a[2];
      const cx=c[0]-a[0],cy=c[1]-a[1],cz=c[2]-a[2];
      // The CAD-to-field transform flips handedness. Light the original outside normal.
      const nx=bz*cy-by*cz,ny=bx*cz-bz*cx,nz=by*cx-bx*cy;
      const norm=Math.hypot(nx,ny,nz)||1;
      const key=Math.max(0,(-0.38*nx-0.50*ny+0.78*nz)/norm);
      const rim=Math.max(0,(0.66*nx+0.58*ny+0.45*nz)/norm);
      const intensity=0.51+0.56*key+0.19*rim;
      const spec=18*Math.pow(key,9)+13*Math.pow(rim,11);
      const channel=(value:number)=>Math.min(255,Math.round(value*intensity+spec));
      shades[i/3]=channel(color[0])|(channel(color[1])<<8)|(channel(color[2])<<16);
    }
    return { robot,vertices,indices,shades,alpha:part.color[3]??1 };
  }).sort((a,b)=>b.alpha-a.alpha);
}
let meshes:ReturnType<typeof loadMeshes>|undefined;
const cache=new WeakMap<HTMLCanvasElement,{key:string;layer:HTMLCanvasElement}>();

// Render the CAD once per camera/robot pose. A moving pollen ball uses the cached layer.
// A depth buffer also works in embedded mobile browsers without GPU canvas access.
export function drawCad(g:CanvasRenderingContext2D, project:Projection, yaw:number, pitch:number, drive:number, side:number, view:string) {
  const canvas=g.canvas, w=canvas.clientWidth,h=canvas.clientHeight;
  const ratio=Math.max(1.5,Math.min(2,window.devicePixelRatio||1)), pw=Math.round(w*ratio),ph=Math.round(h*ratio);
  const key=[pw,ph,yaw,pitch,drive,side,view,...project([0,0,0]),...project([0,0,12])].join('/');
  const last=cache.get(canvas);
  if(last?.key===key){g.drawImage(last.layer,0,0,w,h);return;}
  const layer=last?.layer??document.createElement('canvas');
  layer.width=pw;layer.height=ph;
  const ctx=layer.getContext('2d');
  if(!ctx)return;
  const frame=ctx.createImageData(pw,ph), pixels=frame.data;
  const depth=new Float32Array(pw*ph).fill(Infinity);
  meshes??=loadMeshes();
  const co=Math.cos(yaw),si=Math.sin(yaw),ct=Math.cos(pitch),st=Math.sin(pitch);
  for(const mesh of meshes){
    if((view==='Robot'&&!mesh.robot)||(view==='Hive'&&mesh.robot))continue;
    const coords=new Float32Array(mesh.vertices.length*3);
    mesh.vertices.forEach(([x,y,z],i)=>{
      if(mesh.robot){x+=drive;y+=side;}
      const [px,py]=project([x,y,z]);
      coords.set([px*ratio,py*ratio,(-y*co-x*si)*ct-z*st],i*3);
    });
    const {indices,shades,alpha}=mesh;
    for(let f=0;f<indices.length;f+=3){
      const a=3*indices[f],b=3*indices[f+1],c=3*indices[f+2];
      const x0=coords[a],y0=coords[a+1],z0=coords[a+2];
      const bx=coords[b]-x0,by=coords[b+1]-y0,bz=coords[b+2]-z0;
      const cx=coords[c]-x0,cy=coords[c+1]-y0,cz=coords[c+2]-z0;
      const den=bx*cy-cx*by;
      if(Math.abs(den)<0.001)continue;
      const xmin=Math.max(0,Math.floor(x0+Math.min(0,bx,cx))),xmax=Math.min(pw-1,Math.ceil(x0+Math.max(0,bx,cx)));
      const ymin=Math.max(0,Math.floor(y0+Math.min(0,by,cy))),ymax=Math.min(ph-1,Math.ceil(y0+Math.max(0,by,cy)));
      const rgb=shades[f/3], r=rgb&255,green=(rgb>>8)&255,blue=(rgb>>16)&255;
      for(let y=ymin;y<=ymax;y++){
        const dy=y+0.5-y0;
        let u=((xmin+0.5-x0)*cy-dy*cx)/den,v=(bx*dy-by*(xmin+0.5-x0))/den;
        for(let x=xmin;x<=xmax;x++,u+=cy/den,v-=by/den){
          if(u<0||v<0||u+v>1)continue;
          const d=z0+bz*u+cz*v, pixel=y*pw+x;
          if(d>=depth[pixel])continue;
          const k=pixel*4;
          if(alpha>=0.99){
            depth[pixel]=d; pixels[k]=r;pixels[k+1]=green;pixels[k+2]=blue;pixels[k+3]=255;
          }else{
            const behind=pixels[k+3]/255*(1-alpha),opacity=alpha+behind;
            pixels[k]=(r*alpha+pixels[k]*behind)/opacity;
            pixels[k+1]=(green*alpha+pixels[k+1]*behind)/opacity;
            pixels[k+2]=(blue*alpha+pixels[k+2]*behind)/opacity;
            pixels[k+3]=255*opacity;
          }
        }
      }
    }
  }
  ctx.putImageData(frame,0,0);
  cache.set(canvas,{key,layer});
  g.drawImage(layer,0,0,w,h);
}
